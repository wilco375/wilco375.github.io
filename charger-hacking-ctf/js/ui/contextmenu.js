// Right-click menu (Chrome DevTools style). items: [{label, onclick, disabled}] or 'sep'.
import { h } from '../core/dom.js';

let open = null;

export function closeContextMenu() {
  open?.remove();
  open = null;
}

export function showContextMenu(ev, items) {
  ev.preventDefault();
  ev.stopPropagation();
  closeContextMenu();
  const menu = h('div.ctx-menu', { role: 'menu', oncontextmenu: (e) => e.preventDefault() },
    items.filter(Boolean).map((it) => (it === 'sep' ? h('div.ctx-sep') : h('button.ctx-item', {
      role: 'menuitem',
      disabled: !!it.disabled,
      onclick: () => { closeContextMenu(); it.onclick(); },
    }, it.label))));
  // Appended to <body>: the browser page is transformed, which would offset a fixed menu inside it.
  document.body.append(menu);
  const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(4, Math.min(ev.clientX, innerWidth - r.width - 4))}px`;
  menu.style.top = `${Math.max(4, Math.min(ev.clientY, innerHeight - r.height - 4))}px`;
  open = menu;
}

export function copyText(text) {
  navigator.clipboard?.writeText(text).catch(() => { /* clipboard blocked */ });
}

// Clicking, scrolling or pressing Escape anywhere else closes the menu.
const outside = (e) => { if (open && !open.contains(e.target)) closeContextMenu(); };
addEventListener('pointerdown', outside, true);
addEventListener('wheel', outside, { capture: true, passive: true });
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeContextMenu(); }, true);
addEventListener('blur', closeContextMenu);
addEventListener('resize', closeContextMenu);
