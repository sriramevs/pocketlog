const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function service(){
  const props=new Map([['POCKETLOG_TOKEN','k'.repeat(72)],['POCKETLOG_SHEET','spreadsheet']]);
  let grid=[['header']],locked=false;
  const tab={
    getLastRow:()=>grid.reduce((n,r,i)=>r.some(v=>v!=='')?i+1:n,0),
    getMaxRows:()=>20000,
    getRange:(start,col,rows,cols)=>({
      getValues:()=>Array.from({length:rows},(_,i)=>Array.from({length:cols},(_,j)=>grid[start+i-1]?.[col+j-1]??'')),
      setValues(data){for(let i=0;i<data.length;i++)grid[start+i-1]=data[i].slice();return this;}
    })
  };
  const ctx=vm.createContext({
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)})},
    SpreadsheetApp:{openById:()=>({getSheetByName:()=>tab,getSpreadsheetTimeZone:()=>'Asia/Kolkata'}),flush(){}},
    Utilities:{formatDate:()=> '2026-12-18'},
    LockService:{getScriptLock:()=>({tryLock(){if(locked)return false;locked=true;return true},releaseLock(){locked=false}})},
    ContentService:{MimeType:{JSON:'json'},createTextOutput:text=>({setMimeType(){return text}})}
  });
  vm.runInContext(fs.readFileSync(__dirname+'/../backend/Code.gs','utf8'),ctx);
  return {ctx,grid,call:(action,fields={},token='k'.repeat(72))=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify({token,action,...fields})}}))};
}
test('private token required; initial cloud connection cannot overwrite existing data',()=>{
  const {ctx,call}=service();
  assert.equal(call('read',{},'wrong').error,'unauthorized');
  assert.equal(call('read').db,null);
  const db=ctx.Ledger.blank();
  const init=call('init',{db});assert.ok(init.ok);assert.equal(init.db.revision,1);
  assert.equal(call('init',{db}).error,'conflict');
});
test('quick expense uses default category, repeated request id is idempotent, exact paise',()=>{
  const {ctx,call}=service(),db=ctx.Ledger.blank();
  db.quickCategory='c2';db.paymentMethods=ctx.Ledger.defaultPayments();db.quickPayment='pm3';
  const init=call('init',{db});assert.ok(init.ok);
  const req={amount:250.50,date:'2026-12-18',id:'2026121812300012345'};
  assert.ok(call('quick',req).ok);
  assert.equal(call('quick',req).duplicate,true);
  const next=call('read').db;
  assert.equal(next.entries.length,1);assert.equal(next.entries[0].amount,25050);assert.equal(next.entries[0].category,'c2');assert.equal(next.entries[0].payment,'pm3');assert.equal(next.revision,2);
  assert.equal(call('quick',{...req,amount:-1}).error,'invalid_amount');
});
test('cloud edits cannot overwrite a new shortcut expense; valid edits sync; note formulas quoted',()=>{
  const {ctx,call,grid}=service();
  const db=call('init',{db:{...ctx.Ledger.blank(),paymentMethods:ctx.Ledger.defaultPayments(),quickPayment:'pm1'}}).db;
  call('quick',{amount:80,date:'2026-12-18',id:'2026121812390012345'});
  assert.equal(call('write',{db,revision:1}).error,'conflict');
  const fresh=call('read').db;fresh.entries[0].note='=1+2';fresh.entries[0].amount=-3500;
  assert.ok(call('write',{db:fresh,revision:2}).ok);
  assert.equal(call('read').db.entries[0].amount,-3500);
  assert.equal(grid[2][6],"'=1+2");
  fresh.entries=[];assert.ok(call('write',{db:fresh,revision:3}).ok);assert.equal(call('read').db.entries.length,0);
});
