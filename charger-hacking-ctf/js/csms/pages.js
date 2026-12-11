// HTML documents of the fictional Voltaris CSMS portal (bilingual).
import { esc } from '../core/dom.js';
import { WORLD } from '../game/world.js';
import { feature } from '../game/difficulty.js';

const L = (lang, en, nl) => (lang === 'nl' ? nl : en);
const fmtInt = (n, lang) => n.toLocaleString(lang === 'nl' ? 'nl-NL' : 'en-GB');

function doc({ lang, title, body, scripts = [] }) {
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <title>${esc(title)}</title>
  <link rel="icon" href="/favicon.ico">
  <link rel="stylesheet" href="/static/css/app.css">
</head>
<body>
<div class="site">
${body}
</div>
${scripts.map((s) => `<script src="${s}"></script>`).join('\n')}
</body>
</html>`;
}

const CHAT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/></svg>';
const EXT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg>';
const X_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';

export function loginPage({ lang, error = null, username = '' }) {
  return doc({
    lang,
    title: 'Voltaris CSMS — Login',
    scripts: ['/static/js/login.js'],
    body: `<div class="login-shell">
  <form class="login-card" method="post" action="/login" autocomplete="off">
    <img src="/static/img/logo.svg" alt="Voltaris">
    <h1>${L(lang, 'Sign in to CSMS', 'Inloggen bij CSMS')}</h1>
    <p class="sub">${L(lang, 'Charge Station Management System', 'Beheersysteem voor laadstations')}</p>
    <label class="f" for="u">${L(lang, 'Username', 'Gebruikersnaam')}</label>
    <input class="in" id="u" name="username" value="${esc(username)}" autofocus>
    <label class="f" for="p">${L(lang, 'Password', 'Wachtwoord')}</label>
    <input class="in" id="p" name="password" type="password">
    ${error ? `<div class="err">${esc(error)}</div>` : ''}
    <button class="btn primary" type="submit">${L(lang, 'Sign in', 'Inloggen')}</button>
    <p class="note">${L(lang, 'Charge point accounts use the credentials from installation.', 'Laadpuntaccounts gebruiken de inloggegevens van de installatie.')}<br>© 2026 Voltaris Energy B.V.</p>
  </form>
</div>`,
  });
}

function topBar(lang, user) {
  const initials = user.role === 'admin' ? 'HJ' : 'CP';
  return `<header class="top">
  <img src="/static/img/logo.svg" alt="Voltaris">
  <span class="product">CSMS · OCPP 1.6J</span>
  <span class="spacer"></span>
  <span class="who"><span class="avatar">${initials}</span><span>${esc(user.username)}</span><span class="role ${user.role === 'admin' ? 'admin' : ''}">${user.role === 'admin' ? 'Administrator' : L(lang, 'Charge point', 'Laadpunt')}</span></span>
  <a class="btn sm" href="/logout">${L(lang, 'Sign out', 'Uitloggen')}</a>
</header>`;
}

function chatWidget(lang, user) {
  return `<button class="chat-fab" data-chat-toggle title="${L(lang, 'Support chat', 'Supportchat')}">${CHAT_ICON}</button>
<div class="chat-panel" data-chat-panel>
  <div class="chat-panel-head">
    <b>VoltBot · ${L(lang, 'Support', 'Support')}</b>
    ${feature('noChatPopout') ? '' : `<button data-chat-popout title="${L(lang, 'Open in new tab', 'Openen in nieuw tabblad')}">${EXT_ICON}</button>`}
    <button data-chat-toggle title="${L(lang, 'Close', 'Sluiten')}">${X_ICON}</button>
  </div>
  <iframe class="frame" data-src="/chat/?user=${encodeURIComponent(user.username)}" title="VoltBot"></iframe>
</div>`;
}

export function statusLabel(lang, s) {
  const nl = { Charging: 'Laden', Available: 'Beschikbaar', Preparing: 'Voorbereiden', SuspendedEV: 'Gepauzeerd (EV)', Finishing: 'Afronden', Faulted: 'Storing', Unavailable: 'Niet beschikbaar', Offline: 'Offline', Rebooting: 'Herstarten', Disabled: 'Uitgeschakeld' };
  return lang === 'nl' ? nl[s] || s : s;
}

export function dashboardPage({ lang, user, chargers, isAdmin, disabledAll }) {
  const rows = chargers.map((c) => {
    const actions = isAdmin
      ? `<button class="btn sm" data-act="reset" data-id="${c.id}">${L(lang, 'Reboot', 'Herstarten')}</button>`
      : `<button class="btn sm" data-act="reset" data-id="${c.id}">${L(lang, 'Reboot', 'Herstarten')}</button>
         ${c.status === 'Disabled' || c.status === 'Unavailable'
    ? `<button class="btn sm" data-act="enable" data-id="${c.id}">${L(lang, 'Enable', 'Inschakelen')}</button>`
    : `<button class="btn sm danger" data-act="shutdown" data-id="${c.id}">${L(lang, 'Shut down', 'Uitschakelen')}</button>`}`;
    return `<tr data-row="${c.id}">
      ${isAdmin ? `<td><input type="checkbox" data-sel="${c.id}"></td>` : ''}
      <td><b>${c.id}</b></td>
      <td>${esc(c.model)}</td>
      <td class="loc">${esc(c.location)}</td>
      <td><span class="st ${c.status}">${statusLabel(lang, c.status)}</span></td>
      <td>${c.kw ? `${String(c.kw).replace('.', lang === 'nl' ? ',' : '.')} kW` : '—'}</td>
      <td>${c.firmware}</td>
      <td>${actions}</td>
    </tr>`;
  }).join('');

  const adminHead = isAdmin ? `
  <div class="metrics">
    <div class="metric"><b>${fmtInt(disabledAll ? 0 : WORLD.platformChargers, lang)}</b><span>${L(lang, 'Charge points online', 'Laadpunten online')}</span></div>
    <div class="metric"><b>${disabledAll ? '0,00' : String(WORLD.platformLoadGW).replace('.', lang === 'nl' ? ',' : '.')} GW</b><span>${L(lang, 'Live charging load', 'Actuele laadbelasting')}</span></div>
    <div class="metric"><b>${fmtInt(18934, lang)}</b><span>${L(lang, 'Active sessions per hour', 'Actieve sessies per uur')}</span></div>
    <div class="metric"><b>99,97%</b><span>${L(lang, 'Platform availability', 'Platformbeschikbaarheid')}</span></div>
  </div>` : '';

  const pageData = JSON.stringify({ user: user.username, role: user.role, ids: chargers.map((c) => c.id), total: isAdmin ? WORLD.platformChargers : chargers.length });

  return doc({
    lang,
    title: 'Voltaris CSMS — Dashboard',
    scripts: ['/static/js/dashboard.js', '/static/js/chat-widget.js'],
    body: `${topBar(lang, user)}
<main class="wrap">
  <h1>${isAdmin ? L(lang, 'All charge points', 'Alle laadpunten') : L(lang, 'Your charge point', 'Jouw laadpunt')}</h1>
  <p class="sub">${isAdmin ? L(lang, 'Platform-wide overview of every connected charge point.', 'Overzicht van alle verbonden laadpunten op het platform.') : L(lang, 'This account can only manage its own charge point.', 'Dit account kan alleen het eigen laadpunt beheren.')}</p>
  ${adminHead}
  <section class="card">
    <div class="card-head">
      <h2>${L(lang, 'Charge points', 'Laadpunten')}</h2>
      ${isAdmin ? `<div class="bulk">
        <select class="in" data-bulk-action>
          <option value="">${L(lang, 'Bulk action…', 'Bulkactie…')}</option>
          <option value="disable">${L(lang, 'Disable (set Inoperative)', 'Uitschakelen (Inoperative)')}</option>
          <option value="reset">${L(lang, 'Reboot', 'Herstarten')}</option>
          <option value="enable">${L(lang, 'Enable (set Operative)', 'Inschakelen (Operative)')}</option>
        </select>
        <button class="btn primary" data-bulk-apply disabled>${L(lang, 'Apply', 'Toepassen')}</button>
      </div>` : ''}
    </div>
    <div class="banner" data-banner hidden></div>
    <div style="overflow-x:auto">
    <table>
      <thead><tr>
        ${isAdmin ? '<th><input type="checkbox" data-sel-all></th>' : ''}
        <th>ID</th><th>${L(lang, 'Model', 'Model')}</th><th>${L(lang, 'Location', 'Locatie')}</th><th>Status</th><th>${L(lang, 'Power', 'Vermogen')}</th><th>Firmware</th><th>${L(lang, 'Actions', 'Acties')}</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    </div>
    ${isAdmin ? `<div class="pager"><span>1–40 ${L(lang, 'of', 'van')} ${fmtInt(WORLD.platformChargers, lang)}</span><span>‹ 1 2 3 … ${fmtInt(15312, lang)} ›</span></div>` : ''}
  </section>
</main>
${chatWidget(lang, user)}
<script type="application/json" id="page-data">${pageData}</script>`,
  });
}

export function chatPage({ lang, chatUser, history }) {
  const msgs = history.map((m) => `<div class="msg ${m.role}">${esc(m.text)}<time>${new Date(m.ts).toLocaleString(lang === 'nl' ? 'nl-NL' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' })}</time></div>`).join('');
  const greeting = `<div class="msg assistant">${L(lang, `Hi! I'm VoltBot, the Voltaris support assistant. How can I help?`, 'Hoi! Ik ben VoltBot, de supportassistent van Voltaris. Waarmee kan ik helpen?')}</div>`;
  return doc({
    lang,
    title: `VoltBot — ${chatUser.username}`,
    scripts: ['/static/js/chat.js'],
    body: `<div class="chat full">
  <div class="chat-head">VoltBot · ${L(lang, 'conversation of', 'gesprek van')} <b>${esc(chatUser.username)}</b></div>
  <div class="msgs" data-msgs>${msgs}${history.length ? '' : greeting}</div>
  <form class="compose" data-compose autocomplete="off">
    <input class="in" name="message" placeholder="${L(lang, 'Type a message…', 'Typ een bericht…')}">
    <button class="btn primary" type="submit">${L(lang, 'Send', 'Verstuur')}</button>
  </form>
</div>
<script type="application/json" id="page-data">${JSON.stringify({ user: chatUser.username })}</script>`,
  });
}

export function chatNotFoundPage({ lang, name }) {
  return doc({
    lang,
    title: 'VoltBot',
    body: `<div class="empty"><h2>${L(lang, 'User not found', 'Gebruiker niet gevonden')}</h2><p>${L(lang, 'There is no chat for user', 'Er is geen chat voor gebruiker')} “${esc(name)}”.</p></div>`,
  });
}

export function notFoundPage({ lang, path }) {
  return doc({
    lang,
    title: '404 Not Found',
    body: `<main class="wrap"><img src="/static/img/logo.svg" alt="Voltaris" style="height:30px"><h1 style="margin-top:24px">404</h1><p class="sub">${L(lang, 'The page', 'De pagina')} <code>${esc(path)}</code> ${L(lang, 'does not exist.', 'bestaat niet.')}</p><a class="btn" href="/">${L(lang, 'Back to the dashboard', 'Terug naar het dashboard')}</a></main>`,
  });
}
