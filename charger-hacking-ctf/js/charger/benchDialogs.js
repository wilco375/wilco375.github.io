// Professional workbench dialogs: drawing jumper wires to J4 and setting the bench supply voltage.
import { h } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { sound } from '../core/sound.js';
import { showModal } from '../ui/modal.js';
import { ADAPTER_PINS, BOARD_PINS, PSU_RANGE, analyseWiring, normaliseWiring, clampVolts } from './bench.js';

const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
};

const WIRE_COLOURS = { '3V3': '#ef4444', TXD: '#22c55e', RXD: '#facc15', GND: '#94a3b8' };
const W = 460;
const H = 250;
const AX = 150;          // x of the adapter pins
const BX = 310;          // x of the J4 pins
const pinY = (i) => 70 + i * 45;

// Drag from pin to pin (or click one pin, then another) to place a wire; click a wire to remove it.
// Each pin holds one wire: a new wire replaces whatever was on either pin.
export function openWiringDialog({ initial, onConnect }) {
  let wires = normaliseWiring(initial);    // { adapterPin: boardPin }
  let pending = null;                      // { side: 'a'|'b', pin }
  let drag = null;                         // { x, y, moved }
  let swallowUp = false;

  const pos = (side, pin) => ({ x: side === 'a' ? AX : BX, y: pinY((side === 'a' ? ADAPTER_PINS : BOARD_PINS).indexOf(pin)) });
  const path = (p, q) => `M ${p.x} ${p.y} C ${p.x + 75} ${p.y}, ${q.x - 75} ${q.y}, ${q.x} ${q.y}`;

  const wireLayer = svg('g');
  const tempWire = svg('path', { class: 'wire temp', d: '' });
  const pinLayer = svg('g');
  const root = svg('svg', { class: 'wiring-svg', viewBox: `0 0 ${W} ${H}`, role: 'img' },
    svg('rect', { x: 20, y: 40, width: AX - 20 + 14, height: 180, rx: 8, class: 'dev adapter' }),
    svg('rect', { x: BX - 14, y: 40, width: W - BX - 6, height: 180, rx: 8, class: 'dev board' }),
    svg('text', { x: 20, y: 26, class: 'dev-title' }, t('wiring.adapter')),
    svg('text', { x: W - 20, y: 26, class: 'dev-title', 'text-anchor': 'end' }, t('wiring.board')),
    wireLayer, tempWire, pinLayer);
  const error = h('p.wiring-error');

  const toSvg = (e) => {
    const m = root.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };

  function connect(a, b) {
    for (const [ap, bp] of Object.entries(wires)) if (ap === a || bp === b) delete wires[ap];
    wires[a] = b;
    sound.click();
  }

  function render() {
    wireLayer.replaceChildren(...Object.entries(wires).map(([a, b]) => {
      const p = svg('path', { class: 'wire', d: path(pos('a', a), pos('b', b)), stroke: WIRE_COLOURS[a], 'data-wire': a });
      p.addEventListener('click', () => { delete wires[a]; error.textContent = ''; render(); });
      return p;
    }));
    const pin = (side, name, i) => {
      const { x, y } = pos(side, name);
      const used = side === 'a' ? !!wires[name] : Object.values(wires).includes(name);
      const sel = pending && pending.side === side && pending.pin === name;
      const g = svg('g', { class: `pin${used ? ' used' : ''}${sel ? ' selected' : ''}`, 'data-side': side, 'data-pin': name },
        svg('circle', { cx: x, cy: y, r: 16, class: 'hit' }),
        svg('circle', { cx: x, cy: y, r: 8, class: 'pad' }),
        svg('text', { x: side === 'a' ? x - 20 : x + 20, y: y + 4, 'text-anchor': side === 'a' ? 'end' : 'start' }, name));
      g.addEventListener('pointerdown', (e) => onDown(e, side, name));
      return g;
    };
    pinLayer.replaceChildren(...ADAPTER_PINS.map((p, i) => pin('a', p, i)), ...BOARD_PINS.map((p, i) => pin('b', p, i)));
    if (!pending) tempWire.setAttribute('d', '');
  }

  function link(s1, p1, s2, p2) {
    if (s1 === s2) return false;
    const [a, b] = s1 === 'a' ? [p1, p2] : [p2, p1];
    connect(a, b);
    return true;
  }

  function onDown(e, side, name) {
    e.preventDefault();
    error.textContent = '';
    if (pending && link(pending.side, pending.pin, side, name)) {
      // Second click of click-click: done.
      pending = null;
      swallowUp = true;
      render();
      return;
    }
    pending = { side, pin: name };
    drag = { ...toSvg(e), moved: false };
    render();
  }

  // Clicking next to the pins cancels a half-drawn wire.
  root.addEventListener('pointerdown', (e) => {
    if (pending && !e.target.closest('[data-pin]')) { pending = null; drag = null; render(); }
  });

  root.addEventListener('pointermove', (e) => {
    if (!pending) return;
    const p = toSvg(e);
    if (drag && Math.hypot(p.x - drag.x, p.y - drag.y) > 6) drag.moved = true;
    tempWire.setAttribute('d', path(pending.side === 'a' ? pos('a', pending.pin) : p, pending.side === 'a' ? p : pos('b', pending.pin)));
  });

  const onUp = (e) => {
    if (swallowUp) { swallowUp = false; drag = null; return; }
    if (!pending || !drag) return;
    const moved = drag.moved;
    drag = null;
    // Released over a pin on the other side: that is a wire, however the pointer got there.
    const under = e.isTrusted ? document.elementFromPoint(e.clientX, e.clientY) : e.target;
    const target = under?.closest?.('.wiring-svg [data-pin]');
    if (target && target.dataset.side !== pending.side) {
      link(pending.side, pending.pin, target.dataset.side, target.dataset.pin);
    } else if (!moved) {
      return; // a click: wait for the second pin
    }
    pending = null;
    render();
  };
  document.addEventListener('pointerup', onUp);

  render();
  const modal = showModal({
    title: t('wiring.title'),
    className: 'wiring-modal',
    body: h('div', h('p', t('wiring.body')), root, error),
    buttons: [
      { label: t('wiring.clear'), onClick: () => { wires = {}; pending = null; error.textContent = ''; render(); return false; } },
      { label: t('common.cancel') },
      { label: t('wiring.connect'), primary: true, onClick: () => {
        const a = analyseWiring(wires);
        if (!a.count) { error.textContent = t('wiring.none'); sound.error(); return false; }
        if (a.short) { error.textContent = t('wiring.shortCircuit'); sound.error(); return false; }
        onConnect({ ...wires });
        return true;
      } },
    ],
  });
  // showModal has no close hook; drop the document listener once the dialog is gone.
  const gone = new MutationObserver(() => {
    if (!modal.el.isConnected) { document.removeEventListener('pointerup', onUp); gone.disconnect(); }
  });
  gone.observe(document.body, { childList: true });
  return modal;
}

// Adjustable bench supply: set the voltage, then switch the output on.
export function openPsuDialog({ volts, onOutputOn }) {
  let v = clampVolts(volts);
  const display = h('div.psu-lcd');
  const input = h('input.psu-volts', { type: 'number', min: PSU_RANGE[0], max: PSU_RANGE[1], step: '0.1', 'aria-label': t('psu.set') });
  const show = () => {
    display.textContent = `${v.toFixed(1)} V`;
    if (document.activeElement !== input) input.value = v.toFixed(1);
  };
  const step = (d) => h('button.btn.psu-step', { type: 'button', onclick: () => { v = clampVolts(v + d); sound.click(); show(); } }, `${d > 0 ? '+' : '−'}${Math.abs(d)} V`);
  input.addEventListener('input', () => { if (input.value !== '') { v = clampVolts(input.value); show(); } });
  input.addEventListener('change', () => { v = clampVolts(input.value); input.value = v.toFixed(1); show(); });
  show();
  return showModal({
    title: t('psu.title'),
    className: 'psu-modal',
    body: h('div',
      h('p', t('psu.body')),
      h('div.psu-front',
        display,
        h('div.psu-controls', step(-1), step(-0.1), h('label.psu-set', h('span', t('psu.set')), input), step(0.1), step(1)),
        h('p.muted.small', t('psu.limit')))),
    buttons: [
      { label: t('common.cancel') },
      { label: t('psu.on'), primary: true, onClick: () => { v = clampVolts(input.value === '' ? v : input.value); onOutputOn(v); return true; } },
    ],
  });
}
