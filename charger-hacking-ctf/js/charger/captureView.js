// Packet capture view. Simple mode (default) names the devices and explains every packet in plain
// language; expert mode is the Wireshark-style packet list, detail tree and hex dump.
import { h, esc, autoScroller } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { createCapture, compileFilter } from './capture.js';
import { feature } from '../game/difficulty.js';

const ROW_CLASS = { ARP: 'c-arp', DNS: 'c-udp', DHCP: 'c-udp', NTP: 'c-udp', MDNS: 'c-udp', SSDP: 'c-udp', HTTP: 'c-tcp', TCP: 'c-tcp', 'TLSv1.2': 'c-tcp' };
const PROTO_KEY = { 'TLSv1.2': 'TLS' };
const SIMPLE_COLS = ['#', 'capture.col.time', 'capture.col.from', 'capture.col.to', 'capture.col.proto', 'capture.col.what'];
const EXPERT_COLS = ['No.', 'Time', 'Source', 'Destination', 'Protocol', 'Length', 'Info'];

export function createCaptureView({ onInspectDomain, onCount }) {
  const packets = [];
  let filter = compileFilter('');
  let selected = null;
  const expertOnly = feature('captureExpertOnly'); // Professional: no plain-language view at all
  let expert = expertOnly;

  const filterInput = h('input.ws-filter', { type: 'text', spellcheck: 'false' });
  const countEl = h('span.ws-count');
  const expertBox = h('input', { type: 'checkbox' });
  const thead = h('thead');
  const tbody = h('tbody');
  const table = h('table.ws-table', thead, tbody);
  const listWrap = h('div.ws-list', table);
  const treeEl = h('div.ws-tree');
  const hexEl = h('pre.ws-hex');
  const explainEl = h('div.ws-explain');
  const bottom = h('div.ws-bottom');
  const el = h('div.ws',
    h('div.ws-toolbar',
      h('span.ws-live', h('span.ws-dot'), h('span', { 'data-i18n': 'capture.live' })),
      filterInput,
      h('button.btn.btn-sm', { onclick: () => applyFilter(''), 'data-i18n': 'capture.clearFilter' }),
      expertOnly ? null : h('label.ws-opt', expertBox, h('span', { 'data-i18n': 'capture.expert' })),
      countEl),
    listWrap,
    bottom);
  const stick = autoScroller(listWrap);

  filterInput.addEventListener('input', () => applyFilter(filterInput.value, false));
  expertBox.addEventListener('change', () => setExpert(expertBox.checked));

  function setExpert(on) {
    expert = on;
    expertBox.checked = on;
    render();
  }

  function applyFilter(value, setInput = true) {
    if (setInput) filterInput.value = value;
    filter = compileFilter(value);
    filterInput.classList.toggle('valid', !!value && filter.valid);
    filterInput.classList.toggle('loose', !!value && !!filter.loose);
    renderList();
  }

  // Language-dependent texts, also used by the free-text filter.
  function describe(p) {
    p.desc = p.plain ? t(`cap.p.${p.plain.key}`, p.plain) : p.info;
    p.fromName = p.from ? t(`cap.n.${p.from}`) : p.src;
    p.toName = p.to ? t(`cap.n.${p.to}`) : p.dst;
    p.extra = `${p.desc} ${p.fromName} ${p.toName}`;
  }

  const visible = (p) => filter.test(p);

  function party(name, addr) {
    return h('td', h('span.ws-who', name), addr && addr !== 'Broadcast' ? h('span.ws-addr', addr) : null);
  }

  function row(p) {
    const cells = expert
      ? [String(p.no), p.time.toFixed(6), p.src, p.dst, p.proto, String(p.len), p.info].map((c) => h('td', c))
      : [h('td', String(p.no)), h('td', `${p.time.toFixed(1)} s`), party(p.fromName, p.src), party(p.toName, p.dst), h('td', p.proto), h('td', p.desc)];
    const tr = h(`tr.${ROW_CLASS[p.proto] || 'c-tcp'}${p.info.includes('[SYN') ? '.c-syn' : ''}`, { onclick: () => select(p, tr) }, cells);
    if (selected === p) tr.classList.add('sel');
    return tr;
  }

  function render() {
    table.classList.toggle('simple', !expert);
    thead.replaceChildren(h('tr', (expert ? EXPERT_COLS : SIMPLE_COLS).map((c) => h('th', c.includes('.') ? t(c) : c))));
    filterInput.placeholder = t(expert ? 'capture.filterExpert' : 'capture.filter');
    bottom.classList.toggle('simple', !expert);
    bottom.replaceChildren(...(expert ? [treeEl, hexEl] : [explainEl]));
    renderList();
    renderDetail();
  }

  function renderList() {
    for (const p of packets) describe(p);
    tbody.replaceChildren(...packets.filter(visible).map(row));
    renderCount();
    stick();
  }

  function select(p, tr) {
    selected = p;
    for (const r of tbody.querySelectorAll('tr.sel')) r.classList.remove('sel');
    tr.classList.add('sel');
    renderDetail();
    if (p.domainHit) onInspectDomain?.(p);
  }

  function renderDetail() {
    const p = selected;
    if (!p) {
      const empty = h('p.ws-empty', t('capture.empty'));
      if (expert) { treeEl.replaceChildren(empty); hexEl.textContent = ''; } else explainEl.replaceChildren(empty);
      return;
    }
    if (expert) { renderTree(p); renderHex(p, null); } else renderExplain(p);
  }

  function renderExplain(p) {
    const key = PROTO_KEY[p.proto] || p.proto;
    explainEl.replaceChildren(
      h('div.ws-ex-title', p.desc),
      h('div.ws-ex-route', h('b', p.fromName), ' → ', h('b', p.toName)),
      p.facts.length ? h('dl.ws-facts', p.facts.map(([k, v]) => [h('dt', t(`cap.f.${k}`)), h('dd', v)])) : null,
      h('p.ws-ex-about', h('b', `${key}: `), t(`cap.about.${key}`)),
      expertOnly ? null : h('button.ws-link', { onclick: () => setExpert(true) }, t('capture.showTech')));
  }

  function renderTree(p) {
    const build = (node) => {
      if (typeof node === 'string') return h('div.ws-leaf', node);
      return h('details', { open: node.open || false },
        h('summary', { onclick: () => node.range && renderHex(p, node.range) }, node.label),
        (node.children || []).map(build));
    };
    treeEl.replaceChildren(...p.tree.map(build));
  }

  function renderHex(p, range) {
    const b = p.bytes;
    let html = '';
    for (let off = 0; off < b.length; off += 16) {
      let hex = '';
      let asc = '';
      for (let i = off; i < off + 16; i++) {
        if (i < b.length) {
          const on = range && i >= range[0] && i < range[1];
          const hx = b[i].toString(16).padStart(2, '0');
          const ch = b[i] >= 32 && b[i] < 127 ? esc(String.fromCharCode(b[i])) : '.';
          hex += (on ? `<mark>${hx}</mark>` : hx) + (i % 16 === 7 ? '  ' : ' ');
          asc += on ? `<mark>${ch}</mark>` : ch;
        } else {
          hex += '   ' + (i % 16 === 7 ? ' ' : '');
        }
      }
      html += `<span class="ws-off">${off.toString(16).padStart(4, '0')}</span>  ${hex} ${asc}\n`;
    }
    hexEl.innerHTML = html;
  }

  function renderCount() {
    const shown = tbody.childElementCount;
    countEl.textContent = t('capture.count', { shown, total: packets.length });
    onCount?.(packets.length);
  }

  const cap = createCapture((p) => {
    packets.push(p);
    describe(p);
    if (visible(p)) {
      tbody.append(row(p));
      stick();
    }
    renderCount();
  });

  render();

  return {
    el,
    setOnline: cap.setOnline,
    refresh: render,
  };
}
