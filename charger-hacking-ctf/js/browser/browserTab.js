// Browser tab: Chrome-like window chrome with multiple tabs around the simulated engine, plus DevTools.
// Every browser tab has its own engine (page + history) and its own DevTools; cookies are shared.
import { h } from '../core/dom.js';
import { t, onLangChange, applyI18n } from '../core/i18n.js';
import { icon } from '../ui/icons.js';
import { createEngine, normalizeInput, NEW_TAB } from './engine.js';
import { createDevtools } from './devtools.js';
import { store } from '../core/store.js';

const SITE_ICON = '<svg viewBox="0 0 32 32" class="ico"><rect width="32" height="32" rx="8" fill="#0f766e"/><path d="M18 5 9 18h6l-2 9 9-14h-6z" fill="#fde68a"/></svg>';

export function mountBrowser(root) {
  const omni = h('input.ch-omni', { type: 'text', spellcheck: 'false', autocomplete: 'off' });
  const lock = h('span.ch-lock', { html: icon('info') });
  const backBtn = h('button.ch-btn', { onclick: () => active.engine.back(), html: icon('left'), 'aria-label': 'back' });
  const fwdBtn = h('button.ch-btn', { onclick: () => active.engine.forward(), html: icon('right'), 'aria-label': 'forward' });
  const reloadBtn = h('button.ch-btn', { onclick: () => active.engine.reload(), html: icon('refresh'), 'aria-label': 'reload' });
  const dtBtn = h('button.ch-btn', { onclick: () => toggleDevtools(), html: icon('devtools'), 'data-i18n-title': 'browser.devtools' });
  const progress = h('div.ch-progress');
  const tabStrip = h('div.ch-tabstrip');
  const pages = h('div.ch-pages');
  const grip = h('div.ch-dt-grip');
  const dtWrap = h('div.ch-dt', grip);

  const win = h('div.chrome',
    h('div.ch-tabs',
      tabStrip,
      h('button.ch-newtab', { onclick: () => openTab(NEW_TAB), html: icon('plus'), 'aria-label': 'new tab' })),
    h('div.ch-toolbar',
      backBtn, fwdBtn, reloadBtn,
      h('div.ch-omni-wrap', lock, omni),
      dtBtn),
    h('div.ch-body', progress, pages, dtWrap));
  root.append(h('div.browser-page', win));

  const tabs = [];
  let active = null;

  function openTab(href, { background = false } = {}) {
    const tab = { href, loading: false };
    tab.host = h('div.ch-page');
    tab.titleEl = h('span.ch-tab-title', t('browser.newTab'));
    tab.favEl = h('span.ch-favicon', { html: icon('globe') });
    tab.el = h('div.ch-tab', {
      title: t('browser.newTab'),
      onclick: () => activate(tab),
      onmousedown: (e) => { if (e.button === 1) e.preventDefault(); },
      onauxclick: (e) => { if (e.button === 1) closeTab(tab); },
    }, tab.favEl, tab.titleEl, h('button.ch-tab-x', { onclick: (e) => { e.stopPropagation(); closeTab(tab); }, html: icon('x'), 'aria-label': 'close tab' }));
    tab.devtools = createDevtools({ onClose: () => toggleDevtools(false), onOpenTab: (u) => openTab(u), onResend: (req) => tab.engine.resend(req) });
    tab.engine = createEngine({
      host: tab.host,
      onLocation(u) {
        tab.href = u;
        if (tab === active) { editing = false; showLocation(); }
        saveTabs();
      },
      onLog: (entry, kind) => tab.devtools.log(entry, kind),
      onLoading(loading) {
        tab.loading = loading;
        if (!loading) updateTitle(tab);
        if (tab === active) { progress.classList.toggle('loading', loading); updateNav(); }
      },
      onOpenTab: (u, opts) => openTab(u, opts),
    });
    tabs.push(tab);
    tabStrip.append(tab.el);
    pages.append(tab.host);
    dtWrap.append(tab.devtools.el);
    applyI18n(tab.devtools.el);
    if (!background || !active) activate(tab);
    tab.engine.navigate(href);
    saveTabs();
    return tab;
  }

  function activate(tab) {
    active = tab;
    for (const x of tabs) {
      x.el.classList.toggle('active', x === tab);
      x.host.classList.toggle('active', x === tab);
      x.devtools.el.classList.toggle('active', x === tab);
    }
    editing = false;
    showLocation();
    saveTabs();
    progress.classList.toggle('loading', tab.loading);
    updateNav();
    setTimeout(() => { if (active === tab && !tab.engine.url && tab.href === NEW_TAB) omni.focus(); }, 50);
  }

  function closeTab(tab) {
    const i = tabs.indexOf(tab);
    if (i < 0) return;
    tabs.splice(i, 1);
    tab.el.remove();
    tab.host.remove();
    tab.devtools.el.remove();
    // Closing the last tab leaves a fresh one instead of an empty window.
    if (!tabs.length) openTab(NEW_TAB);
    else if (tab === active) activate(tabs[Math.min(i, tabs.length - 1)]);
    saveTabs();
  }

  // The open tabs (their current URL, not their history) are saved with the game, so "Resume"
  // reopens them. Redirects are already followed, so e.g. /logout is saved as /login.
  let restoring = false;
  function saveTabs() {
    if (restoring) return;
    const hrefs = tabs.map((x) => x.href);
    const act = Math.max(0, tabs.indexOf(active));
    const cur = store.state.browser;
    if (cur.activeTab === act && JSON.stringify(cur.tabs) === JSON.stringify(hrefs)) return;
    store.update((st) => { st.browser.tabs = hrefs; st.browser.activeTab = act; });
  }

  function restoreTabs() {
    const saved = (store.state.browser.tabs || []).filter((x) => typeof x === 'string' && x);
    if (!saved.length) { openTab(NEW_TAB); return; }
    const act = Math.min(Math.max(0, store.state.browser.activeTab | 0), saved.length - 1);
    restoring = true;
    saved.forEach((href, i) => openTab(href, { background: i !== act }));
    activate(tabs[act]);
    restoring = false;
  }

  function updateTitle(tab) {
    const title = tab.host.shadowRoot?.querySelector('title')?.textContent;
    const url = tab.engine.url;
    const text = title || (url ? url.host : tab.href !== NEW_TAB ? tab.href : t('browser.newTab'));
    tab.titleEl.textContent = text;
    tab.el.title = text;
    tab.favEl.innerHTML = url ? SITE_ICON : icon('globe');
  }

  function showLocation() {
    const href = active.href;
    if (!editing) omni.value = href === NEW_TAB ? '' : href;
    const secure = href.startsWith('https://');
    lock.innerHTML = icon(secure ? 'lock' : 'info');
    lock.classList.toggle('secure', secure);
    updateNav();
  }

  function updateNav() {
    backBtn.disabled = !active.engine.canBack();
    fwdBtn.disabled = !active.engine.canForward();
  }

  // While the player is typing, navigation updates must not overwrite the address bar.
  let editing = false;
  omni.addEventListener('input', () => { editing = true; });
  omni.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      editing = false;
      const href = normalizeInput(omni.value);
      if (href) active.engine.navigate(href);
      omni.blur();
    }
    if (e.key === 'Escape') { editing = false; showLocation(); omni.blur(); }
  });
  // An unsent URL stays in the field when focus leaves it (switching app tabs, clicking the page); navigating or switching browser tabs replaces it.
  omni.addEventListener('focus', () => omni.select());

  let dtOpen = false;
  function toggleDevtools(force) {
    dtOpen = force ?? !dtOpen;
    win.classList.toggle('dt-open', dtOpen);
    dtBtn.classList.toggle('active', dtOpen);
  }

  grip.addEventListener('pointerdown', (e) => {
    const startY = e.clientY;
    const startH = dtWrap.getBoundingClientRect().height;
    grip.setPointerCapture(e.pointerId);
    const move = (ev) => { dtWrap.style.height = `${Math.min(win.clientHeight - 120, Math.max(160, startH + startY - ev.clientY))}px`; };
    const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
  });

  onLangChange(() => {
    applyI18n(root);
    for (const tab of tabs) { tab.devtools.refresh(); if (!tab.loading) updateTitle(tab); }
  });
  applyI18n(root);
  restoreTabs();
  toggleDevtools(true);

  return {
    onShow() {
      if (editing) setTimeout(() => { omni.focus(); omni.setSelectionRange(omni.value.length, omni.value.length); }, 50); // keep the draft, caret at the end
      else if (!active.engine.url && active.href === NEW_TAB) setTimeout(() => omni.focus(), 50);
    },
    toggleDevtools: () => toggleDevtools(),
    reload: () => active.engine.reload(),
  };
}
