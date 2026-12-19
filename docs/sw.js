// Cache only the local app shell. Records and exported files never enter the cache.
const cacheName='pocketlog-shell-5';
const assets=['./','./index.html','./art/icons.js','./core.js','./sync.js','./app.js','./style.css','./art/icon180.png','./art/icon192.png','./art/icon512.png','./art/valley.webp','./art/mark.svg','./art/400Regular.woff','./art/700Bold.woff','./app.webmanifest'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  await cache.addAll(assets.map(url=>new Request(url,{redirect:'error',cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith('pocketlog-shell-')&&key!==cacheName)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==location.origin)return;
  const asset=assets.find(path=>new URL(path,self.registration.scope).pathname===url.pathname);
  if(!asset)return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    try{
      const response=await fetch(event.request);
      if(response.ok&&!response.redirected&&!url.search)await cache.put(asset,response.clone());
      return response;
    }catch{
      return await cache.match(asset)||Response.error();
    }
  })());
});
