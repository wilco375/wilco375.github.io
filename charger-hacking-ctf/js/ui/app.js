// Main application shell: top bar, tabs, timer, menus.
import { h, fmtDuration } from '../core/dom.js';
import { store } from '../core/store.js';
import { t, setLang, getLang, onLangChange, applyI18n } from '../core/i18n.js';
import { on } from '../core/events.js';
import { sound } from '../core/sound.js';
import { icon } from './icons.js';
import { showModal } from './modal.js';
import { mountGoals } from './goals.js';
import { toggleHintPanel, mountHintPanel } from './hintpanel.js';
import { runEnding } from './ending.js';
import { enterFullscreen } from './welcome.js';
import { mountCharger } from '../charger/chargerTab.js';
import { mountBrowser } from '../browser/browserTab.js';
import { llm } from '../llm/llm.js';

const LAST_SEEN = 'obctf.lastSeen';

export function mountApp() {
  const tabs = [
    { id: 'goals', icon: 'flag' },
    { id: 'charger', icon: 'plug' },
    { id: 'browser', icon: 'globe' },
  ];

  const tabBtns = tabs.map((tb) => h('button.tab', { dataset: { tab: tb.id }, onclick: () => show(tb.id) },
    h('span', { html: icon(tb.icon) }), h('span', { 'data-i18n': `tab.${tb.id}` })));
  const timer = h('span.stat-value', '00:00');
  const hintCount = h('span.stat-value', '0');
  const aiPill = h('button.ai-pill', { onclick: showAiInfo });
  const langBtns = ['nl', 'en'].map((l) => h('button', { dataset: { lang: l }, onclick: () => switchLang(l) }, l.toUpperCase()));
  const menu = h('div.menu-pop',
    h('button', { onclick: () => { closeMenu(); toggleFullscreen(); } }, h('span', { html: icon('expand') }), h('span', { 'data-i18n': 'menu.fullscreen' })),
    h('button', { onclick: () => { closeMenu(); confirmReset(); } }, h('span', { html: icon('refresh') }), h('span', { 'data-i18n': 'menu.reset' })),
    h('button', { onclick: () => { closeMenu(); showAbout(); } }, h('span', { html: icon('info') }), h('span', { 'data-i18n': 'menu.about' })));
  const fsBtn = h('button.fs-reminder', { onclick: enterFullscreen, 'data-i18n-title': 'menu.fullscreen', html: icon('expand') });

  const panels = Object.fromEntries(tabs.map((tb) => [tb.id, h('section.tab-panel', { dataset: { panel: tb.id } })]));

  const app = h('div.app',
    h('header.topbar',
      h('div.brand', h('span.brand-logo', { html: icon('bolt') }), h('span.brand-name', 'OPERATION BLACKOUT')),
      h('nav.tabs', tabBtns),
      h('div.topbar-right',
        h('div.stat', { 'data-i18n-title': 'top.time' }, h('span', { html: icon('clock') }), timer),
        h('div.stat', { 'data-i18n-title': 'top.hintsUsed' }, h('span', { html: icon('bulb') }), hintCount),
        h('button.btn-hint', { onclick: toggleHintPanel }, h('span', { html: icon('bulb') }), h('span', { 'data-i18n': 'top.hint' })),
        aiPill,
        h('div.lang-toggle', langBtns),
        fsBtn,
        h('div.menu-wrap',
          h('button.icon-btn', { onclick: (e) => { e.stopPropagation(); menu.classList.toggle('open'); }, html: icon('menu') }),
          menu))),
    h('main.panels', Object.values(panels)));
  document.body.append(app);
  document.addEventListener('click', closeMenu);

  const views = {
    goals: mountGoals(panels.goals, show),
    charger: mountCharger(panels.charger),
    browser: mountBrowser(panels.browser),
  };
  mountHintPanel();

  let current = null;
  function show(id) {
    if (current === id) return;
    sound.click();
    if (current) views[current]?.onHide?.();
    current = id;
    for (const b of tabBtns) b.classList.toggle('active', b.dataset.tab === id);
    for (const [pid, p] of Object.entries(panels)) p.classList.toggle('active', pid === id);
    views[id]?.onShow?.();
    if (id === 'charger' && store.state.goals.login && !store.state.finishedAt) {
      showModal({
        title: t('charger.done.title'),
        body: t('charger.done.body'),
        buttons: [
          { label: t('charger.done.stay') },
          { label: t('charger.done.go'), primary: true, onClick: () => show('browser') },
        ],
      });
    }
  }

  function switchLang(l) {
    setLang(l);
    store.update((s) => { s.lang = l; });
  }

  function renderStatic() {
    applyI18n(app);
    for (const b of langBtns) b.classList.toggle('active', b.dataset.lang === getLang());
    renderAi();
  }

  function renderAi() {
    const st = llm.status;
    let label;
    let cls = st.state;
    if (st.provider === 'claude') label = 'Claude';
    else if (st.provider === 'webllm') label = st.state === 'loading' ? `${t('ai.local')} ${Math.round((st.progress || 0) * 100)}%` : t('ai.local');
    else label = t('ai.scripted');
    if (st.state === 'error') cls = 'error';
    aiPill.className = `ai-pill ${cls}`;
    aiPill.innerHTML = `${icon('ai')}<span>${label}</span>`;
    aiPill.title = st.message || '';
  }

  function showAiInfo() {
    const st = llm.status;
    showModal({
      title: t('ai.title'),
      body: h('div', h('p', t(`ai.provider.${st.provider}`)), st.message && h('p.muted', st.message)),
      buttons: [{ label: 'OK', primary: true }],
    });
  }

  function tick() {
    const s = store.state;
    if (!s.startedAt) return;
    timer.textContent = fmtDuration((s.finishedAt || Date.now()) - s.startedAt);
    hintCount.textContent = s.hintsUsed;
    fsBtn.classList.toggle('show', !document.fullscreenElement && !!document.documentElement.requestFullscreen);
    if (!s.finishedAt) try { localStorage.setItem(LAST_SEEN, String(Date.now())); } catch { /* ignore */ }
  }

  // Don't count time while the game was closed: shift the start by the gap since last seen.
  try {
    const last = Number(localStorage.getItem(LAST_SEEN) || 0);
    const gap = Date.now() - last;
    // Only for a resumed game: a game started after the last-seen moment has no gap to skip.
    if (last && gap > 30000 && store.state.startedAt && store.state.startedAt < last && !store.state.finishedAt) {
      store.update((s) => { s.startedAt += gap; });
    }
  } catch { /* ignore */ }

  setInterval(tick, 1000);
  tick();
  store.subscribe(tick);
  onLangChange(renderStatic);
  llm.onStatus(renderAi);
  renderStatic();
  show('goals');

  on('game:finished', () => runEnding());
  on('ui:showTab', (id) => show(id));

  // F12 / Ctrl+Shift+I and F5 / Ctrl+R belong to the simulated browser while it is visible
  // (otherwise F5 would reload the real page around it).
  document.addEventListener('keydown', (e) => {
    if (current !== 'browser') return;
    const key = e.key.toLowerCase();
    if (e.key === 'F12' || (e.ctrlKey && e.shiftKey && key === 'i')) {
      e.preventDefault();
      views.browser.toggleDevtools();
    } else if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && !e.altKey && key === 'r')) {
      e.preventDefault();
      if (!e.repeat) views.browser.reload();
    }
  });

  if (store.state.finishedAt) runEnding({ instant: true });

  function closeMenu() { menu.classList.remove('open'); }
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else enterFullscreen();
}

function confirmReset() {
  showModal({
    title: t('menu.reset'),
    body: t('menu.resetConfirm'),
    buttons: [
      { label: t('common.cancel') },
      { label: t('menu.reset'), primary: true, onClick: () => { store.reset(); location.reload(); } },
    ],
  });
}

function showAbout() {
  showModal({
    title: 'Operation Blackout',
    body: h('div', h('p', t('about.p1')), h('p', t('about.p2')), h('p.muted', t('about.p3'))),
    buttons: [{ label: 'OK', primary: true }],
  });
}
