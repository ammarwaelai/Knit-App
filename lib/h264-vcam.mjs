import { spawn } from 'node:child_process';
import net from 'node:net';
import { findBundledTool } from './app-paths.mjs';

const PIPE_PATH = '\\\\.\\pipe\\NexusHub_VCamNV12';
const FFMPEG_BIN = findBundledTool('ffmpeg.exe', 'ffmpeg/ffmpeg.exe') || 'ffmpeg';

/**
 * Ultra-low-latency Hardware H.264 -> 1920x1080 NV12 Virtual Camera Bridge
 * + Optional Zero-Freeze Universal FFmpeg MJPEG Preview Tee for any Windows laptop!
 */
export class H264VirtualCamBridge {
  constructor() {
    this.ff = null;
    this.previewFf = null;
    this.pipe = null;
    this.mirror = false;
    this.rotate = 0;
    this.image = { brightness: 0, contrast: 100, saturation: 100, vignette: 0 };
    this._configChunk = null;
    this._pipeConnecting = false;
    this._pipeBacklog = false;
    this._reloadTimer = null;
    this.mjpegPreviewEnabled = false;
    this.onMjpegFrame = null;
    this.onTransformChange = null;
    this.onRequestKeyframe = null;
  }

  _restartMainOnly() {
    if (!this.ff) return;
    const savedCfg = this._configChunk;
    this._stopMainFf();
    if (savedCfg) {
      this._configChunk = savedCfg;
      this._ensureStarted();
      this._writeFf(this.ff, savedCfg);
    }
    try { this.onRequestKeyframe?.(); } catch {}
  }

  _restartIfRunning() {
    if (!this.ff && !this.previewFf) return;
    const savedCfg = this._configChunk;
    const hadMain = !!this.ff;
    const hadPrev = !!this.previewFf;
    this._stopMainFf();
    this._stopPreviewFf();
    if (savedCfg) {
      this._configChunk = savedCfg;
      if (hadMain) {
        this._ensureStarted();
        this._writeFf(this.ff, savedCfg);
      }
      if (hadPrev || this.mjpegPreviewEnabled) {
        this._ensurePreviewStarted();
        this._writeFf(this.previewFf, savedCfg);
      }
    }
    try { this.onRequestKeyframe?.(); } catch {}
  }

  setMjpegPreview(enabled) {
    const next = !!enabled;
    if (next === this.mjpegPreviewEnabled) return;
    this.mjpegPreviewEnabled = next;
    if (!next) {
      this._stopPreviewFf();
    } else if (this._configChunk) {
      this._ensurePreviewStarted();
      this._writeFf(this.previewFf, this._configChunk);
    }
  }

  setTransform(mirror = false, rotate = 0) {
    const m = !!mirror;
    const r = ((Number(rotate) || 0) % 360 + 360) % 360;
    if (m === this.mirror && r === this.rotate) return;
    this.mirror = m;
    this.rotate = r;
    // ZERO-FREEZE: Never kill or restart FFmpeg on mirror/rotate!
    // WinBridge applies 0/90/180/270 rotation & horizontal mirror in <1ms multi-threaded C# per frame!
    try { this.onTransformChange?.(m, r); } catch {}
  }

  setImageAdjustments(adj = {}) {
    const clamp = (v, lo, hi, fb) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : fb;
    };
    const next = {
      brightness: clamp(adj.brightness, -100, 100, this.image.brightness),
      contrast: clamp(adj.contrast, 0, 200, this.image.contrast),
      saturation: clamp(adj.saturation, 0, 200, this.image.saturation),
      vignette: clamp(adj.vignette, 0, 100, this.image.vignette),
    };
    if (
      next.brightness === this.image.brightness
      && next.contrast === this.image.contrast
      && next.saturation === this.image.saturation
      && next.vignette === this.image.vignette
    ) return;
    this.image = next;
    if (this.ff) {
      clearTimeout(this._reloadTimer);
      this._reloadTimer = setTimeout(() => {
        this._reloadTimer = null;
        this._restartMainOnly();
      }, 170);
    }
  }

  pushPacket(flags, annexBBuffer) {
    if (!annexBBuffer || !annexBBuffer.length) return;
    const isCfg = (flags & 1) !== 0;
    const isKey = (flags & 2) !== 0;
    if (isCfg && !isKey) {
      const prevCfg = this._configChunk;
      this._configChunk = Buffer.from(annexBBuffer);
      // When phone switches Back <-> Front lens (or resolution), SPS/PPS parameters change.
      // Restart ffmpeg decoders cleanly (keeping Virtual Camera named pipe open!) so Discord/OBS never stalls!
      if (prevCfg && !prevCfg.equals(this._configChunk) && (this.ff || this.previewFf)) {
        this._restartIfRunning();
        return;
      }
    } else if (isCfg && !this._configChunk) {
      this._configChunk = Buffer.from(annexBBuffer);
    }

    if (!this.ff) {
      this._ensureStarted();
      if (!isCfg && this._configChunk) {
        this._writeFf(this.ff, this._configChunk);
      }
    }
    this._writeFf(this.ff, annexBBuffer);

    if (this.mjpegPreviewEnabled) {
      if (!this.previewFf) {
        this._ensurePreviewStarted();
        if (!isCfg && this._configChunk) {
          this._writeFf(this.previewFf, this._configChunk);
        }
      }
      this._writeFf(this.previewFf, annexBBuffer);
    }
  }

  _writeFf(proc, buf) {
    if (!proc || !proc.stdin || proc.stdin.destroyed || !proc.stdin.writable) return;
    if (proc.stdin.writableLength > 512 * 1024) return;
    try { proc.stdin.write(buf); } catch {}
  }

  _connectPipe() {
    if (this.pipe || this._pipeConnecting) return;
    this._pipeConnecting = true;
    const sock = net.createConnection({ path: PIPE_PATH, writableHighWaterMark: 8 * 1024 * 1024 });
    sock.once('connect', () => {
      this._pipeConnecting = false;
      this.pipe = sock;
      this._pipeBacklog = false;
    });
    sock.on('drain', () => { this._pipeBacklog = false; });
    sock.on('error', () => {
      this._pipeConnecting = false;
      if (this.pipe === sock) this.pipe = null;
      try { sock.destroy(); } catch {}
    });
    sock.on('close', () => {
      this._pipeConnecting = false;
      if (this.pipe === sock) this.pipe = null;
    });
  }

  _buildVf() {
    // Mirror & Rotation are applied in real-time (<1ms) inside WinBridge.exe with ZERO FFmpeg restarts!
    const filters = [
      'scale=1920:1080:force_original_aspect_ratio=decrease:flags=fast_bilinear',
      'pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black',
    ];

    const { brightness, contrast, saturation, vignette } = this.image;
    if (brightness !== 0 || contrast !== 100 || saturation !== 100) {
      const bVal = ((brightness / 100) * 0.42).toFixed(3);
      const cVal = (contrast / 100).toFixed(3);
      const sVal = (saturation / 100).toFixed(3);
      filters.push(`eq=brightness=${bVal}:contrast=${cVal}:saturation=${sVal}`);
    }
    if (vignette > 0) {
      const angle = ((vignette / 100) * (Math.PI / 2.25)).toFixed(3);
      filters.push(`vignette=angle=${angle}:eval=init`);
    }
    filters.push('format=nv12');
    return filters.join(',');
  }

  _ensureStarted() {
    if (this.ff) return;
    this._connectPipe();
    const args = [
      '-hide_banner', '-loglevel', 'error',
      '-threads', '2',
      '-fflags', '+nobuffer+discardcorrupt', '-flags', 'low_delay',
      '-probesize', '32', '-analyzeduration', '0', '-fpsprobesize', '0',
      '-f', 'h264', '-i', 'pipe:0',
      '-fps_mode', 'passthrough',
      '-vf', this._buildVf(),
      '-pix_fmt', 'nv12',
      '-f', 'rawvideo', 'pipe:1',
    ];
    const ff = spawn(FFMPEG_BIN, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    this.ff = ff;

    const FRAME_SIZE = 1920 * 1080 * 3 / 2;
    const frameBuf = Buffer.allocUnsafe(FRAME_SIZE);
    let fill = 0;

    ff.stdout.on('data', (chunk) => {
      let pos = 0;
      while (pos < chunk.length) {
        const take = Math.min(FRAME_SIZE - fill, chunk.length - pos);
        chunk.copy(frameBuf, fill, pos, pos + take);
        fill += take;
        pos += take;
        if (fill === FRAME_SIZE) {
          fill = 0;
          if (!this.pipe) {
            this._connectPipe();
            continue;
          }
          if (this.pipe.writable && this.pipe.writableLength < FRAME_SIZE * 2) {
            this.pipe.write(Buffer.from(frameBuf));
          }
        }
      }
    });

    ff.on('exit', () => { if (this.ff === ff) this.ff = null; });
    ff.on('error', () => { if (this.ff === ff) this.ff = null; });
    ff.stdin.on('error', () => {});
  }

  _ensurePreviewStarted() {
    if (this.previewFf) return;
    const args = [
      '-hide_banner', '-loglevel', 'error',
      '-threads', '2',
      '-fflags', '+nobuffer+discardcorrupt', '-flags', 'low_delay',
      '-probesize', '32', '-analyzeduration', '0', '-fpsprobesize', '0',
      '-f', 'h264', '-i', 'pipe:0',
      '-fps_mode', 'passthrough',
      '-vf', 'scale=960:-2:flags=fast_bilinear',
      '-f', 'image2pipe', '-vcodec', 'mjpeg', '-q:v', '6',
      'pipe:1',
    ];
    const ff = spawn(FFMPEG_BIN, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    this.previewFf = ff;

    let acc = Buffer.alloc(0);
    ff.stdout.on('data', (chunk) => {
      acc = acc.length ? Buffer.concat([acc, chunk]) : Buffer.from(chunk);
      if (acc.length > 2 * 1024 * 1024) { acc = Buffer.alloc(0); return; }
      while (true) {
        const start = acc.indexOf(Buffer.from([0xFF, 0xD8]));
        if (start < 0) { acc = Buffer.alloc(0); break; }
        const end = acc.indexOf(Buffer.from([0xFF, 0xD9]), start + 2);
        if (end < 0) {
          if (start > 0) acc = acc.subarray(start);
          break;
        }
        const frame = acc.subarray(start, end + 2);
        acc = acc.subarray(end + 2);
        if (this.onMjpegFrame) this.onMjpegFrame(frame);
      }
    });

    ff.on('exit', () => { if (this.previewFf === ff) this.previewFf = null; });
    ff.on('error', () => { if (this.previewFf === ff) this.previewFf = null; });
    ff.stdin.on('error', () => {});
  }

  _stopMainFf() {
    if (this.ff) {
      try { this.ff.stdin?.end(); } catch {}
      try { this.ff.kill(); } catch {}
      this.ff = null;
    }
  }

  _stopPreviewFf() {
    if (this.previewFf) {
      try { this.previewFf.stdin?.end(); } catch {}
      try { this.previewFf.kill(); } catch {}
      this.previewFf = null;
    }
  }

  stop() {
    if (this._reloadTimer) { clearTimeout(this._reloadTimer); this._reloadTimer = null; }
    this._configChunk = null;
    this._stopMainFf();
    this._stopPreviewFf();
    if (this.pipe) {
      try { this.pipe.destroy(); } catch {}
      this.pipe = null;
    }
    this._pipeConnecting = false;
    this._pipeBacklog = false;
  }
}
