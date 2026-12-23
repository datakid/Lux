import { fmtKey, html, icon, originOf, raw } from './catalog.js';

const liveEl = document.getElementById('live-region');

export function announce(message){
  liveEl.textContent = '';
  requestAnimationFrame(() => { liveEl.textContent = message; });
}

export function launchLink(url){
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function openExternal(app){
  launchLink(app.url);
  announce(`Opening ${app.name} in a new tab`);
}

export async function copyText(text, label){
  try{
    await navigator.clipboard.writeText(text);
    announce(`${label} copied`);
  }catch(err){
    announce(`Couldn't copy ${label.toLowerCase()}`);
  }
}

const warmed = new Set();

export function warm(app){
  const origin = app && originOf(app.url);
  if(!origin || warmed.has(origin)) return;
  warmed.add(origin);
  const link = document.createElement('link');
  link.rel = 'preconnect';
  link.href = origin;
  document.head.appendChild(link);
}

let menuRoot = null;

export const isMenuOpen = () => !!menuRoot;

function closeLevel(level){
  if(level.submenu) closeLevel(level.submenu);
  level.cleanup?.();
  level.el.remove();
}

export function closeAllMenus(){
  if(!menuRoot) return;
  const { invoker } = menuRoot;
  closeLevel(menuRoot);
  menuRoot = null;
  if(invoker && document.contains(invoker)) invoker.focus({ preventScroll:true });
}

function inMenuTree(level, target){
  for(let l = level; l; l = l.submenu) if(l.el.contains(target)) return true;
  return false;
}

function buildItem(item){
  if(item.type === 'separator' || item.type === 'label'){
    const el = document.createElement('div');
    el.className = item.type === 'label' ? 'menu-heading' : 'menu-separator';
    if(item.type === 'label') el.textContent = item.label;
    else el.setAttribute('role', 'separator');
    return el;
  }
  const checkable = item.type === 'checkbox' || item.type === 'radio';
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `menu-item${item.danger ? ' is-danger' : ''}`;
  el.tabIndex = -1;
  el.setAttribute('role', checkable ? `menuitem${item.type}` : 'menuitem');
  if(checkable) el.setAttribute('aria-checked', String(!!item.checked));
  if(item.disabled) el.setAttribute('aria-disabled', 'true');
  if(item.type === 'submenu') el.setAttribute('aria-haspopup', 'menu');
  const glyph = checkable ? (item.checked ? icon('check') : '') : item.icon ? icon(item.icon) : '';
  el.innerHTML = html`<span class="menu-icon">${glyph}</span><span class="menu-label">${item.label}</span>${item.accel ? raw(html`<kbd>${fmtKey(item.accel)}</kbd>`) : ''}${item.type === 'submenu' ? icon('chevron', 'menu-arrow') : ''}`;
  return el;
}

function place(el, { x, y, anchorEl, placement }){
  const pad = 8;
  const width = el.offsetWidth;
  const height = el.offsetHeight;
  let left = x, top = y, originX = 'left', originY = 'top';
  if(anchorEl && placement === 'submenu'){
    const a = anchorEl.getBoundingClientRect();
    left = a.right + 2;
    top = a.top - 5;
    if(left + width > innerWidth - pad){ left = a.left - width - 2; originX = 'right'; }
  }else if(anchorEl){
    const a = anchorEl.getBoundingClientRect();
    left = a.left;
    top = a.bottom + 4;
  }else{
    if(left + width > innerWidth - pad){ left = x - width; originX = 'right'; }
    if(top + height > innerHeight - pad){ top = y - height; originY = 'bottom'; }
  }
  el.style.left = `${Math.max(pad, Math.min(left, innerWidth - width - pad))}px`;
  el.style.top = `${Math.max(pad, Math.min(top, innerHeight - height - pad))}px`;
  el.style.transformOrigin = `${originY} ${originX}`;
}

function setActive(level, el){
  level.activeEl?.classList.remove('is-active');
  level.activeEl = el;
  if(el){
    el.classList.add('is-active');
    el.focus({ preventScroll:true });
    el.scrollIntoView({ block:'nearest' });
  }
}

function closeSubmenu(level){
  if(!level.submenu) return;
  closeLevel(level.submenu);
  level.submenu = null;
}

function openSubmenu(level, entry, focusFirst){
  closeSubmenu(level);
  level.submenu = createLevel(entry.item.items, { anchorEl:entry.el, placement:'submenu', invoker:level.invoker, parent:level });
  if(focusFirst) setActive(level.submenu, level.submenu.entries.find(x => !x.item.disabled)?.el);
}

function activate(level, entry){
  if(entry.item.disabled) return;
  if(entry.item.type === 'submenu'){ openSubmenu(level, entry, true); return; }
  closeAllMenus();
  entry.item.action?.();
}

function backToParent(level){
  const { parent } = level;
  closeSubmenu(parent);
  setActive(parent, parent.activeEl);
}

function onMenuKey(level, e){
  const enabled = level.entries.filter(x => !x.item.disabled);
  const index = enabled.findIndex(x => x.el === level.activeEl);
  const current = enabled[index];
  const go = i => setActive(level, enabled[(i + enabled.length) % enabled.length]?.el);

  if(e.key === 'ArrowDown') go(index + 1);
  else if(e.key === 'ArrowUp') go(index < 0 ? -1 : index - 1);
  else if(e.key === 'Home') go(0);
  else if(e.key === 'End') go(-1);
  else if(e.key === 'ArrowRight'){ if(current?.item.type === 'submenu') openSubmenu(level, current, true); }
  else if(e.key === 'ArrowLeft'){ if(level.parent) backToParent(level); }
  else if(e.key === 'Enter' || e.key === ' '){ if(current) activate(level, current); }
  else if(e.key === 'Escape') level.parent ? backToParent(level) : closeAllMenus();
  else if(e.key.length === 1 && /[a-z0-9]/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey){
    clearTimeout(level.typeTimer);
    level.typed = (level.typed || '') + e.key.toLowerCase();
    level.typeTimer = setTimeout(() => { level.typed = ''; }, 600);
    const match = enabled.find(x => x.item.label.toLowerCase().startsWith(level.typed));
    if(match) setActive(level, match.el);
  }else if(e.key !== 'Tab') return;
  e.preventDefault();
  e.stopPropagation();
}

function createLevel(items, { x, y, anchorEl, placement, invoker, parent = null }){
  const el = document.createElement('div');
  el.className = 'menu';
  el.setAttribute('role', 'menu');
  const level = { el, invoker, parent, submenu:null, entries:[], activeEl:null };

  items.forEach(item => {
    const itemEl = buildItem(item);
    el.appendChild(itemEl);
    if(item.type === 'separator' || item.type === 'label') return;
    const entry = { item, el:itemEl };
    level.entries.push(entry);
    itemEl.addEventListener('pointerenter', e => {
      if(e.pointerType === 'touch' || level.activeEl === itemEl && level.submenu) return;
      closeSubmenu(level);
      setActive(level, itemEl);
      if(item.type === 'submenu') openSubmenu(level, entry, false);
    });
    itemEl.addEventListener('click', e => { e.stopPropagation(); activate(level, entry); });
  });

  el.addEventListener('keydown', e => onMenuKey(level, e));
  document.body.appendChild(el);
  place(el, { x, y, anchorEl, placement });
  requestAnimationFrame(() => el.classList.add('is-open'));
  return level;
}

export function openMenu({ items, invoker, ...position }){
  closeAllMenus();
  const level = createLevel(items, { ...position, invoker: invoker || document.activeElement });
  menuRoot = level;
  const onDown = e => { if(!inMenuTree(level, e.target)) closeAllMenus(); };
  const onScroll = e => { if(!inMenuTree(level, e.target)) closeAllMenus(); };
  document.addEventListener('pointerdown', onDown, true);
  addEventListener('blur', closeAllMenus);
  addEventListener('scroll', onScroll, true);
  level.cleanup = () => {
    document.removeEventListener('pointerdown', onDown, true);
    removeEventListener('blur', closeAllMenus);
    removeEventListener('scroll', onScroll, true);
  };
  setActive(level, level.entries.find(x => !x.item.disabled)?.el);
}

export function bindLongPress(el, handler){
  let timer = null, startX = 0, startY = 0;
  const cancel = () => { clearTimeout(timer); timer = null; };
  el.addEventListener('pointerdown', e => {
    if(e.pointerType !== 'touch') return;
    startX = e.clientX;
    startY = e.clientY;
    timer = setTimeout(() => {
      timer = null;
      const swallow = event => { event.preventDefault(); event.stopImmediatePropagation(); };
      el.addEventListener('click', swallow, { capture:true, once:true });
      setTimeout(() => el.removeEventListener('click', swallow, true), 1200);
      handler(e);
    }, 480);
  });
  el.addEventListener('pointermove', e => {
    if(timer && Math.hypot(e.clientX - startX, e.clientY - startY) > 8) cancel();
  });
  el.addEventListener('pointerup', cancel);
  el.addEventListener('pointercancel', cancel);
}

export const Overlays = {
  list:[],
  register(overlay){ this.list.push(overlay); return overlay; },
  closeOthers(self){ this.list.forEach(o => { if(o !== self && o.isOpen()) o.close(); }); },
  top(){ return this.list.find(o => o.isOpen()) || null; },
  closeTop(){ const o = this.top(); o?.close(); return !!o; }
};

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function trapFocus(container, restoreTo){
  const focusable = () => [...container.querySelectorAll(FOCUSABLE)].filter(el => el.tabIndex >= 0 && el.getClientRects().length);
  const onKeydown = e => {
    if(e.key !== 'Tab') return;
    const items = focusable();
    if(!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
  };
  container.addEventListener('keydown', onKeydown);
  focusable()[0]?.focus();
  return () => {
    container.removeEventListener('keydown', onKeydown);
    if(restoreTo && document.contains(restoreTo)) restoreTo.focus({ preventScroll:true });
  };
}
