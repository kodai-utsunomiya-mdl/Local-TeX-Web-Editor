const cacheName = 'local-tex-editor-connection-__APP_VERSION__';
const waitingFiles = ['/offline.html', '/offline.js', '/offline.css', '/app-icon.svg'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(waitingFiles.map(path => new Request(path, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('local-tex-editor-connection-') && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

// Project files, API responses and the editor's JavaScript always use the
// running application. Only this small connection page is available offline.
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && url.pathname === '/') {
    event.respondWith((async () => {
      let response;
      try {
        response = await fetch(request);
        if (![502, 503, 504].includes(response.status)) return response;
      } catch { /* The local app may still be starting. */ }
      return await caches.match('/offline.html', { cacheName }) || response || Response.error();
    })());
  } else if (/^\/chunks\/[A-Za-z0-9_-]+-[A-Z0-9]{8}\.js$/.test(url.pathname)) {
    event.respondWith((async()=>{
      let failure;
      for(const pause of [0,180,650]){
        if(pause)await new Promise(resolve=>setTimeout(resolve,pause));
        try{
          const response=await fetch(request,pause?{cache:'reload'}:{});
          if(![502,503,504].includes(response.status))return response;
          failure=response;
        }catch{if(request.signal.aborted)break;}
      }
      return failure || Response.error();
    })());
  } else if (waitingFiles.includes(url.pathname)) {
    event.respondWith(fetch(request).catch(async () => (await caches.open(cacheName)).match(url.pathname)));
  }
});
