import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const APP_DIR = 'C:/Users/Admin/.gemini/antigravity/scratch/nexus-hub';
const SVG_PATH = path.join(APP_DIR, 'public', 'icon.svg');
const OUT_WIN = path.join(APP_DIR, 'build', 'assets');
const PUBLIC_DIR = path.join(APP_DIR, 'public');
const BRAVE = 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe';
const CDP_PORT = 9311;
const USER_DATA = path.join('C:/Users/Admin/.gemini/antigravity/brain/334843a7-c36e-474f-81e5-9a802b167dde/scratch', 'brave-ico-gen');

fs.mkdirSync(OUT_WIN, { recursive: true });
const svgB64 = Buffer.from(fs.readFileSync(SVG_PATH, 'utf8'), 'utf8').toString('base64');

const brave = spawn(BRAVE, [
  '--headless=new', '--disable-gpu-sandbox',
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${USER_DATA}`,
  '--window-size=512,512',
  '--no-first-run', '--no-default-browser-check', 'about:blank',
], { stdio: 'ignore' });

async function waitForUrl(url, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url); if (r.ok) return true; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Timeout waiting for CDP');
}
await waitForUrl(`http://127.0.0.1:${CDP_PORT}/json/list`);
const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let seq = 1;
const pending = new Map();
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    if (m.error) rej(new Error(m.error.message)); else res(m.result);
  }
};
const cdp = (method, params = {}) => new Promise((res, rej) => {
  const id = seq++; pending.set(id, { res, rej });
  ws.send(JSON.stringify({ id, method, params }));
});
const evalJs = async (expression) => {
  const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' | ' + (r.exceptionDetails.exception?.description || ''));
  return r.result?.value;
};

// Render raw RGBA pixels + PNG directly from SVG at exact target size (high-quality vector rasterization)
async function renderSize(size) {
  const res = await evalJs(`(async () => {
    const img = new Image();
    img.src = 'data:image/svg+xml;base64,${svgB64}';
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
    const c = document.createElement('canvas');
    c.width = ${size}; c.height = ${size};
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, ${size}, ${size});
    ctx.drawImage(img, 0, 0, ${size}, ${size});
    const d = ctx.getImageData(0, 0, ${size}, ${size}).data;
    // Encode raw RGBA as base64 in chunks
    let bin = '';
    for (let i = 0; i < d.length; i += 8192) {
      bin += String.fromCharCode.apply(null, d.subarray(i, Math.min(i + 8192, d.length)));
    }
    return {
      rgbaB64: btoa(bin),
      pngB64: c.toDataURL('image/png').split(',')[1]
    };
  })()`);
  return {
    size,
    rgba: Buffer.from(res.rgbaB64, 'base64'),
    png: Buffer.from(res.pngB64, 'base64'),
  };
}

// Build true Microsoft Win32 32-bit BGRA BMP-DIB entry (BITMAPINFOHEADER + bottom-up BGRA + 1bpp AND mask)
function buildDibPayload(size, rgba) {
  const hdr = Buffer.alloc(40);
  hdr.writeUInt32LE(40, 0);          // biSize
  hdr.writeInt32LE(size, 4);         // biWidth
  hdr.writeInt32LE(size * 2, 8);     // biHeight (XOR + AND mask)
  hdr.writeUInt16LE(1, 12);          // biPlanes
  hdr.writeUInt16LE(32, 14);         // biBitCount (32-bit BGRA)
  hdr.writeUInt32LE(0, 16);          // biCompression = BI_RGB
  hdr.writeUInt32LE(size * size * 4, 20); // biSizeImage

  const xorBuf = Buffer.alloc(size * size * 4);
  const andStride = Math.ceil(size / 32) * 4;
  const andBuf = Buffer.alloc(andStride * size);

  for (let y = 0; y < size; y++) {
    const srcRow = (size - 1 - y) * size * 4; // BMP is bottom-up
    const dstRow = y * size * 4;
    const andRow = y * andStride;
    for (let x = 0; x < size; x++) {
      const si = srcRow + x * 4;
      const di = dstRow + x * 4;
      const r = rgba[si];
      const g = rgba[si + 1];
      const b = rgba[si + 2];
      const a = rgba[si + 3];
      xorBuf[di] = b;
      xorBuf[di + 1] = g;
      xorBuf[di + 2] = r;
      xorBuf[di + 3] = a;
      if (a < 16) {
        andBuf[andRow + (x >> 3)] |= (0x80 >> (x & 7));
      }
    }
  }
  return Buffer.concat([hdr, xorBuf, andBuf]);
}

function packWin32Ico(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // ICO
  header.writeUInt16LE(count, 4);

  const dir = [];
  let offset = 6 + count * 16;
  for (const { size, payload } of entries) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(payload.length, 8);
    e.writeUInt32LE(offset, 12);
    dir.push(e);
    offset += payload.length;
  }
  return Buffer.concat([header, ...dir, ...entries.map((x) => x.payload)]);
}

try {
  // All standard Windows 10/11 DPI sizes (100%, 125%, 150%, 175%, 200% + Explorer Jumbo!)
  const dibSizes = [16, 20, 24, 32, 40, 48, 64, 96];
  const pngSizes = [128, 256];
  const entries = [];

  for (const s of dibSizes) {
    const r = await renderSize(s);
    entries.push({ size: s, payload: buildDibPayload(s, r.rgba) });
  }
  for (const s of pngSizes) {
    const r = await renderSize(s);
    entries.push({ size: s, payload: r.png });
    if (s === 256) {
      fs.writeFileSync(path.join(OUT_WIN, 'knit-256.png'), r.png);
      fs.writeFileSync(path.join(PUBLIC_DIR, 'knit-icon.png'), r.png);
    }
  }
  const icoBuf = packWin32Ico(entries);
  fs.writeFileSync(path.join(OUT_WIN, 'knit.ico'), icoBuf);
  fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon.ico'), icoBuf);
  console.log(`WIN32_DIB_ICO_OK: ${entries.length} sizes (${icoBuf.length} bytes)`);
} finally {
  try { ws.close(); } catch {}
  try { brave.kill(); } catch {}
  setTimeout(() => {
    try { fs.rmSync(USER_DATA, { recursive: true, force: true }); } catch {}
    process.exit(0);
  }, 300);
}
