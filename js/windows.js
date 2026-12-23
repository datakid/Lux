import { DEV, findApp, html, icon, raw } from './catalog.js';
import { store } from './store.js';
import { EASE, SPRING, halt, play, reduced } from './motion.js';
import { announce } from './ui.js';
import { renderFallback, renderWaiting } from './embed.js';

const MIN_W = 340;
const MIN_H = 220;
const EDGE = 28;
const CASCADE = 28;
const GAP = 8;
const BAR_H = 40;
const Z_BASE = 20;
const DISMISS_PX = 140;

const root = document.documentElement;
export const mobile = matchMedia('(max-width: 768px)');

const area = { top:44, dock:0 };

export function measure(){
  const bar = document.querySelector('.topbar').getBoundingClientRect();
  const dock = document.querySelector('.dock-wrap').getBoundingClientRect();
  area.top = Math.round(bar.bottom);
  area.dock = dock.height ? Math.round(innerHeight - dock.top + GAP) : 0;
  root.style.setProperty('--dock-reserve', `${area.dock}px`);
}

function clamp(geo){
  const top = area.top + 2;
  const w = Math.max(MIN_W, Math.min(geo.w, innerWidth - GAP * 2));
  const h = Math.max(MIN_H, Math.min(geo.h, innerHeight - area.dock - top));
  return {
    x: Math.round(Math.max(GAP, Math.min(geo.x, innerWidth - w - GAP))),
    y: Math.round(Math.max(top, Math.min(geo.y, innerHeight - area.dock - h))),
    w: Math.round(w), h: Math.round(h)
  };
}

function zoneRect(zone){
  const top = area.top + 2;
  const H = innerHeight - top - area.dock;
  const W = innerWidth - GAP * 2;
  const halfW = (W - GAP) / 2;
  const halfH = (H - GAP) / 2;
  const rect = { x:GAP, y:top, w:W, h:H };
  if(zone.includes('left') || zone.includes('right')) rect.w = halfW;
  if(zone.includes('right')) rect.x = GAP + halfW + GAP;
  if(zone.includes('-')) rect.h = halfH;
  if(zone.startsWith('bottom')) rect.y = top + halfH + GAP;
  return { x:Math.round(rect.x), y:Math.round(rect.y), w:Math.round(rect.w), h:Math.round(rect.h) };
}

function zoneAt(x, y){
  if(y <= area.top + 6) return 'top';
  const left = x <= EDGE;
  const right = x >= innerWidth - EDGE;
  if(!left && !right) return null;
  const side = left ? 'left' : 'right';
  if(y <= area.top + innerHeight * .22) return `top-${side}`;
  if(y >= innerHeight * .78) return `bottom-${side}`;
  return side;
}

function defaultFrame(offset = 0){
  const w = Math.min(980, innerWidth - 80);
  const h = Math.min(660, innerHeight - area.top - area.dock - 32);
  return clamp({ x:(innerWidth - w) / 2 + offset, y:area.top + (innerHeight - area.top - area.dock - h) / 2 + offset, w, h });
}

const at = (x, y, sx = 1, sy = sx) => `translate3d(${x}px,${y}px,0) scale(${sx},${sy})`;

function applyFrame(el, f){
  el.style.transform = `translate3d(${f.x}px,${f.y}px,0)`;
  el.style.width = `${f.w}px`;
  el.style.height = `${f.h}px`;
}

function shrunkTo(rect, f){
  const s = Math.max(.06, Math.min(.9, rect.width / f.w));
  return at(rect.left + rect.width / 2 - f.w * s / 2, rect.top + rect.height / 2 - f.h * s / 2, s);
}

const HANDLES = ['n','s','e','w','ne','nw','se','sw'].map(d => `<div class="rh rh-${d}" data-resize="${d}"></div>`).join('');

export class WindowManager extends EventTarget{
  constructor(layer, embed){
    super();
    this.layer = layer;
    this.embed = embed;
    this.wins = new Map();
    this.order = [];
    this.seq = 0;
    this.queued = false;
    this.preview = document.createElement('div');
    this.preview.className = 'snap-preview';
    layer.appendChild(this.preview);
    embed.addEventListener('status', e => this.onEmbedStatus(e.detail));
  }

  changed(){
    if(this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      if(DEV) this.checkInvariants();
      this.dispatchEvent(new CustomEvent('change'));
    });
  }

  get focusedId(){ return this.order[this.order.length - 1] || null; }
  get focusedWin(){ return this.wins.get(this.focusedId) || null; }

  liveWins(){ return [...this.wins.values()].filter(w => !w.closing); }
  anyMinimized(){ return this.liveWins().some(w => w.minimized); }

  findWin(appId){
    for(const win of this.wins.values()) if(!win.closing && win.tabs.includes(appId)) return win;
    return null;
  }

  isOpen(appId){
    const win = this.findWin(appId);
    return !!win && !win.minimized;
  }

  open(app, { flipFrom } = {}){
    const win = this.findWin(app.id);
    if(!win) return this.create(app, { flipFrom });
    if(win.minimized) this.restore(win.id);
    else if(this.focusedId === win.id && win.activeTab === app.id) this.pulse(win);
    else{
      this.focus(win.id);
      store.recordRecent(app.id);
    }
    if(win.activeTab !== app.id) this.showTab(win, app.id);
    return win;
  }

  pulse(win){
    if(reduced()) return;
    try{
      win.el.animate([{ opacity:0 }, { opacity:1 }], { duration:420, easing:EASE.out, pseudoElement:'::before' });
    }catch(err){}
  }

  shake(win){
    play(win.el.querySelector('.win-bar'), [0, -5, 5, -3, 0].map(x => ({ transform:`translateX(${x}px)` })), { duration:260 });
  }

  create(app, { flipFrom, instant } = {}){
    const saved = store.geometry(app.id);
    const savedFrame = saved?.frame || (typeof saved?.x === 'number' ? { x:saved.x, y:saved.y, w:saved.w, h:saved.h } : null);
    const frame = savedFrame ? clamp(savedFrame) : defaultFrame((this.liveWins().length % 6) * CASCADE);
    const id = `w${++this.seq}`;

    const el = document.createElement('section');
    el.className = 'win';
    el.dataset.win = id;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', app.name);
    el.innerHTML = html`
      <div class="win-bar" data-drag tabindex="-1">
        <button type="button" class="vh" data-focus-content></button>
        <div class="win-title">${icon(app.icon)}<span class="win-name"></span></div>
        <div class="win-tabs" data-tabs hidden></div>
        <div class="win-ctrl">
          <a class="wc" data-external target="_blank" rel="noopener noreferrer">${icon('external')}</a>
          <button type="button" class="wc" data-min aria-label="Minimise">${icon('minus')}</button>
          <button type="button" class="wc" data-max aria-label="Maximise">${icon('expand')}</button>
          <button type="button" class="wc wc-close" data-close aria-label="Close">${icon('close')}</button>
        </div>
      </div>
      <div class="win-body" data-body></div>
      ${raw(HANDLES)}`;
    applyFrame(el, frame);
    this.layer.appendChild(el);

    const win = {
      id, app, el, frame,
      restoreFrame: saved?.restoreFrame || null,
      maximized: !!saved?.maximized, minimized:false, snapped:null, closing:false,
      tabs:[app.id], activeTab:app.id, panes:new Map()
    };
    this.wins.set(id, win);
    this.mountTab(win, app);
    this.showTab(win, app.id);
    this.wireChrome(win);
    this.bindDrag(win);
    this.bindResize(win);
    this.focus(id);
    if(win.maximized) this.applyMaximize(win, true);

    if(!instant){
      this.enter(win, flipFrom);
      store.recordRecent(app.id);
      announce(`${app.name} opened`);
    }
    this.changed();
    return win;
  }

  enter(win, from, opacity = 0){
    const { el, frame:f } = win;
    if(mobile.matches){
      play(el, [{ opacity:0, translate:'0 28px' }, { opacity:1, translate:'0 0' }], SPRING.snappy);
      return;
    }
    const start = from?.width ? shrunkTo(from, f) : at(f.x + f.w * .02, f.y + f.h * .02 + 10, .96);
    play(el, [{ transform:start }, { transform:at(f.x, f.y) }], SPRING.standard);
    play(el, [{ opacity }, { opacity:1 }], { duration:130, easing:'linear' });
  }

  mountTab(win, app){
    const pane = document.createElement('div');
    pane.className = 'tab-pane';
    pane.tabIndex = -1;
    win.el.querySelector('[data-body]').appendChild(pane);
    win.panes.set(app.id, pane);
    if(app.embed === false){ pane.appendChild(renderFallback(app)); return; }
    pane.appendChild(renderWaiting(app, `Opening ${app.name}`));
    this.embed.mount(app, pane);
  }

  onEmbedStatus({ appId, status, title }){
    const win = this.findWin(appId);
    if(!win) return;
    const pane = win.panes.get(appId);
    if(title && appId === win.activeTab){
      const name = win.el.querySelector('.win-name');
      name.textContent = title;
      name.title = title;
    }
    if(status === 'title') return;
    const waiting = pane.querySelector('.pane-wait');
    if(status === 'timeout'){
      waiting?.remove();
      if(!pane.querySelector('.fallback')) pane.appendChild(renderFallback(findApp(appId)));
      return;
    }
    pane.querySelector('.fallback')?.remove();
    if(waiting) play(waiting, [{ opacity:1 }, { opacity:0 }], { duration:160, fill:'forwards' }).then(() => waiting.remove());
  }

  addTab(win, app, instant){
    if(!win.tabs.includes(app.id)){
      win.tabs.push(app.id);
      this.mountTab(win, app);
    }
    this.showTab(win, app.id);
    this.focus(win.id);
    if(!instant) store.recordRecent(app.id);
    this.changed();
    return win;
  }

  showTab(win, appId){
    if(!win.tabs.includes(appId)) return;
    win.activeTab = appId;
    win.panes.forEach((pane, id) => { pane.hidden = id !== appId; });
    const app = findApp(appId);
    const { el } = win;
    el.querySelector('.win-title use').setAttribute('href', `#i-${app.icon}`);
    const name = el.querySelector('.win-name');
    name.textContent = app.name;
    name.title = app.name;
    const external = el.querySelector('[data-external]');
    external.href = app.url;
    external.setAttribute('aria-label', `Open ${app.name} in the browser`);
    el.querySelector('[data-focus-content]').textContent = `Jump to ${app.name} content`;
    this.renderTabs(win);
    this.changed();
  }

  renderTabs(win){
    const strip = win.el.querySelector('[data-tabs]');
    const many = win.tabs.length > 1;
    win.el.classList.toggle('has-tabs', many);
    strip.hidden = !many;
    strip.innerHTML = many ? win.tabs.map(id => {
      const app = findApp(id);
      const active = id === win.activeTab;
      return html`<div class="win-tab-wrap${active ? ' is-active' : ''}" data-tab="${id}">
        <button type="button" class="win-tab" aria-pressed="${active}">${icon(app.icon)}<span>${app.name}</span></button>
        <button type="button" class="win-tab-close" data-tab-close aria-label="Close ${app.name} tab">${icon('close')}</button>
      </div>`;
    }).join('') : '';
  }

  mergeInto(sourceId, targetId){
    const source = this.wins.get(sourceId);
    const target = this.wins.get(targetId);
    if(!source || !target || source === target) return;
    const stateful = source.tabs.map(findApp).find(a => a.stateful);
    if(stateful){
      announce(`Can't merge. ${stateful.name} would lose what you've typed`);
      this.onNotice?.(`${stateful.name} stays in its own window so nothing you typed is lost`);
      this.commitFrame(source, clamp(source.frame));
      source.frame = clamp(source.frame);
      this.shake(target);
      return;
    }
    const snapshot = { tabs:[...source.tabs], activeTab:source.activeTab, minimized:source.minimized };
    const body = target.el.querySelector('[data-body]');
    source.tabs.forEach(appId => {
      const pane = source.panes.get(appId);
      const app = findApp(appId);
      body.appendChild(pane);
      if(this.embed.has(appId)){
        pane.querySelector('.fallback')?.remove();
        if(!pane.querySelector('.pane-wait')) pane.appendChild(renderWaiting(app, `Reloading ${app.name}`));
        this.embed.watch(appId);
      }
      target.panes.set(appId, pane);
      target.tabs.push(appId);
    });
    source.el.remove();
    this.wins.delete(sourceId);
    this.order = this.order.filter(x => x !== sourceId);
    this.showTab(target, source.activeTab);
    this.focus(targetId);
    this.reorderZ();
    announce(`${source.app.name} merged into ${target.app.name} window`);
    this.changed();
    this.onMergeUndo?.(source.app.name, target.app.name, targetId, snapshot);
  }

  dropTab(win, appId){
    const wasActive = win.activeTab === appId;
    this.embed.release(appId);
    win.panes.get(appId)?.remove();
    win.panes.delete(appId);
    win.tabs = win.tabs.filter(t => t !== appId);
    if(win.app.id === appId){
      win.app = findApp(win.tabs[0]);
      win.el.setAttribute('aria-label', win.app.name);
    }
    if(wasActive) this.showTab(win, win.tabs[win.tabs.length - 1]);
    else this.renderTabs(win);
    this.changed();
  }

  closeTab(winId, appId){
    const win = this.wins.get(winId);
    if(!win || !win.tabs.includes(appId)) return;
    if(win.tabs.length === 1){ this.close(winId); return; }
    this.dropTab(win, appId);
    announce(`${findApp(appId).name} tab closed`);
  }

  closeOtherTabs(winId, keepId){
    const win = this.wins.get(winId);
    if(!win) return;
    this.showTab(win, keepId);
    win.tabs.filter(id => id !== keepId).forEach(id => this.closeTab(winId, id));
  }

  detachTab(winId, appId){
    const win = this.wins.get(winId);
    if(!win || win.tabs.length < 2) return null;
    const app = findApp(appId);
    if(app.stateful){
      announce(`Can't detach. ${app.name} would lose what you've typed`);
      this.onNotice?.(`${app.name} stays in this window so nothing you typed is lost`);
      this.shake(win);
      return null;
    }
    this.dropTab(win, appId);
    return this.create(app);
  }

  wireChrome(win){
    const { el } = win;
    el.addEventListener('pointerdown', () => this.focus(win.id), true);
    el.querySelector('[data-close]').addEventListener('click', () => this.close(win.id));
    el.querySelector('[data-min]').addEventListener('click', () => this.minimize(win.id));
    el.querySelector('[data-max]').addEventListener('click', () => this.toggleMaximize(win.id));
    el.querySelector('[data-focus-content]').addEventListener('click', () => {
      const pane = win.panes.get(win.activeTab);
      (pane.querySelector('iframe') || pane).focus();
    });

    const bar = el.querySelector('[data-drag]');
    bar.addEventListener('dblclick', e => {
      if(!e.target.closest('.wc, .win-tab-wrap') && !mobile.matches) this.toggleMaximize(win.id);
    });
    bar.addEventListener('contextmenu', e => {
      e.preventDefault();
      const tab = e.target.closest('[data-tab]');
      if(tab) this.onTabContextMenu?.(win, tab.dataset.tab, e.clientX, e.clientY);
      else this.onTitlebarContextMenu?.(win, e.clientX, e.clientY);
    });

    const strip = el.querySelector('[data-tabs]');
    strip.addEventListener('click', e => {
      const id = e.target.closest('[data-tab]')?.dataset.tab;
      if(!id) return;
      if(e.target.closest('[data-tab-close]')) this.closeTab(win.id, id);
      else if(id !== win.activeTab) this.showTab(win, id);
    });
    strip.addEventListener('mousedown', e => {
      const id = e.target.closest('[data-tab]')?.dataset.tab;
      if(id && e.button === 1){ e.preventDefault(); this.closeTab(win.id, id); }
    });
  }

  focus(id){
    const win = this.wins.get(id);
    if(!win || win.closing) return;
    if(win.minimized){ this.restore(id); return; }
    if(this.focusedId === id) return;
    this.order = this.order.filter(x => x !== id);
    this.order.push(id);
    this.reorderZ();
    this.changed();
  }

  reorderZ(){
    const top = this.order.length - 1;
    this.order.forEach((id, i) => {
      const { el } = this.wins.get(id);
      el.style.zIndex = Z_BASE + i;
      el.classList.toggle('is-focused', i === top);
      el.classList.toggle('is-unfocused', i !== top);
    });
  }

  persistGeometry(win){
    store.setGeometry(win.app.id, {
      frame:{ ...win.frame },
      restoreFrame: win.restoreFrame ? { ...win.restoreFrame } : null,
      maximized: win.maximized
    });
  }

  snapshot(win){
    return { appId:win.app.id, tabs:[...win.tabs], activeTab:win.activeTab, minimized:win.minimized };
  }

  close(id, { silent } = {}){
    const win = this.wins.get(id);
    if(!win || win.closing) return;
    win.closing = true;
    const snapshot = this.snapshot(win);
    const { el, frame:f } = win;
    this.order = this.order.filter(x => x !== id);
    this.reorderZ();
    el.style.pointerEvents = 'none';
    this.changed();
    announce(`${win.app.name} closed`);
    if(!silent) this.onCloseUndo?.(win.app.name, snapshot);

    const finish = () => {
      if(!this.wins.has(id)) return;
      win.tabs.forEach(t => { if(!this.findWin(t)) this.embed.release(t); });
      el.remove();
      this.wins.delete(id);
      this.changed();
    };
    if(win.minimized){ finish(); return; }
    win.tabs.forEach(t => this.embed.frames.delete(t));
    play(el, [{ opacity:0, transform:at(f.x + f.w * .02, f.y + f.h * .02, .96) }], { duration:130, easing:EASE.in, fill:'forwards' }).then(finish);
  }

  closeAll(){ this.liveWins().forEach(w => this.close(w.id, { silent:true })); }
  closeFocused(){ if(this.focusedId) this.close(this.focusedId); }

  restoreSnapshot(entry){
    const tabs = (entry.tabs || [entry.appId]).filter(id => findApp(id) && !this.findWin(id));
    if(!tabs.length) return null;
    const primary = tabs.includes(entry.appId) ? entry.appId : tabs[0];
    const win = this.create(findApp(primary), { instant:true });
    tabs.filter(id => id !== primary).forEach(id => this.addTab(win, findApp(id), true));
    if(win.tabs.includes(entry.activeTab)) this.showTab(win, entry.activeTab);
    if(entry.minimized) this.minimize(win.id, { instant:true });
    return win;
  }

  forceNew(app, flipFrom){
    const existing = this.findWin(app.id);
    if(existing){
      if(existing.tabs.length > 1) return this.detachTab(existing.id, app.id);
      this.embed.release(app.id);
      existing.el.remove();
      this.wins.delete(existing.id);
      this.order = this.order.filter(x => x !== existing.id);
      store.deleteGeometry(app.id);
    }
    return this.create(app, { flipFrom });
  }

  minimize(id, { instant } = {}){
    const win = this.wins.get(id);
    if(!win || win.closing || win.minimized) return;
    win.minimized = true;
    this.order = this.order.filter(x => x !== id);
    this.reorderZ();
    this.changed();
    const { el, frame:f } = win;
    const hide = () => {
      if(!win.minimized) return;
      el.classList.add('is-minimized');
      halt(el);
    };
    if(instant || reduced()){ hide(); return; }
    announce(`${win.app.name} minimised`);
    const target = this.dockRectFor?.(win.activeTab);
    const to = target?.width ? shrunkTo(target, f) : at(f.x + f.w * .05, f.y + 40, .9);
    play(el, [{ opacity:1 }, { opacity:1, offset:.45 }, { opacity:0, transform:to }], { duration:240, easing:'cubic-bezier(.5,0,.6,1)', fill:'forwards' })
      .then(finished => { if(finished) hide(); });
  }

  minimizeFocused(){ if(this.focusedId) this.minimize(this.focusedId); }
  minimizeAll(){ this.liveWins().forEach(w => this.minimize(w.id)); }
  restoreAll(){ this.liveWins().forEach(w => this.restore(w.id)); }

  restore(id){
    const win = this.wins.get(id);
    if(!win || win.closing || !win.minimized) return;
    const { el } = win;
    const hidden = el.classList.contains('is-minimized');
    const from = hidden ? this.dockRectFor?.(win.activeTab) : el.getBoundingClientRect();
    const opacity = hidden ? 0 : Number(getComputedStyle(el).opacity);
    win.minimized = false;
    halt(el);
    el.classList.remove('is-minimized');
    applyFrame(el, win.frame);
    this.order.push(id);
    this.reorderZ();
    this.enter(win, from, opacity);
    store.recordRecent(win.activeTab);
    announce(`${win.app.name} restored`);
    this.changed();
  }

  reloadTab(winId, appId){
    const pane = this.wins.get(winId)?.panes.get(appId);
    if(!pane || !this.embed.has(appId)) return;
    const app = findApp(appId);
    pane.querySelector('.fallback')?.remove();
    if(!pane.querySelector('.pane-wait')) pane.appendChild(renderWaiting(app, `Reloading ${app.name}`));
    this.embed.reload(appId);
    announce(`Reloading ${app.name}`);
  }

  commitFrame(win, frame, instant){
    const { el } = win;
    if(win.minimized) el.classList.add('is-minimized');
    const animated = !instant && !win.minimized && !mobile.matches && !reduced();
    const from = animated ? el.getBoundingClientRect() : null;
    halt(el);
    applyFrame(el, frame);
    if(from?.width) play(el, [
      { transform:at(from.left, from.top, from.width / frame.w, from.height / frame.h) },
      { transform:at(frame.x, frame.y) }
    ], SPRING.standard);
  }

  toggleMaximize(id){
    const win = this.wins.get(id);
    if(!win || win.closing) return;
    if(!win.maximized && !win.snapped) win.restoreFrame = { ...win.frame };
    win.maximized = !win.maximized;
    this.applyMaximize(win);
    this.changed();
  }

  applyMaximize(win, instant){
    const target = win.maximized ? zoneRect('top') : clamp(win.restoreFrame || defaultFrame());
    this.commitFrame(win, target, instant);
    win.frame = target;
    win.snapped = win.maximized ? 'top' : null;
    if(!win.maximized) win.restoreFrame = null;
    win.el.querySelector('[data-max]').setAttribute('aria-label', win.maximized ? 'Restore' : 'Maximise');
    this.persistGeometry(win);
  }

  snap(id, zone){
    const win = this.wins.get(id);
    if(!win || win.closing) return;
    if(win.minimized) this.restore(id);
    if(!win.maximized && !win.snapped) win.restoreFrame = { ...win.frame };
    win.maximized = zone === 'top';
    if(win.maximized) this.applyMaximize(win);
    else{
      const rect = zoneRect(zone);
      this.commitFrame(win, rect);
      win.frame = rect;
      win.snapped = zone;
      this.persistGeometry(win);
    }
    this.changed();
  }

  unsnap(id){
    const win = this.wins.get(id);
    if(!win) return;
    if(win.maximized){ this.toggleMaximize(id); return; }
    if(!win.snapped || !win.restoreFrame) return;
    const frame = clamp(win.restoreFrame);
    this.commitFrame(win, frame);
    Object.assign(win, { frame, restoreFrame:null, snapped:null });
    this.persistGeometry(win);
    this.changed();
  }

  resetFrame(id){
    const win = this.wins.get(id);
    if(!win) return;
    if(win.minimized) this.restore(id);
    const frame = defaultFrame();
    this.commitFrame(win, frame);
    Object.assign(win, { frame, maximized:false, snapped:null, restoreFrame:null });
    store.deleteGeometry(win.app.id);
    announce(`${win.app.name} window reset`);
    this.changed();
  }

  tileAll(){
    const wins = this.order.map(id => this.wins.get(id));
    if(!wins.length) return;
    const top = area.top + 2;
    const cols = Math.ceil(Math.sqrt(wins.length));
    const rows = Math.ceil(wins.length / cols);
    const h = (innerHeight - top - area.dock - GAP * (rows - 1)) / rows;
    wins.forEach((win, i) => {
      const row = Math.floor(i / cols);
      const inRow = row === rows - 1 ? wins.length - row * cols : cols;
      const w = (innerWidth - GAP * (inRow + 1)) / inRow;
      const frame = {
        x: Math.round(GAP + (i % cols) * (w + GAP)), y: Math.round(top + row * (h + GAP)),
        w: Math.round(Math.max(MIN_W, w)), h: Math.round(Math.max(MIN_H, h))
      };
      this.commitFrame(win, frame);
      Object.assign(win, { frame, maximized:false, snapped:null, restoreFrame:null });
      this.persistGeometry(win);
    });
    announce(`${wins.length} windows tiled`);
    this.changed();
  }

  reflow(){
    this.wins.forEach(win => {
      if(win.closing) return;
      const frame = win.snapped ? zoneRect(win.snapped) : clamp(win.frame);
      this.commitFrame(win, frame, true);
      win.frame = frame;
    });
  }

  cycle(back){
    if(this.order.length < 2) return;
    if(back) this.order.push(this.order.shift());
    else this.order.unshift(this.order.pop());
    this.reorderZ();
    const win = this.focusedWin;
    announce(`${findApp(win.activeTab).name} focused`);
    win.el.querySelector('[data-drag]').focus({ preventScroll:true });
    this.changed();
  }

  checkInvariants(){
    const warn = message => console.warn('[lux]', message);
    if(new Set(this.order).size !== this.order.length) warn('duplicate window in order');
    this.order.forEach(id => { if(!this.wins.has(id)) warn(`order contains missing window ${id}`); });
    const hosted = new Set();
    this.liveWins().forEach(win => {
      if(!win.tabs.includes(win.activeTab)) warn(`${win.id} shows a tab it does not have`);
      win.tabs.forEach(t => {
        if(hosted.has(t)) warn(`${t} is hosted twice`);
        hosted.add(t);
        if(!win.panes.has(t)) warn(`${t} has no pane`);
      });
    });
  }

  dropTargetAt(x, y, exceptId){
    for(let i = this.order.length - 1; i >= 0; i--){
      const id = this.order[i];
      if(id === exceptId) continue;
      const { frame:f } = this.wins.get(id);
      if(x < f.x || x > f.x + f.w || y < f.y || y > f.y + f.h) continue;
      return y <= f.y + BAR_H ? id : null;
    }
    return null;
  }

  showPreview(zone, win, pos){
    const { preview } = this;
    if(!zone){ preview.classList.remove('is-on'); return; }
    if(!preview.classList.contains('is-on')){
      preview.style.transition = 'none';
      applyFrame(preview, { ...win.frame, ...pos });
      void preview.offsetWidth;
      preview.style.transition = '';
    }
    preview.style.zIndex = Z_BASE + this.order.length;
    applyFrame(preview, zoneRect(zone));
    preview.classList.add('is-on');
  }

  bindDrag(win){
    const { el } = win;
    const bar = el.querySelector('[data-drag]');
    let drag = null;
    let raf = null;

    const begin = e => {
      const rect = el.getBoundingClientRect();
      halt(el);
      drag = { mode:'move', dx:e.clientX - rect.left, dy:e.clientY - rect.top, px:e.clientX, py:e.clientY, x:rect.left, y:rect.top, moved:false, zone:null, target:null };
    };

    const tearOff = e => {
      const ratio = (e.clientX - win.frame.x) / win.frame.w;
      const size = win.restoreFrame || defaultFrame();
      win.frame = { x:Math.round(e.clientX - size.w * ratio), y:Math.max(area.top, Math.round(e.clientY - 20)), w:size.w, h:size.h };
      Object.assign(win, { maximized:false, snapped:null, restoreFrame:null });
      halt(el);
      applyFrame(el, win.frame);
      el.querySelector('[data-max]').setAttribute('aria-label', 'Maximise');
      begin(e);
    };

    const setTarget = id => {
      if(drag.target === id) return;
      if(drag.target) this.wins.get(drag.target)?.el.querySelector('.win-bar').classList.remove('is-drop-target');
      if(id) this.wins.get(id).el.querySelector('.win-bar').classList.add('is-drop-target');
      drag.target = id;
    };

    const frame = () => {
      raf = null;
      if(!drag) return;
      if(drag.mode === 'sheet'){
        const pull = Math.max(0, drag.py - drag.startY);
        el.style.translate = `0 ${pull < 60 ? pull : 60 + (pull - 60) * .5}px`;
        return;
      }
      drag.x = drag.px - drag.dx;
      drag.y = Math.max(area.top, drag.py - drag.dy);
      el.style.transform = `translate3d(${drag.x}px,${drag.y}px,0)`;
      setTarget(this.dropTargetAt(drag.px, drag.py, win.id));
      const zone = drag.target ? null : zoneAt(drag.px, drag.py);
      if(zone !== drag.zone){
        drag.zone = zone;
        this.showPreview(zone, win, { x:drag.x, y:drag.y });
      }
    };

    const end = cancelled => {
      if(!drag) return;
      if(raf){ cancelAnimationFrame(raf); frame(); cancelAnimationFrame(raf); raf = null; }
      const done = drag;
      if(done.mode === 'move') setTarget(null);
      const target = done.target;
      drag = null;
      root.classList.remove('is-moving');
      el.classList.remove('is-drag-live');
      this.showPreview(null);

      if(done.mode === 'sheet'){
        if(!cancelled && done.py - done.startY > DISMISS_PX){ this.close(win.id); return; }
        const from = el.style.translate;
        el.style.translate = '';
        if(from) play(el, [{ translate:from }, { translate:'0 0' }], SPRING.snappy);
        return;
      }
      if(done.mode !== 'move' || !done.moved) return;
      win.frame = { ...win.frame, x:done.x, y:done.y };
      this.reorderZ();
      if(!cancelled && done.dropId){ this.mergeInto(win.id, done.dropId); return; }
      if(!cancelled && done.zone){
        const keep = clamp(win.frame);
        win.frame = keep;
        win.restoreFrame = keep;
        this.snapFromDrag(win, done.zone);
        return;
      }
      const settled = clamp(win.frame);
      if(settled.x !== Math.round(done.x) || settled.y !== Math.round(done.y)) this.commitFrame(win, settled);
      else applyFrame(el, settled);
      win.frame = settled;
      this.persistGeometry(win);
      return target;
    };

    bar.addEventListener('pointerdown', e => {
      if(e.target.closest('.wc, .win-tab-wrap, [data-focus-content]')) return;
      if(mobile.matches){
        halt(el);
        drag = { mode:'sheet', startY:e.clientY, py:e.clientY, target:null };
      }else{
        if(e.button !== 0) return;
        if(win.maximized || win.snapped) drag = { mode:'pending', sx:e.clientX, sy:e.clientY, target:null };
        else begin(e);
      }
      try{ bar.setPointerCapture(e.pointerId); }catch(err){}
    });

    bar.addEventListener('pointermove', e => {
      if(!drag) return;
      if(drag.mode === 'pending'){
        if(Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
        tearOff(e);
      }
      if(drag.mode === 'move' && !drag.moved){
        if(e.clientX === drag.px && e.clientY === drag.py) return;
        drag.moved = true;
        root.classList.add('is-moving');
        el.classList.add('is-drag-live');
        el.style.zIndex = Z_BASE + this.order.length + 1;
      }
      drag.px = e.clientX;
      drag.py = e.clientY;
      if(!raf) raf = requestAnimationFrame(frame);
    });

    bar.addEventListener('pointerup', () => {
      if(drag?.mode === 'move' && drag.moved) drag.dropId = this.dropTargetAt(drag.px, drag.py, win.id);
      end(false);
    });
    bar.addEventListener('pointercancel', () => end(true));
    bar.addEventListener('lostpointercapture', () => end(true));
  }

  snapFromDrag(win, zone){
    win.maximized = zone === 'top';
    if(win.maximized) this.applyMaximize(win);
    else{
      const rect = zoneRect(zone);
      this.commitFrame(win, rect);
      win.frame = rect;
      win.snapped = zone;
      this.persistGeometry(win);
    }
    this.changed();
  }

  bindResize(win){
    const { el } = win;
    let active = null;
    let raf = null;

    const frame = () => {
      raf = null;
      if(!active) return;
      const { dir, start } = active;
      const dx = active.px - active.sx;
      const dy = active.py - active.sy;
      let { x, y, w, h } = start;
      if(dir.includes('e')) w = Math.max(MIN_W, w + dx);
      if(dir.includes('s')) h = Math.max(MIN_H, h + dy);
      if(dir.includes('w')){ w = Math.max(MIN_W, w - dx); x = start.x + start.w - w; }
      if(dir.includes('n')){
        h = Math.max(MIN_H, Math.min(h - dy, start.y + start.h - area.top - 2));
        y = start.y + start.h - h;
      }
      win.frame = { x:Math.round(x), y:Math.round(y), w:Math.round(w), h:Math.round(h) };
      applyFrame(el, win.frame);
    };

    const end = () => {
      if(!active) return;
      if(raf){ cancelAnimationFrame(raf); frame(); }
      const { moved } = active;
      active = null;
      root.classList.remove('is-moving');
      if(moved) this.persistGeometry(win);
    };

    el.querySelectorAll('[data-resize]').forEach(handle => {
      handle.addEventListener('pointerdown', e => {
        if(e.button !== 0) return;
        halt(el);
        active = { dir:handle.dataset.resize, sx:e.clientX, sy:e.clientY, start:{ ...win.frame }, moved:false };
        root.classList.add('is-moving');
        try{ handle.setPointerCapture(e.pointerId); }catch(err){}
      });
      handle.addEventListener('pointermove', e => {
        if(!active) return;
        if(!active.moved){
          active.moved = true;
          Object.assign(win, { maximized:false, snapped:null, restoreFrame:null });
        }
        active.px = e.clientX;
        active.py = e.clientY;
        if(!raf) raf = requestAnimationFrame(frame);
      });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => handle.addEventListener(type, end));
    });
  }
}
