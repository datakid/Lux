import { findApp, fmtKey, html, icon } from './catalog.js';
import { store } from './store.js';
import { bindLongPress, openMenu, warm } from './ui.js';
import { desktopMenu, libraryMenu } from './menus.js';

function ago(timestamp){
  if(!timestamp) return '';
  const minutes = Math.floor((Date.now() - timestamp) / 60000);
  if(minutes < 1) return 'Just now';
  if(minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if(hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days < 30 ? `${days}d ago` : '';
}

export class Home{
  constructor(root, ctx){
    this.root = root;
    this.ctx = ctx;
    this.jump = root.querySelector('[data-jump]');
    this.jumpWrap = root.querySelector('[data-jump-wrap]');
    this.library = root.querySelector('[data-pinned]');
    this.jumpKey = null;
    root.querySelector('[data-search]').addEventListener('click', () => ctx.palette.open());
    root.addEventListener('contextmenu', e => {
      if(e.target.closest('button, a, input')) return;
      e.preventDefault();
      openMenu({ x:e.clientX, y:e.clientY, items:desktopMenu(ctx) });
    });
    this.bindPull();
    this.renderLibrary();
  }

  wireTile(tile, app){
    const menu = e => openMenu({ x:e.clientX, y:e.clientY, items:libraryMenu(app, this.ctx), invoker:tile });
    tile.addEventListener('pointerenter', () => warm(app));
    tile.addEventListener('click', () => this.ctx.launch(app, tile));
    tile.addEventListener('contextmenu', e => { e.preventDefault(); menu(e); });
    bindLongPress(tile, menu);
  }

  renderContinue(){
    const ids = store.get('showContinueRow')
      ? store.recentIds(16).filter(id => findApp(id) && !this.ctx.wm.isOpen(id)).slice(0, 3)
      : [];
    const key = ids.join();
    if(key === this.jumpKey) return;
    this.jumpKey = key;
    this.jumpWrap.hidden = !ids.length;
    this.jump.innerHTML = '';
    ids.forEach(id => {
      const app = findApp(id);
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'jump-tile';
      tile.innerHTML = html`${icon(app.icon)}${app.name}`;
      this.wireTile(tile, app);
      this.jump.appendChild(tile);
    });
  }

  renderLibrary(){
    const order = store.pinned();
    this.library.innerHTML = '';
    order.forEach(id => {
      const app = findApp(id);
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'app-row';
      row.draggable = true;
      row.dataset.id = id;
      row.innerHTML = html`${icon(app.icon)}<span class="app-text"><span class="app-name">${app.name}</span><span class="app-desc">${app.desc}</span></span><span class="app-when"></span><kbd></kbd>`;
      this.wireTile(row, app);
      this.bindReorder(row);
      this.library.appendChild(row);
    });
    if(!order.length){
      const empty = document.createElement('button');
      empty.type = 'button';
      empty.className = 'library-empty';
      empty.textContent = 'Your library is empty. Find an app and right-click it to add it back.';
      empty.addEventListener('click', () => this.ctx.palette.open('/'));
      this.library.appendChild(empty);
    }
    this.refresh();
  }

  refresh(){
    this.renderContinue();
    this.library.querySelectorAll('.app-row').forEach(row => {
      const { id } = row.dataset;
      const win = this.ctx.wm.findWin(id);
      row.classList.toggle('is-on', !!win);
      row.querySelector('.app-when').textContent = win ? (win.minimized ? 'Minimised' : 'Open') : ago(store.lastUsed(id));
      row.querySelector('kbd').textContent = fmtKey(store.launchKey(id));
    });
  }

  bindReorder(row){
    row.addEventListener('dragstart', e => {
      e.dataTransfer.setData('text/plain', row.dataset.id);
      e.dataTransfer.effectAllowed = 'move';
      requestAnimationFrame(() => row.classList.add('is-dragging'));
    });
    row.addEventListener('dragend', () => row.classList.remove('is-dragging'));
    row.addEventListener('dragover', e => e.preventDefault());
    row.addEventListener('drop', e => {
      e.preventDefault();
      const order = [...store.pinned()];
      const from = order.indexOf(e.dataTransfer.getData('text/plain'));
      const to = order.indexOf(row.dataset.id);
      if(from < 0 || to < 0 || from === to) return;
      order.splice(to, 0, ...order.splice(from, 1));
      store.set('pinned', order);
      this.renderLibrary();
    });
  }

  bindPull(){
    const { root, ctx } = this;
    const bar = root.querySelector('[data-pull-indicator]');
    const threshold = 68;
    let startY = null;
    root.addEventListener('touchstart', e => {
      startY = root.scrollTop <= 2 && !e.target.closest('button') ? e.touches[0].clientY : null;
    }, { passive:true });
    root.addEventListener('touchmove', e => {
      if(startY === null) return;
      const pull = Math.max(0, Math.min(110, e.touches[0].clientY - startY));
      const progress = Math.min(1, pull / threshold);
      bar.style.opacity = String(progress);
      bar.style.transform = `translateY(${pull * .35}px) scaleX(${.6 + progress * .4})`;
    }, { passive:true });
    const end = e => {
      if(startY === null) return;
      const pulled = e.type === 'touchend' && e.changedTouches[0].clientY - startY >= threshold;
      startY = null;
      bar.style.opacity = '';
      bar.style.transform = '';
      if(pulled) ctx.palette.open();
    };
    root.addEventListener('touchend', end);
    root.addEventListener('touchcancel', end);
  }
}

export function startClock(onTick){
  let timer = null;

  function render(){
    const now = new Date();
    const hours = now.getHours();
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const time = store.get('clockHour12')
      ? `${hours % 12 || 12}:${minutes}<small>${hours < 12 ? 'AM' : 'PM'}</small>`
      : `${String(hours).padStart(2, '0')}:${minutes}`;
    document.querySelectorAll('[data-clock]').forEach(el => { el.innerHTML = time; });
    document.querySelector('[data-date]').textContent = now.toLocaleDateString('en-US', { weekday:'long', month:'long', day:'numeric' });

    const quarter = hours + Math.floor(now.getMinutes() / 15) / 4;
    const arc = ((quarter + 18) % 12) / 12;
    document.documentElement.style.setProperty('--sun', `${(-32 + arc * 52).toFixed(1)}deg`);
  }

  function schedule(){
    clearTimeout(timer);
    render();
    onTick?.();
    timer = setTimeout(schedule, 60050 - (Date.now() % 60000));
  }

  document.addEventListener('visibilitychange', () => {
    if(document.hidden) clearTimeout(timer);
    else schedule();
  });
  schedule();
  return { refresh:render };
}
