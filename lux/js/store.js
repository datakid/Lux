import { APP_IDS, K, findApp } from './catalog.js';

const NS = 'lxos';
const SCHEMA_VERSION = 2;

const DEFAULTS = {
  version: SCHEMA_VERSION,
  theme: null,
  accent: 'amber',
  wallpaper: 'mesh-1',
  dockOrder: null,
  pinned: null,
  windowGeometry: {},
  tabGroups: {},
  recents: [],
  reduceMotion: null,
  reduceTransparency: null,
  showContinueRow: true,
  clockHour12: false,
  session: null
};

const root = document.documentElement;
const matches = query => matchMedia(query).matches;

function load(){
  try{
    const data = JSON.parse(localStorage.getItem(NS));
    if(!data || typeof data !== 'object') return { ...DEFAULTS };
    const out = { ...DEFAULTS, ...data, version: SCHEMA_VERSION };
    if(typeof out.showContinueRow !== 'boolean') out.showContinueRow = true;
    if(typeof out.clockHour12 !== 'boolean') out.clockHour12 = false;
    if(!Array.isArray(out.recents)) out.recents = [];
    if(!out.windowGeometry || typeof out.windowGeometry !== 'object') out.windowGeometry = {};
    return out;
  }catch(err){
    return { ...DEFAULTS };
  }
}

class Store{
  constructor(){
    this.data = load();
    this.listeners = new Map();
    this.resetting = false;
  }

  persist(){
    if(this.resetting) return;
    try{ localStorage.setItem(NS, JSON.stringify(this.data)); }catch(err){}
  }

  get(key){ return this.data[key]; }

  set(key, value){
    this.data[key] = value;
    this.persist();
    this.listeners.get(key)?.forEach(fn => fn(value));
  }

  on(key, fn){
    if(!this.listeners.has(key)) this.listeners.set(key, new Set());
    this.listeners.get(key).add(fn);
  }

  crossfade(apply){
    if(document.startViewTransition && !this.effectiveReduceMotion()){
      const transition = document.startViewTransition(apply);
      transition.ready.catch(() => {});
      transition.finished.catch(() => {});
    }else apply();
  }

  effectiveTheme(){
    return this.data.theme || (matches('(prefers-color-scheme: light)') ? 'light' : 'dark');
  }

  applyTheme(){
    root.setAttribute('data-theme', this.effectiveTheme());
    const wall = getComputedStyle(root).getPropertyValue('--wall').trim();
    if(wall) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', wall);
  }

  setTheme(theme){
    this.data.theme = theme;
    this.crossfade(() => {
      this.applyTheme();
      this.set('theme', this.data.theme);
    });
  }

  toggleTheme(){
    this.setTheme(this.effectiveTheme() === 'dark' ? 'light' : 'dark');
  }

  setAccent(accent){
    this.data.accent = accent;
    this.crossfade(() => {
      root.setAttribute('data-accent', this.data.accent);
      this.set('accent', this.data.accent);
    });
  }

  setWallpaper(name){
    this.data.wallpaper = name;
    this.crossfade(() => {
      root.setAttribute('data-wallpaper', this.data.wallpaper);
      this.set('wallpaper', this.data.wallpaper);
    });
  }

  effectiveReduceTransparency(){
    return this.data.reduceTransparency ?? matches('(prefers-reduced-transparency: reduce)');
  }

  setReduceTransparency(value){
    this.set('reduceTransparency', value);
    root.classList.toggle('reduce-transparency', this.effectiveReduceTransparency());
  }

  toggleReduceTransparency(){
    this.setReduceTransparency(!this.effectiveReduceTransparency());
  }

  effectiveReduceMotion(){
    return this.data.reduceMotion ?? matches('(prefers-reduced-motion: reduce)');
  }

  setReduceMotion(value){
    this.set('reduceMotion', value);
    root.classList.toggle('reduce-motion', this.effectiveReduceMotion());
  }

  applyAppearance(){
    this.applyTheme();
    root.setAttribute('data-accent', this.data.accent || 'amber');
    root.setAttribute('data-wallpaper', this.data.wallpaper || 'mesh-1');
    root.classList.toggle('reduce-transparency', this.effectiveReduceTransparency());
    root.classList.toggle('reduce-motion', this.effectiveReduceMotion());
  }

  dockOrder(){
    const saved = this.data.dockOrder;
    return Array.isArray(saved) ? saved.filter(findApp) : APP_IDS;
  }

  pinned(){
    const saved = this.data.pinned;
    return Array.isArray(saved) ? saved.filter(findApp) : APP_IDS;
  }

  launchKey(appId){
    const i = this.dockOrder().slice(0, 9).indexOf(appId);
    return i === -1 ? null : `${K.launchPrefix}${i + 1}`;
  }

  geometry(appId){ return this.data.windowGeometry[appId] || null; }

  setGeometry(appId, geometry){
    this.set('windowGeometry', { ...this.data.windowGeometry, [appId]: geometry });
  }

  deleteGeometry(appId){
    if(!(appId in this.data.windowGeometry)) return;
    const next = { ...this.data.windowGeometry };
    delete next[appId];
    this.set('windowGeometry', next);
  }

  recordRecent(id){
    const now = Date.now();
    const list = [...this.data.recents];
    const existing = list.find(r => r.id === id);
    if(existing){
      existing.count += 1;
      existing.lastUsed = now;
    }else list.push({ id, count:1, lastUsed:now });
    this.set('recents', list);
  }

  lastUsed(id){
    return this.data.recents.find(r => r.id === id)?.lastUsed || 0;
  }

  frecency(id){
    const entry = this.data.recents.find(r => r.id === id);
    if(!entry) return 0;
    const hoursAgo = (Date.now() - entry.lastUsed) / 36e5;
    return entry.count * 4 + 20 / (1 + hoursAgo / 12);
  }

  recentIds(limit){
    return this.data.recents
      .map(r => ({ id:r.id, score:this.frecency(r.id) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(r => r.id);
  }

  reset(){
    this.resetting = true;
    try{ localStorage.removeItem(NS); }catch(err){}
    try{ sessionStorage.removeItem('lxos:booted'); }catch(err){}
    location.reload();
  }
}

export const store = new Store();
