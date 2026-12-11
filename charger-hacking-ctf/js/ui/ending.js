// The blackout: lights flicker, power dies, then the debrief.
import { h, fmtDuration, sleep } from '../core/dom.js';
import { store } from '../core/store.js';
import { t, tm } from '../core/i18n.js';
import { getMode, debriefRows } from '../game/difficulty.js';
import { sound } from '../core/sound.js';
import { openShareDialog } from './shareCard.js';
import { icon } from './icons.js';
import { credit } from './credit.js';

let running = false;

export async function runEnding({ instant = false } = {}) {
  if (running) return;
  running = true;
  const ticker = h('div.blackout-ticker');
  const overlay = h('div.blackout', ticker);
  document.body.append(overlay);

  if (!instant) {
    await sleep(600);
    document.body.classList.add('flicker');
    sound.powerDown();
    await sleep(1600);
    document.body.classList.remove('flicker');
    overlay.classList.add('dark');
    await sleep(1400);
    for (let i = 1; i <= 6; i++) {
      ticker.append(h('div.tick', t(`end.tick${i}`)));
      await sleep(i === 6 ? 5000 : 1100);
    }
  } else {
    overlay.classList.add('dark');
  }
  showResults(overlay);
}

function showResults(overlay) {
  const s = store.state;
  const time = fmtDuration((s.finishedAt || Date.now()) - s.startedAt);
  const mode = getMode(s);
  const rows = debriefRows(s);
  const card = h('div.results',
    h('h1.results-title', t('end.title')),
    h('p.results-lead', t('end.lead')),
    h('div.results-stats',
      stat(t('end.mode'), t(`mode.${mode}`), true),
      stat(t('end.time'), time),
      stat(t('end.hints'), String(s.hintsUsed)),
      stat(t('end.shocks'), String(s.shocks))),
    h('div.results-share',
      h('button.btn.btn-primary', { onclick: () => openShareDialog(store.state) }, h('span', { html: icon('share') }), t('end.share'))),
    h('h3', t('end.what')),
    h('p', t('end.story')),
    h('h3', t('end.chain')),
    h('table.results-table',
      h('thead', h('tr', h('th', t('end.col.weak')), h('th', t('end.col.did')), h('th', t('end.col.fix')))),
      h('tbody', rows.map((i) => h('tr',
        h('td', h('strong', tm(`end.v${i}.weak`, mode))),
        h('td', tm(`end.v${i}.did`, mode)),
        h('td', tm(`end.v${i}.fix`, mode)))))),
    h('p.muted.small', t('end.realism')),
    h('div.results-actions',
      h('button.btn', { onclick: () => { overlay.remove(); running = false; } }, t('end.close')),
      h('button.btn.btn-primary.btn-lg', { onclick: () => { store.reset(); location.reload(); } }, t('end.again'))),
    credit());
  overlay.append(card);
  requestAnimationFrame(() => card.classList.add('show'));
}

// A word (the difficulty) gets a smaller proportional font so it fits next to the numbers.
function stat(label, value, isText = false) {
  return h('div.results-stat', h(`span.results-stat-value${isText ? '.is-text' : ''}`, value), h('span.results-stat-label', label));
}
