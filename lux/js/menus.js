import { APPS, K, findApp } from './catalog.js';
import { announce, copyText, openExternal } from './ui.js';

const separator = { type:'separator' };

function setDock(ctx, order){
  ctx.store.set('dockOrder', order);
  ctx.dock.render();
  ctx.home.refresh();
}

function setLibrary(ctx, order){
  ctx.store.set('pinned', order);
  ctx.home.renderLibrary();
}

function moveInDock(app, direction, ctx){
  const order = [...ctx.store.dockOrder()];
  const from = order.indexOf(app.id);
  const to = from + direction;
  if(from < 0 || to < 0 || to >= order.length) return;
  [order[from], order[to]] = [order[to], order[from]];
  setDock(ctx, order);
}

function dockItem(app, ctx){
  const order = ctx.store.dockOrder();
  if(!order.includes(app.id)) return { label:'Add to dock', icon:'desktop', action:() => { setDock(ctx, [...order, app.id]); announce('Added to dock'); } };
  return { label:'Remove from dock', icon:'trash', action:() => {
    setDock(ctx, order.filter(id => id !== app.id));
    ctx.toast.push(`Removed ${app.name} from dock`, () => setDock(ctx, order));
  } };
}

function libraryItem(app, ctx){
  const order = ctx.store.pinned();
  if(!order.includes(app.id)) return { label:'Add to library', icon:'list', action:() => { setLibrary(ctx, [...order, app.id]); announce('Added to library'); } };
  return { label:'Remove from library', icon:'trash', action:() => {
    setLibrary(ctx, order.filter(id => id !== app.id));
    ctx.toast.push(`Removed ${app.name} from library`, () => setLibrary(ctx, order));
  } };
}

function openItems(app, { wm, dock }){
  const win = wm.findWin(app.id);
  return [
    { label: win ? 'Show' : 'Open', icon:app.icon, action:() => wm.open(app, { flipFrom:dock.rectFor(app.id) }) },
    { label:'Open in new window', icon:'window', action:() => wm.forceNew(app, dock.rectFor(app.id)) },
    { label:'Open in browser', icon:'external', action:() => openExternal(app) }
  ];
}

function snapMenu(win, wm){
  const item = (label, zone, icon) => ({ label, icon, action:() => wm.snap(win.id, zone) });
  return { type:'submenu', label:'Snap', icon:'snap-left', items:[
    item('Left', 'left', 'snap-left'),
    item('Right', 'right', 'snap-right'),
    item('Maximise', 'top', 'expand'),
    separator,
    item('Top left', 'top-left'),
    item('Top right', 'top-right'),
    item('Bottom left', 'bottom-left'),
    item('Bottom right', 'bottom-right')
  ] };
}

function resetItem(app, ctx){
  return { label:'Reset size and position', icon:'reload', action:() => {
    const win = ctx.wm.findWin(app.id);
    if(win) ctx.wm.resetFrame(win.id);
    else ctx.store.deleteGeometry(app.id);
  } };
}

export function dockMenu(app, ctx){
  const { wm, store } = ctx;
  const win = wm.findWin(app.id);
  if(win) return [
    ...openItems(app, ctx),
    separator,
    { label:'Minimise', icon:'minus', disabled:win.minimized, action:() => wm.minimize(win.id) },
    { label: win.maximized ? 'Restore size' : 'Maximise', icon:'expand', disabled:win.minimized, action:() => wm.toggleMaximize(win.id) },
    snapMenu(win, wm),
    resetItem(app, ctx),
    separator,
    { label:'Close window', icon:'close', danger:true, action:() => wm.close(win.id) }
  ];
  const order = store.dockOrder();
  const i = order.indexOf(app.id);
  return [
    ...openItems(app, ctx),
    separator,
    { label:'Move left', icon:'arrow-left', disabled:i <= 0, action:() => moveInDock(app, -1, ctx) },
    { label:'Move right', icon:'arrow-right', disabled:i >= order.length - 1, action:() => moveInDock(app, 1, ctx) },
    resetItem(app, ctx),
    separator,
    libraryItem(app, ctx),
    dockItem(app, ctx)
  ];
}

export function libraryMenu(app, ctx){
  return [...openItems(app, ctx), separator, libraryItem(app, ctx), dockItem(app, ctx)];
}

export function paletteRowMenu(app, ctx, close){
  return libraryMenu(app, ctx).map(item => item.action ? { ...item, action:() => { close(); item.action(); } } : item);
}

export function titlebarMenu(win, ctx){
  const { wm } = ctx;
  const app = findApp(win.activeTab);
  const items = [
    { label:'Minimise', icon:'minus', accel:K.minimize, action:() => wm.minimize(win.id) },
    { label: win.maximized ? 'Restore size' : 'Maximise', icon:'expand', action:() => wm.toggleMaximize(win.id) },
    snapMenu(win, wm),
    { label:'Reset size and position', icon:'reload', action:() => wm.resetFrame(win.id) },
    separator,
    { label:'Reload app', icon:'reload', action:() => wm.reloadTab(win.id, app.id) },
    { label:'Copy address', icon:'copy', action:() => copyText(app.url, 'Address') },
    { label:'Open in browser', icon:'external', action:() => openExternal(app) },
    separator
  ];
  if(win.tabs.length > 1) items.push({ label:'Close tab', icon:'close', action:() => wm.closeTab(win.id, app.id) });
  items.push({ label:'Close window', icon:'close', danger:true, accel:K.close, action:() => wm.close(win.id) });
  return items;
}

export function tabMenu(win, appId, { wm }){
  const app = findApp(appId);
  return [
    { label:'Move to own window', icon:'window', action:() => wm.detachTab(win.id, appId) },
    { label:'Reload', icon:'reload', action:() => wm.reloadTab(win.id, appId) },
    { label:'Copy address', icon:'copy', action:() => copyText(app.url, 'Address') },
    separator,
    { label:'Close tab', icon:'close', action:() => wm.closeTab(win.id, appId) },
    { label:'Close other tabs', icon:'close', action:() => wm.closeOtherTabs(win.id, appId) }
  ];
}

function windowItems(ctx){
  const { wm } = ctx;
  const live = wm.liveWins();
  const visible = live.filter(w => !w.minimized).length;
  return [
    visible || !live.length
      ? { label:'Show desktop', icon:'desktop', accel:K.desktop, disabled:!visible, action:() => wm.minimizeAll() }
      : { label:'Restore all windows', icon:'window', accel:K.desktop, action:() => wm.restoreAll() },
    { label:'Tile windows', icon:'grid', disabled:visible < 2, action:() => wm.tileAll() },
    { label:'Close all windows', icon:'close', disabled:!live.length, action:() => ctx.closeAllWindows() }
  ];
}

export function desktopMenu(ctx){
  const { wm, store, dock, home } = ctx;
  const choices = (key, options, set) => options.map(([id, label]) => ({ type:'radio', label, checked:(store.get(key) ?? null) === id, action:() => set(id) }));
  return [
    { type:'submenu', label:'Open app', icon:'grid', items:APPS.map(app => ({ label:app.name, icon:app.icon, action:() => wm.open(app, { flipFrom:dock.rectFor(app.id) }) })) },
    { label:'Search', icon:'search', accel:'⌘K', action:() => ctx.palette.open() },
    separator,
    ...windowItems(ctx),
    separator,
    { type:'submenu', label:'Wallpaper', icon:'window', items:choices('wallpaper', [['mesh-1', 'Window'], ['mesh-2', 'Blinds'], ['mesh-3', 'Lamp']], id => store.setWallpaper(id)) },
    { type:'submenu', label:'Light', icon:'sun', items:choices('accent', [['amber', 'Amber'], ['cyan', 'Sky'], ['rose', 'Rose'], ['violet', 'Violet']], id => store.setAccent(id)) },
    { type:'submenu', label:'Theme', icon:'swatch', items:choices('theme', [[null, 'System'], ['light', 'Light'], ['dark', 'Dark']], id => store.setTheme(id)) },
    { type:'checkbox', label:'Show Continue', checked:store.get('showContinueRow'), action:() => { store.set('showContinueRow', !store.get('showContinueRow')); home.refresh(); } },
    separator,
    { label:'Settings', icon:'settings', accel:'⌘,', action:() => ctx.openSettings() }
  ];
}

export function luxMenu(ctx){
  return [
    { label:'About Lux', icon:'info', action:() => ctx.openAbout() },
    { label:'Settings', icon:'settings', accel:'⌘,', action:() => ctx.openSettings() },
    { label:'Keyboard shortcuts', icon:'keyboard', accel:'⌘/', action:() => ctx.openShortcuts() },
    separator,
    ...windowItems(ctx),
    separator,
    { label:'Reset workspace', icon:'trash', danger:true, action:() => ctx.resetWorkspace() }
  ];
}

export function switcherMenu(ctx){
  const { wm } = ctx;
  const focused = wm.focusedWin;
  const stacked = [...wm.order].reverse().map(id => wm.wins.get(id));
  const items = [{ type:'label', label:'Windows' }];
  [...stacked, ...wm.liveWins().filter(w => w.minimized)].forEach(win => {
    const extra = win.tabs.length > 1 ? ` and ${win.tabs.length - 1} more` : '';
    items.push({ type:'radio', label:`${findApp(win.activeTab).name}${extra}${win.minimized ? ' (minimised)' : ''}`, checked:win === focused, action:() => wm.focus(win.id) });
  });
  if(focused) items.push(
    separator,
    { label:'Minimise', icon:'minus', accel:K.minimize, action:() => wm.minimize(focused.id) },
    { label: focused.maximized ? 'Restore size' : 'Maximise', icon:'expand', action:() => wm.toggleMaximize(focused.id) },
    { label:'Close', icon:'close', danger:true, accel:K.close, action:() => wm.close(focused.id) }
  );
  return items;
}
