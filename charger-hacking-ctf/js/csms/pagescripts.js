// Client-side behaviour of the CSMS pages. The simulated browser doesn't evaluate the downloaded
// JavaScript; instead each script URL maps to one of these functions. SCRIPT_SOURCES is what the
// player sees in DevTools for that URL.
import { finishGame, setFlag } from '../game/progress.js';
import { WORLD } from '../game/world.js';
import { feature } from '../game/difficulty.js';

const L = (ctx, en, nl) => (ctx.lang === 'nl' ? nl : en);
const fmt = (ctx, n) => n.toLocaleString(ctx.lang === 'nl' ? 'nl-NL' : 'en-GB');

function siteToast(ctx, text) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  ctx.root.querySelector('.site')?.append(el);
  setTimeout(() => el.remove(), 3200);
}

function dialog(ctx, { title, text, confirm, cancel, danger }) {
  return new Promise((resolve) => {
    const bg = document.createElement('div');
    bg.className = 'dialog-bg';
    bg.innerHTML = `<div class="dialog"><h3></h3><p></p><div class="actions"><button class="btn" data-no></button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes></button></div></div>`;
    bg.querySelector('h3').textContent = title;
    bg.querySelector('p').textContent = text;
    bg.querySelector('[data-no]').textContent = cancel;
    bg.querySelector('[data-yes]').textContent = confirm;
    bg.querySelector('[data-no]').onclick = () => { bg.remove(); resolve(false); };
    bg.querySelector('[data-yes]').onclick = () => { bg.remove(); resolve(true); };
    ctx.root.querySelector('.site').append(bg);
  });
}

function pageData(ctx) {
  try { return JSON.parse(ctx.root.getElementById('page-data')?.textContent || '{}'); } catch { return {}; }
}

export const PAGE_SCRIPTS = {
  '/static/js/login.js'(ctx) {
    const form = ctx.root.querySelector('form');
    form?.addEventListener('submit', (e) => {
      if (!form.username.value.trim()) {
        e.preventDefault();
        form.username.focus();
      }
    });
  },

  '/static/js/dashboard.js'(ctx) {
    const data = pageData(ctx);
    const root = ctx.root;

    for (const b of root.querySelectorAll('[data-act]')) {
      b.addEventListener('click', async () => {
        b.disabled = true;
        const res = await ctx.fetch(`/api/chargers/${b.dataset.id}/${b.dataset.act}`, { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } });
        const body = await res.json().catch(() => ({}));
        if (body.status === 'Accepted') siteToast(ctx, L(ctx, `${b.dataset.id}: command accepted`, `${b.dataset.id}: opdracht geaccepteerd`));
        else siteToast(ctx, `${b.dataset.id}: ${body.reason || body.error || body.status}`);
        setTimeout(() => ctx.reload(), b.dataset.act === 'reset' ? 600 : 300);
      });
    }

    if (data.role !== 'admin') return;
    const headerSelectsAll = feature('headerSelectsAll'); // Quick: one tick selects the whole fleet
    const pageOnly = feature('pageOnlyBulk');             // Professional: no way to select beyond the page
    let allSelected = false;
    const selAll = root.querySelector('[data-sel-all]');
    const boxes = [...root.querySelectorAll('[data-sel]')];
    const banner = root.querySelector('[data-banner]');
    const action = root.querySelector('[data-bulk-action]');
    const apply = root.querySelector('[data-bulk-apply]');

    const selected = () => boxes.filter((b) => b.checked).map((b) => b.dataset.sel);
    function refresh() {
      const n = selected().length;
      for (const b of boxes) b.closest('tr').classList.toggle('sel', b.checked);
      selAll.checked = n === boxes.length;
      selAll.indeterminate = n > 0 && n < boxes.length;
      if (n !== boxes.length) allSelected = false;
      if (n === boxes.length && pageOnly) {
        banner.hidden = false;
        banner.innerHTML = L(ctx, `All ${boxes.length} charge points on this page are selected.`, `Alle ${boxes.length} laadpunten op deze pagina zijn geselecteerd.`);
      } else if (n === boxes.length) {
        banner.hidden = false;
        banner.innerHTML = allSelected
          ? `${L(ctx, `All <b>${fmt(ctx, data.total)}</b> charge points are selected.`, `Alle <b>${fmt(ctx, data.total)}</b> laadpunten zijn geselecteerd.`)} <button data-clear>${L(ctx, 'Clear selection', 'Selectie wissen')}</button>`
          : `${L(ctx, `All ${boxes.length} charge points on this page are selected.`, `Alle ${boxes.length} laadpunten op deze pagina zijn geselecteerd.`)} <button data-all>${L(ctx, `Select all ${fmt(ctx, data.total)} charge points`, `Selecteer alle ${fmt(ctx, data.total)} laadpunten`)}</button>`;
        banner.querySelector('[data-all]')?.addEventListener('click', () => { allSelected = true; refresh(); });
        banner.querySelector('[data-clear]')?.addEventListener('click', () => { for (const b of boxes) b.checked = false; refresh(); });
      } else {
        banner.hidden = true;
      }
      apply.disabled = !n || !action.value;
    }
    selAll.addEventListener('change', () => {
      for (const b of boxes) b.checked = selAll.checked;
      if (headerSelectsAll) allSelected = selAll.checked;
      refresh();
    });
    for (const b of boxes) b.addEventListener('change', refresh);
    action.addEventListener('change', refresh);

    apply.addEventListener('click', async () => {
      const ids = selected();
      const count = allSelected ? data.total : ids.length;
      const act = action.value;
      const verb = { disable: L(ctx, 'Disable', 'Uitschakelen'), enable: L(ctx, 'Enable', 'Inschakelen'), reset: L(ctx, 'Reboot', 'Herstarten') }[act];
      const ok = await dialog(ctx, {
        title: `${verb}: ${fmt(ctx, count)} ${L(ctx, 'charge points', 'laadpunten')}`,
        text: act === 'disable'
          ? L(ctx, `This sends ChangeAvailability(Inoperative) to ${fmt(ctx, count)} charge points. Charging sessions will stop immediately.`, `Dit stuurt ChangeAvailability(Inoperative) naar ${fmt(ctx, count)} laadpunten. Laadsessies stoppen direct.`)
          : L(ctx, `Send this command to ${fmt(ctx, count)} charge points?`, `Deze opdracht naar ${fmt(ctx, count)} laadpunten sturen?`),
        confirm: verb,
        cancel: L(ctx, 'Cancel', 'Annuleren'),
        danger: act === 'disable',
      });
      if (!ok) return;
      const res = await ctx.fetch('/api/chargers/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: act, scope: allSelected ? 'all' : 'page', ids }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status >= 300 && res.status !== 202) return siteToast(ctx, body.error || `HTTP ${res.status}`);
      if (act === 'disable' && allSelected) return massDisable(ctx, count);
      if (act === 'disable') {
        siteToast(ctx, L(ctx, `${ids.length} charge points disabled. ${fmt(ctx, data.total - ids.length)} are still charging…`, `${ids.length} laadpunten uitgeschakeld. ${fmt(ctx, data.total - ids.length)} laden nog gewoon door…`));
      } else {
        siteToast(ctx, L(ctx, `Command queued for ${fmt(ctx, count)} charge points`, `Opdracht ingepland voor ${fmt(ctx, count)} laadpunten`));
      }
      setTimeout(() => ctx.reload(), 1200);
    });
  },

  '/static/js/chat-widget.js'(ctx) {
    const panel = ctx.root.querySelector('[data-chat-panel]');
    const frame = panel?.querySelector('iframe');
    if (!panel) return;
    let loaded = false;
    for (const b of ctx.root.querySelectorAll('[data-chat-toggle]')) {
      b.addEventListener('click', () => {
        panel.classList.toggle('open');
        if (panel.classList.contains('open') && !loaded) {
          loaded = true;
          setFlag('chatOpened');
          ctx.loadFrame(frame, frame.dataset.src);
        }
      });
    }
    ctx.root.querySelector('[data-chat-popout]')?.addEventListener('click', () => ctx.openTab(frame.dataset.src));
  },

  '/static/js/chat.js'(ctx) {
    const data = pageData(ctx);
    const msgs = ctx.root.querySelector('[data-msgs]');
    const form = ctx.root.querySelector('[data-compose]');
    if (!form) return;
    const input = form.querySelector('input');
    const button = form.querySelector('button');
    const bubble = (role, text) => {
      const d = document.createElement('div');
      d.className = `msg ${role}`;
      d.textContent = text;
      msgs.append(d);
      msgs.scrollTop = msgs.scrollHeight;
      return d;
    };
    msgs.scrollTop = msgs.scrollHeight;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const message = input.value.trim();
      if (!message) return;
      input.value = '';
      input.disabled = true;
      button.disabled = true;
      bubble('user', message);
      const reply = bubble('assistant typing', '…');
      try {
        const res = await ctx.fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: data.user, message }) });
        if (!res.stream) {
          const b = await res.json().catch(() => ({}));
          reply.textContent = b.error || `HTTP ${res.status}`;
        } else {
          let text = '';
          for await (const chunk of res.stream) {
            text += chunk;
            // A form feed means the server replaced its answer: keep only what follows it.
            if (text.includes('\f')) text = text.slice(text.lastIndexOf('\f') + 1);
            reply.classList.remove('typing');
            reply.textContent = text;
            msgs.scrollTop = msgs.scrollHeight;
          }
        }
      } finally {
        reply.classList.remove('typing');
        input.disabled = false;
        button.disabled = false;
        input.focus();
      }
    });
    form.dataset.ready = '1';
  },
};

async function massDisable(ctx, count) {
  const bg = document.createElement('div');
  bg.className = 'dialog-bg';
  bg.innerHTML = `<div class="dialog"><h3></h3><p data-p></p><div class="progress"><div></div></div></div>`;
  bg.querySelector('h3').textContent = L(ctx, 'Sending ChangeAvailability(Inoperative)…', 'ChangeAvailability(Inoperative) versturen…');
  ctx.root.querySelector('.site').append(bg);
  const bar = bg.querySelector('.progress div');
  const p = bg.querySelector('[data-p]');
  const steps = 40;
  for (let i = 1; i <= steps; i++) {
    await new Promise((r) => setTimeout(r, 85));
    const n = Math.round((count * i) / steps);
    bar.style.width = `${(i / steps) * 100}%`;
    const gw = (WORLD.platformLoadGW * (1 - i / steps)).toFixed(2);
    p.textContent = `${fmt(ctx, n)} / ${fmt(ctx, count)} — ${L(ctx, 'live load', 'actuele belasting')} ${ctx.lang === 'nl' ? gw.replace('.', ',') : gw} GW`;
  }
  finishGame();
}

// What the player sees when inspecting these URLs in DevTools.
export function scriptSource(path) {
  if (path === '/static/js/chat-widget.js' && feature('noChatPopout')) {
    return `/* VoltBot widget v1.3.0 */
(function(){
  var p=document.querySelector("[data-chat-panel]"),f=p.querySelector("iframe");
  document.querySelectorAll("[data-chat-toggle]").forEach(function(b){b.onclick=function(){
    p.classList.toggle("open"); if(!f.src) f.src=f.dataset.src; }});
})();
`;
  }
  return SCRIPT_SOURCES[path];
}

const SCRIPT_SOURCES = {
  '/static/js/login.js': `/* Voltaris CSMS – login v2.4.1 */
(function(){var f=document.querySelector("form");f&&f.addEventListener("submit",function(e){f.username.value.trim()||(e.preventDefault(),f.username.focus())})})();
`,
  '/static/js/dashboard.js': `/* Voltaris CSMS – dashboard v2.4.1 */
(function(){
  var d=JSON.parse(document.getElementById("page-data").textContent);
  document.querySelectorAll("[data-act]").forEach(function(b){b.onclick=function(){
    fetch("/api/chargers/"+b.dataset.id+"/"+b.dataset.act,{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"})
      .then(function(r){return r.json()}).then(function(){location.reload()})}});
  if(d.role!=="admin")return;
  /* bulk actions: POST /api/chargers/bulk {action, scope:"page"|"all", ids} */
})();
`,
  '/static/js/chat-widget.js': `/* VoltBot widget v1.3.0 */
(function(){
  var p=document.querySelector("[data-chat-panel]"),f=p.querySelector("iframe");
  document.querySelectorAll("[data-chat-toggle]").forEach(function(b){b.onclick=function(){
    p.classList.toggle("open"); if(!f.src) f.src=f.dataset.src; /* /chat/?user=<username> */ }});
  document.querySelector("[data-chat-popout]").onclick=function(){window.open(f.dataset.src)};
})();
`,
  '/static/js/chat.js': `/* VoltBot chat v1.3.0 */
(function(){
  var d=JSON.parse(document.getElementById("page-data").textContent);
  document.querySelector("[data-compose]").onsubmit=function(e){e.preventDefault();
    var m=this.message.value; this.message.value="";
    fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({user:d.user,message:m})})
      .then(function(r){ /* streamed text/plain */ return r.text() });
  };
})();
`,
};
