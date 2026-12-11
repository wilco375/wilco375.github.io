// The control board's firmware as far as the serial console can see it (Professional mode):
// the U-Boot command line with its environment, and a minimal BusyBox shell on a read-only root
// file system. Pure functions only: uart.js does the terminal, timing and game hooks.
import { WORLD, PLAYER_USER } from '../game/world.js';

export const DEFAULT_BOOTARGS = 'console=ttymxc0,115200 root=/dev/mmcblk1p2 rootwait ro quiet init=/sbin/init';
const UBOOT_VERSION = 'U-Boot 2022.04-vlt-2.3.1 (Mar 03 2024 - 10:12:44 +0000)';

export function defaultEnv() {
  return {
    arch: 'arm',
    baudrate: '115200',
    board: 'vcb200',
    board_name: 'VCB-200',
    board_rev: 'C',
    bootargs: DEFAULT_BOOTARGS,
    bootcmd: 'run mmcboot',
    bootdelay: '2',
    cp_id: WORLD.cpId,
    cpu: 'armv7',
    ethact: 'FEC0',
    ethaddr: WORLD.chargerMac,
    fdt_addr: '0x83000000',
    fdt_file: 'vcb200.dtb',
    hw_rev: 'VCB-200C / VPB-22B',
    loadaddr: '0x80800000',
    mmcboot: 'mmc dev 1; load mmc 1:2 ${loadaddr} /boot/zImage; load mmc 1:2 ${fdt_addr} /boot/${fdt_file}; bootz ${loadaddr} - ${fdt_addr}',
    ocpp_sec: 'profile1',
    ocpp_user: PLAYER_USER.username,
    'serial#': WORLD.serial,
    soc: 'mx6',
    stderr: 'serial',
    stdin: 'serial',
    stdout: 'serial',
    vendor: 'voltaris',
  };
}

// ---------- tokenising (shared by U-Boot's hush and ash, close enough for both) ----------
// Split on `sep` outside quotes.
function splitOutside(line, sep) {
  const parts = [];
  let cur = '';
  let q = null;
  for (const ch of line) {
    if (q) { if (ch === q) q = null; cur += ch; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === sep) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  return parts;
}

// Words with quotes removed; ${var}/$var expanded outside single quotes.
function words(cmd, lookup) {
  const out = [];
  let cur = '';
  let has = false;
  let q = null;
  const expand = (s) => s.replace(/\$\{([\w#]+)\}|\$(\w+)/g, (_, a, b) => lookup(a || b) ?? '');
  let buf = '';
  const flush = () => { cur += q === "'" ? buf : expand(buf); buf = ''; };
  for (const ch of cmd) {
    if (q) {
      if (ch === q) { flush(); q = null; } else buf += ch;
      continue;
    }
    if (ch === '"' || ch === "'") { flush(); q = ch; has = true; continue; }
    if (/\s/.test(ch)) {
      flush();
      if (cur || has) out.push(cur);
      cur = '';
      has = false;
      continue;
    }
    buf += ch;
    has = true;
  }
  flush();
  if (cur || has) out.push(cur);
  return out;
}

// ---------- U-Boot ----------
const UBOOT_HELP = [
  '?         - alias for \'help\'',
  'bdinfo    - print Board Info structure',
  'boot      - boot default, i.e., run \'bootcmd\'',
  'bootd     - boot default, i.e., run \'bootcmd\'',
  'bootz     - boot Linux zImage image from memory',
  'echo      - echo args to console',
  'env       - environment handling commands',
  'help      - print command description/usage',
  'mmc       - MMC sub system',
  'printenv  - print environment variables',
  'reset     - Perform RESET of the CPU',
  'run       - run commands in an environment variable',
  'saveenv   - save environment variables to persistent storage',
  'setenv    - set environment variables',
  'version   - print monitor, compiler and linker version',
];

// Runs one input line. Returns { out: string[], action: null | 'boot' | 'reset', saved }.
export function ubootExec(line, env, depth = 0) {
  const res = { out: [], action: null, saved: false };
  if (depth > 8) { res.out.push('## Error: nesting too deep'); return res; }
  for (const cmd of splitOutside(line, ';')) {
    if (res.action) break;
    const w = words(cmd.trim(), (k) => env[k]);
    if (!w.length) continue;
    const [name, ...args] = w;
    const sub = (text) => {
      const r = ubootExec(text, env, depth + 1);
      res.out.push(...r.out);
      res.action ||= r.action;
      res.saved ||= r.saved;
    };
    switch (name) {
      case 'help':
      case '?':
        res.out.push(...UBOOT_HELP);
        break;
      case 'printenv':
        res.out.push(...printenv(env, args));
        break;
      case 'env':
        if (args[0] === 'print') res.out.push(...printenv(env, args.slice(1)));
        else if (args[0] === 'set') setenv(env, args.slice(1));
        else if (args[0] === 'default') { for (const k of Object.keys(env)) delete env[k]; Object.assign(env, defaultEnv()); res.out.push('## Resetting to default environment'); }
        else if (args[0] === 'save') { res.saved = true; res.out.push('Saving Environment to MMC... Writing to MMC(1)... OK'); }
        else res.out.push('env - environment handling commands', '', 'Usage:', 'env default -a - [forcibly] reset default environment', 'env print [name ...] - print environment', 'env save - save environment', 'env set name [arg ...] - set environment variable');
        break;
      case 'setenv':
        if (!args.length) res.out.push('setenv - set environment variables', '', 'Usage:', 'setenv name value ...', '    - set environment variable \'name\' to \'value ...\'', 'setenv name', '    - delete environment variable \'name\'');
        else setenv(env, args);
        break;
      case 'saveenv':
        res.saved = true;
        res.out.push('Saving Environment to MMC... Writing to MMC(1)... OK');
        break;
      case 'echo':
        res.out.push(args.join(' '));
        break;
      case 'version':
        res.out.push(UBOOT_VERSION, '', 'arm-poky-linux-gnueabi-gcc (GCC) 11.3.0', 'GNU ld (GNU Binutils) 2.38');
        break;
      case 'bdinfo':
        res.out.push('arch_number = 0x00000000', 'boot_params = 0x80000100', 'DRAM bank   = 0x00000000', '-> start    = 0x80000000', '-> size     = 0x10000000',
          'baudrate    = 115200 bps', 'TLB addr    = 0x8FFF0000', 'relocaddr   = 0x8FF2B000', 'reloc off   = 0x0EF2B000', `current eth = FEC0`, `ethaddr     = ${env.ethaddr || WORLD.chargerMac}`, 'IP addr     = <NULL>', 'fdt_blob    = 0x8ef0d6b0');
        break;
      case 'mmc':
        if (args[0] === 'list') res.out.push('FSL_SDHC: 0', 'FSL_SDHC: 1 (eMMC)');
        else if (args[0] === 'dev') res.out.push('switch to partitions #0, OK', 'mmc1(part 0) is current device');
        else if (args[0] === 'part') res.out.push('', 'Partition Map for MMC device 1  --   Partition Type: DOS', '', 'Part\tStart Sector\tNum Sectors\tUUID\t\tType', '  1\t16384     \t131072    \t2f7a0c4e-01\t0c', '  2\t147456    \t2097152   \t2f7a0c4e-02\t83', '  3\t2244608   \t2097152   \t2f7a0c4e-03\t83', '  4\t4341760   \t3391488   \t2f7a0c4e-04\t83');
        else res.out.push('Device: FSL_SDHC', 'Manufacturer ID: 45', 'OEM: 100', 'Name: DG4008', 'Bus Speed: 52000000', 'Mode: MMC High Speed (52MHz)', 'Rd Block Len: 512', 'MMC version 5.1', 'High Capacity: Yes', 'Capacity: 3.7 GiB', 'Bus Width: 8-bit');
        break;
      case 'run':
        for (const v of args) {
          if (env[v] == null) { res.out.push(`## Error: "${v}" not defined`); break; }
          sub(env[v]);
        }
        break;
      case 'load':
      case 'ext4load':
        res.out.push(args.includes('/boot/zImage') || args.some((a) => a.endsWith('zImage')) ? '6392128 bytes read in 287 ms (21.2 MiB/s)' : '41246 bytes read in 9 ms (4.4 MiB/s)');
        break;
      case 'boot':
      case 'bootd':
        sub(env.bootcmd || '');
        if (!res.action) res.action = 'boot';
        break;
      case 'bootz':
      case 'bootm':
        res.action = 'boot';
        break;
      case 'reset':
        res.out.push('resetting ...');
        res.action = 'reset';
        break;
      default:
        res.out.push(`Unknown command '${name}' - try 'help'`);
    }
  }
  return res;
}

function printenv(env, names) {
  if (names.length) {
    return names.map((n) => (env[n] != null ? `${n}=${env[n]}` : `## Error: "${n}" not defined`));
  }
  const lines = Object.keys(env).sort().map((k) => `${k}=${env[k]}`);
  const size = lines.reduce((n, l) => n + l.length + 1, 0);
  return [...lines, '', `Environment size: ${size}/8188 bytes`];
}

function setenv(env, args) {
  const [k, ...v] = args;
  if (!k) return;
  if (!v.length) delete env[k];
  else env[k] = v.join(' ');
}

// What Linux does with a kernel command line: 'normal' boot, a 'shell' as init, or a 'panic'.
export function initFromBootargs(bootargs) {
  // Linux takes the last init= on the command line, so an appended init= overrides the default.
  const all = [...String(bootargs || '').matchAll(/(?:^|\s)init=(\S+)/g)];
  const init = all.length ? all[all.length - 1][1] : '/sbin/init';
  if (init === '/sbin/init') return { kind: 'normal', init };
  if (['/bin/sh', '/bin/ash', '/bin/busybox'].includes(init)) return { kind: 'shell', init };
  return { kind: 'panic', init };
}

// ---------- root file system ----------
const BIN = '\x7fELF\x01\x01\x01\x00\x00\x00\x00\x00\x02\x00(\x00\x01\x00\x00\x00';
const APPLETS = ['ash', 'busybox', 'cat', 'cp', 'dmesg', 'echo', 'find', 'grep', 'hostname', 'id', 'ls', 'more', 'mount', 'mv', 'ps', 'pwd', 'reboot', 'rm', 'sh', 'uname', 'vi', 'whoami'];

const OCPP_CONF = `# chargerd OCPP settings - written by the factory provisioning tool
[ocpp]
central_system     = wss://${WORLD.domain}/ocpp/${WORLD.cpId}
charge_point_id    = ${WORLD.cpId}
protocol           = ocpp1.6j
security_profile   = 1          # HTTP Basic auth over TLS
basic_auth_user    = ${PLAYER_USER.username}
basic_auth_pass    = ${PLAYER_USER.proPassword}
heartbeat_interval = 10
`;

const FS = {
  bin: Object.fromEntries(APPLETS.map((a) => [a, BIN])),
  boot: { zImage: BIN, 'vcb200.dtb': '\xd0\x0d\xfe\xed' },
  dev: { console: '', mmcblk1: '', 'mmcblk1p2': '', null: '', ttymxc0: '' },
  etc: {
    chargerd: {
      'ca.pem': '-----BEGIN CERTIFICATE-----\nMIIFazCCA1OgAwIBAgIRAIIQz7DSQONZRGPgu2OCiwAwDQYJKoZIhvcNAQELBQAw\nTzELMAkGA1UEBhMCVVMxKTAnBgNVBAoTIEludGVybmV0IFNlY3VyaXR5IFJlc2Vh\n-----END CERTIFICATE-----\n',
      'chargerd.conf': '# Voltaris chargerd 3.8.2\n[general]\nlog_level   = info\nocpp_config = /etc/chargerd/ocpp.conf\n\n[hardware]\npower_board = VPB-22B\nmeter       = ct3\nrfid        = pn5180\n',
      'ocpp.conf': OCPP_CONF,
    },
    fstab: '/dev/root  /      auto  defaults  1 1\nproc       /proc  proc  defaults  0 0\ntmpfs      /tmp   tmpfs defaults  0 0\n',
    hostname: `${WORLD.chargerHost}\n`,
    'init.d': {
      chargerd: '#!/bin/sh\n# Start the Voltaris charger daemon\ncase "$1" in\n  start) start-stop-daemon -S -b -x /opt/voltaris/bin/chargerd -- -c /etc/chargerd/chargerd.conf ;;\n  stop)  start-stop-daemon -K -x /opt/voltaris/bin/chargerd ;;\nesac\n',
      rcS: '#!/bin/sh\nfor s in /etc/init.d/S??*; do $s start; done\n',
    },
    inittab: '::sysinit:/etc/init.d/rcS\nttymxc0::respawn:/sbin/getty -L 115200 ttymxc0 vt100\n',
    'os-release': 'NAME="Voltaris Linux"\nVERSION="3.8.2 (kirkstone)"\nID=voltaris\nPRETTY_NAME="Voltaris Linux 3.8.2"\n',
    passwd: 'root:x:0:0:root:/root:/bin/sh\ndaemon:x:1:1:daemon:/usr/sbin:/bin/false\nchargerd:x:900:900:chargerd:/var/lib/chargerd:/bin/false\n',
    shadow: 'root:$6$Qm3vR8tL$k1Yb0yJ7d0WcZ9nN5o2H3xXeTqv4P8a6mF1sUe7rGh2iL0pQ9wD3cV5bN8mK1jH4gF7dS2aZ6xC9vB3nM5lK0.:19782:0:99999:7:::\ndaemon:*:19782:0:99999:7:::\nchargerd:!:19782::::::\n',
  },
  lib: { 'libc.so.6': BIN, 'ld-linux-armhf.so.3': BIN },
  mnt: {},
  opt: { voltaris: { bin: { chargerd: BIN }, share: { 'VERSION': '3.8.2\n' } } },
  proc: {},
  root: { '.ash_history': 'cat /var/log/chargerd.log\nvi /etc/chargerd/ocpp.conf\n/etc/init.d/chargerd stop\n/etc/init.d/chargerd start\nexit\n' },
  sbin: { getty: BIN, init: BIN, reboot: BIN },
  sys: {},
  tmp: {},
  usr: { bin: {}, lib: {}, sbin: {} },
  var: {
    lib: { chargerd: { 'state.json': '{"cp_id":"VLT-004217","last_boot":"2026-11-30T06:12:08Z","sessions":412}\n' } },
    log: {
      'chargerd.log': `2026-11-30 06:12:08 chargerd[312]: Voltaris chargerd 3.8.2 (build 2024-03-04)\n2026-11-30 06:12:08 chargerd[312]: [ocpp] security profile 1, credentials loaded from /etc/chargerd/ocpp.conf\n2026-11-30 06:12:09 chargerd[312]: [ocpp] connected to central system\n2026-11-30 06:12:09 chargerd[312]: [ocpp] BootNotification accepted, interval 10 s\n`,
    },
  },
};

const isDir = (n) => n && typeof n === 'object';

function resolve(cwd, path) {
  const parts = (path.startsWith('/') ? path : `${cwd}/${path}`).split('/');
  const stack = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') stack.pop(); else stack.push(p);
  }
  return `/${stack.join('/')}`;
}

function node(abs) {
  let n = FS;
  for (const p of abs.split('/').filter(Boolean)) {
    if (!isDir(n) || !(p in n)) return undefined;
    n = n[p];
  }
  return n;
}

function walk(abs, fn) {
  const n = node(abs);
  fn(abs, n);
  if (isDir(n)) for (const k of Object.keys(n).sort()) walk(abs === '/' ? `/${k}` : `${abs}/${k}`, fn);
}

function lsLong(name, n) {
  const dir = isDir(n);
  const size = dir ? 0 : n.length;
  return `${dir ? 'drwxr-xr-x' : '-rw-r--r--'}    ${dir ? 2 : 1} root     root      ${String(size).padStart(8)} Mar  4 09:21 ${name}`;
}

function grepLines(text, pat, flags) {
  const re = new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags.i ? 'i' : '');
  return text.split('\n').filter((l, i, a) => !(i === a.length - 1 && l === '') && re.test(l) !== !!flags.v);
}

export const SHELL_HELP = [
  'Built-in commands:',
  '------------------',
  '\tcd echo exit help pwd',
  '',
  'BusyBox v1.35.0 applets:',
  '\tcat find grep hostname id ls more mount reboot uname whoami',
];

// Runs one shell line. sh = { cwd }. Returns { out: string[], action: null | 'clear' | 'panic' | 'reboot' }.
export function shellExec(line, sh) {
  const res = { out: [], action: null };
  const stages = splitOutside(line, '|');
  let stdin = null;
  for (let i = 0; i < stages.length; i++) {
    const w = words(stages[i].trim(), (k) => ({ HOME: '/root', PWD: sh.cwd, PATH: '/usr/bin:/bin:/usr/sbin:/sbin' })[k]);
    if (!w.length) { stdin = []; continue; }
    const r = runApplet(w, sh, stdin);
    if (r.action) { res.action = r.action; res.out = r.out; return res; }
    stdin = r.out;
  }
  res.out = stdin || [];
  return res;
}

function runApplet([cmd, ...args], sh, stdin) {
  const out = [];
  const flags = {};
  const pos = [];
  for (const a of args) {
    if (/^-[a-zA-Z]+$/.test(a) && cmd !== 'echo') for (const f of a.slice(1)) flags[f] = true;
    else pos.push(a);
  }
  const name = cmd.split('/').pop();
  switch (name) {
    case 'pwd': out.push(sh.cwd); break;
    case 'cd': {
      const target = resolve(sh.cwd, pos[0] || '/root');
      if (!isDir(node(target))) out.push(`/bin/sh: cd: can't cd to ${pos[0]}: No such file or directory`);
      else sh.cwd = target;
      break;
    }
    case 'echo': out.push(args.join(' ')); break;
    case 'help': out.push(...SHELL_HELP); break;
    case 'id': out.push('uid=0(root) gid=0(root) groups=0(root)'); break;
    case 'whoami': out.push('root'); break;
    case 'hostname': out.push('(none)'); break;
    case 'uname': out.push(flags.a ? 'Linux (none) 5.15.71-vlt #1 SMP PREEMPT Mon Mar 4 09:21:07 UTC 2024 armv7l GNU/Linux' : 'Linux'); break;
    case 'mount': out.push('/dev/root on / type ext4 (ro,relatime)', 'devtmpfs on /dev type devtmpfs (rw,relatime,size=119824k,nr_inodes=29956,mode=755)'); break;
    case 'ps': out.push('PID   USER     TIME  COMMAND', 'ps: can\'t open \'/proc\': No such file or directory'); break;
    case 'dmesg': out.push('dmesg: klogctl: Function not implemented'); break;
    case 'clear': return { out, action: 'clear' };
    case 'exit': return { out: ['[   61.402113] Kernel panic - not syncing: Attempted to kill init! exitcode=0x00000000', '[   61.409876] ---[ end Kernel panic - not syncing: Attempted to kill init! exitcode=0x00000000 ]---'], action: 'panic' };
    case 'reboot': return { out: ['reboot: Restarting system'], action: 'reboot' };
    case 'vi':
    case 'nano':
    case 'less':
      out.push(name === 'vi' ? 'vi: can\'t read user input' : `/bin/sh: ${name}: not found`);
      break;
    case 'ls': {
      const targets = pos.length ? pos : ['.'];
      targets.forEach((p, idx) => {
        const abs = resolve(sh.cwd, p);
        const n = node(abs);
        if (n === undefined) { out.push(`ls: ${p}: No such file or directory`); return; }
        if (!isDir(n)) { out.push(flags.l ? lsLong(p, n) : p); return; }
        if (targets.length > 1) { if (idx) out.push(''); out.push(`${p}:`); }
        let names = Object.keys(n).sort();
        if (!flags.a) names = names.filter((x) => !x.startsWith('.'));
        else names = ['.', '..', ...names];
        if (flags.l) out.push(...names.map((x) => lsLong(x, x === '.' || x === '..' ? {} : n[x])));
        else if (names.length) out.push(names.join('  '));
      });
      break;
    }
    case 'cat':
    case 'more': {
      if (!pos.length && stdin) { out.push(...stdin); break; }
      for (const p of pos) {
        const n = node(resolve(sh.cwd, p));
        if (n === undefined) out.push(`${name}: can't open '${p}': No such file or directory`);
        else if (isDir(n)) out.push(`${name}: read error: Is a directory`);
        else out.push(...n.replace(/\n$/, '').split('\n'));
      }
      break;
    }
    case 'find': {
      const start = pos.find((p) => !p.startsWith('-')) || '.';
      const ni = args.indexOf('-name');
      const pat = ni >= 0 ? args[ni + 1] : null;
      const re = pat ? new RegExp(`^${pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`) : null;
      const abs = resolve(sh.cwd, start);
      if (node(abs) === undefined) { out.push(`find: ${start}: No such file or directory`); break; }
      walk(abs, (p) => {
        const shown = start.startsWith('/') ? p : p.replace(abs === '/' ? /^\// : new RegExp(`^${abs}`), start === '.' ? './' : `${start}/`).replace('.//', './');
        if (!re || re.test(p.split('/').pop())) out.push(shown || start);
      });
      break;
    }
    case 'grep': {
      const [pat, ...files] = pos;
      if (pat == null) { out.push('BusyBox v1.35.0 multi-call binary.', '', 'Usage: grep [-HhnlLoqvsrRiwFE] PATTERN [FILE]...'); break; }
      if (!files.length) {
        if (stdin) out.push(...grepLines(stdin.join('\n'), pat, flags));
        break;
      }
      const many = files.length > 1 || flags.r || flags.R;
      for (const f of files) {
        const abs = resolve(sh.cwd, f);
        const n = node(abs);
        if (n === undefined) { out.push(`grep: ${f}: No such file or directory`); continue; }
        if (isDir(n)) {
          if (!(flags.r || flags.R)) { out.push(`grep: ${f}: Is a directory`); continue; }
          walk(abs, (p, m) => {
            if (isDir(m) || m === BIN || m.startsWith('\x7fELF')) return;
            for (const l of grepLines(m, pat, flags)) out.push(`${f.startsWith('/') ? p : p.replace(abs, f)}:${l}`);
          });
        } else {
          for (const l of grepLines(n, pat, flags)) out.push(many ? `${f}:${l}` : l);
        }
      }
      break;
    }
    default:
      out.push(`/bin/sh: ${cmd}: not found`);
  }
  return { out, action: null };
}
