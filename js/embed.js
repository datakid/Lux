import { findApp, hostOf, html, icon, originOf } from './catalog.js';

const LOAD_GRACE_MS = 12000;
const SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals';

export class EmbedManager extends EventTarget{
  constructor(){
    super();
    this.frames = new Map();
    addEventListener('message', e => this.onMessage(e));
  }

  emit(appId, status, title){
    this.dispatchEvent(new CustomEvent('status', { detail:{ appId, status, title } }));
  }

  onMessage(e){
    const data = e.data;
    if(!data || typeof data !== 'object' || !data.t) return;
    for(const [appId, frame] of this.frames){
      if(frame.iframe.contentWindow !== e.source) continue;
      if(e.origin !== originOf(findApp(appId).url)) return;
      if(data.t === 'lx:ready'){
        clearTimeout(frame.timeout);
        this.pushTheme(appId);
        this.emit(appId, 'live', data.title);
      }else if(data.t === 'lx:palette'){
        this.dispatchEvent(new CustomEvent('request-palette'));
      }else if(data.t === 'lx:title' && data.title){
        this.emit(appId, 'title', data.title);
      }
      return;
    }
  }

  has(appId){ return this.frames.has(appId); }

  watch(appId){
    const frame = this.frames.get(appId);
    clearTimeout(frame.timeout);
    frame.shown = false;
    frame.timeout = setTimeout(() => { if(!frame.shown) this.emit(appId, 'timeout'); }, LOAD_GRACE_MS);
  }

  mount(app, container){
    const iframe = document.createElement('iframe');
    iframe.className = 'lx-frame';
    iframe.title = app.name;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.setAttribute('sandbox', SANDBOX);
    iframe.setAttribute('allow', 'clipboard-read; clipboard-write; fullscreen');
    const frame = { iframe, shown:false, timeout:null };
    this.frames.set(app.id, frame);
    iframe.addEventListener('load', () => {
      if(frame.shown) return;
      frame.shown = true;
      clearTimeout(frame.timeout);
      this.emit(app.id, 'shown');
    });
    iframe.src = app.url;
    container.appendChild(iframe);
    this.watch(app.id);
  }

  reload(appId){
    const { iframe } = this.frames.get(appId);
    const { parentNode, nextSibling } = iframe;
    iframe.remove();
    parentNode.insertBefore(iframe, nextSibling);
    this.watch(appId);
  }

  release(appId){
    const frame = this.frames.get(appId);
    if(!frame) return;
    clearTimeout(frame.timeout);
    frame.iframe.remove();
    this.frames.delete(appId);
  }

  pushTheme(appId){
    const target = this.frames.get(appId)?.iframe.contentWindow;
    const origin = originOf(findApp(appId).url);
    if(!target || !origin) return;
    const root = document.documentElement;
    target.postMessage({
      t:'lx:theme',
      theme: root.getAttribute('data-theme'),
      accent: getComputedStyle(root).getPropertyValue('--sig-tx').trim()
    }, origin);
  }

  broadcastTheme(){
    this.frames.forEach((_, appId) => this.pushTheme(appId));
  }
}

export function renderWaiting(app, label){
  const el = document.createElement('div');
  el.className = 'pane-wait';
  el.innerHTML = html`${icon(app.icon)}<span>${label}</span>`;
  return el;
}

export function renderFallback(app){
  const el = document.createElement('div');
  el.className = 'fallback';
  el.innerHTML = html`
    ${icon(app.icon, 'icon-lg')}
    <strong>${app.name} didn't load here</strong>
    <p>${hostOf(app.url)} is slow or doesn't allow being shown inside another page.</p>
    <a class="btn is-primary" href="${app.url}" target="_blank" rel="noopener noreferrer">${icon('external')}Open in browser</a>`;
  return el;
}
