// Guarda la app en el teléfono para que abra sin señal. Con señal, usa siempre la última versión.
const C='taller-1';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['/taller/','/taller/nube.js','/taller/icono-192.png','/taller/app.webmanifest','/taller/admin/','/taller/admin/app.webmanifest'])))});
self.addEventListener('activate',e=>e.waitUntil(clients.claim()));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  e.respondWith((async()=>{const c=await caches.open(C);try{const r=await fetch(e.request,{signal:AbortSignal.timeout(6000)});if(r.ok)await c.put(e.request,r.clone());return r}catch(x){return await c.match(e.request,{ignoreSearch:true})||Response.error()}})())});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window'}).then(l=>{const w=l.find(c=>new URL(c.url).pathname===e.notification.data);return w?w.focus():clients.openWindow(e.notification.data)}))});
