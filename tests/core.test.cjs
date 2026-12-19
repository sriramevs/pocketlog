const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const assets=path.resolve(__dirname,fs.existsSync(path.join(__dirname,'../docs/core.js'))?'../docs':'../Pocketlog/Web');
require(path.join(assets,'core.js'));
const {cycle,shift,last,between,byMonth,blank,example,breakdown,moneyValue,valid,csv,sum}=globalThis.Ledger;
const now='2026-12-16';
const exampleData=example(blank(),now);
const entry={category:'c2',amount:26060,note:'Test ride, Chennai',created:10,id:'a',date:now};
const credit={...entry,amount:-6060,created:11,id:'b',note:'He said "paid".\nDone.'};
const db={...blank(),started:true,entries:[entry,credit]};
test('sample records never modify a new ledger',()=>{
  const b=blank();const preview=example(b,now);
  assert.equal(b.entries.length,0);assert.equal(b.budget,0);
  const rows=byMonth(preview.entries,cycle(now));
  assert.equal(rows.length,25);assert.equal(sum(rows),2486000);assert.equal(sum(byMonth(preview.entries,'2026-11-01')),2838000);
  assert.equal(breakdown(rows,b.categories)[0].total,784000);
  assert.ok(valid({...preview,started:true}));
});
test('using a cycle start day across New Year and a leap year',()=>{
  assert.equal(cycle('2026-01-24',25),'2025-12-25');
  assert.equal(cycle('2026-01-25',25),'2026-01-25');
  assert.equal(last('2024-02-01'),'2024-02-29');
  assert.equal(shift('2026-01-28',-1),'2025-12-28');
  assert.equal(last('2024-02-28'),'2024-03-27');
  assert.equal(shift('2026-11-01',0,-1),'2026-10-31');
  assert.equal(shift('2026-03-08',0,1),'2026-03-09');
});
test('inclusive custom ranges and category credit totals',()=>{
  const rows=between(db.entries,now,now);assert.equal(rows.length,2);assert.equal(sum(rows),20000);
  assert.equal(between(rows,'2026-12-15','2026-12-15').length,0);
  const groups=breakdown([...rows,{...entry,category:'c1',amount:30000},{...credit,category:'c3'}],db.categories);
  assert.deepEqual(groups.map(c=>[c.id,c.total,c.share]),[['c1',30000,.6],['c2',20000,.4],['c3',-6060,0]]);
  assert.equal(breakdown([credit],db.categories)[0].share,0);
});
test('integer amounts avoid rounding or permissive numeric parsing',()=>{
  assert.equal(moneyValue('0.10')+moneyValue('0.20'),30);
  assert.equal(moneyValue('10.'),1000);assert.equal(moneyValue('29.9'),2990);
  assert.equal(moneyValue('9999999999.99'),999999999999);
  for(const bad of ['.','1.234','1e3','2-','-50','10000000000','10.00.00','NaN','Infinity'])assert.equal(moneyValue(bad),null);
});
test('CSV is UTF-8 BOM, signed, quoted, line-safe and in entry order',()=>{
  assert.equal(csv(db.entries,db),'\uFEFFDate,Type,Category,Amount,Currency,Note,Payment method\r\n2026-12-16,Expense,"Transport",260.60,INR,"Test ride, Chennai","Not recorded"\r\n2026-12-16,Credit,"Transport",-60.60,INR,"He said ""paid"".\nDone.","Not recorded"\r\n');
  for(const note of ['=1+2',' @mail','+44','  -42','\t12','\n3','＠n'])assert.ok(csv([{...entry,note}],db).includes("INR,\"'"+note+'"'));
  assert.ok(csv([{...entry,note:'காபி ☕'}],db).includes('காபி ☕'));
});
test('invalid backups cannot replace the ledger',()=>{
  assert.ok(valid(db));assert.ok(valid(blank()));assert.ok(!valid(exampleData));
  for(const invalid of [
    {entries:[entry,entry]},{entries:[{...entry,category:'missing'}]},{entries:[{...entry,amount:0}]},
    {entries:[{...entry,date:'2026-02-31'}]},{entries:[{...entry,id:'<unsafe>'}]},{currency:'XYZ'},
    {categories:[]},{categories:[{...db.categories[0],color:'red;'}]},{start:29},{budget:-1},{schema:0}
  ])assert.ok(!valid({...db,...invalid}));
});
test('local UI and service worker files are complete',()=>{
  for(const source of ['index.html','sw.js','style.css','app.webmanifest']){
    for(const [_,name] of fs.readFileSync(path.join(assets,source),'utf8').matchAll(/['"]\.\/([^'"?]+)['"]/g)){
      if(name.includes('[')||name.length>120)continue;
      assert.ok(fs.existsSync(path.join(assets,name)),name);
    }
  }
});

test('Quick Expense defaults to Other and follows a category rename',()=>{
  const fresh=blank();
  assert.equal(Ledger.quickDestination(fresh).name,'Other');
  fresh.quickCategory='c2';fresh.categories[2].name='Commute';
  assert.equal(Ledger.quickDestination(fresh).name,'Commute');
  assert.ok(valid(fresh));
  assert.ok(!valid({...fresh,quickCategory:'deleted'}));
  const old={...blank(),categories:fresh.categories.slice(0,4)};
  assert.equal(Ledger.quickDestination(old).id,'c0');
});
test('Back Tap preserves local dates, repeated costs and decimal paise',()=>{
  const log='\ufeff2026-12-15 23:59:59|50\r\n2026-12-16 00:00:00 | 1,23,456.70\n2026-12-16 00:00:00|50\n2026-12-16 00:00:01|19,50\n';
  const batch=Ledger.capturePreview(log,blank(),now);
  assert.deepEqual(batch.bad,[]);
  assert.deepEqual(batch.rows.map(e=>e.amount),[5000,12345670,5000,1950]);
  assert.equal(batch.rows[0].date,'2026-12-15');
  assert.equal(new Set(batch.rows.map(e=>e.id)).size,4);
  assert.ok(batch.rows.every(e=>e.category==='c7'));
});
test('an appended shortcut file only imports new purchases after edit and delete',()=>{
  const first='2026-12-16 12:34:56|150.25\n2026-12-16 13:45:22|35.50\n';
  const items=Ledger.capturePreview(first,blank(),now).rows;
  const saved={...db,entries:db.entries.concat(items),quickCategory:'c2'};
  let second=Ledger.capturePreview(first,saved,now);
  assert.equal(second.skipped,2);assert.equal(second.rows.length,0);
  items[0].amount=6700;
  const edited=Ledger.withoutEntry(saved,items[1].id);
  const restored=JSON.parse(JSON.stringify(edited));
  assert.ok(valid(restored));
  second=Ledger.capturePreview(first+'2026-12-16 15:30:10|18',restored,now);
  assert.equal(second.skipped,2);assert.equal(second.rows.length,1);
  assert.equal(second.rows[0].category,'c2');
  assert.equal(second.rows[0].amount,1800);
  assert.equal(Ledger.breakdown(second.rows,db.categories)[0].name,'Transport');
  assert.match(csv(second.rows,db),/Transport",18\.00,INR/);
});
test('invalid shortcut entries are flagged before any write',()=>{
  const text=['2026-12-16 11:12:17|-12','2026-12-32 12:00:00|200','2026-12-31 12:00:00|150','2026-12-16 13:01:02|1.234','2026-12-16 24:01:02|13','2026-12-16 00:20:01|0','<tag>', '2026-12-16 02:22:22|30'].join('\n');
  const ledger=blank();
  const result=Ledger.capturePreview(text,ledger,now);
  assert.deepEqual(result.bad,[1,2,3,4,5,6,7]);
  assert.deepEqual(ledger,blank());
  assert.ok(!valid({...ledger,dismissedCaptures:['foo']}));
});

test('payment methods preserve legacy records, confirm defaults, reject invalid names and export safely',()=>{
  const methods=Ledger.defaultPayments();
  const configured={...db,paymentMethods:methods,quickPayment:'pm2'};
  assert.ok(valid(configured));
  assert.equal(Ledger.paymentName(configured,entry),'Not recorded');
  assert.equal(Ledger.quickPayment(configured).name,'Cash');
  const paid={...entry,payment:'pm2'};
  assert.ok(valid({...configured,entries:[paid]}));
  assert.equal(Ledger.paymentName(configured,paid),'Cash');
  assert.ok(csv([paid],configured).includes('"Cash"'));
  assert.ok(!valid({...configured,entries:[{...paid,payment:'missing'}]}));
  assert.ok(!valid({...configured,quickPayment:'missing'}));
  const renamed=methods.map(m=>m.id==='pm2'?{...m,name:'=Cash'}:m);
  assert.ok(csv([paid],{...configured,paymentMethods:renamed}).includes('"\'=Cash"'));
  assert.ok(!valid({...configured,paymentMethods:methods.map(m=>({...m,name:'Same'}))}));
  assert.ok(valid({...configured,paymentMethods:methods.slice(0,5)}));
});
