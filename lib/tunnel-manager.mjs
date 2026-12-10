import { spawn, execFile, execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, createWriteStream, statSync, renameSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import https from 'node:https';
import { DATA_DIR, findBundledTool } from './app-paths.mjs';

const CF_DOWNLOAD_URL = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe';

function resolveCloudflaredPath() {
  // 1. Bundled inside Knit install dir (works on C:, D:, E:, any drive, 100% offline!)
  const bundled = findBundledTool('cloudflared.exe', 'cloudflared\\cloudflared.exe');
  if (bundled && existsSync(bundled)) return bundled;

  // 2. Previously auto-downloaded inside Knit DATA_DIR\tools
  const cached = join(DATA_DIR, 'tools', 'cloudflared.exe');
  if (existsSync(cached)) return cached;

  // 3. System-installed locations
  const candidates = [
    'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
    'C:\\Program Files\\cloudflared\\cloudflared.exe',
    process.env.LOCALAPPDATA ? `${process.env.LOCALAPPDATA}\\Microsoft\\WinGet\\Links\\cloudflared.exe` : '',
  ].filter(Boolean);
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }

  // 4. PATH lookup (Windows `where cloudflared`)
  try {
    const out = execFileSync('where', ['cloudflared'], { windowsHide: true, timeout: 2000, encoding: 'utf8' });
    const first = String(out || '').trim().split(/\r?\n/)[0]?.trim();
    if (first && existsSync(first)) return first;
  } catch {}

  return null;
}

const ALLOWED_CF_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

function isAllowedCfDownloadUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return ALLOWED_CF_HOSTS.has(h) || h.endsWith('.githubusercontent.com');
  } catch {
    return false;
  }
}

function downloadFileFollowRedirects(urlStr, destPath, maxRedirects = 6) {
  return new Promise((resolve, reject) => {
    const getUrl = (curUrl, depth) => {
      if (depth > maxRedirects) return reject(new Error('Too many redirects'));
      if (!isAllowedCfDownloadUrl(curUrl)) return reject(new Error('Blocked untrusted download host'));
      const req = https.get(curUrl, {
        headers: { 'User-Agent': 'Knit-Desktop/1.0' },
        timeout: 45000,
      }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const next = new URL(res.headers.location, curUrl).toString();
          if (!isAllowedCfDownloadUrl(next)) {
            return reject(new Error('Blocked redirect to untrusted host'));
          }
          return getUrl(next, depth + 1);
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        const tmpPath = `${destPath}.tmp`;
        const out = createWriteStream(tmpPath);
        res.pipe(out);
        out.on('finish', () => {
          out.close(() => {
            try {
              const st = statSync(tmpPath);
              if (st.size < 10 * 1024 * 1024) {
                try { unlinkSync(tmpPath); } catch {}
                return reject(new Error('Downloaded cloudflared binary incomplete'));
              }
              try { unlinkSync(destPath); } catch {}
              renameSync(tmpPath, destPath);
              resolve(destPath);
            } catch (err) {
              try { unlinkSync(tmpPath); } catch {}
              reject(err);
            }
          });
        });
        out.on('error', (err) => {
          try { unlinkSync(tmpPath); } catch {}
          reject(err);
        });
      });
      req.on('timeout', () => { req.destroy(new Error('Download timeout')); });
      req.on('error', reject);
    };
    getUrl(urlStr, 0);
  });
}

export class TunnelManager extends EventEmitter {
  constructor(port = 7777) {
    super();
    this.port = port;
    this.cfPath = resolveCloudflaredPath();
    this._downloading = null;
    this.proc = null;
    this.publicUrl = null;
    this.status = 'stopped'; // stopped | starting | running | error
    this.error = '';
    this.tailscaleIp = null;
    this.detectTailscale();
  }

  detectTailscale() {
    execFile('tailscale', ['ip', '-4'], { windowsHide: true, timeout: 2500 }, (err, stdout) => {
      if (!err && stdout) {
        const ip = stdout.trim().split(/\r?\n/)[0];
        if (ip && /^\d+\.\d+\.\d+\.\d+$/.test(ip)) {
          this.tailscaleIp = ip;
          this.emit('update');
        }
      }
    });
  }

  getState() {
    if (!this.cfPath || !existsSync(this.cfPath)) {
      this.cfPath = resolveCloudflaredPath();
    }
    return {
      cloudflaredAvailable: !!(this.cfPath && existsSync(this.cfPath)),
      status: this.status,
      publicUrl: this.publicUrl,
      error: this.error,
      tailscaleIp: this.tailscaleIp,
      tailscaleUrl: this.tailscaleIp ? `http://${this.tailscaleIp}:${this.port}` : null,
    };
  }

  async _ensureCloudflared() {
    this.cfPath = resolveCloudflaredPath();
    if (this.cfPath && existsSync(this.cfPath)) return this.cfPath;

    if (!this._downloading) {
      const toolsDir = join(DATA_DIR, 'tools');
      mkdirSync(toolsDir, { recursive: true });
      const targetPath = join(toolsDir, 'cloudflared.exe');
      this._downloading = downloadFileFollowRedirects(CF_DOWNLOAD_URL, targetPath)
        .then((p) => {
          this.cfPath = p;
          return p;
        })
        .finally(() => {
          this._downloading = null;
        });
    }
    return this._downloading;
  }

  async start() {
    if (this.proc && !this.proc.killed) return this.getState();

    this.status = 'starting';
    this.publicUrl = null;
    this.error = '';
    this.emit('update');

    try {
      await this._ensureCloudflared();
    } catch (dlErr) {
      this.status = 'error';
      this.error = `Could not download cloudflared.exe (${dlErr?.message || 'check internet'})`;
      this.emit('update');
      return this.getState();
    }

    if (!this.cfPath || !existsSync(this.cfPath)) {
      this.status = 'error';
      this.error = 'cloudflared.exe not found';
      this.emit('update');
      return this.getState();
    }

    return new Promise((resolve) => {
      let resolved = false;
      const done = () => {
        if (!resolved) { resolved = true; resolve(this.getState()); }
      };

      this.proc = spawn(this.cfPath, ['tunnel', '--url', `http://127.0.0.1:${this.port}`, '--no-autoupdate'], {
        windowsHide: true,
      });

      const handleLog = (chunk) => {
        const text = chunk.toString('utf8');
        const m = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
        if (m) {
          this.publicUrl = m[0];
          this.status = 'running';
          this.error = '';
          this.emit('update');
          done();
        }
      };

      this.proc.stdout.on('data', handleLog);
      this.proc.stderr.on('data', handleLog);
      this.proc.on('exit', (code) => {
        this.proc = null;
        if (this.status !== 'stopped') {
          this.status = code === 0 ? 'stopped' : 'error';
          if (code !== 0 && !this.error) this.error = `Tunnel exited (${code})`;
        }
        this.publicUrl = null;
        this.emit('update');
        done();
      });
      this.proc.on('error', (err) => {
        this.status = 'error';
        this.error = err.message;
        this.emit('update');
        done();
      });

      setTimeout(done, 12000);
    });
  }

  stop() {
    this.status = 'stopped';
    this.publicUrl = null;
    this.error = '';
    if (this.proc) {
      try { this.proc.kill(); } catch {}
      this.proc = null;
    }
    this.emit('update');
    return this.getState();
  }
}
