export const IS_MAC = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');

export const K = {
  close:'⌥W', minimize:'⌥M', cycle:'⌥`', desktop:'⌥D',
  launchPrefix: IS_MAC ? '⌃' : 'Alt+'
};

export const isPrimary = e => IS_MAC ? e.metaKey : e.ctrlKey;
export const isLaunchMod = e => IS_MAC
  ? (e.ctrlKey && !e.metaKey && !e.altKey)
  : (e.altKey && !e.ctrlKey && !e.metaKey);

export const APPS = [
  { id:'form', name:'Form', desc:'Create and submit entries', url:'https://finalapp-nine.vercel.app/', stateful:true, keywords:['new','create','submit','entry','input'] },
  { id:'dashboard', name:'Dashboard', desc:'Overview and stats', url:'https://dashboard2-iota.vercel.app/', keywords:['overview','home','stats'] },
  { id:'compare', name:'Compare', desc:'Yearly charts, side by side', url:'https://dashboard-yearly.vercel.app/', keywords:['analytics','yearly','chart'] },
  { id:'files', name:'Files', desc:'Upload and find documents', url:'https://josn.vercel.app/', keywords:['upload','documents','storage'] },
  { id:'protocols', name:'Protocols', desc:'Rules and policies', url:'https://strong-snickerdoodle-02a92f.netlify.app/#p=1', keywords:['rules','security','policy'] },
  { id:'list', name:'List', desc:'Searchable directory', url:'https://lx-search-svg.vercel.app/', keywords:['index','search','directory'] },
  { id:'calculator', name:'Calculator', desc:'Work out prices and costs', url:'https://newlist-eta.vercel.app/', keywords:['price','cost','calculate','math'] }
].map(app => ({ kind:'app', embed:true, icon:app.id, ...app }));

const hasFocus = ctx => !!ctx.wm.focusedWin;
const visibleCount = ctx => ctx.wm.liveWins().filter(w => !w.minimized).length;

export const COMMANDS = [
  { id:'snap-left', name:'Snap left', icon:'snap-left', scope:'window', accel:'⌥⌘←', keywords:['split','half'], when:hasFocus, run:ctx => ctx.wm.snap(ctx.wm.focusedId, 'left') },
  { id:'snap-right', name:'Snap right', icon:'snap-right', scope:'window', accel:'⌥⌘→', keywords:['split','half'], when:hasFocus, run:ctx => ctx.wm.snap(ctx.wm.focusedId, 'right') },
  { id:'maximize-window', name:'Maximise or restore', icon:'expand', scope:'window', keywords:['fullscreen','zoom'], when:hasFocus, run:ctx => ctx.wm.toggleMaximize(ctx.wm.focusedId) },
  { id:'minimize-window', name:'Minimise window', icon:'minus', scope:'window', accel:K.minimize, when:hasFocus, run:ctx => ctx.wm.minimizeFocused() },
  { id:'close-window', name:'Close window', icon:'close', scope:'window', accel:K.close, when:hasFocus, run:ctx => ctx.wm.closeFocused() },
  { id:'tile-windows', name:'Tile windows', icon:'grid', keywords:['arrange','split','layout','side by side'], when:ctx => visibleCount(ctx) > 1, run:ctx => ctx.wm.tileAll() },
  { id:'cycle-windows', name:'Next window', icon:'window', accel:K.cycle, keywords:['cycle','switch'], when:ctx => visibleCount(ctx) > 1, run:ctx => ctx.wm.cycle() },
  { id:'show-desktop', name:'Show desktop', icon:'desktop', accel:K.desktop, keywords:['minimise','hide','all'], when:ctx => visibleCount(ctx) > 0, run:ctx => ctx.wm.minimizeAll() },
  { id:'restore-all', name:'Restore all windows', icon:'window', keywords:['unminimise','show'], when:ctx => ctx.wm.anyMinimized(), run:ctx => ctx.wm.restoreAll() },
  { id:'toggle-theme', name:'Toggle light and dark', icon:'moon', accel:'⇧⌘L', keywords:['theme'], run:ctx => ctx.toggleTheme() },
  { id:'open-settings', name:'Settings', icon:'settings', accel:'⌘,', keywords:['preferences','wallpaper','accent'], run:ctx => ctx.openSettings() },
  { id:'open-shortcuts', name:'Keyboard shortcuts', icon:'keyboard', accel:'⌘/', keywords:['help','keys'], run:ctx => ctx.openShortcuts() },
  { id:'toggle-transparency', name:'Toggle reduced transparency', icon:'swatch', run:ctx => ctx.store.toggleReduceTransparency() },
  { id:'open-about', name:'About Lux', icon:'info', run:ctx => ctx.openAbout() },
  { id:'reset-workspace', name:'Reset workspace', icon:'trash', run:ctx => ctx.resetWorkspace() }
].map(command => ({ kind:'cmd', ...command }));

export const APP_IDS = APPS.map(a => a.id);
const appsById = new Map(APPS.map(a => [a.id, a]));

export const findApp = id => appsById.get(id) || null;

export const DEV = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || new URLSearchParams(location.search).has('dev');

const ENTITIES = { '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' };
export const esc = value => String(value).replace(/[&<>'"]/g, c => ENTITIES[c]);

class SafeHTML{
  constructor(value){ this.value = value; }
}

export const raw = value => new SafeHTML(String(value ?? ''));

export function html(strings, ...values){
  let out = strings[0];
  values.forEach((v, i) => {
    out += (v instanceof SafeHTML ? v.value : esc(v ?? '')) + strings[i + 1];
  });
  return out;
}

export const icon = (name, cls = '') => raw(`<svg class="icon${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${esc(name)}"></use></svg>`);

export function fmtKey(value){
  if(!value) return '';
  if(IS_MAC) return String(value);
  return String(value)
    .replace(/⇧⌘/g, 'Ctrl+Shift+')
    .replace(/⌥⌘/g, 'Ctrl+Alt+')
    .replace(/⌘/g, 'Ctrl+')
    .replace(/⇧/g, 'Shift+')
    .replace(/⌥/g, 'Alt+')
    .replace(/↵/g, 'Enter')
    .replace(/←/g, 'Left')
    .replace(/→/g, 'Right')
    .replace(/↑/g, 'Up')
    .replace(/↓/g, 'Down');
}

export function applyPlatformKeys(){
  if(IS_MAC) return;
  document.querySelectorAll('kbd').forEach(el => { el.textContent = fmtKey(el.textContent); });
  document.querySelectorAll('[aria-label*="⌘"]').forEach(el => el.setAttribute('aria-label', fmtKey(el.getAttribute('aria-label'))));
}

export function isTypingTarget(el){
  return !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !!el.isContentEditable);
}

export function originOf(url){
  try{ return new URL(url).origin; }catch(err){ return null; }
}

export const hostOf = url => (originOf(url) || url).replace(/^https?:\/\//, '');
