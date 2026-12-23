const CACHE_NAME = 'lux-shell-v1';
const SHELL = [
  './',
  './css/lux.css',
  './js/main.js',
  './js/catalog.js',
  './js/store.js',
  './js/motion.js',
  './js/ui.js',
  './js/embed.js',
  './js/windows.js',
  './js/dock.js',
  './js/palette.js',
  './js/home.js',
  './js/menus.js',
  './js/panels.js',
  './icon.svg',
  './manifest.webmanifest'
];
const STATIC = ['./fonts/geist.woff2'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll([...SHELL, ...STATIC].map(url => new Request(url, { cache:'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function refreshShell(){
  const cache = await caches.open(CACHE_NAME);
  const fresh = await Promise.all(SHELL.map(url => fetch(url, { cache:'no-cache' })));
  if(fresh.some(response => !response.ok)) return;
  const changed = await Promise.all(fresh.map(async (response, i) => {
    const previous = await cache.match(SHELL[i]);
    return !previous || (await previous.text()) !== (await response.clone().text());
  }));
  if(!changed.includes(true)) return;
  await Promise.all(fresh.map((response, i) => cache.put(SHELL[i], response)));
  const clients = await self.clients.matchAll({ type:'window', includeUncontrolled:true });
  clients.forEach(client => client.postMessage({ t:'lux:updated' }));
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if(request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  if(request.mode === 'navigate'){
    event.respondWith(caches.match('./').then(hit => hit || fetch(request)));
    event.waitUntil(refreshShell().catch(() => {}));
    return;
  }
  event.respondWith(caches.match(request).then(hit => hit || fetch(request)));
});
