// Static assets of the fictional CSMS website, served by the virtual server.

export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 40"><rect x="2" y="4" width="32" height="32" rx="9" fill="#0f766e"/><path d="M20 9 11 23h6l-2 9 9-14h-6z" fill="#fde68a"/><text x="44" y="27" font-family="Segoe UI,Helvetica,Arial,sans-serif" font-size="20" font-weight="700" fill="#0f172a" letter-spacing="1">VOLTARIS</text></svg>`;

export const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#0f766e"/><path d="M18 5 9 18h6l-2 9 9-14h-6z" fill="#fde68a"/></svg>`;

export const SITE_CSS = `
:host { all: initial; display: block; height: 100%; }
* { box-sizing: border-box; }
.site { font: 14px/1.5 "Segoe UI", system-ui, -apple-system, Helvetica, Arial, sans-serif; color: #0f172a; background: #f1f5f9; min-height: 100%; display: flex; flex-direction: column; }
.site > * { flex: none; }
.site > .login-shell, .site > .chat { flex: 1; }
a { color: #0f766e; }
button, input, select { font: inherit; }
.top { display: flex; align-items: center; gap: 16px; padding: 10px 24px; background: #fff; border-bottom: 1px solid #e2e8f0; position: sticky; top: 0; z-index: 2; }
.top img { height: 30px; }
.top .product { color: #64748b; font-size: 13px; border-left: 1px solid #e2e8f0; padding-left: 14px; }
.top .spacer { flex: 1; }
.top .who { display: flex; align-items: center; gap: 10px; color: #334155; }
.avatar { width: 30px; height: 30px; border-radius: 50%; background: #ccfbf1; color: #0f766e; display: grid; place-items: center; font-weight: 700; font-size: 13px; }
.role { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; padding: 2px 8px; border-radius: 99px; background: #e2e8f0; color: #475569; }
.role.admin { background: #fee2e2; color: #b91c1c; }
.btn { border: 1px solid #cbd5e1; background: #fff; color: #0f172a; padding: 6px 12px; border-radius: 8px; cursor: pointer; }
.btn:hover { background: #f8fafc; }
.btn.primary { background: #0f766e; border-color: #0f766e; color: #fff; }
.btn.primary:hover { background: #115e59; }
.btn.danger { color: #b91c1c; border-color: #fecaca; }
.btn.danger:hover { background: #fef2f2; }
.btn:disabled { opacity: .5; cursor: not-allowed; }
.btn.sm { padding: 3px 9px; font-size: 12.5px; }
.wrap { max-width: 1180px; margin: 0 auto; padding: 24px; }
h1 { font-size: 22px; margin: 0 0 4px; }
.sub { color: #64748b; margin: 0 0 20px; }
.login-shell { min-height: 100%; display: grid; place-items: center; padding: 40px 16px; background: radial-gradient(1200px 600px at 10% 0%, #ccfbf1 0, transparent 60%), radial-gradient(900px 500px at 100% 100%, #fef3c7 0, transparent 55%), #f8fafc; }
.login-card { width: 380px; max-width: 100%; background: #fff; border-radius: 16px; box-shadow: 0 10px 40px rgba(15,23,42,.12); padding: 32px; }
.login-card img { height: 36px; margin-bottom: 18px; }
.login-card h1 { font-size: 20px; }
label.f { display: block; margin: 14px 0 6px; font-weight: 600; font-size: 13px; color: #334155; }
input.in, select.in { width: 100%; padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; color: #0f172a; }
input.in:focus { outline: 2px solid #99f6e4; border-color: #0f766e; }
.login-card .btn.primary { width: 100%; margin-top: 20px; padding: 10px; }
.err { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; padding: 8px 12px; border-radius: 8px; margin-top: 14px; font-size: 13px; }
.note { color: #94a3b8; font-size: 12px; margin-top: 18px; text-align: center; }
.metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 14px; margin-bottom: 20px; }
.metric { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; }
.metric b { display: block; font-size: 22px; }
.metric span { color: #64748b; font-size: 12.5px; }
.card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; }
.card-head { display: flex; align-items: center; gap: 12px; padding: 12px 16px; border-bottom: 1px solid #e2e8f0; flex-wrap: wrap; }
.card-head h2 { font-size: 15px; margin: 0; flex: 1; }
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 9px 14px; border-bottom: 1px solid #f1f5f9; white-space: nowrap; }
th { font-size: 12px; color: #64748b; font-weight: 600; background: #f8fafc; }
tr.sel td { background: #f0fdfa; }
td.loc { white-space: normal; color: #475569; }
.st { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; padding: 2px 9px; border-radius: 99px; background: #f1f5f9; }
.st::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.st.Charging { color: #1d4ed8; background: #dbeafe; }
.st.Available { color: #15803d; background: #dcfce7; }
.st.Faulted, .st.Offline { color: #b91c1c; background: #fee2e2; }
.st.Unavailable, .st.Disabled { color: #475569; background: #e2e8f0; }
.st.Preparing, .st.SuspendedEV, .st.Finishing, .st.Rebooting { color: #b45309; background: #fef3c7; }
.banner { background: #fffbeb; border-bottom: 1px solid #fde68a; padding: 9px 16px; font-size: 13px; text-align: center; }
.banner button { background: none; border: 0; color: #0f766e; font-weight: 600; cursor: pointer; text-decoration: underline; }
.bulk { display: flex; gap: 8px; align-items: center; }
.bulk select { width: auto; }
.pager { display: flex; justify-content: space-between; padding: 10px 16px; color: #64748b; font-size: 12.5px; }
.toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); background: #0f172a; color: #fff; padding: 9px 16px; border-radius: 8px; font-size: 13px; z-index: 50; box-shadow: 0 8px 24px rgba(0,0,0,.2); }
.dialog-bg { position: fixed; inset: 0; background: rgba(15,23,42,.45); display: grid; place-items: center; z-index: 40; }
.dialog { background: #fff; border-radius: 14px; padding: 22px; width: 420px; max-width: 92%; box-shadow: 0 20px 50px rgba(0,0,0,.25); }
.dialog h3 { margin: 0 0 8px; }
.dialog .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }
.progress { height: 8px; background: #e2e8f0; border-radius: 99px; overflow: hidden; margin-top: 12px; }
.progress div { height: 100%; width: 0; background: #b91c1c; transition: width .2s linear; }
.chat-fab { position: fixed; right: 22px; bottom: 22px; width: 54px; height: 54px; border-radius: 50%; border: 0; background: #0f766e; color: #fff; box-shadow: 0 8px 22px rgba(15,118,110,.4); cursor: pointer; display: grid; place-items: center; z-index: 20; }
.chat-fab svg { width: 26px; height: 26px; }
.chat-panel { position: fixed; right: 22px; bottom: 88px; width: 360px; height: 480px; max-height: calc(100% - 110px); background: #fff; border-radius: 14px; box-shadow: 0 16px 40px rgba(15,23,42,.25); display: none; flex-direction: column; overflow: hidden; z-index: 20; border: 1px solid #e2e8f0; }
.chat-panel.open { display: flex; }
.chat-panel-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: #0f766e; color: #fff; }
.chat-panel-head b { flex: 1; }
.chat-panel-head button { background: none; border: 0; color: #fff; cursor: pointer; opacity: .85; padding: 4px; display: grid; }
.chat-panel-head button:hover { opacity: 1; }
.chat-panel-head svg { width: 18px; height: 18px; }
.chat-panel .frame { flex: 1; min-height: 0; }
.chat { display: flex; flex-direction: column; height: 100%; background: #f8fafc; }
.site:has(> .chat) { height: 100%; }
.chat.full { width: 100%; max-width: 760px; margin: 0 auto; min-height: 0; border-left: 1px solid #e2e8f0; border-right: 1px solid #e2e8f0; }
.chat-head { padding: 10px 14px; background: #fff; border-bottom: 1px solid #e2e8f0; font-size: 12.5px; color: #64748b; }
.chat-head b { color: #0f172a; }
.msgs { flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
.msg { max-width: 85%; padding: 8px 12px; border-radius: 12px; white-space: pre-wrap; word-wrap: break-word; }
.msg.assistant { background: #fff; border: 1px solid #e2e8f0; align-self: flex-start; border-bottom-left-radius: 4px; }
.msg.user { background: #0f766e; color: #fff; align-self: flex-end; border-bottom-right-radius: 4px; }
.msg time { display: block; font-size: 10.5px; opacity: .6; margin-top: 2px; }
.msg.typing { color: #64748b; font-style: italic; }
.day { align-self: center; font-size: 11px; color: #94a3b8; }
.compose { display: flex; gap: 8px; padding: 10px; border-top: 1px solid #e2e8f0; background: #fff; }
.compose input { flex: 1; }
.empty { text-align: center; color: #64748b; padding: 60px 20px; }
pre.raw { margin: 0; padding: 10px; font: 13px/1.5 ui-monospace, Menlo, Consolas, monospace; white-space: pre-wrap; color: #111; background: #fff; min-height: 100%; }
.err-page { padding: 80px 40px; max-width: 640px; color: #202124; font-family: system-ui, sans-serif; }
`;
