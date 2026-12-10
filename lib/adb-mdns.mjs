import dgram from 'node:dgram';
import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import os from 'node:os';

const MDNS_ADDR = '224.0.0.251';
const MDNS_PORT = 5353;

function isPrivateLanIpv4(ip) {
  if (!ip || typeof ip !== 'string') return false;
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const a = Number(m[1]), b = Number(m[2]), c = Number(m[3]), d = Number(m[4]);
  if (a > 255 || b > 255 || c > 255 || d > 255) return false;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

function encodeDnsName(name) {
  const parts = String(name || '').split('.').filter(Boolean);
  const chunks = [];
  for (const p of parts) {
    const b = Buffer.from(p, 'utf8').subarray(0, 63);
    if (!b.length) continue;
    chunks.push(Buffer.from([b.length]), b);
  }
  chunks.push(Buffer.from([0]));
  return Buffer.concat(chunks);
}

function buildQuery(entries, unicastResponse = false, txId = 0) {
  const hdr = Buffer.alloc(12);
  hdr.writeUInt16BE(txId & 0xffff, 0);
  hdr.writeUInt16BE(0, 2); // Standard query
  hdr.writeUInt16BE(entries.length, 4); // QDCOUNT
  const qclass = unicastResponse ? 0x8001 : 0x0001; // IN + optional QU (Unicast-Response) bit!
  const qs = [];
  for (const e of entries) {
    const qname = encodeDnsName(typeof e === 'string' ? e : e.name);
    const qtype = typeof e === 'string' ? 12 : (e.type || 12);
    const tail = Buffer.alloc(4);
    tail.writeUInt16BE(qtype, 0); // PTR=12, SRV=33, A=1
    tail.writeUInt16BE(qclass, 2);
    qs.push(qname, tail);
  }
  return Buffer.concat([hdr, ...qs]);
}

function buildPtrQuery(serviceNames, unicastResponse = false) {
  return buildQuery(serviceNames.map((name) => ({ name, type: 12 })), unicastResponse);
}

function getLanIpv4Addresses() {
  const out = [];
  try {
    const ifaces = os.networkInterfaces();
    for (const list of Object.values(ifaces)) {
      for (const a of (list || [])) {
        if (a.family === 'IPv4' && !a.internal && a.address && !a.address.startsWith('169.254.')) {
          out.push(a.address);
        }
      }
    }
  } catch {}
  return out;
}

function readDnsName(buf, offset, depth = 0) {
  if (depth > 12 || offset >= buf.length) return { name: '', next: buf.length };
  const labels = [];
  let pos = offset;
  let jumped = false;
  let nextPos = offset;

  while (pos < buf.length) {
    const len = buf[pos];
    if (len === 0) {
      if (!jumped) nextPos = pos + 1;
      break;
    }
    if ((len & 0xc0) === 0xc0) {
      if (pos + 1 >= buf.length) break;
      const ptr = ((len & 0x3f) << 8) | buf[pos + 1];
      if (!jumped) nextPos = pos + 2;
      jumped = true;
      const sub = readDnsName(buf, ptr, depth + 1);
      if (sub.name) labels.push(sub.name);
      break;
    }
    pos++;
    if (pos + len > buf.length) break;
    labels.push(buf.subarray(pos, pos + len).toString('utf8'));
    pos += len;
    if (!jumped) nextPos = pos;
  }
  return { name: labels.join('.'), next: nextPos };
}

export function parseMdnsPacket(buf, rinfoAddress = '') {
  if (buf.length < 12) return null;
  const qd = buf.readUInt16BE(4);
  const an = buf.readUInt16BE(6);
  const ns = buf.readUInt16BE(8);
  const ar = buf.readUInt16BE(10);
  let off = 12;

  for (let i = 0; i < qd; i++) {
    const r = readDnsName(buf, off);
    off = r.next + 4;
    if (off > buf.length) return null;
  }

  const srvs = []; // { name, port, target }
  const ptrInstances = []; // instance FQDN needing follow-up SRV query if no SRV bundled
  const ips = new Map(); // host -> ipv4

  const totalRecs = an + ns + ar;
  for (let i = 0; i < totalRecs && off + 10 <= buf.length; i++) {
    const nr = readDnsName(buf, off);
    off = nr.next;
    if (off + 10 > buf.length) break;
    const type = buf.readUInt16BE(off);
    const rdlen = buf.readUInt16BE(off + 8);
    off += 10;
    const rStart = off;
    const rEnd = off + rdlen;
    if (rEnd > buf.length) break;

    if (type === 12 && rdlen >= 2) {
      // PTR record -> capture instance FQDN for follow-up SRV lookup (fixes Realme/ColorOS PTR-only replies!)
      const targetName = readDnsName(buf, rStart).name;
      const low = targetName.toLowerCase();
      if (low.includes('_adb-tls-pairing._tcp') || low.includes('_adb-tls-connect._tcp') || low.includes('_adb._tcp')) {
        ptrInstances.push(targetName);
      }
    } else if (type === 33 && rdlen >= 6) {
      // SRV record: priority(2), weight(2), port(2), target(name)
      const port = buf.readUInt16BE(rStart + 4);
      const tgt = readDnsName(buf, rStart + 6).name.toLowerCase();
      srvs.push({ name: nr.name, port, target: tgt });
    } else if (type === 1 && rdlen === 4) {
      // A record (IPv4)
      const ip = `${buf[rStart]}.${buf[rStart + 1]}.${buf[rStart + 2]}.${buf[rStart + 3]}`;
      ips.set(nr.name.toLowerCase(), ip);
    }
    off = rEnd;
  }

  const found = [];
  const srvNames = new Set();
  for (const s of srvs) {
    srvNames.add(s.name.toLowerCase());
    const lower = s.name.toLowerCase();
    let kind = null;
    if (lower.includes('_adb-tls-pairing._tcp')) kind = 'pair';
    else if (lower.includes('_adb-tls-connect._tcp') || lower.includes('_adb._tcp')) kind = 'connect';
    if (!kind) continue;

    const ip = ips.get(s.target) || rinfoAddress;
    if (!isPrivateLanIpv4(ip) || !Number.isInteger(s.port) || s.port < 1 || s.port > 65535) continue;
    const instanceName = s.name.split('.')[0].slice(0, 80);
    found.push({
      name: instanceName,
      kind,
      tls: lower.includes('_adb-tls-connect._tcp') || lower.includes('_adb-tls-pairing._tcp'),
      ip,
      port: s.port,
      ipPort: `${ip}:${s.port}`,
      seenAt: Date.now(),
    });
  }
  found._unresolvedPtrs = ptrInstances.filter((p) => !srvNames.has(p.toLowerCase())).slice(0, 6);
  found._ips = ips;
  return found;
}

export class AdbMdnsWatcher extends EventEmitter {
  constructor() {
    super();
    this.sock = null;
    this._uniSock = null; // Ephemeral unicast UDP socket -> bypasses router Wi-Fi↔Ethernet multicast drops!
    this.services = new Map(); // key: kind + '|' + ipPort -> service
    this._hostIps = new Map(); // hostname -> { ip, ts }
    this._peerIps = new Set(); // Active LAN neighbor IPs (from arp -a + known phones) for direct unicast port 5353 queries
    this._lastArpAt = 0;
    this._txSeq = 1;
    this._queryTimer = null;
  }

  addPeerIp(ip) {
    const clean = String(ip || '').trim();
    if (!isPrivateLanIpv4(clean) || clean.endsWith('.255')) return;
    if (this._peerIps.size >= 128 && !this._peerIps.has(clean)) {
      this._peerIps.delete(this._peerIps.values().next().value);
    }
    this._peerIps.add(clean);
  }

  refreshArpPeers(force = false) {
    const now = Date.now();
    if (!force && now - this._lastArpAt < 8000) return;
    this._lastArpAt = now;
    const hostIps = new Set(getLanIpv4Addresses());
    const prefixes = [...hostIps].map((ip) => ip.split('.').slice(0, 3).join('.') + '.');
    if (!prefixes.length) return;
    execFile('arp', ['-a'], { windowsHide: true, timeout: 2500 }, (err, stdout) => {
      if (err || !stdout) return;
      for (const line of stdout.split(/\r?\n/)) {
        // Locale-independent ARP line match (works on English, Arabic, French, German Windows!)
        const m = line.match(/^\s*(\d+\.\d+\.\d+\.\d+)\s+([0-9a-f]{2}(?:-[0-9a-f]{2}){5})\s+/i);
        if (!m) continue;
        const ip = m[1];
        const mac = m[2].toLowerCase();
        if (mac === 'ff-ff-ff-ff-ff-ff' || mac.startsWith('01-00-5e-') || mac.startsWith('33-33-')) continue;
        if (hostIps.has(ip) || ip.endsWith('.1') || ip.endsWith('.255') || ip.startsWith('169.254.')) continue;
        if (prefixes.some((p) => ip.startsWith(p))) {
          this._peerIps.add(ip);
        }
      }
    });
  }

  _sendOnAllLanIfaces(pkt) {
    if (!this.sock) return;
    const addrs = getLanIpv4Addresses();
    if (!addrs.length) {
      try { this.sock.send(pkt, 0, pkt.length, MDNS_PORT, MDNS_ADDR); } catch {}
      return;
    }
    for (const addr of addrs) {
      try {
        this.sock.setMulticastInterface(addr);
        this.sock.send(pkt, 0, pkt.length, MDNS_PORT, MDNS_ADDR);
      } catch {}
    }
  }

  _sendDirectUnicast(entries, targetIps = null) {
    if (!this._uniSock) return;
    const targets = targetIps ? [...targetIps] : [...this._peerIps];
    if (!targets.length) return;
    const hostIps = new Set(getLanIpv4Addresses());
    // Send single-question legacy unicast DNS-SD queries (maximum compatibility with Android mdnsd on Vivo/Realme/Samsung!)
    for (const entry of entries) {
      const txId = (this._txSeq = (this._txSeq + 1) & 0x7fff) || 1;
      const pkt = buildQuery([entry], false, txId);
      for (const ip of targets) {
        if (!ip || hostIps.has(ip)) continue;
        try { this._uniSock.send(pkt, 0, pkt.length, MDNS_PORT, ip); } catch {}
      }
    }
  }

  _handleIncomingPacket(msg, rinfo, viaUnicast = false) {
    if (!rinfo?.address || !isPrivateLanIpv4(rinfo.address)) return;
    const list = parseMdnsPacket(msg, rinfo.address);
    if (!list) return;
    this.addPeerIp(rinfo.address);
    if (list._ips?.size) {
      const now = Date.now();
      for (const [host, ip] of list._ips) {
        if (isPrivateLanIpv4(ip)) {
          if (this._hostIps.size >= 128 && !this._hostIps.has(host)) {
            this._hostIps.delete(this._hostIps.keys().next().value);
          }
          this._hostIps.set(host, { ip, ts: now });
        }
      }
    }
    if (list._unresolvedPtrs?.length) {
      for (const fqdn of list._unresolvedPtrs) {
        this.queryInstance(fqdn, viaUnicast && rinfo.address ? [rinfo.address] : null);
      }
    }
    if (!list.length) return;
    for (const svc of list) {
      const key = `${svc.kind}|${svc.ipPort}`;
      if (this.services.size >= 64 && !this.services.has(key)) {
        this.services.delete(this.services.keys().next().value);
      }
      this.services.set(key, svc);
      this.emit('service', svc);
    }
  }

  start() {
    if (this.sock || this._uniSock) return;
    this.refreshArpPeers(true);

    // 1. Ephemeral Unicast UDP socket (bypasses router multicast drops between Ethernet PC and Wi-Fi phones!)
    try {
      const uni = dgram.createSocket('udp4');
      this._uniSock = uni;
      uni.on('error', () => {
        try { uni.close(); } catch {}
        this._uniSock = null;
      });
      uni.on('message', (msg, rinfo) => this._handleIncomingPacket(msg, rinfo, true));
      const primaryLan = getLanIpv4Addresses()[0];
      uni.bind(0, primaryLan || undefined, () => {
        setTimeout(() => this.queryNow(), 150);
      });
    } catch {
      this._uniSock = null;
    }

    // 2. Standard Multicast UDP 5353 listener socket
    try {
      const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      this.sock = sock;

      sock.on('error', () => {
        try { sock.close(); } catch {}
        this.sock = null;
      });

      sock.on('message', (msg, rinfo) => this._handleIncomingPacket(msg, rinfo, false));

      sock.bind(MDNS_PORT, () => {
        try { sock.addMembership(MDNS_ADDR); } catch {}
        for (const addr of getLanIpv4Addresses()) {
          try { sock.addMembership(MDNS_ADDR, addr); } catch {}
        }
        try { sock.setMulticastTTL(255); } catch {}
        this.queryNow();
      });

      this._queryTimer = setInterval(() => {
        const now = Date.now();
        for (const [k, v] of this.services) {
          if (now - v.seenAt > 35000) this.services.delete(k);
        }
        for (const [h, info] of this._hostIps) {
          if (now - info.ts > 120000) this._hostIps.delete(h);
        }
        if (this._activeScan) {
          this.refreshArpPeers(false);
          this.queryNow();
        }
      }, 3500);
    } catch {
      this.sock = null;
    }
  }

  setActiveScan(enabled) {
    this._activeScan = !!enabled;
    if (this._activeScan) {
      this.refreshArpPeers(false);
      this.queryNow();
    }
  }

  queryInstance(fqdn, targetIps = null) {
    if (!fqdn) return;
    const entries = [{ name: fqdn, type: 33 }, { name: fqdn, type: 1 }];
    if (this.sock) {
      this._sendOnAllLanIfaces(buildQuery(entries, true));
      this._sendOnAllLanIfaces(buildQuery(entries, false));
    }
    this._sendDirectUnicast(entries, targetIps);
  }

  queryNow() {
    this.refreshArpPeers(false);
    const names = [
      '_adb-tls-pairing._tcp.local',
      '_adb-tls-connect._tcp.local',
      '_adb._tcp.local',
    ];
    if (this.sock) {
      this._sendOnAllLanIfaces(buildPtrQuery(names, true));
      this._sendOnAllLanIfaces(buildPtrQuery(names, false));
    }
    // Direct unicast to every active LAN device on UDP 5353 -> instant discovery even when router blocks multicast!
    this._sendDirectUnicast([
      { name: '_adb-tls-pairing._tcp.local', type: 12 },
      { name: '_adb-tls-connect._tcp.local', type: 12 },
    ]);
  }

  getServices() {
    const now = Date.now();
    const out = [];
    for (const [k, v] of this.services) {
      if (now - v.seenAt > 45000) {
        this.services.delete(k);
        continue;
      }
      out.push(v);
    }
    return out;
  }

  stop() {
    if (this._queryTimer) { clearInterval(this._queryTimer); this._queryTimer = null; }
    if (this.sock) {
      try { this.sock.close(); } catch {}
      this.sock = null;
    }
    if (this._uniSock) {
      try { this._uniSock.close(); } catch {}
      this._uniSock = null;
    }
  }
}
