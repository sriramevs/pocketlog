const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function mock(){
  const secret='k'.repeat(72),id=i=>String(i).padStart(32,'0').replace(/^(........)(....)(....)(....)(............)$/,'$1-$2-$3-$4-$5');
  const p=new Map([['POCKETLOG_TOKEN',secret],['NOTION_TOKEN','ntn_mock'],['NOTION_PAGE_ID',id(1)],['NOTION_SOURCE_ID',id(2)]]);
  let counter=10,failCreate=false,locked=false;
  const pages=new Map();
  const props={getProperty:k=>p.get(k)??null,setProperty:(k,v)=>p.set(k,v),setProperties:obj=>Object.entries(obj).forEach(([k,v])=>p.set(k,v)),deleteProperty:k=>p.delete(k)};
  const context=vm.createContext({
    PropertiesService:{getScriptProperties:()=>props},Utilities:{sleep(){},formatDate:()=> '2026-12-19'},
    LockService:{getScriptLock:()=>({tryLock(){if(locked)return false;locked=true;return true},releaseLock(){locked=false}})},
    ContentService:{MimeType:{JSON:'json'},createTextOutput:text=>({setMimeType(){return text}})},
    UrlFetchApp:{fetch(url,options){
      assert.equal(options.headers.Authorization,'Bearer ntn_mock');
      assert.equal(options.headers['Notion-Version'],'2025-09-03');
      const path=url.replace('https://api.notion.com/v1',''),body=options.payload?JSON.parse(options.payload):null;
      let code=200,res={};
      if(path.endsWith('/query')){
        const list=[...pages.values()].filter(x=>!x.archived);
        let start=Number(body.start_cursor||0);
        res={results:list.slice(start,start+2),has_more:list.length>start+2,next_cursor:list.length>start+2?String(start+2):null};
      }else if(path==='/pages'&&options.method==='post'){
        const page={object:'page',id:id(counter++),properties:body.properties,archived:false};
        pages.set(page.id,page);res=page;
        if(failCreate){failCreate=false;code=500;} // server commits row before connection error
      }else if(path.startsWith('/pages/')&&options.method==='patch'){
        const page=pages.get(path.slice(7));assert.ok(page);
        Object.assign(page,body);res=page;
      }else{throw Error('Unexpected request '+path);}
      return {getResponseCode:()=>code,getContentText:()=>JSON.stringify(res)};
    }}
  });
  vm.runInContext(fs.readFileSync(__dirname+'/../backend/Notion.gs','utf8'),context);
  const call=(action,fields={},token=secret)=>JSON.parse(context.doPost({postData:{contents:JSON.stringify({action,token,...fields})}}));
  return {ctx:context,call,pages,failNextCreate(){failCreate=true;},props:p};
}
test('Notion: private key required; quick expenses carry payment and sync visible fields',()=>{
  const {ctx,call,pages}=mock();
  assert.equal(call('read',{},'wrong').error,'unauthorized');
  assert.equal(call('read').db,null);
  const db={...ctx.Ledger.blank(),paymentMethods:ctx.Ledger.defaultPayments(),quickPayment:'pm2',quickCategory:'c2'};
  assert.ok(call('init',{db}).ok);
  const req={amount:99.75,date:'2026-12-19',id:'20261219123000123456'};
  assert.ok(call('quick',req).ok);
  assert.equal(call('quick',req).duplicate,true);
  const cloud=call('read').db;assert.equal(cloud.entries.length,1);assert.equal(cloud.entries[0].payment,'pm2');assert.equal(cloud.entries[0].amount,9975);
  const props=[...pages.values()][0].properties;
  assert.equal(props['Payment method'].rich_text[0].text.content,'Cash');assert.equal(props.Amount.number,99.75);assert.equal(props.Category.rich_text[0].text.content,'Transport');
});
test('Notion: stale writes cannot drop an expense; payment rename and credit update; trash deletion',()=>{
  const {ctx,call,pages}=mock();
  const db={...ctx.Ledger.blank(),paymentMethods:ctx.Ledger.defaultPayments(),quickPayment:'pm1'};
  const initial=call('init',{db}).db;
  for(let i=0;i<3;i++)assert.ok(call('quick',{amount:50+i,date:'2026-12-19',id:'20261219123000123'+i}).ok);
  assert.equal(call('write',{db:initial,revision:initial.revision}).error,'conflict');
  const fresh=call('read').db;assert.equal(fresh.entries.length,3);
  fresh.paymentMethods[0].name='GPay';fresh.entries[0].amount=-5000;fresh.entries[0].note='Refund';
  assert.ok(call('write',{db:fresh,revision:fresh.revision}).ok);
  const stored=call('read').db;assert.equal(stored.entries[0].amount,-5000);
  assert.equal([...pages.values()].filter(p=>!p.archived).every(p=>p.properties['Payment method'].rich_text[0].text.content==='GPay'),true);
  stored.entries.shift();assert.ok(call('write',{db:stored,revision:stored.revision}).ok);
  assert.equal(call('read').db.entries.length,2);assert.equal([...pages.values()].filter(p=>p.archived).length,1);
});
test('Notion: interrupted create is recovered without duplicate expense',()=>{
  const {ctx,call,pages,failNextCreate,props}=mock();
  assert.ok(call('init',{db:{...ctx.Ledger.blank(),paymentMethods:ctx.Ledger.defaultPayments(),quickPayment:'pm1'}}).ok);
  failNextCreate();
  const req={amount:75,date:'2026-12-19',id:'20261219123000123456'};
  assert.equal(call('quick',req).error,'server_error');assert.equal(pages.size,1);
  assert.ok(props.has('PENDING_WRITE_COUNT'));
  assert.equal(call('read').db.entries.length,1);assert.equal(pages.size,1);assert.equal(props.has('PENDING_WRITE_COUNT'),false);
  assert.equal(call('quick',req).duplicate,true);
});
