// DevTools Console pane (Professional): a real JavaScript prompt for small jobs such as
// atob()/btoa() on the session cookie. Code runs in a sandboxed iframe with an opaque origin, so it
// can't reach the game's DOM, state or localStorage (no peeking at flags or spoilers).
import { h } from '../core/dom.js';
import { icon } from '../ui/icons.js';

// Runs inside the sandbox: evaluates each line at global scope and posts back the result,
// formatted roughly like Chrome does (strings quoted, objects as JSON), plus console.log output.
const SANDBOX = `<!DOCTYPE html><script>
const fmt = (v, top) => {
  if (typeof v === 'string') return top ? "'" + v + "'" : v;
  if (v === undefined) return 'undefined';
  if (typeof v === 'function' || typeof v === 'symbol' || typeof v === 'bigint') return String(v);
  if (v instanceof Error) return v.name + ': ' + v.message;
  try { return JSON.stringify(v, null, 2) ?? String(v); } catch { return String(v); }
};
const send = (msg) => parent.postMessage(msg, '*');
for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
  console[level] = (...a) => send({ kind: level === 'warn' || level === 'error' ? level : 'log', text: a.map((x) => fmt(x, false)).join(' ') });
}
addEventListener('message', (e) => {
  if (e.source !== parent) return;
  try { send({ kind: 'result', text: fmt((0, eval)(String(e.data)), true) }); }
  catch (err) { send({ kind: 'error', text: 'Uncaught ' + (err && err.name ? err.name + ': ' + err.message : String(err)) }); }
});
<\/script>`;

export function createConsole() {
  const out = h('div.dt-con-out');
  const input = h('textarea.dt-con-input', { rows: '1', spellcheck: 'false', autocomplete: 'off' });
  const frame = h('iframe.dt-con-sandbox', { sandbox: 'allow-scripts', srcdoc: SANDBOX, title: 'console sandbox', tabindex: '-1' });
  const history = [];
  let hpos = 0;

  const line = (cls, text) => {
    out.append(h(`div.dt-con-line.${cls}`, text));
    out.scrollTop = out.scrollHeight;
  };
  const clear = () => out.replaceChildren();

  window.addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow || !e.data || typeof e.data.text !== 'string') return;
    line(e.data.kind === 'result' ? 'res' : e.data.kind, e.data.text);
  });

  function run() {
    const code = input.value.trim();
    if (!code) return;
    history.push(code);
    hpos = history.length;
    input.value = '';
    fit();
    line('cmd', code);
    if (code === 'clear()' || code === 'console.clear()') { clear(); return; }
    frame.contentWindow?.postMessage(code, '*');
  }

  function fit() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
  }

  input.addEventListener('input', fit);
  input.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); run(); return; }
    if (ev.key === 'l' && ev.ctrlKey) { ev.preventDefault(); clear(); return; }
    const oneLine = !input.value.includes('\n');
    if (ev.key === 'ArrowUp' && oneLine && hpos > 0) { ev.preventDefault(); input.value = history[--hpos]; fit(); }
    if (ev.key === 'ArrowDown' && oneLine && hpos < history.length) { ev.preventDefault(); input.value = history[++hpos] ?? ''; fit(); }
  });

  const el = h('div.dt-pane.dt-console',
    h('div.dt-toolbar',
      h('button.dt-icon', { onclick: clear, 'data-i18n-title': 'dt.console.clear', html: icon('ban') })),
    h('div.dt-con-body', { onclick: (ev) => { if (!getSelection().toString() && ev.target !== input) input.focus(); } },
      out,
      h('div.dt-con-prompt', h('span.dt-con-caret', '›'), input)),
    frame);

  return { el, focus: () => setTimeout(() => input.focus(), 0) };
}
