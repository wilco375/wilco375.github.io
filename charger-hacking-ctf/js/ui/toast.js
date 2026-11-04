import { h } from '../core/dom.js';

let host = null;

export function toast(message, kind = 'info', ms = 3500) {
  if (!host) {
    host = h('div.toast-host');
    document.body.append(host);
  }
  const el = h(`div.toast.toast-${kind}`, message);
  host.append(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 400);
  }, ms);
}
