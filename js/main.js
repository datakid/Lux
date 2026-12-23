import { applyPlatformKeys, findApp, isLaunchMod, isPrimary, isTypingTarget } from './catalog.js';
import { store } from './store.js';
import { Overlays, closeAllMenus, isMenuOpen, openMenu } from './ui.js';
import { EmbedManager } from './embed.js';
import { WindowManager, measure, mobile } from './windows.js';
import { Dock } from './dock.js';
import { Palette } from './palette.js';
import { Home, startClock } from './home.js';
import { dockMenu, luxMenu, switcherMenu, tabMenu, titlebarMenu } from './menus.js';
import { initInfo, initRunning, initSettings, initToast } from './panels.js';

const $ = selector => document.querySelector(selector);

function finishBoot(){
  setTimeout(() => {
    document.documentElement.classList.remove('booting');
    try{ sessionStorage.setItem('lxos:booted', '1'); }catch(err){}
  }, 950);
}

function drawTouchIcon(){
  if(!/iPhone|iPad|iPod/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform))) return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 180;
  const g = canvas.getContext('2d');
  g.scale(180 / 512, 180 / 512);
  g.fillStyle = '#141518';
  g.fillRect(0, 0, 512, 512);
  g.lineCap = g.lineJoin = 'round';
  g.lineWidth = 44;
  g.strokeStyle = '#F4F2EC';
  g.stroke(new Path2D('M136 136V376H376'));
  g.fillStyle = '#FFB224';
  g.fill(new Path2D('M178 156A176 176 0 0 1 354 332H178Z'));
  const link = document.createElement('link');
  link.rel = 'apple-touch-icon';
  link.href = canvas.toDataURL('image/png');
  document.head.appendChild(link);
}

function init(){
  store.applyAppearance();
  applyPlatformKeys();
  finishBoot();

  const embed = new EmbedManager();
  const wm = new WindowManager($('#window-layer'), embed);
  const info = initInfo();
  const toast = initToast();
  const running = initRunning(wm);

  const resetWorkspace = () => info.confirm({
    title:'Reset workspace?',
    body:'This clears window positions, dock order, your library and all settings. Open apps will close.',
    confirmLabel:'Reset workspace',
    onConfirm:() => store.reset()
  });

  function toggleDesktop(){
    if(wm.liveWins().some(w => !w.minimized)) wm.minimizeAll();
    else wm.restoreAll();
  }

  const ctx = {
    wm, store, toast,
    toggleTheme:() => store.toggleTheme(),
    openShortcuts:() => info.openShortcuts(),
    openAbout:() => info.openAbout(),
    openSettings:() => settings.open(),
    resetWorkspace,
    closeAllWindows(){
      const snapshots = wm.liveWins().map(w => wm.snapshot(w));
      if(!snapshots.length) return;
      wm.closeAll();
      toast.push(`Closed ${snapshots.length} window${snapshots.length === 1 ? '' : 's'}`, () => snapshots.forEach(s => wm.restoreSnapshot(s)));
    },
    launch:(app, el) => wm.open(app, { flipFrom:el.getBoundingClientRect() })
  };

  ctx.dock = new Dock($('#dock'), {
    onActivate(app, rect){
      const win = wm.findWin(app.id);
      if(win && wm.focusedWin === win && win.activeTab === app.id) wm.minimize(win.id);
      else wm.open(app, { flipFrom:rect });
    },
    onShowDesktop:toggleDesktop,
    menuFor:app => dockMenu(app, ctx),
    onReorder:() => ctx.home.refresh()
  });
  wm.dockRectFor = id => ctx.dock.rectFor(id);
  ctx.palette = Overlays.register(new Palette($('#palette'), ctx));
  ctx.home = new Home($('#desktop'), ctx);
  const clock = startClock(() => ctx.home.refresh());
  const settings = initSettings(info, clock, resetWorkspace);

  measure();
  new ResizeObserver(measure).observe($('.dock-wrap'));

  const themeIcon = $('[data-toggle-theme] use');
  const updateThemeIcon = () => themeIcon.setAttribute('href', store.effectiveTheme() === 'dark' ? '#i-sun' : '#i-moon');
  updateThemeIcon();
  store.on('theme', () => { updateThemeIcon(); embed.broadcastTheme(); });
  store.on('accent', () => embed.broadcastTheme());
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    if(store.get('theme')) return;
    store.applyTheme();
    updateThemeIcon();
    embed.broadcastTheme();
  });

  wm.onNotice = message => toast.notice(message);
  wm.onCloseUndo = (name, snapshot) => toast.push(`Closed ${name}`, () => wm.restoreSnapshot(snapshot));
  wm.onMergeUndo = (source, targetName, targetId, snapshot) => toast.push(`Merged ${source} into ${targetName}`, () => {
    const target = wm.wins.get(targetId);
    if(!target) return;
    const movable = snapshot.tabs.filter(t => target.tabs.includes(t));
    if(!movable.length || movable.length >= target.tabs.length) return;
    movable.forEach(t => wm.dropTab(target, t));
    wm.restoreSnapshot({ ...snapshot, appId:movable[0], tabs:movable });
  });
  wm.onTitlebarContextMenu = (win, x, y) => openMenu({ x, y, items:titlebarMenu(win, ctx) });
  wm.onTabContextMenu = (win, appId, x, y) => openMenu({ x, y, items:tabMenu(win, appId, ctx) });

  $('[data-lx-menu]').addEventListener('click', e => openMenu({ anchorEl:e.currentTarget, items:luxMenu(ctx), invoker:e.currentTarget }));
  $('[data-open-palette]').addEventListener('click', () => ctx.palette.open());
  $('[data-toggle-theme]').addEventListener('click', () => store.toggleTheme());
  $('[data-open-settings]').addEventListener('click', () => settings.open());
  embed.addEventListener('request-palette', () => ctx.palette.open());

  const switcher = $('[data-topbar-focused]');
  const switcherName = $('[data-topbar-focused-name]');
  switcher.addEventListener('click', () => {
    if(mobile.matches) running.open();
    else openMenu({ anchorEl:switcher, items:switcherMenu(ctx), invoker:switcher });
  });

  function sessionState(){
    const minimized = wm.liveWins().filter(w => w.minimized);
    const stacked = wm.order.map(id => wm.wins.get(id));
    const windows = [...minimized, ...stacked].map(w => wm.snapshot(w));
    return windows.length ? { windows } : null;
  }

  function saveSession(){
    const next = sessionState();
    if(JSON.stringify(next) !== JSON.stringify(store.get('session'))) store.set('session', next);
  }

  let saveTimer = null;
  function render(){
    const live = wm.liveWins();
    const visible = live.filter(w => !w.minimized).length;
    const focused = wm.focusedWin;
    document.body.dataset.windows = String(visible);
    ctx.dock.sync(wm);
    ctx.home.refresh();
    switcher.hidden = !live.length;
    if(live.length){
      switcherName.textContent = focused ? findApp(focused.activeTab).name : `${live.length} minimised`;
      switcher.setAttribute('aria-label', `${switcherName.textContent}, switch window`);
    }
    if(running.isOpen()) live.length ? running.render() : running.close();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveSession, 300);
  }
  wm.addEventListener('change', render);

  let resizeFrame = null;
  addEventListener('resize', () => {
    resizeFrame ??= requestAnimationFrame(() => {
      resizeFrame = null;
      closeAllMenus();
      measure();
      wm.reflow();
      ctx.dock.cacheCenters();
    });
  });

  document.addEventListener('keydown', e => {
    if(e.defaultPrevented || e.isComposing) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const primary = isPrimary(e);
    const run = action => { e.preventDefault(); action(); };

    if(key === 'Escape'){
      if(isMenuOpen()) run(closeAllMenus);
      else if(Overlays.closeTop()) e.preventDefault();
      return;
    }
    if(primary && !e.altKey){
      if(key === 'k') return run(() => ctx.palette.toggle());
      if(key === '/' || key === '?') return run(() => info.isOpen() ? info.close() : info.openShortcuts());
      if(key === ',') return run(() => settings.toggle());
      if(key === 'l' && e.shiftKey) return run(() => store.toggleTheme());
    }

    if(Overlays.top() || isMenuOpen() || isTypingTarget(e.target)) return;

    if(primary && !e.shiftKey && !e.altKey && key === 'z'){
      if(toast.canUndo()) run(toast.undoLast);
      return;
    }
    if(e.altKey && !e.metaKey && !e.ctrlKey){
      if(e.code === 'KeyW' && wm.focusedId) return run(() => wm.closeFocused());
      if(e.code === 'KeyM' && wm.focusedId) return run(() => wm.minimizeFocused());
      if(e.code === 'KeyD') return run(toggleDesktop);
      if(e.code === 'Backquote' && wm.order.length > 1) return run(() => wm.cycle(e.shiftKey));
    }
    if(primary && e.altKey && wm.focusedId){
      const zone = { ArrowLeft:'left', ArrowRight:'right', ArrowUp:'top' }[key];
      if(zone) return run(() => wm.snap(wm.focusedId, zone));
      if(key === 'ArrowDown') return run(() => wm.unsnap(wm.focusedId));
    }
    if(isLaunchMod(e) && /^Digit[1-9]$/.test(e.code)){
      const app = findApp(store.dockOrder()[Number(e.code.slice(5)) - 1]);
      if(app) run(() => wm.open(app, { flipFrom:ctx.dock.rectFor(app.id) }));
    }
  });

  $('#desktop').addEventListener('pointerdown', () => {
    if(document.activeElement?.tagName === 'IFRAME') document.activeElement.blur();
  });

  const flush = () => {
    wm.liveWins().forEach(w => { if(!w.snapped) wm.persistGeometry(w); });
    saveSession();
  };
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if(document.hidden) flush(); });

  store.get('session')?.windows?.forEach?.(entry => wm.restoreSnapshot(entry));

  const params = new URLSearchParams(location.search);
  const requested = params.get('open');
  if(requested){
    const app = findApp(requested);
    if(app) wm.open(app, { flipFrom:ctx.dock.rectFor(app.id) });
    params.delete('open');
    const query = params.toString();
    history.replaceState(null, '', location.pathname + (query ? `?${query}` : '') + location.hash);
  }
  render();

  if('serviceWorker' in navigator){
    navigator.serviceWorker.addEventListener('message', e => {
      if(e.data?.t === 'lux:updated') toast.offer('A new version of Lux is ready', 'Reload', () => location.reload());
    });
    addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
  (window.requestIdleCallback || setTimeout)(drawTouchIcon);
}

try{
  init();
}catch(err){
  console.error('Lux failed to start', err);
  document.body.innerHTML = '<div class="notice"><strong>Lux couldn\'t start.</strong><p>Reload the page. If it keeps happening, your browser may be missing a feature Lux needs.</p></div>';
}
