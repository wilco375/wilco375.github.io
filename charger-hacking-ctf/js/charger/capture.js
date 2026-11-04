// Network tap simulation: deterministic packet script for the charger.
// Packets are encoded to real bytes (Ethernet/IPv4/UDP/TCP/DNS/DHCP/ARP/TLS records) for the hex view.
import { WORLD } from '../game/world.js';

const enc = new TextEncoder();
const BCAST_MAC = 'ff:ff:ff:ff:ff:ff';
const NTP_IP = '192.0.2.123';
const C = WORLD;
// Friendly names for the simple view (see cap.n.* in the language files).
const PARTY = {
  [C.chargerIp]: 'charger', [C.chargerMac]: 'charger', '0.0.0.0': 'charger',
  [C.router]: 'router', [C.routerMac]: 'router', [C.serverIp]: 'server', [NTP_IP]: 'time',
  Broadcast: 'all', '255.255.255.255': 'all',
};

// ---------- byte helpers ----------
const u16 = (n) => [(n >> 8) & 255, n & 255];
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const mac = (m) => m.split(':').map((x) => parseInt(x, 16));
const ip4 = (a) => a.split('.').map(Number);
const str = (s) => [...enc.encode(s)];

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(0x5eed);
const randBytes = (n) => Array.from({ length: n }, () => Math.floor(rand() * 256));

function checksum(b) {
  let s = 0;
  for (let i = 0; i < b.length; i += 2) s += (b[i] << 8) + (b[i + 1] || 0);
  while (s >> 16) s = (s & 0xffff) + (s >> 16);
  return ~s & 0xffff;
}

function ethernet(dst, src, type, payload) {
  return [...mac(dst), ...mac(src), ...u16(type), ...payload];
}
let ipId = 0x3a10;
function ipv4(src, dst, proto, payload, ttl = 64) {
  const hdr = [0x45, 0, ...u16(20 + payload.length), ...u16(ipId++ & 0xffff), 0x40, 0, ttl, proto, 0, 0, ...ip4(src), ...ip4(dst)];
  const c = checksum(hdr);
  hdr[10] = c >> 8;
  hdr[11] = c & 255;
  return [...hdr, ...payload];
}
const udp = (sp, dp, payload) => [...u16(sp), ...u16(dp), ...u16(8 + payload.length), 0, 0, ...payload];
function tcp(sp, dp, seq, ack, flags, payload = [], win = 64240) {
  return [...u16(sp), ...u16(dp), ...u32(seq), ...u32(ack), 0x50, flags, ...u16(win), ...randBytes(2), 0, 0, ...payload];
}
const dnsName = (name) => [...name.split('.').flatMap((l) => [l.length, ...str(l)]), 0];

function dnsMsg({ id, response = false, name, qtype = 1, answers = [], flags }) {
  const f = flags ?? (response ? 0x8180 : 0x0100);
  const out = [...u16(id), ...u16(f), ...u16(1), ...u16(answers.length), 0, 0, 0, 0, ...dnsName(name), ...u16(qtype), 0, 1];
  for (const a of answers) out.push(0xc0, 0x0c, ...u16(1), 0, 1, ...u32(a.ttl), 0, 4, ...ip4(a.ip));
  return out;
}

function dhcpMsg({ op, xid, type, yiaddr = '0.0.0.0', reqIp = null }) {
  const opts = [53, 1, type];
  if (op === 1) {
    opts.push(61, 7, 1, ...mac(C.chargerMac));
    if (reqIp) opts.push(50, 4, ...ip4(reqIp), 54, 4, ...ip4(C.router));
    opts.push(12, C.chargerHost.length, ...str(C.chargerHost));
    opts.push(55, 7, 1, 3, 6, 12, 15, 28, 42);
  } else {
    opts.push(54, 4, ...ip4(C.router), 51, 4, ...u32(86400), 1, 4, 255, 255, 255, 0, 3, 4, ...ip4(C.router), 6, 4, ...ip4(C.dnsServer));
  }
  opts.push(255);
  return [op, 1, 6, 0, ...u32(xid), 0, 0, 0, 0, 0, 0, 0, 0, ...ip4(yiaddr), ...ip4(op === 2 ? C.router : '0.0.0.0'), 0, 0, 0, 0,
    ...mac(C.chargerMac), ...new Array(10).fill(0), ...new Array(192).fill(0), 0x63, 0x82, 0x53, 0x63, ...opts];
}

function arpMsg(op, sha, spa, tha, tpa) {
  return [0, 1, 8, 0, 6, 4, 0, op, ...mac(sha), ...ip4(spa), ...mac(tha), ...ip4(tpa), ...new Array(18).fill(0)];
}

function tlsRecord(type, body, version = [3, 3]) {
  return [type, ...version, ...u16(body.length), ...body];
}

function clientHello(sni) {
  const suites = [0xc02f, 0xc030, 0xc02b, 0xc02c, 0x009e, 0x009c, 0x003c, 0x002f, 0x00ff].flatMap(u16);
  const sniExt = [0, 0, ...u16(sni.length + 5), ...u16(sni.length + 3), 0, ...u16(sni.length), ...str(sni)];
  const groups = [0, 0x0a, 0, 8, 0, 6, 0, 0x17, 0, 0x18, 0, 0x1d];
  const points = [0, 0x0b, 0, 2, 1, 0];
  const sigs = [0, 0x0d, 0, 10, 0, 8, 4, 1, 5, 1, 8, 4, 4, 3];
  const exts = [...sniExt, ...groups, ...points, ...sigs];
  const hello = [3, 3, ...randBytes(32), 0, ...u16(suites.length), ...suites, 1, 0, ...u16(exts.length), ...exts];
  return tlsRecord(0x16, [1, 0, ...u16(hello.length), ...hello], [3, 1]);
}

function serverHelloFlight() {
  const sh = [2, 0, 0, 0x4d, 3, 3, ...randBytes(32), 0x20, ...randBytes(32), 0xc0, 0x2f, 0, ...u16(5), 0xff, 1, 0, 1, 0];
  // Certificates are sent in clear text in TLS 1.2: the subject name is readable.
  const certBody = [...randBytes(96), ...str('csms.voltaris.energy'), ...randBytes(40), ...str('Voltaris Energy B.V.'), ...randBytes(60), ...str('csms.voltaris.energy'), ...randBytes(180)];
  const cert = [11, 0, ...u16(certBody.length + 6), 0, ...u16(certBody.length + 3), 0, ...u16(certBody.length), ...certBody];
  const ske = [12, 0, 1, 0x28, ...randBytes(296)];
  return [...tlsRecord(0x16, sh), ...tlsRecord(0x16, cert), ...tlsRecord(0x16, ske), ...tlsRecord(0x16, [14, 0, 0, 0])];
}

const appData = (n) => tlsRecord(0x17, randBytes(n));

// ---------- packet construction ----------
let tcpState = { cseq: 1000, sseq: 5000, port: 49732 };

function mk(kind, o) {
  return { kind, ...o };
}

// Build frames for the charger's boot sequence starting at time t0 (seconds).
function chargerSequence(t0) {
  const xid = 0x6b8e21f4;
  const port = 49700 + Math.floor(rand() * 900);
  tcpState = { cseq: Math.floor(rand() * 2 ** 31), sseq: Math.floor(rand() * 2 ** 31), port };
  const s = [];
  s.push(mk('dhcp', { t: t0 + 0.0, op: 1, xid, type: 1, info: `DHCP Discover - Transaction ID 0x${xid.toString(16)}` }));
  s.push(mk('dhcp', { t: t0 + 0.12, op: 2, xid, type: 2, info: `DHCP Offer    - Transaction ID 0x${xid.toString(16)}` }));
  s.push(mk('dhcp', { t: t0 + 0.15, op: 1, xid, type: 3, info: `DHCP Request  - Transaction ID 0x${xid.toString(16)}` }));
  s.push(mk('dhcp', { t: t0 + 0.21, op: 2, xid, type: 5, info: `DHCP ACK      - Transaction ID 0x${xid.toString(16)}` }));
  s.push(mk('arp', { t: t0 + 0.4, op: 1 }));
  s.push(mk('arp', { t: t0 + 0.41, op: 2 }));
  s.push(...dnsPair(t0 + 0.6, 0x1a2b, 'pool.ntp.org', NTP_IP, 300));
  s.push(mk('ntp', { t: t0 + 0.7, dir: 'out' }));
  s.push(mk('ntp', { t: t0 + 0.73, dir: 'in' }));
  s.push(...dnsPair(t0 + 1.3, 0x3f7c, C.domain, C.serverIp, 60));
  s.push(...tlsHandshake(t0 + 1.4));
  return s;
}

function dnsPair(t, id, name, answer, ttl) {
  return [
    mk('dns', { t, id, name, response: false }),
    mk('dns', { t: t + 0.031, id, name, response: true, answer, ttl }),
  ];
}

function tlsHandshake(t) {
  const st = tcpState;
  const out = [];
  out.push(mk('tcp', { t, dir: 'out', flags: 0x02, info: 'SYN' }));
  out.push(mk('tcp', { t: t + 0.028, dir: 'in', flags: 0x12, info: 'SYN, ACK' }));
  out.push(mk('tcp', { t: t + 0.029, dir: 'out', flags: 0x10, info: 'ACK', opened: true }));
  out.push(mk('tls', { t: t + 0.04, dir: 'out', payload: clientHello(C.domain), info: 'Client Hello (SNI=csms.voltaris.energy)', hello: true }));
  out.push(mk('tcp', { t: t + 0.068, dir: 'in', flags: 0x10, info: 'ACK' }));
  out.push(mk('tls', { t: t + 0.1, dir: 'in', payload: serverHelloFlight(), info: 'Server Hello, Certificate, Server Key Exchange, Server Hello Done', cert: true }));
  out.push(mk('tcp', { t: t + 0.101, dir: 'out', flags: 0x10, info: 'ACK' }));
  out.push(mk('tls', { t: t + 0.15, dir: 'out', payload: [...tlsRecord(0x16, [16, 0, 0, 0x42, 0x41, ...randBytes(65)]), ...tlsRecord(0x14, [1]), ...tlsRecord(0x16, randBytes(40))], info: 'Client Key Exchange, Change Cipher Spec, Encrypted Handshake Message' }));
  out.push(mk('tls', { t: t + 0.19, dir: 'in', payload: [...tlsRecord(0x14, [1]), ...tlsRecord(0x16, randBytes(40))], info: 'Change Cipher Spec, Encrypted Handshake Message' }));
  out.push(mk('tls', { t: t + 0.22, dir: 'out', payload: appData(517), info: 'Application Data' }));
  out.push(mk('tls', { t: t + 0.27, dir: 'in', payload: appData(245), info: 'Application Data' }));
  out.push(mk('tls', { t: t + 0.3, dir: 'out', payload: appData(389), info: 'Application Data' }));
  out.push(mk('tls', { t: t + 0.36, dir: 'in', payload: appData(173), info: 'Application Data' }));
  out.push(mk('tcp', { t: t + 0.361, dir: 'out', flags: 0x10, info: 'ACK' }));
  return out;
}

function heartbeat(t) {
  return [
    mk('tls', { t, dir: 'out', payload: appData(61), info: 'Application Data' }),
    mk('tls', { t: t + 0.034, dir: 'in', payload: appData(93), info: 'Application Data' }),
    mk('tcp', { t: t + 0.035, dir: 'out', flags: 0x10, info: 'ACK' }),
  ];
}

// Encode a packet spec into a display packet with bytes + protocol tree.
function finalize(p) {
  const st = tcpState;
  let bytes;
  let src;
  let dst;
  let proto;
  let info = p.info || '';
  let app = null;   // protocol-specific tree node
  let l4 = null;
  let l4Len = 0;
  let domainHit = false;
  let plain = null;  // plain-language description: {key, ...params} → cap.p.<key>
  let facts = [];    // [[cap.f.<key>, value]] shown in the simple detail panel

  const tcpFrame = (dir, flags, payload) => {
    const out = dir === 'out';
    const seq = out ? st.cseq : st.sseq;
    const ack = out ? st.sseq : st.cseq;
    const seg = tcp(out ? st.port : 443, out ? 443 : st.port, seq, flags & 0x02 && !(flags & 0x10) ? 0 : ack, flags, payload);
    const adv = payload.length + (flags & 0x02 ? 1 : 0);
    if (out) st.cseq = (st.cseq + adv) >>> 0; else st.sseq = (st.sseq + adv) >>> 0;
    src = out ? C.chargerIp : C.serverIp;
    dst = out ? C.serverIp : C.chargerIp;
    l4 = { label: `Transmission Control Protocol, Src Port: ${out ? st.port : 443}, Dst Port: ${out ? 443 : st.port}, Seq: ${seq}, Len: ${payload.length}`, children: [
      `Source Port: ${out ? st.port : 443}`, `Destination Port: ${out ? 443 : st.port}`, `Sequence Number (raw): ${seq}`,
      `Flags: 0x${flags.toString(16).padStart(3, '0')} (${tcpFlagNames(flags)})`, 'Window: 64240', '[Checksum Status: Unverified]'] };
    l4Len = 20;
    return ethernet(out ? C.routerMac : C.chargerMac, out ? C.chargerMac : C.routerMac, 0x0800, ipv4(src, dst, 6, seg, out ? 64 : 52));
  };

  switch (p.kind) {
    case 'dhcp': {
      const out = p.op === 1;
      const msg = dhcpMsg({ op: p.op, xid: p.xid, type: p.type, yiaddr: out ? '0.0.0.0' : C.chargerIp, reqIp: p.type === 3 ? C.chargerIp : null });
      src = out ? '0.0.0.0' : C.router;
      dst = out ? '255.255.255.255' : C.chargerIp;
      bytes = ethernet(out ? BCAST_MAC : C.chargerMac, out ? C.chargerMac : C.routerMac, 0x0800, ipv4(src, dst, 17, udp(out ? 68 : 67, out ? 67 : 68, msg)));
      proto = 'DHCP';
      l4 = udpNode(out ? 68 : 67, out ? 67 : 68, msg.length);
      l4Len = 8;
      const names = { 1: 'Discover', 2: 'Offer', 3: 'Request', 5: 'ACK' };
      plain = { key: `dhcp${p.type}`, ip: C.chargerIp };
      facts = p.type === 1 ? [['host', C.chargerHost]] : [['ip', C.chargerIp]];
      app = { label: `Dynamic Host Configuration Protocol (${names[p.type]})`, open: true, children: [
        `Message type: ${out ? 'Boot Request (1)' : 'Boot Reply (2)'}`, `Transaction ID: 0x${p.xid.toString(16)}`,
        `Your (client) IP address: ${out ? '0.0.0.0' : C.chargerIp}`, `Client MAC address: ${C.chargerMac}`,
        `Option: (53) DHCP Message Type (${names[p.type]})`,
        out ? `Option: (12) Host Name: ${C.chargerHost}` : `Option: (6) Domain Name Server: ${C.dnsServer}`,
        out ? 'Option: (55) Parameter Request List' : `Option: (3) Router: ${C.router}`] };
      break;
    }
    case 'arp': {
      const req = p.op === 1;
      bytes = ethernet(req ? BCAST_MAC : C.chargerMac, req ? C.chargerMac : C.routerMac, 0x0806,
        req ? arpMsg(1, C.chargerMac, C.chargerIp, '00:00:00:00:00:00', C.router) : arpMsg(2, C.routerMac, C.router, C.chargerMac, C.chargerIp));
      src = req ? C.chargerMac : C.routerMac;
      dst = req ? 'Broadcast' : C.chargerMac;
      proto = 'ARP';
      info = req ? `Who has ${C.router}? Tell ${C.chargerIp}` : `${C.router} is at ${C.routerMac}`;
      plain = { key: req ? 'arpReq' : 'arpRep', ip: C.router };
      app = { label: `Address Resolution Protocol (${req ? 'request' : 'reply'})`, open: true, children: [
        `Opcode: ${req ? 'request (1)' : 'reply (2)'}`, `Sender IP address: ${req ? C.chargerIp : C.router}`, `Target IP address: ${req ? C.router : C.chargerIp}`] };
      break;
    }
    case 'dns': {
      const q = !p.response;
      const msg = dnsMsg({ id: p.id, response: p.response, name: p.name, answers: p.response ? [{ ip: p.answer, ttl: p.ttl }] : [] });
      src = q ? C.chargerIp : C.dnsServer;
      dst = q ? C.dnsServer : C.chargerIp;
      const cport = 40000 + (p.id % 20000);
      bytes = ethernet(q ? C.routerMac : C.chargerMac, q ? C.chargerMac : C.routerMac, 0x0800, ipv4(src, dst, 17, udp(q ? cport : 53, q ? 53 : cport, msg)));
      proto = 'DNS';
      l4 = udpNode(q ? cport : 53, q ? 53 : cport, msg.length);
      l4Len = 8;
      const idHex = `0x${p.id.toString(16).padStart(4, '0')}`;
      info = q ? `Standard query ${idHex} A ${p.name}` : `Standard query response ${idHex} A ${p.name} A ${p.answer}`;
      plain = q ? { key: 'dnsQ', name: p.name } : { key: 'dnsR', name: p.name, ip: p.answer };
      facts = q ? [['name', p.name]] : [['name', p.name], ['answer', p.answer]];
      const query = { label: `${p.name}: type A, class IN`, open: true, children: [`Name: ${p.name}`, `[Name Length: ${p.name.length}]`, `[Label Count: ${p.name.split('.').length}]`, 'Type: A (1) (Host Address)', 'Class: IN (0x0001)'] };
      const children = [`Transaction ID: ${idHex}`, `Flags: ${q ? '0x0100 Standard query' : '0x8180 Standard query response, No error'}`, 'Questions: 1', `Answer RRs: ${q ? 0 : 1}`,
        { label: 'Queries', open: true, children: [query] }];
      if (!q) children.push({ label: 'Answers', open: true, children: [{ label: `${p.name}: type A, class IN, addr ${p.answer}`, open: true, children: [`Name: ${p.name}`, 'Type: A (1)', `Time to live: ${p.ttl} (${p.ttl} seconds)`, 'Data length: 4', `Address: ${p.answer}`] }] });
      app = { label: `Domain Name System (${q ? 'query' : 'response'})`, open: true, children };
      domainHit = p.name === C.domain;
      break;
    }
    case 'ntp': {
      const out = p.dir === 'out';
      const msg = [out ? 0x23 : 0x24, out ? 0 : 2, 6, 0xe9, ...randBytes(44)];
      src = out ? C.chargerIp : NTP_IP;
      dst = out ? NTP_IP : C.chargerIp;
      bytes = ethernet(out ? C.routerMac : C.chargerMac, out ? C.chargerMac : C.routerMac, 0x0800, ipv4(src, dst, 17, udp(123, 123, msg)));
      proto = 'NTP';
      l4 = udpNode(123, 123, msg.length);
      l4Len = 8;
      info = `NTP Version 4, ${out ? 'client' : 'server'}`;
      plain = { key: out ? 'ntpOut' : 'ntpIn' };
      app = { label: 'Network Time Protocol (NTP Version 4, ' + (out ? 'client)' : 'server)'), open: true, children: [`Mode: ${out ? 'client (3)' : 'server (4)'}`, `Peer Clock Stratum: ${out ? 'unspecified (0)' : 'secondary reference (2)'}`] };
      break;
    }
    case 'tcp': {
      bytes = tcpFrame(p.dir, p.flags, []);
      proto = 'TCP';
      const out = p.dir === 'out';
      info = `${out ? st.port : 443} → ${out ? 443 : st.port} [${p.info}] Win=64240 Len=0`;
      plain = { key: p.info === 'SYN' ? 'tcpSyn' : p.info === 'SYN, ACK' ? 'tcpSynAck' : p.opened ? 'tcpOpen' : 'tcpAck' };
      break;
    }
    case 'tls': {
      bytes = tcpFrame(p.dir, 0x18, p.payload);
      proto = 'TLSv1.2';
      const records = [];
      if (p.hello) {
        records.push({ label: 'TLSv1.2 Record Layer: Handshake Protocol: Client Hello', open: true, children: [
          'Content Type: Handshake (22)', 'Version: TLS 1.0 (0x0301)',
          { label: 'Handshake Protocol: Client Hello', open: true, children: ['Handshake Type: Client Hello (1)', 'Version: TLS 1.2 (0x0303)', 'Cipher Suites (9 suites)',
            { label: `Extension: server_name (len=${C.domain.length + 5}) name=${C.domain}`, open: true, children: ['Type: server_name (0)',
              { label: 'Server Name Indication extension', open: true, children: ['Server Name Type: host_name (0)', `Server Name length: ${C.domain.length}`, `Server Name: ${C.domain}`] }] },
            'Extension: supported_groups (len=8)', 'Extension: ec_point_formats (len=2)', 'Extension: signature_algorithms (len=10)'] }] });
        domainHit = true;
        plain = { key: 'tlsHello', name: C.domain };
        facts = [['sni', C.domain]];
      } else if (p.cert) {
        records.push('TLSv1.2 Record Layer: Handshake Protocol: Server Hello');
        records.push({ label: 'TLSv1.2 Record Layer: Handshake Protocol: Certificate', open: true, children: [
          { label: 'Certificate: subject: CN=csms.voltaris.energy, O=Voltaris Energy B.V.', children: ['issuer: CN=R11, O=Let\'s Encrypt', 'validity: 2026-08-14 to 2026-11-12', 'subjectAltName: DNS:csms.voltaris.energy'] }] });
        records.push('TLSv1.2 Record Layer: Handshake Protocol: Server Key Exchange');
        records.push('TLSv1.2 Record Layer: Handshake Protocol: Server Hello Done');
        domainHit = true;
        plain = { key: 'tlsCert', name: C.domain };
        facts = [['certFor', C.domain], ['certOrg', 'Voltaris Energy B.V.'], ['certIssuer', 'Let\'s Encrypt']];
      } else if (p.info.startsWith('Application')) {
        const hex = p.payload.slice(5, 21).map((b) => b.toString(16).padStart(2, '0')).join('');
        records.push({ label: 'TLSv1.2 Record Layer: Application Data Protocol: Hypertext Transfer Protocol', open: true, children: [
          'Content Type: Application Data (23)', 'Version: TLS 1.2 (0x0303)', `Length: ${p.payload.length - 5}`, `Encrypted Application Data: ${hex}…`, '[Application Data Protocol: Hypertext Transfer Protocol]'] });
        plain = { key: p.dir === 'out' ? 'tlsDataOut' : 'tlsDataIn' };
      } else {
        records.push(...p.info.split(', ').map((x) => `TLSv1.2 Record Layer: ${x}`));
        plain = { key: p.dir === 'out' ? 'tlsKeys' : 'tlsReady' };
      }
      app = { label: 'Transport Layer Security', open: true, children: records };
      break;
    }
    default:
      throw new Error(`unknown packet kind ${p.kind}`);
  }

  const len = bytes.length;
  const isArp = proto === 'ARP';
  const ethDst = isArp && dst === 'Broadcast' ? BCAST_MAC : null;
  const tree = [
    { label: `Frame: ${len} bytes on wire (${len * 8} bits), ${len} bytes captured (${len * 8} bits) on interface tap0`, range: [0, len], children: [`Arrival Time (relative): ${p.t.toFixed(6)} s`, `Frame Length: ${len} bytes`, `[Protocols in frame: ${protoStack(proto)}]`] },
    { label: `Ethernet II, Src: ${hexMac(bytes, 6)}, Dst: ${ethDst || hexMac(bytes, 0)}`, range: [0, 14], children: [`Destination: ${hexMac(bytes, 0)}`, `Source: ${hexMac(bytes, 6)}`, `Type: ${isArp ? 'ARP (0x0806)' : 'IPv4 (0x0800)'}`] },
  ];
  let off = 14;
  if (!isArp) {
    tree.push({ label: `Internet Protocol Version 4, Src: ${src}, Dst: ${dst}`, range: [14, 34], children: ['Version: 4', 'Header Length: 20 bytes (5)', `Total Length: ${len - 14}`, `Time to Live: ${bytes[22]}`, `Protocol: ${bytes[23] === 6 ? 'TCP (6)' : 'UDP (17)'}`, `Source Address: ${src}`, `Destination Address: ${dst}`] });
    off = 34;
    if (l4) { l4.range = [off, off + l4Len]; tree.push(l4); off += l4Len; }
  }
  if (app) { app.range = [off, len]; tree.push(app); }

  return {
    time: p.t, src, dst, proto, len, info, bytes: Uint8Array.from(bytes), tree, domainHit,
    plain, facts, from: PARTY[src] || null, to: PARTY[dst] || null,
  };
}

function udpNode(sp, dp, plen) {
  return { label: `User Datagram Protocol, Src Port: ${sp}, Dst Port: ${dp}`, children: [`Source Port: ${sp}`, `Destination Port: ${dp}`, `Length: ${plen + 8}`, 'Checksum: 0x0000 [zero-value ignored]'] };
}
function tcpFlagNames(f) {
  const n = [];
  if (f & 0x02) n.push('SYN');
  if (f & 0x10) n.push('ACK');
  if (f & 0x08) n.push('PSH');
  if (f & 0x01) n.push('FIN');
  return n.join(', ');
}
function hexMac(b, o) {
  return Array.from(b.slice(o, o + 6), (x) => x.toString(16).padStart(2, '0')).join(':');
}
function protoStack(p) {
  return ({ ARP: 'eth:ethertype:arp', DNS: 'eth:ethertype:ip:udp:dns', DHCP: 'eth:ethertype:ip:udp:dhcp', NTP: 'eth:ethertype:ip:udp:ntp', TCP: 'eth:ethertype:ip:tcp', 'TLSv1.2': 'eth:ethertype:ip:tcp:tls' })[p] || p;
}

// ---------- live capture ----------
// Emits packets in real time. `online` drives the charger script.
const NET_UP_DELAY = 1.5; // seconds between power-on and the first packet

export function createCapture(onPacket) {
  const t0 = performance.now();
  const now = () => (performance.now() - t0) / 1000;
  let pending = [];        // specs not yet emitted, sorted by t
  let no = 0;
  let onlineSince = null;
  let nextHeartbeat = 0;
  let nextDns = 0;

  function schedule(specs) {
    pending.push(...specs);
    pending.sort((a, b) => a.t - b.t);
  }

  const timer = setInterval(() => {
    const t = now();
    if (onlineSince != null) {
      if (t >= nextHeartbeat) { schedule(heartbeat(t)); nextHeartbeat = t + 10; }
      if (t >= nextDns) { schedule([...dnsPair(t, Math.floor(rand() * 0xffff), C.domain, C.serverIp, 60)]); nextDns = t + 60; }
    }
    while (pending.length && pending[0].t <= t) {
      const spec = pending.shift();
      if (spec.charger && onlineSince == null) continue; // charger lost power before sending
      const pkt = finalize(spec);
      pkt.no = ++no;
      onPacket(pkt);
    }
  }, 50);

  return {
    setOnline(online) {
      if (online && onlineSince == null) {
        onlineSince = now();
        // Short boot delay before the network comes up.
        const seq = chargerSequence(onlineSince + NET_UP_DELAY).map((s) => ({ ...s, charger: true }));
        schedule(seq);
        nextHeartbeat = onlineSince + NET_UP_DELAY + 12;
        nextDns = onlineSince + NET_UP_DELAY + 61;
      } else if (!online && onlineSince != null) {
        onlineSince = null;
        pending = pending.filter((s) => !s.charger);
        nextHeartbeat = Infinity;
        nextDns = Infinity;
      }
    },
    dispose() { clearInterval(timer); },
  };
}

// Wireshark-ish display filter. Returns {test(pkt), valid}.
export function compileFilter(expr) {
  const e = expr.trim().toLowerCase();
  if (!e) return { valid: true, test: () => true };
  const protoMap = {
    dns: ['DNS'], dhcp: ['DHCP'], bootp: ['DHCP'], arp: ['ARP'], ntp: ['NTP'],
    tls: ['TLSv1.2'], ssl: ['TLSv1.2'], tcp: ['TCP', 'TLSv1.2'], udp: ['DNS', 'DHCP', 'NTP'],
    ip: ['DNS', 'DHCP', 'NTP', 'TCP', 'TLSv1.2'], http: [], eth: null,
  };
  if (e in protoMap) {
    const list = protoMap[e];
    return { valid: true, test: (p) => list === null || list.includes(p.proto) };
  }
  const m = e.match(/^ip\.(addr|src|dst)\s*==\s*([\d.]+)$/);
  if (m) {
    const [, f, a] = m;
    return { valid: true, test: (p) => (f === 'addr' ? p.src === a || p.dst === a : f === 'src' ? p.src === a : p.dst === a) };
  }
  const port = e.match(/^(tcp|udp)\.port\s*==\s*(\d+)$/);
  if (port) {
    const n = Number(port[2]);
    return { valid: true, test: (p) => p.info.includes(String(n)) || (n === 53 && p.proto === 'DNS') || (n === 443 && p.proto.startsWith('TLS')) };
  }
  const contains = e.match(/^(?:frame|dns\.qry\.name|tls\.handshake\.extensions_server_name)\s+contains\s+"?([^"]+)"?$/);
  const needle = contains ? contains[1] : e;
  // Free text also matches the plain-language description and device names (p.extra).
  return { valid: !!contains, loose: !contains, test: (p) => `${p.info} ${p.src} ${p.dst} ${p.proto} ${p.extra || ''}`.toLowerCase().includes(needle) };
}
