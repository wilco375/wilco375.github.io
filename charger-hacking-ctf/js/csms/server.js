// The fictional Voltaris CSMS back-end, running entirely in the browser.
// Intentionally vulnerable: session = user UUID, chat IDOR, weak default credentials.
import { WORLD, ADMIN_USER, userById, userByName } from '../game/world.js';
import { store } from '../core/store.js';
import { getLang } from '../core/i18n.js';
import { emit } from '../core/events.js';
import { lab } from '../game/lab.js';
import { completeGoal, setFlag, finishGame } from '../game/progress.js';
import { feature } from '../game/difficulty.js';
import * as P from './pages.js';
import { SITE_CSS, LOGO_SVG, FAVICON_SVG } from './styles.js';
import { scriptSource } from './pagescripts.js';
import { FLEET, OWN_CHARGER, seedChat } from './data.js';
import { botReply } from './chatbot.js';

export const HOST = WORLD.domain;

const BASE_HEADERS = [['Server', 'nginx/1.24.0'], ['X-Powered-By', 'Express'], ['Cache-Control', 'no-store']];
const out = (status, body, type = 'text/html; charset=utf-8', extra = []) => ({ status, headers: [['Content-Type', type], ...BASE_HEADERS, ...extra], body });
const json = (status, obj, extra = []) => out(status, JSON.stringify(obj, null, 2), 'application/json; charset=utf-8', extra);
const redirect = (loc, extra = []) => ({ status: 302, headers: [['Location', loc], ...BASE_HEADERS, ['Content-Length', '0'], ...extra], body: '' });

function chats() {
  if (!store.state.browser.chats) store.update((s) => { s.browser.chats = {}; });
  return store.state.browser.chats;
}

function chatHistory(username) {
  const all = chats();
  if (!all[username]) {
    const seeded = seedChat(username, getLang());
    store.update(() => { all[username] = seeded; });
  }
  return all[username];
}

function ownStatus() {
  const st = lab.status();
  if (st === 'offline') return 'Offline';
  if (st === 'rebooting') return 'Rebooting';
  return store.state.browser.ownShutdown ? 'Unavailable' : 'Available';
}

function chargersFor(user) {
  const own = { ...OWN_CHARGER, status: ownStatus(), kw: 0 };
  if (user.role !== 'admin') return [own];
  const dis = store.state.browser.disabled;
  return FLEET.map((c) => {
    if (c.own) return own;
    if (dis.all || dis.ids.includes(c.id)) return { ...c, status: 'Disabled', kw: 0 };
    return c;
  });
}

// Standard/Quick: the session cookie is the user's UUID. Professional: an unsigned base64url JSON
// token {"uid","role","iat"}; only uid is trusted, so swapping it is enough.
const b64u = (str) => btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (str) => atob(str.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(str.length / 4) * 4, '='));

export function sessionToken(user) {
  if (!feature('jsonSession')) return user.id;
  return b64u(JSON.stringify({ uid: user.id, role: user.role, iat: Math.floor(Date.now() / 1000) }));
}

function sessionUser(value) {
  if (!feature('jsonSession')) return userById(value);
  try {
    return userById(JSON.parse(unb64u(String(value || '').trim())).uid);
  } catch {
    return null;
  }
}

const passwordOf = (u) => (feature('rootShellPassword') ? u.proPassword : u.password);

function parseBody(req) {
  const ct = (req.headers['content-type'] || '').toLowerCase();
  if (ct.includes('application/json')) {
    try { return JSON.parse(req.body || '{}'); } catch { return null; }
  }
  return Object.fromEntries(new URLSearchParams(req.body || ''));
}

// req: { method, url: URL, headers: {lowercase: value}, cookies: {name: value}, body: string }
export async function handle(req) {
  const lang = getLang();
  const path = req.url.pathname;
  const method = req.method;
  const user = sessionUser(req.cookies.session);

  setFlag('visitedSite');
  completeGoal('domain'); // reaching the server proves the domain was found (the only way in Professional)
  if (user?.role === 'admin') completeGoal('admin');

  // ---- static ----
  if (path === '/favicon.ico') return out(200, FAVICON_SVG, 'image/svg+xml');
  if (path === '/static/css/app.css') return out(200, SITE_CSS, 'text/css; charset=utf-8');
  if (path === '/static/img/logo.svg') return out(200, LOGO_SVG, 'image/svg+xml');
  if (path.startsWith('/static/js/') && scriptSource(path)) return out(200, scriptSource(path), 'application/javascript; charset=utf-8');
  if (path === '/robots.txt') return out(200, 'User-agent: *\nDisallow: /api/\nDisallow: /chat/\n', 'text/plain; charset=utf-8');

  // ---- pages ----
  if (path === '/' && method === 'GET') return redirect(user ? '/dashboard' : '/login');

  if (path === '/login') {
    if (method === 'GET') return user ? redirect('/dashboard') : out(200, P.loginPage({ lang }));
    if (method === 'POST') {
      const form = parseBody(req) || {};
      const name = String(form.username || '').trim().toLowerCase();
      const u = userByName(name);
      if (u && u.role === 'chargepoint') completeGoal('creds'); // typing the charger's username here also counts as finding it
      if (u && passwordOf(u) && String(form.password || '') === passwordOf(u)) {
        completeGoal('login');
        return redirect('/dashboard', [['Set-Cookie', `session=${sessionToken(u)}; Path=/; HttpOnly; Secure; SameSite=Lax`]]);
      }
      setFlag('triedLogin');
      const error = lang === 'nl' ? 'Ongeldige gebruikersnaam of wachtwoord.' : 'Invalid username or password.';
      return out(200, P.loginPage({ lang, error, username: form.username || '' }));
    }
  }

  if (path === '/logout') return redirect('/login', [['Set-Cookie', 'session=; Path=/; Max-Age=0']]);

  if (path === '/dashboard' && method === 'GET') {
    if (!user) return redirect('/login');
    return out(200, P.dashboardPage({ lang, user, chargers: chargersFor(user), isAdmin: user.role === 'admin', disabledAll: store.state.browser.disabled.all }));
  }

  if ((path === '/chat/' || path === '/chat') && method === 'GET') {
    if (!user) return redirect('/login');
    // IDOR: any logged-in user can open any user's chat by changing ?user=
    const name = req.url.searchParams.get('user') || user.username;
    const target = userByName(name);
    if (!target) return out(404, P.chatNotFoundPage({ lang, name }));
    if (target.username === ADMIN_USER.username) {
      setFlag('knowsAdmin');
      setFlag('idor');
    }
    return out(200, P.chatPage({ lang, chatUser: target, history: chatHistory(target.username) }));
  }

  // ---- API ----
  if (path.startsWith('/api/')) {
    if (!user) return json(401, { error: 'unauthorized' });

    if (path === '/api/me' && method === 'GET') {
      return json(200, { id: user.id, username: user.username, role: user.role, name: user.name });
    }

    if (path === '/api/chargers' && method === 'GET') {
      const list = chargersFor(user);
      return json(200, { total: user.role === 'admin' ? WORLD.platformChargers : 1, items: list.map(({ id, model, location, status, kw, firmware }) => ({ id, model, location, status, kw, firmware })) });
    }

    if (path === '/api/chat' && method === 'POST') {
      const body = parseBody(req);
      if (!body?.message) return json(400, { error: 'message required' });
      const target = userByName(body.user); // IDOR again: no check that this is the session user
      if (!target) return json(404, { error: 'unknown user' });
      const history = chatHistory(target.username);
      const prior = history.slice();
      store.update(() => { history.push({ role: 'user', text: String(body.message).slice(0, 2000), ts: Date.now() }); });
      const { stream, done } = botReply({ chatUser: target, history: prior, message: String(body.message) });
      done.then((reply) => {
        store.update(() => { history.push({ role: 'assistant', text: reply, ts: Date.now() }); });
        if (reply.includes(ADMIN_USER.username)) setFlag('knowsAdmin');
        if (reply.includes(ADMIN_USER.id)) setFlag('adminUuid');
      });
      return { status: 200, headers: [['Content-Type', 'text/plain; charset=utf-8'], ['Transfer-Encoding', 'chunked'], ...BASE_HEADERS], stream };
    }

    const single = path.match(/^\/api\/chargers\/([\w-]+)\/(reset|shutdown|enable)$/);
    if (single && method === 'POST') {
      const [, id, action] = single;
      const isOwn = id === OWN_CHARGER.id;
      if (!isOwn && user.role !== 'admin') return json(403, { error: 'forbidden' });
      if (!isOwn) return json(200, { status: 'Accepted' });
      if (lab.status() === 'offline') return json(200, { status: 'Rejected', reason: 'Charge point offline' });
      if (action === 'reset') emit('charger:reboot');
      if (action === 'shutdown') store.update((s) => { s.browser.ownShutdown = true; });
      if (action === 'enable') store.update((s) => { s.browser.ownShutdown = false; });
      return json(200, { status: 'Accepted', ocpp: action === 'reset' ? 'Reset(Soft)' : `ChangeAvailability(${action === 'shutdown' ? 'Inoperative' : 'Operative'})` });
    }

    if (path === '/api/chargers/bulk' && method === 'POST') {
      if (user.role !== 'admin') return json(403, { error: 'forbidden: admin only' });
      const body = parseBody(req) || {};
      const ids = Array.isArray(body.ids) ? body.ids : [];
      if (body.action === 'disable') {
        if (body.scope === 'all') {
          store.update((s) => { s.browser.disabled.all = true; });
          // The page's progress dialog ends the game; a hand-crafted request (DevTools "Edit and
          // resend", the only way in Professional) has no dialog, so the server ends it as well.
          setTimeout(finishGame, feature('pageOnlyBulk') ? 1500 : 6000);
          return json(202, { status: 'Accepted', action: 'ChangeAvailability(Inoperative)', queued: WORLD.platformChargers });
        }
        store.update((s) => { s.browser.disabled.ids = [...new Set([...s.browser.disabled.ids, ...ids])]; });
        setFlag('pageDisabled');
        return json(202, { status: 'Accepted', action: 'ChangeAvailability(Inoperative)', queued: ids.length });
      }
      if (body.action === 'enable') {
        store.update((s) => {
          if (body.scope === 'all') s.browser.disabled = { all: false, ids: [] };
          else s.browser.disabled.ids = s.browser.disabled.ids.filter((x) => !ids.includes(x));
        });
        return json(202, { status: 'Accepted', action: 'ChangeAvailability(Operative)', queued: body.scope === 'all' ? WORLD.platformChargers : ids.length });
      }
      if (body.action === 'reset') return json(202, { status: 'Accepted', action: 'Reset(Soft)', queued: body.scope === 'all' ? WORLD.platformChargers : ids.length });
      return json(400, { error: 'unknown action' });
    }

    return json(404, { error: 'not found' });
  }

  return out(404, P.notFoundPage({ lang, path }));
}
