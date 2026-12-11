// Serial console: the control board's boot log over UART, shown in a picocom-style terminal.
// Standard: the bootloader prints a provisioning block with the username. Quick: that block also
// shows the server URL and the plain password, and a late UART connection still shows everything.
// Professional: wiring and baud rate must be right, the boot is quiet, and the player interrupts
// U-Boot, reads its environment and boots Linux with init=/bin/sh (see firmware.js).
import { h, autoScroller } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { WORLD, PLAYER_USER } from '../game/world.js';
import { DEFAULT_BOOTARGS, defaultEnv, ubootExec, shellExec, initFromBootargs } from './firmware.js';

const USERNAME = PLAYER_USER.username;
const GOOD_BAUD = 115200;
const LATE_START = 1.4; // connecting after power-on never shows anything before this point
const RETRY = [
  'chargerd[312]: [ocpp] connecting to central system...',
  'chargerd[312]: [net] eth0: link down, no route to host',
  'chargerd[312]: [ocpp] connect failed, retry in 15 s',
];
const GARBAGE = 'ÿþàø§¿~ðxÃ¤ƒ¬µÞ';

// ---------- boot scripts: [time in s since the script started, text, tag] ----------
// The provisioning block is printed by the bootloader in the first second.
function bootloaderLines({ leakAll, quiet }) {
  const out = [
    [0.02, 'U-Boot SPL 2022.04-vlt-2.3.1 (Mar 03 2024 - 10:12:44 +0000)'],
    [0.05, 'Trying to boot from MMC1'],
    [0.2, ''],
    [0.21, 'U-Boot 2022.04-vlt-2.3.1 (Mar 03 2024 - 10:12:44 +0000)'],
    [0.22, ''],
    [0.23, 'CPU:   NXP i.MX6ULL rev1.1 792 MHz (running at 396 MHz)'],
    [0.24, 'CPU:   Industrial temperature grade (-40C to 105C) at 38C'],
    [0.25, 'Reset cause: POR'],
    [0.26, 'Model: Voltaris VCB-200 rev C'],
    [0.27, 'Board: VCB-200 (i.MX6ULL, 256 MiB DDR3L, 4 GiB eMMC)'],
    [0.3, 'DRAM:  256 MiB'],
    [0.38, 'MMC:   FSL_SDHC: 0, FSL_SDHC: 1'],
    [0.45, 'Loading Environment from MMC... OK'],
    [0.5, 'In:    serial@2020000'],
    [0.51, 'Out:   serial@2020000'],
    [0.52, 'Err:   serial@2020000'],
    [0.6, 'Net:   FEC0 [PRIME]'],
    [0.7, '## Reading factory data from eMMC boot1 partition... OK'],
  ];
  if (!quiet) {
    out.push(
      [0.78, '## Voltaris provisioning block (v2)'],
      [0.8, `   serial      = ${WORLD.serial}`],
      [0.81, `   cp_id       = ${WORLD.cpId}`],
      [0.82, '   hw_rev      = VCB-200C / VPB-22B'],
      [0.83, '   ocpp_proto  = ocpp1.6j']);
    if (leakAll) out.push([0.835, `   ocpp_url    = wss://${WORLD.domain}/ocpp/${WORLD.cpId}`]);
    out.push(
      [0.84, '   ocpp_sec    = profile1 (basic auth)'],
      [0.85, `   ocpp_user   = ${USERNAME}`, 'creds'],
      [0.86, `   ocpp_pass   = ${leakAll ? PLAYER_USER.password : '*'.repeat(PLAYER_USER.password.length)}`],
      [0.88, '   mfg_date    = 2024-03-11'],
      [0.9, '## Provisioning OK']);
  }
  return out;
}

// From U-Boot loading the kernel up to the login prompt (or a root shell / panic, per init=).
function linuxLines(bootargs, quiet = false) {
  const init = initFromBootargs(bootargs);
  const out = [
    [1.05, 'switch to partitions #0, OK'],
    [1.06, 'mmc1(part 0) is current device'],
    [1.2, '6392128 bytes read in 287 ms (21.2 MiB/s)'],
    [1.32, '41246 bytes read in 9 ms (4.4 MiB/s)'],
    [1.35, '## Flattened Device Tree blob at 83000000'],
    [1.36, '   Booting using the fdt blob at 0x83000000'],
    [1.38, '   Loading Device Tree to 9ef33000, end 9ef40125 ... OK'],
    [1.45, ''],
    [1.46, 'Starting kernel ...'],
    [1.5, ''],
    [1.7, '[    0.000000] Booting Linux on physical CPU 0x0'],
    [1.72, '[    0.000000] Linux version 5.15.71-vlt (builder@vlt-ci) (arm-poky-linux-gnueabi-gcc (GCC) 11.3.0) #1 SMP PREEMPT Mon Mar 4 09:21:07 UTC 2024'],
    [1.74, '[    0.000000] CPU: ARMv7 Processor [410fc075] revision 5 (ARMv7), cr=10c53c7d'],
    [1.76, '[    0.000000] OF: fdt: Machine model: Voltaris VCB-200 rev C'],
    [1.78, '[    0.000000] Memory policy: Data cache writealloc'],
    [1.8, `[    0.000000] Kernel command line: ${bootargs}`],
    [1.95, '[    0.000000] Memory: 239648K/262144K available (9216K kernel code, 1052K rwdata)'],
    [2.1, '[    0.084211] clocksource: mxc_timer1: mask: 0xffffffff max_cycles: 0xffffffff'],
    [2.25, '[    0.412877] imx-sdma 20ec000.sdma: firmware found.'],
    [2.4, '[    0.712345] 2020000.serial: ttymxc0 at MMIO 0x2020000 (irq = 30, base_baud = 5000000) is a IMX'],
    [2.5, '[    0.912003] mmcblk1: mmc1:0001 DG4008 3.69 GiB'],
    [2.55, '[    0.920114]  mmcblk1: p1 p2 p3 p4'],
    [2.65, '[    1.103994] fec 20b4000.ethernet eth0: registered PHC device 0'],
    [2.8, '[    1.512210] EXT4-fs (mmcblk1p2): mounted filesystem with ordered data mode. Opts: (null)'],
    [2.9, '[    1.520331] VFS: Mounted root (ext4 filesystem) readonly on device 179:26.'],
    [3.2, `[    1.871002] Run ${init.init} as init process`],
  ];
  if (init.kind === 'shell') {
    out.push([3.5, '/bin/sh: can\'t access tty; job control turned off'], [3.6, '# ', 'shell']);
    return out;
  }
  if (init.kind === 'panic') {
    out.push(
      [3.25, `[    1.872114] Failed to execute ${init.init} (error -2)`],
      [3.3, `[    1.880540] Kernel panic - not syncing: Requested init ${init.init} failed (error -2).`],
      [3.32, `[    1.880921] ---[ end Kernel panic - not syncing: Requested init ${init.init} failed (error -2). ]---`]);
    return out;
  }
  out.push(
    [3.6, 'INIT: version 3.01 booting'],
    [3.9, 'Starting udev'],
    [4.3, '[    2.981223] fec 20b4000.ethernet eth0: Link is Down'],
    [4.6, 'Configuring network interfaces... udhcpc: started, v1.35.0'],
    [5.3, 'udhcpc: broadcasting discover'],
    [5.8, 'udhcpc: broadcasting discover'],
    [6.3, 'udhcpc: no lease, forking to background'],
    [6.5, 'Starting syslogd/klogd: done'],
    [6.8, 'Starting chrony: OK'],
    [7.0, 'Starting Voltaris charger daemon: chargerd'],
    [7.3, 'chargerd[312]: Voltaris chargerd 3.8.2 (build 2024-03-04)'],
    [7.4, 'chargerd[312]: [hw] power board VPB-22B not detected (running on bench?)'],
    [7.5, 'chargerd[312]: [meter] CT calibration loaded (3 channels)'],
    [7.6, 'chargerd[312]: [rfid] PN5180 not found'],
    [7.8, `chargerd[312]: [ocpp] security profile 1, credentials loaded from ${quiet ? '/etc/chargerd/ocpp.conf' : 'provisioning block'}`],
    [7.9, 'chargerd[312]: [ocpp] connecting to central system...'],
    [8.1, 'chargerd[312]: [net] eth0: link down, no route to host'],
    [8.2, 'chargerd[312]: [ocpp] connect failed, retry in 15 s'],
    [8.6, ''],
    [8.7, 'Voltaris HomeCharge AC22 - firmware 3.8.2 (ttymxc0)'],
    [8.75, 'voltaris-ac22 login: ', 'prompt']);
  return out;
}

const shift = (lines, dt) => lines.map(([tt, ...rest]) => [tt + dt, ...rest]);

// Power-on to login prompt. Professional waits 2 s for a key press before booting.
function powerOnScript({ leakAll, quiet }, bootargs) {
  const head = bootloaderLines({ leakAll, quiet });
  if (!quiet) return [...head, [1.0, 'Hit any key to stop autoboot:  0 '], ...linuxLines(bootargs, quiet)];
  return [
    ...head,
    [1.0, 'Hit any key to stop autoboot:  2 ', 'ab-open'],
    [2.0, '1', 'ab-tick'],
    [3.0, '0', 'ab-tick'],
    [3.01, '', 'ab-close'],
    ...shift(linuxLines(bootargs, quiet), 2.0),
  ];
}

// options: { leakAll, quiet, lateReplay, baud, link() } plus the event callbacks.
// link() → { rx, tx }: 'ok' | 'noise' (no common ground) | 'none' (wire missing or swapped).
export function createSerial({ onCreds, onPassword, onMissedBoot, onBootStart, onUboot, onRootShell, onBaud, leakAll = false, quiet = false, lateReplay = false, baud: initialBaud = GOOD_BAUD, link = () => ({ rx: 'ok', tx: 'ok' }) }) {
  const screen = h('pre.term-screen', { tabindex: '0' });
  const baudSel = h('select.term-baud', [9600, 38400, 57600, 115200, 230400].map((b) => h('option', { value: b }, String(b))));
  baudSel.value = String(initialBaud);
  const statusEl = h('span.term-status');
  const el = h('div.term',
    h('div.term-bar',
      h('span.term-title', 'picocom — /dev/ttyUSB0'),
      h('label.term-baud-label', h('span', { 'data-i18n': 'serial.baud' }), baudSel),
      statusEl,
      h('button.btn.btn-sm', { onclick: () => clear(), 'data-i18n': 'serial.clear' })),
    screen);

  const stick = autoScroller(screen);
  const bootOpts = { leakAll, quiet };

  let connected = false;
  let powered = false;
  let script = [];         // lines being played
  let scriptStart = 0;     // performance.now() when the script started
  let showFrom = 0;        // script time (s) from which output is visible
  let idx = 0;             // next script line
  let lastTag = null;
  let timer = null;
  let retryTimer = null;
  let baud = initialBaud;
  let lineBuf = '';
  let mode = 'none';       // none | autoboot | login | password | uboot | shell
  let currentLine = null;  // span holding the current (unterminated) line
  let env = defaultEnv();  // U-Boot environment in RAM
  let savedEnv = null;     // ... and after saveenv (survives a power cycle)
  const sh = { cwd: '/' };
  const history = [];
  let histPos = 0;

  const elapsed = () => (performance.now() - scriptStart) / 1000;
  const rxOk = () => connected && link().rx !== 'none';

  function garble(s) {
    let out = '';
    for (let i = 0; i < s.length; i++) out += s[i] === ' ' && Math.random() < 0.5 ? ' ' : GARBAGE[Math.floor(Math.random() * GARBAGE.length)];
    return out.slice(0, Math.ceil(s.length * (baud < GOOD_BAUD ? 0.4 : 1.6)));
  }

  // Board → screen. Returns true when the text arrived readable.
  function write(text, { newline = true } = {}) {
    if (!rxOk()) return false;
    const shown = baud === GOOD_BAUD && link().rx === 'ok' ? text : garble(text);
    if (!currentLine) {
      currentLine = h('span.term-line');
      screen.append(currentLine);
    }
    currentLine.textContent += shown;
    if (newline) {
      currentLine.textContent += '\n';
      currentLine = null;
    }
    while (screen.childNodes.length > 2500) screen.firstChild.remove();
    stick();
    return baud === GOOD_BAUD;
  }

  // Command output: one write per line; the username becomes clickable, the password is noticed.
  function out(lines) {
    for (const l of lines) {
      if (write(l)) {
        if (l.includes(USERNAME)) markUsername();
        if (l.includes(PLAYER_USER.proPassword)) onPassword?.();
      }
    }
  }

  function sys(text) {
    // Messages from picocom itself, not from the board.
    if (currentLine) { currentLine.textContent += '\n'; currentLine = null; }
    screen.append(h('span.term-line.term-sys', `${text}\n`));
    stick();
  }

  function runScript(lines, from = 0) {
    stopTimers();
    script = lines;
    idx = 0;
    lastTag = null;
    showFrom = from;
    scriptStart = performance.now();
    timer = setInterval(pump, 40);
  }

  function pump() {
    const tNow = elapsed();
    while (idx < script.length && script[idx][0] <= tNow) {
      const [tt, text, tag] = script[idx++];
      lastTag = tag || null;
      // Mode changes happen whether or not anyone is watching.
      if (tag === 'ab-open') mode = 'autoboot';
      if (tag === 'ab-close' && mode === 'autoboot') mode = 'none';
      if (tag === 'prompt') mode = 'login';
      if (tag === 'shell') { mode = 'shell'; sh.cwd = '/'; }
      if (tt < showFrom) continue;
      if (tag === 'ab-tick') {
        // U-Boot rewrites the countdown digit in place.
        if (rxOk() && baud === GOOD_BAUD && currentLine) currentLine.textContent = currentLine.textContent.replace(/\d $/, `${text} `);
        else write(text, { newline: false });
        continue;
      }
      const open = tag === 'prompt' || tag === 'shell' || tag === 'ab-open';
      const ok = write(text, { newline: !open });
      if (tag === 'creds' && ok) markUsername();
      if (tag === 'shell' && ok) onRootShell?.();
    }
    if (idx >= script.length) {
      clearInterval(timer);
      timer = null;
      if (lastTag === 'prompt') startRetries();
    }
  }

  function startRetries() {
    retryTimer = setInterval(() => {
      RETRY.forEach((l, i) => setTimeout(() => {
        if (!powered || mode === 'uboot' || mode === 'shell') return;
        if (mode !== 'none') write('');
        write(l);
        if (i === 2 && mode !== 'none') write('voltaris-ac22 login: ', { newline: false });
      }, i * 200));
    }, 15000);
  }

  // The username on the screen is clickable; clicking or selecting it counts as "found".
  function markUsername() {
    const line = screen.lastChild;
    if (!line || !line.textContent.includes(USERNAME)) return;
    const [before, ...after] = line.textContent.split(USERNAME);
    line.replaceChildren(before, h('span.term-pick', { onclick: () => onCreds?.() }, USERNAME), after.join(USERNAME));
  }

  function stopTimers() {
    clearInterval(timer);
    clearInterval(retryTimer);
    timer = null;
    retryTimer = null;
  }

  function renderStatus() {
    const rx = link().rx !== 'none';
    const state = !connected ? 'off' : !powered ? 'idle' : rx ? 'on' : 'idle';
    statusEl.className = `term-status ${state}`;
    statusEl.textContent = !connected ? t('serial.noDevice') : !powered ? t('serial.noSignal') : rx ? t('serial.rx') : t('serial.noData');
  }

  function clear() {
    screen.replaceChildren();
    currentLine = null;
  }

  function boot() {
    // Power-on: U-Boot starts from the saved environment.
    env = savedEnv ? { ...savedEnv } : defaultEnv();
    mode = 'none';
    return powerOnScript(bootOpts, env.bootargs || DEFAULT_BOOTARGS);
  }

  function restart() {
    onBootStart?.(connected);
    runScript(boot(), connected ? 0 : Infinity);
  }

  // ----- the board's side of the keyboard -----
  function stopAutoboot() {
    stopTimers();
    script = [];
    if (currentLine && baud === GOOD_BAUD) currentLine.textContent = currentLine.textContent.replace(/\d $/, '0 ');
    write('');
    mode = 'uboot';
    write('=> ', { newline: false });
    onUboot?.();
  }

  function submit(line) {
    // Typed at the wrong speed, the board receives junk too.
    const cmd = baud === GOOD_BAUD && link().tx === 'ok' ? line : garble(line);
    if (cmd.trim() && (mode === 'uboot' || mode === 'shell')) { history.push(line); histPos = history.length; }
    if (mode === 'login') {
      write('');
      write('Password: ', { newline: false });
      mode = 'password';
    } else if (mode === 'password') {
      write('');
      mode = 'none';
      setTimeout(() => {
        if (mode !== 'none') return;
        write('');
        write('Login incorrect');
        write('voltaris-ac22 login: ', { newline: false });
        mode = 'login';
      }, 1600);
    } else if (mode === 'uboot') {
      write('');
      const r = ubootExec(cmd, env);
      out(r.out);
      if (r.saved) savedEnv = { ...env };
      if (r.action === 'boot') {
        mode = 'none';
        // The boot command already printed the load lines; continue from the device tree.
        runScript(shift(linuxLines(env.bootargs || '', quiet).filter(([tt]) => tt >= 1.35), -1.3));
      } else if (r.action === 'reset') {
        mode = 'none';
        setTimeout(() => { if (powered) restart(); }, 400);
      } else {
        write('=> ', { newline: false });
      }
    } else if (mode === 'shell') {
      write('');
      const r = shellExec(cmd, sh);
      if (r.action === 'clear') clear();
      out(r.out);
      if (r.action === 'panic') mode = 'none';
      else if (r.action === 'reboot') { mode = 'none'; setTimeout(() => { if (powered) restart(); }, 600); }
      else write('# ', { newline: false });
    }
  }

  function input(ch) {
    // Without a wire from the adapter's TX to the board's RX the board never hears the keyboard.
    if (!connected || !powered || link().tx === 'none') return;
    if (mode === 'autoboot') { stopAutoboot(); return; }
    if (mode === 'none') return;
    if (ch === '\n') {
      const line = lineBuf;
      lineBuf = '';
      submit(line);
      return;
    }
    if (ch === '\b') {
      if (lineBuf) {
        lineBuf = lineBuf.slice(0, -1);
        if (mode !== 'password' && currentLine) currentLine.textContent = currentLine.textContent.slice(0, -1);
      }
      return;
    }
    lineBuf += ch;
    if (mode !== 'password') write(ch, { newline: false }); // the board echoes; passwords are not echoed
  }

  function recall(dir) {
    if (!(mode === 'uboot' || mode === 'shell') || !history.length) return;
    histPos = Math.max(0, Math.min(history.length, histPos + dir));
    const text = history[histPos] ?? '';
    while (lineBuf) input('\b');
    for (const ch of text) input(ch);
  }

  screen.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter') input('\n');
    else if (e.key === 'Backspace') input('\b');
    else if (e.key === 'ArrowUp') recall(-1);
    else if (e.key === 'ArrowDown') recall(1);
    else if (e.key.length === 1) input(e.key);
    else if (mode === 'autoboot') input(' ');
    else return;
    e.preventDefault();
  });

  // Pasting types the text into the board, line by line.
  screen.addEventListener('paste', (e) => {
    const text = e.clipboardData?.getData('text') || '';
    if (!text) return;
    e.preventDefault();
    for (const ch of text.replace(/\r\n?/g, '\n')) input(ch);
  });

  // Selecting the username with the mouse (e.g. double-click) also counts.
  screen.addEventListener('mouseup', () => {
    const sel = window.getSelection()?.toString() || '';
    if (sel.includes(USERNAME) && screen.querySelector('.term-pick')) onCreds?.();
  });

  baudSel.addEventListener('change', () => {
    baud = Number(baudSel.value);
    onBaud?.(baud);
    if (connected) sys(`*** baud: ${baud}`);
  });

  renderStatus();

  return {
    el,
    // 5 V supply switched on with the board on the bench.
    powerOn() {
      if (powered) return;
      powered = true;
      restart();
      renderStatus();
    },
    powerOff() {
      if (!powered) return;
      powered = false;
      mode = 'none';
      lineBuf = '';
      stopTimers();
      if (currentLine) { currentLine.textContent += '\n'; currentLine = null; }
      renderStatus();
    },
    connect() {
      if (connected) return;
      connected = true;
      sys('picocom v3.1');
      sys(`port is        : /dev/ttyUSB0`);
      sys(`baudrate is    : ${baud}`);
      sys('parity is      : none / databits are : 8 / stopbits are : 1');
      sys('Terminal ready');
      if (powered && (mode === 'uboot' || mode === 'shell')) {
        // Plugged back in at a prompt: nothing new arrives until the next key press.
      } else if (powered && lateReplay) {
        // Quick: the adapter's connection resets the board, so the whole log is shown anyway.
        restart();
      } else if (powered) {
        // Too late: the bootloader has already printed the provisioning block.
        showFrom = Math.max(elapsed(), LATE_START);
        onMissedBoot?.();
      }
      renderStatus();
    },
    disconnect() {
      if (!connected) return;
      sys('Terminating...');
      sys('Thanks for using picocom');
      connected = false;
      currentLine = null;
      renderStatus();
    },
    focus() { screen.focus(); },
    refresh: renderStatus,
  };
}
