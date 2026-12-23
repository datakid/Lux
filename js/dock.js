import { fmtKey, findApp, html, icon, raw } from './catalog.js';
import { store } from './store.js';
import { reduced } from './motion.js';
import { openMenu, warm } from './ui.js';

const TILE = 48;
const PEAK = .26;
const RADIUS = 118;
const STIFFNESS = 520;
const DAMPING = 38;
const DRAG_THRESHOLD = 6;
const TIP_DELAY = 320;

export class Dock{
  constructor(el, { onActivate, onShowDesktop, menuFor, onReorder }){
    this.el = el;
    this.onActivate = onActivate;
    this.menuFor = menuFor;
    this.onReorder = onReorder;
    this.tiles = [];
    this.mouseX = null;
    this.pressedId = null;
    this.drag = null;
    this.running = false;
    this.last = 0;
    this.wm = null;

    el.innerHTML = html`
      <div class="dock-tiles"></div>
      <div class="dock-divider" aria-hidden="true"></div>
      <button type="button" class="dock-desktop" aria-label="Show desktop">${icon('desktop')}</button>
      <div class="dock-tip" role="tooltip"></div>`;
    this.tilesEl = el.querySelector('.dock-tiles');
    this.tip = el.querySelector('.dock-tip');
    el.querySelector('.dock-desktop').addEventListener('click', onShowDesktop);
    this.render();
    this.bindPointer();
    this.bindKeys();
    this.bindTip();
  }

  render(){
    this.tilesEl.innerHTML = '';
    this.tiles = store.dockOrder().map((id, i) => {
      const app = findApp(id);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'dock-tile';
      el.dataset.app = id;
      el.tabIndex = i === 0 ? 0 : -1;
      el.innerHTML = icon(app.icon).value;
      this.tilesEl.appendChild(el);
      return { id, app, el, scale:1, velocity:0, center:0 };
    });
    this.el.classList.toggle('is-empty', !this.tiles.length);
    this.cacheCenters();
    if(this.wm) this.sync(this.wm);
  }

  sync(wm){
    this.wm = wm;
    const focused = wm.focusedWin?.activeTab;
    this.tiles.forEach(({ id, app, el }) => {
      const win = wm.findWin(id);
      el.classList.toggle('has-window', !!win);
      el.classList.toggle('is-minimized', !!win?.minimized);
      el.classList.toggle('is-focused', focused === id);
      el.setAttribute('aria-label', `${app.name}${win ? (win.minimized ? ', minimised' : ', open') : ''}`);
    });
  }

  cacheCenters(){
    const left = this.tilesEl.getBoundingClientRect().left - this.tilesEl.offsetLeft;
    this.tiles.forEach(t => { t.center = left + t.el.offsetLeft + TILE / 2; });
  }

  rectFor(appId){
    return this.tiles.find(t => t.id === appId)?.el.getBoundingClientRect() || null;
  }

  wake(){
    if(this.running || reduced()) return;
    this.running = true;
    this.last = 0;
    this.el.classList.add('is-animating');
    requestAnimationFrame(t => this.tick(t));
  }

  tick(now){
    const dt = this.last ? Math.min(.032, (now - this.last) / 1000) : 1 / 60;
    this.last = now;
    const step = dt / 2;
    let settled = true;
    let total = 0;

    this.tiles.forEach(t => {
      let target = 1;
      if(this.mouseX !== null && !this.drag?.moved){
        const distance = Math.abs(this.mouseX - t.center);
        if(distance < RADIUS) target += PEAK * Math.cos((distance / RADIUS) * (Math.PI / 2)) ** 2;
      }
      if(this.pressedId === t.id) target *= .9;
      for(let i = 0; i < 2; i++){
        t.velocity += ((target - t.scale) * STIFFNESS - t.velocity * DAMPING) * step;
        t.scale += t.velocity * step;
      }
      if(Math.abs(target - t.scale) > .0008 || Math.abs(t.velocity) > .008) settled = false;
      else{ t.scale = target; t.velocity = 0; }
      total += (t.scale - 1) * TILE;
    });

    let before = 0;
    this.tiles.forEach(t => {
      const extra = (t.scale - 1) * TILE;
      const shift = (before - (total - before - extra)) / 2;
      before += extra;
      if(this.drag?.moved && this.drag.id === t.id) return;
      t.el.style.transform = t.scale === 1 && Math.abs(shift) < .01 ? '' : `translateX(${shift.toFixed(2)}px) scale(${t.scale.toFixed(4)})`;
    });

    if(settled){
      this.running = false;
      if(this.mouseX === null) this.el.classList.remove('is-animating');
      return;
    }
    requestAnimationFrame(t => this.tick(t));
  }

  bindPointer(){
    const { el } = this;
    const tileOf = e => e.target.closest('.dock-tile');

    el.addEventListener('pointerenter', () => this.cacheCenters());
    el.addEventListener('pointerleave', () => { this.mouseX = null; this.wake(); });

    el.addEventListener('pointerdown', e => {
      const tile = tileOf(e);
      if(!tile || e.button !== 0) return;
      this.pressedId = tile.dataset.app;
      this.drag = { id:tile.dataset.app, tile, startX:e.clientX, moved:false };
      try{ tile.setPointerCapture(e.pointerId); }catch(err){}
      this.wake();
    });

    el.addEventListener('pointermove', e => {
      if(e.pointerType === 'mouse'){ this.mouseX = e.clientX; this.wake(); }
      const { drag } = this;
      if(!drag) return;
      if(!drag.moved){
        if(Math.abs(e.clientX - drag.startX) < DRAG_THRESHOLD) return;
        drag.moved = true;
        this.pressedId = null;
        drag.tile.classList.add('is-dragging');
      }
      const next = this.tiles.filter(t => t.id !== drag.id).sort((a, b) => a.center - b.center).find(t => e.clientX < t.center)?.el || null;
      if(next !== drag.tile.nextSibling){
        const before = drag.tile.offsetLeft;
        this.tilesEl.insertBefore(drag.tile, next);
        drag.startX += drag.tile.offsetLeft - before;
        this.cacheCenters();
      }
      drag.tile.style.transform = `translateX(${e.clientX - drag.startX}px) scale(1.08)`;
    });

    const end = cancelled => {
      const { drag } = this;
      if(!drag) return;
      this.drag = null;
      this.pressedId = null;
      if(drag.moved){
        store.set('dockOrder', [...this.tilesEl.children].map(c => c.dataset.app));
        this.render();
        this.onReorder();
      }else if(!cancelled) this.onActivate(findApp(drag.id), drag.tile.getBoundingClientRect());
      this.wake();
    };
    el.addEventListener('pointerup', () => end(false));
    el.addEventListener('pointercancel', () => end(true));

    el.addEventListener('contextmenu', e => {
      const tile = tileOf(e);
      if(!tile) return;
      e.preventDefault();
      openMenu({ x:e.clientX, y:e.clientY, items:this.menuFor(findApp(tile.dataset.app)), invoker:tile });
    });
  }

  bindKeys(){
    this.el.addEventListener('keydown', e => {
      const tile = e.target.closest('.dock-tile');
      if(!tile) return;
      if(e.key === 'Enter' || e.key === ' '){
        e.preventDefault();
        this.onActivate(findApp(tile.dataset.app), tile.getBoundingClientRect());
        return;
      }
      const els = [...this.tilesEl.children];
      const i = els.indexOf(tile);
      const next = { ArrowRight:els[(i + 1) % els.length], ArrowLeft:els[(i - 1 + els.length) % els.length], Home:els[0], End:els[els.length - 1] }[e.key];
      if(!next) return;
      e.preventDefault();
      tile.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    });
  }

  bindTip(){
    let timer = null;
    const show = tile => {
      const app = findApp(tile.dataset.app);
      const key = store.launchKey(app.id);
      this.tip.innerHTML = html`${app.name}${key ? raw(html`<kbd>${fmtKey(key)}</kbd>`) : ''}`;
      const rect = tile.getBoundingClientRect();
      this.tip.style.left = `${rect.left + rect.width / 2 - this.el.getBoundingClientRect().left}px`;
      this.tip.classList.add('is-on');
    };
    const hide = () => { clearTimeout(timer); this.tip.classList.remove('is-on'); };

    this.el.addEventListener('pointerover', e => {
      const tile = e.target.closest('.dock-tile');
      if(!tile || e.pointerType !== 'mouse' || this.drag) return;
      warm(findApp(tile.dataset.app));
      clearTimeout(timer);
      if(this.tip.classList.contains('is-on')) show(tile);
      else timer = setTimeout(() => show(tile), TIP_DELAY);
    });
    this.el.addEventListener('pointerleave', hide);
    this.el.addEventListener('pointerdown', hide, true);
    this.el.addEventListener('focusin', e => {
      const tile = e.target.closest('.dock-tile');
      if(tile?.matches(':focus-visible')) show(tile);
    });
    this.el.addEventListener('focusout', hide);
  }
}
