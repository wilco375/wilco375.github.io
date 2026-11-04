import { h } from '../core/dom.js';

// showModal({title, body (Node|string), buttons:[{label, primary, onClick}], className, dismissable})
export function showModal({ title, body, buttons = [], className = '', dismissable = true, icon = null }) {
  const close = () => {
    overlay.classList.remove('show');
    setTimeout(() => overlay.remove(), 250);
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => { if (e.key === 'Escape' && dismissable) close(); };
  const btns = buttons.map((b) => h(`button.btn${b.primary ? '.btn-primary' : ''}`, {
    onclick: () => { if (b.onClick?.() !== false) close(); },
  }, b.label));
  const overlay = h(`div.modal-overlay${className ? '.' + className : ''}`,
    h('div.modal', { role: 'dialog', 'aria-modal': 'true' },
      icon && h('div.modal-icon', icon),
      title && h('h2.modal-title', title),
      h('div.modal-body', typeof body === 'string' ? h('p', body) : body),
      btns.length && h('div.modal-actions', btns)));
  if (dismissable) overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey);
  document.body.append(overlay);
  requestAnimationFrame(() => overlay.classList.add('show'));
  return { close, el: overlay };
}
