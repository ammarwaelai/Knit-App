import { spawn, execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import crypto from 'node:crypto';
import net from 'node:net';
import { AdbMdnsWatcher } from './adb-mdns.mjs';
import { findBundledTool } from './app-paths.mjs';

function findWinGetTool(folderPattern, fileName) {
  const base = join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  if (!existsSync(base)) return null;
  try {
    const dirs = readdirSync(base).filter((d) => d.toLowerCase().includes(folderPattern.toLowerCase()));
    for (const d of dirs) {
      const root = join(base, d);
      const stack = [root];
      while (stack.length) {
        const cur = stack.pop();
        let items = [];
        try { items = readdirSync(cur, { withFileTypes: true }); } catch { continue; }
        for (const it of items) {
          const full = join(cur, it.name);
          if (it.isDirectory()) stack.push(full);
          else if (it.name.toLowerCase() === fileName.toLowerCase()) return full;
        }
      }
    }
  } catch {}
  return null;
}

export class AndroidBridge extends EventEmitter {
  constructor(opts = {}) {
    super();
    this.getConfig = opts.getConfig || (() => ({}));
    this.saveConfig = opts.saveConfig || (() => {});
    this.getHostIps = opts.getHostIps || (() => []);
    // IMPORTANT: Always check Knit's bundled tools/scrcpy FIRST (self-contained Windows Installer!),
    // then WinGet's scrcpy adb.exe so scrcpy & Knit share ONE daemon.
    this.adbPath = findBundledTool('scrcpy/adb.exe', 'adb.exe')
      || findWinGetTool('scrcpy', 'adb.exe')
      || findWinGetTool('PlatformTools', 'adb.exe')
      || 'adb';
    this.scrcpyPath = findBundledTool('scrcpy/scrcpy.exe', 'scrcpy.exe')
      || findWinGetTool('scrcpy', 'scrcpy.exe')
      || 'scrcpy';
    this.scrcpyServerPath = findBundledTool('scrcpy/scrcpy-server', 'scrcpy-server')
      || findWinGetTool('scrcpy', 'scrcpy-server')
      || null;
    this.scrcpyVersion = '5.0.1';

    this.activeSerial = null;
    this.streamMode = 'idle'; // 'idle' | 'scrcpy' | 'fallback'
    this.videoWidth = 0;
    this.videoHeight = 0;
    this.deviceName = '';

    this._serverProc = null;
    this._tcpServer = null;
    this._activeSockName = null;
    this._videoSock = null;
    this._ctrlSock = null;
    this._fallbackTimer = null;
    this._localPort = 27183;
    this._clipSeq = 1n;
    this.lastAndroidClipboard = '';
    this._clipJarPushedSerials = new Set();
    this._pendingClipGet = null;
    this._pendingClipAck = null;
    this._popoutProc = null;
    this._camPopoutProc = null;
    this._camSrvProc = null;
    this._camTcpSrv = null;
    this._camVideoSock = null;
    this._camSockName = null;
    this._camActiveSerial = null;
    this._camShieldSerial = null;
    this._camWatchdog = null;
    this._camLastFrameAt = 0;
    this._camRestartCount = 0;
    this.directCamState = null; // { running, facing, size, fps, torch, mirror, rotate, width, height }
    this._daemonPromise = null;
    this._diagBusy = false;
    this._lastDiag = null;
    this._usbAutoPromoted = new Set();
    this._lastSavedTryAt = 0;
    this._knownConnected = new Set();
    this._knownPhoneIp = '';
    this._sendBtnCache = new Map();

    // Zero-typing Automatic Android QR Pairing + mDNS auto-connect!
    this._qrSession = null; // { name, password, payload, pairingBusy, pairedIp }
    this._qrPollTimer = null;
    this._qrTriedPairs = new Map(); // ipPort -> lastTs
    this._connectedIps = new Set();
    this._connectingIps = new Set();
    this._revokedIps = new Map(); // ip -> ts (revoked/unauthorized Wi-Fi TLS phones — 60s quiet backoff!)
    this._revokedEndpoints = new Map(); // ipPort -> ts (specific revoked endpoint e.g. :5555)
    this._announcedIps = new Map(); // ip -> ts (prevent duplicate auto_connected toast spam!)
    this._autoConnAttempted = new Map(); // ipPort -> lastTs
    this._unpairedMdnsIps = new Map(); // ip -> lastRejectedTs (phone has Wireless Debugging ON, just needs 1-time trust on this new PC!)
    this.mdnsWatcher = new AdbMdnsWatcher();
    this.mdnsWatcher.on('service', (svc) => this._onMdnsService(svc));
    this.mdnsWatcher.start();

    this._detectScrcpyVersion();
    this.ensureDaemon().then(() => this.tryReconnectSaved(null, true)).catch(() => {});
  }

  setKnownPhoneIp(ip) {
    if (ip && !this._isHostIp(ip)) {
      const clean = String(ip).trim();
      const changed = this._knownPhoneIp !== clean;
      this._knownPhoneIp = clean;
      this.mdnsWatcher.addPeerIp(clean);
      if (changed) {
        // Only send a passive mDNS query — NEVER force-connect or wipe _revokedIps (prevents "Allow USB debugging?" popups on unpaired/revoked phones!)
        this.mdnsWatcher.queryNow();
      }
    }
  }

  _rememberWirelessEndpoint(endpoint) {
    if (!endpoint || !endpoint.includes(':')) return;
    const ip = endpoint.split(':')[0];
    if (this._isHostIp(ip)) return;
    try {
      const cfg = this.getConfig() || {};
      if (cfg.lastAdbWirelessAddr !== endpoint) {
        this.saveConfig({ lastAdbWirelessAddr: endpoint });
      }
    } catch {}
  }

  _isHostIp(ip) {
    if (!ip) return false;
    if (ip === '127.0.0.1' || ip === 'localhost' || ip === '0.0.0.0') return true;
    try {
      const hosts = this.getHostIps() || [];
      return hosts.includes(ip);
    } catch { return false; }
  }

  async _verifyAuthorizedAndMark(serial, ip, isTls = !String(serial).endsWith(':5555')) {
    let lastState = 'unknown';
    // Android 11–16 Wireless Debugging TLS handshake takes 200ms–1800ms after `adb connect` returns!
    // Poll `get-state` patiently while `offline` / connecting so Realme & Vivo never get prematurely disconnected!
    for (let attempt = 0; attempt < 7; attempt++) {
      try {
        const st = (await this._execAdb(['-s', serial, 'get-state'], 2200)).trim().toLowerCase();
        lastState = st;
        if (st === 'device') {
          this._knownConnected.add(serial);
          if (ip) {
            this._connectedIps.add(ip);
            this._revokedIps.delete(ip);
            this._unpairedMdnsIps.delete(ip);
          }
          this._revokedEndpoints.delete(serial);
          return 'device';
        }
        if (st === 'unauthorized') break;
      } catch (e) {
        const msg = String(e?.message || '').toLowerCase();
        if (msg.includes('unauthorized')) { lastState = 'unauthorized'; break; }
        if (msg.includes('offline')) lastState = 'offline';
      }
      if (attempt < 6) await new Promise((r) => setTimeout(r, 350));
    }
    // Unauthorized / revoked / persistently offline on Wi-Fi -> disconnect ghost immediately and back off quietly!
    if (serial.includes(':') || serial.includes('._adb')) {
      await this._execAdb(['disconnect', serial], 2500).catch(() => {});
      this._knownConnected.delete(serial);
      if (lastState === 'unauthorized') {
        this._revokedEndpoints.set(serial, Date.now());
        try {
          if (this.getConfig()?.lastAdbWirelessAddr === serial) {
            this.saveConfig({ lastAdbWirelessAddr: '' });
          }
        } catch {}
        if (ip) {
          this._unpairedMdnsIps.set(ip, Date.now());
          this._revokedIps.set(ip, Date.now());
        }
      } else {
        // Still offline after 2.4s (e.g. stale port / screen locked) -> short per-endpoint cooldown
        this._autoConnAttempted.set(serial, Date.now() + 8000);
      }
    }
    return lastState;
  }

  _emitAutoConnectedOnce(serial, ip) {
    const key = ip || serial;
    const prev = this._announcedIps.get(key) || 0;
    if (Date.now() - prev < 45000) return;
    this._announcedIps.set(key, Date.now());
    this.emit('auto_connected', { serial, ip });
  }

  async _disconnectGhostsForIp(ip) {
    if (!ip) return;
    const live = await this.listDevices();
    for (const d of live) {
      if (d.transport === 'wifi' && d.state !== 'device' && (d.ip === ip || d.serial.startsWith(ip + ':'))) {
        await this._execAdb(['disconnect', d.serial], 2500).catch(() => {});
        this._knownConnected.delete(d.serial);
      }
    }
  }

  async _waitAndConnectPairedPhone(ip, forQrSession = false) {
    if (!ip) return null;
    this._revokedIps.delete(ip);
    this._unpairedMdnsIps.delete(ip);
    this._announcedIps.delete(ip);
    for (const k of [...this._revokedEndpoints.keys()]) {
      if (k.startsWith(ip + ':')) this._revokedEndpoints.delete(k);
    }
    for (const k of [...this._autoConnAttempted.keys()]) {
      if (k.startsWith(ip + ':')) this._autoConnAttempted.delete(k);
    }
    // Clear stale pre-pairing mDNS entries for this IP so we connect cleanly to the freshly advertised post-pair port!
    for (const [k, v] of [...this.mdnsWatcher.services.entries()]) {
      if (v.ip === ip) this.mdnsWatcher.services.delete(k);
    }

    // Step 0: Disconnect any pre-existing `offline` / `unauthorized` Wi-Fi ghost for this phone
    // (CRITICAL: fixes Realme staying stuck on `<ip>:<port> offline` after QR pairing!)
    await this._disconnectGhostsForIp(ip);

    for (let attempt = 0; attempt < 12; attempt++) {
      this.mdnsWatcher.queryNow();
      await new Promise((r) => setTimeout(r, attempt === 0 ? 500 : 800));

      // 1) Check if adb.exe v37's built-in OpenScreen daemon ALREADY auto-connected this phone!
      const liveDevs = await this.listDevices();
      const alreadyLive = liveDevs.find((d) => d.state === 'device' && (d.ip === ip || d.serial.startsWith(ip + ':')));
      if (alreadyLive) {
        this._rememberWirelessEndpoint(alreadyLive.serial);
        if (forQrSession && this._qrSession && this._qrSession.pairedIp === ip) {
          this._qrSession.state = 'connected';
          this._qrSession.message = `تم الربط بنجاح (${alreadyLive.model})! التحكم الكامل جاهز الآن.`;
          this.emit('qr_status', { ...this._qrSession, serial: alreadyLive.serial });
        }
        this._emitAutoConnectedOnce(alreadyLive.serial, ip);
        return alreadyLive.serial;
      }

      // Disconnect any newly created offline/unauthorized ghost for this IP so `adb connect` runs a fresh TLS handshake!
      for (const ghost of liveDevs) {
        if (ghost.transport === 'wifi' && ghost.state !== 'device' && (ghost.ip === ip || ghost.serial.startsWith(ip + ':'))) {
          await this._execAdb(['disconnect', ghost.serial], 2500).catch(() => {});
        }
      }

      // 2) Find freshly advertised TLS Wireless Debugging connect ports STRICTLY for this IP!
      // NEVER touch legacy non-TLS :5555 (_adb._tcp) here — hitting :5555 triggers unwanted "Allow USB debugging?" popups!
      const rawMdns = [...this.mdnsWatcher.getServices(), ...(await this.discoverMdns())];
      const candidates = rawMdns
        .filter((s) => s.kind === 'connect' && s.tls === true && !s.ipPort.endsWith(':5555') && (s.ip === ip || s.ipPort.startsWith(ip + ':')));
      const triedPorts = new Set();
      for (const connSvc of candidates) {
        if (triedPorts.has(connSvc.ipPort)) continue;
        triedPorts.add(connSvc.ipPort);
        try {
          const cOut = await this._execAdb(['connect', connSvc.ipPort], 5000);
          const low = cOut.toLowerCase();
          if (low.includes('connected') && !low.includes('cannot') && !low.includes('failed') && !low.includes('refused')) {
            const st = await this._verifyAuthorizedAndMark(connSvc.ipPort, ip, !!connSvc.tls);
            if (st === 'device') {
              this._rememberWirelessEndpoint(connSvc.ipPort);
              if (forQrSession && this._qrSession && this._qrSession.pairedIp === ip) {
                this._qrSession.state = 'connected';
                this._qrSession.message = `تم الربط بنجاح (${connSvc.ipPort})! التحكم الكامل جاهز الآن.`;
                this.emit('qr_status', { ...this._qrSession, serial: connSvc.ipPort });
              }
              this._emitAutoConnectedOnce(connSvc.ipPort, ip);
              return connSvc.ipPort;
            }
          }
        } catch {}
      }
    }
    if (forQrSession && this._qrSession && this._qrSession.pairedIp === ip && this._qrSession.state !== 'connected') {
      this._qrSession.message = 'تم الاقتران وحفظ الكمبيوتر على موبايلك! اقفل وافتح Wireless Debugging مرة أو اضغط فحص الأجهزة للاتصال فوراً.';
      this._qrSession.pairingBusy = false;
      this.emit('qr_status', { ...this._qrSession });
    }
    return null;
  }

  async tryReconnectSaved(knownPhoneIp = null, force = false) {
    if (!force && Date.now() - this._lastSavedTryAt < 15000) return false;
    this._lastSavedTryAt = Date.now();
    const candidates = [];
    const saved = this.getConfig()?.lastAdbWirelessAddr;
    // NEVER blindly probe legacy :5555 in background (hitting :5555 on a revoked/unpaired phone pops up "Allow USB debugging?" repeatedly!)
    if (saved && saved.includes(':') && !saved.endsWith(':5555')) candidates.push(saved);
    if (!candidates.length) return false;
    await this.ensureDaemon();
    for (const addr of candidates) {
      const ip = addr.split(':')[0];
      if (this._isHostIp(ip)) continue;
      if (this._connectedIps.has(ip)) continue;
      const revIpAt = this._revokedIps.get(ip) || 0;
      const revEpAt = this._revokedEndpoints.get(addr) || 0;
      if (!force && (Date.now() - revIpAt < 30 * 60 * 1000 || Date.now() - revEpAt < 30 * 60 * 1000)) continue;
      try {
        const out = await this._execAdb(['connect', addr], 3000);
        const low = out.toLowerCase();
        if (low.includes('connected') && !low.includes('already connected') && !low.includes('cannot') && !low.includes('refused') && !low.includes('failed')) {
          const st = await this._verifyAuthorizedAndMark(addr, ip, true);
          if (st === 'device') {
            this._rememberWirelessEndpoint(addr);
            this._emitAutoConnectedOnce(addr, ip);
            return true;
          }
        }
      } catch {}
    }
    return false;
  }

  getOrCreateQrPairing() {
    if (!this._qrSession || this._qrSession.state !== 'waiting' || Date.now() - this._qrSession.createdAt > 3 * 60 * 1000) {
      // Compact guaranteed QR Version 3 (29x29 big chunky squares) following canonical Android Studio schema!
      const name = 'studio-' + crypto.randomBytes(4).toString('hex');
      const password = String(crypto.randomInt(10000000, 99999999));
      this._qrTriedPairs.clear();
      this._qrSession = {
        name,
        password,
        payload: `WIFI:T:ADB;S:${name};P:${password};;`,
        createdAt: Date.now(),
        pairingBusy: false,
        pairedIp: null,
        state: 'waiting', // waiting | pairing | paired | connected | error
        message: '',
      };
    }
    this.mdnsWatcher.start();
    this.mdnsWatcher.refreshArpPeers(true);
    this.mdnsWatcher.queryNow();
    this.mdnsWatcher.queryInstance(`${this._qrSession.name}._adb-tls-pairing._tcp.local`);
    this._startQrMdnsPoll();
    return this._qrSession;
  }

  _startQrMdnsPoll() {
    if (this._qrPollTimer) clearInterval(this._qrPollTimer);
    let ticks = 0;
    let pollInFlight = false;
    this._qrPollTimer = setInterval(async () => {
      ticks++;
      if (!this._qrSession || this._qrSession.state === 'connected' || ticks > 360) {
        clearInterval(this._qrPollTimer);
        this._qrPollTimer = null;
        return;
      }
      this.mdnsWatcher.queryNow();
      if (this._qrSession?.name) {
        this.mdnsWatcher.queryInstance(`${this._qrSession.name}._adb-tls-pairing._tcp.local`);
      }
      if (pollInFlight) return;
      pollInFlight = true;
      try {
        const svcs = await this.discoverMdns();
        for (const s of svcs) {
          if (s.kind === 'pair') {
            await this._onMdnsService({ ...s, ip: s.ip || s.ipPort.split(':')[0] });
          }
        }
      } catch {} finally {
        pollInFlight = false;
      }
    }, 500);
  }

  resetQrPairing() {
    this._qrSession = null;
    this._qrTriedPairs.clear();
    return this.getOrCreateQrPairing();
  }

  async _onMdnsService(svc) {
    if (!svc) return;
    // 1. Handle active QR Code Pairing automatically!
    // Match exact `studio-xxxxxxxx` first; also safely accept freshly advertised non-old-`studio-` OEM pairing services!
    if (svc.kind === 'pair' && this._qrSession && !this._qrSession.pairingBusy && this._qrSession.state === 'waiting') {
      const sName = String(svc.name || '').toLowerCase();
      const qName = String(this._qrSession.name || '').toLowerCase();
      const exactMatch = !!(qName && (sName === qName || sName.includes(qName) || sName.startsWith(qName)));
      const freshOemMatch = !exactMatch && !sName.startsWith('studio-') && (svc.seenAt || Date.now()) >= (this._qrSession.createdAt - 1000);
      const lastTry = this._qrTriedPairs.get(svc.ipPort) || 0;
      if ((exactMatch || freshOemMatch) && (Date.now() - lastTry > 3500)) {
        const activeSess = this._qrSession;
        this._qrTriedPairs.set(svc.ipPort, Date.now());
        activeSess.pairingBusy = true;
        activeSess.state = 'pairing';
        activeSess.message = `تم التقاط موبايلك (${svc.ipPort}) — جاري الاقتران التلقائي...`;
        this.emit('qr_status', { ...activeSess });
        try {
          await this.ensureDaemon();
          let pairedOk = false;
          let lastErrMsg = '';
          // Auto-retry up to 4 times (defeats Android 11–16 race where mdnsd announces port 150–800ms before adbd TLS accepts!)
          for (let tryNum = 0; tryNum < 4; tryNum++) {
            if (this._qrSession !== activeSess) return;
            if (tryNum > 0) await new Promise((r) => setTimeout(r, 350 * tryNum));
            try {
              const out = await this._execAdb(['pair', svc.ipPort, activeSess.password], 10000);
              if (out.toLowerCase().includes('successfully')) {
                pairedOk = true;
                break;
              }
              lastErrMsg = out;
              // Wrong password / explicit rejection shouldn't spin retries
              if (out.toLowerCase().includes('wrong password') || out.toLowerCase().includes('failed: wrong')) break;
            } catch (err) {
              lastErrMsg = err.message || 'Pairing failed';
            }
          }
          if (this._qrSession !== activeSess) return;
          if (pairedOk) {
            activeSess.state = 'paired';
            activeSess.pairedIp = svc.ip;
            activeSess.message = 'تم الاقتران بنجاح! جاري الاتصال التلقائي بالموبايل...';
            this.emit('qr_status', { ...activeSess });
            // Disconnect any stale offline ghost & wait up to ~10s for freshly advertised TLS port OR adb.exe v37 auto-connect!
            this._waitAndConnectPairedPhone(svc.ip, true).catch(() => {});
          } else {
            // Keep session alive (`waiting`) so re-scanning works immediately without needing Refresh QR!
            activeSess.state = 'waiting';
            activeSess.pairingBusy = false;
            activeSess.message = lastErrMsg ? `تعذر الاقتران (${lastErrMsg}) — جرّب المسح مرة أخرى أو استخدم الربط بالكود` : '';
            this.emit('qr_status', { ...activeSess });
          }
        } catch (err) {
          if (this._qrSession === activeSess) {
            activeSess.state = 'waiting';
            activeSess.pairingBusy = false;
            activeSess.message = err.message || '';
            this.emit('qr_status', { ...activeSess });
          }
        }
        return;
      }
    }

    // 2. Auto-connect ONLY authorized TLS Wireless Debugging phones (_adb-tls-connect._tcp)!
    //    NEVER auto-connect legacy non-TLS _adb._tcp (:5555) — connecting to :5555 on a revoked/unpaired phone pops up "Allow USB debugging?"!
    //    NEVER spam revoked/unauthorized phones (30-min quiet backoff, cleared immediately when user pairs via QR or Code)!
    if (svc.kind === 'connect') {
      const isTls = svc.tls === true && !svc.ipPort.endsWith(':5555');
      if (!isTls) return;
      if (this._isHostIp(svc.ip)) return;
      if (this._knownConnected.has(svc.ipPort)) return;
      if (this._connectedIps.has(svc.ip)) return;
      if (this._connectingIps.has(svc.ip)) return;
      const revIpAt = this._revokedIps.get(svc.ip) || 0;
      if (Date.now() - revIpAt < 30 * 60 * 1000) return;
      const revEpAt = this._revokedEndpoints.get(svc.ipPort) || 0;
      if (Date.now() - revEpAt < 30 * 60 * 1000) return;
      const last = this._autoConnAttempted.get(svc.ipPort) || 0;
      if (Date.now() - last < 10000) return;
      this._autoConnAttempted.set(svc.ipPort, Date.now());
      this._connectingIps.add(svc.ip);
      try {
        await this.ensureDaemon();
        const out = await this._execAdb(['connect', svc.ipPort], 5000);
        const low = out.toLowerCase();
        if (low.includes('connected') && !low.includes('already connected') && !low.includes('cannot') && !low.includes('refused') && !low.includes('failed')) {
          const st = await this._verifyAuthorizedAndMark(svc.ipPort, svc.ip, true);
          if (st === 'device') {
            this._rememberWirelessEndpoint(svc.ipPort);
            this._emitAutoConnectedOnce(svc.ipPort, svc.ip);
          }
        } else if (!low.includes('already connected')) {
          // TLS rejected by unpaired or revoked phone -> quiet 30-min backoff (cleared immediately when user pairs!)
          this._unpairedMdnsIps.set(svc.ip, Date.now());
          this._revokedIps.set(svc.ip, Date.now());
        }
      } catch {
        this._unpairedMdnsIps.set(svc.ip, Date.now());
      } finally {
        this._connectingIps.delete(svc.ip);
      }
    }
  }

  async _tryAutoConnectForIp(ip) {
    return this._waitAndConnectPairedPhone(ip, false);
  }

  ensureDaemon() {
    if (!this._daemonPromise) {
      this._daemonPromise = this._execAdb(['start-server'], 10000).catch(() => {
        this._daemonPromise = null;
      });
    }
    return this._daemonPromise;
  }

  _detectScrcpyVersion() {
    if (!this.scrcpyPath) return;
    execFile(this.scrcpyPath, ['--version'], { windowsHide: true, timeout: 3000 }, (err, stdout) => {
      if (!err && stdout) {
        const m = stdout.match(/scrcpy\s+([\d.]+)/i);
        if (m) this.scrcpyVersion = m[1];
      }
    });
  }

  _execAdb(args, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      execFile(this.adbPath, args, {
        windowsHide: true,
        timeout: timeoutMs,
        maxBuffer: 8 * 1024 * 1024,
        env: { ...process.env, ADB_MDNS_AUTO_CONNECT: 'adb-tls-connect' },
      }, (err, stdout, stderr) => {
        if (err) return reject(new Error((stderr || stdout || err.message).trim()));
        resolve((stdout || '').trim());
      });
    });
  }

  _execAdbBuffer(args, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      execFile(this.adbPath, args, { windowsHide: true, timeout: timeoutMs, encoding: 'buffer', maxBuffer: 12 * 1024 * 1024 }, (err, stdout) => {
        if (err) return reject(err);
        resolve(stdout);
      });
    });
  }

  getToolStatus() {
    return {
      adbAvailable: existsSync(this.adbPath) || this.adbPath === 'adb',
      scrcpyAvailable: existsSync(this.scrcpyPath),
      scrcpyServerAvailable: !!(this.scrcpyServerPath && existsSync(this.scrcpyServerPath)),
      scrcpyVersion: this.scrcpyVersion,
      streaming: this.streamMode !== 'idle',
      streamMode: this.streamMode,
      activeSerial: this.activeSerial,
      videoWidth: this.videoWidth,
      videoHeight: this.videoHeight,
      deviceName: this.deviceName,
      nativeCameraRunning: !!(this._camPopoutProc && !this._camPopoutProc.killed),
    };
  }

  async listDevices() {
    try {
      const out = await this._execAdb(['devices', '-l'], 5000);
      const lines = out.split(/\r?\n/).slice(1).filter((l) => l.trim());
      const rawDevices = [];
      for (const line of lines) {
        const parts = line.trim().split(/\s+/);
        const serial = parts[0];
        const state = parts[1] || 'unknown';
        if (!serial) continue;
        const modelMatch = line.match(/model:(\S+)/);
        const isMdnsSerial = serial.includes('._adb-tls-connect') || serial.includes('._adb.');
        const isIpPortSerial = /^\d+\.\d+\.\d+\.\d+:\d+$/.test(serial);
        const isWifi = isIpPortSerial || serial.includes(':') || isMdnsSerial;
        const info = {
          serial,
          state,
          model: modelMatch ? modelMatch[1].replace(/_/g, ' ') : serial,
          transport: isWifi ? 'wifi' : 'usb',
          hwSerial: null,
          battery: null,
          androidVersion: null,
          ip: isIpPortSerial ? serial.split(':')[0] : null,
          screen: null,
        };
        if (state === 'device') {
          try {
            const [ver, hwSer, bat, wm, ipOut] = await Promise.all([
              this._execAdb(['-s', serial, 'shell', 'getprop', 'ro.build.version.release'], 2500).catch(() => ''),
              this._execAdb(['-s', serial, 'shell', 'getprop', 'ro.serialno'], 2500).catch(() => ''),
              this._execAdb(['-s', serial, 'shell', 'dumpsys', 'battery'], 2500).catch(() => ''),
              this._execAdb(['-s', serial, 'shell', 'wm', 'size'], 2500).catch(() => ''),
              this._execAdb(['-s', serial, 'shell', 'ip', 'route'], 2500).catch(() => ''),
            ]);
            if (ver) info.androidVersion = ver.trim();
            if (hwSer) info.hwSerial = hwSer.trim();
            const bm = bat.match(/level:\s*(\d+)/i);
            if (bm) info.battery = parseInt(bm[1], 10);
            const sm = wm.match(/(\d+)x(\d+)/);
            if (sm) info.screen = `${sm[1]}x${sm[2]}`;
            const ipm = ipOut.match(/src\s+(\d+\.\d+\.\d+\.\d+)/);
            if (ipm) info.ip = ipm[1];
          } catch {}
        }
        rawDevices.push(info);
      }

      // Deduplicate same physical phone appearing on multiple transports (e.g. :40459 + :5555, or ip:port + ._adb-tls-connect._tcp)!
      const rankOf = (d) => {
        if (d.state !== 'device') return 0;
        if (d.transport === 'usb') return 40;
        if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(d.serial) && !d.serial.endsWith(':5555')) return 30;
        if (d.serial.endsWith(':5555')) return 20;
        return 10; // ._adb-tls-connect._tcp
      };
      const byPhone = new Map();
      for (const d of rawDevices) {
        const key = d.hwSerial
          ? `hw:${d.hwSerial}`
          : (d.ip && d.model ? `ipm:${d.ip}|${d.model}` : (d.ip ? `ip:${d.ip}` : `ser:${d.serial}`));
        const prev = byPhone.get(key);
        if (!prev || rankOf(d) > rankOf(prev)) {
          byPhone.set(key, d);
        }
      }
      const deduped = [...byPhone.values()];
      this._connectedIps = new Set(deduped.filter((d) => d.state === 'device' && d.ip).map((d) => d.ip));
      return deduped;
    } catch {
      return [];
    }
  }

  _isValidIpPort(str) {
    const m = String(str || '').trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3}):(\d{1,5})$/);
    if (!m) return false;
    for (let i = 1; i <= 4; i++) {
      const oct = Number(m[i]);
      if (oct < 0 || oct > 255) return false;
    }
    const port = Number(m[5]);
    return port >= 1 && port <= 65535;
  }

  _isValidSerial(str) {
    const s = String(str || '').trim();
    return s.length > 0 && s.length <= 128 && !s.startsWith('-') && /^[A-Za-z0-9._:-]+$/.test(s);
  }

  _isValidPairingCode(str) {
    return /^\d{4,12}$/.test(String(str || '').trim());
  }

  async enableWireless(serial) {
    if (serial && !this._isValidSerial(serial)) throw new Error('Invalid device serial');
    const devices = await this.listDevices();
    const target = serial || devices.find((d) => d.state === 'device' && d.transport === 'usb')?.serial;
    if (!target) throw new Error('No USB Android device connected. Connect via USB first.');
    const dev = devices.find((d) => d.serial === target);
    let ip = dev?.ip;
    if (!ip) {
      const route = await this._execAdb(['-s', target, 'shell', 'ip', 'route'], 3000);
      const m = route.match(/src\s+(\d+\.\d+\.\d+\.\d+)/);
      if (m) ip = m[1];
    }
    if (!ip) throw new Error('Could not detect phone Wi-Fi IP. Make sure phone is on the same Wi-Fi.');
    await this._execAdb(['-s', target, 'tcpip', '5555'], 5000);
    await new Promise((r) => setTimeout(r, 1200));
    const endpoint = `${ip}:5555`;
    const res = await this._execAdb(['connect', endpoint], 6000);
    if (res.toLowerCase().includes('connected') && !res.toLowerCase().includes('cannot')) {
      this._rememberWirelessEndpoint(endpoint);
    }
    return { ok: true, endpoint, message: res };
  }

  async pairWireless(ipPort, code) {
    await this.ensureDaemon();
    const cleanAddr = String(ipPort || '').trim();
    const cleanCode = String(code || '').trim();
    if (!this._isValidIpPort(cleanAddr)) throw new Error('أدخل IP:Port الصحيح من نافذة Pair with pairing code على الموبايل (مثال: 192.168.100.140:37421)');
    const [pairIp, pairPort] = cleanAddr.split(':');
    if (this._isHostIp(pairIp) || pairPort === '7777' || pairPort === '7778') {
      throw new Error('ده عنوان الكمبيوتر! اكتب عنوان وبورت الموبايل اللي ظاهرين جوا Wireless Debugging ← Pair with pairing code على الموبايل نفسه.');
    }
    if (!this._isValidPairingCode(cleanCode)) throw new Error('أدخل رمز الاقتران الصحيح المكون من 6 أرقام من شاشة الموبايل');

    const out = await this._execAdb(['pair', cleanAddr, cleanCode], 12000);
    const ok = out.toLowerCase().includes('successfully');
    let autoConnected = null;

    if (ok) {
      autoConnected = await this._waitAndConnectPairedPhone(pairIp, false);
    }
    return {
      ok,
      pairedIp: ok ? pairIp : null,
      autoConnected,
      message: autoConnected
        ? `تم الربط بنجاح (${autoConnected})! التحكم الكامل جاهز الآن.`
        : (ok ? 'تم الاقتران بنجاح! جاري الاتصال التلقائي بالموبايل...' : out),
    };
  }

  async connectWireless(ipPort) {
    await this.ensureDaemon();
    const cleanAddr = String(ipPort || '').trim();
    if (!this._isValidIpPort(cleanAddr)) throw new Error('أدخل IP:Port الصحيح من صفحة Wireless Debugging على الموبايل (مثال: 192.168.100.140:41235)');
    const [connIp, connPort] = cleanAddr.split(':');
    if (this._isHostIp(connIp) || connPort === '7777' || connPort === '7778') {
      throw new Error('ده عنوان الكمبيوتر! اكتب عنوان وبورت الموبايل من صفحة Wireless Debugging على الموبايل نفسه.');
    }
    const out = await this._execAdb(['connect', cleanAddr], 8000);
    const ok = out.toLowerCase().includes('connected') && !out.toLowerCase().includes('cannot') && !out.toLowerCase().includes('refused');
    if (ok) this._rememberWirelessEndpoint(cleanAddr);
    return { ok, message: out };
  }

  async disconnectWireless(ipPort) {
    const clean = ipPort ? String(ipPort).trim() : '';
    if (clean && !this._isValidSerial(clean)) throw new Error('Invalid endpoint');
    const args = clean ? ['disconnect', clean] : ['disconnect'];
    const out = await this._execAdb(args, 5000);
    return { ok: true, message: out };
  }

  async setupUsbReverse(serial, port = 7777, extraPort = 0) {
    if (serial && !this._isValidSerial(serial)) throw new Error('Invalid device serial');
    const safePort = Math.max(1024, Math.min(65535, Math.floor(Number(port) || 7777)));
    const devices = await this.listDevices();
    const usbOnly = devices.find((d) => d.state === 'device' && d.transport === 'usb');
    const target = serial || usbOnly?.serial || devices.find((d) => d.state === 'device')?.serial;
    if (!target) throw new Error('No Android device connected via USB.');
    const devObj = devices.find((d) => d.serial === target);
    await this._execAdb(['-s', target, 'reverse', `tcp:${safePort}`, `tcp:${safePort}`], 4000);
    if (extraPort && extraPort !== safePort) {
      const safeExtra = Math.max(1024, Math.min(65535, Math.floor(Number(extraPort))));
      await this._execAdb(['-s', target, 'reverse', `tcp:${safeExtra}`, `tcp:${safeExtra}`], 3000).catch(() => {});
    }
    this._lastUsbReverseSerial = target;
    this._lastUsbReverseAt = Date.now();
    return { ok: true, serial: target, model: devObj?.model || 'Android USB', transport: devObj?.transport || 'usb', url: `http://localhost:${safePort}` };
  }

  async ensureUsbReverseQuiet(httpPort = 7777, httpsPort = 7778, force = false) {
    const now = Date.now();
    if (!force && this._lastUsbCheckAt && (now - this._lastUsbCheckAt) < 12000) {
      return { ok: true, usbReady: !!this._lastUsbReverseReady, serial: this._lastUsbReverseSerial || '', model: this._lastUsbModel || '' };
    }
    this._lastUsbCheckAt = now;
    try {
      const devices = await this.listDevices();
      const usbDev = devices.find((d) => d.state === 'device' && d.transport === 'usb');
      if (!usbDev) {
        this._lastUsbReverseReady = false;
        this._lastUsbReverseSerial = '';
        this._lastUsbModel = '';
        return { ok: true, usbReady: false, serial: '', model: '' };
      }
      if (force || !this._lastUsbReverseReady || this._lastUsbReverseSerial !== usbDev.serial || (now - (this._lastUsbReverseAt || 0)) > 60000) {
        await this._execAdb(['-s', usbDev.serial, 'reverse', `tcp:${httpPort}`, `tcp:${httpPort}`], 3500);
        if (httpsPort && httpsPort !== httpPort) {
          await this._execAdb(['-s', usbDev.serial, 'reverse', `tcp:${httpsPort}`, `tcp:${httpsPort}`], 2500).catch(() => {});
        }
        this._lastUsbReverseAt = now;
      }
      this._lastUsbReverseReady = true;
      this._lastUsbReverseSerial = usbDev.serial;
      this._lastUsbModel = usbDev.model || 'Android USB';
      return { ok: true, usbReady: true, serial: usbDev.serial, model: this._lastUsbModel };
    } catch {
      this._lastUsbReverseReady = false;
      return { ok: true, usbReady: false, serial: '', model: '' };
    }
  }

  // ==================== IN-BROWSER LIVE STREAMING (scrcpy 5.0.1 60fps H.264 + Control) ====================
  async startStream(serial, opts = {}) {
    await this.stopStream();
    await this.ensureDaemon();

    let devices = await this.listDevices();
    let dev = serial ? devices.find((d) => d.serial === serial && d.state === 'device') : devices.find((d) => d.state === 'device');

    // 1-CLICK LOCAL WI-FI AUTO-CONNECT: if no device is listed yet, auto-reconnect saved Wi-Fi / knownPhoneIp / mDNS!
    if (!dev) {
      this.mdnsWatcher.queryNow();
      await this.tryReconnectSaved(opts.knownPhoneIp || null, true);
      const mdns = [...this.mdnsWatcher.getServices(), ...(await this.discoverMdns())];
      const connSvc = mdns.find((s) => {
        const ip = s.ipPort.split(':')[0];
        const revAt = this._revokedIps.get(ip) || 0;
        return s.kind === 'connect' && s.tls === true && !s.ipPort.endsWith(':5555') && !this._isHostIp(ip) && (Date.now() - revAt > 30 * 60 * 1000);
      });
      if (connSvc) {
        try {
          const out = await this._execAdb(['connect', connSvc.ipPort], 4000);
          if (out.toLowerCase().includes('connected') && !out.toLowerCase().includes('cannot')) {
            this._rememberWirelessEndpoint(connSvc.ipPort);
          }
        } catch {}
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        devices = await this.listDevices();
        dev = serial ? devices.find((d) => d.serial === serial && d.state === 'device') : devices.find((d) => d.state === 'device');
        if (dev) break;
        await new Promise((r) => setTimeout(r, 350));
      }
    }

    if (!dev || dev.state !== 'device') {
      throw new Error('لم يتم العثور على الموبايل على الواي فاي بعد — تأكد إن الموبايل والكمبيوتر على نفس شبكة الواي فاي أو فعّل Wireless Debugging.');
    }
    this.activeSerial = dev.serial;
    const maxSize = Math.max(480, Math.min(1600, opts.maxSize || 1280));
    const maxFps = Math.max(15, Math.min(60, opts.maxFps || 60));
    const bitRate = Math.max(1000000, Math.min(16000000, opts.bitRate || 8000000));
    const wantAudio = opts.audio !== false;
    this._lastStreamOpts = { serial: dev.serial, maxSize, maxFps, bitRate, audio: wantAudio };

    // Detect Android API level so we only request scrcpy audio on Android 11+ (SDK >= 30)
    let sdkInt = 0;
    try {
      const sdkRaw = await this._execAdb(['-s', dev.serial, 'shell', 'getprop', 'ro.build.version.sdk'], 2500);
      sdkInt = parseInt(String(sdkRaw || '').trim(), 10) || 0;
    } catch {}
    this.deviceSdk = sdkInt;
    const tryAudioFirst = wantAudio && (sdkInt === 0 || sdkInt >= 30);

    // Try blazing-fast scrcpy 5.0.1 H.264 reverse tunnel first (hardware encoder, then software encoder fallback!)
    if (this.scrcpyServerPath && existsSync(this.scrcpyServerPath)) {
      const attempts = tryAudioFirst
        ? [
            { encoder: null, audio: true },
            { encoder: null, audio: false },
            { encoder: 'c2.android.avc.encoder', audio: false },
          ]
        : [
            { encoder: null, audio: false },
            { encoder: 'c2.android.avc.encoder', audio: false },
          ];
      for (const att of attempts) {
        try {
          await this._startScrcpyServer(dev.serial, maxSize, maxFps, bitRate, att.encoder, att.audio);
          return {
            mode: 'scrcpy',
            serial: dev.serial,
            width: this.videoWidth,
            height: this.videoHeight,
            deviceName: this.deviceName,
            audioActive: !!this.audioActive,
            audioSupported: sdkInt === 0 || sdkInt >= 30,
          };
        } catch (err) {
          await this.stopStream();
          this.activeSerial = dev.serial;
          if (att.encoder !== null) {
            this.emit('status', { state: 'fallback', reason: err.message });
          }
        }
      }
    }

    // Universal fallback: ADB screencap loop
    this._startFallbackStream(dev.serial);
    return { mode: 'fallback', serial: dev.serial, audioActive: false, audioSupported: false };
  }

  async setStreamAudio(enabled) {
    const want = !!enabled;
    if (this._lastStreamOpts) this._lastStreamOpts.audio = want;
    if (this.streamMode !== 'scrcpy' || !this.activeSerial) {
      return { ok: true, restarted: false, audioActive: false };
    }
    if (want === !!this.audioActive) {
      return { ok: true, restarted: false, audioActive: !!this.audioActive };
    }
    const opts = this._lastStreamOpts || { serial: this.activeSerial, maxSize: 1440, maxFps: 60, bitRate: 10000000 };
    const r = await this.startStream(opts.serial, { ...opts, audio: want });
    return { ok: true, restarted: true, audioActive: !!r.audioActive, audioSupported: !!r.audioSupported };
  }

  async _startScrcpyServer(serial, maxSize, maxFps, bitRate, videoEncoder = null, enableAudio = false) {
    // Remove any read-only leftover first, push scrcpy-server, and chmod 444 (MANDATORY on Android 14/15/16!)
    await this._execAdb(['-s', serial, 'shell', 'rm', '-f', '/data/local/tmp/scrcpy-server.jar'], 4000).catch(() => {});
    await this._execAdb(['-s', serial, 'push', this.scrcpyServerPath, '/data/local/tmp/scrcpy-server.jar'], 10000);
    await this._execAdb(['-s', serial, 'shell', 'chmod', '444', '/data/local/tmp/scrcpy-server.jar'], 4000).catch(() => {});

    // Java Integer.parseInt(scid, 16) requires a 31-bit signed positive hex integer (bit 31 = 0)!
    const scid = (crypto.randomBytes(4).readUInt32BE(0) & 0x7fffffff).toString(16).padStart(8, '0');
    const sockName = `scrcpy_${scid}`;
    this._activeSockName = sockName;

    // Listen on an ephemeral local port via adb reverse:
    // Socket order in scrcpy: video -> [audio if audio=true] -> control
    let videoSock = null;
    let audioSock = null;
    let ctrlSock = null;
    let resolveAll, rejectAll;
    const allReady = new Promise((res, rej) => { resolveAll = res; rejectAll = rej; });

    const tcpSrv = net.createServer((s) => {
      s.setNoDelay(true);
      if (!videoSock) {
        videoSock = s;
      } else if (enableAudio && !audioSock) {
        audioSock = s;
      } else if (!ctrlSock) {
        ctrlSock = s;
        resolveAll({ videoSock, audioSock, ctrlSock });
      } else {
        try { s.destroy(); } catch {}
      }
    });
    this._tcpServer = tcpSrv;

    await new Promise((resolve, reject) => {
      tcpSrv.once('error', reject);
      tcpSrv.listen(0, '127.0.0.1', () => {
        tcpSrv.removeListener('error', reject);
        resolve();
      });
    });
    const localPort = tcpSrv.address().port;
    this._localPort = localPort;

    await this._execAdb(['-s', serial, 'reverse', `localabstract:${sockName}`, `tcp:${localPort}`], 4000);

    const serverArgs = [
      '-s', serial, 'shell',
      `CLASSPATH=/data/local/tmp/scrcpy-server.jar`,
      'app_process', '/', 'com.genymobile.scrcpy.Server',
      this.scrcpyVersion,
      `scid=${scid}`,
      'log_level=info',
      enableAudio ? 'audio=true' : 'audio=false',
      'control=true',
      'video_codec=h264',
      `max_size=${maxSize}`,
      `max_fps=${maxFps}`,
      `video_bit_rate=${bitRate}`,
      'video_codec_options=repeat-previous-frame-after:long=100000,i-frame-interval:int=1',
      'cleanup=true',
    ];
    if (enableAudio) {
      serverArgs.push('audio_codec=raw', 'audio_source=output');
    }
    if (videoEncoder) serverArgs.push(`video_encoder=${videoEncoder}`);

    this._serverProc = spawn(this.adbPath, serverArgs, { windowsHide: true });
    let serverErr = '';
    this._serverProc.stderr.on('data', (d) => { serverErr += d.toString(); });
    this._serverProc.stdout.on('data', (d) => { serverErr += d.toString(); });
    this._serverProc.on('exit', () => {
      rejectAll?.(new Error(`scrcpy-server exited early: ${serverErr.slice(0, 220)}`));
      if (this.streamMode === 'scrcpy') {
        this.stopStream();
        this.emit('stopped');
      }
    });

    const timeoutTimer = setTimeout(() => {
      rejectAll?.(new Error(`scrcpy-server reverse connect timeout: ${serverErr.slice(0, 200)}`));
    }, 6000);

    try {
      await allReady;
    } finally {
      clearTimeout(timeoutTimer);
      try { tcpSrv.close(); } catch {}
      this._tcpServer = null;
    }

    const meta = await this._readScrcpyHeader(videoSock);

    this._videoSock = videoSock;
    this._audioSock = audioSock;
    this._ctrlSock = ctrlSock;
    this.audioActive = !!audioSock;
    this.deviceName = meta.deviceName;
    this.videoWidth = meta.width;
    this.videoHeight = meta.height;
    this.streamMode = 'scrcpy';

    this.emit('meta', {
      mode: 'scrcpy',
      deviceName: this.deviceName,
      width: this.videoWidth,
      height: this.videoHeight,
      codec: meta.codec,
      audioActive: !!audioSock,
    });

    this._pumpScrcpyVideo(videoSock, meta.remainder, !!meta.isV5);
    if (audioSock) {
      this._pumpScrcpyAudio(audioSock, !!meta.isV5);
      audioSock.on('error', () => {});
    }
    this._attachCtrlDeviceReader(ctrlSock);
    ctrlSock.on('error', () => {});
    videoSock.on('error', () => {});
    videoSock.on('close', () => {
      if (this.streamMode === 'scrcpy') {
        this.stopStream();
        this.emit('stopped');
      }
    });
  }

  _pumpScrcpyAudio(sock, isV5 = true) {
    let buf = Buffer.alloc(0);
    let headerParsed = false;
    let disabled = false;
    let silentStreak = 0;

    const processAudio = () => {
      if (disabled) return;
      if (!headerParsed) {
        if (buf.length < 4) return;
        const codecId = buf.readUInt32BE(0);
        // scrcpy protocol: 0 = audio disabled on device, 1 = audio capture error
        if (codecId === 0 || codecId === 1) {
          disabled = true;
          this.audioActive = false;
          try { sock.destroy(); } catch {}
          return;
        }
        // Check if scrcpy 5.x inserted an extra 4-byte streamFlags field (bit31=1) right after codecId
        if (buf.length < 20) return;
        let skip = 4;
        const maybeFlags = buf.readUInt32BE(4);
        const pktSizeAt4 = buf.readUInt32BE(12);
        const pktSizeAt8 = buf.readUInt32BE(16);
        const validPcmSize = (sz) => sz >= 64 && sz <= 65536 && (sz % 4) === 0;
        if (isV5 && (maybeFlags & 0x80000000) !== 0 && !validPcmSize(pktSizeAt4) && validPcmSize(pktSizeAt8)) {
          skip = 8;
        }
        buf = buf.subarray(skip);
        headerParsed = true;
      }

      while (buf.length >= 12) {
        const ptsHi = buf.readUInt32BE(0);
        const pktSize = buf.readUInt32BE(8);
        if (isV5 && (ptsHi & 0x80000000) !== 0) {
          buf = buf.subarray(12);
          continue;
        }
        if (pktSize === 0) {
          buf = buf.subarray(12);
          continue;
        }
        if (pktSize > 1024 * 1024) {
          buf = Buffer.alloc(0);
          return;
        }
        if (buf.length < 12 + pktSize) break;
        const payload = buf.subarray(12, 12 + pktSize);
        buf = buf.subarray(12 + pktSize);

        const isConfig = isV5 ? ((ptsHi & 0x40000000) !== 0) : ((ptsHi & 0x80000000) !== 0);
        if (isConfig || payload.length < 4) continue;

        // Silence gate: avoid flooding Wi-Fi/WS with pure-zero PCM when phone is quiet
        let nonSilent = false;
        for (let i = 0; i < payload.length - 1; i += 8) {
          if (payload[i] !== 0 || payload[i + 1] !== 0) { nonSilent = true; break; }
        }
        if (nonSilent) {
          silentStreak = 0;
        } else if (++silentStreak > 10) {
          continue;
        }
        this.emit('audio', { sampleRate: 48000, channels: 2, pcm: payload });
      }
    };

    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      processAudio();
    });
  }

  _readScrcpyHeader(sock) {
    // scrcpy 5.0.1 reverse stream header:
    //   64 bytes deviceName + 4 bytes codec ("h264") + 4 bytes streamFlags (bit31=1) + 4 bytes width + 4 bytes height = 80 bytes
    // (Also supports legacy 76-byte header without streamFlags automatically!)
    return new Promise((resolve, reject) => {
      let buf = Buffer.alloc(0);
      const timer = setTimeout(() => {
        sock.removeListener('data', onData);
        reject(new Error('Timeout reading scrcpy stream header'));
      }, 5000);

      const onData = (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        if (buf.length < 76) return;
        const f0 = buf.readUInt32BE(68);
        const isV5 = (f0 & 0x80000000) !== 0 || f0 === 0 || f0 > 8192;
        const need = isV5 ? 80 : 76;
        if (buf.length < need) return;

        clearTimeout(timer);
        sock.removeListener('data', onData);
        const deviceName = buf.subarray(0, 64).toString('utf8').replace(/\0+$/, '').trim();
        const codec = buf.subarray(64, 68).toString('ascii');
        const width = isV5 ? buf.readUInt32BE(72) : f0;
        const height = isV5 ? buf.readUInt32BE(76) : buf.readUInt32BE(72);
        resolve({ deviceName, codec, width, height, isV5, remainder: buf.subarray(need) });
      };
      sock.on('data', onData);
      sock.once('error', (e) => { clearTimeout(timer); reject(e); });
      sock.once('close', () => { clearTimeout(timer); reject(new Error('scrcpy video socket closed during handshake')); });
    });
  }

  _detectH264NalFlags(payload) {
    // Scan first Annex-B NAL start codes so SPS/PPS (7/8) & IDR Keyframe (5) are ALWAYS detected accurately on ANY scrcpy version!
    let hasSps = false;
    let hasIdr = false;
    const lim = Math.min(payload.length - 4, 256);
    for (let i = 0; i < lim; i++) {
      if (payload[i] === 0 && payload[i + 1] === 0) {
        let off = -1;
        if (payload[i + 2] === 1) off = i + 3;
        else if (payload[i + 2] === 0 && payload[i + 3] === 1) off = i + 4;
        if (off >= 0 && off < payload.length) {
          const nal = payload[off] & 0x1f;
          if (nal === 7 || nal === 8) hasSps = true;
          else if (nal === 5) hasIdr = true;
        }
      }
    }
    return { hasSps, hasIdr };
  }

  _pumpScrcpyVideo(sock, initialBuf, isV5 = true) {
    let buf = initialBuf || Buffer.alloc(0);
    const processBuf = () => {
      while (buf.length >= 12) {
        const ptsHi = buf.readUInt32BE(0);
        const ptsLo = buf.readUInt32BE(4);
        const pktSize = buf.readUInt32BE(8);

        // scrcpy 5.x PACKET_FLAG_SESSION (bit 31 = 0x80000000): 12-byte in-band resolution / orientation change header!
        // Format: [0x80000000 (4B) | newWidth (4B) | newHeight (4B)] — ZERO payload bytes follow!
        if (isV5 && (ptsHi & 0x80000000) !== 0) {
          buf = buf.subarray(12);
          if (ptsLo > 0 && ptsLo <= 8192 && pktSize > 0 && pktSize <= 8192) {
            this.videoWidth = ptsLo;
            this.videoHeight = pktSize;
            this.emit('meta', {
              mode: 'scrcpy',
              deviceName: this.deviceName,
              width: this.videoWidth,
              height: this.videoHeight,
              codec: 'h264',
              rotated: true,
            });
          }
          continue;
        }

        if (pktSize === 0 || pktSize > 16 * 1024 * 1024) {
          if (pktSize === 0) { buf = buf.subarray(12); continue; }
          buf = Buffer.alloc(0);
          return;
        }
        if (buf.length < 12 + pktSize) break;
        const payload = buf.subarray(12, 12 + pktSize);
        buf = buf.subarray(12 + pktSize);

        const { hasSps, hasIdr } = this._detectH264NalFlags(payload);
        const flagConfig = isV5 ? ((ptsHi & 0x40000000) !== 0) : ((ptsHi & 0x80000000) !== 0);
        const flagKey = isV5 ? ((ptsHi & 0x20000000) !== 0) : ((ptsHi & 0x40000000) !== 0);
        const isConfig = flagConfig || hasSps;
        const isKeyframe = flagKey || hasIdr;

        const flags = (isConfig ? 1 : 0) | (isKeyframe ? 2 : 0);
        this.emit('h264', {
          flags,
          pts: (ptsHi & 0x1fffffff) * 0x100000000 + ptsLo,
          data: payload,
        });
      }
    };
    processBuf();
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      processBuf();
    });
  }

  _startFallbackStream(serial) {
    this.streamMode = 'fallback';
    let busy = false;
    const grab = async () => {
      if (this.streamMode !== 'fallback' || busy) return;
      busy = true;
      try {
        const png = await this._execAdbBuffer(['-s', serial, 'exec-out', 'screencap', '-p'], 4000);
        if (png && png.length > 100 && this.streamMode === 'fallback') {
          this.emit('png', png);
        }
      } catch {}
      busy = false;
    };
    grab();
    this._fallbackTimer = setInterval(grab, 260);
  }

  async stopStream() {
    this.streamMode = 'idle';
    this.audioActive = false;
    if (this._fallbackTimer) { clearInterval(this._fallbackTimer); this._fallbackTimer = null; }
    try { this._tcpServer?.close(); } catch {}
    try { this._videoSock?.destroy(); } catch {}
    try { this._audioSock?.destroy(); } catch {}
    try { this._ctrlSock?.destroy(); } catch {}
    try { this._serverProc?.kill(); } catch {}
    this._tcpServer = null;
    this._videoSock = null;
    this._audioSock = null;
    this._ctrlSock = null;
    this._serverProc = null;
    if (this.activeSerial && this._activeSockName) {
      await this._execAdb(['-s', this.activeSerial, 'reverse', '--remove', `localabstract:${this._activeSockName}`], 2000).catch(() => {});
      this._activeSockName = null;
    }
  }

  requestResetVideo() {
    if (this.streamMode === 'scrcpy' && this._ctrlSock && !this._ctrlSock.destroyed) {
      try { this._ctrlSock.write(Buffer.from([17])); } catch {} // SC_CONTROL_MSG_TYPE_RESET_VIDEO
    }
  }

  _attachCtrlDeviceReader(ctrlSock) {
    let buf = Buffer.alloc(0);
    ctrlSock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 1) {
        const msgType = buf[0];
        if (msgType === 0) {
          // DEVICE_MSG_TYPE_CLIPBOARD: [0 (1B) | len (4B BE) | utf8 text]
          if (buf.length < 5) break;
          const len = buf.readUInt32BE(1);
          if (len > 2 * 1024 * 1024) { buf = Buffer.alloc(0); break; }
          if (buf.length < 5 + len) break;
          const text = buf.subarray(5, 5 + len).toString('utf8');
          buf = buf.subarray(5 + len);
          this.lastAndroidClipboard = text;
          if (text && text !== this._lastPushedClipboard) {
            this._lastClipWasFromPc = false;
          }
          this.emit('clipboard', text);
          if (this._pendingClipGet) {
            const fn = this._pendingClipGet;
            this._pendingClipGet = null;
            fn(text);
          }
        } else if (msgType === 1) {
          // DEVICE_MSG_TYPE_ACK_CLIPBOARD: [1 (1B) | sequence (8B BE)]
          if (buf.length < 9) break;
          const seq = buf.readBigUInt64BE(1);
          buf = buf.subarray(9);
          if (this._pendingClipAck) {
            const fn = this._pendingClipAck;
            this._pendingClipAck = null;
            fn(seq);
          }
        } else if (msgType === 2) {
          // DEVICE_MSG_TYPE_UHID_OUTPUT: [2 (1B) | id (2B) | size (2B) | data]
          if (buf.length < 5) break;
          const sz = buf.readUInt16BE(3);
          if (buf.length < 5 + sz) break;
          buf = buf.subarray(5 + sz);
        } else {
          buf = Buffer.alloc(0);
          break;
        }
      }
    });
  }

  _buildSetClipboardPacket(text, paste = false) {
    const data = Buffer.from(String(text || ''), 'utf8');
    const b = Buffer.alloc(14 + data.length);
    b.writeUInt8(9, 0);                       // SC_CONTROL_MSG_TYPE_SET_CLIPBOARD
    b.writeBigUInt64BE(this._clipSeq++, 1);   // sequence
    b.writeUInt8(paste ? 1 : 0, 9);           // paste = false -> copy only!
    b.writeUInt32BE(data.length, 10);
    data.copy(b, 14);
    return b;
  }

  async ensurePhoneAdbConnected(knownPhoneIp = null, strictIpMatch = false) {
    await this.ensureDaemon();
    const devs0 = await this.listDevices();
    // Prune stale offline Wi-Fi sockets for this phone so ADB never stays stuck in 'offline' state!
    for (const d of devs0) {
      if (d.state === 'offline' && d.transport === 'wifi') {
        const matchesIp = !knownPhoneIp || d.serial.startsWith(knownPhoneIp + ':') || d.ip === knownPhoneIp;
        if (matchesIp || !strictIpMatch) {
          await this._execAdb(['disconnect', d.serial], 2000).catch(() => {});
        }
      }
    }

    const pick = (list) => {
      if (knownPhoneIp) {
        const ipMatch = list.find((d) => d.state === 'device' && (d.ip === knownPhoneIp || (d.serial && d.serial.startsWith(knownPhoneIp + ':'))));
        if (ipMatch) return ipMatch;
        if (strictIpMatch) {
          return list.find((d) => d.state === 'device' && d.transport === 'usb') || null;
        }
      }
      return list.find((d) => d.state === 'device' && d.transport === 'wifi') || list.find((d) => d.state === 'device') || null;
    };

    let dev = pick(devs0);
    if (dev) {
      this._autoGrantKnitOverlay(dev.serial);
      return dev.serial;
    }

    // Actively discover Wireless Debugging (Android 11-16 mDNS) + saved endpoint + tcpip:5555!
    this.mdnsWatcher.queryNow();
    const mdnsFast = await Promise.all([
      this.discoverMdns().catch(() => []),
      new Promise((r) => setTimeout(r, 260)),
    ]);
    const allMdns = [...this.mdnsWatcher.getServices(), ...(mdnsFast[0] || [])];
    const candidates = [];
    const addCand = (ep) => {
      if (!ep || !ep.includes(':')) return;
      const ip = ep.split(':')[0];
      if (this._isHostIp(ip)) return;
      if (strictIpMatch && knownPhoneIp && ip !== knownPhoneIp) return;
      if (!candidates.includes(ep)) candidates.push(ep);
    };

    // 1. Live mDNS Wireless Debugging endpoints matching this phone
    for (const s of allMdns) {
      if (s.kind === 'connect' && s.ipPort) {
        if (!knownPhoneIp || s.ip === knownPhoneIp || s.ipPort.startsWith(knownPhoneIp + ':')) {
          addCand(s.ipPort);
        }
      }
    }
    // 2. Saved lastAdbWirelessAddr (only if matching knownPhoneIp when strictIpMatch)
    const saved = this.getConfig()?.lastAdbWirelessAddr;
    if (saved) addCand(saved);
    // 3. Standard Wireless ADB tcpip:5555 for knownPhoneIp
    if (knownPhoneIp) addCand(`${knownPhoneIp}:5555`);
    // 4. Non-strict fallback: any other non-host mDNS connect endpoint
    if (!strictIpMatch) {
      for (const s of allMdns) {
        if (s.kind === 'connect' && s.ipPort) addCand(s.ipPort);
      }
    }

    if (candidates.length) {
      await Promise.all(candidates.slice(0, 5).map(async (addr) => {
        try {
          const out = await this._execAdb(['connect', addr], 2600);
          const low = out.toLowerCase();
          if (low.includes('connected') && !low.includes('cannot') && !low.includes('refused') && !low.includes('failed')) {
            this._knownConnected.add(addr);
            this._rememberWirelessEndpoint(addr);
          }
        } catch {}
      }));
      const devs1 = await this.listDevices();
      dev = pick(devs1);
      if (dev) {
        this._autoGrantKnitOverlay(dev.serial);
        return dev.serial;
      }
    }
    return null;
  }

  _autoGrantKnitOverlay(serial) {
    if (!serial || String(serial).startsWith('native:')) return;
    if (!this._overlayGrantedSerials) this._overlayGrantedSerials = new Set();
    if (this._overlayGrantedSerials.has(serial)) return;
    this._overlayGrantedSerials.add(serial);
    // Silently pre-grant Display Over Other Apps so Background Clipboard works automatically with 0 taps!
    this._execAdb(['-s', serial, 'shell', 'appops', 'set', 'eg.ammarwael.knit', 'SYSTEM_ALERT_WINDOW', 'allow'], 2500).catch(() => {});
  }

  async _resolveReadySerial(knownPhoneIp = null, strictIpMatch = false) {
    await this.ensureDaemon();
    const devs = await this.listDevices();
    const pick = (list) => {
      if (knownPhoneIp) {
        const ipMatch = list.find((d) => d.state === 'device' && (d.ip === knownPhoneIp || (d.serial && d.serial.startsWith(knownPhoneIp + ':'))));
        if (ipMatch) return ipMatch;
        if (strictIpMatch) {
          // If the connected Knit phone has no matching Wi-Fi ADB, only allow a directly wired USB phone — NEVER hijack another person's Wi-Fi ADB phone!
          return list.find((d) => d.state === 'device' && d.transport === 'usb') || null;
        }
      }
      return list.find((d) => d.state === 'device' && d.transport === 'wifi') || list.find((d) => d.state === 'device') || null;
    };
    const dev = pick(devs);
    if (dev?.serial) return dev.serial;
    // Even when strictIpMatch=true, actively reconnect THIS phone's Wireless ADB (mDNS / saved / :5555) so Phone Shot & Clipboard never stall!
    return this.ensurePhoneAdbConnected(knownPhoneIp, strictIpMatch);
  }

  async _oneShotScrcpyClipboard(mode, text = '', knownPhoneIp = null, strictIpMatch = false) {
    if (!this.scrcpyServerPath || !existsSync(this.scrcpyServerPath)) return { ok: false, text: '' };
    const serial = await this._resolveReadySerial(knownPhoneIp, strictIpMatch);
    if (!serial) return { ok: false, text: '' };

    if (!this._clipJarPushedSerials.has(serial)) {
      await this._execAdb(['-s', serial, 'shell', 'rm', '-f', '/data/local/tmp/scrcpy-clip.jar'], 3000).catch(() => {});
      await this._execAdb(['-s', serial, 'push', this.scrcpyServerPath, '/data/local/tmp/scrcpy-clip.jar'], 8000);
      await this._execAdb(['-s', serial, 'shell', 'chmod', '444', '/data/local/tmp/scrcpy-clip.jar'], 3000).catch(() => {});
      this._clipJarPushedSerials.add(serial);
    }

    const scid = (crypto.randomBytes(4).readUInt32BE(0) & 0x7fffffff).toString(16).padStart(8, '0');
    const sockName = `scrcpy_${scid}`;
    const tcpSrv = net.createServer();
    await new Promise((res, rej) => {
      tcpSrv.once('error', rej);
      tcpSrv.listen(0, '127.0.0.1', () => { tcpSrv.removeListener('error', rej); res(); });
    });
    const port = tcpSrv.address().port;
    await this._execAdb(['-s', serial, 'reverse', `localabstract:${sockName}`, `tcp:${port}`], 3500);

    const proc = spawn(this.adbPath, [
      '-s', serial, 'shell',
      'CLASSPATH=/data/local/tmp/scrcpy-clip.jar',
      'app_process', '/', 'com.genymobile.scrcpy.Server',
      this.scrcpyVersion,
      `scid=${scid}`,
      'log_level=error',
      'video=false',
      'audio=false',
      'control=true',
      'power_on=false',
      'clipboard_autosync=false',
      'cleanup=false',
    ], { windowsHide: true });

    let result = { ok: false, text: '' };
    let sockRef = null;
    try {
      result = await new Promise((resolve) => {
        let done = false;
        const finish = (r) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(r);
        };
        const timer = setTimeout(() => finish({ ok: mode === 'set' && !!sockRef, text: '' }), 2800);

        proc.once('exit', () => {
          if (!sockRef) finish({ ok: false, text: '' });
        });

        tcpSrv.once('connection', (s) => {
          sockRef = s;
          s.setNoDelay(true);
          let buf = Buffer.alloc(0);
          let metaSkipped = false;
          s.on('data', (chunk) => {
            buf = Buffer.concat([buf, chunk]);
            if (!metaSkipped) {
              if (buf.length < 64) return;
              buf = buf.subarray(64); // 64-byte device name header
              metaSkipped = true;
            }
            while (buf.length >= 1) {
              const t = buf[0];
              if (t === 0) {
                if (buf.length < 5) break;
                const len = buf.readUInt32BE(1);
                if (len > 2 * 1024 * 1024) { buf = Buffer.alloc(0); break; }
                if (buf.length < 5 + len) break;
                const clip = buf.subarray(5, 5 + len).toString('utf8');
                buf = buf.subarray(5 + len);
                this.lastAndroidClipboard = clip;
                if (mode === 'get') return finish({ ok: true, text: clip });
              } else if (t === 1) {
                if (buf.length < 9) break;
                buf = buf.subarray(9);
                if (mode === 'set') return finish({ ok: true, text });
              } else {
                buf = Buffer.alloc(0);
                break;
              }
            }
          });
          s.on('error', () => finish({ ok: false, text: '' }));

          setTimeout(() => {
            if (done || s.destroyed) return;
            try {
              if (mode === 'set') {
                s.write(this._buildSetClipboardPacket(text, false));
                setTimeout(() => finish({ ok: true, text }), 450);
              } else {
                // SC_CONTROL_MSG_TYPE_GET_CLIPBOARD (type=8, copy_key=NONE=0)
                s.write(Buffer.from([8, 0]));
                setTimeout(() => finish({ ok: false, text: '' }), 1100);
              }
            } catch {
              finish({ ok: false, text: '' });
            }
          }, 90);
        });
      });
    } finally {
      try { sockRef?.destroy(); } catch {}
      try { proc.kill(); } catch {}
      try { tcpSrv.close(); } catch {}
      await this._execAdb(['-s', serial, 'reverse', '--remove', `localabstract:${sockName}`], 2000).catch(() => {});
    }
    return result;
  }

  async getPhoneClipboard(knownPhoneIp = null, strictIpMatch = false) {
    // While scrcpy Phone Mirror is streaming (clipboard_autosync=true), Android pushes every new Copy
    // in real time via OnPrimaryClipChangedListener — return it in 0ms if it came from the phone!
    if (this.streamMode === 'scrcpy' && this.lastAndroidClipboard && !this._lastClipWasFromPc) {
      return { ok: true, text: this.lastAndroidClipboard, source: 'adb_live' };
    }
    const r = await this._oneShotScrcpyClipboard('get', '', knownPhoneIp, strictIpMatch).catch(() => ({ ok: false, text: '' }));
    if (r.ok && r.text) {
      this._lastClipWasFromPc = false;
      this.lastAndroidClipboard = r.text;
      return { ok: true, text: r.text, source: 'adb' };
    }
    return { ok: false, text: '', source: 'none' };
  }

  async setPhoneClipboard(text, knownPhoneIp = null, strictIpMatch = false) {
    if (!text) return { ok: false };
    this._lastPushedClipboard = text;
    if (this.streamMode === 'scrcpy' && this._ctrlSock && !this._ctrlSock.destroyed) {
      await new Promise((resolve) => {
        const timer = setTimeout(() => { this._pendingClipAck = null; resolve(); }, 600);
        this._pendingClipAck = () => { clearTimeout(timer); resolve(); };
        try { this._ctrlSock.write(this._buildSetClipboardPacket(text, false)); } catch { clearTimeout(timer); resolve(); }
      });
      // Mark that the last clipboard write originated from PC so we NEVER echo it back as a "new" phone clipboard!
      this._lastClipWasFromPc = true;
      return { ok: true, source: 'adb_live' };
    }
    const r = await this._oneShotScrcpyClipboard('set', text, knownPhoneIp, strictIpMatch).catch(() => ({ ok: false }));
    if (r.ok) this._lastClipWasFromPc = true;
    return { ok: !!r.ok, source: r.ok ? 'adb' : 'none' };
  }

  async captureScreenshotPng(serial = null, knownPhoneIp = null, strictIpMatch = false) {
    // NEVER pass virtual 'native:*' identifiers (like 'native:knit-wifi') to adb.exe!
    const cleanSerial = (serial && !String(serial).startsWith('native:')) ? String(serial) : null;
    const activeAdb = (this.streamMode === 'scrcpy' && this.activeSerial && !String(this.activeSerial).startsWith('native:'))
      ? this.activeSerial
      : null;
    let target = cleanSerial || activeAdb || await this._resolveReadySerial(knownPhoneIp, strictIpMatch);
    if (!target) {
      const err = new Error('NO_ADB_DEVICE');
      err.code = 'NO_ADB_DEVICE';
      throw err;
    }
    const isValidPng = (buf) => buf && buf.length > 100 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47;
    try {
      const png = await this._execAdbBuffer(['-s', target, 'exec-out', 'screencap', '-p'], 6000);
      if (isValidPng(png)) return png;
    } catch {}
    // If ADB connection went stale right before capture, auto-reconnect once and retry!
    if (target.includes(':')) {
      await this._execAdb(['disconnect', target], 2000).catch(() => {});
    }
    target = await this.ensurePhoneAdbConnected(knownPhoneIp, strictIpMatch);
    if (!target) {
      const err = new Error('NO_ADB_DEVICE');
      err.code = 'NO_ADB_DEVICE';
      throw err;
    }
    const png2 = await this._execAdbBuffer(['-s', target, 'exec-out', 'screencap', '-p'], 6000);
    if (!isValidPng(png2)) throw new Error('Failed to capture phone screenshot.');
    return png2;
  }

  // ==================== CONTROL INJECTION (5ms scrcpy binary OR adb fallback) ====================
  injectTouch(action, nx, ny, pointerId = -2n) {
    // action: 0=DOWN, 1=UP, 2=MOVE  |  pointerId=-2n (POINTER_ID_GENERIC_FINGER)
    if (this.streamMode === 'scrcpy' && this._ctrlSock && !this._ctrlSock.destroyed && this.videoWidth > 0) {
      const x = Math.max(0, Math.min(this.videoWidth - 1, Math.round(nx * this.videoWidth)));
      const y = Math.max(0, Math.min(this.videoHeight - 1, Math.round(ny * this.videoHeight)));
      // scrcpy INJECT_TOUCH_EVENT (type=2, 32 bytes total)
      const b = Buffer.alloc(32);
      b.writeUInt8(2, 0);               // type = INJECT_TOUCH_EVENT
      b.writeUInt8(action, 1);          // Android MotionEvent action (0=down, 1=up, 2=move)
      b.writeBigInt64BE(BigInt(pointerId), 2);
      b.writeInt32BE(x, 10);
      b.writeInt32BE(y, 14);
      b.writeUInt16BE(this.videoWidth, 18);
      b.writeUInt16BE(this.videoHeight, 20);
      b.writeUInt16BE(action === 1 ? 0 : 0xffff, 22); // pressure
      b.writeUInt32BE(1, 24);           // action_button = PRIMARY
      b.writeUInt32BE(action === 1 ? 0 : 1, 28); // buttons
      this._ctrlSock.write(b);
      return;
    }

    // Fallback: ADB shell input tap on UP
    if (action === 1 && this.activeSerial) {
      const x = Math.round(nx * (this.videoWidth || 1080));
      const y = Math.round(ny * (this.videoHeight || 2400));
      this._execAdb(['-s', this.activeSerial, 'shell', 'input', 'tap', String(x), String(y)], 3000).catch(() => {});
    }
  }

  injectScroll(nx, ny, hScroll, vScroll) {
    if (this.streamMode === 'scrcpy' && this._ctrlSock && !this._ctrlSock.destroyed && this.videoWidth > 0) {
      const x = Math.max(0, Math.min(this.videoWidth - 1, Math.round(nx * this.videoWidth)));
      const y = Math.max(0, Math.min(this.videoHeight - 1, Math.round(ny * this.videoHeight)));
      // scrcpy INJECT_SCROLL_EVENT (type=3, 21 bytes)
      const b = Buffer.alloc(21);
      b.writeUInt8(3, 0);
      b.writeInt32BE(x, 1);
      b.writeInt32BE(y, 5);
      b.writeUInt16BE(this.videoWidth, 9);
      b.writeUInt16BE(this.videoHeight, 11);
      const clamp16 = (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
      b.writeInt16BE(clamp16(hScroll), 13);
      b.writeInt16BE(clamp16(vScroll), 15);
      b.writeUInt32BE(0, 17);
      this._ctrlSock.write(b);
      return;
    }
    if (this.activeSerial) {
      const dy = vScroll > 0 ? 400 : -400;
      this._execAdb(['-s', this.activeSerial, 'shell', 'input', 'swipe', '500', '1000', '500', String(1000 + dy), '120'], 3000).catch(() => {});
    }
  }

  _writeKeyEvent(action, keycode, metaState = 0) {
    if (this.streamMode !== 'scrcpy' || !this._ctrlSock || this._ctrlSock.destroyed) return;
    const b = Buffer.alloc(14);
    b.writeUInt8(0, 0);        // INJECT_KEYCODE
    b.writeUInt8(action, 1);   // 0=DOWN, 1=UP
    b.writeUInt32BE(keycode >>> 0, 2);
    b.writeUInt32BE(0, 6);     // repeat
    b.writeUInt32BE(metaState >>> 0, 10);
    this._ctrlSock.write(b);
  }

  injectKeycode(keycode, metaState = 0) {
    if (this.streamMode === 'scrcpy' && this._ctrlSock && !this._ctrlSock.destroyed) {
      // Real hardware keyboard sequence when Ctrl modifier is set (fixes Ctrl+A/C/V/X/Z in WhatsApp, Gboard & Android 16!)
      const hasCtrl = (metaState & 0x1000) !== 0;
      if (hasCtrl) this._writeKeyEvent(0, 113, metaState); // KEYCODE_CTRL_LEFT DOWN
      this._writeKeyEvent(0, keycode, metaState);
      this._writeKeyEvent(1, keycode, metaState);
      if (hasCtrl) this._writeKeyEvent(1, 113, 0);         // KEYCODE_CTRL_LEFT UP
      return;
    }
    if (this.activeSerial) {
      this._execAdb(['-s', this.activeSerial, 'shell', 'input', 'keyevent', String(keycode)], 3000).catch(() => {});
    }
  }

  _parseActivityTopMeta(dumpText) {
    const empty = { topPkg: '', sendBtn: null, geoSendBtn: null, hasVoiceMic: false, focusedEdit: null, decorW: 0, decorH: 0, hasObfuscatedIds: false };
    if (!dumpText) return empty;
    const lines = dumpText.split(/\r?\n/);

    // Track each ACTIVITY block and its View Hierarchy sections so we always pick the LAST visible foreground DecorView
    const sections = [];
    let curActivityPkg = '';
    let cur = null;
    for (const line of lines) {
      const actM = line.match(/^\s*ACTIVITY\s+([a-zA-Z0-9._]+)\//);
      if (actM) {
        if (cur && cur.lines.length) sections.push(cur);
        cur = null;
        curActivityPkg = actM[1];
        continue;
      }
      if (line.includes('View Hierarchy:')) {
        if (cur && cur.lines.length) sections.push(cur);
        cur = { pkg: curActivityPkg, lines: [] };
        continue;
      }
      if (cur) {
        if (/^\s{0,4}(Looper|Local FragmentActivity|Added Fragments|Active Fragments|ACTIVITY )/.test(line)) {
          if (cur.lines.length) sections.push(cur);
          cur = null;
        } else {
          cur.lines.push(line);
        }
      }
    }
    if (cur && cur.lines.length) sections.push(cur);

    // Find the last section whose DecorView is visible ('V')
    let targetSec = null;
    for (let i = sections.length - 1; i >= 0; i--) {
      const firstView = sections[i].lines.find((l) => l.includes('{') && l.includes('-'));
      if (firstView && /\{[0-9a-f]+\s+V/i.test(firstView)) {
        targetSec = sections[i];
        break;
      }
    }
    if (!targetSec) {
      return { ...empty, topPkg: curActivityPkg };
    }

    const stack = []; // { id, indent, absL, absT, hidden }
    let nextNodeId = 1;
    let decorW = 0;
    let decorH = 0;
    let hasObfuscatedIds = false;
    let focusedEdit = null;
    const candidates = [];
    const clickableBtns = [];

    const exactSendRe = /^(send|send_btn|btn_send|send_button|chat_send_button|chat_input_send_button|composer_send_button|row_thread_composer_button_send|send_message_button|send_message_button_icon|message_send|button_send|iv_send|ib_send|im_send|send_icon|input_send|submit_send|msg_send)$/i;
    const broadSendRe = /send/i;
    const excludeRe = /voice|audio|mic|record|attach|emoji|sticker|camera|gallery|gif|location|contact|resend|unsend|cancel|status|money|payment|gift|invite|share|forward|sender|sending|sent/i;
    const editClsRe = /EditText|Entry|Input|Composer|TextField|AutoComplete/i;
    const btnClsRe = /ImageButton|Button|ImageView|FloatingActionButton/i;

    for (const rawLine of targetSec.lines) {
      if (rawLine.includes('(name removed)')) hasObfuscatedIds = true;
      const m = rawLine.match(/^(\s*)([^\s{]+)\{[0-9a-f]+\s+([VGI])([A-Z.]+)\s+([A-Z.]+)\s+(-?\d+),(-?\d+)-(-?\d+),(-?\d+)([^}]*)\}/);
      if (!m) continue;
      const indent = m[1].length;
      const clsName = m[2];
      const vis = m[3];
      const flags = m[4];
      const flags2 = m[5];
      const l = parseInt(m[6], 10);
      const t = parseInt(m[7], 10);
      const r = parseInt(m[8], 10);
      const b = parseInt(m[9], 10);
      const tail = m[10] || '';

      while (stack.length && stack[stack.length - 1].indent >= indent) {
        stack.pop();
      }
      const parent = stack.length ? stack[stack.length - 1] : { id: 0, absL: 0, absT: 0, hidden: false };
      const grandParent = stack.length >= 2 ? stack[stack.length - 2] : { id: 0 };
      const nodeId = nextNodeId++;
      const absL = parent.absL + l;
      const absT = parent.absT + t;
      const absR = parent.absL + r;
      const absB = parent.absT + b;
      const hidden = parent.hidden || vis !== 'V';

      stack.push({ id: nodeId, indent, absL, absT, hidden });

      if (decorW === 0 && (r - l) > 200 && (b - t) > 200) {
        decorW = r - l;
        decorH = b - t;
      }

      if (hidden) continue;
      const w = absR - absL;
      const h = absB - absT;
      const cx = (absL + absR) / 2;
      const cy = (absT + absB) / 2;
      const isEditCls = editClsRe.test(clsName);

      // Track the currently focused text input (second flags group has 'F', e.g. ".F......").
      // Once an actual EditText/Entry is found, never let a non-edit wrapper or tiny child overwrite it!
      if (flags2.includes('F') && w > 80 && h > 24 && h < 700) {
        const area = w * h;
        if (!focusedEdit) {
          focusedEdit = { l: absL, t: absT, r: absR, b: absB, w, h, cx, cy, area, isEditCls, parentId: parent.id, grandParentId: grandParent.id, cls: clsName };
        } else if (isEditCls && (!focusedEdit.isEditCls || area <= focusedEdit.area)) {
          focusedEdit = { l: absL, t: absT, r: absR, b: absB, w, h, cx, cy, area, isEditCls, parentId: parent.id, grandParentId: grandParent.id, cls: clsName };
        } else if (!focusedEdit.isEditCls && area < focusedEdit.area) {
          focusedEdit = { l: absL, t: absT, r: absR, b: absB, w, h, cx, cy, area, isEditCls, parentId: parent.id, grandParentId: grandParent.id, cls: clsName };
        }
      }

      if (w < 24 || h < 24 || w > 500 || h > 320) continue;
      if (!flags.includes('E')) continue;

      const isClickable = flags.includes('C');
      const isLongClickable = flags.includes('L');
      const idMatch = tail.match(/(?:app|android):id\/([^\s}]+)/);
      const resId = idMatch ? idMatch[1] : '';
      const cleanResId = (resId && !resId.includes('(')) ? resId : '';

      // Collect clickable button-sized views for fast ~250ms geometric composer Send detection
      // (essential for WhatsApp / Messenger / Instagram where Meta obfuscates all app:id to "(name removed)"
      // and uiautomator dump takes 6–11 seconds on Realme/Vivo!)
      if (isClickable && !isEditCls && w >= 40 && h >= 40 && w <= 260 && h <= 260) {
        const aspect = Math.max(w / h, h / w);
        if (aspect <= 2.4) {
          clickableBtns.push({
            cls: clsName,
            resId: cleanResId,
            absL, absT, absR, absB, w, h, cx, cy,
            isLongClickable,
            isBtnCls: btnClsRe.test(clsName),
            parentId: parent.id,
            grandParentId: grandParent.id,
          });
        }
      }

      if (!cleanResId || excludeRe.test(cleanResId)) continue;

      let score = 0;
      if (exactSendRe.test(cleanResId)) score = 100;
      else if (broadSendRe.test(cleanResId)) score = 60;
      else continue;

      if (isClickable) score += 25;
      if (decorH > 0 && cy > decorH * 0.35) score += 20;
      if (decorW > 0 && (cx < decorW * 0.25 || cx > decorW * 0.75)) score += 10;

      candidates.push({ resId: cleanResId, cx, cy, score });
    }

    let sendBtn = null;
    if (candidates.length && decorW && decorH) {
      candidates.sort((a, b) => b.score - a.score || b.cy - a.cy);
      const best = candidates[0];
      sendBtn = {
        resId: best.resId,
        nx: Math.max(0.01, Math.min(0.99, best.cx / decorW)),
        ny: Math.max(0.01, Math.min(0.99, best.cy / decorH)),
      };
    }

    // Tier 1C: Fast Geometric Composer Send Button detection directly from View Hierarchy (~250ms!)
    // Finds the outermost clickable (non-long-clickable!) Send button aligned with the focused chat composer.
    let geoSendBtn = null;
    let hasVoiceMic = false;
    if (!sendBtn && focusedEdit && decorW > 0 && decorH > 0 && focusedEdit.cy > decorH * 0.24) {
      const leftSpace = focusedEdit.l;
      const rightSpace = decorW - focusedEdit.r;
      const isRtlComposer = leftSpace > rightSpace + decorW * 0.04;

      const isRowAligned = (b) => {
        const centerAligned = Math.abs(b.cy - focusedEdit.cy) <= Math.max(105, focusedEdit.h * 0.75);
        const bottomAligned = Math.abs(b.absB - focusedEdit.b) <= 95 && b.absT >= focusedEdit.t - 45;
        return centerAligned || bottomAligned;
      };
      const isHorizOutsideEdit = (b) => (b.absL >= focusedEdit.r - 20) || (b.absR <= focusedEdit.l + 20);

      // Safety guard: if a visible long-clickable Voice Mic sits right at the outermost Send slot,
      // the input box is currently EMPTY — never mis-tap the paperclip/camera icon next to it!
      for (const b of clickableBtns) {
        if (!isRowAligned(b) || !isHorizOutsideEdit(b)) continue;
        const atSendOuterEdge = isRtlComposer ? (b.cx < decorW * 0.17) : (b.cx > decorW * 0.83);
        if (atSendOuterEdge && b.isLongClickable) {
          hasVoiceMic = true;
          break;
        }
      }

      if (!hasVoiceMic) {
        const scoreSide = (wantRtl) => {
          const sideHits = [];
          for (const b of clickableBtns) {
            if (b.isLongClickable) continue;
            if (b.resId && excludeRe.test(b.resId)) continue;
            if (!isRowAligned(b)) continue;
            const onSide = wantRtl
              ? (b.absR <= focusedEdit.l + 20 && b.cx < decorW * 0.19)
              : (b.absL >= focusedEdit.r - 20 && b.cx > decorW * 0.81);
            if (!onSide) continue;

            const edgeFrac = wantRtl ? (1 - b.cx / decorW) : (b.cx / decorW); // closer to 1.0 = closer to outer screen edge
            let sc = Math.round(edgeFrac * 100);
            if (edgeFrac >= 0.85) sc += 55;
            if (b.parentId !== focusedEdit.parentId) sc += 40; // Separate from pill (excludes attach/emoji inside pill!)
            if (b.isBtnCls) sc += 20;
            if (Math.max(b.w / b.h, b.h / b.w) <= 1.4) sc += 15;
            if (Math.abs(b.cy - focusedEdit.cy) < 60) sc += 15;
            sideHits.push({ b, sc, edgeFrac });
          }
          sideHits.sort((a, b) => b.sc - a.sc || b.edgeFrac - a.edgeFrac);
          return sideHits[0] || null;
        };

        let pick = scoreSide(isRtlComposer);
        // Fallback to opposite side only if primary side had nothing and opposite side has a true outer-edge button
        if (!pick) {
          const alt = scoreSide(!isRtlComposer);
          if (alt && alt.edgeFrac >= 0.85 && alt.b.parentId !== focusedEdit.parentId) {
            pick = alt;
          }
        }
        if (pick) {
          geoSendBtn = {
            cls: pick.b.cls,
            cx: pick.b.cx,
            cy: pick.b.cy,
            nx: Math.max(0.01, Math.min(0.99, pick.b.cx / decorW)),
            ny: Math.max(0.01, Math.min(0.99, pick.b.cy / decorH)),
          };
        }
      }
    }

    return { topPkg: targetSec.pkg || curActivityPkg, sendBtn, geoSendBtn, hasVoiceMic, focusedEdit, decorW, decorH, hasObfuscatedIds };
  }

  _parseSendButtonFromUiXml(xmlText, fallbackW = 0, fallbackH = 0) {
    if (!xmlText || !xmlText.includes('<node')) return null;

    const getAttr = (tag, name) => {
      const m = tag.match(new RegExp(`${name}="([^"]*)"`));
      return m ? m[1] : '';
    };

    const nodes = [];
    let rootW = fallbackW;
    let rootH = fallbackH;
    let focusedEdit = null;

    for (const m of xmlText.matchAll(/<node\s+[^>]+>/g)) {
      const tag = m[0];
      const boundsStr = getAttr(tag, 'bounds');
      const bm = boundsStr.match(/\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/);
      if (!bm) continue;
      const l = parseInt(bm[1], 10);
      const t = parseInt(bm[2], 10);
      const r = parseInt(bm[3], 10);
      const b = parseInt(bm[4], 10);
      const w = r - l;
      const h = b - t;

      if (l === 0 && t === 0 && w > 300 && h > 300 && (w > rootW || h > rootH)) {
        rootW = Math.max(rootW, w);
        rootH = Math.max(rootH, h);
      }

      const cls = getAttr(tag, 'class');
      const resId = getAttr(tag, 'resource-id');
      const desc = getAttr(tag, 'content-desc').trim();
      const text = getAttr(tag, 'text').trim();
      const clickable = getAttr(tag, 'clickable') === 'true';
      const longClickable = getAttr(tag, 'long-clickable') === 'true';
      const enabled = getAttr(tag, 'enabled') !== 'false';
      const focused = getAttr(tag, 'focused') === 'true';

      const node = { l, t, r, b, w, h, cx: (l + r) / 2, cy: (t + b) / 2, cls, resId, desc, text, clickable, longClickable, enabled, focused };
      nodes.push(node);

      if (focused && (/EditText|AutoCompleteTextView|Entry/i.test(cls) || (w > 120 && h > 28 && h < 650))) {
        if (!focusedEdit || /EditText/i.test(cls)) focusedEdit = node;
      }
    }

    if (!rootW || !rootH) return null;

    const exactDescRe = /^(send|send message|send sms|send mms|send reply|submit|post|إرسال|ارسال|إرسال الرسالة|ارسال الرسالة|إرسال رسالة|ارسال رسالة|أرسل|ارسل)$/i;
    const broadDescRe = /(?:^|[\s,._-])(send|إرسال|ارسال|أرسل|ارسل)(?:$|[\s,._-])/i;
    const exactIdRe = /(?:^|\/)(send|send_btn|btn_send|send_button|chat_send_button|chat_input_send_button|composer_send_button|row_thread_composer_button_send|send_message_button|send_message_button_icon|message_send|button_send|iv_send|ib_send|im_send|send_icon|input_send|submit_send|msg_send)$/i;
    const broadIdRe = /\/[^/]*send[^/]*$/i;
    const excludeRe = /voice|audio|mic|record|صوت|صوتية|ميكروفون|تسجيل|cancel|إلغاء|الغاء|attach|إرفاق|ارفاق|emoji|إيموجي|sticker|ملصق|camera|كاميرا|gallery|معرض|gif|location|موقع|contact|جهة|resend|unsend|forward|تحويل|إعادة توجيه|share|مشاركة|invite|دعوة|status|حالة|payment|دفع|gift|هدية|sender|sending|sent/i;

    const candidates = [];
    for (const n of nodes) {
      if (!n.enabled) continue;
      if (n.w < 28 || n.h < 28 || n.w > 460 || n.h > 300) continue;
      if (/EditText/i.test(n.cls)) continue;
      if (excludeRe.test(n.desc) || excludeRe.test(n.resId)) continue;

      let score = 0;
      if (n.desc && exactDescRe.test(n.desc)) score = 160;
      else if (n.resId && exactIdRe.test(n.resId)) score = 150;
      else if (n.text && n.clickable && exactDescRe.test(n.text)) score = 135;
      else if (n.desc && broadDescRe.test(n.desc)) score = 115;
      else if (n.resId && broadIdRe.test(n.resId)) score = 95;
      else continue;

      if (n.clickable) score += 25;
      if (n.cy > rootH * 0.28) score += 20;
      if (n.cx < rootW * 0.25 || n.cx > rootW * 0.75) score += 15;
      if (focusedEdit && Math.abs(n.cy - focusedEdit.cy) < 180) score += 25;

      candidates.push({ node: n, score, reason: n.desc || n.resId || n.text });
    }

    // Pass 2: Unlabeled Send icon right next to a focused non-empty composer EditText (never long-clickable voice mic!)
    if (!candidates.length && focusedEdit && focusedEdit.cy > rootH * 0.30 && focusedEdit.text.length > 0) {
      for (const n of nodes) {
        if (!n.enabled || !n.clickable || n.longClickable) continue;
        if (n.w < 48 || n.h < 48 || n.w > 240 || n.h > 240) continue;
        if (/EditText/i.test(n.cls)) continue;
        if (excludeRe.test(n.desc) || excludeRe.test(n.resId)) continue;
        const alignedY = Math.abs(n.cy - focusedEdit.cy) < 110;
        const outsideX = n.l >= focusedEdit.r - 24 || n.r <= focusedEdit.l + 24;
        const atEdge = n.cx > rootW * 0.80 || n.cx < rootW * 0.20;
        if (alignedY && outsideX && atEdge) {
          candidates.push({ node: n, score: 80, reason: 'composer_edge_btn' });
        }
      }
    }

    if (!candidates.length) return null;
    candidates.sort((a, b) => b.score - a.score || b.node.cy - a.node.cy);
    const best = candidates[0];
    return {
      reason: best.reason,
      rootW,
      rootH,
      cy: best.node.cy,
      editCy: focusedEdit ? focusedEdit.cy : best.node.cy,
      nx: Math.max(0.01, Math.min(0.99, best.node.cx / rootW)),
      ny: Math.max(0.01, Math.min(0.99, best.node.cy / rootH)),
    };
  }

  _tapPoint(nx, ny) {
    this.injectTouch(0, nx, ny);
    setTimeout(() => this.injectTouch(1, nx, ny), 35);
  }

  async sendChatEnter() {
    // Smart 4-Tier Chat Enter:
    // 1A) Fast dumpsys activity top (~250ms): direct resource-id Send match (Telegram, Discord, SMS, Signal, etc.)
    // 1C) Fast dumpsys geometric Send match (~250ms): finds the live non-long-clickable Send button right next to the focused composer!
    //     Works on WhatsApp / Messenger / Instagram EVEN WHEN Meta strips all app:id to "(name removed)" — ZERO slow uiautomator wait!
    // 1B) Instant verified cache hit (~250ms) when Send button isn't covered by a Voice Mic.
    // 2) uiautomator --compressed fallback (extended timeout for slow OEM HALs like Realme/Vivo if 1A/1C/1B miss).
    // 3) Clean fallback: KEYCODE_ENTER on Search bars, Chrome, Games, Notes, Login forms (never sends dead Ctrl+Enter to WhatsApp!).
    if (this._enterBusy) {
      return { mode: 'debounced' };
    }
    this._enterBusy = true;
    try {
      const serial = this.activeSerial || await this._resolveReadySerial();
      if (!serial) {
        this.injectKeycode(66, 0);
        return { mode: 'keycode_enter_no_serial' };
      }

      const dump = await this._execAdb(['-s', serial, 'shell', 'dumpsys', 'activity', 'top'], 3500).catch(() => '');
      const meta = this._parseActivityTopMeta(dump);

      // Tier 1A: Explicit Send resource-id found right in dumpsys activity top (~250ms!)
      if (meta.sendBtn) {
        this._tapPoint(meta.sendBtn.nx, meta.sendBtn.ny);
        return { mode: 'tap_send_fast', resId: meta.sendBtn.resId, nx: meta.sendBtn.nx, ny: meta.sendBtn.ny };
      }

      const isChatPkg = /whatsapp|telegram|discord|facebook\.orca|messenger|instagram|snapchat|viber|messaging|messages|mms|sms|slack|signal|tiktok|musically|line|wechat|tencent\.mm|facebook\.katana|twitter|x\.android|teams|skype|element|threema/i.test(meta.topPkg);
      const inTopSearchBar = !!(meta.focusedEdit && meta.decorH > 0 && meta.focusedEdit.cy < meta.decorH * 0.22);

      // If user is in a top Search bar (even inside WhatsApp!), always send normal Enter to submit the search!
      if (inTopSearchBar) {
        this.injectKeycode(66, 0);
        return { mode: 'keycode_enter_search', pkg: meta.topPkg };
      }

      // If a visible long-clickable Voice Mic is occupying the outer Send slot, input is empty — never tap mic or attach!
      if (isChatPkg && meta.hasVoiceMic) {
        return { mode: 'skip_empty_voice_mic', pkg: meta.topPkg };
      }

      // Tier 1C: Instant Geometric Send Button right next to focused composer (~250ms, works on obfuscated WhatsApp/Messenger/IG!)
      if ((isChatPkg || meta.hasObfuscatedIds) && meta.geoSendBtn) {
        const w = meta.decorW || this.videoWidth || 1080;
        const h = meta.decorH || this.videoHeight || 2400;
        this._sendBtnCache.set(`${meta.topPkg}:${w}x${h}`, {
          nx: meta.geoSendBtn.nx,
          ny: meta.geoSendBtn.ny,
          rootW: w,
          rootH: h,
          editCy: meta.focusedEdit?.cy || meta.geoSendBtn.cy,
          at: Date.now(),
        });
        this._tapPoint(meta.geoSendBtn.nx, meta.geoSendBtn.ny);
        return { mode: 'tap_send_geo', pkg: meta.topPkg, cls: meta.geoSendBtn.cls, nx: meta.geoSendBtn.nx, ny: meta.geoSendBtn.ny };
      }

      // Tier 1B: Instant verified cache hit (~250ms!) for subsequent messages in the same chat app
      const cacheKey = `${meta.topPkg}:${meta.decorW || this.videoWidth}x${meta.decorH || this.videoHeight}`;
      const cached = this._sendBtnCache.get(cacheKey);
      if (isChatPkg && cached && (Date.now() - cached.at) < 90000) {
        const refH = meta.decorH || cached.rootH || 2400;
        const editMatches = meta.focusedEdit
          ? (meta.focusedEdit.cy > refH * 0.28 && Math.abs(meta.focusedEdit.cy - cached.editCy) < refH * 0.08)
          : (Date.now() - cached.at) < 25000;
        if (editMatches) {
          const deltaY = meta.focusedEdit ? (meta.focusedEdit.cy - cached.editCy) / refH : 0;
          const adjNy = Math.max(0.1, Math.min(0.98, cached.ny + deltaY));
          this._tapPoint(cached.nx, adjNy);
          cached.at = Date.now();
          return { mode: 'tap_send_cached', pkg: meta.topPkg, nx: cached.nx, ny: adjNy };
        }
      }

      // Tier 2: Accessibility XML dump fallback (only reached if 1A/1C/1B all missed; longer timeout handles slower OEM HALs!)
      if (isChatPkg || (meta.hasObfuscatedIds && meta.focusedEdit && meta.decorH > 0 && meta.focusedEdit.cy > meta.decorH * 0.30)) {
        // Telegram / Discord / Slack / Google Messages natively support Ctrl+Enter right away without waiting 6-11s for uiautomator!
        if (/telegram|discord|slack|messaging/i.test(meta.topPkg)) {
          this.injectKeycode(66, 0x3000);
          return { mode: 'ctrl_enter', pkg: meta.topPkg };
        }
        const xml = await this._execAdb(
          ['-s', serial, 'shell', 'uiautomator dump --compressed /data/local/tmp/nh_ui.xml && cat /data/local/tmp/nh_ui.xml'],
          13000
        ).catch(() => '');
        const uiBtn = this._parseSendButtonFromUiXml(xml, meta.decorW || this.videoWidth, meta.decorH || this.videoHeight);
        if (uiBtn) {
          this._sendBtnCache.set(`${meta.topPkg}:${uiBtn.rootW}x${uiBtn.rootH}`, {
            nx: uiBtn.nx,
            ny: uiBtn.ny,
            rootW: uiBtn.rootW,
            rootH: uiBtn.rootH,
            editCy: meta.focusedEdit?.cy || uiBtn.editCy,
            at: Date.now(),
          });
          this._tapPoint(uiBtn.nx, uiBtn.ny);
          return { mode: 'tap_send_uiautomator', pkg: meta.topPkg, reason: uiBtn.reason, nx: uiBtn.nx, ny: uiBtn.ny };
        }
      }

      // Tier 3: Standard Enter for non-chat apps, search fields, forms, games
      this.injectKeycode(66, 0);
      return { mode: 'keycode_enter', pkg: meta.topPkg };
    } finally {
      this._enterBusy = false;
    }
  }

  injectText(text) {
    if (!text) return;
    if (this.streamMode === 'scrcpy' && this._ctrlSock && !this._ctrlSock.destroyed) {
      const isAscii = /^[\x20-\x7e]+$/.test(text);
      const data = Buffer.from(text, 'utf8');
      if (isAscii) {
        // Pure printable ASCII -> instant INJECT_TEXT (type=1)
        const b = Buffer.alloc(5 + data.length);
        b.writeUInt8(1, 0);
        b.writeUInt32BE(data.length, 1);
        data.copy(b, 5);
        this._ctrlSock.write(b);
      } else {
        // Arabic / Unicode / Emoji -> instant SET_CLIPBOARD with paste=1 (type=9)!
        const b = Buffer.alloc(14 + data.length);
        b.writeUInt8(9, 0);                       // SC_CONTROL_MSG_TYPE_SET_CLIPBOARD
        b.writeBigUInt64BE(this._clipSeq++, 1);   // sequence
        b.writeUInt8(1, 9);                       // paste = true!
        b.writeUInt32BE(data.length, 10);
        data.copy(b, 14);
        this._ctrlSock.write(b);
      }
      return;
    }
    if (this.activeSerial && this._isValidSerial(this.activeSerial)) {
      const cleanText = String(text).replace(/[\r\n\0]/g, ' ').slice(0, 1024);
      const forInput = cleanText.replace(/ /g, '%s');
      const shQuoted = `'${forInput.replace(/'/g, `'\\''`)}'`;
      this._execAdb(['-s', this.activeSerial, 'shell', `input text ${shQuoted}`], 3000).catch(() => {});
    }
  }

  async discoverMdns() {
    try {
      const out = await this._execAdb(['mdns', 'services'], 3500);
      const services = [];
      for (const line of out.split(/\r?\n/)) {
        const m = line.match(/(\S+)\s+(_adb(?:-tls-(?:pairing|connect))?\._tcp\.?)\s+(\d+\.\d+\.\d+\.\d+:\d+)/i);
        if (m) {
          const svcType = m[2].toLowerCase();
          services.push({
            name: m[1],
            kind: svcType.includes('pairing') ? 'pair' : 'connect',
            tls: svcType.includes('_adb-tls-'),
            ipPort: m[3],
          });
        }
      }
      return services;
    } catch {
      return [];
    }
  }

  detectUsbPhones() {
    return new Promise((resolve) => {
      const cmd = `Get-PnpDevice -PresentOnly -Class WPD,AndroidUsbDeviceClass -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FriendlyName`;
      execFile('powershell', ['-NoProfile', '-Command', cmd], { windowsHide: true, timeout: 3000 }, (err, stdout) => {
        if (err || !stdout) return resolve([]);
        const list = stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        resolve(list);
      });
    });
  }

  async getDiagnostics(knownPhoneIp = null) {
    if (this._diagBusy && this._lastDiag) return { ...this._lastDiag, knownPhoneIp };
    this._diagBusy = true;
    try {
      await this.ensureDaemon();
      this.mdnsWatcher.queryNow();
      // Run ADB commands SEQUENTIALLY so two adb.exe processes never race on tcp:5037!
      let devices = await this.listDevices();
      // Prune disconnected serials from _knownConnected so toggling Wireless Debugging OFF -> ON always auto-reconnects!
      const liveSerials = new Set(devices.filter((d) => d.state === 'device').map((d) => d.serial));
      for (const s of [...this._knownConnected]) {
        if (!liveSerials.has(s)) this._knownConnected.delete(s);
      }

      // Auto-cleanup ghost offline/revoked Wi-Fi TCP devices OR accidental PC-IP entries!
      // (When a user deletes the PC fingerprint from Wireless Debugging on their phone, adb leaves an `unauthorized` Wi-Fi ghost — disconnect it cleanly so zero spam!)
      const badTcp = devices.filter((d) =>
        (d.transport === 'wifi' && (d.state === 'offline' || d.state === 'unauthorized'))
        || (d.serial.includes(':') && this._isHostIp(d.serial.split(':')[0]))
      );
      if (badTcp.length) {
        for (const ghost of badTcp) {
          await this._execAdb(['disconnect', ghost.serial], 2500).catch(() => {});
          this._knownConnected.delete(ghost.serial);
          const gIp = ghost.ip || (ghost.serial.includes(':') ? ghost.serial.split(':')[0] : '');
          if (gIp && ghost.state === 'unauthorized') {
            this._revokedEndpoints.set(ghost.serial, Date.now());
            this._unpairedMdnsIps.set(gIp, Date.now());
            this._revokedIps.set(gIp, Date.now());
            try {
              if (this.getConfig()?.lastAdbWirelessAddr === ghost.serial) {
                this.saveConfig({ lastAdbWirelessAddr: '' });
              }
            } catch {}
          }
        }
        devices = await this.listDevices();
      }
      // Never show dead/revoked Wi-Fi unauthorized ghosts in the UI dropdown (only physical USB unauthorized needs "Tap Always Allow")
      devices = devices.filter((d) => !(d.transport === 'wifi' && d.state !== 'device'));

      // If no authorized device yet, silently try reconnecting our remembered wireless phone!
      if (!devices.some((d) => d.state === 'device')) {
        const reconnected = await this.tryReconnectSaved(knownPhoneIp, false);
        if (reconnected) {
          devices = (await this.listDevices()).filter((d) => !(d.transport === 'wifi' && d.state !== 'device'));
        }
      }

      // Note: Do NOT automatically run `adb tcpip 5555` in the background when a USB phone is plugged in!
      // Running tcpip 5555 resets Android's USB gadget and triggers annoying unsolicited "USB Tethering" popups on Realme/Oppo/Vivo.
      // Users can still promote USB -> Wireless ADB manually via /api/android/wireless if they want scrcpy over Wi-Fi.

      const adbMdns = await this.discoverMdns();
      const udpMdns = this.mdnsWatcher.getServices();
      // Merge deduplicated mDNS services & sort TLS (_adb-tls-connect._tcp) BEFORE non-TLS (:5555)
      // so phones with both services (like Vivo) ALWAYS connect over authorized TLS instead of unauthorized :5555!
      const seen = new Set();
      const mdns = [];
      for (const s of [...udpMdns, ...adbMdns]) {
        const sIp = s.ip || s.ipPort.split(':')[0];
        if (this._isHostIp(sIp)) continue;
        const k = `${s.kind}|${s.ipPort}`;
        if (seen.has(k)) continue;
        seen.add(k);
        mdns.push({ ...s, ip: sIp });
      }
      mdns.sort((a, b) => {
        const rank = (x) => (x.kind === 'pair' ? 3 : (x.tls ? 2 : 1));
        return rank(b) - rank(a);
      });
      for (const s of mdns) {
        if (s.kind === 'pair' || !liveSerials.has(s.ipPort)) {
          this._onMdnsService(s).catch(() => {});
        }
      }

      const usbPhones = devices.length ? [] : await this.detectUsbPhones();
      const connectedIps = new Set(devices.filter((d) => d.state === 'device').map((d) => d.ip || (d.serial.includes(':') ? d.serial.split(':')[0] : '')).filter(Boolean));
      const connectMdns = mdns.filter((s) => s.kind === 'connect');
      const pairMdns = mdns.filter((s) => s.kind === 'pair' && (!this._qrSession || !String(s.name || '').toLowerCase().includes(String(this._qrSession.name || '').toLowerCase())));
      const now = Date.now();
      const wirelessDetectedNeedsTrust = connectMdns.some((s) => {
        if (!s.tls) return false;
        const ip = s.ip || s.ipPort.split(':')[0];
        if (connectedIps.has(ip)) return false;
        const ts = this._unpairedMdnsIps.get(ip) || 0;
        return ts > 0 && (now - ts < 30 * 60 * 1000);
      });
      this._lastDiag = {
        devices,
        mdns,
        pairMdns,
        usbPhones,
        knownPhoneIp,
        wirelessDetectedNeedsTrust,
        savedWirelessAddr: this.getConfig()?.lastAdbWirelessAddr || '',
        qrState: this._qrSession ? { state: this._qrSession.state, message: this._qrSession.message } : null,
        status: this.getToolStatus(),
      };
      return this._lastDiag;
    } finally {
      this._diagBusy = false;
    }
  }

  // ==================== NATIVE SCRCPY POPOUT (SCREEN & CAMERA) ====================
  launchNativePopout(serial, opts = {}) {
    if (serial && !this._isValidSerial(serial)) throw new Error('Invalid device serial');
    if (this._popoutProc && !this._popoutProc.killed) {
      try { this._popoutProc.kill(); } catch {}
    }
    const args = [];
    if (serial) args.push('-s', serial);
    args.push('--window-title', opts.alwaysOnTop ? 'NexusHub — Floating Phone' : 'NexusHub — Phone Mirror', '--max-fps', '60');
    if (opts.alwaysOnTop) args.push('--always-on-top');
    if (opts.fullscreen) args.push('--fullscreen');
    this._popoutProc = spawn(this.scrcpyPath, args, {
      windowsHide: false,
      detached: true,
      env: { ...process.env, ADB: this.adbPath },
    });
    this._popoutProc.on('error', () => {});
    return { ok: true };
  }

  launchNativeCamera({ serial, facing = 'back', size = '1920x1080', fps = 30, torch = false, mirror = false } = {}) {
    if (serial && !this._isValidSerial(serial)) throw new Error('Invalid device serial');
    const safeSize = /^\d{3,4}x\d{3,4}$/.test(String(size || '')) ? String(size) : '1920x1080';
    const safeFps = Math.max(15, Math.min(60, Math.floor(Number(fps) || 30)));
    this.stopNativeCamera();
    const args = [
      '--video-source=camera',
      `--camera-facing=${facing === 'front' ? 'front' : 'back'}`,
      `--camera-size=${safeSize}`,
      `--camera-fps=${safeFps}`,
      '--no-audio',
      '--window-title', `NexusHub Live Cam (${facing.toUpperCase()})`,
    ];
    if (serial) args.unshift('-s', serial);
    if (torch && facing !== 'front') args.push('--camera-torch');
    if (mirror) args.push('--capture-orientation=flip0');

    this._camPopoutProc = spawn(this.scrcpyPath, args, {
      windowsHide: false,
      env: { ...process.env, ADB: this.adbPath },
    });
    this._camPopoutProc.on('exit', () => {
      this._camPopoutProc = null;
      this.emit('cam_popout_exit');
    });
    this._camPopoutProc.on('error', () => {});
    return { ok: true, args };
  }

  stopNativeCamera() {
    if (this._camPopoutProc && !this._camPopoutProc.killed) {
      try { this._camPopoutProc.kill(); } catch {}
    }
    this._camPopoutProc = null;
    return { ok: true };
  }

  // ==================== DIRECT HARDWARE PHONE CAMERA STREAM (scrcpy 5.0.1 -> PC Viewer + Discord Virtual Cam!) ====================
  async _enableCamPowerShield(serial) {
    if (!serial) return;
    this._camShieldSerial = serial;
    // Prevent Android Doze, Battery Saver, SoC CPU throttling & Wi-Fi sleep when user locks phone / presses Power button!
    await this._execAdb(
      ['-s', serial, 'shell', 'dumpsys deviceidle disable >/dev/null 2>&1; cmd power set-mode 0 >/dev/null 2>&1; cmd power set-fixed-performance-mode-enabled true >/dev/null 2>&1; settings put global wifi_sleep_policy 2 >/dev/null 2>&1'],
      3500
    ).catch(() => {});
  }

  async _restoreCamPowerShield(serial) {
    const target = serial || this._camShieldSerial;
    if (!target) return;
    this._camShieldSerial = null;
    await this._execAdb(
      ['-s', target, 'shell', 'cmd power set-fixed-performance-mode-enabled false >/dev/null 2>&1; dumpsys deviceidle enable >/dev/null 2>&1'],
      3000
    ).catch(() => {});
  }

  async startDirectCameraStream({ serial, facing = 'back', size = '1920x1080', fps = 30, torch = false, mirror = false, rotate = 0, knownPhoneIp = null, _isWatchdogRestart = false } = {}) {
    await this.stopDirectCameraStream({ keepShield: _isWatchdogRestart });
    if (!_isWatchdogRestart) this._camRestartCount = 0;
    await this.ensureDaemon();

    let devices = await this.listDevices();
    let dev = serial ? devices.find((d) => d.serial === serial && d.state === 'device') : devices.find((d) => d.state === 'device');
    if (!dev) {
      await this.tryReconnectSaved(knownPhoneIp, true);
      for (let i = 0; i < 3; i++) {
        devices = await this.listDevices();
        dev = serial ? devices.find((d) => d.serial === serial && d.state === 'device') : devices.find((d) => d.state === 'device');
        if (dev) break;
        await new Promise((r) => setTimeout(r, 300));
      }
    }
    if (!dev) throw new Error('لم يتم العثور على الموبايل على الواي فاي — تأكد إن الموبايل متصل بنفس شبكة الواي فاي.');

    const targetSerial = dev.serial;
    this._camActiveSerial = targetSerial;
    await this._enableCamPowerShield(targetSerial);

    await this._execAdb(['-s', targetSerial, 'shell', 'rm', '-f', '/data/local/tmp/scrcpy-cam.jar'], 4000).catch(() => {});
    await this._execAdb(['-s', targetSerial, 'push', this.scrcpyServerPath, '/data/local/tmp/scrcpy-cam.jar'], 10000);
    await this._execAdb(['-s', targetSerial, 'shell', 'chmod', '444', '/data/local/tmp/scrcpy-cam.jar'], 4000).catch(() => {});

    // Java Integer.parseInt(scid, 16) requires a 31-bit signed positive hex integer (bit 31 = 0)!
    const scid = (crypto.randomBytes(4).readUInt32BE(0) & 0x7fffffff).toString(16).padStart(8, '0');
    const sockName = `scrcpy_${scid}`;
    this._camSockName = sockName;

    let videoSock = null;
    let resolveSock, rejectSock;
    const sockReady = new Promise((res, rej) => { resolveSock = res; rejectSock = rej; });

    const tcpSrv = net.createServer((s) => {
      s.setNoDelay(true);
      try { s.setKeepAlive(true, 1000); } catch {}
      if (!videoSock) {
        videoSock = s;
        resolveSock(s);
      } else {
        try { s.destroy(); } catch {}
      }
    });
    this._camTcpSrv = tcpSrv;
    await new Promise((res, rej) => {
      tcpSrv.once('error', rej);
      tcpSrv.listen(0, '127.0.0.1', () => { tcpSrv.removeListener('error', rej); res(); });
    });
    const port = tcpSrv.address().port;
    await this._execAdb(['-s', targetSerial, 'reverse', `localabstract:${sockName}`, `tcp:${port}`], 4000);

    const camFacing = facing === 'front' ? 'front' : 'back';
    const camFps = Math.max(15, Math.min(60, Number(fps) || 30));
    const camSize = /^\d{3,4}x\d{3,4}$/.test(String(size || '')) ? String(size) : '1920x1080';
    const is720 = camSize.includes('720');
    const bitRate = is720 ? 3200000 : (camFps >= 50 ? 6000000 : 4500000);
    const serverArgs = [
      '-s', targetSerial, 'shell',
      'CLASSPATH=/data/local/tmp/scrcpy-cam.jar',
      'app_process', '/', 'com.genymobile.scrcpy.Server',
      this.scrcpyVersion,
      `scid=${scid}`,
      'log_level=info',
      'video_source=camera',
      `camera_facing=${camFacing}`,
      `camera_size=${camSize}`,
      `camera_fps=${camFps}`,
      'audio=false',
      'control=false',
      'video_codec=h264',
      `video_bit_rate=${bitRate}`,
      'video_codec_options=i-frame-interval:int=1,priority:int=0',
      'cleanup=true',
    ];
    if (torch && camFacing !== 'front') {
      serverArgs.push('camera_torch=true');
    }

    this._camSrvProc = spawn(this.adbPath, serverArgs, { windowsHide: true });
    let errLog = '';
    this._camSrvProc.stderr.on('data', (d) => { errLog += d.toString(); });
    this._camSrvProc.stdout.on('data', (d) => { errLog += d.toString(); });
    this._camSrvProc.on('exit', () => {
      rejectSock?.(new Error(`Camera server exited: ${errLog.slice(0, 200)}`));
      if (this.directCamState?.running) {
        this.stopDirectCameraStream();
        this.emit('cam_direct_stopped');
      }
    });

    const tmr = setTimeout(() => rejectSock?.(new Error(`Camera connect timeout: ${errLog.slice(0, 180)}`)), 7000);
    try { await sockReady; }
    finally { clearTimeout(tmr); try { tcpSrv.close(); } catch {} this._camTcpSrv = null; }

    const meta = await this._readScrcpyHeader(videoSock);
    this._camVideoSock = videoSock;
    this._camLastFrameAt = Date.now();
    this.directCamState = {
      running: true,
      serial: targetSerial,
      facing: camFacing,
      size: camSize,
      fps: camFps,
      torch: !!(torch && camFacing !== 'front'),
      mirror: !!mirror,
      rotate: Number(rotate) || 0,
      width: meta.width,
      height: meta.height,
      knownPhoneIp,
    };

    // Auto-Stall Watchdog: if Android pauses Camera2/MediaCodec for >3.2s during a screen lock/unlock transition, seamlessly recover!
    if (this._camWatchdog) clearInterval(this._camWatchdog);
    this._camWatchdog = setInterval(() => {
      if (!this.directCamState?.running) return;
      const idleMs = Date.now() - this._camLastFrameAt;
      if (idleMs > 3400 && this._camRestartCount < 5) {
        const snap = { ...this.directCamState };
        this._camRestartCount++;
        this._camLastFrameAt = Date.now();
        this.startDirectCameraStream({ ...snap, _isWatchdogRestart: true }).catch(() => {});
      }
    }, 1500);

    // Pump camera H.264 packets cleanly (handles scrcpy 5.x in-band PACKET_FLAG_SESSION too!)
    let buf = meta.remainder || Buffer.alloc(0);
    const camIsV5 = !!meta.isV5;
    const pump = () => {
      while (buf.length >= 12) {
        const ptsHi = buf.readUInt32BE(0);
        const ptsLo = buf.readUInt32BE(4);
        const pktSize = buf.readUInt32BE(8);
        if (camIsV5 && (ptsHi & 0x80000000) !== 0) {
          buf = buf.subarray(12);
          if (this.directCamState && ptsLo > 0 && ptsLo <= 8192 && pktSize > 0 && pktSize <= 8192) {
            this.directCamState.width = ptsLo;
            this.directCamState.height = pktSize;
          }
          continue;
        }
        if (pktSize === 0 || pktSize > 16 * 1024 * 1024) {
          if (pktSize === 0) { buf = buf.subarray(12); continue; }
          buf = Buffer.alloc(0);
          return;
        }
        if (buf.length < 12 + pktSize) break;
        const payload = buf.subarray(12, 12 + pktSize);
        buf = buf.subarray(12 + pktSize);
        const { hasSps, hasIdr } = this._detectH264NalFlags(payload);
        const flagConfig = camIsV5 ? ((ptsHi & 0x40000000) !== 0) : ((ptsHi & 0x80000000) !== 0);
        const flagKey = camIsV5 ? ((ptsHi & 0x20000000) !== 0) : ((ptsHi & 0x40000000) !== 0);
        const isConfig = flagConfig || hasSps;
        const isKeyframe = flagKey || hasIdr;
        const flags = (isConfig ? 1 : 0) | (isKeyframe ? 2 : 0);
        this._camLastFrameAt = Date.now();
        this._camRestartCount = 0;
        this.emit('cam_h264', { flags, data: payload });
      }
    };
    pump();
    videoSock.on('data', (chunk) => { buf = Buffer.concat([buf, chunk]); pump(); });
    videoSock.on('error', () => {});
    videoSock.on('close', () => {
      if (this.directCamState?.running) {
        this.stopDirectCameraStream();
        this.emit('cam_direct_stopped');
      }
    });

    return { ok: true, ...this.directCamState };
  }

  async stopDirectCameraStream({ keepShield = false } = {}) {
    const wasRunning = !!(this.directCamState?.running);
    const prevSerial = this._camActiveSerial;
    this.directCamState = null;
    if (this._camWatchdog) { clearInterval(this._camWatchdog); this._camWatchdog = null; }
    try { this._camTcpSrv?.close(); } catch {}
    try { this._camVideoSock?.destroy(); } catch {}
    try { this._camSrvProc?.kill(); } catch {}
    this._camTcpSrv = null;
    this._camVideoSock = null;
    this._camSrvProc = null;
    if (prevSerial && this._camSockName) {
      await this._execAdb(['-s', prevSerial, 'reverse', '--remove', `localabstract:${this._camSockName}`], 2000).catch(() => {});
    }
    this._camSockName = null;
    this._camActiveSerial = null;
    if (!keepShield) {
      await this._restoreCamPowerShield(prevSerial);
    }
    return { ok: true, wasRunning };
  }

  close() {
    if (this._qrPollTimer) { clearInterval(this._qrPollTimer); this._qrPollTimer = null; }
    this.mdnsWatcher?.stop();
    this.stopStream();
    this.stopDirectCameraStream();
    this.stopNativeCamera();
    try { this._popoutProc?.kill(); } catch {}
  }
}
