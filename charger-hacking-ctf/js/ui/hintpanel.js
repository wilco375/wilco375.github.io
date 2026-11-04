// Slide-over hint panel. Hints for the current step, plus browsing of other goals.
import { h } from '../core/dom.js';
import { store } from '../core/store.js';
import { t, tr, onLangChange } from '../core/i18n.js';
import { sound } from '../core/sound.js';
import { icon } from './icons.js';
import { STEPS, GOAL_ORDER, GOAL_STEPS, currentStep, goalOfStep } from '../game/hints.js';

let panel = null;
let open = false;
let browseGoal = null; // null = follow the current step

export function mountHintPanel() {
  panel = h('aside.hint-panel', { 'aria-hidden': 'true' });
  document.body.append(panel);
  store.subscribe(() => { if (open) render(); });
  onLangChange(() => { if (open) render(); });
}

export function toggleHintPanel() {
  open = !open;
  browseGoal = null;
  panel.classList.toggle('open', open);
  panel.setAttribute('aria-hidden', String(!open));
  if (open) render();
}

function reveal(step) {
  const n = store.state.revealed[step] || 0;
  if (n >= STEPS[step].hints.length) return;
  sound.hint();
  store.update((s) => {
    s.revealed[step] = n + 1;
    s.hintsUsed += 1;
  });
}

function stepBlock(step, isCurrent) {
  const def = STEPS[step];
  const n = store.state.revealed[step] || 0;
  const total = def.hints.length;
  return h(`div.hint-step${isCurrent ? '.current' : ''}`,
    h('div.hint-step-head',
      isCurrent && h('span.badge', t('hints.now')),
      h('h4', tr(def.title))),
    n === 0 && h('p.muted.small', t('hints.none')),
    h('ol.hint-list', def.hints.slice(0, n).map((hint) => h('li', tr(hint)))),
    n < total
      ? h('button.btn.btn-hint-reveal', { onclick: () => reveal(step) }, h('span', { html: icon('bulb') }), t('hints.reveal', { n: n + 1, total }))
      : h('p.muted.small', t('hints.allShown')));
}

function render() {
  const s = store.state;
  const cur = currentStep(s);
  const curGoal = cur ? goalOfStep(cur) : null;
  const goal = browseGoal || curGoal;
  const body = [];

  if (!cur) {
    body.push(h('p', t('hints.finished')));
  } else if (goal === curGoal) {
    body.push(stepBlock(cur, true));
    const earlier = GOAL_STEPS[goal].slice(0, GOAL_STEPS[goal].indexOf(cur)).filter((st) => s.revealed[st]);
    if (earlier.length) body.push(h('details.hint-earlier', h('summary', t('hints.earlier')), earlier.map((st) => stepBlock(st, false))));
  } else {
    body.push(...GOAL_STEPS[goal].map((st) => stepBlock(st, false)));
  }

  panel.replaceChildren(
    h('div.hint-head',
      h('h3', h('span', { html: icon('bulb') }), t('hints.title')),
      h('button.icon-btn', { onclick: toggleHintPanel, html: icon('x'), 'aria-label': 'close' })),
    h('p.hint-cost', t('hints.cost', { n: s.hintsUsed })),
    h('div.hint-goals', GOAL_ORDER.map((g, i) => h(`button.hint-goal${g === goal ? '.active' : ''}${s.goals[g] ? '.done' : ''}`, {
      onclick: () => { browseGoal = g === curGoal ? null : g; render(); },
      title: t(`goal.${g}.title`),
    }, s.goals[g] ? h('span', { html: icon('check') }) : String(i + 1)))),
    goal && h('h3.hint-goal-title', t(`goal.${goal}.title`)),
    h('div.hint-body', body));
}
