import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync, lstatSync, readdirSync, createReadStream, createWriteStream, renameSync, unlinkSync } from 'node:fs';
import { open as fsOpen } from 'node:fs/promises';
import { join, dirname, extname, resolve, sep, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';

import { WinBridge } from './lib/win-bridge.mjs';
import { AiMonitor } from './lib/ai-monitor.mjs';
import { AiAlertManager } from './lib/ai-alert-manager.mjs';
import { DiscordController } from './lib/discord-controller.mjs';
import { AndroidBridge } from './lib/android-bridge.mjs';
import { TunnelManager } from './lib/tunnel-manager.mjs';
import { ensureLocalTlsCert } from './lib/tls-cert.mjs';
import { H264VirtualCamBridge } from './lib/h264-vcam.mjs';
import { DiscordLevelDbWatcher } from './lib/discord-leveldb.mjs';
import { APP_DIR, DATA_DIR, findBundledTool } from './lib/app-paths.mjs';
import { APP_VERSION, APP_VERSION_UPPER } from './lib/app-version.mjs';
import { LanDiscovery } from './lib/lan-discovery.mjs';

const FFMPEG_BIN = findBundledTool('ffmpeg.exe', 'ffmpeg/ffmpeg.exe') || 'ffmpeg';

function detectPcPerfProfile() {
  try {
    const cpus = os.cpus() || [];
    const threads = cpus.length || 4;
    const model = String(cpus[0]?.model || '').trim();
    const speedMhz = Number(cpus[0]?.speed || 0);
    const ramGB = Math.round((os.totalmem() || 0) / (1024 * 1024 * 1024));
    // Matches legacy 1st–5th gen Intel Core (e.g. i3-350M, i3-2350M, i5-4200U), Pentium/Celeron/Atom, old AMD A/E/FX
    // while NEVER matching modern 10th–15th gen (e.g. i5-1135G7, i5-13400F) or Ryzen!
    const legacyCpu =
      /\b(pentium|celeron|atom|athlon|sempron|core\(tm\)\s*2)\b/i.test(model) ||
      /\bi[357]-[2-9]\d{2}[a-z]*\b/i.test(model) ||
      /\bi[357]-[2345]\d{3}[a-z]*\b/i.test(model) ||
      /\bAMD\s+(A[468]|E[12]|FX)-/i.test(model);
    let tier = 'high';
    if (threads <= 2 || ramGB <= 4 || (threads <= 4 && (legacyCpu || (speedMhz > 0 && speedMhz < 2450)))) {
      tier = 'low';
    } else if (threads <= 4 || ramGB <= 6 || legacyCpu) {
      tier = 'medium';
    }
    return { tier, threads, ramGB };
  } catch {
    return { tier: 'high', threads: 8, ramGB: 16 };
  }
}
const PC_PERF_PROFILE = detectPcPerfProfile();

let _cachedPicturesDir = null;
function expandWinEnv(rawPath) {
  return String(rawPath || '').replace(/%([^%]+)%/g, (_, key) => {
    const hit = Object.keys(process.env).find((k) => k.toLowerCase() === String(key).toLowerCase());
    return hit ? process.env[hit] : `%${key}%`;
  });
}

function getRealPicturesDir() {
  if (_cachedPicturesDir) return _cachedPicturesDir;
  const fallback = join(os.homedir(), 'Pictures');
  if (process.platform === 'win32') {
    // 1. Authoritative Windows User Shell Folders registry key (reflects OneDrive Pictures & custom E:\Pictures / D:\Pictures moves!)
    try {
      const regOut = execFileSync(
        'reg',
        ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders', '/v', 'My Pictures'],
        { windowsHide: true, timeout: 2000, encoding: 'utf8' }
      );
      const m = String(regOut || '').match(/My Pictures\s+REG_(?:EXPAND_)?SZ\s+(.+)/i);
      if (m && m[1]) {
        const expanded = expandWinEnv(m[1].trim());
        if (expanded && !expanded.includes('%') && /^[a-zA-Z]:[\\/]/.test(expanded)) {
          _cachedPicturesDir = expanded;
          return _cachedPicturesDir;
        }
      }
    } catch {}
    // 2. Fallback: .NET KnownFolder API (handles localized or redirected Windows libraries)
    try {
      const psOut = execFileSync(
        'powershell',
        ['-NoProfile', '-Command', "[Environment]::GetFolderPath('MyPictures')"],
        { windowsHide: true, timeout: 3000, encoding: 'utf8' }
      ).trim();
      if (psOut && /^[a-zA-Z]:[\\/]/.test(psOut)) {
        _cachedPicturesDir = psOut;
        return _cachedPicturesDir;
      }
    } catch {}
    // 3. OneDrive Pictures fallback if redirected
    const od = process.env.OneDrive || process.env.OneDriveConsumer || '';
    if (od && existsSync(join(od, 'Pictures'))) {
      _cachedPicturesDir = join(od, 'Pictures');
      return _cachedPicturesDir;
    }
  }
  _cachedPicturesDir = fallback;
  return _cachedPicturesDir;
}

function getKnitPicturesDir() {
  const dir = join(getRealPicturesDir(), 'Knit');
  mkdirSync(dir, { recursive: true });
  return dir;
}

let _cachedDownloadsDir = null;
function getRealDownloadsDir() {
  if (_cachedDownloadsDir) return _cachedDownloadsDir;
  const fallback = join(os.homedir(), 'Downloads');
  if (process.platform === 'win32') {
    try {
      const regOut = execFileSync(
        'reg',
        ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders', '/v', '{374DE290-123F-4565-9164-39C4925E467B}'],
        { windowsHide: true, timeout: 2000, encoding: 'utf8' }
      );
      const m = String(regOut || '').match(/\{374DE290-123F-4565-9164-39C4925E467B\}\s+REG_(?:EXPAND_)?SZ\s+(.+)/i);
      if (m && m[1]) {
        const expanded = expandWinEnv(m[1].trim());
        if (expanded && !expanded.includes('%') && /^[a-zA-Z]:[\\/]/.test(expanded)) {
          _cachedDownloadsDir = expanded;
          return _cachedDownloadsDir;
        }
      }
    } catch {}
  }
  _cachedDownloadsDir = fallback;
  return _cachedDownloadsDir;
}

function getDefaultKnitDownloadsDir() {
  const dir = join(getRealDownloadsDir(), 'Knit');
  mkdirSync(dir, { recursive: true });
  return dir;
}

function getPcFileDestDir() {
  const custom = typeof config?.fileTransferDir === 'string' ? config.fileTransferDir.trim() : '';
  if (custom) {
    try {
      if (existsSync(custom) && statSync(custom).isDirectory()) return custom;
      mkdirSync(custom, { recursive: true });
      if (existsSync(custom) && statSync(custom).isDirectory()) return custom;
    } catch {}
  }
  return getDefaultKnitDownloadsDir();
}

const WIN_RESERVED_RE = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
function sanitizeTransferFilename(rawName) {
  let name = basename(String(rawName || 'file.bin').replace(/\\/g, '/')).trim();
  name = name.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').replace(/^\.+/, '').replace(/[. ]+$/, '');
  if (!name || name === '.' || name === '..') name = `Knit_File_${Date.now()}.bin`;
  if (WIN_RESERVED_RE.test(name)) name = `_${name}`;
  if (name.length > 180) {
    const ext = extname(name).slice(0, 20);
    name = name.slice(0, 180 - ext.length) + ext;
  }
  return name;
}

function isPathInsideDir(baseDir, candidatePath) {
  const root = resolve(baseDir);
  const target = resolve(candidatePath);
  const rootCmp = process.platform === 'win32' ? root.toLowerCase() : root;
  const targetCmp = process.platform === 'win32' ? target.toLowerCase() : target;
  const prefix = rootCmp.endsWith(sep) ? rootCmp : (rootCmp + sep);
  return targetCmp === rootCmp || targetCmp.startsWith(prefix);
}

function pickUniqueDestPath(dir, rawName) {
  const clean = sanitizeTransferFilename(rawName);
  let candidate = join(dir, clean);
  if (!existsSync(candidate)) return { fileName: clean, fullPath: candidate };
  const ext = extname(clean);
  const stem = ext ? clean.slice(0, -ext.length) : clean;
  for (let i = 2; i <= 999; i++) {
    const nextName = `${stem} (${i})${ext}`;
    candidate = join(dir, nextName);
    if (!existsSync(candidate)) return { fileName: nextName, fullPath: candidate };
  }
  const tsName = `${stem}_${Date.now()}${ext}`;
  return { fileName: tsName, fullPath: join(dir, tsName) };
}

function guessTransferMime(name) {
  const ext = extname(String(name || '')).toLowerCase();
  const map = {
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp',
    '.mp4': 'video/mp4', '.mkv': 'video/x-matroska', '.mov': 'video/quicktime', '.webm': 'video/webm',
    '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg',
    '.pdf': 'application/pdf', '.zip': 'application/zip', '.rar': 'application/vnd.rar', '.7z': 'application/x-7z-compressed',
    '.txt': 'text/plain', '.json': 'application/json', '.apk': 'application/vnd.android.package-archive',
  };
  return map[ext] || 'application/octet-stream';
}

const PUBLIC_DIR = join(APP_DIR, 'public');
const vfsCache = new Map();
const VFS_COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.css', '.svg', '.webmanifest', '.json']);
const CONFIG_PATH = join(DATA_DIR, 'config.json');
const HTTP_PORT = Number(process.env.NEXUS_PORT || 7777);
const HTTPS_PORT = Number(process.env.NEXUS_HTTPS_PORT || 7778);

// ==================== CONFIG ====================
function generatePin() {
  return String(crypto.randomInt(100000, 999999));
}

function lockFileOwnerOnly(filePath) {
  if (process.platform !== 'win32' || !filePath || !existsSync(filePath)) return;
  try {
    const user = process.env.USERNAME || '';
    if (!user) return;
    execFileSync('icacls', [filePath, '/inheritance:r', '/grant:r', `${user}:(R,W)`], {
      windowsHide: true,
      timeout: 2500,
      stdio: 'ignore',
    });
  } catch {}
}

function loadConfig() {
  const defaults = {
    pin: generatePin(),
    token: crypto.randomBytes(32).toString('base64url'),
    language: 'en',
    showAntigravity: true,
    aiNotifyEnabled: true,
    aiNotifyDone: true,
    aiNotifyPrompts: true,
    ecoMode: false,
    darkMode: true,
    firstRunDiscordDone: false,
    autoStartTunnel: false,
    lastAdbWirelessAddr: '',
    fileTransferDir: '',
    cameraImage: {
      brightness: 0,
      contrast: 100,
      saturation: 100,
      vignette: 0,
    },
    discord: {
      clientId: '',
      clientSecret: '',
      redirectUri: `http://127.0.0.1:${HTTP_PORT}/discord/callback`,
      accessToken: '',
      refreshToken: '',
      keybinds: {
        mute: 'Ctrl+Shift+M',
        deafen: 'Ctrl+Shift+D',
        disconnect: 'Ctrl+Shift+X',
      },
    },
  };
  if (existsSync(CONFIG_PATH)) {
    try {
      const saved = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
      return {
        ...defaults,
        ...saved,
        cameraImage: {
          ...defaults.cameraImage,
          ...(saved.cameraImage || {}),
        },
        discord: {
          ...defaults.discord,
          ...(saved.discord || {}),
          keybinds: {
            ...defaults.discord.keybinds,
            ...(saved.discord?.keybinds || {}),
          },
        },
      };
    } catch {}
  }
  writeFileSync(CONFIG_PATH, JSON.stringify(defaults, null, 2));
  lockFileOwnerOnly(CONFIG_PATH);
  return defaults;
}

let config = loadConfig();
function readStartupRegistrySync() {
  if (process.platform !== 'win32') return false;
  const checkHive = (hive) => {
    try {
      const out = execFileSync('reg', ['query', `${hive}\\Software\\Microsoft\\Windows\\CurrentVersion\\Run`, '/v', 'Knit'], {
        encoding: 'utf8',
        timeout: 1500,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      if (!/Knit\s+REG_/i.test(out)) return false;
      // Check Task Manager StartupApproved override (0x03/0x07 = disabled)
      try {
        const appOut = execFileSync('reg', ['query', `${hive}\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run`, '/v', 'Knit'], {
          encoding: 'utf8',
          timeout: 1200,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'ignore'],
        });
        const m = appOut.match(/REG_BINARY\s+([0-9A-Fa-f]{2})/);
        if (m) {
          const b0 = parseInt(m[1], 16);
          if (b0 !== 0x02 && b0 !== 0x06 && b0 !== 0x00) return false;
        }
      } catch {}
      return true;
    } catch {
      return false;
    }
  };
  return checkHive('HKCU') || checkHive('HKLM');
}
let cachedStartWithWindows = readStartupRegistrySync();
function getConfig() { return config; }
function getPublicSettings() {
  return {
    language: config.language === 'ar' ? 'ar' : 'en',
    showAntigravity: config.showAntigravity !== false,
    aiNotifyEnabled: config.aiNotifyEnabled !== false,
    aiNotifyDone: config.aiNotifyDone !== false,
    aiNotifyPrompts: config.aiNotifyPrompts !== false,
    ecoMode: !!config.ecoMode,
    darkMode: config.darkMode !== false,
    firstRunDiscordDone: !!config.firstRunDiscordDone,
    autoStartTunnel: !!config.autoStartTunnel,
    startWithWindows: !!cachedStartWithWindows,
  };
}
function getCameraImageConfig() {
  const c = config.cameraImage || {};
  const clamp = (v, lo, hi, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : fb;
  };
  return {
    brightness: clamp(c.brightness, -100, 100, 0),
    contrast: clamp(c.contrast, 0, 200, 100),
    saturation: clamp(c.saturation, 0, 200, 100),
    vignette: clamp(c.vignette, 0, 100, 0),
  };
}
let camImageSaveTimer = null;
function applyCameraImagePatch(patch = {}, persistNow = false) {
  const cur = getCameraImageConfig();
  const next = {
    brightness: 'brightness' in patch ? patch.brightness : cur.brightness,
    contrast: 'contrast' in patch ? patch.contrast : cur.contrast,
    saturation: 'saturation' in patch ? patch.saturation : cur.saturation,
    vignette: 'vignette' in patch ? patch.vignette : cur.vignette,
  };
  config.cameraImage = next;
  const clean = getCameraImageConfig();
  config.cameraImage = clean;
  h264Vcam.setImageAdjustments(clean);
  if (persistNow) {
    clearTimeout(camImageSaveTimer);
    try { writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2)); } catch {}
  } else {
    clearTimeout(camImageSaveTimer);
    camImageSaveTimer = setTimeout(() => {
      try { writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2)); } catch {}
    }, 350);
  }
  broadcastJson({ type: 'camera_image_state', data: clean });
  return clean;
}
function saveConfig(patch) {
  const safePatch = {};
  if (patch && typeof patch === 'object') {
    for (const [k, v] of Object.entries(patch)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      safePatch[k] = v;
    }
  }
  config = {
    ...config,
    ...safePatch,
    discord: safePatch.discord && typeof safePatch.discord === 'object'
      ? {
          ...config.discord,
          ...(typeof safePatch.discord.clientId === 'string' ? { clientId: safePatch.discord.clientId } : {}),
          ...(typeof safePatch.discord.clientSecret === 'string' ? { clientSecret: safePatch.discord.clientSecret } : {}),
          ...(typeof safePatch.discord.accessToken === 'string' ? { accessToken: safePatch.discord.accessToken } : {}),
          ...(typeof safePatch.discord.refreshToken === 'string' ? { refreshToken: safePatch.discord.refreshToken } : {}),
          keybinds: safePatch.discord.keybinds && typeof safePatch.discord.keybinds === 'object'
            ? {
                mute: typeof safePatch.discord.keybinds.mute === 'string' ? safePatch.discord.keybinds.mute.slice(0, 48) : config.discord.keybinds.mute,
                deafen: typeof safePatch.discord.keybinds.deafen === 'string' ? safePatch.discord.keybinds.deafen.slice(0, 48) : config.discord.keybinds.deafen,
                disconnect: typeof safePatch.discord.keybinds.disconnect === 'string' ? safePatch.discord.keybinds.disconnect.slice(0, 48) : config.discord.keybinds.disconnect,
              }
            : config.discord.keybinds,
        }
      : config.discord,
  };
  writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
  return config;
}

// ==================== NETWORK INFO ====================
function getLanIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const ni of nets[name] || []) {
      if (ni.family === 'IPv4' && !ni.internal && !ni.address.startsWith('169.254.')) {
        ips.push({ name, address: ni.address });
      }
    }
  }
  // Prefer Wi-Fi / Ethernet over virtual adapters
  ips.sort((a, b) => {
    const score = (n) => (/wi-fi|wifi|wlan|ethernet/i.test(n) && !/vethernet|wsl|docker|vmware|virtual/i.test(n) ? 0 : 1);
    return score(a.name) - score(b.name);
  });
  return ips;
}

function isLocalAddress(addr = '') {
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function isPrivateLanAddress(addr = '') {
  const ip = String(addr || '').replace(/^::ffff:/, '');
  if (ip === '127.0.0.1' || ip === '::1') return true;
  if (/^192\.168\.\d+\.\d+$/.test(ip)) return true;
  if (/^10\.\d+\.\d+\.\d+$/.test(ip)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/.test(ip)) return true;
  if (/^169\.254\.\d+\.\d+$/.test(ip)) return true;
  if (/^(?:fc|fd|fe80:)/i.test(ip)) return true;
  return false;
}

// Unified reverse-proxy / Cloudflare Tunnel detector (prevents loopback impersonation via cloudflared!)
function isProxiedRequest(req) {
  if (!req?.headers) return false;
  return !!(
    req.headers['cf-connecting-ip']
    || req.headers['cf-ray']
    || req.headers['cf-visitor']
    || req.headers['cf-ipcountry']
    || req.headers['cdn-loop']
    || req.headers['x-forwarded-for']
    || req.headers['x-forwarded-host']
    || req.headers['x-forwarded-proto']
    || req.headers['forwarded']
  );
}

// HARD LAN-ONLY GUARD: Guarantees Wi-Fi File Transfer & Pairing NEVER route over Cloudflare Tunnel or Public Internet!
function isStrictLocalLanRequest(req) {
  if (!req) return false;
  if (isProxiedRequest(req)) return false;
  return isPrivateLanAddress(req.socket?.remoteAddress || '');
}

function isStrictLocalPcRequest(req) {
  if (!req) return false;
  if (isProxiedRequest(req)) return false;
  return isLocalAddress(req.socket?.remoteAddress || '');
}

// Anti-DNS-Rebinding guard: strictly allow ONLY localhost, local PC LAN IPs, Tailscale IP, or active Tunnel hostname!
function isAllowedHost(req) {
  const rawHost = String(req?.headers?.host || '').trim().toLowerCase();
  if (!rawHost) return false;
  let host = '';
  let port = '';
  if (rawHost.startsWith('[')) {
    const end = rawHost.indexOf(']');
    if (end < 0) return false;
    host = rawHost.slice(1, end);
    port = rawHost.slice(end + 1).replace(/^:/, '');
  } else {
    const parts = rawHost.split(':');
    if (parts.length > 2) return false;
    host = parts[0];
    port = parts[1] || '';
  }
  const isLocalPortOk = !port || port === String(HTTP_PORT) || port === String(HTTPS_PORT);
  if ((host === 'localhost' || host === '127.0.0.1' || host === '::1') && isLocalPortOk) return true;
  if (isLocalPortOk && getLanIps().some((x) => x.address === host)) return true;
  if (tunnelMgr?.tailscaleIp && host === tunnelMgr.tailscaleIp && isLocalPortOk) return true;
  if (tunnelMgr?.publicUrl) {
    try {
      const tu = new URL(tunnelMgr.publicUrl);
      if (host === tu.hostname.toLowerCase() && (!port || port === '443' || port === '80')) return true;
    } catch {}
  }
  return false;
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  try { return crypto.timingSafeEqual(ba, bb); } catch { return false; }
}

function makeSessionCookieVal() {
  return crypto.createHmac('sha256', String(config.token || '')).update('knit_session_v1').digest('base64url');
}

function parseCookies(req) {
  const out = {};
  const raw = req?.headers?.cookie;
  if (!raw || typeof raw !== 'string') return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

function buildAuthCookie(req) {
  const secure = !!(req?.socket?.encrypted || req?.headers?.['cf-connecting-ip'] || req?.headers?.['x-forwarded-proto'] === 'https');
  return `knit_sid=${makeSessionCookieVal()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${secure ? '; Secure' : ''}`;
}

function isAllowedOrigin(req) {
  const origin = req?.headers?.origin;
  if (!origin) return true; // Native apps (Android SimpleWsClient, KnitLauncher, OBS, local CLI hooks) omit Origin
  let u;
  try { u = new URL(origin); } catch { return false; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  const host = (u.hostname || '').toLowerCase();
  const port = u.port || (u.protocol === 'https:' ? '443' : '80');
  const validPort = (port === String(HTTP_PORT) || port === String(HTTPS_PORT));

  if ((host === 'localhost' || host === '127.0.0.1') && validPort) return true;
  if (validPort && getLanIps().some((x) => x.address === host)) return true;
  if (tunnelMgr?.tailscaleIp && host === tunnelMgr.tailscaleIp && validPort) return true;
  if (tunnelMgr?.publicUrl) {
    try {
      const tu = new URL(tunnelMgr.publicUrl);
      if (u.protocol === 'https:' && host === tu.hostname.toLowerCase()) return true;
    } catch {}
  }
  return false;
}

function isAuthorizedReq(req, urlObj) {
  if (!isAllowedOrigin(req)) return false;
  const cookies = parseCookies(req);
  if (cookies.knit_sid && timingSafeEqualStr(cookies.knit_sid, makeSessionCookieVal())) {
    return true;
  }
  const qTok = urlObj?.searchParams?.get('token');
  const hTok = req?.headers?.['x-nexus-token'];
  const auth = req?.headers?.authorization;
  const bearer = auth && auth.startsWith('Bearer ') ? auth.slice(7).trim() : null;
  const tok = qTok || hTok || bearer || '';
  return timingSafeEqualStr(tok, String(config.token || ''));
}

// PIN brute-force protection (per-IP + global circuit breaker) & 1-Tap LAN Device Pairing state
const pinRateLimit = new Map(); // ip -> { fails, lockedUntil }
const globalPinLimiter = { fails: 0, windowStart: 0, lockedUntil: 0 };
const pendingPairReqs = new Map(); // reqId -> { reqId, deviceId, model, ip, status, createdAt, expiresAt }
const deniedPairIps = new Map(); // ip -> blockedUntilMs
let localCertFingerprint = '';

function getClientIp(req) {
  const rawRemote = String(req?.socket?.remoteAddress || 'unknown').replace(/^::ffff:/, '');
  // ONLY trust CF-Connecting-IP when request arrives via local cloudflared loopback while Tunnel is actively running!
  // Prevents LAN attackers from spoofing CF-Connecting-IP to bypass PIN brute-force rate limits.
  const cf = req?.headers?.['cf-connecting-ip'];
  if (cf && typeof cf === 'string' && isLocalAddress(rawRemote) && tunnelMgr?.status === 'running') {
    return cf.trim().slice(0, 64);
  }
  return rawRemote;
}

function getDiscoveryLanIps() {
  const all = getLanIps();
  const physical = all.filter((x) => /wi-fi|wifi|wlan|ethernet/i.test(x.name) && !/vethernet|wsl|docker|vmware|virtual/i.test(x.name));
  return (physical.length ? physical : all).map((x) => x.address);
}

// ==================== ENGINES ====================
const winBridge = new WinBridge();
const aiMonitor = new AiMonitor();
const aiAlertManager = new AiAlertManager({
  winBridge,
  getSettings: () => getPublicSettings(),
  onNewAlert: (alert) => {
    // Push to ALL connected clients including KnitLinkService (native Android push notifications even when screen is locked!)
    broadcastJson({
      type: 'ai_alert',
      alert,
      lang: config.language === 'ar' ? 'ar' : 'en',
    });
  },
  onAlertDismissed: (alertId, resolvedLabel) => {
    broadcastJson({
      type: 'ai_alert_dismiss',
      alertId,
      resolvedLabel: resolvedLabel || '',
    });
  },
  onStateChanged: (state) => {
    broadcastJson({ type: 'ai_alerts_state', data: state }, (m) => !m.isLinkService);
  },
});
const discordCtrl = new DiscordController(winBridge, getConfig, saveConfig);
const androidBridge = new AndroidBridge({
  getConfig,
  saveConfig,
  getHostIps: () => getLanIps().map((x) => x.address),
});
const tunnelMgr = new TunnelManager(HTTP_PORT);
const h264Vcam = new H264VirtualCamBridge();
h264Vcam.setImageAdjustments(getCameraImageConfig());
h264Vcam.onTransformChange = (mirror, rotate) => {
  winBridge.setVirtualCamTransform(mirror, rotate);
};
h264Vcam.onRequestKeyframe = () => {
  if (cameraPublisher && cameraPublisher.ws.readyState === 1) {
    sendJson(cameraPublisher.ws, { type: 'cam_remote_ctrl', patch: { requestKeyframe: true } });
  }
};
h264Vcam.onMjpegFrame = (jpegBuf) => {
  if (!jpegBuf || !jpegBuf.length) return;
  const pkt = Buffer.allocUnsafe(1 + jpegBuf.length);
  pkt[0] = 0x04;
  jpegBuf.copy(pkt, 1);
  for (const [vWs, vMeta] of clients) {
    if (vWs.readyState !== 1 || !vMeta.isCameraViewer || vMeta.camWatchMode !== 'mjpeg') continue;
    if (vWs.bufferedAmount > 512 * 1024) continue;
    try { vWs.send(pkt, { binary: true }); } catch {}
  }
};
const discordLdb = new DiscordLevelDbWatcher();

winBridge.start();
winBridge.on('ready', () => {
  discordCtrl.syncWatchKeys();
  winBridge.getStartup().then((st) => {
    if (st && typeof st.enabled === 'boolean') {
      const changed = cachedStartWithWindows !== st.enabled;
      cachedStartWithWindows = st.enabled;
      if (changed) broadcastJson({ type: 'settings_update', settings: getPublicSettings() });
    }
  }).catch(() => {});
});
discordLdb.start();
if (discordLdb.getCurrent()) {
  discordCtrl.updateLevelDbState(discordLdb.getCurrent(), true);
}
if (discordLdb.getKeybinds()) {
  discordCtrl.applyAutoDetectedKeybinds(discordLdb.getKeybinds(), true);
}
discordLdb.on('change', (st) => discordCtrl.updateLevelDbState(st, false));
discordLdb.on('keybinds', (kb) => discordCtrl.applyAutoDetectedKeybinds(kb, true));

// Auto-attempt Discord RPC reconnect if credentials + token already saved
setTimeout(() => {
  if (config.discord?.clientId && config.discord?.accessToken) {
    discordCtrl.connectRpc(false).catch(() => {});
  }
}, 2500);

// ==================== CLIENT REGISTRY & LIVE STATE ====================
const clients = new Map(); // ws -> meta
let lastSentArtKey = '';
let cachedArtData = null;
let lastTelemetry = null;
let lastAgConvSelection = null;
let audioTarget = 'all'; // 'all' | 'spotify'
let lastAndroidConfigPkt = null;
let lastAndroidKeyPkt = null;
let lastAndroidKeyAt = 0;
let lastCamH264ConfigPkt = null;

// Live Phone Camera WebRTC signaling state
let cameraPublisher = null; // { ws, clientId, state: {...} }
let nativePhoneClient = null; // { ws, linkWs, screenWs, clientId, ip, model, accessibilityEnabled, overlayGranted, screenStreaming, width, height }
let phoneBatteryState = { level: null, charging: false, model: '', sourceWs: null, updatedAt: 0 };
let latestCameraSnapshot = null;
let lastPhoneLanIp = null;
let lastAdbPrewarmAt = 0;
let lastPhoneClipboard = '';
let lastPushedToPhoneClip = '';
let lastPhoneClipImage = null; // { base64, mime, at } — auto-pruned after 90s for zero idle RAM!
let lastPhoneClipImageTimer = null;
const pendingPhoneClipReqs = new Map();
const pendingNativeShotReqs = new Map();
const pendingAndroidKeyWaiters = [];

// Local Wi-Fi File Transfer store (100% event-driven, 0% idle CPU, max 25 recent metadata items!)
const sharedFiles = [];
const pcStagedPaths = new Map(); // id -> { id, kind: 'file'|'folder', path, name, size, mime, fileCount?, files? }
const pendingTransferReqs = new Map(); // reqId -> { reqId, deviceName, kind, folderName, fileCount, totalBytes, sampleNames, status, createdAt, expiresAt }
const incomingFolderBatches = new Map(); // batchId -> { entry, rootDir, rootName, createdAt }
const activeParallelUploads = new Map(); // uploadId -> { uploadId, fh, partPath, fullPath, fileName, mime, dirParam, size, destDir, folderBatch, ranges: Map<number,number>, inFlight: Set<Promise>, lastActivityAt, closed }
const MAX_SHARED_FILES = 25;
const MAX_FILE_UPLOAD_BYTES = 100 * 1024 * 1024 * 1024; // 100 GB raw streaming cap (64-bit safe, 0 MB RAM buffering!)

// ==================== BIDIRECTIONAL LIVE FILE TRANSFER PROGRESS SYNC (PC <-> PHONE, 0% IDLE CPU!) ====================
let liveTransferState = null; // null when idle -> zero background timers!
let liveTransferLastClientSyncAt = 0;
let liveTransferLastBroadcastAt = 0;
let liveTransferStaleTimer = null;
const serverTransferTrackers = new Map(); // key -> { key, direction, name, transferred, total, mode, streams, peakStreams, startedAt, winAt, winBytes, mbps, explicitFinish }
const activeTransferAbortFns = new Set(); // active socket/stream abort callbacks for remote cancel!

function getLiveTransferPayload() {
  if (!liveTransferState || !liveTransferState.active) return null;
  if (Date.now() - (liveTransferState.ts || 0) > 14000) {
    liveTransferState = null;
    return null;
  }
  return { ...liveTransferState };
}

function resetLiveTransferWatchdog() {
  if (liveTransferStaleTimer) { clearTimeout(liveTransferStaleTimer); liveTransferStaleTimer = null; }
  if (!liveTransferState || !liveTransferState.active) return;
  liveTransferStaleTimer = setTimeout(() => {
    liveTransferStaleTimer = null;
    if (liveTransferState && liveTransferState.active && (Date.now() - (liveTransferState.ts || 0)) >= 11000) {
      liveTransferState = null;
      broadcastJson({ type: 'ft_live_progress', data: { active: false, phase: 'cancelled' } });
    }
  }, 12000);
}

function broadcastLiveTransferFromClient(senderWs, raw) {
  const now = Date.now();
  liveTransferLastClientSyncAt = now;
  const active = !!raw.active;
  const direction = raw.direction === 'pc_to_phone' || raw.dir === 'download' ? 'pc_to_phone' : 'phone_to_pc';
  const payload = {
    active,
    phase: String(raw.phase || (active ? 'progress' : 'done')).slice(0, 24),
    direction,
    name: String(raw.name || raw.fileName || '').slice(0, 180),
    pct: Math.max(0, Math.min(100, Math.round(Number(raw.pct) || 0))),
    mbps: Math.max(0, Math.round((Number(raw.mbps) || 0) * 10) / 10),
    transferred: Math.max(0, Number(raw.transferred) || 0),
    total: Math.max(0, Number(raw.total) || 0),
    index: Math.max(1, Number(raw.index) || 1),
    totalFiles: Math.max(1, Number(raw.totalFiles) || 1),
    mode: String(raw.mode || '').slice(0, 32),
    source: 'client',
    ts: now,
  };
  if (active) {
    liveTransferState = payload;
    resetLiveTransferWatchdog();
  } else {
    liveTransferState = null;
    if (liveTransferStaleTimer) { clearTimeout(liveTransferStaleTimer); liveTransferStaleTimer = null; }
  }
  for (const [cWs, cMeta] of clients) {
    if (cWs === senderWs || cWs.readyState !== 1 || cMeta.isLinkService) continue;
    sendJson(cWs, { type: 'ft_live_progress', data: payload });
  }
}

function trackServerTransferStart(key, { direction, name, total = 0, isLoopback = false, explicitFinish = false } = {}) {
  const now = Date.now();
  let tr = serverTransferTrackers.get(key);
  if (!tr) {
    tr = {
      key,
      direction: direction === 'pc_to_phone' ? 'pc_to_phone' : 'phone_to_pc',
      name: String(name || 'File').slice(0, 180),
      transferred: 0,
      total: Math.max(0, Number(total) || 0),
      isLoopback: !!isLoopback,
      streams: 1,
      peakStreams: 1,
      startedAt: now,
      winAt: now,
      winBytes: 0,
      mbps: 0,
      explicitFinish: !!explicitFinish,
    };
    serverTransferTrackers.set(key, tr);
  } else {
    tr.streams += 1;
    if (tr.streams > tr.peakStreams) tr.peakStreams = tr.streams;
    if (isLoopback) tr.isLoopback = true;
    if (total > tr.total) tr.total = total;
  }
  // Immediately emit start if no recent client sync owns the UI
  if (now - liveTransferLastClientSyncAt > 800) {
    emitServerTrackerProgress(tr, true);
  }
  return tr;
}

function emitServerTrackerProgress(tr, force = false) {
  const now = Date.now();
  // Yield to rich native client WS sync while phone screen is awake & actively reporting!
  if (now - liveTransferLastClientSyncAt < 750) return;
  if (!force && (now - liveTransferLastBroadcastAt) < 220) return;
  liveTransferLastBroadcastAt = now;

  const dtSec = (now - tr.winAt) / 1000;
  if (dtSec >= 0.4) {
    const inst = ((tr.transferred - tr.winBytes) / (1024 * 1024)) / dtSec;
    tr.mbps = tr.mbps <= 0.05 ? inst : (tr.mbps * 0.45 + inst * 0.55);
    tr.winAt = now;
    tr.winBytes = tr.transferred;
  } else if (tr.mbps <= 0.05) {
    const el = Math.max(0.05, (now - tr.startedAt) / 1000);
    tr.mbps = (tr.transferred / (1024 * 1024)) / el;
  }

  const denom = Math.max(tr.total, tr.transferred);
  const pct = denom > 0 ? Math.min(99, Math.round((tr.transferred * 100) / denom)) : 0;
  const multi = tr.peakStreams > 1 || tr.explicitFinish;
  const mode = tr.isLoopback ? (multi ? 'USB Turbo 4x' : 'USB Turbo') : (multi ? 'LAN 4x' : 'LAN Direct');
  const payload = {
    active: true,
    phase: 'progress',
    direction: tr.direction,
    name: tr.name,
    pct,
    mbps: Math.max(0, Math.round(tr.mbps * 10) / 10),
    transferred: tr.transferred,
    total: denom,
    index: 1,
    totalFiles: 1,
    mode,
    source: 'server',
    ts: now,
  };
  liveTransferState = payload;
  resetLiveTransferWatchdog();
  broadcastJson({ type: 'ft_live_progress', data: payload }, (m) => !m.isLinkService);
}

function trackServerTransferBytes(key, delta) {
  if (!delta || delta <= 0) return;
  const tr = serverTransferTrackers.get(key);
  if (!tr) return;
  tr.transferred += delta;
  emitServerTrackerProgress(tr, false);
}

function trackServerTransferEnd(key, phase = 'done', forceFinish = false) {
  const tr = serverTransferTrackers.get(key);
  if (!tr) return;
  if (tr.explicitFinish && !forceFinish) return;
  tr.streams = Math.max(0, tr.streams - 1);
  if (!forceFinish && tr.streams > 0) return;
  serverTransferTrackers.delete(key);
  const now = Date.now();
  // Only broadcast server completion if no other server stream is active AND client isn't already driving completion
  if (serverTransferTrackers.size === 0 && (now - liveTransferLastClientSyncAt) >= 750) {
    const el = Math.max(0.02, (now - tr.startedAt) / 1000);
    const avgMbps = Math.round(((tr.transferred / (1024 * 1024)) / el) * 10) / 10;
    const multi = tr.peakStreams > 1 || tr.explicitFinish;
    const mode = tr.isLoopback ? (multi ? 'USB Turbo 4x' : 'USB Turbo') : (multi ? 'LAN 4x' : 'LAN Direct');
    liveTransferState = null;
    if (liveTransferStaleTimer) { clearTimeout(liveTransferStaleTimer); liveTransferStaleTimer = null; }
    broadcastJson({
      type: 'ft_live_progress',
      data: {
        active: false,
        phase,
        direction: tr.direction,
        name: tr.name,
        pct: phase === 'done' ? 100 : 0,
        mbps: avgMbps,
        transferred: tr.transferred,
        total: Math.max(tr.total, tr.transferred),
        mode,
        source: 'server',
        ts: now,
      },
    }, (m) => !m.isLinkService);
  }
}

// Lightweight cached PC LAN link speed probe (runs asynchronously ONLY on demand, max 1x/60s -> 0% idle CPU!)
let cachedPcNetInfo = { linkMbps: 0, adapterName: '', mediaType: '', checkedAt: 0, checking: false };
let cachedUsbTurboInfo = { usbReady: false, serial: '', model: '' };

function refreshPcNetInfoAsync() {
  const now = Date.now();
  if (cachedPcNetInfo.checking || (cachedPcNetInfo.checkedAt && now - cachedPcNetInfo.checkedAt < 60000)) return;
  if (process.platform !== 'win32') return;
  cachedPcNetInfo.checking = true;
  try {
    const child = spawn(
      'powershell',
      ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', "Get-NetAdapter | Where-Object { $_.Status -eq 'Up' -and $_.LinkSpeed -and $_.Name -notmatch 'VPN|OpenVPN|Loopback|vEthernet|Tailscale' } | Select-Object -First 1 Name, LinkSpeed, InterfaceDescription | ConvertTo-Json -Compress"],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
    );
    let out = '';
    child.stdout.on('data', (d) => { out += d.toString('utf8'); });
    const killTimer = setTimeout(() => { try { child.kill(); } catch {} }, 4000);
    child.on('close', () => {
      clearTimeout(killTimer);
      cachedPcNetInfo.checking = false;
      cachedPcNetInfo.checkedAt = Date.now();
      try {
        const parsed = JSON.parse(out.trim());
        const spd = String(parsed?.LinkSpeed || '');
        const m = spd.match(/([\d.]+)\s*(Gbps|Mbps)/i);
        let mbps = 0;
        if (m) {
          const val = parseFloat(m[1]);
          mbps = m[2].toLowerCase() === 'gbps' ? Math.round(val * 1000) : Math.round(val);
        }
        const desc = String(parsed?.InterfaceDescription || parsed?.Name || '');
        cachedPcNetInfo.linkMbps = mbps;
        cachedPcNetInfo.adapterName = desc;
        cachedPcNetInfo.mediaType = /wi-?fi|wireless|802\.11/i.test(desc) ? 'wifi' : 'ethernet';
      } catch {}
    });
    child.on('error', () => {
      clearTimeout(killTimer);
      cachedPcNetInfo.checking = false;
      cachedPcNetInfo.checkedAt = Date.now();
    });
  } catch {
    cachedPcNetInfo.checking = false;
    cachedPcNetInfo.checkedAt = Date.now();
  }
}

function unlinkPartSafeAsync(partPath, tries = 8) {
  if (!partPath || !existsSync(partPath)) return;
  try {
    unlinkSync(partPath);
  } catch {
    if (tries > 1) setTimeout(() => unlinkPartSafeAsync(partPath, tries - 1), 45);
  }
}

async function cleanupParallelUploadSession(uploadId) {
  const sess = activeParallelUploads.get(uploadId);
  if (!sess) return;
  activeParallelUploads.delete(uploadId);
  sess.aborted = true;
  if (sess.inFlight.size) {
    await Promise.allSettled([...sess.inFlight]);
  }
  if (!sess.closed && sess.fh) {
    sess.closed = true;
    try { await sess.fh.close(); } catch {}
  }
  unlinkPartSafeAsync(sess.partPath);
}

function pruneParallelUploads() {
  const now = Date.now();
  for (const [id, sess] of activeParallelUploads) {
    if (now - sess.lastActivityAt > 15 * 60 * 1000) {
      cleanupParallelUploadSession(id).catch(() => {});
    }
  }
}

function sanitizeRelPath(rawRel) {
  const parts = String(rawRel || '').replace(/\\/g, '/').split('/');
  const clean = [];
  for (const p of parts) {
    const t = p.trim();
    if (!t || t === '.' || t === '..') continue;
    clean.push(sanitizeTransferFilename(t));
  }
  return clean;
}

function pickUniqueFolderDir(destDir, rawFolderName) {
  const clean = sanitizeTransferFilename(rawFolderName || `Knit_Folder_${Date.now()}`);
  let candidate = join(destDir, clean);
  if (!existsSync(candidate)) {
    mkdirSync(candidate, { recursive: true });
    return { folderName: clean, fullPath: candidate };
  }
  for (let i = 2; i <= 999; i++) {
    const nextName = `${clean} (${i})`;
    candidate = join(destDir, nextName);
    if (!existsSync(candidate)) {
      mkdirSync(candidate, { recursive: true });
      return { folderName: nextName, fullPath: candidate };
    }
  }
  const tsName = `${clean}_${Date.now()}`;
  candidate = join(destDir, tsName);
  mkdirSync(candidate, { recursive: true });
  return { folderName: tsName, fullPath: candidate };
}

function scanFolderRecursive(rootDir, maxFiles = 5000) {
  const files = [];
  let totalBytes = 0;
  const walk = (curDir, relPrefix) => {
    if (files.length >= maxFiles) return;
    let entries = [];
    try { entries = readdirSync(curDir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      if (files.length >= maxFiles) break;
      const full = join(curDir, ent.name);
      try {
        const lst = lstatSync(full);
        if (lst.isSymbolicLink()) continue; // Never follow symlinks outside folder
        const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
        if (lst.isDirectory()) {
          walk(full, rel);
        } else if (lst.isFile()) {
          files.push({
            idx: files.length,
            relPath: rel,
            name: ent.name,
            size: lst.size,
            mime: guessTransferMime(ent.name),
            localPath: full,
          });
          totalBytes += lst.size;
        }
      } catch {}
    }
  };
  walk(rootDir, '');
  return { files, totalBytes };
}

function pruneTransferReqs() {
  const now = Date.now();
  for (const [k, v] of pendingTransferReqs) {
    if (v.status === 'pending' && v.expiresAt < now) {
      v.status = 'expired';
      broadcastJson({ type: 'file_transfer_resolved', reqId: k, approved: false, reason: 'expired' }, (m) => m.isLocal);
    }
    if (now - v.createdAt > 4 * 60 * 60 * 1000) pendingTransferReqs.delete(k);
  }
  for (const [k, v] of incomingFolderBatches) {
    if (now - v.createdAt > 4 * 60 * 60 * 1000) incomingFolderBatches.delete(k);
  }
}

function getPendingFileTransfersList() {
  pruneTransferReqs();
  const now = Date.now();
  return [...pendingTransferReqs.values()]
    .filter((r) => r.status === 'pending' && r.expiresAt > now)
    .map((r) => ({
      reqId: r.reqId,
      deviceName: r.deviceName,
      kind: r.kind,
      folderName: r.folderName,
      fileCount: r.fileCount,
      totalBytes: r.totalBytes,
      sampleNames: r.sampleNames,
      createdAt: r.createdAt,
    }));
}

function setCachedPhoneClipImage(base64, mime) {
  clearTimeout(lastPhoneClipImageTimer);
  if (!base64) { lastPhoneClipImage = null; return; }
  lastPhoneClipImage = { base64, mime: mime || 'image/png', at: Date.now() };
  lastPhoneClipImageTimer = setTimeout(() => { lastPhoneClipImage = null; }, 90000);
}

function addSharedFileEntry(entry) {
  sharedFiles.unshift(entry);
  while (sharedFiles.length > MAX_SHARED_FILES) sharedFiles.pop();
}

function getSharedFilesPayload() {
  const lanIps = getDiscoveryLanIps();
  const primaryIp = lanIps[0] || '127.0.0.1';
  const pcDestDir = getPcFileDestDir();
  const defaultPcDestDir = getDefaultKnitDownloadsDir();
  const items = sharedFiles
    .filter((it) => it && it.localPath && existsSync(it.localPath))
    .map((it) => ({
      id: it.id,
      kind: it.kind || 'file',
      name: it.name,
      size: it.size,
      fileCount: it.fileCount || 1,
      mime: it.mime,
      direction: it.direction,
      createdAt: it.createdAt,
      savedDir: it.savedDir || '',
    }));
  return {
    pcDestDir,
    defaultPcDestDir,
    httpPort: HTTP_PORT,
    httpsPort: HTTPS_PORT,
    lanHttpBase: `http://${primaryIp}:${HTTP_PORT}`,
    lanHttpsBase: `https://${primaryIp}:${HTTPS_PORT}`,
    lanOnly: true,
    multiStream: true,
    pcLinkMbps: cachedPcNetInfo.linkMbps || 0,
    pcAdapterType: cachedPcNetInfo.mediaType || '',
    usbTurboReady: !!cachedUsbTurboInfo.usbReady,
    usbTurboModel: cachedUsbTurboInfo.model || '',
    items,
  };
}

function getNativePhoneWs() {
  if (!nativePhoneClient) return null;
  if (nativePhoneClient.ws?.readyState === 1) return nativePhoneClient.ws;
  if (nativePhoneClient.linkWs?.readyState === 1) return nativePhoneClient.linkWs;
  return null;
}

function isNativePhoneOnline() {
  return !!getNativePhoneWs();
}

function getPhoneBatteryPayload() {
  const hasNative = isNativePhoneOnline();
  const hasBrowserMob = !!(phoneBatteryState.sourceWs && phoneBatteryState.sourceWs.readyState === 1);
  const connected = (hasNative || hasBrowserMob) && typeof phoneBatteryState.level === 'number';
  return {
    connected,
    level: connected ? phoneBatteryState.level : null,
    charging: connected ? !!phoneBatteryState.charging : false,
    model: connected ? (phoneBatteryState.model || nativePhoneClient?.model || 'Phone') : '',
  };
}

function updatePhoneBattery(level, charging, model = '', sourceWs = null) {
  const n = Number(level);
  if (!Number.isFinite(n) || n < 0 || n > 100) return;
  const pct = Math.max(0, Math.min(100, Math.round(n)));
  const chg = !!charging;
  const mdl = String(model || nativePhoneClient?.model || phoneBatteryState.model || 'Phone').trim();
  const changed = phoneBatteryState.level !== pct || phoneBatteryState.charging !== chg || phoneBatteryState.model !== mdl || !phoneBatteryState.updatedAt;
  phoneBatteryState = {
    level: pct,
    charging: chg,
    model: mdl,
    sourceWs: sourceWs || phoneBatteryState.sourceWs,
    updatedAt: Date.now(),
  };
  if (changed) {
    broadcastJson({ type: 'phone_battery_state', data: getPhoneBatteryPayload() }, (m) => m.isLocal && !m.hidden);
  }
}

androidBridge.on('clipboard', (txt) => {
  if (typeof txt === 'string' && txt.length > 0 && txt !== lastPushedToPhoneClip) {
    lastPhoneClipboard = txt;
  }
});

function decodeH264KeyToPng(cfgPkt, keyPkt) {
  return new Promise((resolve) => {
    const parts = [];
    const keyHasCfg = !!(keyPkt && keyPkt.length > 2 && (keyPkt[1] & 1) !== 0);
    if (!keyHasCfg && cfgPkt && cfgPkt.length > 2) parts.push(cfgPkt.subarray(2));
    if (keyPkt && keyPkt.length > 2) parts.push(keyPkt.subarray(2));
    if (!parts.length) return resolve(null);
    const stream = Buffer.concat(parts);
    const ff = spawn(FFMPEG_BIN, [
      '-hide_banner', '-loglevel', 'error',
      '-f', 'h264', '-i', 'pipe:0',
      '-frames:v', '1',
      '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1',
    ], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    const chunks = [];
    let settled = false;
    const finish = (buf) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(buf);
    };
    const timer = setTimeout(() => {
      try { ff.kill(); } catch {}
      finish(null);
    }, 4500);
    ff.stdout.on('data', (d) => chunks.push(d));
    ff.on('error', () => finish(null));
    ff.on('close', () => {
      const out = Buffer.concat(chunks);
      finish(out.length > 120 ? out : null);
    });
    try { ff.stdin.end(stream); } catch { finish(null); }
  });
}

async function captureFromActiveNativeMirror() {
  if (!nativePhoneClient?.screenStreaming) return null;
  // Request a fresh IDR keyframe so the screenshot reflects the current phone screen!
  if (nativePhoneClient.screenWs?.readyState === 1) {
    sendJson(nativePhoneClient.screenWs, { type: 'requestKeyframe' });
  }
  const startTs = Date.now();
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 750);
    pendingAndroidKeyWaiters.push(() => { clearTimeout(timer); resolve(); });
  });
  if (!lastAndroidKeyPkt && !lastAndroidConfigPkt) return null;
  if (lastAndroidKeyAt < startTs - 15000 && !lastAndroidKeyPkt) return null;
  return decodeH264KeyToPng(lastAndroidConfigPkt, lastAndroidKeyPkt);
}

function requestNativePhoneScreenshot(timeoutMs = 28000) {
  const isShotReady = !!nativePhoneClient?.shotReady;
  const targetWs = isShotReady
    ? ((nativePhoneClient?.linkWs?.readyState === 1 ? nativePhoneClient.linkWs : null) || getNativePhoneWs())
    : getNativePhoneWs();
  if (!nativePhoneClient || !targetWs) {
    return Promise.resolve({ ok: false, error: 'NO_PHONE_CONNECTED' });
  }
  return new Promise((resolve) => {
    const reqId = crypto.randomBytes(6).toString('hex');
    const timer = setTimeout(() => {
      pendingNativeShotReqs.delete(reqId);
      resolve({ ok: false, error: 'Screenshot timed out waiting for confirmation on phone.' });
    }, isShotReady ? Math.min(timeoutMs, 8000) : timeoutMs);
    pendingNativeShotReqs.set(reqId, (reply) => {
      clearTimeout(timer);
      pendingNativeShotReqs.delete(reqId);
      resolve(reply);
    });
    // Only show "Tap Share Screen on your phone" on the VERY FIRST shot before standby session is granted!
    if (!isShotReady) {
      broadcastJson({ type: 'phone_shot_prompt' }, (m) => m.isLocal);
    }
    sendJson(targetWs, { type: 'native_screen_shot', reqId });
  });
}

function requestClipboardFromPhoneWs(timeoutMs = 1700) {
  const phoneSockets = [];
  if (nativePhoneClient?.linkWs?.readyState === 1) {
    phoneSockets.push(nativePhoneClient.linkWs);
  }
  for (const [ws, meta] of clients) {
    if (ws.readyState !== 1 || meta.isLocal || meta.isCameraPublisher) continue;
    if (nativePhoneClient?.screenWs && ws === nativePhoneClient.screenWs && ws !== nativePhoneClient.ws && ws !== nativePhoneClient.linkWs) continue;
    if (!phoneSockets.includes(ws)) phoneSockets.push(ws);
  }
  if (!phoneSockets.length) return Promise.resolve({ text: '', needsOverlay: false });
  return new Promise((resolve) => {
    const reqId = crypto.randomBytes(6).toString('hex');
    let remaining = phoneSockets.length;
    let sawNeedsOverlay = false;
    const timer = setTimeout(() => {
      pendingPhoneClipReqs.delete(reqId);
      resolve({ text: '', imageBase64: '', mime: '', needsOverlay: sawNeedsOverlay });
    }, timeoutMs);
    pendingPhoneClipReqs.set(reqId, (txt, needsOverlay = false, imageBase64 = '', mime = '') => {
      if (needsOverlay) sawNeedsOverlay = true;
      if (imageBase64) {
        clearTimeout(timer);
        pendingPhoneClipReqs.delete(reqId);
        resolve({ text: '', imageBase64, mime: mime || 'image/png', needsOverlay: false });
        return;
      }
      if (txt && txt.trim()) {
        clearTimeout(timer);
        pendingPhoneClipReqs.delete(reqId);
        resolve({ text: txt, imageBase64: '', mime: '', needsOverlay: false });
        return;
      }
      remaining--;
      if (remaining <= 0) {
        clearTimeout(timer);
        pendingPhoneClipReqs.delete(reqId);
        resolve({ text: '', imageBase64: '', mime: '', needsOverlay: sawNeedsOverlay });
      }
    });
    const payload = JSON.stringify({ type: 'phone_clip_request', reqId });
    for (const ws of phoneSockets) {
      try { ws.send(payload); } catch { remaining--; }
    }
    if (remaining <= 0) {
      clearTimeout(timer);
      pendingPhoneClipReqs.delete(reqId);
      resolve({ text: '', imageBase64: '', mime: '', needsOverlay: sawNeedsOverlay });
    }
  });
}

function rememberRemoteIp(req) {
  let addr = (req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
  if (addr && addr !== '127.0.0.1' && addr !== '::1' && /^\d+\.\d+\.\d+\.\d+$/.test(addr)) {
    lastPhoneLanIp = addr;
    androidBridge.setKnownPhoneIp(addr);
  }
}

function broadcastJson(obj, filterFn = null) {
  const raw = JSON.stringify(obj);
  for (const [ws, meta] of clients) {
    if (ws.readyState !== 1) continue;
    if (filterFn && !filterFn(meta, ws)) continue;
    try { ws.send(raw); } catch {}
  }
}

function sendJson(ws, obj) {
  if (ws && ws.readyState === 1) {
    try { ws.send(JSON.stringify(obj)); } catch {}
  }
}

// Binary PC Screen streaming -> ONLY to subscribed clients
winBridge.on('frame', ({ monitor, width, height, jpeg }) => {
  const hdr = Buffer.alloc(6);
  hdr.writeUInt8(0x01, 0);
  hdr.writeUInt8(monitor & 0xff, 1);
  hdr.writeUInt16BE(width, 2);
  hdr.writeUInt16BE(height, 4);
  const pkt = Buffer.concat([hdr, jpeg]);

  for (const [ws, meta] of clients) {
    if (ws.readyState !== 1 || !meta.subPcScreen) continue;
    // Drop frame for slow client to prevent lag buildup
    if (ws.bufferedAmount > 512 * 1024) continue;
    try { ws.send(pkt, { binary: true }); } catch {}
  }
});

// Binary PC Live System Audio (WASAPI Loopback Int16 Stereo PCM) -> ONLY to PC Remote clients with audio ON!
winBridge.on('pc_audio', ({ sampleRate, channels, pcm }) => {
  if (!pcm || pcm.length < 4) return;
  const hdr = Buffer.alloc(6);
  hdr.writeUInt8(0x06, 0);
  hdr.writeUInt32BE(sampleRate >>> 0, 1);
  hdr.writeUInt8(channels & 0xff, 5);
  const pkt = Buffer.concat([hdr, pcm]);

  for (const [ws, meta] of clients) {
    if (ws.readyState !== 1 || !meta.subPcScreen || !meta.subPcAudio) continue;
    if (ws.bufferedAmount > 128 * 1024) continue;
    try { ws.send(pkt, { binary: true }); } catch {}
  }
});

winBridge.on('stream_err', (msg) => {
  broadcastJson({ type: 'pc_stream_err', msg }, (m) => m.subPcScreen);
});

winBridge.on('discord_live', (st) => {
  discordCtrl.updateLiveState(st, true);
});

winBridge.on('discord_hotkey', (ev) => {
  if (ev?.action) discordCtrl.onPhysicalHotkey(ev.action);
});

// Binary Android Screen streaming -> ONLY to subscribed clients (NEVER drop delta frames!)
androidBridge.on('meta', (metaInfo) => {
  lastAndroidConfigPkt = null;
  broadcastJson({ type: 'android_meta', data: metaInfo }, (m) => m.subPhoneScreen);
});

androidBridge.on('h264', ({ flags, data }) => {
  const hdr = Buffer.alloc(2);
  hdr.writeUInt8(0x02, 0);
  hdr.writeUInt8(flags & 0xff, 1);
  const pkt = Buffer.concat([hdr, data]);
  if ((flags & 1) !== 0) lastAndroidConfigPkt = pkt;

  for (const [ws, meta] of clients) {
    if (ws.readyState !== 1 || !meta.subPhoneScreen) continue;
    // Never drop P-frames under normal LAN traffic (4MB safety cap only for dead sockets)
    if (ws.bufferedAmount > 4 * 1024 * 1024 && (flags & 1) === 0) continue;
    try { ws.send(pkt, { binary: true }); } catch {}
  }
});

// Direct Hardware Phone Camera H.264 (scrcpy 5.0.1 --video-source=camera) -> PC Viewer (0x05) + Discord Virtual Cam (30fps NV12)!
androidBridge.on('cam_h264', ({ flags, data }) => {
  h264Vcam.pushPacket(flags, data);
  const hdr = Buffer.alloc(2);
  hdr.writeUInt8(0x05, 0);
  hdr.writeUInt8(flags & 0xff, 1);
  const pkt = Buffer.concat([hdr, data]);
  if ((flags & 1) !== 0) lastCamH264ConfigPkt = pkt;

  for (const [ws, meta] of clients) {
    if (ws.readyState !== 1 || !meta.isCameraViewer || meta.camWatchMode === 'mjpeg') continue;
    if (ws.bufferedAmount > 4 * 1024 * 1024 && (flags & 1) === 0) continue;
    try { ws.send(pkt, { binary: true }); } catch {}
  }
});

androidBridge.on('cam_direct_stopped', () => {
  lastCamH264ConfigPkt = null;
  h264Vcam.stop();
  winBridge.stopVirtualCam();
  broadcastJson({ type: 'camera_state', data: getCameraStatePayload() });
});

androidBridge.on('png', (pngBuf) => {
  const hdr = Buffer.from([0x03]);
  const pkt = Buffer.concat([hdr, pngBuf]);
  for (const [ws, meta] of clients) {
    if (ws.readyState !== 1 || !meta.subPhoneScreen) continue;
    if (ws.bufferedAmount > 512 * 1024) continue;
    try { ws.send(pkt, { binary: true }); } catch {}
  }
});

// Binary Phone Mirror Live Audio (scrcpy raw 48kHz stereo Int16LE PCM) -> ONLY to PC clients with Phone Audio ON!
androidBridge.on('audio', ({ sampleRate, channels, pcm }) => {
  if (!pcm || pcm.length < 4) return;
  const hdr = Buffer.alloc(6);
  hdr.writeUInt8(0x07, 0);
  hdr.writeUInt32BE((sampleRate || 48000) >>> 0, 1);
  hdr.writeUInt8((channels || 2) & 0xff, 5);
  const pkt = Buffer.concat([hdr, pcm]);
  relayPhoneAudioPkt(pkt);
});

androidBridge.on('stopped', () => {
  lastAndroidConfigPkt = null;
  lastAndroidKeyPkt = null;
  broadcastJson({ type: 'android_stopped' });
});

androidBridge.on('qr_status', (st) => {
  broadcastJson({ type: 'android_qr_status', data: st });
});

androidBridge.on('auto_connected', (info) => {
  broadcastJson({ type: 'android_auto_connected', data: info });
});

androidBridge.on('usb_promoted_wifi', (info) => {
  broadcastJson({ type: 'android_usb_promoted', data: info });
});

discordCtrl.on('update', () => {
  broadcastJson({
    type: 'discord_state',
    data: discordCtrl.getState(lastTelemetry?.discord),
  });
});

tunnelMgr.on('update', async () => {
  const t = tunnelMgr.getState();
  const qrSvg = t.publicUrl ? await makeQrSvg(`${t.publicUrl}/?token=${encodeURIComponent(config.token)}`) : '';
  broadcastJson({ type: 'tunnel_state', data: { ...t, qrSvg } });
});

function updatePcStreamDemand(forceKeyframe = false) {
  let count = 0;
  for (const [, meta] of clients) {
    if (meta.subPcScreen) count++;
  }
  if (count > 0 && !winBridge.streaming) {
    winBridge.startStream();
  } else if (count > 0 && forceKeyframe && winBridge.streaming) {
    // Force an immediate fresh JPEG keyframe for newly subscribed / reconnected phones (zero static-desktop hang!)
    winBridge.configureStream(winBridge.streamCfg);
  } else if (count === 0 && winBridge.streaming) {
    winBridge.stopStream();
  }
  updatePcAudioDemand();
}

function hasPhoneAudioSubscriber() {
  let hasOpenFloat = false;
  let floatAudioOn = false;
  let mainAudioOn = false;
  for (const [ws, meta] of clients) {
    if (ws.readyState !== 1) continue;
    if (meta.isPhoneFloat) {
      hasOpenFloat = true;
      if (meta.subPhoneScreen && meta.subPhoneAudio) floatAudioOn = true;
    } else if (meta.subPhoneScreen && meta.subPhoneAudio) {
      mainAudioOn = true;
    }
  }
  return hasOpenFloat ? floatAudioOn : mainAudioOn;
}

function relayPhoneAudioPkt(pkt, excludeWs = null) {
  let hasOpenFloat = false;
  let floatTarget = null;
  let mainTarget = null;
  for (const [cWs, cMeta] of clients) {
    if (cWs === excludeWs || cWs.readyState !== 1) continue;
    if (cMeta.isPhoneFloat) {
      hasOpenFloat = true;
      if (cMeta.subPhoneScreen && cMeta.subPhoneAudio) floatTarget = cWs;
    } else if (cMeta.subPhoneScreen && cMeta.subPhoneAudio) {
      mainTarget = cWs;
    }
  }
  const target = hasOpenFloat ? floatTarget : mainTarget;
  if (target && target.bufferedAmount <= 128 * 1024) {
    try { target.send(pkt, { binary: true }); } catch {}
  }
}

function updatePcAudioDemand() {
  let count = 0;
  for (const [, meta] of clients) {
    if (meta.subPcScreen && meta.subPcAudio) count++;
  }
  if (count > 0 && !winBridge.audioStreaming) {
    winBridge.startAudioStream();
  } else if (count === 0 && winBridge.audioStreaming) {
    winBridge.stopAudioStream();
  }
}

function syncCameraMjpegDemand() {
  let needMjpeg = false;
  for (const [cWs, cMeta] of clients) {
    if (cWs.readyState === 1 && cMeta.isCameraViewer && cMeta.camWatchMode === 'mjpeg') {
      needMjpeg = true;
      break;
    }
  }
  h264Vcam.setMjpegPreview(needMjpeg);
}

function syncMdnsScanDemand() {
  let phoneViewers = 0;
  for (const [, cm] of clients) {
    if (cm.subPhoneScreen) phoneViewers++;
  }
  const hasNativePhone = !!(nativePhoneClient && (nativePhoneClient.ws?.readyState === 1 || nativePhoneClient.linkWs?.readyState === 1));
  androidBridge.mdnsWatcher.setActiveScan(phoneViewers > 0 || hasNativePhone);
}

async function makeQrSvg(text) {
  if (!text) return '';
  try {
    return await QRCode.toString(text, {
      type: 'svg',
      margin: 4,
      width: 260,
      errorCorrectionLevel: 'L',
      color: { dark: '#000000', light: '#f0f0f0' },
    });
  } catch {
    return '';
  }
}

async function makeQrPngDataUrl(text) {
  if (!text) return '';
  try {
    // Pixel-exact 12px/module PNG on anti-glare matte light (#f0f0f0): ZERO SVG stroke hairline seams at Windows 125%/150% DPI & ZERO dark-mode bloom!
    return await QRCode.toDataURL(text, {
      type: 'image/png',
      scale: 12,
      margin: 4,
      errorCorrectionLevel: 'L',
      color: { dark: '#000000', light: '#f0f0f0' },
    });
  } catch {
    return '';
  }
}

async function getConnectionInfo(includeSecrets = true) {
  const lanIps = getLanIps();
  const primaryIp = lanIps[0]?.address || '127.0.0.1';
  const httpUrl = `http://${primaryIp}:${HTTP_PORT}`;
  const httpsUrl = httpsServer ? `https://${primaryIp}:${HTTPS_PORT}` : null;
  const primaryPhoneUrl = httpsUrl || httpUrl;
  const tunnel = tunnelMgr.getState();

  // ONE single QR code uses HTTPS automatically so Hub + Remote + Live Camera ALL work in one place with zero switching!
  const lanAuthUrl = `${primaryPhoneUrl}/?token=${encodeURIComponent(config.token)}`;
  const camAuthUrl = `${primaryPhoneUrl}/?token=${encodeURIComponent(config.token)}#cam`;
  const tunnelAuthUrl = tunnel.publicUrl ? `${tunnel.publicUrl}/?token=${encodeURIComponent(config.token)}` : '';

  const [qrLanSvg, qrCamSvg, qrTunnelSvg] = await Promise.all([
    makeQrSvg(lanAuthUrl),
    makeQrSvg(camAuthUrl),
    makeQrSvg(tunnelAuthUrl),
  ]);

  return {
    hostname: os.hostname(),
    httpPort: HTTP_PORT,
    httpsPort: HTTPS_PORT,
    httpsEnabled: !!httpsServer,
    primaryIp,
    lanIps,
    httpUrl,
    httpsUrl,
    primaryPhoneUrl,
    usbUrl: `http://localhost:${HTTP_PORT}`,
    pin: includeSecrets ? config.pin : undefined,
    token: config.token,
    qrLanSvg,
    qrCamSvg,
    qrTunnelSvg,
    tunnel: { ...tunnel, qrSvg: qrTunnelSvg },
  };
}

function getCameraStatePayload() {
  const directOn = !!(androidBridge.directCamState?.running);
  const pubOn = !!(cameraPublisher && cameraPublisher.ws.readyState === 1);
  return {
    online: pubOn || directOn,
    directActive: directOn,
    source: directOn ? 'direct_hw' : pubOn ? 'browser' : 'offline',
    publisherId: cameraPublisher?.clientId || null,
    directCam: androidBridge.directCamState || null,
    image: getCameraImageConfig(),
    state: directOn
      ? {
          facing: androidBridge.directCamState.facing,
          resolution: androidBridge.directCamState.size === '1280x720' ? '720p' : '1080p',
          fps: androidBridge.directCamState.fps,
          mirror: androidBridge.directCamState.mirror,
          rotate: androidBridge.directCamState.rotate,
          torch: !!androidBridge.directCamState.torch,
          torchSupported: androidBridge.directCamState.facing !== 'front',
        }
      : (cameraPublisher?.state || {
          facing: 'back',
          torch: false,
          torchSupported: false,
          mirror: false,
          resolution: '1080p',
          fps: 30,
          zoom: 1,
          zoomRange: null,
          rotate: 0,
          audio: false,
          cameras: [],
          deviceLabel: '',
        }),
    nativeCameraRunning: !!(androidBridge._camPopoutProc && !androidBridge._camPopoutProc.killed),
    vcam: lastTelemetry?.vcam || { installed: false, deviceName: '', connected: false, activeConsumer: false, framesPushed: 0 },
  };
}

// ==================== PERIODIC LIVE TELEMETRY LOOP (ZERO IDLE CPU & ZERO BACKGROUND TRAFFIC) ====================
let telemetryBusy = false;
async function pollAndBroadcastTelemetry() {
  if (telemetryBusy || !winBridge.ready) return;
  let visibleClients = 0;
  for (const [ws, meta] of clients) {
    if (ws.readyState === 1 && !meta.hidden) visibleClients++;
  }
  if (visibleClients === 0) return;
  telemetryBusy = true;
  try {
    const t = await winBridge.getTelemetry(audioTarget);
    lastTelemetry = t;

    const nodeRamMb = Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10;
    t.sys.nodeRamMb = nodeRamMb;
    t.sys.nexusTotalRamMb = Math.round((nodeRamMb + (t.sys.bridgeRamMb || 0)) * 10) / 10;

    // Cache album art so we only transmit it when track changes
    const artKey = t.media?.artKey || '';
    if (artKey !== lastSentArtKey) {
      lastSentArtKey = artKey;
      cachedArtData = t.media?.art || null;
      broadcastJson({ type: 'media_art', artKey, art: cachedArtData }, (m) => !m.hidden);
    }
    if (t.media && 'art' in t.media) delete t.media.art;

    const aiSnap = aiMonitor.getSnapshot(lastAgConvSelection, t.antigravity, t.aiProviders);
    lastAiSnapshot = aiSnap;
    lastAiSnapshotAt = Date.now();
    discordCtrl.updateLiveState(t.discord, false);
    const discordData = discordCtrl.getState(t.discord);

    broadcastJson({
      type: 'telemetry',
      data: {
        sys: t.sys,
        audio: t.audio,
        audioTarget,
        audioSpotifyActive: !!t.audioSpotify?.active,
        media: t.media,
        discord: discordData,
        antigravity: aiSnap.antigravity,
        ai: aiSnap,
        aiAlerts: aiAlertManager.getState(),
        camera: getCameraStatePayload(),
        phoneBattery: getPhoneBatteryPayload(),
      },
    }, (m) => !m.hidden);
  } catch {}
  telemetryBusy = false;
}

setInterval(pollAndBroadcastTelemetry, 2000);

// ==================== BACKGROUND AI ALERT WATCHER (WORKS EVEN WHEN PHONE SCREEN IS LOCKED!) ====================
let lastAiSnapshot = null;
let lastAiSnapshotAt = 0;
let aiWatchBusy = false;
let lastIdleUiaProbeAt = 0;

async function pollAiAlertsBackground() {
  if (aiWatchBusy) return;
  if (config.aiNotifyEnabled === false) return;
  // Run whenever ANY UI client or Android KnitLinkService is connected
  if (clients.size === 0) return;
  aiWatchBusy = true;
  try {
    const now = Date.now();
    const aiSnap = (lastAiSnapshot && (now - lastAiSnapshotAt) < 2800)
      ? lastAiSnapshot
      : aiMonitor.getSnapshot(lastAgConvSelection, lastTelemetry?.antigravity || null, lastTelemetry?.aiProviders || null);
    let uiaScan = null;
    if (winBridge.ready && (config.aiNotifyPrompts !== false || config.aiNotifyDone !== false)) {
      const anyAiDetected = (aiSnap?.summary?.activeCount || 0) > 0;
      // Only run full UIA prompt scans frequently when an AI window is actually detected; otherwise probe every 10s
      if (anyAiDetected || (now - lastIdleUiaProbeAt) >= 10000) {
        lastIdleUiaProbeAt = now;
        uiaScan = await winBridge.scanAiPrompts().catch(() => null);
      }
    }
    aiAlertManager.ingest(aiSnap, uiaScan);
  } catch {}
  aiWatchBusy = false;
}

setInterval(pollAiAlertsBackground, 2800);

// ==================== HTTP / REST API ====================
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function readBody(req, maxBytes = 16 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let oversized = false;
    const MAX_BODY = maxBytes;
    req.on('data', (c) => {
      total += c.length;
      if (total > MAX_BODY) {
        oversized = true;
        chunks.length = 0;
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (oversized) {
        const err = new Error('Payload too large');
        err.statusCode = 413;
        return reject(err);
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

function jsonResp(res, status, obj, extraHeaders = null) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Referrer-Policy': 'no-referrer',
    ...(extraHeaders || {}),
  });
  res.end(JSON.stringify(obj));
}

async function handleHttp(req, res) {
  rememberRemoteIp(req);
  // Anti-DNS-Rebinding guard: reject requests whose Host header does not match localhost, this PC's LAN/Tailscale IP, or active Tunnel!
  if (!isAllowedHost(req)) {
    return jsonResp(res, 403, { error: 'Forbidden host' });
  }
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  // Reject cross-origin browser requests from untrusted websites (blocks CSRF & localhost token theft!)
  if (req.headers.origin && !isAllowedOrigin(req)) {
    return jsonResp(res, 403, { error: 'Forbidden origin' });
  }

  // Automatic seamless HTTP -> HTTPS upgrade for remote LAN phones so Camera & PWA always work with ZERO manual switching!
  // (Keep localhost, 127.0.0.1, Cloudflare Tunnel, and API/callback requests untouched!)
  const isEncrypted = !!req.socket?.encrypted;
  const hostOnly = (req.headers.host || '').split(':')[0];
  const isTunnel = isProxiedRequest(req);
  if (!isEncrypted && httpsServer && !isTunnel && hostOnly !== 'localhost' && hostOnly !== '127.0.0.1' && !pathname.startsWith('/api/') && pathname !== '/discord/callback') {
    const target = `https://${hostOnly}:${HTTPS_PORT}${req.url || '/'}`;
    res.writeHead(302, { Location: target });
    return res.end();
  }

  if (req.method === 'OPTIONS') {
    if (!isAllowedOrigin(req)) {
      res.writeHead(403);
      return res.end();
    }
    const hdrs = {
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Nexus-Token',
      'Vary': 'Origin',
    };
    if (req.headers.origin) hdrs['Access-Control-Allow-Origin'] = req.headers.origin;
    res.writeHead(204, hdrs);
    return res.end();
  }

  // Discord OAuth callback helper page
  if (pathname === '/discord/callback') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Referrer-Policy': 'no-referrer',
    });
    return res.end('<!doctype html><body style="background:#07090f;color:#e2e8f0;font-family:sans-serif;display:grid;place-items:center;height:100vh"><div><h2>Discord Authorized!</h2><p>You can close this tab and return to Knit.</p></div></body>');
  }

  // Zero-token LAN discovery handshake (NEVER exposes config.token or PIN; strictly private LAN only!)
  if (pathname === '/api/discover') {
    if (!isStrictLocalLanRequest(req)) {
      return jsonResp(res, 403, { error: 'LAN only' });
    }
    const lanIps = getDiscoveryLanIps();
    return jsonResp(res, 200, {
      app: 'Knit',
      version: APP_VERSION,
      host: os.hostname(),
      ip: lanIps[0] || '127.0.0.1',
      ips: lanIps,
      httpPort: HTTP_PORT,
      httpsPort: httpsServer ? HTTPS_PORT : 0,
      certSha256: localCertFingerprint || '',
      requiresPairing: true,
    });
  }

  // 1-Tap LAN Device Pairing (strictly private LAN only — NEVER exposed over Cloudflare Tunnel!)
  if (pathname === '/api/pair/request' && req.method === 'POST') {
    if (!isStrictLocalLanRequest(req)) {
      return jsonResp(res, 403, { error: 'LAN only' });
    }
    const clientIp = getClientIp(req);
    const now = Date.now();
    const blockedUntil = deniedPairIps.get(clientIp) || 0;
    if (now < blockedUntil) {
      return jsonResp(res, 429, { ok: false, error: 'Pairing temporarily blocked — try again later' });
    }
    // Prune expired pending requests
    for (const [k, v] of pendingPairReqs) {
      if (v.expiresAt <= now) pendingPairReqs.delete(k);
    }
    if (pendingPairReqs.size >= 5) {
      return jsonResp(res, 429, { ok: false, error: 'Too many pending pairing requests' });
    }
    let body = {};
    try { body = await readBody(req); } catch (e) { return jsonResp(res, e.statusCode || 400, { error: 'Invalid request' }); }
    const model = String(body.model || 'Android Phone').replace(/[^\w\s.\-+()/]/g, '').trim().slice(0, 60) || 'Android Phone';
    const deviceId = String(body.deviceId || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);

    // Reuse an existing pending request from the exact same LAN IP so repeated taps don't spam PC UI
    for (const reqItem of pendingPairReqs.values()) {
      if (reqItem.ip === clientIp && reqItem.status === 'pending') {
        reqItem.expiresAt = now + 90000;
        return jsonResp(res, 200, { ok: true, reqId: reqItem.reqId, status: 'pending', certSha256: localCertFingerprint || '' });
      }
    }

    const reqId = crypto.randomBytes(12).toString('hex');
    const entry = { reqId, deviceId, model, ip: clientIp, status: 'pending', createdAt: now, expiresAt: now + 90000 };
    pendingPairReqs.set(reqId, entry);
    broadcastJson({
      type: 'pair_request',
      reqId,
      model,
      ip: clientIp,
      createdAt: now,
      request: { reqId, model, ip: clientIp, createdAt: now },
    }, (m) => m.isLocal);
    return jsonResp(res, 200, { ok: true, reqId, status: 'pending', certSha256: localCertFingerprint || '' });
  }

  if (pathname === '/api/pair/poll' && req.method === 'GET') {
    if (!isStrictLocalLanRequest(req)) {
      return jsonResp(res, 403, { error: 'LAN only' });
    }
    const reqId = String(urlObj.searchParams.get('reqId') || '');
    const clientIp = getClientIp(req);
    const entry = pendingPairReqs.get(reqId);
    if (!entry || entry.ip !== clientIp || Date.now() > entry.expiresAt) {
      if (entry && Date.now() > entry.expiresAt) pendingPairReqs.delete(reqId);
      return jsonResp(res, 200, { status: 'expired' });
    }
    if (entry.status === 'approved') {
      pendingPairReqs.delete(reqId);
      return jsonResp(res, 200, {
        status: 'approved',
        token: config.token,
        certSha256: localCertFingerprint || '',
      }, { 'Set-Cookie': buildAuthCookie(req) });
    }
    if (entry.status === 'denied') {
      pendingPairReqs.delete(reqId);
      return jsonResp(res, 200, { status: 'denied' });
    }
    return jsonResp(res, 200, { status: 'pending' });
  }

  // Public auth status & rate-limited PIN verification (NEVER leaks token or hostname before auth!)
  if (pathname === '/api/auth/status') {
    const authorized = isAuthorizedReq(req, urlObj);
    const local = isStrictLocalPcRequest(req);
    const lan = isStrictLocalLanRequest(req);
    const extra = authorized ? { 'Set-Cookie': buildAuthCookie(req) } : null;
    return jsonResp(res, 200, {
      authorized,
      local,
      lan,
      hostname: authorized ? os.hostname() : undefined,
      token: authorized ? config.token : undefined,
      certSha256: authorized ? (localCertFingerprint || '') : undefined,
    }, extra);
  }

  if (pathname === '/api/auth/pin' && req.method === 'POST') {
    const clientIp = getClientIp(req);
    const now = Date.now();
    // Global brute-force circuit breaker (defeats distributed / multi-IP botnet PIN guessing over Tunnel!)
    if (now < globalPinLimiter.lockedUntil) {
      const retryAfterSec = Math.max(1, Math.ceil((globalPinLimiter.lockedUntil - now) / 1000));
      return jsonResp(res, 429, { ok: false, error: `Too many failed attempts. Try again in ${retryAfterSec}s.`, retryAfterSec });
    }
    const rl = pinRateLimit.get(clientIp) || { fails: 0, lockedUntil: 0 };
    if (now < rl.lockedUntil) {
      const retryAfterSec = Math.max(1, Math.ceil((rl.lockedUntil - now) / 1000));
      return jsonResp(res, 429, { ok: false, error: `Too many failed attempts. Try again in ${retryAfterSec}s.`, retryAfterSec });
    }
    let body = {};
    try { body = await readBody(req); } catch (e) { return jsonResp(res, e.statusCode || 400, { ok: false, error: 'Invalid request' }); }
    const suppliedPin = String(body.pin || '').trim();
    if (timingSafeEqualStr(suppliedPin, String(config.pin))) {
      pinRateLimit.delete(clientIp);
      return jsonResp(res, 200, {
        ok: true,
        token: config.token,
        certSha256: localCertFingerprint || '',
      }, { 'Set-Cookie': buildAuthCookie(req) });
    }
    rl.fails = (rl.fails || 0) + 1;
    if (rl.fails >= 5) {
      rl.lockedUntil = now + 5 * 60 * 1000;
      rl.fails = 0;
    }
    pinRateLimit.set(clientIp, rl);
    while (pinRateLimit.size > 500) pinRateLimit.delete(pinRateLimit.keys().next().value);
    if (!globalPinLimiter.windowStart || (now - globalPinLimiter.windowStart) > 10 * 60 * 1000) {
      globalPinLimiter.windowStart = now;
      globalPinLimiter.fails = 1;
    } else {
      globalPinLimiter.fails += 1;
      if (globalPinLimiter.fails >= 20) {
        globalPinLimiter.lockedUntil = now + 5 * 60 * 1000;
        globalPinLimiter.fails = 0;
        globalPinLimiter.windowStart = 0;
      }
    }
    await new Promise((r) => setTimeout(r, 350));
    return jsonResp(res, 401, { ok: false, error: 'Invalid PIN' });
  }

  // Official local-only AI CLI Hook endpoint (e.g. Claude Code PermissionRequest / Stop / Notification hooks)
  if (pathname === '/api/ai/hook' && req.method === 'POST') {
    const isLoopback = isStrictLocalPcRequest(req) && !req.headers.origin;
    if (!isLoopback && !isAuthorizedReq(req, urlObj)) {
      return jsonResp(res, 403, { error: 'Localhost only' });
    }
    let body = {};
    try { body = await readBody(req); } catch (e) { return jsonResp(res, e.statusCode || 400, { error: 'Invalid request' }); }
    const hookResp = await aiAlertManager.handleHookEvent(body);
    return jsonResp(res, 200, hookResp || {});
  }

  // Protected API routes
  if (pathname.startsWith('/api/')) {
    if (!isAuthorizedReq(req, urlObj)) {
      return jsonResp(res, 401, { error: 'Unauthorized' });
    }

    try {
      if (pathname === '/api/info') {
        if (winBridge.ready) {
          const st = await winBridge.getStartup().catch(() => null);
          if (st && typeof st.enabled === 'boolean') cachedStartWithWindows = st.enabled;
        }
        return jsonResp(res, 200, {
          connection: await getConnectionInfo(isStrictLocalPcRequest(req)),
          monitors: winBridge.monitors,
          android: androidBridge.getToolStatus(),
          discord: discordCtrl.getState(lastTelemetry?.discord),
          camera: getCameraStatePayload(),
          language: config.language,
          settings: getPublicSettings(),
          perfProfile: PC_PERF_PROFILE,
          aiAlerts: aiAlertManager.getState(),
          phoneBattery: getPhoneBatteryPayload(),
        });
      }

      if (pathname === '/api/screenshot') {
        const mon = Number(urlObj.searchParams.get('monitor') || 0);
        const shot = await winBridge.screenshot(mon);
        return jsonResp(res, 200, shot);
      }

      if (pathname === '/api/clipboard' && req.method === 'GET') {
        const rich = await winBridge.getClipboardRich().catch(() => null);
        if (rich && rich.kind === 'image' && rich.imageBase64) {
          return jsonResp(res, 200, {
            kind: 'image',
            text: '',
            imageBase64: rich.imageBase64,
            mime: rich.mime || 'image/png',
            width: rich.width || 0,
            height: rich.height || 0,
          });
        }
        const text = (rich && typeof rich.text === 'string' && rich.text) ? rich.text : await winBridge.getClipboard().catch(() => '');
        return jsonResp(res, 200, { kind: text ? 'text' : 'empty', text: text || '', imageBase64: '', mime: '' });
      }
      if (pathname === '/api/clipboard' && req.method === 'POST') {
        const body = await readBody(req, 24 * 1024 * 1024);
        if (typeof body.imageBase64 === 'string' && body.imageBase64.length > 32) {
          const cleanB64 = body.imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
          const mime = String(body.mime || 'image/png');
          const ok = await winBridge.setClipboardImage(cleanB64).catch(() => false);
          if (ok && !isLocalAddress(req.socket?.remoteAddress || '')) {
            setCachedPhoneClipImage(cleanB64, mime);
          }
          return jsonResp(res, 200, { ok: !!ok, kind: 'image', mime });
        }
        const text = await winBridge.setClipboard(String(body.text || ''));
        if (text && !isLocalAddress(req.socket?.remoteAddress || '')) {
          lastPhoneClipboard = text;
        }
        return jsonResp(res, 200, { ok: true, kind: 'text', text });
      }

      // PC <-> Phone Clipboard Sync (Text + Images! Used by Desktop PC App: "Copy from Phone" & "Copy to Phone")
      if (pathname === '/api/phone/clipboard' && req.method === 'GET') {
        const hasNativePhone = isNativePhoneOnline();
        const targetPhoneIp = nativePhoneClient?.ip || lastPhoneLanIp || null;
        const [adbRes, wsRes] = await Promise.all([
          androidBridge.getPhoneClipboard(targetPhoneIp, hasNativePhone).catch(() => ({ ok: false, text: '' })),
          requestClipboardFromPhoneWs(2600),
        ]);
        const wsImgB64 = (wsRes?.imageBase64 && wsRes.imageBase64.length > 32) ? wsRes.imageBase64 : '';
        if (wsImgB64) {
          const mime = wsRes.mime || 'image/png';
          setCachedPhoneClipImage(wsImgB64, mime);
          const ok = await winBridge.setClipboardImage(wsImgB64).catch(() => false);
          return jsonResp(res, 200, { ok: !!ok, kind: 'image', text: '', imageBase64: wsImgB64, mime, source: 'phone_ws' });
        }

        const adbLive = (adbRes?.text && adbRes.text.trim()) ? adbRes.text : '';
        const wsLive = (wsRes?.text && wsRes.text.trim()) ? wsRes.text : '';

        // Always prefer the FRESHEST live value from the phone — if one source has a newer non-PC string, pick it!
        let text = '';
        let source = 'empty';
        if (wsLive && wsLive !== lastPushedToPhoneClip) {
          text = wsLive;
          source = 'phone_ws';
        } else if (adbLive && adbLive !== lastPushedToPhoneClip) {
          text = adbLive;
          source = adbRes.source || 'adb';
        } else if (wsLive) {
          text = wsLive;
          source = 'phone_ws';
        } else if (adbLive) {
          text = adbLive;
          source = adbRes.source || 'adb';
        } else if (lastPhoneClipImage && (Date.now() - lastPhoneClipImage.at) < 90000) {
          const ok = await winBridge.setClipboardImage(lastPhoneClipImage.base64).catch(() => false);
          return jsonResp(res, 200, { ok: !!ok, kind: 'image', text: '', imageBase64: lastPhoneClipImage.base64, mime: lastPhoneClipImage.mime, source: 'cached' });
        } else if (lastPhoneClipboard && lastPhoneClipboard !== lastPushedToPhoneClip) {
          text = lastPhoneClipboard;
          source = 'cached';
        }

        if (text) {
          lastPhoneClipboard = text;
          await winBridge.setClipboard(text).catch(() => {});
          return jsonResp(res, 200, { ok: true, kind: 'text', text, source });
        }
        return jsonResp(res, 200, {
          ok: false,
          kind: 'empty',
          text: '',
          source: 'empty',
          needsOverlayPermission: !!(hasNativePhone && !adbLive && (wsRes?.needsOverlay || !nativePhoneClient?.overlayGranted)),
          needsForeground: hasNativePhone && !adbLive,
        });
      }

      if (pathname === '/api/phone/clipboard' && req.method === 'POST') {
        const body = await readBody(req, 24 * 1024 * 1024);
        let text = typeof body.text === 'string' ? body.text : '';
        let imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '') : '';
        let mime = String(body.mime || 'image/png');

        if (!text && !imageBase64) {
          const rich = await winBridge.getClipboardRich().catch(() => null);
          if (rich && rich.kind === 'image' && rich.imageBase64) {
            imageBase64 = rich.imageBase64;
            mime = rich.mime || 'image/png';
          } else if (rich && rich.text) {
            text = rich.text;
          } else {
            text = await winBridge.getClipboard().catch(() => '');
          }
        }

        if (imageBase64) {
          let pushedWs = 0;
          const payload = JSON.stringify({ type: 'phone_clip_push', kind: 'image', imageBase64, mime });
          for (const [cWs, cMeta] of clients) {
            if (cWs.readyState === 1 && !cMeta.isLocal) {
              if (nativePhoneClient?.screenWs && cWs === nativePhoneClient.screenWs && cWs !== nativePhoneClient.ws && cWs !== nativePhoneClient.linkWs) continue;
              try { cWs.send(payload); pushedWs++; } catch {}
            }
          }
          return jsonResp(res, 200, {
            ok: pushedWs > 0,
            kind: 'image',
            mime,
            pushedWs,
            error: pushedWs > 0 ? '' : 'افتح تطبيق Knit على الموبايل على نفس الواي فاي لإرسال الصورة!',
          });
        }

        if (!text) {
          return jsonResp(res, 200, { ok: false, kind: 'empty', text: '', error: 'حافظة الكمبيوتر فاضية — اعمل Copy لأي نص أو صورة الأول!' });
        }
        lastPushedToPhoneClip = text;
        if (lastPhoneClipboard === text) lastPhoneClipboard = '';
        const hasNativePhone = isNativePhoneOnline();
        const targetPhoneIp = nativePhoneClient?.ip || lastPhoneLanIp || null;
        const adbRes = await androidBridge.setPhoneClipboard(text, targetPhoneIp, hasNativePhone).catch(() => ({ ok: false }));
        let pushedWs = 0;
        for (const [cWs, cMeta] of clients) {
          if (cWs.readyState === 1 && !cMeta.isLocal) {
            if (nativePhoneClient?.screenWs && cWs === nativePhoneClient.screenWs && cWs !== nativePhoneClient.ws && cWs !== nativePhoneClient.linkWs) continue;
            try { cWs.send(JSON.stringify({ type: 'phone_clip_push', kind: 'text', text })); pushedWs++; } catch {}
          }
        }
        return jsonResp(res, 200, {
          ok: !!(adbRes.ok || pushedWs > 0),
          kind: 'text',
          text,
          pushedAdb: !!adbRes.ok,
          pushedWs,
        });
      }

      // ==================== 100% LOCAL WI-FI LAN FILE TRANSFER (0 MB INTERNET CONSUMPTION!) ====================
      if (pathname === '/api/files/ping' && (req.method === 'GET' || req.method === 'HEAD')) {
        if (!isStrictLocalLanRequest(req)) {
          return jsonResp(res, 403, { error: 'LAN_ONLY', code: 'LAN_ONLY' });
        }
        try { req.socket?.setNoDelay?.(true); } catch {}
        if (req.method === 'HEAD') {
          res.writeHead(200, {
            'Cache-Control': 'no-store',
            'X-Knit-MultiStream': '1',
            'X-Knit-HttpPort': String(HTTP_PORT),
          });
          return res.end();
        }
        return jsonResp(res, 200, { ok: true, httpPort: HTTP_PORT, multiStream: true, maxStreams: 4 });
      }

      if (pathname === '/api/files/usb-turbo' && req.method === 'POST') {
        if (!isStrictLocalLanRequest(req)) {
          return jsonResp(res, 403, { error: 'LAN_ONLY', code: 'LAN_ONLY' });
        }
        const usbRes = await androidBridge.ensureUsbReverseQuiet(HTTP_PORT, HTTPS_PORT, true);
        cachedUsbTurboInfo = {
          usbReady: !!usbRes.usbReady,
          serial: usbRes.serial || '',
          model: usbRes.model || '',
        };
        const statePayload = getSharedFilesPayload();
        broadcastJson({ type: 'files_state', data: statePayload });
        return jsonResp(res, 200, {
          ok: true,
          usbReady: !!usbRes.usbReady,
          serial: usbRes.serial || '',
          model: usbRes.model || '',
          httpPort: HTTP_PORT,
        });
      }

      if (pathname === '/api/files/state' && req.method === 'GET') {
        refreshPcNetInfoAsync();
        androidBridge.ensureUsbReverseQuiet(HTTP_PORT, HTTPS_PORT, false).then((u) => {
          const changed = cachedUsbTurboInfo.usbReady !== !!u.usbReady;
          cachedUsbTurboInfo = { usbReady: !!u.usbReady, serial: u.serial || '', model: u.model || '' };
          if (changed) broadcastJson({ type: 'files_state', data: getSharedFilesPayload() });
        }).catch(() => {});
        return jsonResp(res, 200, {
          ...getSharedFilesPayload(),
          isLocalLan: isStrictLocalLanRequest(req),
        });
      }

      if (pathname === '/api/files/pick-pc-folder' && req.method === 'POST') {
        if (!isStrictLocalPcRequest(req)) return jsonResp(res, 403, { error: 'Desktop PC only' });
        const curDir = getPcFileDestDir();
        const dlg = await winBridge.pickFolderDialog({
          title: 'Choose Destination Folder for Incoming Phone Files — Knit',
          initialDir: curDir,
        }).catch(() => ({ cancelled: true, path: '' }));
        if (!dlg || dlg.cancelled || !dlg.path) {
          return jsonResp(res, 200, { ok: true, cancelled: true, pcDestDir: curDir });
        }
        if (!existsSync(dlg.path)) {
          try { mkdirSync(dlg.path, { recursive: true }); } catch {}
        }
        config.fileTransferDir = dlg.path;
        saveConfig(config);
        const statePayload = getSharedFilesPayload();
        broadcastJson({ type: 'files_state', data: statePayload });
        return jsonResp(res, 200, { ok: true, cancelled: false, pcDestDir: statePayload.pcDestDir });
      }

      if (pathname === '/api/files/reset-pc-folder' && req.method === 'POST') {
        if (!isStrictLocalPcRequest(req)) return jsonResp(res, 403, { error: 'Desktop PC only' });
        config.fileTransferDir = '';
        saveConfig(config);
        const statePayload = getSharedFilesPayload();
        broadcastJson({ type: 'files_state', data: statePayload });
        return jsonResp(res, 200, { ok: true, pcDestDir: statePayload.pcDestDir });
      }

      if (pathname === '/api/files/open-folder' && req.method === 'POST') {
        if (!isStrictLocalPcRequest(req)) return jsonResp(res, 403, { error: 'Desktop PC only' });
        const body = await readBody(req).catch(() => ({}));
        let targetDir = getPcFileDestDir();
        if (body?.fileId) {
          const hit = sharedFiles.find((f) => f.id === String(body.fileId));
          if (hit?.localPath && existsSync(hit.localPath)) {
            if (process.platform === 'win32') {
              const args = hit.kind === 'folder' ? [hit.localPath] : ['/select,', hit.localPath];
              spawn('explorer.exe', args, { windowsHide: false, detached: true }).unref();
            }
            return jsonResp(res, 200, { ok: true, dir: hit.kind === 'folder' ? hit.localPath : dirname(hit.localPath) });
          }
        }
        if (process.platform === 'win32') {
          spawn('explorer.exe', [targetDir], { windowsHide: false, detached: true }).unref();
        }
        return jsonResp(res, 200, { ok: true, dir: targetDir });
      }

      if (pathname === '/api/files/pick-pc-files' && req.method === 'POST') {
        if (!isStrictLocalPcRequest(req)) return jsonResp(res, 403, { error: 'Desktop PC only' });
        const body = await readBody(req).catch(() => ({}));
        const stageOnly = body?.stageOnly !== false; // Default: stage to queue, NEVER auto-send until user clicks Start Transfer!
        const dlg = await winBridge.pickFilesDialog({
          title: 'Select Files to Transfer (100% Local Wi-Fi) — Knit',
          initialDir: getPcFileDestDir(),
        }).catch(() => ({ cancelled: true, paths: [] }));
        const paths = Array.isArray(dlg?.paths) ? dlg.paths : [];
        if (!dlg || dlg.cancelled || !paths.length) {
          return jsonResp(res, 200, { ok: true, cancelled: true, staged: [], added: [] });
        }
        if (stageOnly) {
          const staged = [];
          for (const fp of paths) {
            try {
              if (!fp || !existsSync(fp)) continue;
              const st = statSync(fp);
              if (!st.isFile()) continue;
              // Deduplicate already-staged exact file paths
              let existing = null;
              for (const val of pcStagedPaths.values()) {
                if (val.path === fp) { existing = val; break; }
              }
              if (existing) {
                staged.push({ id: existing.id, name: existing.name, size: existing.size, mime: existing.mime });
                continue;
              }
              const name = basename(fp);
              const item = {
                id: 'stg_' + crypto.randomBytes(6).toString('hex'),
                path: fp,
                name,
                size: st.size,
                mime: guessTransferMime(name),
              };
              pcStagedPaths.set(item.id, item);
              while (pcStagedPaths.size > 100) {
                const firstKey = pcStagedPaths.keys().next().value;
                pcStagedPaths.delete(firstKey);
              }
              staged.push({ id: item.id, name: item.name, size: item.size, mime: item.mime });
            } catch {}
          }
          return jsonResp(res, 200, { ok: true, cancelled: false, staged });
        }
        const added = [];
        for (const fp of paths) {
          try {
            if (!fp || !existsSync(fp)) continue;
            const st = statSync(fp);
            if (!st.isFile()) continue;
            const name = basename(fp);
            const entry = {
              id: crypto.randomBytes(8).toString('hex'),
              name,
              size: st.size,
              mime: guessTransferMime(name),
              direction: 'pc_to_phone',
              localPath: fp,
              savedDir: dirname(fp),
              createdAt: Date.now(),
            };
            addSharedFileEntry(entry);
            added.push({ id: entry.id, name: entry.name, size: entry.size, mime: entry.mime, direction: entry.direction, createdAt: entry.createdAt });
          } catch {}
        }
        if (added.length) {
          const statePayload = getSharedFilesPayload();
          broadcastJson({ type: 'files_state', data: statePayload, newItems: added });
        }
        return jsonResp(res, 200, { ok: true, cancelled: false, added });
      }

      if (pathname === '/api/files/pick-pc-folder-send' && req.method === 'POST') {
        if (!isStrictLocalPcRequest(req)) return jsonResp(res, 403, { error: 'Desktop PC only' });
        const dlg = await winBridge.pickFolderDialog({
          title: 'Select Folder to Send to Phone (100% Local Wi-Fi) — Knit',
          initialDir: getPcFileDestDir(),
        }).catch(() => ({ cancelled: true, path: '' }));
        if (!dlg || dlg.cancelled || !dlg.path || !existsSync(dlg.path)) {
          return jsonResp(res, 200, { ok: true, cancelled: true, staged: null });
        }
        const folderPath = dlg.path;
        const { files, totalBytes } = scanFolderRecursive(folderPath, 5000);
        if (!files.length) {
          return jsonResp(res, 200, { ok: false, cancelled: false, empty: true, error: 'Selected folder is empty' });
        }
        const rawBase = basename(folderPath.replace(/[\\/]+$/, '')) || folderPath.replace(/[:\\/]/g, '') || 'Folder';
        const folderName = sanitizeTransferFilename(rawBase);
        const item = {
          id: 'stgf_' + crypto.randomBytes(6).toString('hex'),
          kind: 'folder',
          path: folderPath,
          name: folderName,
          size: totalBytes,
          fileCount: files.length,
          mime: 'inode/directory',
          files,
        };
        pcStagedPaths.set(item.id, item);
        while (pcStagedPaths.size > 100) {
          const firstKey = pcStagedPaths.keys().next().value;
          pcStagedPaths.delete(firstKey);
        }
        return jsonResp(res, 200, {
          ok: true,
          cancelled: false,
          staged: { id: item.id, kind: 'folder', name: item.name, size: item.size, fileCount: item.fileCount, mime: item.mime },
        });
      }

      if (pathname === '/api/files/stage-send' && req.method === 'POST') {
        if (!isStrictLocalPcRequest(req)) return jsonResp(res, 403, { error: 'Desktop PC only' });
        const body = await readBody(req).catch(() => ({}));
        const ids = Array.isArray(body?.ids) ? body.ids.map(String) : [];
        const added = [];
        for (const sid of ids) {
          const stg = pcStagedPaths.get(sid);
          if (!stg) continue;
          pcStagedPaths.delete(sid);
          try {
            if (!stg.path || !existsSync(stg.path)) continue;
            if (stg.kind === 'folder') {
              const entry = {
                id: crypto.randomBytes(8).toString('hex'),
                kind: 'folder',
                name: stg.name,
                size: stg.size,
                fileCount: stg.fileCount || (stg.files ? stg.files.length : 0),
                mime: 'inode/directory',
                direction: 'pc_to_phone',
                localPath: stg.path,
                savedDir: dirname(stg.path),
                files: stg.files || [],
                createdAt: Date.now(),
              };
              addSharedFileEntry(entry);
              added.push({
                id: entry.id, kind: 'folder', name: entry.name, size: entry.size,
                fileCount: entry.fileCount, mime: entry.mime, direction: entry.direction, createdAt: entry.createdAt,
              });
              continue;
            }
            const st = statSync(stg.path);
            if (!st.isFile()) continue;
            const entry = {
              id: crypto.randomBytes(8).toString('hex'),
              kind: 'file',
              name: stg.name,
              size: st.size,
              fileCount: 1,
              mime: stg.mime || guessTransferMime(stg.name),
              direction: 'pc_to_phone',
              localPath: stg.path,
              savedDir: dirname(stg.path),
              createdAt: Date.now(),
            };
            addSharedFileEntry(entry);
            added.push({
              id: entry.id, kind: 'file', name: entry.name, size: entry.size,
              fileCount: 1, mime: entry.mime, direction: entry.direction, createdAt: entry.createdAt,
            });
          } catch {}
        }
        if (added.length) {
          const statePayload = getSharedFilesPayload();
          broadcastJson({ type: 'files_state', data: statePayload, newItems: added });
        }
        return jsonResp(res, 200, { ok: true, added });
      }

      // PC Approve / Decline Handshake for Incoming Phone -> PC Transfers!
      if (pathname === '/api/files/transfer/request' && req.method === 'POST') {
        if (!isStrictLocalLanRequest(req)) {
          return jsonResp(res, 403, { error: 'LAN_ONLY', code: 'LAN_ONLY' });
        }
        pruneTransferReqs();
        androidBridge.ensureUsbReverseQuiet(HTTP_PORT, HTTPS_PORT, false).then((u) => {
          cachedUsbTurboInfo = { usbReady: !!u.usbReady, serial: u.serial || '', model: u.model || '' };
        }).catch(() => {});
        const body = await readBody(req).catch(() => ({}));
        const reqId = 'tr_' + crypto.randomBytes(8).toString('hex');
        const kind = body.kind === 'folder' ? 'folder' : 'files';
        const folderName = String(body.folderName || '').trim().slice(0, 140);
        const fileCount = Math.max(1, Math.min(10000, Number(body.fileCount) || 1));
        const totalBytes = Math.max(0, Number(body.totalBytes) || 0);
        const deviceName = String(body.deviceName || nativePhoneClient?.model || 'Android Phone').trim().slice(0, 80);
        const sampleNames = Array.isArray(body.sampleNames)
          ? body.sampleNames.slice(0, 4).map((x) => String(x || '').slice(0, 120)).filter(Boolean)
          : [];
        const now = Date.now();
        if (pendingTransferReqs.size >= 30) {
          return jsonResp(res, 429, { ok: false, error: 'Too many pending transfer requests' });
        }
        const entry = {
          reqId, deviceName, kind, folderName, fileCount, totalBytes, sampleNames,
          status: 'pending', createdAt: now, expiresAt: now + 90000,
        };
        pendingTransferReqs.set(reqId, entry);
        broadcastJson({
          type: 'file_transfer_request',
          request: { reqId, deviceName, kind, folderName, fileCount, totalBytes, sampleNames, createdAt: now },
          pcDestDir: getPcFileDestDir(),
        }, (m) => m.isLocal);
        return jsonResp(res, 200, { ok: true, reqId, status: 'pending', pcDestDir: getPcFileDestDir(), httpPort: HTTP_PORT });
      }

      if (pathname === '/api/files/transfer/poll' && req.method === 'GET') {
        if (!isStrictLocalLanRequest(req)) {
          return jsonResp(res, 403, { error: 'LAN_ONLY', code: 'LAN_ONLY' });
        }
        pruneTransferReqs();
        const reqId = String(urlObj.searchParams.get('reqId') || '').trim();
        const entry = pendingTransferReqs.get(reqId);
        if (!entry) return jsonResp(res, 200, { ok: true, status: 'expired', pcDestDir: getPcFileDestDir(), httpPort: HTTP_PORT });
        return jsonResp(res, 200, { ok: true, status: entry.status, pcDestDir: getPcFileDestDir(), httpPort: HTTP_PORT });
      }

      if (pathname === '/api/files/transfer/cancel' && req.method === 'POST') {
        const body = await readBody(req).catch(() => ({}));
        const reqId = String(body?.reqId || '').trim();
        const entry = pendingTransferReqs.get(reqId);
        if (entry && entry.status === 'pending') {
          entry.status = 'cancelled';
          broadcastJson({ type: 'file_transfer_resolved', reqId, approved: false, reason: 'cancelled' });
        }
        return jsonResp(res, 200, { ok: true });
      }

      if (pathname === '/api/files/transfer/decide' && req.method === 'POST') {
        if (!isStrictLocalPcRequest(req)) return jsonResp(res, 403, { error: 'Desktop PC only' });
        pruneTransferReqs();
        const body = await readBody(req).catch(() => ({}));
        const reqId = String(body?.reqId || '').trim();
        const approve = !!body?.approve;
        const entry = pendingTransferReqs.get(reqId);
        if (!entry) return jsonResp(res, 404, { ok: false, error: 'Transfer request expired' });
        entry.status = approve ? 'approved' : 'declined';
        broadcastJson({
          type: 'file_transfer_resolved',
          reqId,
          approved: approve,
          pcDestDir: getPcFileDestDir(),
          httpPort: HTTP_PORT,
        });
        return jsonResp(res, 200, { ok: true, approved: approve, pcDestDir: getPcFileDestDir() });
      }

      if (pathname.startsWith('/api/files/folder-manifest/') && req.method === 'GET') {
        if (!isStrictLocalLanRequest(req)) {
          return jsonResp(res, 403, { error: 'LAN_ONLY', code: 'LAN_ONLY' });
        }
        const folderId = pathname.slice('/api/files/folder-manifest/'.length).trim();
        const item = sharedFiles.find((f) => f.id === folderId && f.kind === 'folder');
        if (!item || !Array.isArray(item.files)) {
          return jsonResp(res, 404, { error: 'Folder no longer available' });
        }
        return jsonResp(res, 200, {
          ok: true,
          id: item.id,
          name: item.name,
          size: item.size,
          fileCount: item.files.length,
          httpPort: HTTP_PORT,
          files: item.files.map((f, idx) => ({ idx, relPath: f.relPath, name: f.name, size: f.size, mime: f.mime })),
        });
      }

      if (pathname === '/api/files/stage-clear' && req.method === 'POST') {
        if (!isStrictLocalPcRequest(req)) return jsonResp(res, 403, { error: 'Desktop PC only' });
        const body = await readBody(req).catch(() => ({}));
        if (body?.all) pcStagedPaths.clear();
        else if (body?.id) pcStagedPaths.delete(String(body.id));
        return jsonResp(res, 200, { ok: true });
      }

      if (pathname === '/api/files/remove' && req.method === 'POST') {
        const body = await readBody(req).catch(() => ({}));
        if (body.all) {
          sharedFiles.length = 0;
        } else if (body.id) {
          const idx = sharedFiles.findIndex((f) => f.id === String(body.id));
          if (idx >= 0) sharedFiles.splice(idx, 1);
        }
        const statePayload = getSharedFilesPayload();
        broadcastJson({ type: 'files_state', data: statePayload });
        return jsonResp(res, 200, { ok: true });
      }

      // ==================== MULTI-STREAM PARALLEL SINGLE-FILE UPLOAD (4× RAW LAN TCP / USB TURBO!) ====================
      if (pathname === '/api/files/upload-init' && req.method === 'POST') {
        if (!isStrictLocalLanRequest(req)) {
          return jsonResp(res, 403, {
            error: 'LAN_ONLY: File transfer works strictly on Local Wi-Fi (0 MB Internet). Connect to the same Wi-Fi network!',
            code: 'LAN_ONLY',
          });
        }
        pruneParallelUploads();
        if (activeParallelUploads.size >= 16) {
          return jsonResp(res, 429, { error: 'Too many active uploads' });
        }
        const body = await readBody(req).catch(() => ({}));
        const fileSize = Number(body.size);
        if (!Number.isFinite(fileSize) || fileSize < 0 || fileSize > MAX_FILE_UPLOAD_BYTES) {
          return jsonResp(res, 413, { error: 'Invalid file size or exceeds 100 GB limit' });
        }
        const rawName = String(body.name || `Knit_File_${Date.now()}.bin`);
        const dirParam = body.dir === 'pc_to_phone' ? 'pc_to_phone' : 'phone_to_pc';
        const mimeParam = String(body.mime || guessTransferMime(rawName));
        const folderParam = String(body.folder || '').trim();
        const relPathParam = String(body.relPath || '').trim();
        const batchIdParam = String(body.batchId || '').trim();
        const destDir = getPcFileDestDir();

        let fileName;
        let fullPath;
        let folderBatch = null;
        if (folderParam) {
          const batchKey = batchIdParam || `auto_${folderParam}`;
          folderBatch = incomingFolderBatches.get(batchKey);
          if (!folderBatch) {
            const pickedDir = pickUniqueFolderDir(destDir, folderParam);
            const folderEntry = {
              id: crypto.randomBytes(8).toString('hex'),
              kind: 'folder',
              name: pickedDir.folderName,
              size: 0,
              fileCount: 0,
              mime: 'inode/directory',
              direction: dirParam,
              localPath: pickedDir.fullPath,
              savedDir: destDir,
              createdAt: Date.now(),
            };
            folderBatch = { entry: folderEntry, rootDir: pickedDir.fullPath, rootName: pickedDir.folderName, addedToList: false, createdAt: Date.now() };
            incomingFolderBatches.set(batchKey, folderBatch);
          }
          const relParts = sanitizeRelPath(relPathParam || rawName);
          if (!relParts.length) relParts.push(sanitizeTransferFilename(rawName));
          const leafName = relParts[relParts.length - 1];
          const subDir = relParts.length > 1 ? join(folderBatch.rootDir, ...relParts.slice(0, -1)) : folderBatch.rootDir;
          if (!existsSync(subDir)) mkdirSync(subDir, { recursive: true });
          const pickedFile = pickUniqueDestPath(subDir, leafName);
          fileName = pickedFile.fileName;
          fullPath = pickedFile.fullPath;
        } else {
          const picked = pickUniqueDestPath(destDir, rawName);
          fileName = picked.fileName;
          fullPath = picked.fullPath;
        }

        if (!isPathInsideDir(destDir, fullPath)) {
          return jsonResp(res, 400, { error: 'Invalid destination path' });
        }
        const partPath = `${fullPath}.knitpart`;
        try {
          const fh = await fsOpen(partPath, 'w+');
          const uploadId = 'up_' + crypto.randomBytes(10).toString('hex');
          activeParallelUploads.set(uploadId, {
            uploadId,
            fh,
            partPath,
            fullPath,
            fileName,
            mime: mimeParam,
            dirParam,
            size: fileSize,
            destDir,
            folderBatch,
            ranges: new Map(), // startOffset -> exactLengthWritten
            inFlight: new Set(),
            lastActivityAt: Date.now(),
            closed: false,
            aborted: false,
          });
          trackServerTransferStart('up:' + uploadId, {
            direction: dirParam,
            name: folderBatch ? `${folderBatch.rootName} / ${fileName}` : fileName,
            total: fileSize,
            isLoopback: isLocalAddress(req.socket?.remoteAddress || ''),
            explicitFinish: true,
          });
          return jsonResp(res, 200, { ok: true, uploadId, streams: 4, httpPort: HTTP_PORT });
        } catch (err) {
          return jsonResp(res, 500, { error: 'Could not open destination file on PC: ' + (err?.message || '') });
        }
      }

      if (pathname === '/api/files/upload-chunk' && req.method === 'POST') {
        if (!isStrictLocalLanRequest(req)) {
          req.resume();
          return jsonResp(res, 403, { error: 'LAN_ONLY', code: 'LAN_ONLY' });
        }
        try { req.socket?.setNoDelay?.(true); req.setTimeout?.(0); res.setTimeout?.(0); } catch {}
        const uploadId = String(urlObj.searchParams.get('uploadId') || '').trim();
        const offset = Number(urlObj.searchParams.get('offset'));
        const sess = activeParallelUploads.get(uploadId);
        if (!sess || sess.closed || sess.aborted) {
          req.resume();
          return jsonResp(res, 404, { error: 'Upload session not found or closed' });
        }
        const rawLenHdr = typeof req.headers['content-length'] === 'string' ? req.headers['content-length'].trim() : '';
        const expectedLen = /^\d+$/.test(rawLenHdr) ? Number(rawLenHdr) : -1;
        if (!Number.isFinite(offset) || offset < 0 || expectedLen < 0 || (offset + expectedLen) > sess.size) {
          req.resume();
          return jsonResp(res, 400, { error: 'Invalid chunk offset or length' });
        }
        sess.lastActivityAt = Date.now();

        const chunkPromise = new Promise((resolveChunk) => {
          let writePos = offset;
          let totalReceived = 0;
          let failed = false;
          let pendingBufs = [];
          let pendingLen = 0;
          let flushing = false;
          let streamEnded = false;
          const FLUSH_THRESHOLD = 512 * 1024; // Coalesce small TCP packets into 512 KB aligned NTFS pwrites!

          const failChunk = (status, msg) => {
            if (failed) return;
            failed = true;
            try { req.resume(); } catch {}
            try { if (!res.writableEnded) jsonResp(res, status, { error: msg }); } catch {}
            resolveChunk();
          };

          const flushLoop = async () => {
            if (flushing || failed) return;
            flushing = true;
            try {
              while (!failed && pendingLen > 0 && (pendingLen >= FLUSH_THRESHOLD || streamEnded)) {
                if (sess.closed || sess.aborted) {
                  failChunk(499, 'Upload aborted');
                  return;
                }
                const batch = pendingBufs.length === 1 ? pendingBufs[0] : Buffer.concat(pendingBufs, pendingLen);
                pendingBufs = [];
                pendingLen = 0;
                let offInBatch = 0;
                while (offInBatch < batch.length) {
                  const wr = await sess.fh.write(batch, offInBatch, batch.length - offInBatch, writePos);
                  if (!wr || wr.bytesWritten <= 0) throw new Error('Zero bytes written');
                  offInBatch += wr.bytesWritten;
                  writePos += wr.bytesWritten;
                }
                sess.lastActivityAt = Date.now();
                if (pendingLen < FLUSH_THRESHOLD && !streamEnded) {
                  try { req.resume(); } catch {}
                }
              }
              if (!failed && streamEnded && pendingLen === 0) {
                if (!req.complete || totalReceived !== expectedLen) {
                  failChunk(499, 'Chunk truncated');
                  return;
                }
                sess.ranges.set(offset, totalReceived);
                sess.lastActivityAt = Date.now();
                if (!res.writableEnded) jsonResp(res, 200, { ok: true, written: totalReceived });
                resolveChunk();
              }
            } catch (err) {
              failChunk(500, 'Chunk disk write failed: ' + (err?.message || ''));
            } finally {
              flushing = false;
              if (!failed && ((pendingLen >= FLUSH_THRESHOLD) || (streamEnded && pendingLen > 0))) {
                flushLoop();
              }
            }
          };

          const abortFn = () => {
            failChunk(499, 'Cancelled remotely');
            try { req.destroy(); } catch {}
          };
          activeTransferAbortFns.add(abortFn);
          const origFail = failChunk;
          req.on('data', (buf) => {
            if (failed) return;
            totalReceived += buf.length;
            trackServerTransferBytes('up:' + uploadId, buf.length);
            if (totalReceived > expectedLen) {
              origFail(400, 'Chunk exceeded declared length');
              return;
            }
            pendingBufs.push(buf);
            pendingLen += buf.length;
            if (pendingLen >= FLUSH_THRESHOLD) {
              if (pendingLen >= FLUSH_THRESHOLD * 3) {
                try { req.pause(); } catch {}
              }
              flushLoop();
            }
          });
          req.on('end', () => {
            activeTransferAbortFns.delete(abortFn);
            if (failed) return;
            streamEnded = true;
            flushLoop();
          });
          req.on('aborted', () => { activeTransferAbortFns.delete(abortFn); failChunk(499, 'Chunk aborted'); });
          req.on('close', () => { activeTransferAbortFns.delete(abortFn); if (!streamEnded && !failed) failChunk(499, 'Chunk disconnected'); });
          req.on('error', () => { activeTransferAbortFns.delete(abortFn); failChunk(500, 'Chunk stream error'); });
        });

        sess.inFlight.add(chunkPromise);
        try {
          await chunkPromise;
        } finally {
          sess.inFlight.delete(chunkPromise);
        }
        return;
      }

      if (pathname === '/api/files/upload-finish' && req.method === 'POST') {
        if (!isStrictLocalLanRequest(req)) {
          return jsonResp(res, 403, { error: 'LAN_ONLY', code: 'LAN_ONLY' });
        }
        const body = await readBody(req).catch(() => ({}));
        const uploadId = String(body.uploadId || '').trim();
        const sess = activeParallelUploads.get(uploadId);
        if (!sess) return jsonResp(res, 404, { error: 'Upload session not found' });
        if (sess.inFlight.size) {
          await Promise.allSettled([...sess.inFlight]);
        }
        let totalCovered = 0;
        const sortedRanges = [...sess.ranges.entries()].sort((a, b) => a[0] - b[0]);
        let cursor = 0;
        for (const [stOff, len] of sortedRanges) {
          if (stOff <= cursor) {
            const endPos = stOff + len;
            if (endPos > cursor) {
              totalCovered += (endPos - cursor);
              cursor = endPos;
            }
          }
        }
        if (sess.size > 0 && totalCovered !== sess.size) {
          await cleanupParallelUploadSession(uploadId);
          return jsonResp(res, 499, { error: `Incomplete parallel upload (${totalCovered}/${sess.size})` });
        }
        activeParallelUploads.delete(uploadId);
        if (!sess.closed && sess.fh) {
          sess.closed = true;
          try { await sess.fh.close(); } catch {}
        }
        try {
          renameSync(sess.partPath, sess.fullPath);
          const st = statSync(sess.fullPath);
          let pubItem;
          if (sess.folderBatch) {
            sess.folderBatch.entry.size += st.size;
            sess.folderBatch.entry.fileCount += 1;
            const isFirst = !sess.folderBatch.addedToList;
            if (isFirst) {
              sess.folderBatch.addedToList = true;
              addSharedFileEntry(sess.folderBatch.entry);
            }
            pubItem = {
              id: sess.folderBatch.entry.id,
              kind: 'folder',
              name: sess.folderBatch.entry.name,
              size: sess.folderBatch.entry.size,
              fileCount: sess.folderBatch.entry.fileCount,
              mime: 'inode/directory',
              direction: sess.folderBatch.entry.direction,
              createdAt: sess.folderBatch.entry.createdAt,
              savedDir: sess.destDir,
            };
            const statePayload = getSharedFilesPayload();
            broadcastJson({ type: 'files_state', data: statePayload, newItems: isFirst ? [pubItem] : [] });
          } else {
            const entry = {
              id: crypto.randomBytes(8).toString('hex'),
              kind: 'file',
              name: sess.fileName,
              size: st.size,
              fileCount: 1,
              mime: sess.mime,
              direction: sess.dirParam,
              localPath: sess.fullPath,
              savedDir: sess.destDir,
              createdAt: Date.now(),
            };
            addSharedFileEntry(entry);
            pubItem = {
              id: entry.id, kind: 'file', name: entry.name, size: entry.size,
              fileCount: 1, mime: entry.mime, direction: entry.direction, createdAt: entry.createdAt, savedDir: entry.savedDir,
            };
            const statePayload = getSharedFilesPayload();
            broadcastJson({ type: 'files_state', data: statePayload, newItems: [pubItem] });
          }
          trackServerTransferEnd('up:' + uploadId, 'done', true);
          return jsonResp(res, 200, { ok: true, item: pubItem, pcDestDir: sess.destDir });
        } catch (err) {
          trackServerTransferEnd('up:' + uploadId, 'error', true);
          unlinkPartSafeAsync(sess.partPath);
          return jsonResp(res, 500, { error: 'Failed to finalize parallel upload: ' + (err?.message || '') });
        }
      }

      if (pathname === '/api/files/upload-abort' && req.method === 'POST') {
        const body = await readBody(req).catch(() => ({}));
        const uploadId = String(body.uploadId || '').trim();
        if (uploadId) {
          trackServerTransferEnd('up:' + uploadId, 'cancelled', true);
          await cleanupParallelUploadSession(uploadId).catch(() => {});
        }
        return jsonResp(res, 200, { ok: true });
      }

      if (pathname === '/api/files/upload' && req.method === 'POST') {
        // HARD GUARANTEE: NEVER allow file transfer over Cloudflare Tunnel / Public Internet!
        if (!isStrictLocalLanRequest(req)) {
          req.resume();
          return jsonResp(res, 403, {
            error: 'LAN_ONLY: File transfer works strictly on Local Wi-Fi (0 MB Internet). Connect to the same Wi-Fi network!',
            code: 'LAN_ONLY',
          });
        }
        try { req.socket?.setNoDelay?.(true); req.setTimeout?.(0); res.setTimeout?.(0); } catch {}
        const rawLenHdr = typeof req.headers['content-length'] === 'string' ? req.headers['content-length'].trim() : '';
        const hasDeclaredLen = /^\d+$/.test(rawLenHdr);
        const expectedLen = hasDeclaredLen ? Number(rawLenHdr) : -1;
        if (hasDeclaredLen && Number.isFinite(expectedLen) && expectedLen > MAX_FILE_UPLOAD_BYTES) {
          req.resume();
          return jsonResp(res, 413, { error: 'File exceeds 100 GB limit' });
        }
        const rawName = urlObj.searchParams.get('name') || req.headers['x-file-name'] || `Knit_File_${Date.now()}.bin`;
        const dirParam = urlObj.searchParams.get('dir') === 'pc_to_phone' ? 'pc_to_phone' : 'phone_to_pc';
        const mimeParam = urlObj.searchParams.get('mime') || guessTransferMime(rawName);
        const folderParam = String(urlObj.searchParams.get('folder') || '').trim();
        const relPathParam = String(urlObj.searchParams.get('relPath') || '').trim();
        const batchIdParam = String(urlObj.searchParams.get('batchId') || '').trim();
        const destDir = getPcFileDestDir();

        let fileName;
        let fullPath;
        let folderBatch = null;
        if (folderParam) {
          const batchKey = batchIdParam || `auto_${folderParam}`;
          folderBatch = incomingFolderBatches.get(batchKey);
          if (!folderBatch) {
            const pickedDir = pickUniqueFolderDir(destDir, folderParam);
            const folderEntry = {
              id: crypto.randomBytes(8).toString('hex'),
              kind: 'folder',
              name: pickedDir.folderName,
              size: 0,
              fileCount: 0,
              mime: 'inode/directory',
              direction: dirParam,
              localPath: pickedDir.fullPath,
              savedDir: destDir,
              createdAt: Date.now(),
            };
            folderBatch = { entry: folderEntry, rootDir: pickedDir.fullPath, rootName: pickedDir.folderName, addedToList: false, createdAt: Date.now() };
            incomingFolderBatches.set(batchKey, folderBatch);
          }
          const relParts = sanitizeRelPath(relPathParam || rawName);
          if (!relParts.length) relParts.push(sanitizeTransferFilename(rawName));
          const leafName = relParts[relParts.length - 1];
          const subDir = relParts.length > 1 ? join(folderBatch.rootDir, ...relParts.slice(0, -1)) : folderBatch.rootDir;
          if (!existsSync(subDir)) mkdirSync(subDir, { recursive: true });
          const pickedFile = pickUniqueDestPath(subDir, leafName);
          fileName = pickedFile.fileName;
          fullPath = pickedFile.fullPath;
        } else {
          const picked = pickUniqueDestPath(destDir, rawName);
          fileName = picked.fileName;
          fullPath = picked.fullPath;
        }
        if (!isPathInsideDir(destDir, fullPath)) {
          req.resume();
          return jsonResp(res, 400, { error: 'Invalid destination path' });
        }
        const partPath = `${fullPath}.knitpart`;
        const upTrackKey = 'up1:' + crypto.randomBytes(6).toString('hex');
        trackServerTransferStart(upTrackKey, {
          direction: dirParam,
          name: folderBatch ? `${folderBatch.rootName} / ${fileName}` : fileName,
          total: hasDeclaredLen && expectedLen > 0 ? expectedLen : 0,
          isLoopback: isLocalAddress(req.socket?.remoteAddress || ''),
        });

        await new Promise((resolveUpload) => {
          let received = 0;
          let failed = false;
          let finalized = false;
          const wsFile = createWriteStream(partPath, { highWaterMark: 4 * 1024 * 1024 });
          const unlinkPartSafe = (tries = 8) => {
            if (!existsSync(partPath)) return;
            try {
              unlinkSync(partPath);
            } catch {
              if (tries > 1) setTimeout(() => unlinkPartSafe(tries - 1), 35);
            }
          };
          const cleanupPart = () => {
            try { req.unpipe(wsFile); } catch {}
            if (wsFile.closed) {
              unlinkPartSafe();
            } else {
              wsFile.once('close', () => unlinkPartSafe());
              try { wsFile.destroy(); } catch { unlinkPartSafe(); }
            }
          };
          const abortFn = () => {
            if (failed || finalized) return;
            failed = true;
            activeTransferAbortFns.delete(abortFn);
            trackServerTransferEnd(upTrackKey, 'cancelled');
            cleanupPart();
            try { req.destroy(); } catch {}
            resolveUpload();
          };
          activeTransferAbortFns.add(abortFn);
          req.on('data', (chunk) => {
            received += chunk.length;
            trackServerTransferBytes(upTrackKey, chunk.length);
            if (received > MAX_FILE_UPLOAD_BYTES && !failed) {
              failed = true;
              activeTransferAbortFns.delete(abortFn);
              trackServerTransferEnd(upTrackKey, 'error');
              cleanupPart();
              jsonResp(res, 413, { error: 'File exceeds 100 GB limit' });
              resolveUpload();
            }
          });
          const onInterrupt = () => {
            if (failed || finalized) return;
            failed = true;
            activeTransferAbortFns.delete(abortFn);
            trackServerTransferEnd(upTrackKey, 'cancelled');
            cleanupPart();
            resolveUpload();
          };
          req.on('aborted', onInterrupt);
          req.on('close', () => {
            if (!finalized && !req.complete) onInterrupt();
          });
          req.on('error', () => {
            if (failed || finalized) return;
            failed = true;
            activeTransferAbortFns.delete(abortFn);
            trackServerTransferEnd(upTrackKey, 'error');
            cleanupPart();
            try { jsonResp(res, 500, { error: 'Upload stream interrupted' }); } catch {}
            resolveUpload();
          });
          wsFile.on('error', () => {
            if (failed || finalized) return;
            failed = true;
            activeTransferAbortFns.delete(abortFn);
            trackServerTransferEnd(upTrackKey, 'error');
            cleanupPart();
            try { jsonResp(res, 500, { error: 'Disk write failed on PC' }); } catch {}
            resolveUpload();
          });
          wsFile.on('finish', () => {
            activeTransferAbortFns.delete(abortFn);
            if (failed || finalized) return;
            if (!req.complete || (hasDeclaredLen && received !== expectedLen)) {
              failed = true;
              trackServerTransferEnd(upTrackKey, 'cancelled');
              cleanupPart();
              try { jsonResp(res, 499, { error: 'Upload incomplete' }); } catch {}
              resolveUpload();
              return;
            }
            finalized = true;
            trackServerTransferEnd(upTrackKey, 'done');
            try {
              renameSync(partPath, fullPath);
              const st = statSync(fullPath);
              let pubItem;
              if (folderBatch) {
                folderBatch.entry.size += st.size;
                folderBatch.entry.fileCount += 1;
                const isFirst = !folderBatch.addedToList;
                if (isFirst) {
                  folderBatch.addedToList = true;
                  addSharedFileEntry(folderBatch.entry);
                }
                pubItem = {
                  id: folderBatch.entry.id,
                  kind: 'folder',
                  name: folderBatch.entry.name,
                  size: folderBatch.entry.size,
                  fileCount: folderBatch.entry.fileCount,
                  mime: 'inode/directory',
                  direction: folderBatch.entry.direction,
                  createdAt: folderBatch.entry.createdAt,
                  savedDir: destDir,
                };
                const statePayload = getSharedFilesPayload();
                broadcastJson({ type: 'files_state', data: statePayload, newItems: isFirst ? [pubItem] : [] });
              } else {
                const entry = {
                  id: crypto.randomBytes(8).toString('hex'),
                  kind: 'file',
                  name: fileName,
                  size: st.size,
                  fileCount: 1,
                  mime: mimeParam,
                  direction: dirParam,
                  localPath: fullPath,
                  savedDir: destDir,
                  createdAt: Date.now(),
                };
                addSharedFileEntry(entry);
                pubItem = {
                  id: entry.id, kind: 'file', name: entry.name, size: entry.size,
                  fileCount: 1, mime: entry.mime, direction: entry.direction, createdAt: entry.createdAt, savedDir: entry.savedDir,
                };
                const statePayload = getSharedFilesPayload();
                broadcastJson({ type: 'files_state', data: statePayload, newItems: [pubItem] });
              }
              jsonResp(res, 200, { ok: true, item: pubItem, pcDestDir: destDir });
            } catch {
              cleanupPart();
              try { jsonResp(res, 500, { error: 'Failed to finalize received file' }); } catch {}
            }
            resolveUpload();
          });
          req.pipe(wsFile);
        });
        return;
      }

      if (pathname.startsWith('/api/files/download/') && (req.method === 'GET' || req.method === 'HEAD')) {
        // HARD GUARANTEE: NEVER allow file download over Cloudflare Tunnel / Public Internet!
        if (!isStrictLocalLanRequest(req)) {
          return jsonResp(res, 403, {
            error: 'LAN_ONLY: File transfer works strictly on Local Wi-Fi (0 MB Internet). Connect to the same Wi-Fi network!',
            code: 'LAN_ONLY',
          });
        }
        try { req.socket?.setNoDelay?.(true); req.setTimeout?.(0); res.setTimeout?.(0); } catch {}
        const fileId = pathname.slice('/api/files/download/'.length).trim();
        const item = sharedFiles.find((f) => f.id === fileId);
        let targetPath = item?.localPath || '';
        let targetName = item?.name || 'file.bin';
        let targetMime = item?.mime || 'application/octet-stream';
        if (item?.kind === 'folder') {
          const idxStr = urlObj.searchParams.get('fileIdx');
          const fIdx = idxStr !== null ? parseInt(idxStr, 10) : -1;
          const sub = Array.isArray(item.files) && fIdx >= 0 && fIdx < item.files.length ? item.files[fIdx] : null;
          if (!sub || !sub.localPath || !existsSync(sub.localPath)) {
            return jsonResp(res, 404, { error: 'Folder file no longer available' });
          }
          targetPath = sub.localPath;
          targetName = sub.name;
          targetMime = sub.mime || 'application/octet-stream';
        } else if (!item || !targetPath || !existsSync(targetPath)) {
          return jsonResp(res, 404, { error: 'File no longer available' });
        }
        const st = statSync(targetPath);
        const totalSize = st.size;
        const encodedName = encodeURIComponent(targetName);
        const asciiName = targetName.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '_');
        if (req.method === 'HEAD') {
          res.writeHead(200, {
            'Content-Type': targetMime,
            'Content-Length': String(totalSize),
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-store',
          });
          return res.end();
        }
        const dlTrackKey = item?.kind === 'folder' ? `dl:${fileId}` : `dl:${fileId}`;
        const dlDisplayName = item?.kind === 'folder' ? `${item.name} / ${targetName}` : targetName;
        const dlTotalExpected = item?.kind === 'folder' ? Math.max(Number(item.size) || 0, totalSize) : totalSize;
        const isDlLoopback = isLocalAddress(req.socket?.remoteAddress || '');
        const attachDlTracking = (rs) => {
          trackServerTransferStart(dlTrackKey, {
            direction: 'pc_to_phone',
            name: dlDisplayName,
            total: dlTotalExpected,
            isLoopback: isDlLoopback,
          });
          let finished = false;
          const abortFn = () => {
            try { rs.destroy(); } catch {}
            try { res.destroy(); } catch {}
          };
          activeTransferAbortFns.add(abortFn);
          const doneOnce = (phase) => {
            if (finished) return;
            finished = true;
            activeTransferAbortFns.delete(abortFn);
            trackServerTransferEnd(dlTrackKey, phase);
          };
          rs.on('data', (c) => trackServerTransferBytes(dlTrackKey, c.length));
          rs.on('end', () => doneOnce('done'));
          rs.on('error', () => { doneOnce('error'); try { res.end(); } catch {} });
          res.on('close', () => {
            try { rs.destroy(); } catch {}
            doneOnce(res.writableEnded ? 'done' : 'cancelled');
          });
        };

        const rangeHdr = req.headers.range;
        if (rangeHdr && /^bytes=\d*-\d*$/i.test(rangeHdr)) {
          const [sRaw, eRaw] = rangeHdr.replace(/^bytes=/i, '').split('-');
          const start = sRaw ? parseInt(sRaw, 10) : 0;
          const end = eRaw ? Math.min(totalSize - 1, parseInt(eRaw, 10)) : totalSize - 1;
          if (start >= totalSize || start > end) {
            res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` });
            return res.end();
          }
          res.writeHead(206, {
            'Content-Type': targetMime,
            'Content-Length': String(end - start + 1),
            'Content-Range': `bytes ${start}-${end}/${totalSize}`,
            'Accept-Ranges': 'bytes',
            'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedName}`,
            'Cache-Control': 'no-store',
          });
          const rs = createReadStream(targetPath, { start, end, highWaterMark: 2 * 1024 * 1024 });
          attachDlTracking(rs);
          rs.pipe(res);
          return;
        }
        res.writeHead(200, {
          'Content-Type': targetMime,
          'Content-Length': String(totalSize),
          'Accept-Ranges': 'bytes',
          'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedName}`,
          'Cache-Control': 'no-store',
        });
        const rs = createReadStream(targetPath, { highWaterMark: 4 * 1024 * 1024 });
        attachDlTracking(rs);
        rs.pipe(res);
        return;
      }

      if (pathname === '/api/sys/action' && req.method === 'POST') {
        const body = await readBody(req);
        await winBridge.sysAction(body.action);
        return jsonResp(res, 200, { ok: true });
      }
      if (pathname === '/api/ai/open' && req.method === 'POST') {
        const body = await readBody(req);
        const provider = String(body.provider || '').toLowerCase();
        const urlMap = {
          claude: 'https://claude.ai',
          chatgpt: 'https://chatgpt.com',
          gemini: 'https://gemini.google.com',
          antigravity: '',
        };
        const ok = await winBridge.openAi(provider, urlMap[provider] || '').catch(() => false);
        return jsonResp(res, 200, { ok: !!ok });
      }
      if (pathname === '/api/ai/alerts' && req.method === 'GET') {
        return jsonResp(res, 200, aiAlertManager.getState());
      }
      if (pathname === '/api/ai/alerts/respond' && req.method === 'POST') {
        const body = await readBody(req);
        const result = await aiAlertManager.respondToAlert(String(body.alertId || ''), {
          actionId: String(body.actionId || ''),
          label: String(body.label || ''),
          customReply: String(body.customReply || ''),
          focusOnly: !!body.focusOnly,
        });
        return jsonResp(res, 200, { ...result, state: aiAlertManager.getState() });
      }
      if (pathname === '/api/ai/alerts/dismiss' && req.method === 'POST') {
        const body = await readBody(req);
        const ok = aiAlertManager.dismissAlert(String(body.alertId || ''));
        return jsonResp(res, 200, { ok, state: aiAlertManager.getState() });
      }
      if (pathname === '/api/ai/alerts/clear' && req.method === 'POST') {
        aiAlertManager.clearHistory();
        return jsonResp(res, 200, { ok: true, state: aiAlertManager.getState() });
      }
      if (pathname === '/api/ai/alerts/test' && req.method === 'POST') {
        const body = await readBody(req);
        const kind = body.kind === 'done' || body.kind === 'question' ? body.kind : 'permission';
        const alert = aiAlertManager.triggerTestAlert(kind);
        return jsonResp(res, 200, { ok: true, alert, state: aiAlertManager.getState() });
      }

      // Settings & PIN (Persisted to config.json & synced live to all PC/Phone clients!)
      if (pathname === '/api/settings' && req.method === 'POST') {
        const body = await readBody(req);
        const isLocalPc = isStrictLocalPcRequest(req);
        if ((body.pin || body.regenerateToken || typeof body.startWithWindows === 'boolean') && !isLocalPc) {
          return jsonResp(res, 403, { error: 'Security & Windows startup settings can only be changed from your Desktop PC' });
        }
        const patch = {};
        if (body.pin && /^\d{6,8}$/.test(String(body.pin))) patch.pin = String(body.pin);
        if (body.language === 'ar' || body.language === 'en') patch.language = body.language;
        if (typeof body.showAntigravity === 'boolean') patch.showAntigravity = body.showAntigravity;
        if (typeof body.aiNotifyEnabled === 'boolean') patch.aiNotifyEnabled = body.aiNotifyEnabled;
        if (typeof body.aiNotifyDone === 'boolean') patch.aiNotifyDone = body.aiNotifyDone;
        if (typeof body.aiNotifyPrompts === 'boolean') patch.aiNotifyPrompts = body.aiNotifyPrompts;
        if (typeof body.ecoMode === 'boolean') patch.ecoMode = body.ecoMode;
        if (typeof body.darkMode === 'boolean') patch.darkMode = body.darkMode;
        if (typeof body.firstRunDiscordDone === 'boolean') patch.firstRunDiscordDone = body.firstRunDiscordDone;
        if (typeof body.autoStartTunnel === 'boolean') patch.autoStartTunnel = body.autoStartTunnel;
        if (body.regenerateToken) patch.token = crypto.randomBytes(32).toString('base64url');
        let startupRes = null;
        if (typeof body.startWithWindows === 'boolean' && winBridge.ready) {
          startupRes = await winBridge.setStartup(body.startWithWindows, join(APP_DIR, 'Knit.exe')).catch((e) => ({ ok: false, error: e?.message || 'Failed' }));
          if (startupRes && typeof startupRes.enabled === 'boolean') {
            cachedStartWithWindows = startupRes.enabled;
          }
        }
        saveConfig(patch);
        if (body.regenerateToken) {
          // Immediately disconnect any previously paired remote WebSocket sessions!
          for (const [sock, m] of clients) {
            if (!m.isLocal) {
              try { sock.close(1008, 'Token rotated'); } catch {}
            }
          }
        }
        const settings = getPublicSettings();
        broadcastJson({ type: 'settings_state', settings });
        const extraHdrs = body.regenerateToken ? { 'Set-Cookie': buildAuthCookie(req) } : null;
        return jsonResp(res, 200, {
          ok: startupRes ? !!startupRes.ok : true,
          error: startupRes?.error || undefined,
          settings,
          startup: startupRes,
          connection: await getConnectionInfo(isLocalPc),
        }, extraHdrs);
      }

      // Approve or Deny a pending 1-Tap LAN Phone Pairing request (strictly local PC only!)
      if (pathname === '/api/pair/decide' && req.method === 'POST') {
        if (!isStrictLocalPcRequest(req)) return jsonResp(res, 403, { error: 'Local PC only' });
        const body = await readBody(req);
        const reqId = String(body.reqId || '');
        const approve = !!body.approve;
        const entry = pendingPairReqs.get(reqId);
        if (!entry) return jsonResp(res, 404, { ok: false, error: 'Pairing request expired' });
        entry.status = approve ? 'approved' : 'denied';
        if (!approve) {
          deniedPairIps.set(entry.ip, Date.now() + 5 * 60 * 1000);
        }
        broadcastJson({ type: 'pair_resolved', reqId, approved: approve }, (m) => m.isLocal);
        return jsonResp(res, 200, { ok: true, approved: approve });
      }

      // Discord Settings & RPC
      if (pathname === '/api/discord/config' && req.method === 'POST') {
        const body = await readBody(req);
        const isLocalPc = isStrictLocalPcRequest(req);
        const wantsCredChange = (typeof body.clientId === 'string' && body.clientId.trim() !== (config.discord?.clientId || ''))
          || (typeof body.clientSecret === 'string' && body.clientSecret.trim().length > 0);
        if (wantsCredChange && !isLocalPc) {
          return jsonResp(res, 403, { error: 'Discord RPC credentials can only be updated from Desktop PC' });
        }
        const dPatch = {};
        if (body.keybinds && typeof body.keybinds === 'object') dPatch.keybinds = body.keybinds;
        if (isLocalPc && typeof body.clientId === 'string') dPatch.clientId = body.clientId.trim().slice(0, 64);
        if (isLocalPc && typeof body.clientSecret === 'string' && body.clientSecret.trim()) {
          dPatch.clientSecret = body.clientSecret.trim().slice(0, 128);
        }
        saveConfig({ discord: dPatch });
        if (dPatch.keybinds) discordCtrl.syncWatchKeys();
        return jsonResp(res, 200, { ok: true, discord: discordCtrl.getState(lastTelemetry?.discord) });
      }
      if (pathname === '/api/discord/keybinds/autodetect' && req.method === 'POST') {
        discordLdb.scanNow(false, true);
        const kb = discordLdb.getKeybinds();
        const found = !!(kb && (kb.mute || kb.deafen || kb.disconnect));
        if (found) discordCtrl.applyAutoDetectedKeybinds(kb, true);
        return jsonResp(res, 200, { ok: true, found, detected: kb || null, discord: discordCtrl.getState(lastTelemetry?.discord) });
      }
      if (pathname === '/api/discord/rpc/connect' && req.method === 'POST') {
        const body = await readBody(req);
        const r = await discordCtrl.connectRpc(!!body.forceAuth);
        return jsonResp(res, 200, { ...r, discord: discordCtrl.getState(lastTelemetry?.discord) });
      }
      if (pathname === '/api/discord/rpc/disconnect' && req.method === 'POST') {
        discordCtrl.disconnectRpc(true);
        return jsonResp(res, 200, { ok: true, discord: discordCtrl.getState(lastTelemetry?.discord) });
      }

      // Android endpoints
      if (pathname === '/api/android/devices') {
        const diag = await androidBridge.getDiagnostics(lastPhoneLanIp);
        if (isNativePhoneOnline()) {
          const nativeEntry = {
            serial: 'native:knit-wifi',
            state: 'device',
            model: nativePhoneClient.model || 'Android Phone',
            transport: 'wifi',
            ip: nativePhoneClient.ip || lastPhoneLanIp || '',
            nativeApp: true,
            accessibilityEnabled: !!nativePhoneClient.accessibilityEnabled,
            overlayGranted: !!nativePhoneClient.overlayGranted,
          };
          const adbDevs = Array.isArray(diag.devices) ? diag.devices : [];
          const nativeIp = nativePhoneClient.ip || lastPhoneLanIp || '';
          // Prioritize Full Control ADB devices FIRST; if THIS phone already has Full Control ready,
          // hide the redundant View-Only Screen View entry so each phone appears strictly ONCE!
          const matchingAdb = nativeIp
            ? adbDevs.filter((d) => d.state === 'device' && (d.ip === nativeIp || (d.serial && d.serial.startsWith(nativeIp + ':'))))
            : [];
          const otherReadyAdb = adbDevs.filter((d) => !matchingAdb.includes(d) && d.state === 'device');
          const otherAdb = adbDevs.filter((d) => !matchingAdb.includes(d) && d.state !== 'device');
          diag.devices = matchingAdb.length
            ? [...matchingAdb, ...otherReadyAdb, ...otherAdb]
            : [...otherReadyAdb, nativeEntry, ...otherAdb];
          diag.nativeAppConnected = true;
          const nativeStarting = !!(nativePhoneClient.screenStartingAt && (Date.now() - nativePhoneClient.screenStartingAt) < 20000);
          if (diag.status && (nativePhoneClient.screenStreaming || nativeStarting)) {
            diag.status = { ...diag.status, streaming: true, streamMode: 'native_wifi' };
          }
        }
        return jsonResp(res, 200, diag);
      }
      if (pathname === '/api/android/qr-pair') {
        const reset = urlObj.searchParams.get('reset') === '1';
        const sess = reset ? androidBridge.resetQrPairing() : androidBridge.getOrCreateQrPairing();
        const [qrDataUrl, qrSvg] = await Promise.all([
          makeQrPngDataUrl(sess.payload),
          makeQrSvg(sess.payload),
        ]);
        return jsonResp(res, 200, {
          qrDataUrl,
          qrSvg,
          state: sess.state,
          message: sess.message,
        });
      }
      if (pathname === '/api/android/wireless/enable' && req.method === 'POST') {
        const body = await readBody(req);
        const r = await androidBridge.enableWireless(body.serial);
        return jsonResp(res, 200, r);
      }
      if (pathname === '/api/android/wireless/pair' && req.method === 'POST') {
        const body = await readBody(req);
        const r = await androidBridge.pairWireless(body.ipPort, body.code);
        return jsonResp(res, 200, r);
      }
      if (pathname === '/api/android/wireless/connect' && req.method === 'POST') {
        const body = await readBody(req);
        const r = await androidBridge.connectWireless(body.ipPort);
        return jsonResp(res, 200, r);
      }
      if (pathname === '/api/android/usb-reverse' && req.method === 'POST') {
        const body = await readBody(req);
        const r = await androidBridge.setupUsbReverse(body.serial, HTTP_PORT);
        return jsonResp(res, 200, r);
      }
      if (pathname === '/api/android/stream/start' && req.method === 'POST') {
        const body = await readBody(req);
        const wantNative = body.serial === 'native:knit-wifi';
        const wantAudio = body.audio !== false;
        if (!wantNative) {
          try {
            const r = await androidBridge.startStream(body.serial, { ...body, audio: wantAudio, knownPhoneIp: lastPhoneLanIp });
            return jsonResp(res, 200, { ok: true, ...r });
          } catch (adbErr) {
            if (!isNativePhoneOnline()) throw adbErr;
          }
        }
        // Fallback or explicit Zero-USB Native Knit Android Screen Mirror (MediaProjection H.264 + Android 10+ Audio!)
        const mirrorTargetWs = getNativePhoneWs();
        if (!mirrorTargetWs) {
          throw new Error('Open Knit app on your phone (same Wi-Fi) or connect USB/ADB.');
        }
        nativePhoneClient.screenStartingAt = Date.now();
        sendJson(mirrorTargetWs, {
          type: 'native_screen_start',
          maxSize: Number(body.maxSize) || 1080,
          fps: Number(body.fps) || 30,
          audio: wantAudio,
        });
        return jsonResp(res, 200, {
          ok: true,
          mode: 'native_wifi',
          deviceName: nativePhoneClient.model || 'Knit Android',
          audioActive: wantAudio,
        });
      }
      if (pathname === '/api/android/stream/audio' && req.method === 'POST') {
        const body = await readBody(req);
        const enabled = !!body.enabled;
        let scrcpyRes = { ok: true, restarted: false, audioActive: false };
        if (androidBridge.streamMode === 'scrcpy') {
          scrcpyRes = await androidBridge.setStreamAudio(enabled).catch((e) => ({
            ok: false, error: e?.message || 'Audio switch failed', audioActive: false,
          }));
        }
        if (nativePhoneClient?.screenStreaming) {
          const targets = [nativePhoneClient.screenWs, nativePhoneClient.ws, nativePhoneClient.linkWs];
          for (const tws of targets) {
            if (tws && tws.readyState === 1) {
              sendJson(tws, { type: 'native_screen_audio', enabled });
            }
          }
        }
        return jsonResp(res, 200, { ok: true, enabled, ...scrcpyRes });
      }
      if (pathname === '/api/android/stream/stop' && req.method === 'POST') {
        await androidBridge.stopStream();
        if (nativePhoneClient) {
          nativePhoneClient.screenStreaming = false;
          nativePhoneClient.screenStartingAt = 0;
          if (nativePhoneClient.ws?.readyState === 1) {
            sendJson(nativePhoneClient.ws, { type: 'native_screen_stop' });
          }
          if (nativePhoneClient.linkWs?.readyState === 1) {
            sendJson(nativePhoneClient.linkWs, { type: 'native_screen_stop' });
          }
          if (nativePhoneClient.screenWs && nativePhoneClient.screenWs !== nativePhoneClient.ws && nativePhoneClient.screenWs.readyState === 1) {
            sendJson(nativePhoneClient.screenWs, { type: 'native_screen_stop' });
          }
        }
        lastAndroidConfigPkt = null;
        lastAndroidKeyPkt = null;
        broadcastJson({ type: 'android_stopped' });
        return jsonResp(res, 200, { ok: true });
      }
      if (pathname === '/api/android/popout' && req.method === 'POST') {
        const body = await readBody(req);
        const r = androidBridge.launchNativePopout(body.serial, {
          alwaysOnTop: !!body.alwaysOnTop,
          fullscreen: !!body.fullscreen,
        });
        return jsonResp(res, 200, r);
      }
      if (pathname === '/api/android/screenshot') {
        const serial = urlObj.searchParams.get('serial') || null;
        const hasNativePhone = isNativePhoneOnline();
        const targetPhoneIp = nativePhoneClient?.ip || lastPhoneLanIp || null;
        let png = null;
        try {
          png = await androidBridge.captureScreenshotPng(serial, targetPhoneIp, hasNativePhone);
        } catch {
          png = await captureFromActiveNativeMirror();
        }
        if (!png) {
          return jsonResp(res, 404, { error: 'No ADB device or active Phone Mirror stream available.' });
        }
        res.writeHead(200, {
          'Content-Type': 'image/png',
          'Cache-Control': 'no-store',
        });
        res.end(png);
        return;
      }
      if (pathname === '/api/android/screenshot/save-as' && req.method === 'POST') {
        const body = await readBody(req);
        let pngBuf = null;
        let fileExt = 'png';
        const dataUrl = String(body.dataUrl || '');
        const m = dataUrl.match(/^data:image\/(png|jpeg);base64,(.+)$/);
        if (m) {
          pngBuf = Buffer.from(m[2], 'base64');
          fileExt = m[1] === 'jpeg' ? 'jpg' : 'png';
        } else {
          const hasNativePhone = isNativePhoneOnline();
          const targetPhoneIp = nativePhoneClient?.ip || lastPhoneLanIp || null;
          const rawSerial = body.serial ? String(body.serial) : null;
          const explicitNative = rawSerial && rawSerial.startsWith('native:');

          // Tier 1: Real matching ADB device (USB or Wireless ADB — instant 1-click, 0 popups!)
          if (!explicitNative) {
            try {
              pngBuf = await androidBridge.captureScreenshotPng(rawSerial, targetPhoneIp, hasNativePhone);
            } catch {}
          }
          // Tier 2: Active native Wi-Fi Screen Mirror stream (decode fresh H.264 keyframe via FFmpeg — instant, 0 popups!)
          if (!pngBuf && nativePhoneClient?.screenStreaming) {
            pngBuf = await captureFromActiveNativeMirror();
          }
          // Tier 3: Zero-USB / Zero-ADB One-Shot MediaProjection capture on the connected Knit phone app!
          if (!pngBuf && hasNativePhone) {
            const shotRes = await requestNativePhoneScreenshot(28000);
            if (shotRes?.cancelled) {
              return jsonResp(res, 200, { ok: false, saved: false, cancelled: true });
            }
            const sm = String(shotRes?.dataUrl || '').match(/^data:image\/(png|jpeg);base64,(.+)$/);
            if (sm) {
              pngBuf = Buffer.from(sm[2], 'base64');
              fileExt = sm[1] === 'jpeg' ? 'jpg' : 'png';
            } else {
              return jsonResp(res, 400, { error: shotRes?.error || 'Could not capture phone screenshot.' });
            }
          }
          if (!pngBuf) {
            return jsonResp(res, 400, {
              error: 'No Android phone connected. Open Knit on your phone on the same Wi-Fi or enable Wireless Debugging.',
            });
          }
        }
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const fileName = `Knit_Phone_${stamp}.${fileExt}`;
        const dir = getKnitPicturesDir();
        const filePath = join(dir, fileName);
        writeFileSync(filePath, pngBuf);
        if (!existsSync(filePath) || statSync(filePath).size === 0) {
          return jsonResp(res, 500, { error: `Failed to verify saved screenshot in ${dir}` });
        }
        return jsonResp(res, 200, { ok: true, saved: true, filePath, dir, fileName });
      }
      if (pathname === '/api/system/open-pictures-knit' && req.method === 'POST') {
        if (!isStrictLocalPcRequest(req)) return jsonResp(res, 403, { error: 'Desktop PC only' });
        const dir = getKnitPicturesDir();
        if (process.platform === 'win32') {
          spawn('explorer.exe', [dir], { windowsHide: false, detached: true }).unref();
        }
        return jsonResp(res, 200, { ok: true, dir });
      }
      if (pathname === '/api/android/camera/start' && req.method === 'POST') {
        const body = await readBody(req);
        const r = androidBridge.launchNativeCamera(body);
        broadcastJson({ type: 'camera_state', data: getCameraStatePayload() });
        return jsonResp(res, 200, r);
      }
      if (pathname === '/api/android/camera/stop' && req.method === 'POST') {
        const r = androidBridge.stopNativeCamera();
        broadcastJson({ type: 'camera_state', data: getCameraStatePayload() });
        return jsonResp(res, 200, r);
      }
      if (pathname === '/api/camera/image' && req.method === 'POST') {
        const body = await readBody(req);
        const image = applyCameraImagePatch(body || {}, true);
        return jsonResp(res, 200, { ok: true, image });
      }
      if (pathname === '/api/android/direct-cam/start' && req.method === 'POST') {
        const body = await readBody(req);
        if (cameraPublisher) {
          cameraPublisher = null;
        }
        h264Vcam.setTransform(!!body.mirror, Number(body.rotate) || 0);
        const r = await androidBridge.startDirectCameraStream({ ...body, knownPhoneIp: lastPhoneLanIp });
        broadcastJson({ type: 'camera_state', data: getCameraStatePayload() });
        return jsonResp(res, 200, r);
      }
      if (pathname === '/api/android/direct-cam/handoff' && req.method === 'POST') {
        const body = await readBody(req);
        const r = await handoffBrowserCamToDirect(body);
        return jsonResp(res, 200, r);
      }
      if (pathname === '/api/android/direct-cam/stop' && req.method === 'POST') {
        const r = await androidBridge.stopDirectCameraStream();
        lastCamH264ConfigPkt = null;
        h264Vcam.stop();
        winBridge.stopVirtualCam();
        broadcastJson({ type: 'camera_state', data: getCameraStatePayload() });
        return jsonResp(res, 200, r);
      }

      // Remote Tunnel
      if (pathname === '/api/tunnel/start' && req.method === 'POST') {
        const st = await tunnelMgr.start();
        const qrSvg = st.publicUrl ? await makeQrSvg(`${st.publicUrl}/?token=${encodeURIComponent(config.token)}`) : '';
        return jsonResp(res, 200, { ...st, qrSvg });
      }
      if (pathname === '/api/tunnel/stop' && req.method === 'POST') {
        const st = tunnelMgr.stop();
        return jsonResp(res, 200, { ...st, qrSvg: '' });
      }

      // Virtual Webcam 1-click installer (strictly local PC only — triggers normal Windows UAC prompt)
      if (pathname === '/api/vcam/install' && req.method === 'POST') {
        if (!isStrictLocalPcRequest(req)) return jsonResp(res, 403, { error: 'Desktop PC only' });
        const batPath = join(APP_DIR, 'Install-VirtualCam.bat');
        spawn('cmd.exe', ['/c', 'start', '""', batPath], { windowsHide: false, detached: true }).unref();
        return jsonResp(res, 200, { ok: true, message: 'Launched Virtual Camera installer — approve Windows UAC prompt.' });
      }

      // Save camera snapshot to Pictures/Knit
      if (pathname === '/api/camera/save-snapshot' && req.method === 'POST') {
        const body = await readBody(req);
        const dataUrl = String(body.dataUrl || '');
        const m = dataUrl.match(/^data:image\/(jpeg|png);base64,(.+)$/);
        if (!m) return jsonResp(res, 400, { error: 'Invalid image data' });
        const dir = getKnitPicturesDir();
        const ext = m[1] === 'png' ? 'png' : 'jpg';
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const filePath = join(dir, `Knit_Cam_${stamp}.${ext}`);
        writeFileSync(filePath, Buffer.from(m[2], 'base64'));
        return jsonResp(res, 200, { ok: true, filePath, dir });
      }

      return jsonResp(res, 404, { error: 'Not found' });
    } catch (err) {
      const code = err?.statusCode === 413 ? 413 : 500;
      const msg = code === 413 ? 'Payload too large' : (err?.userSafe ? err.message : 'Request failed');
      return jsonResp(res, code, { error: msg });
    }
  }

  // Static files (in-memory embedded VFS when compiled in knit-engine.kbc, or PUBLIC_DIR in dev!)
  let decodedPath = pathname;
  try { decodedPath = decodeURIComponent(pathname); } catch { decodedPath = '/'; }
  const relPath = decodedPath === '/' ? '/index.html'
    : decodedPath === '/cam-view' ? '/cam-view.html'
    : decodedPath === '/phone-float' ? '/phone-float.html'
    : decodedPath;
  const vfs = globalThis.__KNIT_VFS__;
  if (vfs) {
    const cleanKey = relPath.replace(/\\/g, '/');
    const vfsKey = Object.prototype.hasOwnProperty.call(vfs, cleanKey) ? cleanKey : '/index.html';
    let entry = vfsCache.get(vfsKey);
    if (!entry) {
      const gz = Buffer.from(vfs[vfsKey], 'base64');
      entry = { raw: gunzipSync(gz), gz };
      vfsCache.set(vfsKey, entry);
    }
    const ext = extname(vfsKey).toLowerCase();
    const hdrs = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' || ext === '.js' || ext === '.css' ? 'no-cache, no-store, must-revalidate' : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self' ws: wss: http: https:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Referrer-Policy': 'no-referrer',
    };
    const qTok = urlObj.searchParams.get('token');
    if (ext === '.html' && qTok && timingSafeEqualStr(qTok, String(config.token || ''))) {
      hdrs['Set-Cookie'] = buildAuthCookie(req);
    }
    const acceptEnc = String(req.headers['accept-encoding'] || '');
    if (acceptEnc.includes('gzip') && VFS_COMPRESSIBLE_EXTS.has(ext)) {
      hdrs['Content-Encoding'] = 'gzip';
      hdrs['Vary'] = 'Accept-Encoding';
      res.writeHead(200, hdrs);
      res.end(entry.gz);
      return;
    }
    res.writeHead(200, hdrs);
    res.end(entry.raw);
    return;
  }
  const publicRoot = resolve(PUBLIC_DIR);
  let filePath = resolve(publicRoot, '.' + relPath);
  const isInsidePublic = isPathInsideDir(publicRoot, filePath);
  let validFile = false;
  if (isInsidePublic && existsSync(filePath)) {
    try { validFile = statSync(filePath).isFile(); } catch {}
  }
  if (!validFile) filePath = join(publicRoot, 'index.html');

  const ext = extname(filePath).toLowerCase();
  const hdrs = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' || ext === '.js' || ext === '.css' ? 'no-cache, no-store, must-revalidate' : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self' ws: wss: http: https:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Referrer-Policy': 'no-referrer',
  };
  // If browser arrived with a valid ?token= (e.g. Knit.exe startup, QR scan, or Tunnel link), upgrade it immediately to an HttpOnly SameSite=Strict session cookie!
  const qTok = urlObj.searchParams.get('token');
  if (ext === '.html' && qTok && timingSafeEqualStr(qTok, String(config.token || ''))) {
    hdrs['Set-Cookie'] = buildAuthCookie(req);
  }
  res.writeHead(200, hdrs);
  res.end(readFileSync(filePath));
}

let camHandoffBusy = false;
async function handoffBrowserCamToDirect(state = {}) {
  if (camHandoffBusy || androidBridge.directCamState?.running) {
    return { ok: true, alreadyRunning: true };
  }
  camHandoffBusy = true;
  try {
    cameraPublisher = null;
    lastCamH264ConfigPkt = null;
    // Brief settle so Android CameraService finishes releasing browser getUserMedia track!
    await new Promise((r) => setTimeout(r, 240));
    const size = state.resolution === '720p' ? '1280x720' : '1920x1080';
    const fps = Number(state.fps) >= 50 ? 60 : 30;
    const facing = state.facing === 'front' ? 'front' : 'back';
    const mirror = !!state.mirror;
    const rotate = Number(state.rotate) || 0;
    const torch = !!state.torch;
    h264Vcam.setTransform(mirror, rotate);
    const r = await androidBridge.startDirectCameraStream({
      facing,
      size,
      fps,
      torch,
      mirror,
      rotate,
      knownPhoneIp: lastPhoneLanIp,
    });
    broadcastJson({ type: 'camera_state', data: getCameraStatePayload() });
    return { ok: true, handedOff: true, ...r };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  } finally {
    camHandoffBusy = false;
  }
}

// ==================== WEBSOCKET HANDLER ====================
const wss = new WebSocketServer({ noServer: true, maxPayload: 24 * 1024 * 1024 });

function handleUpgrade(req, socket, head) {
  if (!isAllowedHost(req)) {
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    socket.destroy();
    return;
  }
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (urlObj.pathname !== '/ws') {
    socket.destroy();
    return;
  }
  if (!isAllowedOrigin(req)) {
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    socket.destroy();
    return;
  }
  if (!isAuthorizedReq(req, urlObj)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }
  if (clients.size >= 24) {
    socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit('connection', ws, req);
  });
}

wss.on('connection', async (ws, req) => {
  if (req) rememberRemoteIp(req);
  const clientId = crypto.randomBytes(6).toString('hex');
  const remoteAddr = req?.socket?.remoteAddress || '';
  const isLocal = isStrictLocalPcRequest(req);
  let wsRole = '';
  try {
    wsRole = new URL(req?.url || '/ws', 'http://localhost').searchParams.get('role') || '';
  } catch {}
  const isLinkRole = wsRole === 'link';
  const meta = {
    clientId,
    isLocal,
    isLinkService: isLinkRole,
    hidden: isLinkRole,
    subPcScreen: false,
    subPcAudio: false,
    subPhoneScreen: false,
    subPhoneAudio: false,
    isPhoneFloat: false,
    isCameraViewer: false,
    camWatchMode: 'h264',
    isCameraPublisher: false,
    camStoppedAt: 0,
    lastCamState: null,
  };
  clients.set(ws, meta);

  if (!isLinkRole) {
    // Send immediate bootstrap state (NEVER send PC PIN to non-local remote clients!)
    const conn = await getConnectionInfo(isLocal);
    const pendingPairs = isLocal
      ? [...pendingPairReqs.values()].filter((p) => p.status === 'pending' && p.expiresAt > Date.now()).map((p) => ({
          reqId: p.reqId, model: p.model, ip: p.ip, createdAt: p.createdAt,
        }))
      : [];
    sendJson(ws, {
      type: 'welcome',
      clientId,
      monitors: winBridge.monitors,
      connection: conn,
      android: androidBridge.getToolStatus(),
      camera: getCameraStatePayload(),
      audioTarget,
      settings: getPublicSettings(),
      aiAlerts: aiAlertManager.getState(),
      phoneBattery: getPhoneBatteryPayload(),
      pendingPairs,
      pendingFileTransfers: isLocal ? getPendingFileTransfersList() : [],
      activeFileTransfer: getLiveTransferPayload(),
      artKey: lastSentArtKey,
      art: cachedArtData,
    });

    // Trigger an immediate telemetry snapshot
    setTimeout(() => pollAndBroadcastTelemetry(), 60);
  }

  ws.on('message', async (raw, isBinary) => {
    if (isBinary) {
      const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
      if (buf.length > 100 && buf[0] === 0x04) {
        // JPEG fallback Live Camera -> feed BOTH Windows Virtual Webcam AND PC viewers
        winBridge.pushVirtualCamJpeg(buf.subarray(1));
        for (const [vWs, vMeta] of clients) {
          if (vWs === ws || vWs.readyState !== 1 || !vMeta.isCameraViewer) continue;
          if (vWs.bufferedAmount > 512 * 1024) continue;
          try { vWs.send(buf, { binary: true }); } catch {}
        }
      } else if (buf.length > 4 && buf[0] === 0x05) {
        // Hardware H.264 Live Camera (Native Android Camera2 Service OR Browser WebCodecs!) -> ffmpeg NV12 pipe -> Discord/Windows 11 + PC Viewer!
        // Self-healing guard: if valid H.264 camera frames are actively arriving on an open WS after a lens switch race,
        // automatically restore cameraPublisher so PC & Discord NEVER show OFFLINE while phone camera is still streaming!
        if (
          (!cameraPublisher || cameraPublisher.ws.readyState !== 1)
          && !androidBridge.directCamState?.running
          && (!meta.camStoppedAt || (Date.now() - meta.camStoppedAt) > 1800)
        ) {
          meta.isCameraPublisher = true;
          cameraPublisher = {
            ws,
            clientId,
            state: meta.lastCamState || { facing: 'back', resolution: '720p', fps: 30, autoRotate: 0, mirror: false, rotate: 0 },
          };
          h264Vcam.setTransform(
            !!cameraPublisher.state.mirror,
            ((Number(cameraPublisher.state.autoRotate || 0) + Number(cameraPublisher.state.rotate || 0)) % 360 + 360) % 360
          );
          broadcastJson({ type: 'camera_state', data: getCameraStatePayload() });
        }
        const flags = buf[1];
        if ((flags & 1) !== 0) lastCamH264ConfigPkt = buf;
        h264Vcam.pushPacket(flags, buf.subarray(2));
        for (const [vWs, vMeta] of clients) {
          if (vWs === ws || vWs.readyState !== 1 || !vMeta.isCameraViewer || vMeta.camWatchMode === 'mjpeg') continue;
          if (vWs.bufferedAmount > 4 * 1024 * 1024 && (flags & 1) === 0) continue;
          try { vWs.send(buf, { binary: true }); } catch {}
        }
      } else if (buf.length > 4 && buf[0] === 0x06) {
        // Zero-USB Native Android Screen Mirror H.264 (MediaProjection -> forward as 0x02 to PC Phone Mirror canvas!)
        const flags = buf[1];
        const outPkt = Buffer.from(buf);
        outPkt[0] = 0x02;
        if ((flags & 1) !== 0 && ((flags & 2) === 0 || !lastAndroidConfigPkt)) lastAndroidConfigPkt = outPkt;
        if ((flags & 2) !== 0) {
          lastAndroidKeyPkt = outPkt;
          lastAndroidKeyAt = Date.now();
          while (pendingAndroidKeyWaiters.length) {
            const fn = pendingAndroidKeyWaiters.shift();
            try { fn(); } catch {}
          }
        }
        for (const [vWs, vMeta] of clients) {
          if (vWs === ws || vWs.readyState !== 1 || !vMeta.subPhoneScreen) continue;
          if (vWs.bufferedAmount > 4 * 1024 * 1024 && (flags & 1) === 0) continue;
          try { vWs.send(outPkt, { binary: true }); } catch {}
        }
      } else if (buf.length > 6 && buf[0] === 0x07) {
        // Zero-USB Native Android Screen Mirror Live Audio (AudioPlaybackCapture 48kHz Stereo PCM -> Single Active PC Window!)
        relayPhoneAudioPkt(buf, ws);
      }
      return;
    }
    let msg;
    try { msg = JSON.parse(raw.toString('utf8')); } catch { return; }

    try {
      switch (msg.type) {
        // ---- Subscriptions & Visibility ----
        case 'client_visibility':
          meta.hidden = !!msg.hidden;
          if (meta.hidden && (meta.subPcScreen || meta.subPcAudio)) {
            meta.subPcScreen = false;
            meta.subPcAudio = false;
            updatePcStreamDemand();
          }
          if (!meta.hidden) setTimeout(() => pollAndBroadcastTelemetry(), 60);
          break;
        case 'sub_pc_screen':
          meta.subPcScreen = !!msg.enabled;
          if (!meta.subPcScreen) meta.subPcAudio = false;
          if (msg.config) winBridge.configureStream(msg.config);
          updatePcStreamDemand(!!msg.enabled);
          break;
        case 'sub_pc_audio':
          meta.subPcAudio = !!msg.enabled;
          updatePcAudioDemand();
          break;
        case 'sub_phone_audio':
          if (msg.isFloat) meta.isPhoneFloat = true;
          meta.subPhoneAudio = !!msg.enabled;
          if (nativePhoneClient?.screenStreaming) {
            const want = hasPhoneAudioSubscriber();
            if (nativePhoneClient.screenWs?.readyState === 1) {
              sendJson(nativePhoneClient.screenWs, { type: 'native_screen_audio', enabled: want });
            }
          }
          break;
        case 'pc_stream_config':
          winBridge.configureStream(msg.config || {});
          break;
        case 'sub_phone_screen': {
          if (msg.isFloat) meta.isPhoneFloat = true;
          meta.subPhoneScreen = !!msg.enabled;
          syncMdnsScanDemand();
          if (meta.subPhoneScreen && androidBridge.streamMode === 'scrcpy') {
            sendJson(ws, {
              type: 'android_meta',
              data: {
                mode: 'scrcpy',
                deviceName: androidBridge.deviceName,
                width: androidBridge.videoWidth,
                height: androidBridge.videoHeight,
              },
            });
            if (lastAndroidConfigPkt) {
              try { ws.send(lastAndroidConfigPkt, { binary: true }); } catch {}
            }
            if (lastAndroidKeyPkt) {
              try { ws.send(lastAndroidKeyPkt, { binary: true }); } catch {}
            }
            androidBridge.requestResetVideo();
          } else if (meta.subPhoneScreen && nativePhoneClient?.screenStreaming) {
            sendJson(ws, {
              type: 'android_meta',
              data: {
                mode: 'native_wifi',
                deviceName: nativePhoneClient.model,
                width: nativePhoneClient.width || 720,
                height: nativePhoneClient.height || 1280,
              },
            });
            if (lastAndroidConfigPkt) {
              try { ws.send(lastAndroidConfigPkt, { binary: true }); } catch {}
            }
            if (lastAndroidKeyPkt) {
              try { ws.send(lastAndroidKeyPkt, { binary: true }); } catch {}
            }
            if (nativePhoneClient.screenWs?.readyState === 1) {
              sendJson(nativePhoneClient.screenWs, { type: 'requestKeyframe' });
            }
          }
          break;
        }
        case 'android_reset_video':
          androidBridge.requestResetVideo();
          if (nativePhoneClient?.screenWs?.readyState === 1) {
            sendJson(nativePhoneClient.screenWs, { type: 'requestKeyframe' });
          }
          break;

        // ---- PC Input (Phone -> PC) ----
        case 'pc_mouse_move':
          winBridge.mouseMove(msg.monitor || 0, msg.nx, msg.ny);
          break;
        case 'pc_mouse_rel':
          winBridge.mouseRel(Math.round(msg.dx || 0), Math.round(msg.dy || 0));
          break;
        case 'pc_mouse_btn':
          winBridge.mouseBtn(msg.btn || 'left', msg.action || 'click', msg.monitor || 0, msg.nx, msg.ny);
          break;
        case 'pc_mouse_scroll':
          winBridge.mouseScroll(Math.round(msg.dx || 0), Math.round(msg.dy || 0));
          break;
        case 'pc_key_combo':
          await winBridge.keyCombo(msg.combo || '');
          break;
        case 'pc_type_text': {
          const txt = String(msg.text || '');
          if (txt.includes('\n') || txt.includes('\r')) await winBridge.pasteText(txt);
          else await winBridge.typeText(txt);
          break;
        }
        case 'pc_paste_text':
          await winBridge.pasteText(String(msg.text || ''));
          break;

        // ---- Media & Volume (All PC vs Spotify Only Switch!) ----
        case 'audio_target_set': {
          audioTarget = msg.target === 'spotify' ? 'spotify' : 'all';
          broadcastJson({ type: 'audio_target_state', target: audioTarget });
          setTimeout(() => pollAndBroadcastTelemetry(), 40);
          break;
        }
        case 'volume_set': {
          const tgt = msg.target || audioTarget;
          const st = await winBridge.setVolume(Number(msg.volume), tgt);
          broadcastJson({ type: 'audio_state', data: st, target: tgt });
          break;
        }
        case 'volume_mute': {
          const tgt = msg.target || audioTarget;
          const st = await winBridge.setMute(typeof msg.muted === 'boolean' ? msg.muted : null, tgt);
          broadcastJson({ type: 'audio_state', data: st, target: tgt });
          break;
        }
        case 'media_ctrl':
          await winBridge.mediaControl(msg.action || 'play_pause', msg.target || audioTarget);
          setTimeout(() => pollAndBroadcastTelemetry(), 220);
          break;
        case 'media_seek':
          await winBridge.mediaSeek(Number(msg.positionSec) || 0, msg.target || audioTarget);
          setTimeout(() => pollAndBroadcastTelemetry(), 140);
          break;

        // ---- Discord ----
        case 'discord_action': {
          let r;
          if (msg.action === 'mute') r = await discordCtrl.toggleMute();
          else if (msg.action === 'deafen') r = await discordCtrl.toggleDeafen();
          else if (msg.action === 'disconnect') r = await discordCtrl.disconnectCall();
          sendJson(ws, { type: 'discord_ack', action: msg.action, result: r });
          break;
        }

        // ---- Antigravity Session Selection & AI Alert Interactive Responses ----
        case 'ag_select':
          lastAgConvSelection = msg.id || null;
          pollAndBroadcastTelemetry();
          break;
        case 'ai_alert_respond': {
          const result = await aiAlertManager.respondToAlert(String(msg.alertId || ''), {
            actionId: String(msg.actionId || ''),
            label: String(msg.label || ''),
            customReply: String(msg.customReply || ''),
            focusOnly: !!msg.focusOnly,
          });
          sendJson(ws, { type: 'ai_alert_ack', alertId: msg.alertId, ...result });
          break;
        }
        case 'ai_alert_dismiss':
          aiAlertManager.dismissAlert(String(msg.alertId || ''));
          break;

        case 'link_ping':
          sendJson(ws, { type: 'link_pong', ts: Date.now() });
          break;

        case 'phone_battery':
          if (typeof msg.level === 'number') {
            updatePhoneBattery(msg.level, !!msg.charging, msg.model || nativePhoneClient?.model || 'Phone', ws);
          }
          break;

        // ---- Live Bidirectional File Transfer Progress Sync & Remote Cancel ----
        case 'ft_progress_sync':
          if (msg.data && typeof msg.data === 'object') {
            broadcastLiveTransferFromClient(ws, msg.data);
          }
          break;

        case 'ft_cancel_remote': {
          for (const fn of [...activeTransferAbortFns]) {
            try { fn(); } catch {}
          }
          activeTransferAbortFns.clear();
          for (const upId of [...activeParallelUploads.keys()]) {
            cleanupParallelUploadSession(upId).catch(() => {});
          }
          serverTransferTrackers.clear();
          liveTransferState = null;
          if (liveTransferStaleTimer) { clearTimeout(liveTransferStaleTimer); liveTransferStaleTimer = null; }
          broadcastJson({ type: 'ft_cancel_active' }, (m) => !m.isLinkService);
          broadcastJson({ type: 'ft_live_progress', data: { active: false, phase: 'cancelled' } }, (m) => !m.isLinkService);
          break;
        }

        // ---- Native Android App Registration & Zero-USB Mirroring ----
        case 'native_phone_register': {
          const cleanIp = String(remoteAddr || '').replace(/^::ffff:/, '');
          if (cleanIp && cleanIp !== '127.0.0.1' && cleanIp !== '::1') {
            lastPhoneLanIp = cleanIp;
            androidBridge.setKnownPhoneIp(cleanIp);
            if (Date.now() - lastAdbPrewarmAt > 25000) {
              lastAdbPrewarmAt = Date.now();
              androidBridge.ensurePhoneAdbConnected(cleanIp, true).catch(() => {});
            }
          }
          const isLink = msg.role === 'link' || meta.isLinkService;
          const prev = nativePhoneClient || {};
          nativePhoneClient = {
            ws: isLink ? (prev.ws?.readyState === 1 ? prev.ws : null) : ws,
            linkWs: isLink ? ws : (prev.linkWs?.readyState === 1 ? prev.linkWs : null),
            screenWs: prev.screenWs?.readyState === 1 ? prev.screenWs : null,
            clientId: isLink ? (prev.clientId || clientId) : clientId,
            ip: cleanIp || prev.ip || lastPhoneLanIp || '',
            model: String(msg.model || prev.model || 'Android Phone'),
            accessibilityEnabled: !!msg.accessibilityEnabled,
            overlayGranted: typeof msg.overlayGranted === 'boolean' ? msg.overlayGranted : !!prev.overlayGranted,
            shotReady: typeof msg.shotReady === 'boolean' ? msg.shotReady : !!prev.shotReady,
            screenStreaming: !!prev.screenStreaming,
            width: prev.width || 0,
            height: prev.height || 0,
          };
          if (typeof msg.batteryLevel === 'number') {
            updatePhoneBattery(msg.batteryLevel, !!msg.batteryCharging, nativePhoneClient.model, ws);
          }
          broadcastJson({ type: 'android_devices_changed', data: { model: nativePhoneClient.model, nativeApp: true } });
          syncMdnsScanDemand();
          break;
        }
        case 'native_phone_meta': {
          const modelName = String(msg.model || nativePhoneClient?.model || 'Android Phone');
          const w = Number(msg.width) || 1080;
          const h = Number(msg.height) || 2400;
          if (!nativePhoneClient) {
            nativePhoneClient = {
              ws,
              linkWs: null,
              screenWs: ws,
              clientId,
              ip: String(remoteAddr || '').replace(/^::ffff:/, ''),
              model: modelName,
              accessibilityEnabled: false,
              overlayGranted: false,
              screenStreaming: true,
              width: w,
              height: h,
            };
          } else {
            nativePhoneClient.screenWs = ws;
            nativePhoneClient.screenStreaming = true;
            nativePhoneClient.screenStartingAt = 0;
            nativePhoneClient.width = w;
            nativePhoneClient.height = h;
          }
          lastAndroidConfigPkt = null;
          lastAndroidKeyPkt = null;
          lastAndroidKeyAt = 0;
          broadcastJson({
            type: 'android_meta',
            data: {
              mode: 'native_wifi',
              deviceName: nativePhoneClient.model,
              width: nativePhoneClient.width,
              height: nativePhoneClient.height,
            },
          }, (m) => m.subPhoneScreen);
          break;
        }
        case 'native_phone_stopped':
          if (nativePhoneClient && (nativePhoneClient.ws === ws || nativePhoneClient.screenWs === ws)) {
            nativePhoneClient.screenStreaming = false;
            nativePhoneClient.screenWs = null;
            lastAndroidConfigPkt = null;
            lastAndroidKeyPkt = null;
            lastAndroidKeyAt = 0;
            broadcastJson({ type: 'android_stopped' });
          }
          break;

        // ---- Android Control (PC -> Phone: ADB/scrcpy OR Zero-USB Native Android Accessibility!) ----
        case 'android_touch':
          if (androidBridge.streamMode === 'scrcpy') {
            androidBridge.injectTouch(msg.action, msg.nx, msg.ny);
          } else if (nativePhoneClient?.ws?.readyState === 1) {
            sendJson(nativePhoneClient.ws, { type: 'native_touch', action: msg.action, nx: msg.nx, ny: msg.ny });
          } else {
            androidBridge.injectTouch(msg.action, msg.nx, msg.ny);
          }
          break;
        case 'android_scroll':
          if (androidBridge.streamMode === 'scrcpy') {
            androidBridge.injectScroll(msg.nx, msg.ny, msg.hx || 0, msg.vy || 0);
          } else if (nativePhoneClient?.ws?.readyState === 1) {
            sendJson(nativePhoneClient.ws, { type: 'native_scroll', nx: msg.nx, ny: msg.ny, hx: msg.hx || 0, vy: msg.vy || 0 });
          } else {
            androidBridge.injectScroll(msg.nx, msg.ny, msg.hx || 0, msg.vy || 0);
          }
          break;
        case 'android_key':
          if (androidBridge.streamMode === 'scrcpy') {
            androidBridge.injectKeycode(Number(msg.keycode), Number(msg.metaState || 0));
          } else if (nativePhoneClient?.ws?.readyState === 1) {
            sendJson(nativePhoneClient.ws, { type: 'native_key', keycode: Number(msg.keycode) });
          } else {
            androidBridge.injectKeycode(Number(msg.keycode), Number(msg.metaState || 0));
          }
          break;
        case 'android_enter':
          if (androidBridge.streamMode !== 'scrcpy' && nativePhoneClient?.ws?.readyState === 1) {
            sendJson(nativePhoneClient.ws, { type: 'native_enter' });
          } else {
            androidBridge.sendChatEnter().catch(() => androidBridge.injectKeycode(66, 0));
          }
          break;
        case 'android_text':
          if (androidBridge.streamMode !== 'scrcpy' && nativePhoneClient?.ws?.readyState === 1) {
            sendJson(nativePhoneClient.ws, { type: 'native_text', text: String(msg.text || '') });
          } else {
            androidBridge.injectText(String(msg.text || ''));
          }
          break;
        case 'phone_clip_sync':
          if (typeof msg.imageBase64 === 'string' && msg.imageBase64.length > 32) {
            setCachedPhoneClipImage(msg.imageBase64, msg.mime || 'image/png');
          } else if (typeof msg.text === 'string' && msg.text.length > 0 && msg.text !== lastPushedToPhoneClip) {
            lastPhoneClipboard = msg.text;
          }
          break;
        case 'phone_clip_reply': {
          const fn = msg.reqId ? pendingPhoneClipReqs.get(msg.reqId) : null;
          const imgB64 = typeof msg.imageBase64 === 'string' ? msg.imageBase64 : '';
          const mime = typeof msg.mime === 'string' ? msg.mime : 'image/png';
          if (fn) fn(typeof msg.text === 'string' ? msg.text : '', !!msg.needsOverlay, imgB64, mime);
          if (imgB64.length > 32) {
            setCachedPhoneClipImage(imgB64, mime);
          } else if (typeof msg.text === 'string' && msg.text.length > 0 && msg.text !== lastPushedToPhoneClip) {
            lastPhoneClipboard = msg.text;
          }
          break;
        }
        case 'native_shot_ready':
          if (nativePhoneClient) {
            nativePhoneClient.shotReady = !!msg.ready;
          }
          break;
        case 'native_shot_reply': {
          const fn = msg.reqId ? pendingNativeShotReqs.get(msg.reqId) : null;
          if (fn) {
            fn({
              ok: !!msg.dataUrl,
              dataUrl: msg.dataUrl || '',
              cancelled: !!msg.cancelled,
              error: msg.error || '',
            });
          }
          break;
        }

        // ---- Live Phone Camera WebRTC Signaling ----
        case 'cam_publish_start':
          if (androidBridge.directCamState?.running) {
            await androidBridge.stopDirectCameraStream();
          }
          if (cameraPublisher && cameraPublisher.ws !== ws) {
            const oldPubMeta = clients.get(cameraPublisher.ws);
            if (oldPubMeta) oldPubMeta.isCameraPublisher = false;
          }
          meta.isCameraPublisher = true;
          meta.camStoppedAt = 0;
          lastCamH264ConfigPkt = null;
          cameraPublisher = { ws, clientId, state: { autoRotate: 0, ...(msg.state || {}) } };
          meta.lastCamState = { ...cameraPublisher.state };
          h264Vcam.setTransform(
            !!cameraPublisher.state.mirror,
            ((Number(cameraPublisher.state.autoRotate || 0) + Number(cameraPublisher.state.rotate || 0)) % 360 + 360) % 360
          );
          broadcastJson({ type: 'camera_state', data: getCameraStatePayload() });
          break;

        case 'cam_handoff_direct':
          meta.isCameraPublisher = false;
          handoffBrowserCamToDirect(msg.state || {}).catch(() => {});
          break;

        case 'cam_publish_state':
          if (cameraPublisher && (cameraPublisher.ws === ws || (nativePhoneClient && nativePhoneClient.ws === ws))) {
            const prevAutoRot = cameraPublisher.state?.autoRotate;
            const prevMirror = !!cameraPublisher.state?.mirror;
            const prevEffRot = ((Number(cameraPublisher.state?.autoRotate || 0) + Number(cameraPublisher.state?.rotate || 0)) % 360 + 360) % 360;
            cameraPublisher.state = { ...cameraPublisher.state, ...(msg.state || {}) };
            if (ws !== cameraPublisher.ws && typeof prevAutoRot === 'number') {
              cameraPublisher.state.autoRotate = prevAutoRot;
            }
            const pubMeta = clients.get(cameraPublisher.ws);
            if (pubMeta) pubMeta.lastCamState = { ...cameraPublisher.state };
            const nextMirror = !!cameraPublisher.state.mirror;
            const nextEffRot = ((Number(cameraPublisher.state.autoRotate || 0) + Number(cameraPublisher.state.rotate || 0)) % 360 + 360) % 360;
            if (nextMirror !== prevMirror || nextEffRot !== prevEffRot) {
              h264Vcam.setTransform(nextMirror, nextEffRot);
            }
            broadcastJson({ type: 'camera_state', data: getCameraStatePayload() });
          }
          break;

        case 'cam_remote_start': {
          let targetPhoneWs = getNativePhoneWs();
          if (!targetPhoneWs) {
            for (const [cWs, cMeta] of clients) {
              if (cWs !== ws && cWs.readyState === 1 && !cMeta.isLocal) {
                targetPhoneWs = cWs;
                break;
              }
            }
          }
          if (targetPhoneWs) {
            sendJson(targetPhoneWs, { type: 'cam_remote_start', config: msg.config || {} });
            sendJson(ws, { type: 'cam_remote_start_ack', ok: true });
          } else {
            sendJson(ws, { type: 'cam_remote_start_ack', ok: false });
          }
          break;
        }

        case 'cam_publish_stop':
          if (cameraPublisher && (cameraPublisher.ws === ws || (nativePhoneClient && nativePhoneClient.ws === ws))) {
            if (cameraPublisher.ws !== ws && cameraPublisher.ws.readyState === 1) {
              sendJson(cameraPublisher.ws, { type: 'cam_remote_ctrl', patch: { stop: true } });
            }
            const pubMeta = clients.get(cameraPublisher.ws);
            if (pubMeta) {
              pubMeta.isCameraPublisher = false;
              pubMeta.camStoppedAt = Date.now();
            }
            cameraPublisher = null;
            meta.isCameraPublisher = false;
            meta.camStoppedAt = Date.now();
            lastCamH264ConfigPkt = null;
            h264Vcam.stop();
            winBridge.stopVirtualCam();
            broadcastJson({ type: 'camera_state', data: getCameraStatePayload() });
          } else if (androidBridge.directCamState?.running) {
            await androidBridge.stopDirectCameraStream();
            lastCamH264ConfigPkt = null;
            h264Vcam.stop();
            winBridge.stopVirtualCam();
            broadcastJson({ type: 'camera_state', data: getCameraStatePayload() });
          }
          break;

        case 'cam_watch_start':
          meta.isCameraViewer = true;
          meta.camWatchMode = msg.mode === 'mjpeg' ? 'mjpeg' : 'h264';
          syncCameraMjpegDemand();
          if (meta.camWatchMode === 'h264' && lastCamH264ConfigPkt) {
            try { ws.send(lastCamH264ConfigPkt, { binary: true }); } catch {}
          }
          if (cameraPublisher && cameraPublisher.ws.readyState === 1) {
            sendJson(cameraPublisher.ws, { type: 'cam_remote_ctrl', patch: { requestKeyframe: true } });
          }
          break;

        case 'cam_watch_mode':
          meta.camWatchMode = msg.mode === 'mjpeg' ? 'mjpeg' : 'h264';
          syncCameraMjpegDemand();
          if (meta.isCameraViewer && meta.camWatchMode === 'h264' && lastCamH264ConfigPkt) {
            try { ws.send(lastCamH264ConfigPkt, { binary: true }); } catch {}
          }
          if (meta.isCameraViewer && cameraPublisher && cameraPublisher.ws.readyState === 1) {
            sendJson(cameraPublisher.ws, { type: 'cam_remote_ctrl', patch: { requestKeyframe: true } });
          }
          break;

        case 'cam_watch_stop':
          meta.isCameraViewer = false;
          meta.camWatchMode = 'h264';
          syncCameraMjpegDemand();
          break;

        case 'cam_rtc_signal': {
          // Relay offer/answer/ice between publisher and specific viewer
          const targetId = msg.targetId;
          for (const [tWs, tMeta] of clients) {
            if (tMeta.clientId === targetId && tWs.readyState === 1) {
              sendJson(tWs, {
                type: 'cam_rtc_signal',
                fromId: clientId,
                signal: msg.signal,
              });
              break;
            }
          }
          break;
        }

        case 'cam_image_set': {
          applyCameraImagePatch(msg.image || msg.patch || {}, !!msg.save);
          break;
        }
        case 'cam_remote_ctrl': {
          // Forward PC remote control command (stop, facing, torch, mirror, resolution, fps, zoom, rotate, snapshot)
          // Works seamlessly for BOTH Phone Browser Publisher AND Direct Hardware Camera!
          const patch = msg.patch || {};
          if (patch.stop) {
            if (cameraPublisher && cameraPublisher.ws.readyState === 1) {
              sendJson(cameraPublisher.ws, { type: 'cam_remote_ctrl', patch: { stop: true } });
            }
            if (cameraPublisher) {
              const pubMeta = clients.get(cameraPublisher.ws);
              if (pubMeta) {
                pubMeta.isCameraPublisher = false;
                pubMeta.camStoppedAt = Date.now();
              }
              cameraPublisher = null;
            }
            if (androidBridge.directCamState?.running) {
              await androidBridge.stopDirectCameraStream().catch(() => {});
            }
            androidBridge.stopNativeCamera();
            lastCamH264ConfigPkt = null;
            h264Vcam.stop();
            winBridge.stopVirtualCam();
            broadcastJson({ type: 'camera_state', data: getCameraStatePayload() });
            break;
          }
          if (androidBridge.directCamState?.running) {
            const cur = { ...androidBridge.directCamState };
            const needRestart = ('facing' in patch) || ('resolution' in patch) || ('fps' in patch) || ('torch' in patch);
            if ('mirror' in patch) cur.mirror = !!patch.mirror;
            if ('rotate' in patch) cur.rotate = Number(patch.rotate) || 0;
            if ('facing' in patch) cur.facing = patch.facing === 'front' ? 'front' : 'back';
            if ('resolution' in patch) cur.size = patch.resolution === '720p' ? '1280x720' : '1920x1080';
            if ('fps' in patch) cur.fps = Number(patch.fps) >= 50 ? 60 : 30;
            if ('torch' in patch) cur.torch = !!patch.torch;
            h264Vcam.setTransform(cur.mirror, cur.rotate);
            if (needRestart) {
              androidBridge.startDirectCameraStream({ ...cur, knownPhoneIp: lastPhoneLanIp }).then(() => {
                broadcastJson({ type: 'camera_state', data: getCameraStatePayload() });
              }).catch(() => {});
            } else {
              androidBridge.directCamState.mirror = cur.mirror;
              androidBridge.directCamState.rotate = cur.rotate;
              broadcastJson({ type: 'camera_state', data: getCameraStatePayload() });
            }
          } else if (cameraPublisher && cameraPublisher.ws.readyState === 1) {
            // Instant 0ms mirror/rotate update on PC & Virtual Camera BEFORE phone roundtrip!
            let instantUiSync = false;
            if ('mirror' in patch) {
              cameraPublisher.state.mirror = !!patch.mirror;
              instantUiSync = true;
            }
            if ('rotate' in patch) {
              cameraPublisher.state.rotate = ((Number(patch.rotate) || 0) % 360 + 360) % 360;
              instantUiSync = true;
            }
            if (instantUiSync) {
              const pubMeta = clients.get(cameraPublisher.ws);
              if (pubMeta) pubMeta.lastCamState = { ...cameraPublisher.state };
              const nextEffRot = ((Number(cameraPublisher.state.autoRotate || 0) + Number(cameraPublisher.state.rotate || 0)) % 360 + 360) % 360;
              h264Vcam.setTransform(!!cameraPublisher.state.mirror, nextEffRot);
              broadcastJson({ type: 'camera_state', data: getCameraStatePayload() });
            }
            sendJson(cameraPublisher.ws, {
              type: 'cam_remote_ctrl',
              fromId: clientId,
              patch,
            });
          }
          break;
        }

        case 'cam_snapshot_data':
          latestCameraSnapshot = msg.dataUrl || null;
          broadcastJson({ type: 'cam_snapshot_ready', dataUrl: latestCameraSnapshot }, (m) => m.isCameraViewer);
          // Auto-release large base64 snapshot string from Node heap after 30s
          const snapRef = latestCameraSnapshot;
          setTimeout(() => { if (latestCameraSnapshot === snapRef) latestCameraSnapshot = null; }, 30000);
          break;
      }
    } catch {}
  });

  ws.on('close', () => {
    const wasPublisher = cameraPublisher && cameraPublisher.ws === ws;
    const wasNativePhone = nativePhoneClient && nativePhoneClient.ws === ws;
    const wasNativeLink = nativePhoneClient && nativePhoneClient.linkWs === ws;
    const wasNativeScreen = nativePhoneClient && nativePhoneClient.screenWs === ws;
    clients.delete(ws);
    updatePcStreamDemand();
    syncCameraMjpegDemand();
    if (nativePhoneClient) {
      if (wasNativeScreen) {
        nativePhoneClient.screenStreaming = false;
        nativePhoneClient.screenWs = null;
        lastAndroidConfigPkt = null;
        lastAndroidKeyPkt = null;
        broadcastJson({ type: 'android_stopped' });
      }
      if (wasNativePhone) nativePhoneClient.ws = null;
      if (wasNativeLink) nativePhoneClient.linkWs = null;
      const anyAlive = (nativePhoneClient.ws?.readyState === 1)
        || (nativePhoneClient.linkWs?.readyState === 1)
        || (nativePhoneClient.screenWs?.readyState === 1);
      if (!anyAlive) {
        nativePhoneClient = null;
      }
    }
    if (phoneBatteryState.sourceWs === ws) {
      phoneBatteryState.sourceWs = null;
    }
    if (!isNativePhoneOnline() && !phoneBatteryState.sourceWs && phoneBatteryState.level !== null) {
      phoneBatteryState = { level: null, charging: false, model: '', sourceWs: null, updatedAt: 0 };
      broadcastJson({ type: 'phone_battery_state', data: getPhoneBatteryPayload() }, (m) => m.isLocal && !m.hidden);
    }
    syncMdnsScanDemand();
    if (wasPublisher) {
      cameraPublisher = null;
      lastCamH264ConfigPkt = null;
      h264Vcam.stop();
      winBridge.stopVirtualCam();
      broadcastJson({ type: 'camera_state', data: getCameraStatePayload() });
    }
  });
});

// ==================== START HTTP & HTTPS SERVERS ====================
const httpServer = http.createServer(handleHttp);
httpServer.requestTimeout = 0; // Never abort huge multi-GB local Wi-Fi file transfers after 5 minutes!
httpServer.headersTimeout = 60000;
httpServer.on('connection', (sock) => { try { sock.setNoDelay(true); } catch {} });
httpServer.on('upgrade', handleUpgrade);
httpServer.on('error', (err) => { console.error('[HTTP] Server error:', err?.message || err); });

let httpsServer = null;
const lanIpList = getLanIps().map((x) => x.address);
const tlsCreds = ensureLocalTlsCert(lanIpList);
if (tlsCreds) {
  localCertFingerprint = tlsCreds.fingerprint256 || '';
  httpsServer = https.createServer(tlsCreds, handleHttp);
  httpsServer.requestTimeout = 0;
  httpsServer.headersTimeout = 60000;
  httpsServer.on('connection', (sock) => { try { sock.setNoDelay(true); } catch {} });
  httpsServer.on('upgrade', handleUpgrade);
  httpsServer.on('error', (err) => {
    console.error('[HTTPS] Server error:', err?.message || err);
    httpsServer = null;
  });
}

// Broadcast ONLY discovery metadata (NEVER broadcast secret config.token or PIN over UDP!)
const lanDiscovery = new LanDiscovery(() => {
  const ips = getDiscoveryLanIps();
  return {
    host: os.hostname(),
    ip: ips[0] || '127.0.0.1',
    ips,
    httpPort: HTTP_PORT,
    httpsPort: httpsServer ? HTTPS_PORT : 0,
    certSha256: localCertFingerprint || '',
    requiresPairing: true,
  };
});

httpServer.listen(HTTP_PORT, '0.0.0.0', async () => {
  lanDiscovery.start();
  if (config.autoStartTunnel) {
    tunnelMgr.start().catch(() => {});
  }
  const info = await getConnectionInfo();
  const bannerTitle = `${APP_VERSION_UPPER} — LIVE & READY`;
  const bannerPadL = Math.max(2, Math.floor((54 - bannerTitle.length) / 2));
  const bannerLine = ' '.repeat(bannerPadL) + bannerTitle + ' '.repeat(Math.max(1, 54 - bannerPadL - bannerTitle.length));
  console.log('\n╔══════════════════════════════════════════════════════╗');
  console.log(`║${bannerLine}║`);
  console.log('╠══════════════════════════════════════════════════════╣');
  console.log(`║  PC Local   : http://localhost:${HTTP_PORT}                 ║`);
  console.log(`║  Phone LAN  : ${info.httpUrl.padEnd(39)}║`);
  if (info.httpsUrl) {
    console.log(`║  Wi-Fi Cam  : ${info.httpsUrl.padEnd(39)}║`);
  }
  console.log(`║  LAN Beacon : UDP 7779 (Zero-QR Auto-Connect!)       ║`);
  console.log(`║  PIN Code   : ${config.pin.padEnd(39)}║`);
  console.log('╚══════════════════════════════════════════════════════╝\n');
});

if (httpsServer) {
  httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {});
}

// Graceful shutdown
function shutdown() {
  for (const [, sess] of activeParallelUploads) {
    try { sess.aborted = true; sess.fh?.close?.(); } catch {}
    try { if (sess.partPath && existsSync(sess.partPath)) unlinkSync(sess.partPath); } catch {}
  }
  activeParallelUploads.clear();
  lanDiscovery.stop();
  tunnelMgr.stop();
  h264Vcam.stop();
  discordLdb.stop();
  androidBridge.close();
  discordCtrl.disconnectRpc();
  winBridge.close();
  try { httpServer.close(); } catch {}
  try { httpsServer?.close(); } catch {}
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
