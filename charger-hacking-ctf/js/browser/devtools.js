// DevTools panel: Network log, Cookies editor and (Professional) a Console.
import { h } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { store } from '../core/store.js';
import { icon } from '../ui/icons.js';
import { showContextMenu, copyText } from '../ui/contextmenu.js';
import { showModal } from '../ui/modal.js';
import { jar } from './engine.js';
import { WORLD } from '../game/world.js';
import { feature } from '../game/difficulty.js';
import { createConsole } from './console.js';

const TYPE_LABEL = { document: 'document', stylesheet: 'stylesheet', script: 'script', fetch: 'fetch', img: 'svg+xml' };
const TYPE_GROUP = { all: null, fetch: ['fetch'], doc: ['document'], css: ['stylesheet'], js: ['script'], img: ['img'] };

function entryName(e) {
  try {
    const u = new URL(e.url);
    const segs = u.pathname.split('/').filter(Boolean);
    const last = segs.length ? segs[segs.length - 1] + (u.pathname.endsWith('/') ? '/' : '') : '';
    return last + u.search || u.host;
  } catch {
    return e.url;
  }
}

function fmtSize(n) {
  if (!n) return '0 B';
  return n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} kB`;
}

export function createDevtools({ onClose, onOpenTab, onResend }) {
  const entries = [];
  let selected = null;
  let preserve = false;
  let typeFilter = 'doc';
  let textFilter = '';
  let detailTab = 'headers';
  let pane = 'network';

  // ----- Network -----
  const preserveBox = h('input', { type: 'checkbox' });
  preserveBox.addEventListener('change', () => { preserve = preserveBox.checked; });
  const filterInput = h('input.dt-filter', { type: 'text', 'data-i18n-placeholder': 'dt.filter', spellcheck: 'false' });
  filterInput.addEventListener('input', () => { textFilter = filterInput.value.toLowerCase(); renderList(); });
  const typeBtns = Object.keys(TYPE_GROUP).map((k) => h('button.dt-chip', { dataset: { type: k }, onclick: () => { typeFilter = k; renderList(); } }, t(`dt.type.${k}`)));
  const tbody = h('tbody');
  const listEl = h('div.dt-list', h('table.dt-table',
    h('thead', h('tr', ['dt.col.name', 'dt.col.status', 'dt.col.method', 'dt.col.type', 'dt.col.initiator', 'dt.col.size', 'dt.col.time'].map((k) => h('th', { 'data-i18n': k })))),
    tbody));
  listEl.addEventListener('contextmenu', (ev) => showContextMenu(ev, [{ label: t('dt.clear'), onclick: clearLog }]));
  const detail = h('div.dt-detail');
  const summary = h('div.dt-summary');
  const netPane = h('div.dt-pane.dt-network',
    h('div.dt-toolbar',
      h('button.dt-icon', { onclick: clearLog, 'data-i18n-title': 'dt.clear', html: icon('ban') }),
      h('label.dt-check', preserveBox, h('span', { 'data-i18n': 'dt.preserve' })),
      filterInput,
      h('div.dt-chips', typeBtns)),
    h('div.dt-split', listEl, detail),
    summary);

  // ----- Cookies -----
  const cookieBody = h('tbody');
  const cookiePreview = h('div.dt-cookie-preview');
  let selCookie = -1;
  // Origin of the page this tab currently shows: the sidebar lists only that one, and only its cookies are shown.
  let currentOrigin = null;
  const originList = h('div.dt-app-origins');
  const cookiePane = h('div.dt-pane.dt-cookies',
    h('div.dt-app',
      h('div.dt-app-side',
        h('div.dt-app-section', { 'data-i18n': 'dt.storage' }),
        h('div.dt-app-item', h('span', { html: icon('globe') }), h('span', { 'data-i18n': 'dt.tab.cookies' })),
        originList),
      h('div.dt-app-main',
        h('div.dt-toolbar',
          h('button.dt-icon', { onclick: () => renderCookies(), 'data-i18n-title': 'dt.refresh', html: icon('refresh') }),
          h('button.dt-icon', { onclick: clearCookies, 'data-i18n-title': 'dt.clearAll', html: icon('ban') }),
          h('button.dt-icon', { onclick: () => deleteCookie(selCookie), 'data-i18n-title': 'dt.deleteSel', html: icon('x') }),
          h('button.dt-icon', { onclick: addCookie, 'data-i18n-title': 'dt.add', html: icon('plus') }),
          h('span.dt-hint', { 'data-i18n': 'dt.editHint' })),
        h('div.dt-list', { oncontextmenu: (ev) => showContextMenu(ev, cookieMenuCommon()) }, h('table.dt-table.dt-cookie-table',
          h('thead', h('tr', ['Name', 'Value', 'Domain', 'Path', 'Expires / Max-Age', 'Size', 'HttpOnly', 'Secure', 'SameSite'].map((c) => h('th', c)))),
          cookieBody)),
        cookiePreview)));

  const tabBtns = {
    network: h('button.dt-tab', { onclick: () => show('network'), 'data-i18n': 'dt.tab.network' }),
    cookies: h('button.dt-tab', { onclick: () => show('cookies'), 'data-i18n': 'dt.tab.cookies' }),
    console: h('button.dt-tab', { onclick: () => show('console'), 'data-i18n': 'dt.tab.console' }),
  };
  const con = createConsole();
  // Only Professional has a Console; the mode can still change before the game starts.
  const syncConsole = () => {
    const on = feature('devConsole');
    tabBtns.console.hidden = !on;
    if (!on && pane === 'console') show('network');
  };
  const el = h('div.devtools',
    h('div.dt-tabs',
      tabBtns.network,
      tabBtns.cookies,
      tabBtns.console,
      h('span.dt-spacer'),
      h('button.dt-icon', { onclick: onClose, html: icon('x') })),
    netPane,
    cookiePane,
    con.el);

  function show(p) {
    pane = p;
    for (const [k, b] of Object.entries(tabBtns)) b.classList.toggle('active', k === p);
    netPane.classList.toggle('active', p === 'network');
    cookiePane.classList.toggle('active', p === 'cookies');
    con.el.classList.toggle('active', p === 'console');
    if (p === 'cookies') renderCookies();
    if (p === 'console') con.focus();
  }

  function clearLog() {
    entries.length = 0;
    selected = null;
    renderList();
    renderDetail();
  }

  function matches(e) {
    const g = TYPE_GROUP[typeFilter];
    if (g && !g.includes(e.type)) return false;
    return !textFilter || e.url.toLowerCase().includes(textFilter);
  }

  function rowFor(e) {
    const failed = e.status === '(failed)' || (typeof e.status === 'number' && e.status >= 400);
    const pick = () => { selected = e; renderList(); renderDetail(); };
    const tr = h(`tr${failed ? '.fail' : ''}${selected === e ? '.sel' : ''}`, {
      onclick: pick,
      oncontextmenu: (ev) => {
        pick();
        showContextMenu(ev, [
          { label: t('dt.m.openTab'), onclick: () => onOpenTab?.(e.url), disabled: e.method !== 'GET' },
          { label: t('dt.m.resend'), onclick: () => editAndResend(e), disabled: e.type !== 'fetch' },
          'sep',
          { label: t('dt.m.copyUrl'), onclick: () => copyText(e.url) },
          { label: t('dt.m.copyResponse'), onclick: () => copyText(e.resBody), disabled: !e.resBody },
          'sep',
          { label: t('dt.clear'), onclick: clearLog },
        ]);
      },
    },
      h('td.dt-name', { title: e.url }, entryName(e)),
      h('td', e.pending && !e.status ? '(pending)' : String(e.status)),
      h('td', e.method),
      h('td', TYPE_LABEL[e.type] || e.type),
      h('td.dt-muted', e.initiator),
      h('td', e.pending ? '' : fmtSize(e.size)),
      h('td', e.pending ? 'Pending' : `${e.time} ms`));
    return tr;
  }

  function renderList() {
    for (const b of typeBtns) b.classList.toggle('active', b.dataset.type === typeFilter);
    const vis = entries.filter(matches);
    tbody.replaceChildren(...vis.map(rowFor));
    const total = entries.reduce((s, e) => s + (e.size || 0), 0);
    summary.textContent = t('dt.summary', { n: vis.length, total: entries.length, size: fmtSize(total) });
    netPane.classList.toggle('has-detail', !!selected);
  }

  function kv(pairs) {
    return h('div.dt-kv', pairs.map(([k, v]) => h('div.dt-kv-row', h('span.dt-k', `${k}:`), h('span.dt-v', String(v)))));
  }

  function renderDetail() {
    if (!selected) { detail.replaceChildren(); return; }
    const e = selected;
    const tabs = ['headers', 'payload', 'response', 'cookies'];
    if (!e.reqBody && detailTab === 'payload') detailTab = 'headers';
    const head = h('div.dt-detail-tabs',
      h('button.dt-icon', { onclick: () => { selected = null; renderList(); renderDetail(); }, html: icon('x') }),
      tabs.filter((tb) => tb !== 'payload' || e.reqBody).map((tb) => h(`button.dt-tab${detailTab === tb ? '.active' : ''}`, { onclick: () => { detailTab = tb; renderDetail(); } }, t(`dt.d.${tb}`))));
    let body;
    if (detailTab === 'headers') {
      body = h('div.dt-detail-body',
        h('details', { open: true }, h('summary', t('dt.general')), kv([
          ['Request URL', e.url], ['Request Method', e.method], ['Status Code', `${e.status} ${e.statusText}`],
          ['Remote Address', e.status === '(failed)' ? '—' : `${WORLD.serverIp}:443`], ['Referrer Policy', 'strict-origin-when-cross-origin']])),
        h('details', { open: true }, h('summary', t('dt.resHeaders')), kv(e.resHeaders)),
        h('details', { open: true }, h('summary', t('dt.reqHeaders')), kv(e.reqHeaders)));
    } else if (detailTab === 'payload') {
      let pretty = e.reqBody;
      let pairs = null;
      try { pretty = JSON.stringify(JSON.parse(e.reqBody), null, 2); } catch { pairs = [...new URLSearchParams(e.reqBody)]; }
      body = h('div.dt-detail-body', pairs ? h('details', { open: true }, h('summary', 'Form Data'), kv(pairs)) : h('pre.dt-pre', pretty));
    } else if (detailTab === 'response') {
      body = h('div.dt-detail-body', h('pre.dt-pre', e.pending ? '' : e.resBody || t('dt.noResponse')));
    } else {
      const sent = (e.reqHeaders.find(([k]) => k === 'Cookie')?.[1] || '').split(';').map((s) => s.trim()).filter(Boolean).map((s) => s.split('='));
      const setc = e.resHeaders.filter(([k]) => k.toLowerCase() === 'set-cookie').map(([, v]) => v);
      body = h('div.dt-detail-body',
        h('details', { open: true }, h('summary', t('dt.reqCookies')), sent.length ? kv(sent.map(([k, ...v]) => [k, v.join('=')])) : h('p.dt-muted', '—')),
        h('details', { open: true }, h('summary', t('dt.resCookies')), setc.length ? h('div', setc.map((c) => h('pre.dt-pre', c))) : h('p.dt-muted', '—')));
    }
    detail.replaceChildren(head, body);
  }

  // ----- edit and resend (like Firefox's) -----
  function editAndResend(e) {
    const method = h('input.dt-rs-method', { value: e.method, spellcheck: 'false' });
    const url = h('input.dt-rs-url', { value: e.url, spellcheck: 'false' });
    const ct = e.reqHeaders.find(([k]) => k.toLowerCase() === 'content-type')?.[1] || '';
    const type = h('input.dt-rs-url', { value: ct, spellcheck: 'false' });
    const body = h('textarea.dt-rs-body', { spellcheck: 'false', rows: '8' });
    body.value = e.reqBody || '';
    showModal({
      title: t('dt.resend.title'),
      className: 'dt-resend-modal',
      body: h('div.dt-rs',
        h('div.dt-rs-row', method, url),
        h('label', 'Content-Type'), type,
        h('label', t('dt.resend.body')), body),
      buttons: [
        { label: t('common.cancel') },
        {
          label: t('dt.resend.send'),
          primary: true,
          onClick: () => {
            const headers = type.value.trim() ? { 'Content-Type': type.value.trim() } : {};
            const m = method.value.trim().toUpperCase() || 'GET';
            onResend?.({ method: m, url: url.value.trim(), body: m === 'GET' ? null : body.value, headers });
            typeFilter = 'fetch';
            renderList();
          },
        },
      ],
    });
    setTimeout(() => body.focus(), 50);
  }

  // ----- cookie editing -----
  let editing = false;
  let shownCookies = '';

  function startEdit(td, index, field) {
    if (editing) return;
    editing = true;
    const input = h('input.dt-edit', { value: jar.all()[index][field], spellcheck: 'false' });
    td.replaceChildren(input);
    input.focus();
    input.select();
    let done = false;
    const commit = (save) => {
      if (done) return;
      done = true;
      editing = false;
      if (save) jar.update(index, { [field]: input.value.trim() });
      renderCookies();
    };
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') commit(true);
      if (ev.key === 'Escape') commit(false);
      ev.stopPropagation();
    });
    input.addEventListener('blur', () => commit(true));
  }

  function selectCookie(i) {
    selCookie = i;
    [...cookieBody.children].forEach((tr) => tr.classList.toggle('sel', Number(tr.dataset.idx) === i));
    renderCookiePreview();
  }

  function cookieMenuCommon() {
    return [
      { label: t('dt.add'), onclick: addCookie },
      { label: t('dt.clearAll'), onclick: clearCookies, disabled: !jar.all().length },
      { label: t('dt.refresh'), onclick: renderCookies },
    ];
  }

  function renderCookies() {
    const list = jar.all();
    shownCookies = JSON.stringify(list);
    const host = currentOrigin ? new URL(currentOrigin).hostname : null;
    const shown = (c) => !!host && host.endsWith(c.domain);
    originList.replaceChildren(...(currentOrigin ? [h('div.dt-app-item.sub.active', currentOrigin)] : []));
    const rows = list.map((c, i) => {
      if (!shown(c)) return null;
      const name = h('td.dt-edit-cell', { ondblclick: () => startEdit(name, i, 'name') }, c.name);
      const value = h('td.dt-edit-cell.dt-value', { ondblclick: () => startEdit(value, i, 'value') }, c.value);
      return h(`tr${i === selCookie ? '.sel' : ''}`, {
        dataset: { idx: i },
        onclick: () => selectCookie(i),
        oncontextmenu: (ev) => {
          selectCookie(i);
          showContextMenu(ev, [
            { label: t('dt.m.editName'), onclick: () => startEdit(name, i, 'name') },
            { label: t('dt.m.editValue'), onclick: () => startEdit(value, i, 'value') },
            { label: t('dt.m.copyValue'), onclick: () => copyText(c.value) },
            { label: t('dt.m.delete'), onclick: () => deleteCookie(i) },
            'sep',
            ...cookieMenuCommon(),
          ]);
        },
      },
      name, value, h('td', c.domain), h('td', c.path), h('td', c.expires), h('td', String(c.name.length + c.value.length)),
      h('td', c.httpOnly ? '✓' : ''), h('td', c.secure ? '✓' : ''), h('td', c.sameSite));
    }).filter(Boolean);
    cookieBody.replaceChildren(...rows);
    if (!rows.length) cookieBody.append(h('tr', h('td.dt-muted', { colspan: '9' }, t('dt.noCookies'))));
    renderCookiePreview();
  }

  function renderCookiePreview() {
    const c = jar.all()[selCookie];
    cookiePreview.replaceChildren(c ? h('div', h('span.dt-k', t('dt.cookieValue')), h('code', c.value)) : h('span.dt-muted', t('dt.selectCookie')));
  }

  function addCookie() {
    if (!currentOrigin) return;
    jar.add({ name: 'name', value: 'value', domain: new URL(currentOrigin).hostname });
    selCookie = jar.all().length - 1;
    renderCookies();
  }

  function deleteCookie(i) {
    if (i < 0 || i >= jar.all().length) return;
    jar.remove(i);
    selCookie = -1;
    renderCookies();
  }

  function clearCookies() {
    jar.clear();
    selCookie = -1;
    renderCookies();
  }

  // Re-render only when the cookies really changed, so unrelated updates don't disturb clicks.
  store.subscribe(() => { if (pane === 'cookies' && !editing && JSON.stringify(jar.all()) !== shownCookies) renderCookies(); });
  show('network');
  syncConsole();
  renderList();

  return {
    el,
    show,
    log(entry, kind) {
      if (kind === 'add') {
        const navigation = entry.type === 'document' && entry.initiator === 'Other';
        if (navigation && !preserve) { entries.length = 0; selected = null; renderDetail(); }
        entries.push(entry);
        if (entry.initiator === 'DevTools') { selected = entry; detailTab = 'response'; }
        if (entry.type === 'document' && entry.mainFrame) {
          try {
            const origin = new URL(entry.url).origin;
            if (origin !== currentOrigin) { currentOrigin = origin; selCookie = -1; }
          } catch { /* non-http URL */ }
        }
        if (pane === 'cookies') renderCookies();
      }
      renderList();
      if (entry === selected) renderDetail();
    },
    refresh() { syncConsole(); renderList(); renderDetail(); if (pane === 'cookies') renderCookies(); for (const b of typeBtns) b.textContent = t(`dt.type.${b.dataset.type}`); },
  };
}
