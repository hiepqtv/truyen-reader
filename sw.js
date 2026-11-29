const VERSION='truyen-reader-static-v27';
const ASSETS=['./style.css?v=27','./app.js?v=27','./manifest.webmanifest','./icon.png','./icon-512.png'];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(VERSION).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==self.location.origin)return;
  // Never serve an old HTML shell after publishing a new library UI.
  if(req.mode==='navigate'||url.pathname.endsWith('/index.html')||url.pathname.endsWith('/truyen-reader/')){
    event.respondWith(fetch(new Request(req,{cache:'no-store'})).catch(()=>caches.match('./index.html').then(r=>r||Response.error())));
    return;
  }
  event.respondWith(fetch(new Request(req,{cache:'no-cache'})).then(response=>{
    if(response.ok){const copy=response.clone();event.waitUntil(caches.open(VERSION).then(c=>c.put(req,copy)));}
    return response;
  }).catch(()=>caches.match(req)));
});
