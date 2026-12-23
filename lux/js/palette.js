import { APPS, COMMANDS, esc, findApp, fmtKey, hostOf, html, icon, raw } from './catalog.js';
import { store } from './store.js';
import { Overlays, closeAllMenus, launchLink, openExternal, openMenu, trapFocus, warm } from './ui.js';
import { paletteRowMenu } from './menus.js';

function fuzzy(query, text){
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  const hits = [];
  let qi = 0, score = 0, streak = 0;
  for(let ti = 0; ti < t.length && qi < q.length; ti++){
    if(q[qi] !== t[ti]){ streak = 0; continue; }
    score += 10 + streak * 10 + (ti === 0 ? 20 : t[ti - 1] === ' ' ? 15 : 0);
    streak++;
    qi++;
    hits.push(ti);
  }
  return qi === q.length ? { score:Math.max(1, score - (t.length - hits[hits.length - 1]) * .5), hits } : { score:-1, hits:[] };
}

function highlight(text, hits){
  if(!hits.length) return esc(text);
  const set = new Set(hits);
  return [...text].map((c, i) => set.has(i) ? `<mark>${esc(c)}</mark>` : esc(c)).join('');
}

function asUrl(q){
  if(!q || /\s/.test(q) || !q.includes('.')) return null;
  try{
    const url = new URL(q.includes('://') ? q : `https://${q}`);
    return /^https?:$/.test(url.protocol) ? url.href : null;
  }catch(err){ return null; }
}

const HINTS = {
  app:[['↵', 'Open'], ['⌘↵', 'New window'], ['⇧⌘↵', 'Add tab'], ['⌥↵', 'Browser']],
  cmd:[['↵', 'Run']],
  url:[['↵', 'Open in browser']]
};

export class Palette{
  constructor(el, ctx){
    this.el = el;
    this.ctx = ctx;
    this.box = el.querySelector('.palette-box');
    this.input = el.querySelector('[data-input]');
    this.list = el.querySelector('[data-list]');
    this.preview = el.querySelector('[data-preview]');
    this.hints = el.querySelector('[data-hints]');
    this.results = [];
    this.rows = [];
    this.active = -1;
    this.release = null;
    this.hintKind = null;
    this.bind();
  }

  isOpen(){ return this.el.classList.contains('is-open'); }

  open(initial = ''){
    if(!this.isOpen()){
      Overlays.closeOthers(this);
      closeAllMenus();
      const restoreTo = document.activeElement;
      this.el.classList.add('is-open');
      this.el.setAttribute('aria-hidden', 'false');
      this.input.setAttribute('aria-expanded', 'true');
      this.release = trapFocus(this.el, restoreTo);
    }
    this.input.value = initial;
    this.box.classList.remove('has-preview');
    this.render(initial);
    this.input.focus();
  }

  close(){
    if(!this.isOpen()) return;
    this.el.classList.remove('is-open');
    this.el.setAttribute('aria-hidden', 'true');
    this.input.setAttribute('aria-expanded', 'false');
    this.release?.();
    this.release = null;
  }

  toggle(){ this.isOpen() ? this.close() : this.open(); }

  suggestions(mode, commands){
    const { wm } = this.ctx;
    const rows = [];
    const used = new Set();
    const add = (item, group) => {
      if(!item || used.has(item.id)) return;
      used.add(item.id);
      rows.push({ item, group, hits:[] });
    };
    if(mode !== 'cmd'){
      const focused = wm.focusedWin;
      const stacked = [...wm.order].reverse().map(id => wm.wins.get(id));
      const minimized = wm.liveWins().filter(w => w.minimized);
      [...stacked, ...minimized].forEach(win => win.tabs.forEach(id => {
        if(win === focused && id === win.activeTab) return;
        add(findApp(id), 'Switch to');
      }));
    }
    if(mode === 'all') commands.filter(c => c.scope === 'window').forEach(c => add(c, 'This window'));
    if(mode !== 'cmd'){
      store.recentIds(4).forEach(id => { if(!wm.findWin(id)) add(findApp(id), 'Recent'); });
      APPS.forEach(app => { if(!wm.findWin(app.id)) add(app, 'Apps'); });
    }
    if(mode !== 'app') commands.forEach(c => add(c, 'Commands'));
    return rows;
  }

  gather(mode, q){
    const commands = COMMANDS.filter(c => !c.when || c.when(this.ctx));
    if(!q) return this.suggestions(mode, commands);

    const pool = mode === 'cmd' ? commands : mode === 'app' ? APPS : [...APPS, ...commands];
    const scored = [];
    pool.forEach(item => {
      const name = fuzzy(q, item.name);
      let score = name.score > 0 ? name.score + 12 : -1;
      (item.keywords || []).forEach(k => {
        if(k.startsWith(q.toLowerCase())) score = Math.max(score, 24 + q.length * 6);
        else if(q.length > 2) score = Math.max(score, fuzzy(q, k).score - 10);
      });
      if(score > 0) scored.push({ item, hits:name.hits, score:score + Math.min(24, store.frecency(item.id) * .5) });
    });
    scored.sort((a, b) => b.score - a.score);

    const rows = scored.slice(0, 1).map(r => ({ ...r, group:'Best match' }));
    const rest = scored.slice(1);
    rest.filter(r => r.item.kind === 'app').forEach(r => rows.push({ ...r, group:'Apps' }));
    rest.filter(r => r.item.kind === 'cmd').forEach(r => rows.push({ ...r, group:'Commands' }));
    const url = mode === 'all' && asUrl(q);
    if(url) rows.unshift({ item:{ id:'url', kind:'url', name:`Open ${url}`, icon:'external', url }, group:'Web address', hits:[] });
    return rows;
  }

  render(value){
    const mode = value.startsWith('>') ? 'cmd' : value.startsWith('/') ? 'app' : 'all';
    const q = (mode === 'all' ? value : value.slice(1)).trim();
    this.results = this.gather(mode, q);
    this.active = -1;

    if(!this.results.length){
      this.list.innerHTML = html`<div class="palette-empty">Nothing matches <strong>${q}</strong></div>`;
      this.rows = [];
      this.preview.innerHTML = '';
      this.input.removeAttribute('aria-activedescendant');
      return;
    }

    let group = null;
    this.list.innerHTML = this.results.map((r, i) => {
      const { item } = r;
      const heading = r.group === group ? '' : html`<div class="palette-group" role="presentation">${r.group}</div>`;
      group = r.group;
      const on = item.kind === 'app' && this.ctx.wm.findWin(item.id);
      const key = item.kind === 'app' ? store.launchKey(item.id) : item.accel;
      return heading + html`<div class="palette-item${on ? ' is-on' : ''}" role="option" id="palette-item-${i}" data-i="${i}" aria-selected="false">${icon(item.icon)}<span class="palette-name">${raw(highlight(item.name, r.hits))}</span>${key ? raw(html`<kbd>${fmtKey(key)}</kbd>`) : ''}</div>`;
    }).join('');
    this.rows = [...this.list.querySelectorAll('.palette-item')];
    this.list.scrollTop = 0;
    this.setActive(0);
  }

  setActive(i, scroll){
    const row = this.rows[i];
    if(!row || i === this.active) return;
    const previous = this.rows[this.active];
    previous?.classList.remove('is-active');
    previous?.setAttribute('aria-selected', 'false');
    row.classList.add('is-active');
    row.setAttribute('aria-selected', 'true');
    if(scroll){
      if(i === 0) this.list.scrollTop = 0;
      else row.scrollIntoView({ block:'nearest' });
    }
    this.active = i;
    this.input.setAttribute('aria-activedescendant', row.id);
    const { item } = this.results[i];
    if(item.kind === 'app') warm(item);
    this.renderPreview(item);
    if(this.hintKind !== item.kind){
      this.hintKind = item.kind;
      this.hints.innerHTML = HINTS[item.kind].map(([key, label]) => html`<span><kbd>${fmtKey(key)}</kbd>${label}</span>`).join('');
    }
  }

  renderPreview(item){
    const app = item.kind === 'app';
    const open = app && this.ctx.wm.findWin(item.id);
    this.preview.innerHTML = html`
      <div class="preview-art">${icon(item.icon)}</div>
      <div class="preview-name">${item.name}</div>
      ${app ? raw(html`<div class="preview-desc">${item.desc}</div><div class="preview-host">${hostOf(item.url)}</div>`) : ''}
      <div class="preview-actions">
        <button type="button" class="btn is-primary" data-act="open">${app ? (open ? 'Switch to window' : 'Open') : item.kind === 'url' ? 'Open in browser' : 'Run'}</button>
        ${app ? raw('<button type="button" class="btn" data-act="external">Open in browser</button>') : ''}
      </div>`;
  }

  commit(action){
    const item = this.results[this.active]?.item;
    if(!item) return;
    const { wm, dock } = this.ctx;
    if(action === 'preview' && item.kind === 'app'){
      this.box.classList.toggle('has-preview');
      this.rows[this.active].scrollIntoView({ block:'nearest' });
      return;
    }
    this.close();
    if(item.kind === 'url'){ launchLink(item.url); return; }
    if(item.kind === 'cmd'){
      store.recordRecent(item.id);
      item.run(this.ctx);
      return;
    }
    const flipFrom = dock.rectFor(item.id);
    if(action === 'external') openExternal(item);
    else if(action === 'newwindow') wm.forceNew(item, flipFrom);
    else if(action === 'addtab' && wm.focusedWin && !wm.findWin(item.id)) wm.addTab(wm.focusedWin, item);
    else wm.open(item, { flipFrom });
  }

  bind(){
    const { input, list } = this;
    input.addEventListener('input', () => this.render(input.value));
    input.addEventListener('keydown', e => {
      if(e.isComposing) return;
      const count = this.results.length;
      const key = e.key.toLowerCase();
      if(key === 'arrowdown' || (e.ctrlKey && key === 'n')){ if(count) this.setActive((this.active + 1) % count, true); }
      else if(key === 'arrowup' || (e.ctrlKey && key === 'p')){ if(count) this.setActive((this.active - 1 + count) % count, true); }
      else if(key === 'backspace' && !input.value) this.close();
      else if(key === 'enter'){
        const primary = e.metaKey || e.ctrlKey;
        this.commit(primary && e.shiftKey ? 'addtab' : primary ? 'newwindow' : e.altKey ? 'external' : e.shiftKey ? 'preview' : 'open');
      }
      else if(key === 'escape'){
        if(this.box.classList.contains('has-preview')) this.box.classList.remove('has-preview');
        else this.close();
        e.stopPropagation();
      }
      else return;
      e.preventDefault();
    });

    const rowAt = e => e.target.closest('.palette-item');
    list.addEventListener('pointermove', e => {
      const row = rowAt(e);
      if(row && (e.movementX || e.movementY)) this.setActive(Number(row.dataset.i));
    });
    list.addEventListener('click', e => {
      const row = rowAt(e);
      if(!row) return;
      this.setActive(Number(row.dataset.i));
      this.commit('open');
    });
    list.addEventListener('contextmenu', e => {
      const row = rowAt(e);
      if(!row) return;
      e.preventDefault();
      this.setActive(Number(row.dataset.i));
      const { item } = this.results[this.active];
      if(item.kind === 'app') openMenu({ x:e.clientX, y:e.clientY, items:paletteRowMenu(item, this.ctx, () => this.close()) });
    });
    this.preview.addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if(act) this.commit(act);
    });
    this.el.querySelector('[data-scrim]').addEventListener('click', () => this.close());
    this.el.querySelector('[data-palette-close]').addEventListener('click', () => this.close());
  }
}
