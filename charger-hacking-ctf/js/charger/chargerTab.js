// Charger tab: 3D lab, action panel, network capture and serial console.
import { h } from '../core/dom.js';
import { store } from '../core/store.js';
import { t, onLangChange, applyI18n } from '../core/i18n.js';
import { on } from '../core/events.js';
import { sound } from '../core/sound.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { showModal } from '../ui/modal.js';
import { completeGoal, setFlag } from '../game/progress.js';
import { lab } from '../game/lab.js';
import { createCaptureView } from './captureView.js';
import { createSerial } from './uart.js';

export function mountCharger(root) {
  let scene = null;
  let visible = false;

  // ----- 3D viewport -----
  const sceneHost = h('div.scene-host');
  const tooltip = h('div.scene-tip');
  const loading = h('div.scene-loading', h('div.spinner'), h('span', { 'data-i18n': 'charger.loading3d' }));
  const viewBtns = ['overview', 'inside', 'bench'].map((v) => h('button', { dataset: { view: v }, onclick: () => setView(v) }, h('span', { 'data-i18n': `charger.view.${v}` })));
  const viewport = h('div.viewport', sceneHost, loading, tooltip, h('div.view-switch', viewBtns));

  // ----- actions panel -----
  const actions = h('div.actions-list');
  const statusList = h('dl.status-list');
  const panel = h('aside.actions-panel',
    h('h3', h('span', { html: icon('bolt') }), h('span', { 'data-i18n': 'charger.actions' })),
    actions,
    h('h4', { 'data-i18n': 'charger.status' }),
    statusList,
    h('p.muted.small', { 'data-i18n': 'charger.tip' }));

  // ----- dock: capture + serial -----
  const capBadge = h('span.badge-count', '0');
  const capture = createCaptureView({
    onInspectDomain: () => completeGoal('domain'),
    onCount: (n) => { capBadge.textContent = n; },
  });
  const serial = createSerial({
    onCreds: () => completeGoal('creds'),
    onMissedBoot: () => setFlag('missedBoot', true),
    onBootStart: (uartConnected) => { if (uartConnected) setFlag('missedBoot', false); },
  });
  const dockTabs = {
    capture: h('button.dock-tab', { onclick: () => dockShow('capture') }, h('span', { html: icon('network') }), h('span', { 'data-i18n': 'charger.capture' }), capBadge),
    serial: h('button.dock-tab', { onclick: () => dockShow('serial') }, h('span', { html: icon('terminal') }), h('span', { 'data-i18n': 'charger.serial' })),
  };
  const dockBody = { capture: h('div.dock-pane', capture.el), serial: h('div.dock-pane', serial.el) };
  const grip = h('div.dock-grip');
  const dock = h('section.dock',
    grip,
    h('div.dock-tabs', Object.values(dockTabs), h('button.icon-btn.dock-toggle', { onclick: () => dock.classList.toggle('collapsed'), html: icon('expand') })),
    h('div.dock-body', Object.values(dockBody)));

  root.append(h('div.charger-page', viewport, panel, dock));
  dockShow('capture');

  // Drag to resize the dock.
  grip.addEventListener('pointerdown', (e) => {
    const startY = e.clientY;
    const startH = dock.getBoundingClientRect().height;
    grip.setPointerCapture(e.pointerId);
    const move = (ev) => {
      dock.style.height = `${Math.min(window.innerHeight * 0.75, Math.max(140, startH + startY - ev.clientY))}px`;
      scene?.resize();
    };
    const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
  });

  function dockShow(id) {
    for (const [k, b] of Object.entries(dockTabs)) b.classList.toggle('active', k === id);
    for (const [k, p] of Object.entries(dockBody)) p.classList.toggle('active', k === id);
    dock.classList.remove('collapsed');
    if (id === 'serial') serial.focus();
  }

  // ----- state handling -----
  const c = () => store.state.charger;
  const online = () => c().mains && !c().pcbExtracted;

  function sceneState() {
    const ch = c();
    return {
      mains: ch.mains,
      coverOpen: ch.coverOpen,
      pcbExtracted: ch.pcbExtracted,
      uart: ch.uart,
      psu: ch.psu,
      pcbRunning: (ch.pcbExtracted && ch.psu) || (online() && !lab.rebooting),
      chargerOnline: online() && !lab.rebooting,
      rebooting: lab.rebooting && online(),
    };
  }

  function sync() {
    capture.setOnline(online() && !lab.rebooting);
    scene?.update(sceneState());
    renderPanel();
  }

  function set(patch) {
    store.update((s) => Object.assign(s.charger, patch));
    sync();
  }

  function setView(v) {
    for (const b of viewBtns) b.classList.toggle('active', b.dataset.view === v);
    scene?.setView(v);
  }

  function shock() {
    sound.shock();
    scene?.flashShock();
    document.body.classList.add('shake');
    setTimeout(() => document.body.classList.remove('shake'), 600);
    store.update((s) => { s.shocks += 1; });
    showModal({ icon: '⚡', title: t('shock.title'), body: t('shock.body'), className: 'shock-modal', buttons: [{ label: t('shock.ok'), primary: true }] });
  }

  const act = {
    mains() {
      sound.clunk();
      set({ mains: !c().mains });
      toast(c().mains ? t('charger.mainsOn') : t('charger.mainsOff'));
    },
    cover() {
      sound.click();
      const open = !c().coverOpen;
      set({ coverOpen: open });
      setView(open ? (c().pcbExtracted ? 'bench' : 'inside') : 'overview');
    },
    pcb() {
      const ch = c();
      if (!ch.pcbExtracted) {
        if (!ch.coverOpen) return toast(t('charger.needCover'), 'warn');
        if (ch.mains) return shock();
        sound.click();
        set({ pcbExtracted: true });
        setView('bench');
        dockShow('serial');
      } else {
        if (ch.uart || ch.psu) return toast(t('charger.needDisconnect'), 'warn');
        if (!ch.coverOpen) return toast(t('charger.needCover'), 'warn');
        if (ch.mains) return shock();
        sound.click();
        set({ pcbExtracted: false });
        setView('inside');
      }
    },
    uart() {
      if (!c().pcbExtracted) return toast(t('charger.needBench'), 'warn');
      sound.click();
      const on = !c().uart;
      set({ uart: on });
      if (on) serial.connect(); else serial.disconnect();
      dockShow('serial');
    },
    psu() {
      if (!c().pcbExtracted) return toast(t('charger.needBench'), 'warn');
      sound.clunk();
      const on = !c().psu;
      set({ psu: on });
      if (on) serial.powerOn(); else serial.powerOff();
      dockShow('serial');
    },
  };

  function onPick(part) {
    const ch = c();
    switch (part) {
      case 'breaker': return act.mains();
      case 'cover': return act.cover();
      case 'controlPcb': return ch.pcbExtracted ? toast(t('charger.pcbInfo')) : act.pcb();
      case 'uartAdapter':
      case 'uartHeader': return act.uart();
      case 'psu':
      case 'powerHeader': return act.psu();
      case 'socket': return toast(t('charger.socketInfo'));
      case 'powerPcb': return ch.mains && ch.coverOpen ? shock() : toast(t('charger.powerPcbInfo'));
      default: return undefined;
    }
  }

  function onHover(part, x, y) {
    if (!part) { tooltip.classList.remove('show'); return; }
    const r = viewport.getBoundingClientRect();
    tooltip.textContent = t(`part.${part}`);
    tooltip.style.left = `${x - r.left + 14}px`;
    tooltip.style.top = `${y - r.top + 14}px`;
    tooltip.classList.add('show');
  }

  function btn(label, iconName, onclick, { active = false, disabled = false, danger = false } = {}) {
    return h(`button.act-btn${active ? '.on' : ''}${danger ? '.danger' : ''}`, { onclick, disabled }, h('span', { html: icon(iconName) }), h('span', label));
  }

  function renderPanel() {
    const ch = c();
    actions.replaceChildren(
      h('div.act-group', h('span.act-group-title', t('charger.group.charger')),
        btn(ch.mains ? t('charger.act.mainsOff') : t('charger.act.mainsOn'), 'power', act.mains, { active: ch.mains }),
        btn(ch.coverOpen ? t('charger.act.closeCover') : t('charger.act.openCover'), 'expand', act.cover)),
      h('div.act-group', h('span.act-group-title', t('charger.group.pcb')),
        btn(ch.pcbExtracted ? t('charger.act.reinstall') : t('charger.act.extract'), 'plug', act.pcb, { disabled: !ch.coverOpen })),
      h('div.act-group', h('span.act-group-title', t('charger.group.bench')),
        btn(ch.uart ? t('charger.act.uartOff') : t('charger.act.uartOn'), 'terminal', act.uart, { active: ch.uart, disabled: !ch.pcbExtracted }),
        btn(ch.psu ? t('charger.act.psuOff') : t('charger.act.psuOn'), 'bolt', act.psu, { active: ch.psu, disabled: !ch.pcbExtracted })));
    const st = lab.status();
    const row = (k, v, cls) => [h('dt', t(k)), h(`dd.${cls}`, v)];
    statusList.replaceChildren(
      ...row('charger.st.mains', ch.mains ? t('common.on') : t('common.off'), ch.mains ? 'warn' : 'muted'),
      ...row('charger.st.charger', t(`charger.state.${st}`), st === 'online' ? 'ok' : st === 'rebooting' ? 'warn' : 'muted'),
      ...row('charger.st.pcb', ch.pcbExtracted ? t('charger.pcb.bench') : t('charger.pcb.installed'), 'muted'),
      ...row('charger.st.uart', ch.uart ? t('common.connected') : t('common.disconnected'), ch.uart ? 'ok' : 'muted'),
      ...row('charger.st.psu', ch.psu ? '5.00 V' : t('common.off'), ch.psu ? 'ok' : 'muted'));
  }

  // CSMS "Reboot" on the player's own charger restarts the real lab charger.
  on('charger:reboot', () => {
    if (!online() || lab.rebooting) return;
    lab.rebooting = true;
    sync();
    setTimeout(() => { lab.rebooting = false; sync(); }, 5000);
  });

  // Restore after reload: the bench supply restarts the board; UART reconnects first so nothing is missed.
  if (c().uart) serial.connect();
  if (c().psu && c().pcbExtracted) serial.powerOn();

  async function loadScene() {
    try {
      const { createChargerScene } = await import('./scene3d.js');
      scene = await createChargerScene(sceneHost, {
        onPick,
        onHover,
        onProgress: (f) => loading.style.setProperty('--p', f),
      });
      loading.remove();
      scene.update(sceneState());
      setView(c().pcbExtracted ? 'bench' : c().coverOpen ? 'inside' : 'overview');
    } catch (e) {
      console.error('[charger] 3D scene failed', e);
      loading.replaceChildren(h('span', t('charger.no3d')));
      loading.classList.add('error');
    }
  }

  window.addEventListener('resize', () => scene?.resize());
  onLangChange(() => { renderPanel(); applyI18n(root); serial.refresh(); capture.refresh(); });
  sync();
  applyI18n(root);

  return {
    onShow() {
      visible = true;
      if (!scene && !root.dataset.loading) { root.dataset.loading = '1'; loadScene(); }
      requestAnimationFrame(() => scene?.resize());
    },
    onHide() { visible = false; tooltip.classList.remove('show'); },
    get visible() { return visible; },
  };
}
