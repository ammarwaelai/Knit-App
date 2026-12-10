import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const APP_DIR = 'C:/Users/Admin/.gemini/antigravity/scratch/nexus-hub';
const SVG_PATH = path.join(APP_DIR, 'public', 'icon.svg');
const OUT_WIN = path.join(APP_DIR, 'build', 'assets');
const OUT_RES = path.join(APP_DIR, 'android', 'app', 'src', 'main', 'res');
const BRAVE = 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe';
const CDP_PORT = 9305;
const USER_DATA = path.join('C:/Users/Admin/.gemini/antigravity/brain/334843a7-c36e-474f-81e5-9a802b167dde/scratch', 'brave-icon-gen');

fs.mkdirSync(OUT_WIN, { recursive: true });
const svgRaw = fs.readFileSync(SVG_PATH, 'utf8');
const svgB64 = Buffer.from(svgRaw, 'utf8').toString('base64');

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
  throw new Error('Timeout waiting for ' + url);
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

async function renderSvgPng(size, padFrac = 0, roundMask = false) {
  const b64 = await evalJs(`(async () => {
    const img = new Image();
    img.src = 'data:image/svg+xml;base64,${svgB64}';
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
    const c = document.createElement('canvas');
    c.width = ${size}; c.height = ${size};
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, ${size}, ${size});
    if (${roundMask}) {
      ctx.beginPath();
      ctx.arc(${size}/2, ${size}/2, ${size}/2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
    }
    const pad = Math.round(${size} * ${padFrac});
    ctx.drawImage(img, pad, pad, ${size} - pad * 2, ${size} - pad * 2);
    return c.toDataURL('image/png').split(',')[1];
  })()`);
  return Buffer.from(b64, 'base64');
}

function packIco(images) {
  // Modern PNG-in-ICO container (supported natively by Windows Vista/7/8/10/11 & Inno Setup & csc /win32icon!)
  const count = images.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // ICON
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;
  for (const { size, png } of images) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    dirEntries.push(e);
    offset += png.length;
  }
  return Buffer.concat([header, ...dirEntries, ...images.map((x) => x.png)]);
}

try {
  await cdp('Runtime.enable');

  // 1. Multi-resolution Windows ICO (16, 24, 32, 48, 64, 128, 256)
  const winSizes = [16, 24, 32, 48, 64, 128, 256];
  const winImgs = [];
  for (const s of winSizes) {
    winImgs.push({ size: s, png: await renderSvgPng(s, 0, false) });
  }
  const icoBuf = packIco(winImgs);
  fs.writeFileSync(path.join(OUT_WIN, 'knit.ico'), icoBuf);
  // Also save 256px PNG & 512px PNG for installer wizard banner / preview
  fs.writeFileSync(path.join(OUT_WIN, 'knit-256.png'), winImgs.find((x) => x.size === 256).png);
  fs.writeFileSync(path.join(OUT_WIN, 'knit-512.png'), await renderSvgPng(512, 0, false));
  console.log('WIN_ICO_OK:', icoBuf.length, 'bytes');

  // 2. Android Launcher Icons (all densities + round + adaptive foreground!)
  const densities = [
    ['mipmap-mdpi', 48, 108],
    ['mipmap-hdpi', 72, 162],
    ['mipmap-xhdpi', 96, 216],
    ['mipmap-xxhdpi', 144, 324],
    ['mipmap-xxxhdpi', 192, 432],
  ];
  for (const [folder, legacySz, fgSz] of densities) {
    const dir = path.join(OUT_RES, folder);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'ic_launcher.png'), await renderSvgPng(legacySz, 0.04, false));
    fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), await renderSvgPng(legacySz, 0.04, true));
    // Adaptive foreground uses 20% inset so Android safe-zone mask NEVER crops the Knit K seal!
    fs.writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), await renderSvgPng(fgSz, 0.20, false));
  }
  // Small crisp monochrome/accent notification icon (drawable-xhdpi 48px)
  const drawDir = path.join(OUT_RES, 'drawable-xhdpi');
  fs.mkdirSync(drawDir, { recursive: true });
  fs.writeFileSync(path.join(drawDir, 'ic_stat_knit.png'), await renderSvgPng(48, 0.06, false));

  // Adaptive icon XML (mipmap-anydpi-v26)
  const anydpi = path.join(OUT_RES, 'mipmap-anydpi-v26');
  fs.mkdirSync(anydpi, { recursive: true });
  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_bg"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
  fs.writeFileSync(path.join(anydpi, 'ic_launcher.xml'), adaptiveXml);
  fs.writeFileSync(path.join(anydpi, 'ic_launcher_round.xml'), adaptiveXml);

  console.log('ANDROID_ICONS_OK');
} finally {
  ws.close();
  try { brave.kill(); } catch {}
  setTimeout(() => {
    try { fs.rmSync(USER_DATA, { recursive: true, force: true }); } catch {}
    process.exit(0);
  }, 400);
}
