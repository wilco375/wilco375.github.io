// Onboarding: language choice → setup (API key / local model) → Start (fullscreen).
import { h, fmtDuration } from '../core/dom.js';
import { store, claudeKey } from '../core/store.js';
import { t, tm, setLang } from '../core/i18n.js';
import { sound } from '../core/sound.js';
import { LOCAL_MODELS, CLAUDE_MODELS, detectWebGPU } from '../llm/llm.js';
import { credit } from './credit.js';
import { MODES, getMode, goalOrder, equipment, modeGoalCount, featureValue } from '../game/difficulty.js';

const LOGO = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 3 57 17.5v29L32 61 7 46.5v-29z" fill="none" stroke="currentColor" stroke-width="3"/><path d="M35 12 20 36h11l-3 16 16-25H33z" fill="currentColor"/></svg>`;

export function enterFullscreen() {
  const el = document.documentElement;
  if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().catch(() => {});
}

export function showWelcome(onStart) {
  const root = h('div.welcome');
  document.body.append(root);
  const finish = () => {
    root.classList.add('leaving');
    setTimeout(() => root.remove(), 500);
    onStart();
  };

  if (store.hasSavedGame()) renderResume();
  else renderLanguage();

  function frame(...content) {
    root.replaceChildren(
      h('div.welcome-bg'),
      h('div.welcome-card', h('div.welcome-logo', { html: LOGO }), ...content, credit()));
  }

  function renderLanguage() {
    frame(
      h('h1.welcome-title', 'Operation Blackout'),
      h('p.welcome-sub', 'Laadpaal hacking CTF · Charger hacking CTF'),
      h('p.welcome-ask', 'Kies je taal · Choose your language'),
      h('div.lang-choice',
        h('button.lang-btn', { onclick: () => pick('nl') }, h('span.lang-code', 'NL'), h('span', 'Nederlands')),
        h('button.lang-btn', { onclick: () => pick('en') }, h('span.lang-code', 'EN'), h('span', 'English'))));
  }

  function pick(lang) {
    sound.unlock();
    sound.click();
    setLang(lang);
    store.update((s) => { s.lang = lang; });
    renderSetup();
  }

  function renderSetup() {
    const key = claudeKey.get();
    const keyInput = h('input.input#claude-key', { type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'sk-ant-…', value: key });
    const remember = h('input#remember-key', { type: 'checkbox' });
    remember.checked = claudeKey.remembered();
    const claudeSel = h('select.input#claude-model', CLAUDE_MODELS.map((m) => h('option', { value: m.id }, m.label)));
    claudeSel.value = store.state.llm.claudeModel;
    const localSel = h('select.input#local-model', LOCAL_MODELS.map((m) => h('option', { value: m.id }, `${m.label} (~${m.sizeMB} MB)`)));
    localSel.value = store.state.llm.localModel;
    const gpuStatus = h('span.gpu-status', t('welcome.gpu.checking'));
    const claudeRow = h('div.field-row', h('label', { for: 'claude-model' }, t('welcome.claude.model')), claudeSel);
    const localBox = h('div.local-box',
      h('div.field-row', h('label', { for: 'local-model' }, t('welcome.local.model')), localSel),
      h('p.field-help', gpuStatus));

    // Difficulty: three cards; the briefing and equipment list follow the selection.
    let mode = getMode();
    const briefP2 = h('p');
    const equipList = h('ul.equipment');
    const modeBtns = MODES.map((m) => h('button.mode-card', {
      type: 'button',
      dataset: { mode: m },
      'aria-pressed': 'false',
      onclick: () => { sound.click(); mode = m; syncMode(); },
    },
    h('span.mode-name', t(`mode.${m}`)),
    h('span.mode-time', t(`mode.${m}.time`)),
    h('span.mode-desc', t(`mode.${m}.desc`))));
    const syncMode = () => {
      for (const b of modeBtns) {
        b.classList.toggle('active', b.dataset.mode === mode);
        b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
      }
      briefP2.textContent = t('welcome.briefing.p2', { n: modeGoalCount(mode) });
      equipList.replaceChildren(...equipment({ difficulty: mode }).map((k) => h('li', tm(k, mode))));
    };
    syncMode();

    const sync = () => {
      const hasKey = keyInput.value.trim().length > 0;
      claudeRow.style.display = hasKey ? '' : 'none';
      localBox.style.display = hasKey ? 'none' : '';
    };
    keyInput.addEventListener('input', sync);
    sync();

    detectWebGPU().then((ok) => {
      gpuStatus.textContent = ok ? t('welcome.gpu.ok') : t('welcome.gpu.no');
      gpuStatus.classList.add(ok ? 'ok' : 'warn');
      localSel.disabled = !ok;
    });

    const start = () => {
      sound.unlock();
      const k = keyInput.value.trim();
      claudeKey.set(k, remember.checked);
      if (store.state.finishedAt) store.reset();
      store.update((s) => {
        if (!s.startedAt) {
          s.difficulty = mode;
          s.charger.baud = featureValue('defaultBaud', 115200, s); // Professional: picocom's own default
          s.charger.volts = featureValue('psuStartVolts', 5, s);   // Professional: left at 12 V by a previous job
        }
        s.llm.provider = k ? 'claude' : 'webllm';
        s.llm.claudeModel = claudeSel.value;
        s.llm.localModel = localSel.value;
        if (!s.startedAt) s.startedAt = Date.now();
      });
      enterFullscreen();
      finish();
    };

    frame(
      h('h1.welcome-title', 'Operation Blackout'),
      h('p.welcome-sub', t('welcome.subtitle')),
      h('section.mode-choice', { 'aria-label': t('mode.title') },
        h('h3', t('mode.title')),
        h('div.mode-cards', modeBtns)),
      h('div.welcome-grid',
        h('section.welcome-section',
          h('h3', t('welcome.briefing.title')),
          h('p', t('welcome.briefing.p1')),
          briefP2,
          equipList),
        h('section.welcome-section',
          h('h3', t('welcome.ai.title')),
          h('p.field-help', t('welcome.ai.help')),
          h('div.field-row', h('label', { for: 'claude-key' }, t('welcome.claude.key')), keyInput),
          h('label.check', remember, ' ', t('welcome.claude.remember')),
          h('p.field-help.small', t('welcome.claude.privacy')),
          claudeRow,
          localBox)),
      h('p.disclaimer', t('welcome.disclaimer')),
      h('div.welcome-actions',
        h('button.btn.btn-ghost', { onclick: renderLanguage }, t('welcome.back')),
        h('button.btn.btn-primary.btn-lg', { onclick: start }, t('welcome.start'))));
    keyInput.focus();
  }

  function renderResume() {
    setLang(store.state.lang || 'en');
    const elapsed = Date.now() - store.state.startedAt;
    const order = goalOrder();
    const done = order.filter((g) => store.state.goals[g]).length;
    const resume = () => {
      sound.unlock();
      // A session-only Claude key is gone after a browser restart: fall back to the local model.
      if (store.state.llm.provider === 'claude' && !claudeKey.get()) {
        store.update((s) => { s.llm.provider = 'webllm'; });
      }
      enterFullscreen();
      finish();
    };
    const restart = () => {
      store.reset();
      renderLanguage();
    };
    frame(
      h('h1.welcome-title', 'Operation Blackout'),
      h('p.welcome-sub', t('resume.title')),
      h('p.resume-stats', t('resume.stats', { time: fmtDuration(elapsed), goals: done, total: order.length, hints: store.state.hintsUsed, mode: t(`mode.${getMode()}`) })),
      h('div.welcome-actions',
        h('button.btn.btn-ghost', { onclick: restart }, t('resume.new')),
        h('button.btn.btn-primary.btn-lg', { onclick: resume }, t('resume.continue'))));
  }
}
