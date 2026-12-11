// Simulated browser engine: URL resolution, cookie jar, request log, redirects, rendering into
// Shadow DOM documents (main frame + nested iframes) and page-script hookup.
import { store } from '../core/store.js';
import { getLang } from '../core/i18n.js';
import { handle, HOST } from '../csms/server.js';
import { PAGE_SCRIPTS } from '../csms/pagescripts.js';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
export const NEW_TAB = 'about:newtab';

// ---------- cookie jar (persisted in the store) ----------
export const jar = {
  all() { return store.state.browser.cookies; },
  forUrl(url) {
    return jar.all().filter((c) => url.hostname.endsWith(c.domain) && url.pathname.startsWith(c.path || '/') && (!c.secure || url.protocol === 'https:'));
  },
  setFromHeader(url, header) {
    const [pair, ...attrs] = header.split(';').map((s) => s.trim());
    const eq = pair.indexOf('=');
    const name = pair.slice(0, eq);
    const value = pair.slice(eq + 1);
    const c = { name, value, domain: url.hostname, path: '/', expires: 'Session', httpOnly: false, secure: false, sameSite: '' };
    let remove = false;
    for (const a of attrs) {
      const [k, v = ''] = a.split('=');
      const key = k.toLowerCase();
      if (key === 'path') c.path = v;
      else if (key === 'httponly') c.httpOnly = true;
      else if (key === 'secure') c.secure = true;
      else if (key === 'samesite') c.sameSite = v;
      else if (key === 'max-age' && Number(v) <= 0) remove = true;
      else if (key === 'expires') c.expires = v;
    }
    store.update((s) => {
      s.browser.cookies = s.browser.cookies.filter((x) => !(x.name === name && x.domain === c.domain && x.path === c.path));
      if (!remove) s.browser.cookies.push(c);
    });
  },
  update(index, patch) {
    store.update((s) => { Object.assign(s.browser.cookies[index], patch); });
  },
  remove(index) {
    store.update((s) => { s.browser.cookies.splice(index, 1); });
  },
  add(c) {
    store.update((s) => { s.browser.cookies.push({ domain: HOST, path: '/', expires: 'Session', httpOnly: false, secure: false, sameSite: '', ...c }); });
  },
  clear() {
    store.update((s) => { s.browser.cookies = []; });
  },
};

// ---------- URL helpers ----------
export function normalizeInput(text) {
  const s = text.trim();
  if (!s) return null;
  if (/^about:/i.test(s)) return s.toLowerCase();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return s;
  if (/^[^\s/]+\.[^\s/]+/.test(s) || /^localhost/i.test(s)) return `https://${s}`;
  return `search:${s}`;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const latency = () => 25 + Math.random() * 90;

export function createEngine({ host, onLocation, onLog, onLoading, onOpenTab }) {
  let seq = 0;
  const history = [];
  let index = -1;
  const main = { host, url: null, isMain: true };
  main.root = host.attachShadow({ mode: 'open' });
  wireEvents(main);

  // ---------- network ----------
  async function request({ method = 'GET', url, body = null, headers = {}, type, initiator, frame }) {
    const entry = {
      id: ++seq, method, url: url.href, type, initiator: initiator || 'Other', status: null, statusText: '',
      mainFrame: !!frame?.isMain,
      reqHeaders: [], resHeaders: [], reqBody: body, resBody: '', size: 0, time: 0, pending: true, t0: performance.now(),
    };
    onLog(entry, 'add');
    await sleep(latency());
    const done = (patch) => { Object.assign(entry, patch, { pending: false, time: Math.round(performance.now() - entry.t0) }); onLog(entry, 'update'); };

    if (url.hostname !== HOST) {
      done({ status: '(failed)', statusText: 'net::ERR_NAME_NOT_RESOLVED' });
      return { error: 'dns', url };
    }
    if (url.protocol === 'http:') {
      const loc = url.href.replace(/^http:/, 'https:');
      entry.resHeaders = [['Location', loc], ['Non-Authoritative-Reason', 'HSTS']];
      done({ status: 307, statusText: 'Internal Redirect' });
      return { status: 307, headers: [['Location', loc]], body: '' };
    }

    const cookies = jar.forUrl(url);
    const reqHeaders = [
      [':authority', url.host], [':method', method], [':path', url.pathname + url.search], [':scheme', 'https'],
      ['Accept', type === 'document' ? 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' : '*/*'],
      ['Accept-Language', getLang() === 'nl' ? 'nl-NL,nl;q=0.9,en;q=0.8' : 'en-GB,en;q=0.9'],
    ];
    if (cookies.length) reqHeaders.push(['Cookie', cookies.map((c) => `${c.name}=${c.value}`).join('; ')]);
    for (const [k, v] of Object.entries(headers)) reqHeaders.push([k, v]);
    if (frame?.url) reqHeaders.push(['Referer', frame.url.href]);
    if (method !== 'GET') reqHeaders.push(['Origin', `https://${HOST}`]);
    reqHeaders.push(['User-Agent', UA]);
    entry.reqHeaders = reqHeaders;

    const lower = Object.fromEntries(reqHeaders.map(([k, v]) => [k.toLowerCase(), v]));
    const res = await handle({ method, url, headers: lower, cookies: Object.fromEntries(cookies.map((c) => [c.name, c.value])), body });
    for (const [k, v] of res.headers) if (k.toLowerCase() === 'set-cookie') jar.setFromHeader(url, v);

    const statusText = { 200: 'OK', 202: 'Accepted', 302: 'Found', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found' }[res.status] || '';
    const dateHdr = ['Date', new Date().toUTCString()];
    if (res.stream) {
      // Streamed body: the entry stays pending until the last chunk.
      entry.resHeaders = [...res.headers, dateHdr];
      entry.status = res.status;
      entry.statusText = statusText;
      onLog(entry, 'update');
      const src = res.stream;
      let text = '';
      res.stream = {
        async *[Symbol.asyncIterator]() {
          for await (const chunk of src) { text += chunk; yield chunk; }
          done({ resBody: text, size: new TextEncoder().encode(text).length });
        },
      };
      return res;
    }
    const size = new TextEncoder().encode(res.body).length;
    entry.resHeaders = [...res.headers, ['Content-Length', String(size)], dateHdr];
    done({ status: res.status, statusText, resBody: res.body, size });
    return res;
  }

  const header = (res, name) => res.headers?.find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];

  // ---------- documents ----------
  async function loadDocument(frame, url, { method = 'GET', body = null, headers = {}, initiator } = {}) {
    if (frame.isMain) onLoading(true);
    let res;
    let cur = url;
    let m = method;
    let b = body;
    let h = headers;
    for (let hop = 0; hop < 6; hop++) {
      res = await request({ method: m, url: cur, body: b, headers: h, type: 'document', initiator: initiator || (frame.isMain ? 'Other' : 'iframe'), frame });
      const loc = header(res, 'location');
      if (res.error || !loc || res.status < 300 || res.status >= 400) break;
      cur = new URL(loc, cur);
      m = 'GET';
      b = null;
      h = {};
      initiator = 'Redirect';
    }
    frame.url = cur;
    await render(frame, res);
    if (frame.isMain) onLoading(false);
    return cur;
  }

  async function render(frame, res) {
    frame.root.replaceChildren();
    const base = document.createElement('style');
    base.textContent = ':host{display:block;height:100%;overflow:hidden;background:#fff;color:#111;font:14px system-ui,sans-serif}.sim-doc{height:100%;overflow:auto}';
    // The host is transformed (see browser.css), so position:fixed inside the page sticks to the
    // page viewport instead of the real window; this inner element does the scrolling.
    const root = document.createElement('div');
    root.className = 'sim-doc';
    frame.root.append(base, root);

    if (res.error) {
      root.append(errorPage(res.url));
      return;
    }
    const type = (header(res, 'content-type') || '').split(';')[0];
    if (type !== 'text/html') {
      const pre = document.createElement('pre');
      // The browser is in dark mode (dark page background), so raw text gets Chrome's dark-mode colours.
      pre.style.cssText = 'margin:0;padding:10px;font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;word-break:break-all;color:#e8eaed';
      pre.textContent = res.body;
      root.append(pre);
      return;
    }

    const tpl = document.createElement('template');
    tpl.innerHTML = res.body;
    const frag = tpl.content;
    const links = [...frag.querySelectorAll('link[rel="stylesheet"]')];
    const scripts = [...frag.querySelectorAll('script[src]')];
    // Strip image sources before the markup goes live, or the real browser would fetch them from
    // the game's own host; the simulated response is filled in as a data: URL below.
    const imgs = [...frag.querySelectorAll('img[src]')].map((img) => {
      const src = img.getAttribute('src');
      img.removeAttribute('src');
      return [img, src];
    });
    for (const el of [...links, ...scripts, ...frag.querySelectorAll('link[rel="icon"]')]) el.remove();
    const styleHolders = links.map(() => document.createElement('style'));
    root.append(...styleHolders, frag);

    await Promise.all([
      ...links.map(async (l, i) => {
        const r = await request({ url: new URL(l.getAttribute('href'), frame.url), type: 'stylesheet', initiator: frame.url.pathname, frame });
        if (!r.error) styleHolders[i].textContent = r.body;
      }),
      ...imgs.map(async ([img, src]) => {
        const r = await request({ url: new URL(src, frame.url), type: 'img', initiator: frame.url.pathname, frame });
        if (!r.error) img.src = `data:${header(r, 'content-type') || 'image/svg+xml'},${encodeURIComponent(r.body)}`;
      }),
      ...(frame.isMain ? [request({ url: new URL('/favicon.ico', frame.url), type: 'img', initiator: 'Other', frame })] : []),
    ]);
    for (const s of scripts) {
      const src = new URL(s.getAttribute('src'), frame.url);
      await request({ url: src, type: 'script', initiator: frame.url.pathname, frame });
      PAGE_SCRIPTS[src.pathname]?.(pageContext(frame));
    }
    for (const iframe of root.querySelectorAll('iframe[src]')) attachFrame(iframe, new URL(iframe.getAttribute('src'), frame.url));
  }

  function pageContext(frame) {
    return {
      root: frame.root,
      get url() { return frame.url; },
      lang: getLang(),
      isFrame: !frame.isMain,
      fetch: async (u, o = {}) => {
        const res = await request({ ...o, url: new URL(u, frame.url), type: 'fetch', initiator: frame.url.pathname, frame });
        if (res.error) throw new TypeError('Failed to fetch');
        return {
          status: res.status,
          ok: res.status >= 200 && res.status < 300,
          stream: res.stream || null,
          text: async () => res.body,
          json: async () => JSON.parse(res.body),
        };
      },
      navigate: (u) => navigate(new URL(u, frame.url).href),
      openTab: (u) => onOpenTab?.(new URL(u, frame.url).href),
      reload: () => (frame.isMain ? reload() : loadDocument(frame, frame.url)),
      loadFrame: (el, u) => attachFrame(el, new URL(u, frame.url)),
    };
  }

  // Replace an <iframe> by a nested shadow document of its own.
  function attachFrame(iframe, url) {
    const holder = document.createElement('div');
    holder.className = iframe.className;
    holder.style.cssText = 'position:relative;overflow:hidden;transform:translateZ(0)';
    iframe.replaceWith(holder);
    const child = { host: holder, url: null, isMain: false };
    child.root = holder.attachShadow({ mode: 'open' });
    wireEvents(child);
    loadDocument(child, url);
    return child;
  }

  function wireEvents(frame) {
    const linkOf = (e) => e.composedPath().find((n) => n.tagName === 'A' && n.hasAttribute?.('href'));
    frame.root.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0) return;
      const a = linkOf(e);
      if (!a) return;
      e.preventDefault();
      const target = new URL(a.getAttribute('href'), frame.url);
      // Ctrl/Cmd-click opens a background tab, target=_blank a foreground one.
      if (e.ctrlKey || e.metaKey) onOpenTab?.(target.href, { background: true });
      else if (a.target === '_blank') onOpenTab?.(target.href);
      else if (frame.isMain || a.target === '_top') navigate(target.href);
      else loadDocument(frame, target);
    });
    frame.root.addEventListener('auxclick', (e) => {
      const a = e.button === 1 && linkOf(e);
      if (!a) return;
      e.preventDefault();
      onOpenTab?.(new URL(a.getAttribute('href'), frame.url).href, { background: true });
    });
    frame.root.addEventListener('submit', (e) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      const form = e.target;
      const method = (form.getAttribute('method') || 'GET').toUpperCase();
      const action = new URL(form.getAttribute('action') || frame.url.href, frame.url);
      const data = new URLSearchParams(new FormData(form)).toString();
      if (method === 'GET') {
        action.search = data;
        if (frame.isMain) navigate(action.href); else loadDocument(frame, action);
      } else if (frame.isMain) {
        submitMain(action, data);
      } else {
        loadDocument(frame, action, { method, body: data, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      }
    });
  }

  function errorPage(url) {
    const nl = getLang() === 'nl';
    const div = document.createElement('div');
    div.style.cssText = 'padding:12vh 10vw;max-width:760px;color:#f1f3f4;font-family:system-ui,Segoe UI,Roboto,sans-serif';
    const host = url.hostname || url.href.replace(/^search:/, '');
    const search = url.protocol === 'search:';
    div.innerHTML = `<svg width="72" height="72" viewBox="0 0 24 24" fill="none" stroke="#9aa0a6" stroke-width="1.4"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9.5 13.5h.01M14.5 13.5h.01M9.5 17.5c1.5-1.3 3.5-1.3 5 0"/></svg>
      <h1 style="font-size:24px;font-weight:500;margin:22px 0 14px">${search ? (nl ? 'Geen internet' : 'No internet') : (nl ? 'Kan deze site niet bereiken' : 'This site can’t be reached')}</h1>
      <p style="color:#c4c7cc;line-height:1.6">${search
    ? (nl ? 'Dit labnetwerk heeft geen verbinding met internet. Alleen interne servers zijn bereikbaar.' : 'This lab network has no connection to the internet. Only internal servers can be reached.')
    : (nl ? `Het IP-adres van de server van <b>${host}</b> kan niet worden gevonden.` : `<b>${host}</b>’s server IP address could not be found.`)}</p>
      <p style="color:#c4c7cc;font-size:13px;margin-top:22px">${search ? 'ERR_INTERNET_DISCONNECTED' : 'DNS_PROBE_FINISHED_NXDOMAIN'}</p>`;
    return div;
  }

  function newTabPage() {
    const root = main.root;
    root.replaceChildren();
    const nl = getLang() === 'nl';
    const wrap = document.createElement('div');
    wrap.innerHTML = `<style>:host{display:block;height:100%;background:#202124}
      .ntp{height:100%;box-sizing:border-box;padding:48px 16px 24px;overflow:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;font-family:system-ui,Segoe UI,Roboto,sans-serif;color:#f1f3f4}
      .ntp h1{font-size:34px;font-weight:600;margin:0;letter-spacing:.02em;color:#f8f9fa}
      .ntp input{background:#35363a;color:#f8f9fa;width:min(560px,80vw);padding:13px 22px;border-radius:24px;border:1px solid #5f6368;font-size:16px;box-shadow:0 1px 6px rgba(0,0,0,.4);outline:none}
      .ntp p{color:#c4c7cc;font-size:13px;max-width:520px;text-align:center;line-height:1.6}</style>
      <div class="ntp"><h1>Lab Browser</h1><input placeholder="${nl ? 'Zoek of typ een URL' : 'Search or type a URL'}" spellcheck="false">
      <p>${nl ? 'Je zit op het geïsoleerde labnetwerk: er is geen internettoegang, alleen interne servers zijn bereikbaar.' : 'You are on the isolated lab network: there is no internet access, only internal servers can be reached.'}</p></div>`;
    root.append(wrap);
    const input = wrap.querySelector('input');
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const u = normalizeInput(input.value); if (u) navigate(u); } });
  }

  // ---------- navigation ----------
  async function go(href, opts = {}) {
    if (href === NEW_TAB || href === 'about:blank') {
      main.url = null;
      newTabPage();
      onLocation(href);
      return href;
    }
    if (href.startsWith('search:')) {
      main.url = null;
      onLocation(href.slice(7));
      main.root.replaceChildren(errorPage(new URL('search:x')));
      return href;
    }
    let url;
    try { url = new URL(href); } catch { return go(`search:${href}`); }
    onLocation(url.href);
    const final = await loadDocument(main, url, opts);
    onLocation(final.href);
    return final.href;
  }

  async function navigate(href) {
    const final = await go(href);
    history.splice(index + 1);
    history.push(final);
    index = history.length - 1;
    return final;
  }

  async function submitMain(action, data) {
    const final = await go(action.href, { method: 'POST', body: data, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    history.splice(index + 1);
    history.push(final);
    index = history.length - 1;
  }

  function reload() {
    return go(history[index] || NEW_TAB);
  }

  // DevTools "Edit and resend": replay a request as a fetch from the current page.
  async function resend({ method, url, body, headers }) {
    const res = await request({ method, url: new URL(url, main.url || `https://${HOST}/`), body: body || null, headers, type: 'fetch', initiator: 'DevTools', frame: main });
    if (res.stream) for await (const _ of res.stream) { /* drain so the log entry completes */ }
    return res;
  }

  return {
    navigate,
    reload,
    resend,
    back() { if (index > 0) { index--; go(history[index]); } },
    forward() { if (index < history.length - 1) { index++; go(history[index]); } },
    canBack: () => index > 0,
    canForward: () => index < history.length - 1,
    get url() { return main.url; },
  };
}
