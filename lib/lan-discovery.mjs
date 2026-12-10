import dgram from 'node:dgram';
import os from 'node:os';
import { APP_VERSION } from './app-version.mjs';

export const DISCOVERY_PORT = Number(process.env.NEXUS_DISCOVERY_PORT || 7779);

function getSubnetBroadcasts() {
  const out = new Set(['255.255.255.255']);
  const nets = os.networkInterfaces();
  for (const [name, list] of Object.entries(nets)) {
    if (/vethernet|wsl|docker|vmware|virtualbox|vbox|loopback|tailscale|wireguard|zerotier|hamachi|bluetooth/i.test(name)) continue;
    for (const ni of list || []) {
      if (ni.family !== 'IPv4' || ni.internal || !ni.address || !ni.netmask) continue;
      if (ni.address.startsWith('169.254.')) continue;
      try {
        const ip = ni.address.split('.').map(Number);
        const mask = ni.netmask.split('.').map(Number);
        const bcast = ip.map((o, i) => (o | (~mask[i] & 255))).join('.');
        out.add(bcast);
      } catch {}
    }
  }
  return [...out];
}

/**
 * Zero-config LAN Auto-Discovery Beacon & Responder (UDP 7779).
 * Lets the Knit Android app find & connect to this PC in <200ms over Wi-Fi
 * with ZERO QR scanning, ZERO IP typing, ZERO PIN, and ZERO USB!
 */
export class LanDiscovery {
  constructor(getPayload) {
    this.getPayload = getPayload;
    this.sock = null;
    this._timer = null;
    this._retryTimer = null;
    this._stopped = false;
  }

  _buildPacket() {
    try {
      const data = this.getPayload();
      return Buffer.from(JSON.stringify({
        app: 'Knit',
        version: APP_VERSION,
        ...data,
      }), 'utf8');
    } catch {
      return null;
    }
  }

  start() {
    if (this.sock || this._stopped) return;
    if (this._retryTimer) { clearTimeout(this._retryTimer); this._retryTimer = null; }
    try {
      const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      s.on('error', () => {
        try { s.close(); } catch {}
        if (this.sock === s) this.sock = null;
        if (!this._stopped && !this._retryTimer) {
          this._retryTimer = setTimeout(() => { this._retryTimer = null; this.start(); }, 3000);
        }
      });
      s.on('message', (msg, rinfo) => {
        const txt = msg.toString('utf8').trim();
        if (!txt.startsWith('KNIT_DISCOVER')) return;
        const pkt = this._buildPacket();
        if (!pkt) return;
        try { s.send(pkt, 0, pkt.length, rinfo.port, rinfo.address); } catch {}
      });
      s.bind(DISCOVERY_PORT, () => {
        try { s.setBroadcast(true); } catch {}
        this._broadcastNow();
        if (this._timer) clearInterval(this._timer);
        this._timer = setInterval(() => this._broadcastNow(), 2500);
      });
      this.sock = s;
    } catch {
      if (!this._stopped && !this._retryTimer) {
        this._retryTimer = setTimeout(() => { this._retryTimer = null; this.start(); }, 3000);
      }
    }
  }

  _broadcastNow() {
    if (!this.sock) return;
    const pkt = this._buildPacket();
    if (!pkt) return;
    for (const addr of getSubnetBroadcasts()) {
      try { this.sock.send(pkt, 0, pkt.length, DISCOVERY_PORT, addr); } catch {}
    }
  }

  stop() {
    this._stopped = true;
    if (this._retryTimer) { clearTimeout(this._retryTimer); this._retryTimer = null; }
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
    if (this.sock) {
      try { this.sock.close(); } catch {}
      this.sock = null;
    }
  }
}
