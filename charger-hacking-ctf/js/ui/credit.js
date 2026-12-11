// Author credit with a link to the source. Required by the LICENSE (attribution clause):
// keep it visible in any copy or deployment of this game.
import { h } from '../core/dom.js';

export const AUTHOR = 'Wilco van Beijnum';
export const REPO_URL = 'https://github.com/wilco375/Charger-Hacking-CTF';

export function credit(extraClass = '') {
  return h(`p.credit${extraClass}`,
    `© ${AUTHOR} · `,
    h('a', { href: REPO_URL, target: '_blank', rel: 'noopener' }, 'GitHub'));
}
