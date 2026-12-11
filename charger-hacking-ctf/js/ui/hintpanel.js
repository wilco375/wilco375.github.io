// Slide-over hint panel. Hints for the current step, plus browsing of other goals.
import { h } from '../core/dom.js';
import { store } from '../core/store.js';
import { t, tm, tr, onLangChange } from '../core/i18n.js';
import { sound } from '../core/sound.js';
import { icon } from './icons.js';
import { stepDef, goalSteps, currentStep, goalOfStep } from '../game/hints.js';
import { goalOrder, getMode } from '../game/difficulty.js';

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
  if (n >= stepDef(step, store.state).hints.length) return;
  sound.hint();
  store.update((s) => {
    s.revealed[step] = n + 1;
    s.hintsUsed += 1;
  });
}

// A step's title says exactly what to do next, so it is never shown for the current step and,
// for other steps, only once at least one of its hints has been revealed (otherwise "Step n").
function stepBlock(step, isCurrent) {
  const def = stepDef(step, store.state);
  const n = store.state.revealed[step] || 0;
  const total = def.hints.length;
  const steps = goalSteps(store.state)[goalOfStep(step, store.state)];
  return h(`div.hint-step${isCurrent ? '.current' : ''}`,
    !isCurrent && h('div.hint-step-head',
      h('h4', n ? tr(def.title) : t('hints.step', { n: steps.indexOf(step) + 1 }))),
    n === 0 && h('p.muted.small', t('hints.none')),
    h('ol.hint-list', def.hints.slice(0, n).map((hint) => h('li', tr(hint)))),
    n < total
      ? h('button.btn.btn-hint-reveal', { onclick: () => reveal(step) }, h('span', { html: icon('bulb') }), t('hints.reveal', { n: n + 1, total }))
      : h('p.muted.small', t('hints.allShown')));
}

function render() {
  const s = store.state;
  const cur = currentStep(s);
  const curGoal = cur ? goalOfStep(cur, s) : null;
  const steps = goalSteps(s);
  const mode = getMode(s);
  const goal = browseGoal || curGoal;
  const body = [];

  if (!cur) {
    body.push(h('p', t('hints.finished')));
  } else if (goal === curGoal) {
    body.push(stepBlock(cur, true));
    const earlier = steps[goal].slice(0, steps[goal].indexOf(cur)).filter((st) => s.revealed[st]);
    if (earlier.length) body.push(h('details.hint-earlier', h('summary', t('hints.earlier')), earlier.map((st) => stepBlock(st, false))));
  } else {
    body.push(...steps[goal].map((st) => stepBlock(st, false)));
  }

  panel.replaceChildren(
    h('div.hint-head',
      h('h3', h('span', { html: icon('bulb') }), t('hints.title')),
      h('button.icon-btn', { onclick: toggleHintPanel, html: icon('x'), 'aria-label': 'close' })),
    h('p.hint-cost', t('hints.cost', { n: s.hintsUsed })),
    h('div.hint-goals', goalOrder(s).map((g, i) => h(`button.hint-goal${g === goal ? '.active' : ''}${s.goals[g] ? '.done' : ''}`, {
      onclick: () => { browseGoal = g === curGoal ? null : g; render(); },
      title: tm(`goal.${g}.title`, mode),
    }, s.goals[g] ? h('span', { html: icon('check') }) : String(i + 1)))),
    goal && h('h3.hint-goal-title', tm(`goal.${goal}.title`, mode)),
    h('div.hint-body', body));
}
