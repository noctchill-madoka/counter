// ファイル更新時はこのバージョン番号を変更してください。
const PREFIX = 'counter-pwa:' + self.registration.scope + ':';
const CACHE = PREFIX + 'v2';
const FILES = ['./','./index.html','./style.css','./app.js','./manifest.json','./icon-192.png','./icon-512.png'];
const URLS = new Set(FILES.map(file => new URL(file,self.registration.scope).href));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES.map(file => new Request(new URL(file,self.registration.scope),{cache:'reload'})))));
});
// 更新は旧ウィンドウが閉じられてから有効になり、混在を防ぎます。
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  if(event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if(!url.href.startsWith(self.registration.scope)) return;
  if(event.request.mode === 'navigate') {
    event.respondWith(caches.open(CACHE).then(cache => cache.match('./index.html')).then(response => response || fetch(event.request)));
  } else if(URLS.has(url.href)) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(event.request)).then(response => response || fetch(event.request)));
  }
});
