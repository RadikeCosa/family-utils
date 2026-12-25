const CACHE="family-reading-v2";
const ASSETS=["/reading-offline.html","/reading.js","/reading.css"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()));});
self.addEventListener("activate",e=>{e.waitUntil(self.clients.claim());});
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(u.origin!==self.location.origin||e.request.method!=="GET")return;
  if(e.request.mode==="navigate"&&(u.pathname==="/"||u.pathname==="/lectura")){
    e.respondWith(fetch(e.request).catch(()=>caches.match("/reading-offline.html")));return;
  }
  if(ASSETS.includes(u.pathname))e.respondWith(fetch(e.request).catch(()=>caches.match(u.pathname)));
});
