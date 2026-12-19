'use strict';
(function(global){
  const key='pocketlog-sync-settings-v1';
  const validUrl=url=>/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url);
  function config(){
    try {const data=JSON.parse(localStorage.getItem(key)||'null');return data&&validUrl(data.url)&&typeof data.token==='string'&&data.token.length>=64?data:null;}catch{return null;}
  }
  async function request(cfg,action,fields={}){
    if(!validUrl(cfg.url))throw Error('Use the deployed Google Apps Script /exec URL.');
    const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),action==='read'?45000:120000);
    try{
      const r=await fetch(cfg.url,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({action,...fields,token:cfg.token}),cache:'no-store',credentials:'omit',redirect:'follow',signal:ctrl.signal});
      if(!r.ok)throw Error('Server unavailable');
      const out=await r.json();
      if(out.ok!==true){const e=Error(out.error||'sync error');e.cloud=out.db;throw e;}
      if(out.db!==undefined&&out.db!==null&&!Ledger.valid(out.db))throw Error('Invalid cloud data');
      return out;
    }finally{clearTimeout(timeout);}
  }
  global.PocketSync={config,request,save:cfg=>localStorage.setItem(key,JSON.stringify(cfg)),disconnect:()=>localStorage.removeItem(key),validUrl};
})(globalThis);
