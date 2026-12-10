import net from 'node:net';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

const OP_HANDSHAKE = 0;
const OP_FRAME = 1;
const OP_CLOSE = 2;
const OP_PING = 3;
const OP_PONG = 4;

export class DiscordController extends EventEmitter {
  constructor(winBridge, getConfig, saveConfig) {
    super();
    this.winBridge = winBridge;
    this.getConfig = getConfig;
    this.saveConfig = saveConfig;

    // Live state across 4 unified layers: RPC > Focused UIA > Physical Hotkey Hook > LevelDB MediaEngineStore (works minimized/tray!)
    // Tracks selfMuted separately from deafened — IDENTICAL to Discord's own MediaEngineStore!
    // Effective muted = selfMuted || deafened, so Deafen -> Undeafen restores exact prior selfMuted instantly!
    this.keybindState = { selfMuted: false, muted: false, deafened: false };
    this.uiaState = { detected: false, visible: false, focused: false, muted: false, deafened: false, inCall: false };
    this.levelDbState = { detected: false, selfMuted: false, muted: false, deafened: false, mtimeMs: 0 };
    this.autoDetectedKeybinds = { detected: false, mute: '', deafen: '', disconnect: '', source: '' };
    this._lastActionAt = 0;

    // Live RPC state
    this.socket = null;
    this.rpcConnected = false;
    this.rpcAuthenticated = false;
    this.rpcUser = null;
    this.rpcError = '';
    this.voiceSettings = { mute: false, deaf: false, inputVolume: 100, outputVolume: 100 };
    this.voiceChannel = null; // { id, name, guildId, members: [...] }
    this.speakingUsers = new Set();
    this._pendingRpc = new Map();
    this._recvBuf = Buffer.alloc(0);
    this._reconnectTimer = null;
  }

  syncWatchKeys() {
    const kb = this.getConfig()?.discord?.keybinds || {
      mute: 'Ctrl+Shift+M',
      deafen: 'Ctrl+Shift+D',
      disconnect: 'Ctrl+Shift+X',
    };
    try { this.winBridge.setDiscordWatchKeys(kb); } catch {}
  }

  applyAutoDetectedKeybinds(detected, persist = true) {
    if (!detected) return false;
    const mute = String(detected.mute || '').trim();
    const deafen = String(detected.deafen || '').trim();
    const disconnect = String(detected.disconnect || '').trim();
    if (!mute && !deafen && !disconnect) return false;

    this.autoDetectedKeybinds = {
      detected: true,
      mute,
      deafen,
      disconnect,
      source: detected.source || '',
    };

    const cfg = this.getConfig();
    const curKb = cfg?.discord?.keybinds || {
      mute: 'Ctrl+Shift+M',
      deafen: 'Ctrl+Shift+D',
      disconnect: 'Ctrl+Shift+X',
    };
    const nextKb = {
      mute: mute || curKb.mute,
      deafen: deafen || curKb.deafen,
      disconnect: disconnect || curKb.disconnect,
    };
    const changed = nextKb.mute !== curKb.mute
      || nextKb.deafen !== curKb.deafen
      || nextKb.disconnect !== curKb.disconnect;

    if (changed && persist) {
      this.saveConfig({
        discord: {
          ...(cfg?.discord || {}),
          keybinds: nextKb,
        },
      });
    }
    this.syncWatchKeys();
    this.emit('update');
    return changed;
  }

  _applyLocalVoice(selfMuted, deafened) {
    const sm = !!selfMuted;
    const df = !!deafened;
    const effMuted = sm || df;
    this.keybindState.selfMuted = sm;
    this.keybindState.deafened = df;
    this.keybindState.muted = effMuted;
    this.uiaState.muted = effMuted;
    this.uiaState.deafened = df;
  }

  updateLiveState(info, forceApply = false) {
    if (!info) return;
    if (!info.uiaDetected) {
      const wasDet = this.uiaState.detected || this.uiaState.focused || this.uiaState.visible;
      this.uiaState.detected = false;
      this.uiaState.visible = false;
      this.uiaState.focused = false;
      // Do NOT clear inCall or mute/deaf when Discord is simply minimized to taskbar/tray!
      if (wasDet) this.emit('update');
      return;
    }

    const focused = !!info.windowFocused;
    const visible = info.windowVisible !== false;
    const uiaChanged = !!info.uiaChanged;
    const nextMuted = !!info.muted;
    const nextDeaf = !!info.deafened;
    const nextCall = !!info.inCall;

    const callChanged = this.uiaState.inCall !== nextCall;
    this.uiaState.detected = true;
    this.uiaState.visible = visible;
    this.uiaState.focused = focused;
    this.uiaState.inCall = nextCall;

    // Never let a stale non-transitioning UIA read snap back a click/hotkey within 1.2s!
    if (!uiaChanged && Date.now() - this._lastActionAt < 1200) {
      if (callChanged) this.emit('update');
      return;
    }

    // CRITICAL: When Discord is minimized OR occluded behind another app (not focused), Chromium freezes its UIA tree!
    // Only trust UIA to overwrite mute/deaf when Discord IS focused on top, OR when UIA genuinely observed a live transition!
    if (!focused && !uiaChanged) {
      if (callChanged) this.emit('update');
      return;
    }

    // Preserve selfMuted cleanly when deafened (Discord visually crosses out the mic icon while deafened even when selfMute=false!)
    const nextSelfMuted = nextDeaf ? this.keybindState.selfMuted : nextMuted;
    const effMuted = nextSelfMuted || nextDeaf;
    const changed = callChanged
      || this.keybindState.muted !== effMuted
      || this.keybindState.deafened !== nextDeaf;
    this._applyLocalVoice(nextSelfMuted, nextDeaf);
    if (changed) this.emit('update');
  }

  updateLevelDbState(st, isInitial = false) {
    if (!st || (this.rpcConnected && this.rpcAuthenticated)) return;
    const nextDeaf = !!st.deaf;
    const nextSelfMuted = ('selfMute' in st) ? !!st.selfMute : (!nextDeaf && !!st.mute);
    const nextMuted = nextSelfMuted || nextDeaf;
    const mtimeMs = Number(st.mtimeMs || Date.now());
    const prevDet = this.levelDbState.detected;
    const ldbChanged = !prevDet
      || this.levelDbState.selfMuted !== nextSelfMuted
      || this.levelDbState.deafened !== nextDeaf;
    this.levelDbState = { detected: true, selfMuted: nextSelfMuted, muted: nextMuted, deafened: nextDeaf, mtimeMs };

    // NEVER let an unchanged LevelDB snapshot revert a live Mute/Deafen toggle (Chromium flushes LevelDB lazily every ~60s!)
    if (!isInitial && !ldbChanged) return;
    // Only defer to UIA when Discord is actively focused on top of the screen
    if (this.uiaState.focused && !isInitial) return;
    // Ignore stale delayed Chromium flushes that arrive right after a fresh local toggle
    if (!isInitial && Date.now() - this._lastActionAt < 1500) return;

    const changed = this.keybindState.selfMuted !== nextSelfMuted
      || this.keybindState.muted !== nextMuted
      || this.keybindState.deafened !== nextDeaf;
    this._applyLocalVoice(nextSelfMuted, nextDeaf);
    if (changed || isInitial) this.emit('update');
  }

  onPhysicalHotkey(action) {
    if (this.rpcConnected && this.rpcAuthenticated) return;
    this._lastActionAt = Date.now();
    if (action === 'mute') {
      if (this.keybindState.deafened) {
        // In Discord, pressing Mute while deafened UNDEAFENS and UNMUTES!
        this._applyLocalVoice(false, false);
      } else {
        this._applyLocalVoice(!this.keybindState.selfMuted, false);
      }
      this.emit('update');
    } else if (action === 'deafen') {
      // In Discord, Deafen toggles ONLY deafened — preserving selfMuted so Undeafen restores unmuted immediately!
      this._applyLocalVoice(this.keybindState.selfMuted, !this.keybindState.deafened);
      this.emit('update');
    }
  }

  getState(processInfo = null) {
    const cfg = this.getConfig();
    const rpcActive = this.rpcConnected && this.rpcAuthenticated;
    const liveActive = !rpcActive && (this.uiaState.detected || this.levelDbState.detected);
    return {
      running: processInfo ? !!processInfo.running : false,
      ramMb: processInfo?.ramMb || 0,
      windowTitle: processInfo?.windowTitle || '',
      mode: rpcActive ? 'rpc' : liveActive ? 'live_sync' : 'keybinds',
      syncSource: rpcActive ? 'rpc' : this.uiaState.focused ? 'uia' : this.levelDbState.detected ? 'leveldb' : 'keybinds',
      rpc: {
        configured: !!(cfg.discord?.clientId && cfg.discord?.clientSecret),
        connected: this.rpcConnected,
        authenticated: this.rpcAuthenticated,
        user: this.rpcUser,
        error: this.rpcError,
        clientId: cfg.discord?.clientId || '',
        hasSecret: !!cfg.discord?.clientSecret,
      },
      keybinds: cfg.discord?.keybinds || {
        mute: 'Ctrl+Shift+M',
        deafen: 'Ctrl+Shift+D',
        disconnect: 'Ctrl+Shift+X',
      },
      keybindsAutoDetected: !!this.autoDetectedKeybinds.detected,
      detectedKeybinds: this.autoDetectedKeybinds,
      voice: {
        inCall: rpcActive ? !!this.voiceChannel : !!this.uiaState.inCall,
        channelId: this.voiceChannel?.id || null,
        channelName: this.voiceChannel?.name || (this.uiaState.inCall ? 'Discord Voice' : ''),
        members: (this.voiceChannel?.members || []).map((m) => ({
          ...m,
          speaking: this.speakingUsers.has(m.id),
        })),
        muted: rpcActive ? !!this.voiceSettings.mute : !!this.keybindState.muted,
        deafened: rpcActive ? !!this.voiceSettings.deaf : !!this.keybindState.deafened,
      },
    };
  }

  // ==================== ACTIONS ====================
  async toggleMute() {
    if (this.rpcConnected && this.rpcAuthenticated) {
      const next = !this.voiceSettings.mute;
      const res = await this._rpcCommand('SET_VOICE_SETTINGS', { mute: next });
      if (res) {
        this.voiceSettings.mute = !!res.mute;
        this.voiceSettings.deaf = !!res.deaf;
      }
      this.emit('update');
      return { mode: 'rpc', muted: this.voiceSettings.mute, deafened: this.voiceSettings.deaf };
    }
    const combo = this.getConfig().discord?.keybinds?.mute || 'Ctrl+Shift+M';
    this._lastActionAt = Date.now();
    const res = await this.winBridge.discordToggle('mute', combo).catch(() => null);
    if (res && res.uiaDetected) {
      const nextDeaf = !!res.deafened;
      const nextSelfMuted = nextDeaf ? this.keybindState.selfMuted : !!res.muted;
      this.uiaState.detected = true;
      this.uiaState.inCall = !!res.inCall;
      this._applyLocalVoice(nextSelfMuted, nextDeaf);
      this.emit('update');
      return { mode: 'keybinds', combo, muted: this.keybindState.muted, deafened: this.keybindState.deafened };
    }
    if (this.keybindState.deafened) {
      // Pressing Mute while deafened in Discord UNDEAFENS and UNMUTES!
      this._applyLocalVoice(false, false);
    } else {
      this._applyLocalVoice(!this.keybindState.selfMuted, false);
    }
    this.emit('update');
    return { mode: 'keybinds', combo, muted: this.keybindState.muted, deafened: this.keybindState.deafened };
  }

  async toggleDeafen() {
    if (this.rpcConnected && this.rpcAuthenticated) {
      const next = !this.voiceSettings.deaf;
      const res = await this._rpcCommand('SET_VOICE_SETTINGS', { deaf: next });
      if (res) {
        this.voiceSettings.mute = !!res.mute;
        this.voiceSettings.deaf = !!res.deaf;
      }
      this.emit('update');
      return { mode: 'rpc', muted: this.voiceSettings.mute, deafened: this.voiceSettings.deaf };
    }
    const combo = this.getConfig().discord?.keybinds?.deafen || 'Ctrl+Shift+D';
    this._lastActionAt = Date.now();
    const res = await this.winBridge.discordToggle('deafen', combo).catch(() => null);
    if (res && res.uiaDetected) {
      const nextDeaf = !!res.deafened;
      const nextSelfMuted = nextDeaf ? this.keybindState.selfMuted : !!res.muted;
      this.uiaState.detected = true;
      this.uiaState.inCall = !!res.inCall;
      this._applyLocalVoice(nextSelfMuted, nextDeaf);
      this.emit('update');
      return { mode: 'keybinds', combo, muted: this.keybindState.muted, deafened: this.keybindState.deafened };
    }
    // Exact Discord behavior: Deafen toggles ONLY deafened — preserving selfMuted so Undeafen restores unmuted immediately!
    this._applyLocalVoice(this.keybindState.selfMuted, !this.keybindState.deafened);
    this.emit('update');
    return { mode: 'keybinds', combo, muted: this.keybindState.muted, deafened: this.keybindState.deafened };
  }

  async disconnectCall() {
    if (this.rpcConnected && this.rpcAuthenticated) {
      await this._rpcCommand('SELECT_VOICE_CHANNEL', { channel_id: null, force: true });
      this.voiceChannel = null;
      this.speakingUsers.clear();
      this.emit('update');
      return { mode: 'rpc', disconnected: true };
    }
    const combo = this.getConfig().discord?.keybinds?.disconnect || 'Ctrl+Shift+X';
    const res = await this.winBridge.discordToggle('disconnect', combo).catch(() => null);
    if (res && res.method === 'uia') {
      this.uiaState.inCall = false;
      this.emit('update');
      return { mode: 'uia', disconnected: true };
    }
    this.emit('update');
    return { mode: 'keybinds', combo, disconnected: true };
  }

  // ==================== LOCAL RPC IPC ====================
  async connectRpc(forceAuth = false) {
    const cfg = this.getConfig();
    const clientId = cfg.discord?.clientId?.trim();
    const clientSecret = cfg.discord?.clientSecret?.trim();
    if (!clientId) {
      this.rpcError = 'Missing Discord Application Client ID';
      this.emit('update');
      return { ok: false, error: this.rpcError };
    }

    this.disconnectRpc(false);
    this.rpcError = '';

    try {
      const sock = await this._openIpcPipe();
      this.socket = sock;
      this.rpcConnected = true;
      this._attachSocketHandlers(sock);

      // Handshake
      this._writePacket(OP_HANDSHAKE, { v: 1, client_id: clientId });

      // Wait for READY event (up to 4s)
      await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('Discord IPC handshake timeout')), 4000);
        this.once('_ipc_ready', () => { clearTimeout(t); resolve(); });
        this.once('_ipc_close', () => { clearTimeout(t); reject(new Error('Discord IPC closed')); });
      });

      // Try stored access_token first unless forceAuth
      let token = !forceAuth ? cfg.discord?.accessToken : null;
      let authed = false;
      if (token) {
        try {
          const authData = await this._rpcCommand('AUTHENTICATE', { access_token: token });
          this.rpcUser = authData?.user || null;
          authed = true;
        } catch {
          token = null;
        }
      }

      if (!authed) {
        if (!clientSecret) {
          throw new Error('Client Secret is required to complete OAuth2 authorization');
        }
        const authRes = await this._rpcCommand('AUTHORIZE', {
          client_id: clientId,
          scopes: ['rpc', 'rpc.voice.read', 'rpc.voice.write'],
        }, 60000);

        const code = authRes?.code;
        if (!code) throw new Error('Discord authorization was cancelled');

        const tokenResp = await fetch('https://discord.com/api/oauth2/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            grant_type: 'authorization_code',
            code,
            redirect_uri: cfg.discord?.redirectUri || 'http://127.0.0.1:7777/discord/callback',
          }),
        });
        const tokenJson = await tokenResp.json();
        if (!tokenResp.ok || !tokenJson.access_token) {
          throw new Error(tokenJson.error_description || tokenJson.error || 'Token exchange failed — check Redirect URI in Discord Dev Portal');
        }

        token = tokenJson.access_token;
        this.saveConfig({
          discord: {
            ...cfg.discord,
            accessToken: token,
            refreshToken: tokenJson.refresh_token || '',
          },
        });

        const authData = await this._rpcCommand('AUTHENTICATE', { access_token: token });
        this.rpcUser = authData?.user || null;
      }

      this.rpcAuthenticated = true;
      await this._bootstrapVoiceSubscriptions();
      this.emit('update');
      return { ok: true, user: this.rpcUser };
    } catch (err) {
      this.rpcError = err.message || String(err);
      this.rpcAuthenticated = false;
      this.emit('update');
      return { ok: false, error: this.rpcError };
    }
  }

  disconnectRpc(clearError = true) {
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    if (this.socket) {
      try { this.socket.destroy(); } catch {}
      this.socket = null;
    }
    this.rpcConnected = false;
    this.rpcAuthenticated = false;
    this.voiceChannel = null;
    this.speakingUsers.clear();
    if (clearError) this.rpcError = '';
    for (const [, p] of this._pendingRpc) {
      clearTimeout(p.timer);
      p.reject(new Error('RPC disconnected'));
    }
    this._pendingRpc.clear();
    this.emit('update');
  }

  async _bootstrapVoiceSubscriptions() {
    try {
      const vs = await this._rpcCommand('GET_VOICE_SETTINGS');
      if (vs) {
        this.voiceSettings.mute = !!vs.mute;
        this.voiceSettings.deaf = !!vs.deaf;
      }
    } catch {}

    try {
      const ch = await this._rpcCommand('GET_SELECTED_VOICE_CHANNEL');
      this._setVoiceChannel(ch);
    } catch {}

    try { await this._rpcCommand('SUBSCRIBE', {}, 4000, 'VOICE_SETTINGS_UPDATE'); } catch {}
    try { await this._rpcCommand('SUBSCRIBE', {}, 4000, 'VOICE_CHANNEL_SELECT'); } catch {}
  }

  async _subscribeChannelEvents(channelId) {
    if (!channelId) return;
    const evs = ['VOICE_STATE_CREATE', 'VOICE_STATE_UPDATE', 'VOICE_STATE_DELETE', 'SPEAKING_START', 'SPEAKING_STOP'];
    for (const evt of evs) {
      try { await this._rpcCommand('SUBSCRIBE', { channel_id: channelId }, 3000, evt); } catch {}
    }
  }

  _setVoiceChannel(ch) {
    if (!ch || !ch.id) {
      this.voiceChannel = null;
      this.speakingUsers.clear();
      return;
    }
    const prevId = this.voiceChannel?.id;
    this.voiceChannel = {
      id: ch.id,
      name: ch.name || 'Voice Channel',
      guildId: ch.guild_id || null,
      members: Array.isArray(ch.voice_states)
        ? ch.voice_states.map((s) => ({
            id: s.user?.id || '',
            name: s.nick || s.user?.global_name || s.user?.username || 'User',
            muted: !!(s.voice_state?.self_mute || s.voice_state?.mute),
            deafened: !!(s.voice_state?.self_deaf || s.voice_state?.deaf),
          }))
        : [],
    };
    if (prevId !== ch.id) {
      this.speakingUsers.clear();
      this._subscribeChannelEvents(ch.id);
    }
  }

  _openIpcPipe() {
    return new Promise((resolve, reject) => {
      let idx = 0;
      const tryNext = () => {
        if (idx > 9) return reject(new Error('Discord Desktop app is not running (no local IPC pipe found)'));
        const pipePath = `\\\\?\\pipe\\discord-ipc-${idx++}`;
        const sock = net.createConnection(pipePath);
        const onErr = () => {
          sock.destroy();
          tryNext();
        };
        sock.once('error', onErr);
        sock.once('connect', () => {
          sock.removeListener('error', onErr);
          resolve(sock);
        });
      };
      tryNext();
    });
  }

  _writePacket(op, obj) {
    if (!this.socket || this.socket.destroyed) return;
    const payload = Buffer.from(JSON.stringify(obj), 'utf8');
    const hdr = Buffer.alloc(8);
    hdr.writeUInt32LE(op, 0);
    hdr.writeUInt32LE(payload.length, 4);
    this.socket.write(Buffer.concat([hdr, payload]));
  }

  _rpcCommand(cmd, args = {}, timeoutMs = 5000, evt = undefined) {
    return new Promise((resolve, reject) => {
      if (!this.socket || this.socket.destroyed) return reject(new Error('Not connected to Discord IPC'));
      const nonce = crypto.randomUUID();
      const timer = setTimeout(() => {
        this._pendingRpc.delete(nonce);
        reject(new Error(`Discord RPC timeout (${cmd})`));
      }, timeoutMs);
      this._pendingRpc.set(nonce, { resolve, reject, timer });
      const pkt = { cmd, args, nonce };
      if (evt) pkt.evt = evt;
      this._writePacket(OP_FRAME, pkt);
    });
  }

  _attachSocketHandlers(sock) {
    this._recvBuf = Buffer.alloc(0);
    sock.on('data', (chunk) => {
      this._recvBuf = Buffer.concat([this._recvBuf, chunk]);
      while (this._recvBuf.length >= 8) {
        const op = this._recvBuf.readUInt32LE(0);
        const len = this._recvBuf.readUInt32LE(4);
        if (this._recvBuf.length < 8 + len) break;
        const body = this._recvBuf.subarray(8, 8 + len).toString('utf8');
        this._recvBuf = this._recvBuf.subarray(8 + len);
        let msg;
        try { msg = JSON.parse(body); } catch { continue; }
        this._handlePacket(op, msg);
      }
    });
    sock.on('close', () => {
      this.rpcConnected = false;
      this.rpcAuthenticated = false;
      this.emit('_ipc_close');
      this.emit('update');
    });
    sock.on('error', () => {});
  }

  async _handlePacket(op, msg) {
    if (op === OP_PING) {
      this._writePacket(OP_PONG, msg);
      return;
    }
    if (op === OP_CLOSE) {
      this.rpcError = msg?.message || 'Discord IPC closed';
      this.disconnectRpc(false);
      return;
    }
    if (op !== OP_FRAME) return;

    if (msg.cmd === 'DISPATCH' && msg.evt === 'READY') {
      this.emit('_ipc_ready', msg.data);
      return;
    }
    if (msg.nonce && this._pendingRpc.has(msg.nonce)) {
      const p = this._pendingRpc.get(msg.nonce);
      clearTimeout(p.timer);
      this._pendingRpc.delete(msg.nonce);
      if (msg.evt === 'ERROR') {
        p.reject(new Error(msg.data?.message || 'Discord RPC error'));
      } else {
        p.resolve(msg.data);
      }
      return;
    }

    // Live DISPATCH events
    if (msg.cmd === 'DISPATCH') {
      const d = msg.data || {};
      if (msg.evt === 'VOICE_SETTINGS_UPDATE') {
        this.voiceSettings.mute = !!d.mute;
        this.voiceSettings.deaf = !!d.deaf;
        this.emit('update');
      } else if (msg.evt === 'VOICE_CHANNEL_SELECT') {
        if (!d.channel_id) {
          this.voiceChannel = null;
          this.speakingUsers.clear();
          this.emit('update');
        } else {
          try {
            const ch = await this._rpcCommand('GET_SELECTED_VOICE_CHANNEL');
            this._setVoiceChannel(ch);
            this.emit('update');
          } catch {}
        }
      } else if (msg.evt === 'SPEAKING_START' && d.user_id) {
        this.speakingUsers.add(d.user_id);
        this.emit('update');
      } else if (msg.evt === 'SPEAKING_STOP' && d.user_id) {
        this.speakingUsers.delete(d.user_id);
        this.emit('update');
      } else if (msg.evt === 'VOICE_STATE_CREATE' || msg.evt === 'VOICE_STATE_UPDATE' || msg.evt === 'VOICE_STATE_DELETE') {
        try {
          const ch = await this._rpcCommand('GET_SELECTED_VOICE_CHANNEL');
          this._setVoiceChannel(ch);
          this.emit('update');
        } catch {}
      }
    }
  }
}
