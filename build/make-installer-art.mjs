import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const APP_DIR = 'C:/Users/Admin/.gemini/antigravity/scratch/nexus-hub';
const SVG_PATH = path.join(APP_DIR, 'public', 'icon.svg');
const OUT_DIR = path.join(APP_DIR, 'build', 'assets');
const BRAVE = 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe';
const CDP_PORT = 9308;
const USER_DATA = path.join('C:/Users/Admin/.gemini/antigravity/brain/334843a7-c36e-474f-81e5-9a802b167dde/scratch', 'brave-art-gen');

fs.mkdirSync(OUT_DIR, { recursive: true });
const svgB64 = Buffer.from(fs.readFileSync(SVG_PATH, 'utf8'), 'utf8').toString('base64');

const brave = spawn(BRAVE, [
  '--headless=new', '--disable-gpu-sandbox',
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${USER_DATA}`,
  '--window-size=1200,800',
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

// 1. Welcome / Finish Left Sidebar Banner (328x628 HiDPI = 2x of 164x314)
const bannerB64 = await evalJs(`(async () => {
  const W = 328, H = 628;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  // Deep obsidian night sky
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#090708');
  bg.addColorStop(0.45, '#130b0d');
  bg.addColorStop(1, '#0b0809');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Soft crimson atmosphere behind emblem
  const aura = ctx.createRadialGradient(W * 0.5, H * 0.30, 12, W * 0.5, H * 0.30, 185);
  aura.addColorStop(0, 'rgba(218, 38, 48, 0.34)');
  aura.addColorStop(0.5, 'rgba(165, 22, 32, 0.12)');
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, W, H);

  // Rising Sumi-e Crimson Moon + Enso ink ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(W * 0.5, H * 0.30, 78, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(245, 236, 220, 0.10)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W * 0.5, H * 0.30, 88, 0.4, Math.PI * 1.78);
  ctx.strokeStyle = 'rgba(218, 38, 48, 0.32)';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();

  // Bamboo stalks silhouette on left edge
  ctx.save();
  ctx.strokeStyle = 'rgba(245, 236, 220, 0.06)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(22, H); ctx.quadraticCurveTo(32, H * 0.6, 18, 120);
  ctx.moveTo(42, H); ctx.quadraticCurveTo(48, H * 0.7, 36, 260);
  ctx.stroke();
  ctx.restore();

  // Distant misty mountains + Torii Gate at bottom
  ctx.save();
  ctx.fillStyle = 'rgba(25, 16, 18, 0.92)';
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, H - 125);
  ctx.quadraticCurveTo(W * 0.28, H - 172, W * 0.56, H - 132);
  ctx.quadraticCurveTo(W * 0.82, H - 98, W, H - 145);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(14, 10, 11, 0.98)';
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, H - 82);
  ctx.quadraticCurveTo(W * 0.38, H - 115, W * 0.72, H - 84);
  ctx.quadraticCurveTo(W * 0.9, H - 68, W, H - 95);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();

  // Crimson Sumi-e Torii gate silhouette
  const tx = W * 0.74, ty = H - 148;
  ctx.strokeStyle = 'rgba(210, 38, 48, 0.72)';
  ctx.lineCap = 'round';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(tx - 42, ty); ctx.quadraticCurveTo(tx, ty + 8, tx + 42, ty);
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(tx - 32, ty + 14); ctx.lineTo(tx + 32, ty + 14);
  ctx.moveTo(tx - 21, ty + 4); ctx.lineTo(tx - 24, ty + 62);
  ctx.moveTo(tx + 21, ty + 4); ctx.lineTo(tx + 24, ty + 62);
  ctx.moveTo(tx, ty + 4); ctx.lineTo(tx, ty + 14);
  ctx.stroke();
  ctx.restore();

  // Glowing floating sakura petals / embers
  const petals = [
    [54, 108, 4.5, 0.7], [274, 92, 3.8, 0.6], [286, 210, 5.2, 0.8],
    [44, 295, 3.5, 0.55], [262, 345, 4.2, 0.65], [76, 420, 4.0, 0.5],
    [195, 468, 3.2, 0.7], [110, 145, 2.8, 0.45], [235, 160, 3.2, 0.6],
    [60, 520, 3.0, 0.4], [295, 440, 3.6, 0.65], [150, 500, 2.6, 0.5]
  ];
  for (const [px, py, r, a] of petals) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(px * 0.04);
    ctx.fillStyle = (px % 2 === 0) ? \`rgba(235, 62, 72, \${a})\` : \`rgba(250, 224, 215, \${a * 0.75})\`;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.4, r * 0.75, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Load crisp Knit SVG logo
  const img = new Image();
  img.src = 'data:image/svg+xml;base64,${svgB64}';
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
  const logoSize = 112;
  ctx.save();
  ctx.shadowColor = 'rgba(218, 38, 48, 0.45)';
  ctx.shadowBlur = 28;
  ctx.drawImage(img, (W - logoSize) / 2, H * 0.30 - logoSize / 2, logoSize, logoSize);
  ctx.restore();

  // Wordmark "Knit"
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F7F1E6';
  ctx.font = '800 40px "Segoe UI", sans-serif';
  ctx.fillText('Knit', W / 2, H * 0.30 + 108);

  // Crimson pill badge "1.0 BETA"
  const bw = 116, bh = 28, bx = (W - bw) / 2, by = H * 0.30 + 124;
  ctx.fillStyle = 'rgba(204, 34, 44, 0.24)';
  ctx.strokeStyle = 'rgba(232, 62, 72, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 14);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#FF8B94';
  ctx.font = '700 13px "Segoe UI", sans-serif';
  ctx.fillText('KNIT 1.0 BETA', W / 2, by + 19);

  // Subtitle
  ctx.fillStyle = 'rgba(225, 216, 204, 0.72)';
  ctx.font = '600 13px "Segoe UI", sans-serif';
  ctx.fillText('Smart PC ↔ Phone Control Suite', W / 2, by + 56);

  // Right vertical crimson hairline divider
  const divGrad = ctx.createLinearGradient(0, 0, 0, H);
  divGrad.addColorStop(0, 'rgba(204,34,44,0)');
  divGrad.addColorStop(0.5, 'rgba(204,34,44,0.45)');
  divGrad.addColorStop(1, 'rgba(204,34,44,0)');
  ctx.fillStyle = divGrad;
  ctx.fillRect(W - 2, 0, 2, H);

  // Bottom author credit
  ctx.fillStyle = 'rgba(215, 206, 195, 0.62)';
  ctx.font = '600 11.5px "Segoe UI", sans-serif';
  ctx.fillText('By Ammar Wael  •  Made In Egypt', W / 2, H - 24);

  return c.toDataURL('image/png').split(',')[1];
})()`);
fs.writeFileSync(path.join(OUT_DIR, 'wizard-banner.png'), Buffer.from(bannerB64, 'base64'));

// 2. Small Top-Right Header Badge (110x110 HiDPI = 2x of 55x55)
const smallB64 = await evalJs(`(async () => {
  const S = 110;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0E0A0B';
  ctx.fillRect(0, 0, S, S);
  const g = ctx.createRadialGradient(S/2, S/2, 8, S/2, S/2, 54);
  g.addColorStop(0, 'rgba(218,38,48,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const img = new Image();
  img.src = 'data:image/svg+xml;base64,${svgB64}';
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
  ctx.drawImage(img, 12, 12, S - 24, S - 24);
  return c.toDataURL('image/png').split(',')[1];
})()`);
fs.writeFileSync(path.join(OUT_DIR, 'wizard-small.png'), Buffer.from(smallB64, 'base64'));

// 3. Full Wizard Dark Sumi-e Page Background (1000x740)
const bgB64 = await evalJs(`(async () => {
  const W = 1000, H = 740;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  // Deep obsidian base (keeps text 100% readable)
  const base = ctx.createLinearGradient(0, 0, W, H);
  base.addColorStop(0, '#0D0A0B');
  base.addColorStop(0.55, '#120C0E');
  base.addColorStop(1, '#0B0809');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // Subtle crimson moon glow on right-top & bottom-right
  const glow1 = ctx.createRadialGradient(W * 0.86, H * 0.16, 15, W * 0.86, H * 0.16, 360);
  glow1.addColorStop(0, 'rgba(205, 34, 44, 0.16)');
  glow1.addColorStop(0.6, 'rgba(140, 20, 28, 0.05)');
  glow1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(W * 0.18, H * 0.88, 10, W * 0.18, H * 0.88, 300);
  glow2.addColorStop(0, 'rgba(205, 34, 44, 0.10)');
  glow2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // Subtle misty mountains along bottom
  ctx.fillStyle = 'rgba(24, 16, 18, 0.55)';
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, H - 110);
  ctx.quadraticCurveTo(W * 0.28, H - 185, W * 0.58, H - 120);
  ctx.quadraticCurveTo(W * 0.82, H - 70, W, H - 155);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();

  // Delicate Torii gate far bottom-right
  const tx = W - 115, ty = H - 135;
  ctx.strokeStyle = 'rgba(205, 36, 46, 0.30)';
  ctx.lineCap = 'round';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(tx - 54, ty); ctx.quadraticCurveTo(tx, ty + 10, tx + 54, ty);
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(tx - 40, ty + 18); ctx.lineTo(tx + 40, ty + 18);
  ctx.moveTo(tx - 26, ty + 5); ctx.lineTo(tx - 30, ty + 82);
  ctx.moveTo(tx + 26, ty + 5); ctx.lineTo(tx + 30, ty + 82);
  ctx.stroke();

  // Subtle floating sakura embers
  const pts = [
    [180, 90, 3.2], [740, 120, 4.0], [880, 290, 3.5], [640, 480, 2.8],
    [910, 520, 4.2], [430, 610, 3.0], [110, 540, 3.6], [810, 640, 3.2]
  ];
  for (const [px, py, r] of pts) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(px * 0.03);
    ctx.fillStyle = 'rgba(226, 56, 66, 0.32)';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.5, r * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return c.toDataURL('image/png').split(',')[1];
})()`);
fs.writeFileSync(path.join(OUT_DIR, 'wizard-bg.png'), Buffer.from(bgB64, 'base64'));

try { ws.close(); } catch {}
try { brave.kill(); } catch {}
console.log('Generated wizard-banner.png, wizard-small.png, wizard-bg.png in', OUT_DIR);
process.exit(0);
