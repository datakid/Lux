const CACHE_NAME='raqam-shell-v4.0';
const DATA_CACHE='raqam-data-v1';
const APP_SHELL=['./','./index.html','./manifest.webmanifest','./css/app.css','./css/kit.css','./css/art.css','./js/core/dates.js','./js/core/id.js','./js/core/prayer.js','./js/core/holidays.js','./js/i18n.js','./js/ui.js','./js/art.js','./js/kit.js','./js/jobs.js','./js/worker.js','./js/views/id.js','./js/views/dates.js','./js/views/prayer.js','./js/views/more.js','./js/app.js','./images/raqam.svg','./images/raqam-maskable.svg','./images/raqam-mono.svg','./fonts/fraunces-latin.woff2','./fonts/inter-latin.woff2','./fonts/jetbrains-mono-latin.woff2','./fonts/cairo-arabic.woff2','./fonts/cairo-latin.woff2'];
const RUNTIME_HOSTS=['cdn.sheetjs.com','fonts.googleapis.com','fonts.gstatic.com'];

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(APP_SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()));
});

self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(names=>Promise.all(names.filter(n=>n.startsWith('raqam-')&&n!==CACHE_NAME&&n!==DATA_CACHE).map(n=>caches.delete(n)))).then(()=>self.clients.claim()));
});

self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  const isApp=url.origin===self.location.origin;
  if(!isApp&&!RUNTIME_HOSTS.includes(url.hostname))return;
  const lasting=!isApp||url.pathname.endsWith('/data/cities.json');
  const pull=()=>fetch(req).then(res=>{
    if(res.status===200||res.type==='opaque'){const copy=res.clone();event.waitUntil(caches.open(lasting?DATA_CACHE:CACHE_NAME).then(c=>c.put(req,copy)).catch(()=>{}));}
    return res;
  });
  event.respondWith(caches.match(req,{ignoreSearch:isApp}).then(cached=>{
    if(cached&&lasting)return cached;
    if(cached){event.waitUntil(pull().catch(()=>{}));return cached;}
    return pull();
  }));
});
