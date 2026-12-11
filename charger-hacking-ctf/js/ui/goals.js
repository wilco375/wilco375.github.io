// Goals tab: the five goals with checkmarks + briefing.
import { h, fmtDuration } from '../core/dom.js';
import { store } from '../core/store.js';
import { t, tm, onLangChange } from '../core/i18n.js';
import { icon } from './icons.js';
import { goalOrder, getMode, equipment } from '../game/difficulty.js';

export function mountGoals(el, showTab) {
  function render() {
    const s = store.state;
    const mode = getMode(s);
    const order = goalOrder(s);
    const done = order.filter((g) => s.goals[g]).length;
    const nextGoal = order.find((g) => !s.goals[g]);
    el.replaceChildren(h('div.goals-page',
      h('div.goals-col',
        h('div.goals-head',
          h('h2', t('goals.title'), h('span.mode-badge', t(`mode.${mode}`))),
          h('div.goals-progress', h('div.goals-progress-bar', { style: { width: `${(done / order.length) * 100}%` } })),
          h('span.goals-count', t('goals.count', { done, total: order.length }))),
        h('ol.goal-list', order.map((g, i) => {
          const ts = s.goals[g];
          return h(`li.goal${ts ? '.done' : ''}${g === nextGoal ? '.next' : ''}`,
            h('div.goal-mark', ts ? { html: icon('check') } : String(i + 1)),
            h('div.goal-body',
              h('h3', tm(`goal.${g}.title`, mode)),
              h('p', tm(`goal.${g}.desc`, mode)),
              ts && h('span.goal-time', t('goals.doneAt', { time: fmtDuration(ts - s.startedAt) }))),
            h('span.goal-where', { html: icon(g === 'domain' || g === 'creds' || (g === 'login' && mode === 'pro') ? 'plug' : 'globe') }));
        }))),
      h('div.goals-col.goals-side',
        h('section.card',
          h('h3', t('welcome.briefing.title')),
          h('p', t('welcome.briefing.p1')),
          h('p', t('welcome.briefing.p2', { n: order.length }))),
        h('section.card',
          h('h3', t('goals.equipment')),
          h('ul.equipment', equipment(s).map((k) => h('li', tm(k, mode))))),
        h('section.card',
          h('h3', t('goals.howto')),
          h('ul.howto', ['howto.1', 'howto.2', 'howto.3', 'howto.4'].map((k) => h('li', { html: tm(k, mode) }))),
          h('div.card-actions',
            h('button.btn.btn-primary', { onclick: () => showTab('charger') }, h('span', { html: icon('plug') }), t('goals.toCharger')),
            h('button.btn', { onclick: () => showTab('browser') }, h('span', { html: icon('globe') }), t('goals.toBrowser')))))));
  }
  let last = '';
  store.subscribe((s) => {
    const key = JSON.stringify(s.goals);
    if (key !== last) { last = key; render(); }
  });
  onLangChange(render);
  render();
  return {};
}
