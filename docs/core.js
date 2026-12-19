/* Pocketlog. Local calendar dates are YYYY-MM-DD. Money always uses integer hundredths. */
(function(global) {
  'use strict';
  const currencies={INR:'₹',USD:'$',EUR:'€',GBP:'£',AUD:'A$',CAD:'C$',AED:'AED ',SGD:'S$',CHF:'CHF ',NZD:'NZ$',MYR:'RM ',PHP:'₱',ZAR:'R ',BDT:'৳',NPR:'Rs ',LKR:'Rs ',PKR:'Rs ',BRL:'R$',CNY:'¥',HKD:'HK$',SAR:'SAR ',THB:'฿'};
  const palette=['#1DA47E','#9E84EA','#FA985B','#5B9DF4','#ED7E9F','#5FBBCD','#E7B636','#91A1B3','#517AD5','#D76851','#87B655','#AF6FA0'];
  const icons=['Utensils','ShoppingBag','CarFront','ReceiptText','Clapperboard','HeartPulse','ShoppingBasket','Ellipsis','House','Coffee','Plane','TrainFront','Bus','Bike','Fuel','Ticket','Dumbbell','Gift','Dog','GraduationCap','Headphones','Smartphone','Gamepad2','Shirt','Banknote','HandCoins','Apple','Zap','Music','Landmark','Store','Pizza','Wallet','Package','Stethoscope','CreditCard'];
  const pad=n=>String(n).padStart(2,'0');
  const iso=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
  const parse=d=>new Date(d+'T12:00:00');
  const today=()=>iso(new Date());
  const shift=(d,months=0,days=0)=>{const t=parse(d);return iso(new Date(t.getFullYear(),t.getMonth()+months,t.getDate()+days,12))};
  function cycle(d,day=1) {
    const b=d.slice(0,8)+pad(day);
    return b>d?shift(b,-1):b;
  }
  const last=period=>shift(shift(period,1),0,-1);
  const sum=rows=>rows.reduce((s,e)=>s+e.amount,0);
  const between=(rows,start,end)=>rows.filter(e=>e.date>=start&&e.date<=end);
  const byMonth=(rows,p)=>between(rows,p,last(p));
  const newest=rows=>rows.slice().sort((a,b)=>b.date.localeCompare(a.date)||b.created-a.created);
  const moneyValue=v=>{
    const match=/^(\d{1,10})(?:\.(\d{0,2}))?$/.exec(String(v).trim());
    if(!match) return null;
    return Number(match[1])*100+Number((match[2]||'').padEnd(2,'0'));
  };
  function blank(){
    const names=['Food & dining','Shopping','Transport','Bills','Entertainment','Health','Groceries','Other'];
    return {schema:1,revision:0,started:false,currency:'INR',budget:0,start:1,
      categories:names.map((name,i)=>({id:'c'+i,name,icon:icons[i],color:palette[i]})),entries:[]};
  }
  function example(db,now=today()){
    const period=cycle(now,db.start);
    const days=Math.round((parse(now)-parse(period))/86400000);
    const entries=[];
    function entry(d,i,amount,note){
      entries.push({id:'sample'+entries.length,created:1000-entries.length,
        category:'c'+i,amount:amount*100,note,date:d});
    }
    const recent=[
      [0,0,480,'Café Madras'],[0,2,245,'Uber ride'],[1,1,1499,'Amazon'],[1,4,649,'Netflix'],[2,6,860,'Weekly groceries'],
      [2,0,1240,'Dinner with friends'],[3,3,1280,'Electricity bill'],[3,1,1090,'Books'],[4,2,2000,'Petrol'],[4,0,350,'Coffee'],
      [5,4,860,'Movie tickets'],[5,6,990,'Fruit and vegetables'],[6,2,500,'Metro card'],[6,1,1590,'Shoes'],[7,0,1850,'Family lunch'],
      [7,3,800,'Broadband'],[8,4,941,'Concert ticket'],[8,1,1301,'Home supplies'],[9,0,950,'Takeaway'],[10,3,1200,'Mobile recharge'],
      [11,0,1320,'Restaurant'],[12,2,1215,'Train tickets'],[13,0,800,'Breakfast'],[14,0,350,'Coffee and snacks'],[15,0,500,'Lunch']
    ];
    recent.forEach(([ago,...args])=>entry(shift(now,0,-Math.min(days,ago)),...args));
    const earlier=[28380,22050,27380,19875,24930,21120,23760,26100,21800,20350,19250,22800];
    earlier.forEach((total,index)=>{
      const start=shift(period,-1-index);
      let left=total;
      recent.forEach(([ago,i,a,note],j)=>{
        const v=j===recent.length-1?left:Math.round(a*total/24860);
        entry(shift(start,0,25-j),i,v,note);left-=v;
      });
    });
    return {...db,entries,budget:db.budget||4000000};
  }
  function breakdown(rows,categories){
    const parts=categories.map(c=>{
      const all=rows.filter(e=>e.category===c.id);
      return {...c,count:all.length,total:sum(all)};
    }).filter(c=>c.count).sort((a,b)=>b.total-a.total);
    const positive=parts.reduce((s,c)=>s+Math.max(0,c.total),0);
    return parts.map(c=>({...c,share:positive?Math.max(0,c.total)/positive:0}));
  }
  const cleanCell=v=>{
    let text=String(v);
    if(/^[\s\u200B\uFEFF]*[=+@\-＝＋－＠]/u.test(text)||/^[\t\r\n]/.test(text))text="'"+text;
    return '"'+text.replace(/"/g,'""')+'"';
  };
  const defaultPayments=()=>['UPI','Cash','Debit Card','Credit Card','Bank Transfer','Other'].map((name,i)=>({id:'pm'+(i+1),name}));
  const paymentMethods=db=>db.paymentMethods||[];
  const paymentName=(db,e)=>paymentMethods(db).find(m=>m.id===e.payment)?.name||'Not recorded';
  const quickPayment=db=>paymentMethods(db).find(m=>m.id===db.quickPayment)||null;
  function csv(rows,db){
    const names=new Map(db.categories.map(c=>[c.id,c.name]));
    const data=newest(rows).reverse().map(e=>[e.date,e.amount<0?'Credit':'Expense',cleanCell(names.get(e.category)),
      (e.amount/100).toFixed(2),db.currency,cleanCell(e.note),cleanCell(paymentName(db,e))].join(','));
    return '\uFEFFDate,Type,Category,Amount,Currency,Note,Payment method\r\n'+data.join('\r\n')+'\r\n';
  }
  function quickDestination(db){
    return db.categories.find(c=>c.id===db.quickCategory)||
      db.categories.find(c=>c.id==='c7')||db.categories[0];
  }
  const captureId=/^bt_\d{14}_\d{1,9}$/;
  // A single append-only Shortcuts log can be imported repeatedly. A stable
  // timestamp + ordinal also preserves two purchases within the same second.
  function capturePreview(text,db,now=today()){
    const taken=new Set([...db.entries.map(e=>e.id),...(db.dismissedCaptures||[])]);
    const category=quickDestination(db).id;
    const rows=[],bad=[],counts=new Map();
    let skipped=0;
    const lines=text.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/);
    for(let i=0;i<lines.length;i++){
      const line=lines[i].trim();
      if(!line)continue;
      const match=/^(\d{4}-\d{2}-\d{2})[ T]([01]\d|2[0-3]):([0-5]\d):([0-5]\d)\s*\|\s*(.+)$/.exec(line);
      if(!match){bad.push(i+1);continue}
      const [,date,hh,mm,ss,raw]=match;
      let value=raw.trim().replace(/[\u00a0\u202f ]/g,'');
      if(/^(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(value))value=value.replaceAll(',','');
      else if(/^\d+,\d{1,2}$/.test(value))value=value.replace(',','.');
      const amount=moneyValue(value);
      if(!amount||date<'1900-01-01'||date>now||iso(parse(date))!==date){bad.push(i+1);continue}
      const stamp=date.replaceAll('-','')+hh+mm+ss;
      const ordinal=(counts.get(stamp)||0)+1;
      counts.set(stamp,ordinal);
      const id='bt_'+stamp+'_'+ordinal;
      if(taken.has(id)){skipped++;continue}
      const created=new Date(date+'T'+hh+':'+mm+':'+ss).getTime()+Math.min(ordinal-1,999);
      rows.push({id,date,created,amount,category,note:''});
    }
    return {rows,bad,skipped};
  }
  function withoutEntry(db,id){
    const next={...db,entries:db.entries.filter(e=>e.id!==id)};
    if(captureId.test(id))next.dismissedCaptures=[...new Set([...(db.dismissedCaptures||[]),id])];
    return next;
  }
  function valid(db){
    const id=x=>typeof x==='string'&&/^[a-z0-9_-]{1,80}$/i.test(x);
    const checkAmount=v=>Number.isSafeInteger(v)&&Math.abs(v)<1e12;
    if(!db||db.schema!==1||typeof db.started!=='boolean'||!Number.isSafeInteger(db.revision)||db.revision<0||
       !Object.hasOwn(currencies,db.currency)||!checkAmount(db.budget)||db.budget<0||!Number.isInteger(db.start)||db.start<1||db.start>28||
       !Array.isArray(db.categories)||!db.categories.length||!Array.isArray(db.entries)||(!db.started&&db.entries.length))return false;
    const keys=new Set(), names=new Set(), used=new Set();
    for(const c of db.categories){
      if(!c||!id(c.id)||keys.has(c.id)||typeof c.name!=='string'||!c.name.trim()||c.name.length>32||names.has(c.name.toLowerCase())||
          !icons.includes(c.icon)||!palette.includes(c.color))return false;
      keys.add(c.id); names.add(c.name.toLowerCase());
    }
    if(db.quickCategory!==undefined&&!keys.has(db.quickCategory))return false;
    const payKeys=new Set(),payNames=new Set();
    if(db.paymentMethods!==undefined){
      if(!Array.isArray(db.paymentMethods)||db.paymentMethods.length<5||db.paymentMethods.length>6)return false;
      for(const m of db.paymentMethods){
        if(!m||!/^pm[1-6]$/.test(m.id)||payKeys.has(m.id)||typeof m.name!=='string'||!m.name.trim()||m.name.length>32||payNames.has(m.name.trim().toLowerCase()))return false;
        payKeys.add(m.id);payNames.add(m.name.trim().toLowerCase());
      }
      if(!payKeys.has(db.quickPayment))return false;
    }else if(db.quickPayment!==undefined)return false;
    if(db.dismissedCaptures!==undefined&&(!Array.isArray(db.dismissedCaptures)||
       !db.dismissedCaptures.every(key=>typeof key==='string'&&captureId.test(key))))return false;
    let absolute=0;
    for(const e of db.entries){
      if(!e||!id(e.id)||used.has(e.id)||!keys.has(e.category)||(e.payment!==undefined&&!payKeys.has(e.payment))||!Number.isSafeInteger(e.created)||!checkAmount(e.amount)||!e.amount||
        typeof e.note!=='string'||e.note.length>500||typeof e.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(e.date)||e.date<'1900-01-01'||iso(parse(e.date))!==e.date)return false;
      absolute+=Math.abs(e.amount);used.add(e.id);
    }
    return Number.isSafeInteger(absolute);
  }
  global.Ledger={currencies,palette,icons,iso,parse,today,shift,cycle,last,sum,between,byMonth,newest,moneyValue,blank,example,breakdown,csv,valid,quickDestination,capturePreview,withoutEntry,defaultPayments,paymentMethods,paymentName,quickPayment};
})(globalThis);
