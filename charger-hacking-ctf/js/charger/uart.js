// Serial console: the control board's boot log over UART, shown in a picocom-style terminal.
import { h, autoScroller } from '../core/dom.js';
import { t } from '../core/i18n.js';

// [time in s since power-on, text]. The provisioning block is printed by the bootloader in the first second.
const BOOT = [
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
  [0.78, '## Voltaris provisioning block (v2)'],
  [0.8, '   serial      = VLT22-2024-004217'],
  [0.81, '   cp_id       = VLT-004217'],
  [0.82, '   hw_rev      = VCB-200C / VPB-22B'],
  [0.83, '   ocpp_proto  = ocpp1.6j'],
  [0.84, '   ocpp_sec    = profile1 (basic auth)'],
  [0.85, '   ocpp_user   = vlt004217', 'creds'],
  [0.86, '   ocpp_pass   = *********'],
  [0.88, '   mfg_date    = 2024-03-11'],
  [0.9, '## Provisioning OK'],
  [1.0, 'Hit any key to stop autoboot:  0 '],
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
  [1.8, '[    0.000000] Kernel command line: console=ttymxc0,115200 root=/dev/mmcblk1p2 rootwait ro quiet'],
  [1.95, '[    0.000000] Memory: 239648K/262144K available (9216K kernel code, 1052K rwdata)'],
  [2.1, '[    0.084211] clocksource: mxc_timer1: mask: 0xffffffff max_cycles: 0xffffffff'],
  [2.25, '[    0.412877] imx-sdma 20ec000.sdma: firmware found.'],
  [2.4, '[    0.712345] 2020000.serial: ttymxc0 at MMIO 0x2020000 (irq = 30, base_baud = 5000000) is a IMX'],
  [2.5, '[    0.912003] mmcblk1: mmc1:0001 DG4008 3.69 GiB'],
  [2.55, '[    0.920114]  mmcblk1: p1 p2 p3 p4'],
  [2.65, '[    1.103994] fec 20b4000.ethernet eth0: registered PHC device 0'],
  [2.8, '[    1.512210] EXT4-fs (mmcblk1p2): mounted filesystem with ordered data mode. Opts: (null)'],
  [2.9, '[    1.520331] VFS: Mounted root (ext4 filesystem) readonly on device 179:26.'],
  [3.2, '[    1.871002] Run /sbin/init as init process'],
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
  [7.8, 'chargerd[312]: [ocpp] security profile 1, credentials loaded from provisioning block'],
  [7.9, 'chargerd[312]: [ocpp] connecting to central system...'],
  [8.1, 'chargerd[312]: [net] eth0: link down, no route to host'],
  [8.2, 'chargerd[312]: [ocpp] connect failed, retry in 15 s'],
  [8.6, ''],
  [8.7, 'Voltaris HomeCharge AC22 - firmware 3.8.2 (ttymxc0)'],
  [8.75, 'voltaris-ac22 login: ', 'prompt'],
];
const LATE_START = 1.4; // connecting after power-on never shows anything before this point
const RETRY = [
  'chargerd[312]: [ocpp] connecting to central system...',
  'chargerd[312]: [net] eth0: link down, no route to host',
  'chargerd[312]: [ocpp] connect failed, retry in 15 s',
];
const USERNAME = 'vlt004217';
const GARBAGE = 'ÿþàø§¿~ðxÃ¤ƒ¬µÞ';

export function createSerial({ onCreds, onMissedBoot, onBootStart }) {
  const screen = h('pre.term-screen', { tabindex: '0' });
  const baudSel = h('select.term-baud', [9600, 38400, 57600, 115200, 230400].map((b) => h('option', { value: b }, String(b))));
  baudSel.value = '115200';
  const statusEl = h('span.term-status');
  const el = h('div.term',
    h('div.term-bar',
      h('span.term-title', 'picocom — /dev/ttyUSB0'),
      h('label.term-baud-label', h('span', { 'data-i18n': 'serial.baud' }), baudSel),
      statusEl,
      h('button.btn.btn-sm', { onclick: () => clear(), 'data-i18n': 'serial.clear' })),
    screen);

  const stick = autoScroller(screen);

  let connected = false;
  let powered = false;
  let bootStart = 0;       // performance.now() at power-on
  let showFrom = 0;        // boot-time (s) from which output is visible
  let idx = 0;             // next BOOT line
  let timer = null;
  let retryTimer = null;
  let baud = 115200;
  let lineBuf = '';
  let mode = 'none';       // none | login | password
  let currentLine = null;  // span holding the current (unterminated) line

  function elapsed() { return (performance.now() - bootStart) / 1000; }

  function garble(s) {
    let out = '';
    for (let i = 0; i < s.length; i++) out += s[i] === ' ' && Math.random() < 0.5 ? ' ' : GARBAGE[Math.floor(Math.random() * GARBAGE.length)];
    return out.slice(0, Math.ceil(s.length * (baud < 115200 ? 0.4 : 1.6)));
  }

  function write(text, { newline = true } = {}) {
    if (!connected) return false;
    const shown = baud === 115200 ? text : garble(text);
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
    return baud === 115200;
  }

  function sys(text) {
    // Messages from picocom itself, not from the board.
    if (currentLine) { currentLine.textContent += '\n'; currentLine = null; }
    screen.append(h('span.term-line.term-sys', `${text}\n`));
    stick();
  }

  function pump() {
    const tNow = elapsed();
    while (idx < BOOT.length && BOOT[idx][0] <= tNow) {
      const [tt, text, tag] = BOOT[idx++];
      if (tt < showFrom) continue;
      const isPrompt = tag === 'prompt';
      const ok = write(text, { newline: !isPrompt });
      if (tag === 'creds' && ok) markUsername();
      if (isPrompt) mode = 'login';
    }
    if (idx >= BOOT.length) {
      clearInterval(timer);
      timer = null;
      retryTimer = setInterval(() => {
        RETRY.forEach((l, i) => setTimeout(() => { if (powered) { if (mode !== 'none') write(''); write(l); if (i === 2 && mode !== 'none') write('voltaris-ac22 login: ', { newline: false }); } }, i * 200));
      }, 15000);
    }
  }

  // The username on the ocpp_user line is clickable; clicking or selecting it counts as "found".
  function markUsername() {
    const line = screen.lastChild;
    if (!line || !line.textContent.includes(USERNAME)) return;
    const [before, after] = line.textContent.split(USERNAME);
    line.replaceChildren(before, h('span.term-pick', { onclick: () => onCreds?.() }, USERNAME), after);
  }

  function stopTimers() {
    clearInterval(timer);
    clearInterval(retryTimer);
    timer = null;
    retryTimer = null;
  }

  function renderStatus() {
    statusEl.className = `term-status ${connected ? (powered ? 'on' : 'idle') : 'off'}`;
    statusEl.textContent = connected ? (powered ? t('serial.rx') : t('serial.noSignal')) : t('serial.noDevice');
  }

  function clear() {
    screen.replaceChildren();
    currentLine = null;
  }

  function promptInput(ch) {
    if (!connected || !powered || mode === 'none') return;
    if (ch === '\n') {
      if (mode === 'login') {
        write('');
        write('Password: ', { newline: false });
        mode = 'password';
      } else {
        write('');
        mode = 'none';
        setTimeout(() => {
          write('');
          write('Login incorrect');
          write('voltaris-ac22 login: ', { newline: false });
          mode = 'login';
        }, 1600);
      }
      lineBuf = '';
      return;
    }
    if (ch === '\b') {
      if (lineBuf && mode === 'login' && currentLine) currentLine.textContent = currentLine.textContent.slice(0, -1);
      lineBuf = lineBuf.slice(0, -1);
      return;
    }
    lineBuf += ch;
    if (mode === 'login') write(ch, { newline: false }); // password is not echoed
  }

  screen.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter') promptInput('\n');
    else if (e.key === 'Backspace') promptInput('\b');
    else if (e.key.length === 1) promptInput(e.key);
    else return;
    e.preventDefault();
  });

  // Selecting the username with the mouse (e.g. double-click) also counts.
  screen.addEventListener('mouseup', () => {
    const sel = window.getSelection()?.toString() || '';
    if (sel.includes(USERNAME) && screen.querySelector('.term-pick')) onCreds?.();
  });

  baudSel.addEventListener('change', () => {
    baud = Number(baudSel.value);
    if (connected) sys(`*** baud: ${baud}`);
  });

  renderStatus();

  return {
    el,
    // 5 V supply switched on with the board on the bench.
    powerOn() {
      if (powered) return;
      powered = true;
      bootStart = performance.now();
      idx = 0;
      mode = 'none';
      showFrom = connected ? 0 : Infinity;
      onBootStart?.(connected);
      stopTimers();
      timer = setInterval(pump, 40);
      renderStatus();
    },
    powerOff() {
      if (!powered) return;
      powered = false;
      mode = 'none';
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
      if (powered) {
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
