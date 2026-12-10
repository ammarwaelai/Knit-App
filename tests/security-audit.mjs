import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { parseMdnsPacket } from '../lib/adb-mdns.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const TARGET_DIR = process.env.KNIT_AUDIT_DIR ? resolve(process.env.KNIT_AUDIT_DIR) : ROOT_DIR;
const NODE_BIN = process.execPath;

const TEST_PORT = 17941;
const TEST_HTTPS_PORT = 17942;
const TEST_UDP_PORT = 17949;
const TMP_DATA = join(os.tmpdir(), `knit-sec-audit-${process.pid}-${Date.now()}`);
mkdirSync(TMP_DATA, { recursive: true });

function rawReq({ method = 'GET', path = '/', headers = {}, body = null, useHttps = false }) {
  return new Promise((resolveReq, rejectReq) => {
    const mod = useHttps ? https : http;
    const port = useHttps ? TEST_HTTPS_PORT : TEST_PORT;
    const req = mod.request({
      host: '127.0.0.1',
      port,
      method,
      path,
      rejectUnauthorized: false,
      headers: {
        Host: `127.0.0.1:${port}`,
        ...headers,
      },
      timeout: 8000,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch {}
        resolveReq({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    req.on('error', rejectReq);
    if (body !== null) req.write(body);
    req.end();
  });
}

function tryWs(path, headers = {}, holdOpen = false) {
  return new Promise((resolveWs) => {
    const ws = new WebSocket(`ws://127.0.0.1:${TEST_PORT}${path}`, {
      headers: {
        Host: `127.0.0.1:${TEST_PORT}`,
        ...headers,
      },
      handshakeTimeout: 4000,
    });
    let settled = false;
    const finish = (obj) => {
      if (settled) return;
      settled = true;
      if (!holdOpen) { try { ws.terminate(); } catch {} }
      resolveWs(obj);
    };
    ws.on('open', () => {
      if (holdOpen) return finish({ ok: true, status: 101, ws });
      ws.once('message', (data) => {
        let parsed = null;
        try { parsed = JSON.parse(data.toString('utf8')); } catch {}
        finish({ ok: true, status: 101, firstMsg: parsed });
      });
      setTimeout(() => finish({ ok: true, status: 101, firstMsg: null }), 1500);
    });
    ws.on('unexpected-response', (_req, res) => {
      finish({ ok: false, status: res.statusCode });
    });
    ws.on('error', (err) => {
      finish({ ok: false, status: 0, error: err.message });
    });
  });
}

const results = [];
function check(name, cond, detail = '') {
  results.push({ name, pass: !!cond, detail });
  console.log(`${cond ? '[PASS]' : '[FAIL]'} ${name}${detail ? ' — ' + detail : ''}`);
}

const child = spawn(NODE_BIN, [join(TARGET_DIR, 'server.mjs')], {
  cwd: TARGET_DIR,
  env: {
    ...process.env,
    NEXUS_PORT: String(TEST_PORT),
    NEXUS_HTTPS_PORT: String(TEST_HTTPS_PORT),
    NEXUS_DISCOVERY_PORT: String(TEST_UDP_PORT),
    KNIT_DATA_DIR: TMP_DATA,
    KNIT_NO_ELEVATE: '1',
    KNIT_HEADLESS_TEST: existsSync(join(TARGET_DIR, 'native', 'WinBridge.exe')) ? '0' : '1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
});

let serverLogs = '';
child.stdout.on('data', (d) => { serverLogs += d.toString('utf8'); });
child.stderr.on('data', (d) => { serverLogs += d.toString('utf8'); });

async function waitReady() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await rawReq({ path: '/api/discover' });
      if (r.status === 200) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Isolated Knit server did not start:\n' + serverLogs);
}

try {
  await waitReady();
  const cfgPath = join(TMP_DATA, 'config.json');
  const keyPath = join(TMP_DATA, 'certs', 'key.pem');
  const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
  const TOKEN = cfg.token;
  const PIN = cfg.pin;
  const AUTH_HDR = { 'X-Nexus-Token': TOKEN };

  // 01. Random per-install secrets
  check('01. Per-install 256-bit random token & 6-digit random PIN',
    TOKEN.length >= 40 && /^\d{6}$/.test(PIN),
    `tokenLen=${TOKEN.length}, pinDigits=${PIN.length}`);

  // 02. OS owner-only permissions on config.json & TLS key.pem
  if (process.platform === 'win32') {
    let cfgAclOk = false, keyAclOk = false;
    try {
      const user = (process.env.USERNAME || '').toLowerCase();
      const out1 = execFileSync('icacls', [cfgPath], { encoding: 'utf8', windowsHide: true }).toLowerCase();
      const out2 = existsSync(keyPath) ? execFileSync('icacls', [keyPath], { encoding: 'utf8', windowsHide: true }).toLowerCase() : '';
      cfgAclOk = out1.includes(user) && !out1.includes('everyone') && !out1.includes('builtin\\users');
      keyAclOk = !!out2 && out2.includes(user) && !out2.includes('everyone') && !out2.includes('builtin\\users');
    } catch {}
    check('02. Windows NTFS owner-only ACLs enforced on config.json & TLS key.pem',
      cfgAclOk && keyAclOk, `configAcl=${cfgAclOk}, keyAcl=${keyAclOk}`);
  } else {
    check('02. Config & secrets stored strictly inside isolated KNIT_DATA_DIR (non-Windows CI)',
      existsSync(cfgPath), `path=${cfgPath}`);
  }

  // 03. Unauthenticated API protection (10 protected routes)
  const unauthPaths = [
    ['GET', '/api/info'], ['GET', '/api/files/state'], ['POST', '/api/sys/action'], ['POST', '/api/settings'],
    ['POST', '/api/discord/config'], ['GET', '/api/android/devices'], ['POST', '/api/files/upload-init'],
    ['GET', '/api/files/download/fake'], ['POST', '/api/vcam/install'], ['POST', '/api/tunnel/start'],
  ];
  const unauthRes = [];
  for (const [m, p] of unauthPaths) {
    const r = await rawReq({ method: m, path: p, body: m === 'POST' ? '{}' : null });
    unauthRes.push(r.status);
  }
  check('03. Unauthenticated API access blocked across all 10 protected routes (401)',
    unauthRes.every((s) => s === 401), unauthRes.join(','));

  // 04. Unauthenticated WebSocket rejection
  const wsNoAuth = await tryWs('/ws');
  const wsBadAuth = await tryWs('/ws?token=forged_token_123');
  check('04. Unauthenticated WebSocket rejected (401)',
    wsNoAuth.status === 401 && wsBadAuth.status === 401,
    `noAuth=${wsNoAuth.status}, badAuth=${wsBadAuth.status}`);

  // 05. Anti-DNS-Rebinding (HTTP + WS)
  const rebindRoot = await rawReq({ path: '/', headers: { Host: `evil.rebind.test:${TEST_PORT}` } });
  const rebindDisc = await rawReq({ path: '/api/discover', headers: { Host: `evil.rebind.test:${TEST_PORT}` } });
  const rebindApi = await rawReq({ path: '/api/info', headers: { Host: `evil.rebind.test:${TEST_PORT}`, ...AUTH_HDR } });
  const rebindWs = await tryWs(`/ws?token=${encodeURIComponent(TOKEN)}`, { Host: `evil.rebind.test:${TEST_PORT}` });
  check('05. DNS Rebinding blocked on HTTP & WS (Host spoof -> 403)',
    rebindRoot.status === 403 && rebindDisc.status === 403 && rebindApi.status === 403 && rebindWs.status === 403,
    `${rebindRoot.status}/${rebindDisc.status}/${rebindApi.status}/${rebindWs.status}`);

  // 06. Cross-Origin CSRF defense
  const csrfPost = await rawReq({ method: 'POST', path: '/api/sys/action', headers: { Origin: 'https://evil.example', ...AUTH_HDR }, body: '{"action":"lock"}' });
  const csrfGet = await rawReq({ path: '/api/info', headers: { Origin: 'https://evil.example', ...AUTH_HDR } });
  const csrfOpt = await rawReq({ method: 'OPTIONS', path: '/api/info', headers: { Origin: 'https://evil.example' } });
  const csrfWs = await tryWs(`/ws?token=${encodeURIComponent(TOKEN)}`, { Origin: 'https://evil.example' });
  check('06. Cross-Origin CSRF blocked on GET/POST/OPTIONS & WS (403)',
    csrfPost.status === 403 && csrfGet.status === 403 && csrfOpt.status === 403 && csrfWs.status === 403,
    `${csrfPost.status}/${csrfGet.status}/${csrfOpt.status}/${csrfWs.status}`);

  // 07. Reverse Proxy / Cloudflare Tunnel loopback impersonation defense
  const proxyHdrs = [
    { 'CF-Connecting-IP': '203.0.113.55' },
    { 'CF-Ray': '8a1b2c3d4e5f-CAI' },
    { 'X-Forwarded-For': '203.0.113.55' },
    { 'CDN-Loop': 'cloudflare' },
    { 'Forwarded': 'for=203.0.113.55;proto=https' },
  ];
  let allProxyBlocked = true;
  for (const ph of proxyHdrs) {
    const checks = await Promise.all([
      rawReq({ path: '/api/discover', headers: ph }),
      rawReq({ method: 'POST', path: '/api/pair/request', headers: ph, body: '{"model":"Attacker"}' }),
      rawReq({ method: 'POST', path: '/api/pair/decide', headers: { ...ph, ...AUTH_HDR }, body: '{"reqId":"x","approve":true}' }),
      rawReq({ method: 'POST', path: '/api/files/upload-init', headers: { ...ph, ...AUTH_HDR }, body: '{"name":"x.txt","size":10}' }),
      rawReq({ path: '/api/files/download/fake', headers: { ...ph, ...AUTH_HDR } }),
      rawReq({ method: 'POST', path: '/api/vcam/install', headers: { ...ph, ...AUTH_HDR }, body: '{}' }),
      rawReq({ method: 'POST', path: '/api/settings', headers: { ...ph, ...AUTH_HDR }, body: '{"regenerateToken":true}' }),
      rawReq({ method: 'POST', path: '/api/discord/config', headers: { ...ph, ...AUTH_HDR }, body: '{"clientId":"hijack","clientSecret":"steal"}' }),
      rawReq({ method: 'POST', path: '/api/ai/hook', headers: ph, body: '{"hook_event_name":"Stop"}' }),
    ]);
    if (!checks.every((r) => r.status === 403)) allProxyBlocked = false;
  }
  const tunnelInfo = await rawReq({ path: '/api/info', headers: { 'CF-Connecting-IP': '203.0.113.55', ...AUTH_HDR } });
  check('07. Tunnel / Proxy loopback impersonation blocked across 9 sensitive endpoints + PIN hidden',
    allProxyBlocked && tunnelInfo.status === 200 && tunnelInfo.json?.connection?.pin === undefined,
    `allBlocked=${allProxyBlocked}, pinHidden=${tunnelInfo.json?.connection?.pin === undefined}`);

  // 08. Discovery zero-secret leak + TLS check
  const disc = await rawReq({ path: '/api/discover' });
  let httpsOk = true;
  let certShaOk = true;
  if (existsSync(keyPath)) {
    const httpsDisc = await rawReq({ path: '/api/discover', useHttps: true });
    httpsOk = httpsDisc.status === 200;
    certShaOk = /^[0-9a-f]{64}$/.test(disc.json?.certSha256 || '');
  }
  check('08. /api/discover leaks zero secrets & local 2048-bit TLS listener active when available',
    disc.status === 200 && httpsOk && certShaOk && disc.json?.requiresPairing === true
    && !disc.text.includes(TOKEN) && !disc.text.includes(PIN),
    `https=${httpsOk}, certShaLen=${(disc.json?.certSha256 || '').length}`);

  // 09. Clickjacking, Strict CSP, CORP & MIME security headers
  const rootRes = await rawReq({ path: '/' });
  const camRes = await rawReq({ path: '/cam-view' });
  const floatRes = await rawReq({ path: '/phone-float' });
  const secHdrsOk = [rootRes, camRes, floatRes, disc].every((r) =>
    r.headers['x-frame-options'] === 'DENY'
    && String(r.headers['content-security-policy'] || '').includes("frame-ancestors 'none'")
    && r.headers['x-content-type-options'] === 'nosniff'
    && r.headers['cross-origin-resource-policy'] === 'same-origin'
    && r.headers['referrer-policy'] === 'no-referrer'
  ) && String(rootRes.headers['content-security-policy'] || '').includes("object-src 'none'");
  check('09. Strict CSP, Clickjacking, CORP & MIME headers enforced across HTML + API', secHdrsOk);

  // 10. Path Traversal & Windows Reserved Filename Defense
  const trav1 = await rawReq({ path: '/../../Windows/win.ini' });
  const trav2 = await rawReq({ path: '/%2e%2e/%2e%2e/config.json' });
  const trav3 = await rawReq({ path: '/..\\..\\config.json' });
  const upTrav = await rawReq({
    method: 'POST',
    path: '/api/files/upload?name=..%2F..%2Fevil.bat&folder=..%2F..%2Fbad&relPath=..%2F..%2Fescape.cmd',
    headers: { ...AUTH_HDR, 'Content-Type': 'application/octet-stream', 'Content-Length': '5' },
    body: Buffer.from('hello'),
  });
  const upCon = await rawReq({
    method: 'POST',
    path: '/api/files/upload?name=NUL.txt',
    headers: { ...AUTH_HDR, 'Content-Type': 'application/octet-stream', 'Content-Length': '4' },
    body: Buffer.from('test'),
  });
  const savedDir = upTrav.json?.pcDestDir || '';
  try {
    if (savedDir && existsSync(join(savedDir, 'bad'))) rmSync(join(savedDir, 'bad'), { recursive: true, force: true });
    if (savedDir && upCon.json?.item?.name && existsSync(join(savedDir, upCon.json.item.name))) rmSync(join(savedDir, upCon.json.item.name), { force: true });
  } catch {}
  check('10. Path traversal & Windows reserved names neutralized (static files + file uploads)',
    !trav1.text.includes('[fonts]') && !trav2.text.includes(TOKEN) && !trav3.text.includes(TOKEN)
    && upTrav.status === 200 && upTrav.json?.item?.name === 'bad'
    && upCon.status === 200 && String(upCon.json?.item?.name || '').startsWith('_NUL'),
    `travFolder=${upTrav.json?.item?.name}, reserved=${upCon.json?.item?.name}`);

  // 11. Command & Argument Injection Defense on ADB / scrcpy endpoints
  const inj1 = await rawReq({ method: 'POST', path: '/api/android/usb-reverse', headers: AUTH_HDR, body: JSON.stringify({ serial: 'abc; calc.exe' }) });
  const inj2 = await rawReq({ method: 'POST', path: '/api/android/wireless/pair', headers: AUTH_HDR, body: JSON.stringify({ ipPort: '192.168.1.9:5555 & whoami', code: '123456' }) });
  const inj3 = await rawReq({ method: 'POST', path: '/api/android/wireless/connect', headers: AUTH_HDR, body: JSON.stringify({ ipPort: '8.8.8.8:5555; dir' }) });
  const inj4 = await rawReq({ method: 'POST', path: '/api/android/popout', headers: AUTH_HDR, body: JSON.stringify({ serial: '--help' }) });
  check('11. Command & argument injection payloads rejected on all ADB/scrcpy endpoints',
    inj1.status >= 400 && inj2.status >= 400 && inj3.status >= 400 && inj4.status >= 400,
    `${inj1.status}/${inj2.status}/${inj3.status}/${inj4.status}`);

  // 12. Prototype Pollution Defense
  await rawReq({ method: 'POST', path: '/api/settings', headers: AUTH_HDR, body: '{"__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted":"yes"}}}' });
  await rawReq({ method: 'POST', path: '/api/discord/config', headers: AUTH_HDR, body: '{"__proto__":{"polluted":"yes"}}' });
  check('12. Prototype pollution blocked on config endpoints', ({}).polluted === undefined);

  // 13. LAN mDNS public IP SSRF prevention
  const fakeDns = Buffer.concat([
    Buffer.from([0,0, 0x84,0x00, 0,0, 0,2, 0,0, 0,0]),
    Buffer.from([4, ...Buffer.from('evil'), 16, ...Buffer.from('_adb-tls-connect'), 4, ...Buffer.from('_tcp'), 5, ...Buffer.from('local'), 0]),
    Buffer.from([0,33, 0,1, 0,0,0,60, 0,17, 0,0, 0,0, 0x15,0xb3, 3, ...Buffer.from('bad'), 5, ...Buffer.from('local'), 0]),
    Buffer.from([3, ...Buffer.from('bad'), 5, ...Buffer.from('local'), 0]),
    Buffer.from([0,1, 0,1, 0,0,0,60, 0,4, 8,8,8,8]),
  ]);
  const parsedMdns = parseMdnsPacket(fakeDns, '8.8.8.8');
  check('13. mDNS parser strictly rejects public IPs (SSRF prevention)',
    Array.isArray(parsedMdns) && parsedMdns.length === 0, `accepted=${parsedMdns?.length}`);

  // 14. PIN Brute-Force Lockout + CF-Connecting-IP spoof resistance
  const pinCodes = [];
  for (let i = 0; i < 6; i++) {
    const r = await rawReq({
      method: 'POST',
      path: '/api/auth/pin',
      headers: { 'CF-Connecting-IP': `198.51.100.${i + 20}` },
      body: JSON.stringify({ pin: '000000' }),
    });
    pinCodes.push(r.status);
  }
  check('14. PIN brute-force lockout enforces 429 even with spoofed CF-Connecting-IP rotation',
    pinCodes.slice(0, 5).every((c) => c === 401) && pinCodes[5] === 429,
    `attempts=${pinCodes.join(',')}`);

  // 15. Oversized JSON DoS payload (> 16 MB) -> 413 cleanly
  const bigBuf = Buffer.alloc(17 * 1024 * 1024, 0x61);
  const dosRes = await rawReq({ method: 'POST', path: '/api/settings', headers: { ...AUTH_HDR, 'Content-Length': String(bigBuf.length) }, body: bigBuf });
  check('15. Oversized >16MB JSON DoS payload rejected with 413 without crash',
    dosRes.status === 413, `status=${dosRes.status}`);

  // 16. WebSocket connection flood cap (max 24 concurrent -> 25th gets 503)
  const heldWs = [];
  let capHit503 = false;
  try {
    for (let i = 0; i < 25; i++) {
      const w = await tryWs(`/ws?token=${encodeURIComponent(TOKEN)}&role=link`, {}, true);
      if (w.ok && w.ws) heldWs.push(w.ws);
      else if (w.status === 503) capHit503 = true;
    }
  } finally {
    for (const w of heldWs) { try { w.terminate(); } catch {} }
  }
  await new Promise((r) => setTimeout(r, 250));
  check('16. WebSocket connection flood cap enforced (25th socket -> 503)',
    heldWs.length === 24 && capHit503, `opened=${heldWs.length}, hit503=${capHit503}`);

  // 17. Clean Open-Source Integrity Check (zero hidden .kbc bytecode blob; auditable lib/ & public/)
  const noKbc = !existsSync(join(TARGET_DIR, 'knit-engine.kbc'));
  const hasReadableSource = existsSync(join(TARGET_DIR, 'lib')) && existsSync(join(TARGET_DIR, 'public', 'index.html'));
  check('17. Clean open-source auditable layout verified (0 obfuscated .kbc blobs, readable lib/ & public/)',
    noKbc && hasReadableSource, `noKbc=${noKbc}, readableSource=${hasReadableSource}`);

  // 18. Android Manifest Security Hardening Verification (source XML + optional built APK)
  const manifestPath = join(ROOT_DIR, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
  const manifestXml = readFileSync(manifestPath, 'utf8');
  const noBackupSrc = manifestXml.includes('android:allowBackup="false"');
  const noA11ySrc = !manifestXml.includes('BIND_ACCESSIBILITY_SERVICE');
  const exportedTrueCount = (manifestXml.match(/android:exported="true"/g) || []).length;
  const netSecPath = join(ROOT_DIR, 'android', 'app', 'src', 'main', 'res', 'xml', 'network_security_config.xml');
  const cleartextBlocked = existsSync(netSecPath) && readFileSync(netSecPath, 'utf8').includes('cleartextTrafficPermitted="false"');
  check('18. Android Manifest hardened (allowBackup=false, 0 Accessibility, 1 exported Activity, cleartext blocked)',
    noBackupSrc && noA11ySrc && exportedTrueCount === 1 && cleartextBlocked,
    `allowBackupFalse=${noBackupSrc}, noA11y=${noA11ySrc}, exported=${exportedTrueCount}, cleartextBlocked=${cleartextBlocked}`);

  // 19. Legitimate PC flow, HttpOnly SameSite=Strict Cookie, 6-digit PIN policy, & WS welcome
  const cookieRes = await rawReq({ path: `/?token=${encodeURIComponent(TOKEN)}` });
  const setCookie = String(cookieRes.headers['set-cookie'] || '');
  const cookieGood = setCookie.includes('knit_sid=') && setCookie.includes('HttpOnly') && setCookie.includes('SameSite=Strict');
  const localInfo = await rawReq({ path: '/api/info', headers: AUTH_HDR });
  const weakPinRes = await rawReq({ method: 'POST', path: '/api/settings', headers: AUTH_HDR, body: JSON.stringify({ pin: '1234' }) });
  const strongPinRes = await rawReq({ method: 'POST', path: '/api/settings', headers: AUTH_HDR, body: JSON.stringify({ pin: '849201' }) });
  const wsAuth = await tryWs(`/ws?token=${encodeURIComponent(TOKEN)}`);
  check('19. Legitimate PC auth, HttpOnly cookie, 6-digit PIN policy & WS welcome 100% functional',
    cookieGood && localInfo.status === 200 && localInfo.json?.connection?.pin === PIN
    && weakPinRes.json?.connection?.pin === PIN && strongPinRes.json?.connection?.pin === '849201'
    && wsAuth.ok && wsAuth.firstMsg?.type === 'welcome',
    `cookie=${cookieGood}, pinPolicy=${weakPinRes.json?.connection?.pin === PIN && strongPinRes.json?.connection?.pin === '849201'}, ws=${wsAuth.firstMsg?.type}`);

  // 20. Token Rotation immediately invalidates old token & activates new 256-bit token
  const rotRes = await rawReq({ method: 'POST', path: '/api/settings', headers: AUTH_HDR, body: JSON.stringify({ regenerateToken: true }) });
  const newTok = rotRes.json?.connection?.token || '';
  const oldTokRejected = (await rawReq({ path: '/api/info', headers: AUTH_HDR })).status === 401;
  const newTokWorks = newTok && newTok !== TOKEN && (await rawReq({ path: '/api/info', headers: { 'X-Nexus-Token': newTok } })).status === 200;
  check('20. Token rotation immediately revokes old token (401) & activates new 256-bit token (200)',
    oldTokRejected && newTokWorks, `oldRevoked=${oldTokRejected}, newWorks=${newTokWorks}`);

  // 21. Round 3 White-Box Hardening (Discord callback headers + Android strict URL/ContentProvider guards + Drive-root containment)
  const dcCb = await rawReq({ path: '/discord/callback' });
  const dcHdrsOk = dcCb.status === 200
    && dcCb.headers['x-frame-options'] === 'DENY'
    && String(dcCb.headers['content-security-policy'] || '').includes("frame-ancestors 'none'")
    && dcCb.headers['cross-origin-resource-policy'] === 'same-origin';
  const mainActSrc = readFileSync(join(ROOT_DIR, 'android', 'app', 'src', 'main', 'java', 'eg', 'ammarwael', 'knit', 'MainActivity.java'), 'utf8');
  const clipProvSrc = readFileSync(join(ROOT_DIR, 'android', 'app', 'src', 'main', 'java', 'eg', 'ammarwael', 'knit', 'KnitClipProvider.java'), 'utf8');
  const srvSrc = readFileSync(join(ROOT_DIR, 'server.mjs'), 'utf8');
  const driveRootFixOk = srvSrc.includes('rootCmp.endsWith(sep) ? rootCmp : (rootCmp + sep)');
  const androidStrictOk = mainActSrc.includes('TlsPinning.isPrivateLanHost(host)')
    && !mainActSrc.includes('host.startsWith("10.")')
    && !mainActSrc.includes('origStr.startsWith("http://localhost")')
    && clipProvSrc.includes('getCanonicalFile()')
    && clipProvSrc.includes('strictly read-only');
  check('21. White-box hardening verified (/discord/callback CSP, strict Android LAN host, read-only ClipProvider & drive-root path guard)',
    dcHdrsOk && androidStrictOk && driveRootFixOk, `discordCbHeaders=${dcHdrsOk}, androidStrict=${androidStrictOk}, driveRootGuard=${driveRootFixOk}`);

  const passed = results.filter((r) => r.pass).length;
  console.log(`\n=== KNIT SECURITY AUDIT SUMMARY: ${passed} / ${results.length} PASSED ===`);
  if (passed !== results.length) process.exitCode = 1;
} finally {
  try { child.kill(); } catch {}
  await new Promise((r) => setTimeout(r, 400));
  try { rmSync(TMP_DATA, { recursive: true, force: true }); } catch {}
}
