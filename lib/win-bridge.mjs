import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { APP_DIR } from './app-paths.mjs';

const EXE_PATH = join(APP_DIR, 'native', 'WinBridge.exe');

export class WinBridge extends EventEmitter {
  constructor() {
    super();
    this.proc = null;
    this.reqId = 0;
    this.pending = new Map();
    this.monitors = [];
    this.ready = false;
    this.desktopName = '';
    this.interactiveDesktop = true;
    this.streaming = false;
    this.audioStreaming = false;
    this.streamCfg = { monitor: 0, maxWidth: 1280, fps: 20, quality: 62 };
    this._vcamTransform = { mirror: false, rotate: 0 };
    this._closing = false;
  }

  start() {
    if (process.env.KNIT_HEADLESS_TEST === '1' || process.platform !== 'win32') {
      this._closing = false;
      this.proc = null;
      this.ready = false;
      return;
    }
    if (!existsSync(EXE_PATH)) {
      throw new Error(`WinBridge.exe not found at ${EXE_PATH}. Run npm run build-native first.`);
    }
    this._closing = false;
    this.proc = spawn(EXE_PATH, [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    const rl = createInterface({ input: this.proc.stdout, crlfDelay: Infinity });
    rl.on('line', (line) => {
      if (!line) return;
      if (line.startsWith('PCAUDIO:')) {
        const p1 = line.indexOf(':', 8);
        const p2 = p1 > 0 ? line.indexOf(':', p1 + 1) : -1;
        if (p1 > 0 && p2 > 0) {
          const sampleRate = parseInt(line.slice(8, p1), 10) || 48000;
          const channels = parseInt(line.slice(p1 + 1, p2), 10) || 2;
          const pcm = Buffer.from(line.slice(p2 + 1), 'base64');
          if (pcm.length >= 4) this.emit('pc_audio', { sampleRate, channels, pcm });
        }
        return;
      }
      let msg;
      try { msg = JSON.parse(line); } catch { return; }

      if (msg.ev === 'ready') {
        this.ready = true;
        this.monitors = msg.monitors || [];
        this.desktopName = msg.desktop || '';
        this.interactiveDesktop = msg.interactive !== false;
        this.emit('ready', this.monitors);
        if (this.streaming) {
          this.sendFireAndForget({ cmd: 'stream_start', ...this.streamCfg });
        }
        if (this.audioStreaming) {
          this.sendFireAndForget({ cmd: 'audio_stream_start' });
        }
        if (this._vcamTransform.mirror || this._vcamTransform.rotate) {
          this.sendFireAndForget({ cmd: 'vcam_transform', ...this._vcamTransform });
        }
        return;
      }
      if (msg.ev === 'frame') {
        this.emit('frame', {
          monitor: msg.m || 0,
          width: msg.w || 0,
          height: msg.h || 0,
          jpeg: Buffer.from(msg.d, 'base64'),
        });
        return;
      }
      if (msg.ev === 'stream_err') {
        this.emit('stream_err', msg.msg || 'Screen capture unavailable');
        return;
      }
      if (msg.ev === 'discord_live') {
        this.emit('discord_live', msg);
        return;
      }
      if (msg.ev === 'discord_hotkey') {
        this.emit('discord_hotkey', msg);
        return;
      }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject, timer } = this.pending.get(msg.id);
        clearTimeout(timer);
        this.pending.delete(msg.id);
        if (msg.err) reject(new Error(msg.err));
        else resolve(msg.ok);
      }
    });

    this.proc.stdin.on('error', () => {});
    this.proc.stderr.on('data', () => {});
    this.proc.on('exit', () => {
      this.ready = false;
      for (const [, p] of this.pending) {
        clearTimeout(p.timer);
        p.reject(new Error('WinBridge exited'));
      }
      this.pending.clear();
      if (!this._closing) {
        setTimeout(() => {
          if (!this._closing) this.start();
        }, 1200);
      }
    });
  }

  sendFireAndForget(payload) {
    if (!this.proc || !this.proc.stdin.writable) return;
    try {
      this.proc.stdin.write(JSON.stringify(payload) + '\n');
    } catch {}
  }

  call(cmd, params = {}, timeoutMs = 4000) {
    return new Promise((resolve, reject) => {
      if (!this.proc || !this.proc.stdin.writable) {
        return reject(new Error('WinBridge not running'));
      }
      const id = String(++this.reqId);
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`WinBridge timeout: ${cmd}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.proc.stdin.write(JSON.stringify({ id, cmd, ...params }) + '\n');
      } catch (e) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(e);
      }
    });
  }

  startStream(cfg = {}) {
    this.streamCfg = { ...this.streamCfg, ...cfg };
    this.streaming = true;
    this.sendFireAndForget({ cmd: 'stream_start', ...this.streamCfg });
  }

  configureStream(cfg = {}) {
    this.streamCfg = { ...this.streamCfg, ...cfg };
    if (this.streaming) {
      this.sendFireAndForget({ cmd: 'stream_config', ...this.streamCfg });
    }
  }

  stopStream() {
    this.streaming = false;
    this.sendFireAndForget({ cmd: 'stream_stop' });
  }

  startAudioStream() {
    this.audioStreaming = true;
    this.sendFireAndForget({ cmd: 'audio_stream_start' });
  }

  stopAudioStream() {
    this.audioStreaming = false;
    this.sendFireAndForget({ cmd: 'audio_stream_stop' });
  }

  mouseMove(monitor, nx, ny) {
    this.sendFireAndForget({ cmd: 'mouse_move', monitor, nx, ny });
  }
  mouseRel(dx, dy) {
    this.sendFireAndForget({ cmd: 'mouse_rel', dx, dy });
  }
  mouseBtn(btn, action, monitor, nx, ny) {
    const p = { cmd: 'mouse_btn', btn, action, monitor };
    if (typeof nx === 'number' && typeof ny === 'number') { p.nx = nx; p.ny = ny; }
    this.sendFireAndForget(p);
  }
  mouseScroll(dx, dy) {
    this.sendFireAndForget({ cmd: 'mouse_scroll', dx, dy });
  }
  keyCombo(combo) {
    return this.call('key_combo', { combo });
  }
  discordToggle(action, combo) {
    return this.call('discord_toggle', { action, combo }, 4500);
  }
  setDiscordWatchKeys(keybinds = {}) {
    this.sendFireAndForget({
      cmd: 'discord_watch_keys',
      mute: keybinds.mute || '',
      deafen: keybinds.deafen || '',
      disconnect: keybinds.disconnect || '',
    });
  }
  typeText(text) {
    return this.call('type_text', { text });
  }
  pasteText(text) {
    return this.call('paste_text', { text });
  }
  getAudio(target = 'all') { return this.call('audio_get', { target }); }
  setVolume(volume, target = 'all') { return this.call('audio_set', { volume, target }); }
  setMute(muted = null, target = 'all') { return this.call('audio_mute', { muted, target }); }
  mediaControl(action, target = 'all') { return this.call('media_ctrl', { action, target }); }
  mediaSeek(positionSec, target = 'all') { return this.call('media_seek', { positionSec: Number(positionSec) || 0, target }); }
  getTelemetry(target = 'all') { return this.call('telemetry', { target }); }
  getMonitors() { return this.call('monitors'); }
  screenshot(monitor = 0) { return this.call('screenshot', { monitor }, 6000); }
  saveFileDialog({ title = 'Save Phone Screenshot As — Knit', initialDir = '', defaultName = 'Knit_Phone_Screenshot.png' } = {}) {
    return this.call('save_file_dialog', { title, initialDir, defaultName }, 120000);
  }
  pickFilesDialog({ title = 'Select Files to Send to Phone — Knit', initialDir = '' } = {}) {
    return this.call('pick_files_dialog', { title, initialDir }, 180000);
  }
  pickFolderDialog({ title = 'Choose Destination Folder — Knit', initialDir = '' } = {}) {
    return this.call('pick_folder_dialog', { title, initialDir }, 180000);
  }
  getDesktopInfo() { return this.call('desktop_info', {}, 2000); }
  getClipboard() { return this.call('clipboard_get'); }
  setClipboard(text) { return this.call('clipboard_set', { text }); }
  getClipboardRich() { return this.call('clipboard_get_rich', {}, 6000); }
  setClipboardImage(imageBase64) { return this.call('clipboard_set_image', { imageBase64 }, 8000); }
  sysAction(action) { return this.call('sys_action', { action }); }
  getStartup() { return this.call('startup_get', {}, 3000); }
  setStartup(enabled, exePath = '') { return this.call('startup_set', { enabled: !!enabled, exePath }, 15000); }
  openAi(provider, url = '') { return this.call('open_ai', { provider, url }); }
  scanAiPrompts() { return this.call('ai_scan_prompts', {}, 2500); }
  actAiPrompt({ provider = 'antigravity', buttonLabel = '', optionText = '', submitAfter = true, isLastQuestion = true, customReply = '', focusOnly = false } = {}) {
    return this.call('ai_act_prompt', { provider, buttonLabel, optionText, submitAfter, isLastQuestion, customReply, focusOnly }, 6000);
  }
  getVirtualCamStatus() { return this.call('vcam_status'); }
  pushVirtualCamJpeg(jpegBuffer) {
    if (!jpegBuffer || !jpegBuffer.length) return;
    if (!this.proc || !this.proc.stdin.writable) return;
    try {
      // Fast raw stdin bypass (zero JSON serialize/deserialize overhead -> 30fps smooth!)
      this.proc.stdin.write('VCAM:' + jpegBuffer.toString('base64') + '\n');
    } catch {}
  }
  setVirtualCamTransform(mirror = false, rotate = 0) {
    const m = !!mirror;
    const r = ((Number(rotate) || 0) % 360 + 360) % 360;
    this._vcamTransform = { mirror: m, rotate: r };
    this.sendFireAndForget({ cmd: 'vcam_transform', mirror: m, rotate: r });
  }
  stopVirtualCam() {
    this.sendFireAndForget({ cmd: 'vcam_stop' });
  }

  close() {
    this._closing = true;
    try { this.sendFireAndForget({ cmd: 'exit' }); } catch {}
    try { this.proc?.kill(); } catch {}
  }
}
