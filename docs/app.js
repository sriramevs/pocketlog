'use strict';
const {currencies,palette,icons,parse,today,cycle,shift,last,sum,between,byMonth,newest,moneyValue,blank,example,breakdown,csv,valid}=Ledger;
const $=s=>document.querySelector(s);
const sheet=$('#sheet'),main=$('#main'),bridge=window.webkit?.messageHandlers?.pocketlog;
const key='pocketlog-local-v1';
const personal=document.documentElement.dataset.personal==='true';
const standalone=()=>window.navigator.standalone===true||window.matchMedia('(display-mode: standalone)').matches;
let installDismissed=false;
try{installDismissed=localStorage.getItem('pocketlog-install-dismissed')==='1'}catch{}
const showInstall=()=>!bridge&&!standalone()&&!installDismissed;
const isAppleMobile=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const id=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const ic=(name,size=20)=>`<svg class="i" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${glyphs[name]||''}</svg>`;
const btn=(action,inner,cls='',label='',attrs='')=>`<button type="button" data-act="${action}" class="${cls}" ${label?`aria-label="${esc(label)}" title="${esc(label)}"`:''} ${attrs}>${inner}</button>`;
const iconBtn=(act,icon,label,cls='',attrs='')=>btn(act,ic(icon),'iconbtn '+cls,label,attrs);
const options=(list,value)=>list.map(([v,name])=>`<option value="${esc(v)}" ${v==value?'selected':''}>${esc(name)}</option>`).join('');
const select=(name,list,value,label='')=>`<div class="select"><select id="${name}" aria-label="${esc(label||name)}">${options(list,value)}</select>${ic('ChevronDown',17)}</div>`;
const fmt=(d,opts)=>parse(d).toLocaleDateString('en-GB',opts);
const short=d=>fmt(d,{day:'numeric',month:'short'});
const monthName=d=>fmt(d,{month:'long',year:'numeric'});
const rangeLabel=p=>db.start===1?monthName(p):short(p)+' – '+short(last(p))+' '+last(p).slice(0,4);
const prettyDate=d=>d===today()?'Today':d===shift(today(),0,-1)?'Yesterday':short(d);
const periodNow=()=>cycle(today(),db.start);
const txCount=n=>n+' transaction'+(n===1?'':'s');
let cloudStatus='';
let paymentFilter='',pendingPaymentEntry=null,paymentReturn='settings';
let db,view,page='Overview',period,hidden=false,filter='',search='',allTime=false,kind='',timer,busy=false,stale=false;
let draft,range,categoryDraft,backup,monthYear;
let currentDay=today();
const defaultFilter=()=>{filter='';search='';allTime=false;kind='';paymentFilter=''};
const clone=o=>JSON.parse(JSON.stringify(o));
const category=k=>db.categories.find(c=>c.id===k);
const shade=(s,k=.70)=>'#'+s.slice(1).match(/../g).map(x=>Math.floor(parseInt(x,16)*k).toString(16).padStart(2,'0')).join('');
const symbol=()=>currencies[db.currency];
function amount(cents,full=false){
  if(hidden)return '••••';
  const value=Math.abs(cents)/100,digits=full||cents%100!==0?2:0;
  return (cents<0?'−':'')+symbol()+value.toLocaleString(db.currency==='INR'?'en-IN':'en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits});
}
function chip(c,size=20){
  return `<span class="chip" style="color:${shade(c.color,.78)};background:${c.color}22">${ic(c.icon,size)}</span>`;
}
function toast(message){
  clearTimeout(timer);const el=$('#toast');el.textContent=message;
  (sheet.open?sheet:document.body).append(el);
  el.classList.add('visible');timer=setTimeout(()=>el.classList.remove('visible'),3200);
}
function close(){
  if(sheet.open)sheet.close();
  document.body.classList.remove('modal');
  document.body.append($('#toast'));$('#toast').classList.remove('visible');
  sheet.innerHTML='';draft=null;categoryDraft=null;captureBatch=null;
  if(stale)refresh();
}
function modal(title,body,cls='',back=''){
  document.body.append($('#toast'));$('#toast').classList.remove('visible');
  sheet.className=cls;
  sheet.innerHTML=`<div class="inner"><div class="sheet-head">${back?iconBtn(back,'ChevronLeft','Back','back'):''}<h2 id="sheettitle">${title}</h2>${iconBtn('close','X','Close','close')}</div>${body}</div>`;
  if(!sheet.open)sheet.showModal();
  document.body.classList.add('modal');sheet.scrollTop=0;
}
function confirmBox(title,copy,action,label,danger=false,back='close'){
  modal(title,`<p>${copy}</p><div class="pair">${btn(back,'Cancel','btn soft')+btn(action,label,danger?'btn danger':'btn primary')}</div>`,'compact');
}
async function read(){
  const cfg=!bridge&&PocketSync.config();
  if(cfg){
    try{
      const {db:remote}=await PocketSync.request(cfg,'read');
      if(!remote)throw Error('Cloud ledger not initialized');
      localStorage.setItem(key,JSON.stringify(remote));cloudStatus='Synced';
      return remote;
    }catch(e){
      cloudStatus='Offline / not synced';
      if(!localStorage.getItem(key))throw e;
    }
  }
  const raw=bridge?await bridge.postMessage({type:'read'}):localStorage.getItem(key);
  const data=raw?JSON.parse(raw):{...blank(),started:personal};
  if(!valid(data))throw new Error('Invalid data');
  return data;
}
async function refresh(){
  if(!db||busy||sheet.open){stale=true;return}
  try{
    const incoming=await read();
    if(!db||busy||sheet.open){stale=true;return}
    stale=false;
    if(JSON.stringify(incoming)!==JSON.stringify(db)||today()!==currentDay){
      const follow=cycle(currentDay,db.start)===period;
      currentDay=today();db=incoming;
      if(follow||Number(period.slice(-2))!==db.start)period=periodNow();
      if(!category(filter))filter='';render();
    }
  }catch{toast('Could not refresh. Reopen Pocketlog to try again.')}
}
async function commit(next,message,after=()=>{}){
  if(busy)return;
  next.revision=db.revision+1;
  if(!valid(next)){toast('Check your entries and try again.');return}
  busy=true;
  try{
    const raw=JSON.stringify(next);
    if(bridge){
      const result=await bridge.postMessage({type:'write',raw,revision:db.revision});
      if(result==='conflict')throw new Error('conflict');
    }else if(PocketSync.config()){
      const out=await PocketSync.request(PocketSync.config(),'write',{db:next,revision:db.revision});
      if(!out.db)throw Error('No cloud confirmation');
      next=out.db;cloudStatus='Synced';
      localStorage.setItem(key,JSON.stringify(next));
    }else{
      const write=()=>{
        const latest=JSON.parse(localStorage.getItem(key)||'null');
        if((latest?.revision||0)!==db.revision)throw new Error('conflict');
        localStorage.setItem(key,raw);
      };
      if(navigator.locks)await navigator.locks.request(key,write);else write();
    }
  }catch(e){
    busy=false;
    if(e.message==='conflict'){stale=true;close();toast('Another entry was saved. Review your changes and try again.')}
    else if(PocketSync.config()){cloudStatus='Offline / not synced';toast('No cloud confirmation. Check your connection and refresh before retrying.');}
    else toast('Could not save. Check your device storage and try again.');
    return;
  }
  busy=false;db=next;stale=false;close();after();render();toast(message);
}
const sampleLabel=cls=>db.started?'':btn('fresh','Sample data '+ic('X',14),'demo '+cls,'Clear sample data');
const pages=[['Overview','LayoutGrid'],['Transactions','ArrowLeftRight'],['Insights','ChartPie']];
function navItem([name,icon],mobile=false){
  return btn('nav:'+name,ic(icon,mobile?22:18)+(mobile&&name==='Transactions'?'Activity':name),
    'navbtn'+(page===name?' active':''),'',page===name?'aria-current="page"':'');
}
function chrome(){
  $('#header').innerHTML=`<div class="wrap top">
  <button class="brand" data-act="nav:Overview"><img width="39" height="39" src="./art/mark.svg" alt=""><span class="brandtext">Pocketlog${personal?'<small>Personal</small>':''}</span></button>
  <nav aria-label="Main">${pages.map(p=>navItem(p)).join('')}</nav>
  <div class="actions">${sampleLabel('phone')+iconBtn('settings','Settings','Settings','outline desk')+btn('add',ic('Plus',19)+'Add expense','btn primary desk')+iconBtn('export','Download','Export CSV','phone outline')}</div></div>`;
  $('#dock').innerHTML=navItem(pages[0],true)+navItem(pages[1],true)+btn('add','<span class="add-circle">'+ic('Plus',26)+'</span><span>Add</span>','add-round','Add expense')+navItem(pages[2],true)+btn('settings',ic('Settings',22)+'Settings','navbtn');
}
function toolbar(){
  return `<div class="toolbar"><div class="heading"><h1>${page}</h1>${sampleLabel('desk')}</div>
  <div class="actions"><div class="month outline">
  ${iconBtn('prev','ChevronLeft','Previous month','',period<='1900-01-28'?'disabled':'')}
  ${btn('month',ic('CalendarDays',17)+`<span>${allTime&&page==='Transactions'?'All time':rangeLabel(period)}</span>`,'month-name','Choose period')}
  ${iconBtn('next','ChevronRight','Next month','',period>=periodNow()?'disabled':'')}</div>
  ${btn('export',ic('Download',17)+'Export CSV','btn outline desk')}</div></div>`;
}
function hero(rows){
  const net=sum(rows),prior=sum(byMonth(view.entries,shift(period,-1)));
  const diff=prior>0?100*(net-prior)/prior:null;
  const pct=Math.max(0,Math.round(100*net/(view.budget||1)));
  const remaining=view.budget-net;
  const trend=diff===null?`<span>${txCount(rows.length)}</span>`:
    `<span class="delta ${diff>0?'up':''}">${ic(diff>0?'TrendingUp':'TrendingDown',17)}${Math.abs(diff).toFixed(1)}%</span><span>vs last month</span>`;
  const formatted=amount(net,true).split('.');
  return `<section class="card summary">
  <div class="scenery ${formatted[0].length>9?'long':''}"><div class="spent">Total spent ${iconBtn('hide',hidden?'EyeOff':'Eye',hidden?'Show amounts':'Hide amounts')}</div>
  <div class="big" style="--len:${Math.max(7,formatted[0].length)}">${formatted[0]}${formatted[1]?`<small>.${formatted[1]}</small>`:''}</div>
  <div class="comparison">${trend}</div></div>
  <button class="budget" data-act="budget" aria-label="Edit monthly budget">
  <span class="between"><span class="inline">Monthly budget ${ic('Pencil',14)}</span>${view.budget?`<strong>${amount(view.budget)}</strong>`:`<b class="link">Set budget</b>`}</span>
  <span class="track"><span style="width:${Math.min(pct,100)}%;${remaining<0?'background:#d76349':''}"></span></span>
  <span class="between sub">${view.budget?`<span>${pct}% used</span><span class="${remaining<0?'red':''}">${amount(Math.abs(remaining))} ${remaining<0?'over budget':'left'}</span>`:'<span>Choose a limit to track what’s left.</span>'}</span>
  </button></section>`;
}
function entryRow(e){
  const c=category(e.category),credit=e.amount<0;
  return btn('entry:'+e.id,`${chip(c)}<span class="rowtext"><b>${esc(e.note||c.name)}</b><small>${esc((e.note?c.name:credit?'Credit':'Expense')+' · '+Ledger.paymentName(db,e))}</small></span>
    <span class="date">${prettyDate(e.date)}${allTime&&e.date.slice(0,4)!==today().slice(0,4)?' '+e.date.slice(0,4):''}</span>
    <strong class="value ${credit?'green':''}">${credit&&!hidden?'+':''}${amount(Math.abs(e.amount))}</strong>`,'row txn');
}
const empty=(icon,title,copy,action='add',label='Add expense')=>`<div class="empty">${ic(icon,32)}<b>${title}</b><span>${copy}</span>${action?btn(action,label,'btn soft'):''}</div>`;
function recent(rows){
  return `<section class="card recent"><div class="sectiontitle"><h2>Recent transactions</h2>${btn('nav:Transactions','View all '+ic('ChevronRight',16),'link')}</div>
    <div class="rows">${newest(rows).slice(0,5).map(entryRow).join('')||empty('ReceiptText','No transactions yet','Add an expense to start tracking this month.')}</div></section>`;
}
function ring(items,rows){
  let turn=0;
  const slices=items.filter(p=>p.share>0);
  const segments=slices.map(p=>{
    const f=p.share*100, gap=slices.length===1?0:Math.min(0.54,f*.24);
    const node=`<circle data-act="category:${p.id}" cx="110" cy="110" r="94" stroke="${p.color}" pathLength="100" stroke-dasharray="${f-gap} ${100-f+gap}" stroke-dashoffset="${-(turn+gap/2)}" transform="rotate(-90 110 110)"><title>${esc(p.name)} · ${amount(p.total)}</title></circle>`;
    turn+=f;return node;
  }).join('');
  return `<div class="ring"><svg viewBox="0 0 220 220" role="img" aria-label="Share of spending by category" fill="none" stroke-width="26">${segments||'<circle cx="110" cy="110" r="94" stroke="#E7EFEB"/>'}</svg><div class="center"><strong>${rows.length}</strong><span>${rows.length===1?'Transaction':'Transactions'}</span></div></div>`;
}
function breakdownCard(rows,full=false){
  const data=breakdown(rows,db.categories);
  const legend=data.map(p=>btn('category:'+p.id,`<i style="background:${p.color}"></i><span class="catname">${esc(p.name)}</span><span class="share">${(100*p.share).toFixed(1)}%</span><b>${amount(p.total)}</b>${ic('ChevronRight',16)}`,'legendrow')).join('');
  return `<section class="card categories ${full?'full':''}"><div class="sectiontitle"><h2>Spending by category</h2>${full?'':btn('nav:Insights','Insights '+ic('ChevronRight',16),'link')}</div>
    ${rows.length?`<div class="breakdown ${data.length<=3?'few':''}">${ring(data,rows)}<div class="legend">${legend}</div></div>${data.some(p=>p.total<0)?'<p class="tiny">Shares use positive category totals after credits.</p>':''}`:
    empty('ChartPie','Your chart starts here','Your expenses will appear here by category.',null)}
  </section>`;
}
function installPrompt(){
  if(!showInstall())return '';
  return `<aside class="install-prompt"><span class="install-icon">${ic('Smartphone',22)}</span><div><strong>Keep Pocketlog on your Home Screen</strong><small>Open it like an app on your iPhone.</small></div>${btn('install','Set up','btn soft','Set up on iPhone')}${iconBtn('dismissinstall','X','Dismiss install tip','dismiss-install')}</aside>`;
}
function overview(rows){
  return `${installPrompt()}<div class="grid"><div class="stack">${hero(rows)}${recent(rows)}</div>${breakdownCard(rows)}</div>`;
}
function transactions(){
  return `<section class="card history"><div class="filters"><div class="search">${ic('Search',19)}<input id="search" type="search" value="${esc(search)}" placeholder="Search transactions" aria-label="Search transactions"></div>
    ${select('filter',[['','All categories'],...db.categories.map(c=>[c.id,c.name])],filter,'Filter category')}
    ${select('kind',[['','All types'],['expense','Expenses'],['credit','Credits']],kind,'Filter type')}
    ${select('paymentFilter',[['','All payment methods'],...Ledger.paymentMethods(db).map(m=>[m.id,m.name]),['unrecorded','Not recorded']],paymentFilter,'Filter payment method')}</div>
    <div id="matches"></div></section>`;
}
function matches(){
  const rows=newest((allTime?view.entries:byMonth(view.entries,period)).filter(e=>
    (!filter||e.category===filter)&&(!paymentFilter||(paymentFilter==='unrecorded'?!e.payment:e.payment===paymentFilter))&&(!kind||(kind==='expense'?e.amount>0:e.amount<0))&&
    (category(e.category).name+' '+e.note+' '+Ledger.paymentName(db,e)+' '+(Math.abs(e.amount)/100).toFixed(2)).toLowerCase().includes(search.toLowerCase().trim())));
  const active=filter||kind||search||paymentFilter;
  $('#matches').innerHTML=`<div class="totalrow"><span>${txCount(rows.length)} ${active?btn('resetFilters','Clear filters','link'):''}</span><strong>Net spent &nbsp; ${amount(sum(rows))}</strong></div>
  <div class="rows">${rows.map(entryRow).join('')||empty('Search','No transactions',active?'Try another search or filter.':'This period has no entries.',active?'resetFilters':'add',active?'Clear filters':'Add expense')}</div>`;
}
function insights(rows){
  const net=sum(rows),gross=sum(rows.filter(e=>e.amount>0)),credits=gross-net;
  const year=period.slice(0,4);
  const months=Array.from({length:12},(_,i)=>{
    const p=shift(year+'-01-'+period.slice(-2),i);
    return {p,value:sum(byMonth(view.entries,p))};
  });
  const max=Math.max(1,...months.map(m=>Math.abs(m.value)));
  const bars=months.map(({p,value})=>btn('jump:'+p,`<span class="barbox"><span class="bar" style="height:${Math.max(2,Math.abs(value)/max*100)}%;${value<0?'background:#DF9166':''}"></span></span><span>${fmt(p,{month:'short'})}</span>`,
    'barcol'+(p===period?' chosen':''),rangeLabel(p)+' · '+amount(value),p>periodNow()?'disabled':'')).join('');
  const elapsed=period===periodNow()?Math.round((parse(today())-parse(period))/86400000)+1:Math.round((parse(last(period))-parse(period))/86400000)+1;
  const countDays=Math.round((parse(last(period))-parse(period))/86400000)+1;
  const metric=(name,v)=>`<div><small>${name}</small><b>${amount(v)}</b></div>`;
  return `<div class="grid insights"><div class="stack">
  <section class="card statcard"><h2>${rangeLabel(period)}</h2><div class="stats">
  ${metric('Expenses',gross)}${metric('Credits',credits)}${metric('Net spent',net)}${metric('Daily average',Math.round(net/elapsed))}
  ${metric(period===periodNow()?'Projected total':'Final total',Math.round(net*countDays/elapsed))}${view.budget?metric('Budget left',view.budget-net):metric('Average per entry',rows.length?Math.round(net/rows.length):0)}
  </div></section>
  <section class="card year"><div class="sectiontitle"><h2>Monthly spending</h2><strong>${year}</strong></div>
    <div class="bars">${bars}</div><div class="between"><span>Year total</span><b>${amount(months.reduce((a,m)=>a+m.value,0))}</b></div>
    <p class="tiny">Select a month to see its categories.${months.some(m=>m.value<0)?' Orange bars show net credits.':''}</p>
  </section></div>${breakdownCard(rows,true)}</div>`;
}
function render(){
  view=db.started?db:example(db);
  const rows=byMonth(view.entries,period);
  chrome();main.innerHTML=toolbar()+(page==='Overview'?overview(rows):page==='Insights'?insights(rows):transactions());
  if(page==='Transactions')matches();
}
function go(name){
  page=name;defaultFilter();render();window.scrollTo(0,0);
}
function periodPicker(year){
  monthYear=year;
  const months=Array.from({length:12},(_,i)=>{
    const p=shift(year+'-01-'+period.slice(-2),i);
    return btn('jump:'+p,fmt(p,{month:'short'}),'choice '+(period===p&&!allTime?'sel':''),rangeLabel(p),p>periodNow()?'disabled':'');
  });
  modal('Choose period',`<div class="yearnav">${iconBtn('older','ChevronLeft','Previous year','',year<=1900?'disabled':'')}<b>${year}</b>${iconBtn('newer','ChevronRight','Next year','',year>=Number(periodNow().slice(0,4))?'disabled':'')}</div>
  <div class="monthgrid">${months.join('')}</div><div class="pair">${btn('current','This month','btn soft')}${page==='Transactions'?btn('all','All time','btn soft'):''}</div>`,'compact');
}

function startEntry(entry){
  if(entry&&!db.started){
    const c=category(entry.category);
    modal('Sample transaction',`<div class="sampleinfo">${chip(c)}<div><h3>${esc(entry.note)}</h3><p>${esc(c.name)} · ${prettyDate(entry.date)}</p></div><b>${amount(entry.amount)}</b></div>
      <p>These examples let you explore Pocketlog. Your first saved expense or credit replaces all sample transactions.</p>${btn('add',ic('Plus')+'Add expense','btn primary wide')}`,'compact');
    return;
  }
  if(!db.paymentMethods){pendingPaymentEntry=entry||null;paymentSetup('entry');return;}
  const date=period===periodNow()||allTime||!db.started?today():last(period);
  draft=entry?{...entry,credit:entry.amount<0,input:String(Math.abs(entry.amount)/100)}:
    {input:'',credit:false,category:db.categories[0].id,date,note:'',payment:''};
  entryForm();
}
function entryForm(){
  const d=draft;
  const shortName=c=>c.name==='Food & dining'?'Food':c.name==='Entertainment'?'Leisure':c.name;
  const cats=db.categories.map(c=>btn('pick:'+c.id,chip(c,18)+`<span>${esc(shortName(c))}</span>`,'categorybtn '+(d.category===c.id?'sel':''),c.name,`aria-pressed="${d.category===c.id}"`)).join('');
  const methods=Ledger.paymentMethods(db).map(m=>btn('pay:'+m.id,esc(m.name),'choice payment-choice '+(d.payment===m.id?'sel':''),m.name,`aria-pressed="${d.payment===m.id}"`)).join('');
  const keys=['1','2','3','4','5','6','7','8','9','.','0','del'];
  modal(d.id?'Edit transaction':'Add expense',`
    <div class="entry-scroll"><div class="segment" aria-label="Transaction type">${['Expense','Credit'].map((v,i)=>btn('type:'+i,v,Number(d.credit)===i?'current':'',v,`aria-pressed="${Number(d.credit)===i}"`)).join('')}</div>
    <div class="entry-amt" aria-live="polite" aria-label="Amount"><span>${symbol()}</span><output id="digits"></output></div>
    <div class="when">
      ${btn('when:0','Today','choice')+btn('when:1','Yesterday','choice')}
      <label class="choice cal">${ic('CalendarDays',16)}<span id="dateLabel">Pick date</span><input type="date" min="1900-01-01" max="${today()}" id="date" aria-label="Pick date" value="${d.date}"></label>
    </div>
    <div class="category-label"><span>Category</span><span id="chosenCategory">${esc(category(d.category).name)}</span></div><div class="categorygrid" aria-label="Categories">${cats}</div>
    <label class="note">${ic('Pencil',16)}<input type="text" autocomplete="off" id="note" placeholder="Add a note (optional)" aria-label="Note" maxlength="500" value="${esc(d.note)}"></label>
    <div class="category-label payment-label"><span>Payment method</span><span id="chosenPayment">${d.payment?esc(Ledger.paymentName(db,d)):'Choose one'}</span></div><div class="paymentgrid" aria-label="Payment methods">${methods}</div>
    <div class="keypad">${keys.map(v=>btn('key:'+v,v==='del'?ic('Delete',23):v,'',v==='del'?'Backspace':'')).join('')}</div>
    </div><div class="entry-footer"><div class="savebar">${d.id?iconBtn('remove','Trash2','Delete transaction','remove'):''}${btn('save','','btn primary wide')}</div>
    ${db.started?'':'<p class="tiny centertext">Your first save clears all sample transactions.</p>'}</div>`,'entry');
  updateEntry();
}
function updateEntry(){
  const d=draft;
  if(!d.id)$('#sheettitle').textContent=d.credit?'Add credit':'Add expense';
  const [whole,fraction]=d.input.split('.');
  const text=Number(whole).toLocaleString(db.currency==='INR'?'en-IN':'en-US')+(fraction!==undefined?'.'+fraction:'');
  $('#digits').textContent=text;
  $('.entry-amt').classList.toggle('smaller',text.length>=10);
  $('.entry-amt').classList.toggle('green',d.credit);
  $('#digits').classList.toggle('faded',!d.input);
  $('#date').value=d.date;
  const when=d.date===today()?0:d.date===shift(today(),0,-1)?1:2;
  $('#dateLabel').textContent=when===2?short(d.date):'Pick date';
  sheet.querySelectorAll('.when .choice').forEach((b,i)=>b.classList.toggle('sel',when===i));
  sheet.querySelectorAll('.segment button').forEach((b,i)=>{const selected=Number(d.credit)===i;b.classList.toggle('current',selected);b.setAttribute('aria-pressed',String(selected))});
  $('#chosenCategory').textContent=category(d.category).name;
  sheet.querySelectorAll('.categorybtn').forEach(b=>{
    const picked=b.dataset.act==='pick:'+d.category;b.classList.toggle('sel',picked);b.setAttribute('aria-pressed',String(picked));
  });
  $('#chosenPayment').textContent=d.payment?Ledger.paymentName(db,d):'Choose one';
  sheet.querySelectorAll('.payment-choice').forEach(b=>{
    const picked=b.dataset.act==='pay:'+d.payment;b.classList.toggle('sel',picked);b.setAttribute('aria-pressed',String(picked));
  });
  const save=$('[data-act="save"]');
  const value=moneyValue(d.input);
  const label=d.id?'Save changes':d.credit?'Save credit':'Save expense';
  save.textContent=label+(value?' · '+symbol()+(value/100).toLocaleString(db.currency==='INR'?'en-IN':'en-US',{maximumFractionDigits:2}):'');
  save.disabled=!Ledger.paymentMethods(db).some(m=>m.id===d.payment)||!moneyValue(d.input)||!d.date||d.date>today()||d.date<'1900-01-01';
}
function press(v){
  if(v==='del')draft.input=draft.input.slice(0,-1);
  else if(v==='.') {if(!draft.input.includes('.'))draft.input=(draft.input||'0')+'.'}
  else{
    const raw=(draft.input+v).replace(/^0(\d)/,'$1');
    if(moneyValue(raw)!==null)draft.input=raw;
  }
  updateEntry();
}
async function saveEntry(){
  const d=draft,v=moneyValue(d.input);
  if(!Ledger.paymentMethods(db).some(m=>m.id===d.payment)||!v||!d.date||d.date>today()||d.date<'1900-01-01')return;
  const entry={id:d.id||id(),amount:d.credit?-v:v,category:d.category,payment:d.payment,note:d.note.trim(),created:d.created||Date.now(),date:d.date};
  const next={...db,started:true,entries:[...db.entries.filter(e=>e.id!==entry.id),entry]};
  await commit(next,d.id?'Changes saved':d.credit?'Credit saved':'Expense saved',()=>{
    if(!d.id||cycle(entry.date,db.start)!==period&&!allTime){
      defaultFilter();period=cycle(entry.date,db.start);
    }
  });
}
function settings(){
  const row=(a,icon,name,value='')=>btn(a,ic(icon,19)+`<span>${name}</span><small>${value}</small>`+ic('ChevronRight',16),'setting');
  modal('Settings',`<div class="settings">
    ${row('quick','SmartphoneNfc','Back Tap &amp; Shortcuts')}
    ${row('payments','CreditCard','Payment methods',db.paymentMethods?db.paymentMethods.length:'Set up once')}
    ${bridge?'':row('sync','ArrowLeftRight','Cloud sync',PocketSync.config()?cloudStatus||'Connected':'Set up')}
    ${row('budget','Wallet','Monthly budget',db.budget?amount(db.budget):'Set budget')}
    ${row('preferences','SlidersHorizontal','Currency & cycle',db.currency)}
    ${row('categories','LayoutGrid','Categories',db.categories.length)}
    ${row('export','FileDown','Export CSV')}
    ${db.started?row('backup','Download','Save backup'):row('fresh','RotateCcw','Clear sample data')}
    ${row('restore','Upload','Restore backup')}
    ${bridge?'':row('install','Smartphone',standalone()?'Home Screen setup':'Add to Home Screen')}
    </div><p class="privacy">${ic('LockKeyhole',17)}<span>${!bridge&&PocketSync.config()?'Sync is enabled. Your private cloud database stores the ledger; this device keeps a local copy.':'Your records stay on this device until cloud sync is connected.'} Save a backup before clearing data or switching devices.</span></p>`);
}
function paymentSetup(back='settings'){
  paymentReturn=back;
  const methods=Ledger.defaultPayments().map(m=>db.paymentMethods?db.paymentMethods.find(x=>x.id===m.id)||{...m,name:''}:m);
  const primary=Ledger.quickPayment(db)?.id||'pm1';
  const fields=methods.map((m,i)=>`<label class="payment-field"><span>${i+1}.</span><input type="text" class="method-name" id="method-${m.id}" maxlength="32" autocomplete="off" aria-label="Payment method ${i+1}" placeholder="${i===5?'Optional sixth method':'Method '+(i+1)}" value="${esc(m.name)}"></label>`).join('');
  modal(db.paymentMethods?'Payment methods':'Set up payment methods',`<p>${db.paymentMethods?'Rename your methods or change the Back Tap default. Renaming updates the label on existing transactions.':'Confirm or customize five or six payment methods once. They will appear when you add an expense.'}</p>
  <div class="method-fields">${fields}</div>
  <label>Default for Back Tap${select('quickPay',methods.map((m,i)=>[m.id,m.name||'Method '+(i+1)]),primary,'Default payment method')}</label>
  <p class="tiny">Manual expenses require a choice. Back Tap logs using the selected default. Leave the sixth blank if you only need five.</p>
  ${btn('savepayments',db.paymentMethods?'Save methods':'Confirm methods','btn primary wide')}`,'quick',back==='entry'?'':back);
}
function savePayments(){
  const methods=Ledger.defaultPayments().map(m=>({...m,name:$('#method-'+m.id).value.trim()}));
  if(methods.slice(0,5).some(m=>!m.name))return toast('Enter names for at least the first five methods.');
  const enabled=methods.filter(m=>m.name);
  if(new Set(enabled.map(m=>m.name.toLowerCase())).size!==enabled.length)return toast('Use unique payment method names.');
  if(db.entries.some(e=>e.payment&&!enabled.some(m=>m.id===e.payment)))return toast('A method used by a transaction cannot be removed. Rename it instead.');
  const quickPayment=$('#quickPay').value;
  if(!enabled.some(m=>m.id===quickPayment))return toast('Choose an enabled default for Back Tap.');
  const next={...db,paymentMethods:enabled,quickPayment};
  const after=paymentReturn,entry=pendingPaymentEntry;pendingPaymentEntry=null;
  commit(next,'Payment methods saved',()=>{if(after==='entry')startEntry(entry);else if(after==='quick')quickSettings();else settings()});
}
function quickPaySelect(){
  return select('quickPayment',Ledger.paymentMethods(db).map(m=>[m.id,m.name]),Ledger.quickPayment(db)?.id,'Default payment method');
}
function syncForm(){
  const cfg=PocketSync.config();
  modal('Cloud sync',cfg?`<div class="quickintro"><div><b>${esc(cloudStatus||'Connected')}</b><span>Your connected private cloud ledger is the source of truth. Refresh to retrieve Back Tap expenses.</span></div></div>
    ${btn('syncnow','Refresh from cloud','btn primary wide')}${btn('syncoff','Disconnect this device','btn soft wide')}
    <p class="tiny">Disconnecting keeps this device’s last synced copy. It does not delete the cloud database. Save a backup before changing sync accounts.</p>`:
    `<p>Connect your deployed Google Apps Script endpoint (Notion or Google Sheets). Your database must remain private. Never add the sync key to GitHub.</p>
    <label>Deployment URL<input class="boxinput" id="syncurl" type="url" autocomplete="off" maxlength="200" placeholder="https://script.google.com/macros/s/…/exec"></label>
    <label>Private sync key<input class="boxinput" id="synctoken" type="password" autocomplete="off" maxlength="150" placeholder="Paste sync key"></label>
    ${btn('syncon','Connect &amp; sync','btn primary wide')}
    <p class="tiny">If your cloud ledger is new, this device’s records are uploaded. If the cloud already contains different data, your device is not overwritten until you save a backup and confirm replacement.</p>`,'quick','settings');
}
let pendingCloud=null;
async function connectSync(){
  const cfg={url:$('#syncurl').value.trim(),token:$('#synctoken').value.trim()};
  if(!PocketSync.validUrl(cfg.url)||cfg.token.length<64)return toast('Check your deployment URL and sync key.');
  busy=true;
  try{
    let {db:remote}=await PocketSync.request(cfg,'read');
    const isNew=remote===null;
    if(isNew)remote=(await PocketSync.request(cfg,'init',{db:{...db,started:true}})).db;
    if(!remote)throw Error('Missing cloud data');
    if(!isNew&&db.entries.length&&JSON.stringify(db)!==JSON.stringify(remote)){
      pendingCloud={cfg,remote};
      busy=false;
      modal('Use the cloud ledger?',`<p>The cloud has ${txCount(remote.entries.length)}. This device has ${txCount(db.entries.length)}. Download a backup of this device first, then choose to use the cloud ledger; records are not merged automatically.</p>
        ${btn('cloudbackup','Download device backup','btn soft wide')}${btn('cloudaccept','Use cloud ledger','btn primary wide')}${btn('sync','Cancel','btn soft wide')}`,'quick','settings');
      return;
    }
    acceptCloud(cfg,remote);
  }catch(e){toast('Could not connect. Check the key, deployed URL, sharing settings and internet.');}
  finally{busy=false;}
}
function acceptCloud(cfg,remote){
  // Verify again on the next refresh; this local cache is never uploaded implicitly.
  localStorage.setItem(key,JSON.stringify(remote));PocketSync.save(cfg);
  db=remote;cloudStatus='Synced';period=periodNow();defaultFilter();pendingCloud=null;close();render();toast('Cloud sync connected');
}
async function syncNow(){
  if(busy)return;busy=true;
  try{
    const {db:remote}=await PocketSync.request(PocketSync.config(),'read');
    if(!remote)throw Error('Missing cloud ledger');
    db=remote;localStorage.setItem(key,JSON.stringify(db));cloudStatus='Synced';defaultFilter();period=periodNow();close();render();toast('Cloud ledger updated');
  }catch{cloudStatus='Offline / not synced';toast('Could not refresh from the cloud. Check connection.');}
  finally{busy=false;}
}
async function copyPrivate(value){
  try{await navigator.clipboard.writeText(value);toast('Copied. Keep your key private.');}
  catch{toast('Copy unavailable. Use the value from Google Apps Script settings.');}
}
function budgetForm(){
  modal('Monthly budget',`<p>Set a spending limit for each month. Leave it blank to remove the limit.</p>
    <label class="boxinput"><b>${symbol()}</b><input id="limit" inputmode="decimal" type="text" value="${db.budget?db.budget/100:''}" placeholder="0.00" maxlength="13" aria-label="Monthly budget amount"></label>
    <p class="tiny">The budget follows your monthly cycle.${!db.started?' Sample transactions will be cleared when you save.':''}</p>
    ${btn('limit','Save budget','btn primary wide')}`,'compact');
}
function preferences(){
  const list=Object.entries(currencies).map(([k,v])=>[k,k+'  ·  '+v]);
  modal('Currency & cycle',`<label>Currency${select('currency',list,db.currency)}</label><p class="tiny">This changes the currency label for every entry. Amounts stay the same.</p>
    <label>First day of each month${select('cycle',Array.from({length:28},(_,i)=>[i+1,'Day '+(i+1)]),db.start)}</label>
    <p class="tiny">Choose your payday to align totals, charts and budgets with your pay cycle.</p>${btn('setprefs','Save settings','btn primary wide')}`,'compact','settings');
}
function categoriesForm(){
  modal('Categories',`<div class="settings categoriesList">${db.categories.map(c=>btn('editcat:'+c.id,chip(c,17)+`<span>${esc(c.name)}</span>`+ic('Pencil',16),'setting')).join('')}</div>
    ${btn('newcat',ic('Plus')+'New category','btn soft wide')}`,'','settings');
}
function editCategory(c){
  categoryDraft=c?{...c}:{icon:icons[0],color:palette[db.categories.length%palette.length],name:''};
  const d=categoryDraft;
  const canDelete=c&&db.categories.length>1&&!db.entries.some(e=>e.category===c.id);
  modal(c?'Edit category':'New category',`<label>Name<input id="catname" class="field" type="text" placeholder="Category name" maxlength="32" value="${esc(d.name)}"></label>
    <label>Colour</label><div class="swatches">${palette.map((s,i)=>btn('color:'+i,s===d.color?ic('Check',17):'','swatch','Colour '+(i+1),`style="background:${s}"`)).join('')}</div>
    <label>Icon</label><div class="icongrid">${icons.map(k=>btn('icon:'+k,ic(k),'choice '+(k===d.icon?'sel':''),k)).join('')}</div>
    ${c&&!canDelete?'<p class="tiny">Only unused categories can be removed. Keep at least one category.</p>':''}
    ${!db.started?'<p class="tiny">Saving category changes clears sample transactions.</p>':''}
    <div class="savebar">${canDelete?iconBtn('deletecat','Trash2','Delete category','remove'):''}${btn('savecat','Save category','btn primary wide')}</div>`,'','categories');
}
function saveCategory(remove=false){
  const d=categoryDraft;
  if(!remove){
    d.name=$('#catname').value.trim();
    if(!d.name||db.categories.some(c=>c.id!==d.id&&c.name.toLowerCase()===d.name.toLowerCase())){toast('Enter a unique category name.');return}
  }
  const categories=remove?db.categories.filter(c=>c.id!==d.id):d.id?db.categories.map(c=>c.id===d.id?d:c):[...db.categories,{...d,id:id()}];
  const next={...db,started:true,categories};
  if(remove&&db.quickCategory===d.id)delete next.quickCategory;
  return commit(next,remove?'Category deleted':'Category saved',()=>{if(remove&&filter===d.id)filter=''});
}
function exportForm(){
  const y=period.slice(0,4);
  const type=page==='Transactions'&&allTime?'all':'month';
  range={type,year:y,start:period,end:last(period)};
  const options=[['month',rangeLabel(period)],['year','Calendar year · '+y],['all','All time'],['custom','Custom dates']];
  modal('Export CSV',`<label>Date range${select('exportType',options,type,'Date range')}</label>
    <div id="custom" class="pair" hidden><label>From<input type="date" id="from" value="${period}" min="1900-01-01"></label><label>To<input type="date" id="to" value="${last(period)}" min="1900-01-01"></label></div>
    <label>Category${select('exportCategory',[['','All categories'],...db.categories.map(c=>[c.id,c.name])],filter,'Export category')}</label>
    <label>Payment method${select('exportPayment',[['','All methods'],...Ledger.paymentMethods(db).map(m=>[m.id,m.name]),['unrecorded','Not recorded']],paymentFilter,'Export payment method')}</label>
    <div id="preview"></div><p class="tiny">Includes date, type, category, amount, currency, note and payment method. Credits use negative amounts.${db.started?'':' This file contains sample data.'}</p>
    ${btn('download',ic('Download',19)+(bridge?'Share CSV':'Download CSV'),'btn primary wide')}
    ${!bridge&&navigator.share?btn('share',ic('Share',17)+'Share CSV','btn soft wide more'):''}`,'compact');
  if(!bridge&&navigator.share&&!canShare(new File(['test'],'test.csv',{type:'text/csv'})))$('[data-act="share"]').remove();
  exportPreview();
}
function exportPreview(){
  range.type=$('#exportType').value;
  $('#custom').hidden=range.type!=='custom';
  const bounds={month:[period,last(period)],year:[range.year+'-01-01',range.year+'-12-31'],all:['1900-01-01','9999-12-31'],custom:[$('#from').value,$('#to').value]};
  [range.start,range.end]=bounds[range.type];
  const cat=$('#exportCategory').value, pay=$('#exportPayment').value;
  const bad=!range.start||!range.end||range.start>range.end||range.start<'1900-01-01'||range.end.length!==10;
  range.rows=bad?[]:between(view.entries,range.start,range.end).filter(e=>(!cat||e.category===cat)&&(!pay||(pay==='unrecorded'?!e.payment:e.payment===pay)));
  $('#preview').innerHTML=bad?'Choose a valid date range.':`<span>${txCount(range.rows.length)}</span><strong>${amount(sum(range.rows))}</strong>`;
  sheet.querySelectorAll('[data-act="download"],[data-act="share"]').forEach(b=>b.disabled=!range.rows.length);
}
const canShare=file=>navigator.canShare?.({files:[file]});
async function writeFile(text,name,type,share=false){
  try{
    if(bridge){
      await bridge.postMessage({type:'export',name,text});
    }else{
      const file=new File([text],name,{type});
      if(share&&canShare(file))await navigator.share({files:[file]});
      else{
        const url=URL.createObjectURL(file);
        const a=document.createElement('a');a.href=url;a.download=name;
        document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
      }
    }
    close();
  }catch(error){if(error.name!=='AbortError')toast('Could not export. Try saving to Files.')}
}
async function restore(file){
  if(!file)return;
  try{
    backup=JSON.parse(await file.text());
    if(!valid(backup)||!backup.started)throw new Error();
    confirmBox('Restore this backup?',`Replace the current records, categories and settings with ${txCount(backup.entries.length)} from the backup (${esc(backup.currency)}). This cannot be undone.`,'restoreConfirm','Restore',true,'settings');
  }catch{toast('Choose a valid Pocketlog JSON backup.')}
}
let captureBatch=null;
function quickSelect(){
  return select('quickCategory',db.categories.map(c=>[c.id,c.name]),Ledger.quickDestination(db).id,'Quick category');
}
function quickSettings(){
  captureBatch=null;
  if(!db.paymentMethods){paymentSetup('quick');return;}
  const cfg=!bridge&&PocketSync.config();
  if(cfg){
    modal('Back Tap &amp; Shortcuts',`<div class="quickintro">${ic('SmartphoneNfc',26)}<div><b>Double tap, enter the cost, tap Done.</b><span>Send an expense directly to your private cloud ledger without opening Pocketlog.</span></div></div>
      <label>Quick category${quickSelect()}</label>
      <label>Quick payment method${quickPaySelect()}</label>
      ${btn('savequick','Save quick defaults','btn primary wide')}
      <div class="guide"><h3>Set up once on iPhone</h3><ol>
      <li>In Shortcuts, create <b>Quick Expense</b>.</li>
      <li>Add <b>Ask for Input</b> (Number), prompt “How much?”</li>
      <li>Add <b>Current Date</b>; format it as <code>yyyy-MM-dd</code> for Date. Format Current Date again as <code>yyyyMMddHHmmssSSS</code> for ID. Append a Random Number to the latter in a Text action for a unique ID.</li>
      <li>Add a <b>URL</b> action and paste the deployment URL below.</li>
      <li>Add <b>Get Contents of URL</b>. Set Method to POST and Request Body to JSON. Add five fields: <code>action</code> = quick (Text), <code>token</code> = your sync key (Text), <code>amount</code> = Provided Input (Number), <code>date</code> = formatted date (Text), <code>id</code> = unique ID (Text).</li>
      <li>Get Dictionary Value <code>ok</code> from the response, and show “Expense saved” only if true. Otherwise show the response error. Test once.</li>
      <li>Go to Settings → Accessibility → Touch → Back Tap → Double Tap → Quick Expense.</li>
      </ol></div>
      <div class="quickactions">${btn('copyurl','Copy deployment URL','btn soft wide')}${btn('copytoken','Copy private sync key','btn soft wide')}</div>
      <p class="tiny">Keep your key private. Your connected dashboard refreshes when opened or every minute while visible. Internet is required for quick cloud logging.</p>
      ${btn('quickfile','Import older shortcut file','btn soft wide')}`,'quick','settings');return;
  }
  const setup=`<li>Open iPhone <b>Settings → Accessibility → Touch → Back Tap → Double Tap</b>. Under Shortcuts, select <b>Quick Expense</b>.</li>`;
  const intro=`<div class="quickintro">${ic('SmartphoneNfc',26)}<div><b>Double tap, enter the cost, tap Done.</b><span>${bridge?'Saves to Pocketlog in the background.':'Shortcuts saves to a text file. Import it here when you want to update your totals.'}</span></div></div>`;
  if(bridge){
    modal('Back Tap &amp; Shortcuts',intro+`
    <label>Quick category${quickSelect()}</label>
    <div class="guide"><h3>Set up once</h3><ol>
    <li>In Shortcuts, tap <b>+</b> and add the <b>Quick Expense</b> action from Pocketlog.</li>
    <li>Touch and hold <b>Amount</b> and choose <b>Ask Each Time</b>. Name your shortcut <b>Quick Expense</b> and save it.</li>
    ${setup}</ol>
    <p class="tiny">You can also say “Siri, quick expense in Pocketlog.” To choose a category every time, use Log Expense instead. iOS may ask you to unlock your phone.</p></div>
    ${btn('savequick','Save quick category','btn primary wide')}`,'quick','settings');
    return;
  }
  modal('Back Tap &amp; Shortcuts',intro+`
    <div class="quickactions">${btn('quickfile',ic('Upload',18)+'Import shortcut file','btn primary wide')}
    ${btn('quickpaste','Paste entries','btn soft wide')}</div>
    <div class="guide"><h3>Set up once on iPhone</h3><ol>
    <li>In <b>Shortcuts</b>, tap <b>+</b> and name the shortcut <b>Quick Expense</b>.</li>
    <li>Add <b>Ask for Input</b>. Choose <b>Number</b> and enter the prompt “How much?”</li>
    <li>Add <b>Format Date</b>. Set its input to <b>Current Date</b>. Use this custom format
      <code>yyyy-MM-dd HH:mm:ss</code></li>
    <li>Add <b>Text</b>. Insert the two variables shown below with a vertical bar between them.
      <div class="tokens"><span>Formatted Date</span> | <span>Provided Input</span></div>
      Choose the output of Ask for Input for the second variable.</li>
    <li>Add <b>Append to Text File</b>. Append the Text result to <b>Pocketlog.txt</b> in your Shortcuts folder. Turn on <b>Make New Line</b>. Save the shortcut and test it.</li>
    ${setup}</ol></div>
    <p class="tiny">Keep the same file and append new lines. Importing it again skips entries already added. Your chosen Files folder may sync through iCloud.</p>`,'quick','settings');
}
function pasteCaptures(){
  modal('Paste entries',`<p>Paste the lines from your Shortcuts file. Each line contains a date and time, a vertical bar and the amount.</p>
  <textarea id="quicktext" aria-label="Shortcut entries" rows="5" maxlength="2000000" placeholder="${today()} 12:30:00|150.50" spellcheck="false"></textarea>
  ${btn('reviewpaste','Review entries','btn primary wide')}`,'quick','quick');
}
async function readCaptureFile(file){
  if(!file)return;
  const parent=$('.quickactions');
  if(file.size>2000000){toast('Choose a text file smaller than 2 MB.');return}
  try{
    const text=await file.text();
    if(parent&&parent.isConnected)reviewCaptures(text);
  }catch{toast('Could not read the file. Try pasting your entries.')}
}
function reviewCaptures(text){
  const batch=Ledger.capturePreview(text,db);
  if(batch.bad.length){
    const lineText=batch.bad.slice(0,5).join(', ')+(batch.bad.length>5?'…':'');
    modal('Check your entries',`<p>Nothing was imported. Check the date, time and positive amount on ${batch.bad.length===1?'line':'lines'} ${lineText}.</p>
      <p class="tiny">Use one line per purchase, like this</p><code>${today()} 12:30:00|150.50</code>
      ${btn('fixpaste','Edit entries','btn primary wide more')}`,'quick','quick');
    $('[data-act="fixpaste"]').onclick=()=>{
      pasteCaptures();$('#quicktext').value=text;
    };
    return;
  }
  if(!batch.rows.length){
    modal(batch.skipped?'Already up to date':'No expenses found',`<p>${batch.skipped?'All entries in this file have been processed.':'Choose a text file with one purchase per line.'}</p>${btn('quick','Back to Shortcuts','btn soft wide')}`,'quick');
    return;
  }
  captureBatch=batch;
  const sorted=newest(batch.rows);
  const items=sorted.slice(0,8).map(e=>`<div class="between"><span>${e.date} · ${e.id.slice(11,13)}:${e.id.slice(13,15)}</span><b>${amount(e.amount,true)}</b></div>`).join('');
  modal('Review expenses',`<div class="quickintro"><div><b>${txCount(batch.rows.length)} · ${amount(sum(batch.rows),true)}</b><span>${batch.skipped?batch.skipped+' already processed. ':''}All values use ${db.currency}.</span></div></div>
  <div class="quickitems">${items}${sorted.length>8?'<p class="tiny">And '+(sorted.length-8)+' earlier entries</p>':''}</div>
  <label>Quick category${quickSelect()}</label><label>Payment method for imported expenses${select('importPayment',[['','Not recorded'],...Ledger.paymentMethods(db).map(m=>[m.id,m.name])],'','Payment method for imported expenses')}</label><p class="tiny">You can edit each category and payment method later.${!db.started?' Importing clears the samples.':''}</p>
  ${btn('importquick','Import expenses','btn primary wide')}`,'quick','quick');
}
function importCaptures(){
  if(!captureBatch?.rows.length)return;
  const quickCategory=$('#quickCategory').value;
  const pay=$('#importPayment').value;
  const rows=captureBatch.rows.map(e=>({...e,category:quickCategory,...(pay?{payment:pay}:{})}));
  const lastEntry=newest(rows)[0];
  const next={...db,started:true,quickCategory,entries:db.entries.concat(rows)};
  commit(next,txCount(rows.length)+' imported',()=>{
    period=cycle(lastEntry.date,db.start);page='Overview';defaultFilter();window.scrollTo(0,0);
  });
}
function backupForm(){
  const text=JSON.stringify(db),file=new File([text],'Pocketlog-'+today()+'.json',{type:'application/json'});
  const share=!!navigator.share&&canShare(file);
  modal('Save backup',`<p>Save all ${txCount(db.entries.length)}, categories, budget and settings as a JSON file. Restore it on another device or in the Home Screen app.</p>
    ${share?btn('backupShare',ic('Share',19)+'Share or save to Files','btn primary wide'):''}
    ${btn('backupDownload',ic('Download',19)+(bridge?'Share backup':'Download backup'),'btn '+(share?'soft more':'primary')+' wide')}
    <p class="tiny">This file contains your private spending records. Keep it somewhere safe.</p>`,'compact','settings');
}
function install(){
  const steps=[
    'Open your Pocketlog link in Safari on your iPhone.',
    'Tap the Share button (the square with an upward arrow). Scroll down and tap Add to Home Screen. If you do not see it, look under Edit Actions.',
    'Choose “Open as Web App” if shown, then tap Add.',
    'Launch Pocketlog from the new icon. Start adding expenses there. If you already logged expenses in Safari, save a backup there first, then restore it inside the Home Screen app.'
  ];
  modal('Add to Home Screen',`${standalone()?'<div class="quickintro"><div><b>You’re already using the Home Screen app.</b><span>Keep recording expenses here.</span></div></div>':`<p class="install-note">${isAppleMobile()?'Use Safari to install Pocketlog; no App Store download is needed.':'On your iPhone, open this same Pocketlog link in Safari.'}</p>`}
    <ol class="install-steps">${steps.map(s=>'<li>'+s+'</li>').join('')}</ol>
    <p class="tiny">Use Settings → Cloud sync to connect your private cloud database on each device, or save and restore a backup to move records manually.</p>${btn('close','Done','btn primary wide')}`,'compact','settings');
}
function handle(action,el){
  if(busy)return;
  const [a,v]=action.split(':');
  switch(a){
    case 'nav':go(v);break;
    case 'jump':period=v;allTime=false;close();render();break;
    case 'current':period=periodNow();allTime=false;close();render();break;
    case 'all':allTime=true;close();render();break;
    case 'prev':case 'next':period=shift(period,a==='prev'?-1:1);allTime=false;render();break;
    case 'month':periodPicker(Number(period.slice(0,4)));break;
    case 'older':case 'newer':periodPicker(monthYear+(a==='older'?-1:1));break;
    case 'hide':hidden=!hidden;render();break;
    case 'fresh':confirmBox('Clear sample data?','Start with an empty tracker. Your currency and cycle settings will be kept.','clear','Start fresh');break;
    case 'clear':commit({...db,started:true},'Ready for your first expense',()=>{period=periodNow();defaultFilter()});break;
    case 'category':defaultFilter();filter=v;page='Transactions';render();window.scrollTo(0,0);break;
    case 'resetFilters':search='';filter='';kind='';paymentFilter='';render();break;
    case 'add':startEntry();break;
    case 'entry':startEntry(view.entries.find(e=>e.id===v));break;
    case 'close':close();break;
    case 'type':draft.credit=v==='1';updateEntry();break;
    case 'when':draft.date=shift(today(),0,-Number(v));updateEntry();break;
    case 'pick':draft.category=v;updateEntry();break;
    case 'pay':draft.payment=v;updateEntry();break;
    case 'key':press(v);break;
    case 'save':saveEntry();break;
    case 'remove':confirmBox('Delete transaction?','This entry will be removed from your history and totals.','delete','Delete',true,'editagain');break;
    case 'editagain':entryForm();break;
    case 'delete':commit(Ledger.withoutEntry(db,draft.id),'Transaction deleted');break;
    case 'settings':settings();break;
    case 'payments':paymentSetup();break;
    case 'savepayments':savePayments();break;
    case 'sync':pendingCloud=null;syncForm();break;
    case 'syncon':connectSync();break;
    case 'syncnow':syncNow();break;
    case 'syncoff':confirmBox('Disconnect this device?','Your local copy and cloud ledger will be kept.','syncoffyes','Disconnect',false,'sync');break;
    case 'syncoffyes':PocketSync.disconnect();cloudStatus='';close();render();toast('Cloud sync disconnected');break;
    case 'cloudbackup':writeFile(JSON.stringify(db),'Pocketlog-before-sync-'+today()+'.json','application/json',false);break;
    case 'cloudaccept':if(pendingCloud){acceptCloud(pendingCloud.cfg,pendingCloud.remote);refresh()}break;
    case 'copyurl':copyPrivate(PocketSync.config().url);break;
    case 'copytoken':copyPrivate(PocketSync.config().token);break;
    case 'budget':budgetForm();break;
    case 'limit':{
      const val=$('#limit').value.trim().replace(/,(?=\d{3}(?:\.|$)|\d{2},)/g,'').replace(',','.');
      const budget=val?moneyValue(val):0;
      if(budget===null)return toast('Enter an amount with up to two decimal places.');
      commit({...db,budget,started:true},budget?'Budget saved':'Budget removed');break;
    }
    case 'preferences':preferences();break;
    case 'setprefs':commit({...db,start:Number($('#cycle').value),currency:$('#currency').value},'Settings saved',()=>{period=periodNow();defaultFilter()});break;
    case 'categories':categoriesForm();break;
    case 'editcat':editCategory(category(v));break;
    case 'newcat':editCategory();break;
    case 'icon':categoryDraft.icon=v;sheet.querySelectorAll('.icongrid button').forEach(b=>b.classList.toggle('sel',b===el));break;
    case 'color':categoryDraft.color=palette[Number(v)];sheet.querySelectorAll('.swatch').forEach(b=>b.innerHTML=b===el?ic('Check',17):'');break;
    case 'savecat':saveCategory();break;
    case 'deletecat':confirmBox('Delete category?',`Remove ${esc(categoryDraft.name)} from the list of categories?`,'deletecatyes','Delete',true,'categories');break;
    case 'deletecatyes':saveCategory(true);break;
    case 'export':exportForm();break;
    case 'download':case 'share':{
      const suffix=range.type==='all'?'all':range.start+'_'+range.end;
      writeFile(csv(range.rows,db),'Pocketlog-'+(db.started?'':'sample-')+suffix+'.csv','text/csv',a==='share');break;
    }
    case 'backup':backupForm();break;
    case 'backupShare':case 'backupDownload':writeFile(JSON.stringify(db),'Pocketlog-'+today()+'.json','application/json',a==='backupShare');break;
    case 'restore':$('#file').value='';$('#file').click();break;
    case 'restoreConfirm':commit(backup,'Backup restored',()=>{period=periodNow();go('Overview');backup=null});break;
    case 'quick':quickSettings();break;
    case 'savequick':commit({...db,quickCategory:$('#quickCategory').value,...($('#quickPayment')?{quickPayment:$('#quickPayment').value}:{})},'Quick defaults saved');break;
    case 'quickfile':$('#capturefile').value='';$('#capturefile').click();break;
    case 'quickpaste':pasteCaptures();break;
    case 'reviewpaste':reviewCaptures($('#quicktext').value);break;
    case 'importquick':importCaptures();break;
    case 'install':install();break;
    case 'dismissinstall':installDismissed=true;try{localStorage.setItem('pocketlog-install-dismissed','1')}catch{}render();break;
    case 'retry':location.reload();break;
  }
}
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-act]');
  if(el&&!el.disabled)handle(el.dataset.act,el);
  else if(e.target===sheet&&!busy){
    const r=sheet.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();
  }
});
document.addEventListener('input',({target:t})=>{
  if(t.id==='search'){search=t.value;matches()}
  if(t.id==='note')draft.note=t.value;
  if(t.classList.contains('method-name')){const opt=[...$('#quickPay').options].find(o=>o.value===t.id.slice(7));if(opt)opt.textContent=t.value.trim()||'Method '+opt.value.slice(2);}
});
document.addEventListener('change',({target:t})=>{
  if(t.id==='filter'){filter=t.value;matches()}
  if(t.id==='kind'){kind=t.value;matches()}
  if(t.id==='paymentFilter'){paymentFilter=t.value;matches()}
  if(t.id==='date'){draft.date=t.value;updateEntry()}
  if(['from','to','exportCategory','exportPayment','exportType'].includes(t.id))exportPreview();
  if(t.id==='file')restore(t.files[0]);
  if(t.id==='capturefile')readCaptureFile(t.files[0]);
});
sheet.addEventListener('cancel',e=>{e.preventDefault();if(!busy)close()});
document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||busy)return;
  if(e.target.tagName==='INPUT'){
    if(e.key==='Enter'){
      if(e.target.id==='limit')handle('limit');
      if(e.target.id==='note')e.target.blur();
      if(e.target.id==='catname')saveCategory();
    }
    return;
  }
  if(sheet.open&&sheet.classList.contains('entry')){
    if(/^[0-9.]$/.test(e.key)){e.preventDefault();press(e.key)}
    if(e.key==='Backspace'){e.preventDefault();press('del')}
    if(e.key==='Enter'&&(e.target===sheet||e.target.classList.contains('close')&&draft.input)){e.preventDefault();saveEntry()}
  }
});
window.addEventListener('storage',e=>{if(e.key===key)refresh()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
window.pocketlogRefresh=refresh;
window.addEventListener('pageshow',event=>{if(event.persisted)refresh()});
setInterval(()=>{if(!document.hidden&&(today()!==currentDay||PocketSync.config()))refresh()},60000);
async function init(){
  try{
    db=await read();period=periodNow();render();
    if(!bridge&&new URLSearchParams(location.search).get('shortcuts')==='1'){
      history.replaceState(null,'',location.pathname);quickSettings();
    }else if(!bridge&&new URLSearchParams(location.search).get('add')==='1'){
      history.replaceState(null,'',location.pathname);startEntry();
    }
  }catch(e){
    main.innerHTML=empty('TriangleAlert','Could not open your records','Make sure device storage is available. Existing data has been left untouched.','retry','Try again');
    console.error(e);
  }
}
init();
if(!bridge&&"serviceWorker" in navigator&&location.protocol==='https:'){
  navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
