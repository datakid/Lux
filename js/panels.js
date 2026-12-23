import { K, findApp, fmtKey, html, icon, raw } from './catalog.js';
import { store } from './store.js';
import { Overlays, announce, closeAllMenus, trapFocus } from './ui.js';

const SHORTCUTS = [
  ['General', [
    ['⌘K', 'Search apps and commands'],
    [`${K.launchPrefix}1–9`, 'Open app by dock position'],
    ['⌘Z', 'Undo last close or removal'],
    ['⇧⌘L', 'Toggle light and dark'],
    ['⌘,', 'Settings'],
    ['⌘/', 'Keyboard shortcuts']
  ]],
  ['Windows', [
    [K.close, 'Close window'],
    [K.minimize, 'Minimise window'],
    [K.cycle, 'Next window (add ⇧ for previous)'],
    [K.desktop, 'Show desktop, or restore'],
    ['⌥⌘←', 'Snap left'],
    ['⌥⌘→', 'Snap right'],
    ['⌥⌘↑', 'Maximise'],
    ['⌥⌘↓', 'Restore size'],
    ['Drag onto a title bar', 'Merge windows as tabs']
  ]],
  ['In search', [
    ['↵', 'Open'],
    ['⌘↵', 'Open in new window'],
    ['⇧⌘↵', 'Add as tab to this window'],
    ['⌥↵', 'Open in browser'],
    ['>', 'Commands only'],
    ['/', 'Apps only']
  ]]
];

function createOverlay(el, trapEl, hooks = {}){
  let release = null;
  const api = Overlays.register({
    isOpen: () => el.classList.contains('is-open'),
    open(){
      if(api.isOpen()) return;
      Overlays.closeOthers(api);
      closeAllMenus();
      const restoreTo = document.activeElement;
      el.classList.add('is-open');
      el.setAttribute('aria-hidden', 'false');
      hooks.onOpen?.();
      release = trapFocus(trapEl, restoreTo);
    },
    close(){
      if(!api.isOpen()) return;
      el.classList.remove('is-open');
      el.setAttribute('aria-hidden', 'true');
      release?.();
      release = null;
    },
    toggle(){ api.isOpen() ? api.close() : api.open(); }
  });
  return api;
}

export function initInfo(){
  const el = document.getElementById('info-sheet');
  const title = el.querySelector('[data-info-title]');
  const body = el.querySelector('[data-info-body]');
  const api = createOverlay(el, el.querySelector('.sheet'));
  el.querySelector('[data-info-scrim]').addEventListener('click', api.close);
  el.querySelector('[data-info-close]').addEventListener('click', api.close);

  const show = (heading, content) => {
    api.close();
    title.textContent = heading;
    body.innerHTML = content;
    api.open();
    el.querySelector('.sheet').scrollTop = 0;
  };

  api.openShortcuts = () => show('Keyboard shortcuts', SHORTCUTS.map(([group, rows]) => html`
    <div class="keys-group">${group}</div>
    ${raw(rows.map(([key, label]) => html`<div class="keys-row"><span>${fmtKey(label)}</span><kbd>${fmtKey(key)}</kbd></div>`).join(''))}`).join('')
    + '<p class="info-note">While you are typing inside an app, that app has the keyboard. Click the desktop or a title bar to give it back to Lux.</p>');

  api.openAbout = () => show('About Lux', html`
    <div class="about-mark">${icon('lux')}</div>
    <p>Lux is the unit for light landing on a surface. Its symbol is lx.</p>
    <p>Here, light means attention: the window you are using is lit, and an app's light stays on while it is open.</p>
    <p class="info-note">Version 7</p>`);

  api.confirm = ({ title:heading, body:text, confirmLabel, onConfirm }) => {
    show(heading, html`<p>${text}</p>
      <div class="info-actions">
        <button type="button" class="btn" data-cancel>Cancel</button>
        <button type="button" class="btn is-destroy" data-ok>${confirmLabel}</button>
      </div>`);
    const cancel = body.querySelector('[data-cancel]');
    cancel.addEventListener('click', api.close);
    body.querySelector('[data-ok]').addEventListener('click', () => { api.close(); onConfirm(); });
    cancel.focus();
  };
  return api;
}

export function initToast(){
  const TTL = 30000;
  const el = document.getElementById('toast');
  const message = el.querySelector('[data-toast-msg]');
  const button = el.querySelector('[data-toast-action]');
  const stack = [];
  let hideTimer = null, settleTimer = null, action = null;

  function hide(){
    clearTimeout(hideTimer);
    clearTimeout(settleTimer);
    el.classList.remove('is-open');
    settleTimer = setTimeout(() => { el.hidden = true; }, 220);
  }

  function show(label, actionLabel, run, duration = 5000){
    clearTimeout(hideTimer);
    clearTimeout(settleTimer);
    action = run;
    message.textContent = label;
    button.textContent = actionLabel;
    button.hidden = !actionLabel;
    el.style.paddingRight = actionLabel ? '' : '18px';
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add('is-open'));
    if(duration) hideTimer = setTimeout(hide, duration);
  }

  function prune(){
    const cutoff = Date.now() - TTL;
    while(stack.length && stack[0].at < cutoff) stack.shift();
  }

  function undoLast(){
    prune();
    const entry = stack.pop();
    hide();
    if(!entry) return;
    entry.undo();
    announce(`Undid: ${entry.label}`);
  }

  button.addEventListener('click', () => { const run = action; hide(); run?.(); });
  el.addEventListener('pointerenter', () => clearTimeout(hideTimer));
  el.addEventListener('pointerleave', () => { if(el.classList.contains('is-open')) hideTimer = setTimeout(hide, 2500); });

  return {
    push(label, undo){
      stack.push({ label, undo, at:Date.now() });
      if(stack.length > 10) stack.shift();
      show(label, 'Undo', undoLast);
    },
    notice: label => show(label, '', null),
    offer: (label, actionLabel, run) => show(label, actionLabel, run, 12000),
    undoLast,
    canUndo(){ prune(); return stack.length > 0; }
  };
}

export function initSettings(info, clock, onReset){
  const el = document.getElementById('settings');
  const hour12 = el.querySelector('[data-clock-hour12]');
  const transparency = el.querySelector('[data-reduce-transparency]');
  const motion = el.querySelector('[data-reduce-motion]');

  function refresh(){
    el.querySelectorAll('[data-theme-opt]').forEach(b => {
      const active = (store.get('theme') || 'system') === b.dataset.themeOpt;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-checked', String(active));
    });
    ['accent', 'wallpaper'].forEach(key => el.querySelectorAll(`[data-${key}]`).forEach(b => {
      const active = b.dataset[key] === store.get(key);
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    }));
    hour12.checked = store.get('clockHour12');
    transparency.checked = store.effectiveReduceTransparency();
    motion.checked = store.effectiveReduceMotion();
  }

  const api = createOverlay(el, el.querySelector('.sheet'), { onOpen:refresh });
  ['theme', 'accent', 'wallpaper', 'reduceTransparency', 'reduceMotion', 'clockHour12'].forEach(key => store.on(key, () => { if(api.isOpen()) refresh(); }));

  el.addEventListener('click', e => {
    const button = e.target.closest('button');
    if(!button) return;
    const { themeOpt, accent, wallpaper, action } = button.dataset;
    if(themeOpt) store.setTheme(themeOpt === 'system' ? null : themeOpt);
    else if(accent) store.setAccent(accent);
    else if(wallpaper) store.setWallpaper(wallpaper);
    else if(action === 'open-shortcuts') info.openShortcuts();
    else if(action === 'reset-workspace') onReset();
    else api.close();
  });
  el.querySelector('[data-scrim]').addEventListener('click', api.close);
  hour12.addEventListener('change', () => { store.set('clockHour12', hour12.checked); clock.refresh(); });
  transparency.addEventListener('change', () => store.setReduceTransparency(transparency.checked));
  motion.addEventListener('change', () => store.setReduceMotion(motion.checked));
  return api;
}

export function initRunning(wm){
  const el = document.getElementById('running-sheet');
  const list = el.querySelector('[data-running-list]');
  const api = createOverlay(el, list, { onOpen:() => api.render() });
  el.querySelector('[data-running-scrim]').addEventListener('click', api.close);

  api.render = () => {
    const stacked = [...wm.order].reverse().map(id => wm.wins.get(id));
    list.innerHTML = [...stacked, ...wm.liveWins().filter(w => w.minimized)].map(win => {
      const app = findApp(win.activeTab);
      const note = win.minimized ? 'Minimised' : win.tabs.length > 1 ? `${win.tabs.length} tabs` : '';
      return html`<button type="button" class="running-row" data-id="${win.id}">${icon(app.icon)}<span>${app.name}</span><small>${note}</small></button>`;
    }).join('') + html`<button type="button" class="running-row" data-desktop>${icon('desktop')}<span>Show desktop</span></button>`;
  };
  list.addEventListener('click', e => {
    const row = e.target.closest('.running-row');
    if(!row) return;
    api.close();
    if(row.dataset.id) wm.focus(row.dataset.id);
    else wm.minimizeAll();
  });
  return api;
}
