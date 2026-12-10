import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import { join } from 'node:path';
import { DATA_DIR } from './app-paths.mjs';

const CERT_DIR = join(DATA_DIR, 'certs');
const KEY_PATH = join(CERT_DIR, 'key.pem');
const CERT_PATH = join(CERT_DIR, 'cert.pem');
const META_PATH = join(CERT_DIR, 'meta.json');

function computeCertSha256(certPem) {
  try {
    const x = new crypto.X509Certificate(certPem);
    return String(x.fingerprint256 || '').replace(/:/g, '').toLowerCase();
  } catch {
    try {
      const b64 = String(certPem || '').replace(/-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\s+/g, '');
      return crypto.createHash('sha256').update(Buffer.from(b64, 'base64')).digest('hex').toLowerCase();
    } catch {
      return '';
    }
  }
}

function lockFileToCurrentUser(filePath) {
  if (!filePath || !existsSync(filePath)) return;
  if (process.platform !== 'win32') {
    try { chmodSync(filePath, 0o600); } catch {}
    return;
  }
  try {
    const user = process.env.USERNAME || '';
    if (!user) return;
    execFileSync('icacls', [filePath, '/inheritance:r', '/grant:r', `${user}:(R,W)`], {
      windowsHide: true,
      timeout: 3000,
      stdio: 'ignore',
    });
  } catch {}
}

// ==================== PURE NODE.JS RFC 5280 X.509 v3 DER ENCODER ====================
// Works 100% natively via Node.js crypto on EVERY Windows 10/11, Linux & macOS machine
// with ZERO PowerShell, ZERO Windows Certificate Store, and ZERO external openssl binary!

function derLen(len) {
  if (len < 0x80) return Buffer.from([len]);
  const bytes = [];
  let v = len;
  while (v > 0) {
    bytes.unshift(v & 0xff);
    v >>>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function derTag(tag, body) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.concat(body);
  return Buffer.concat([Buffer.from([tag]), derLen(buf.length), buf]);
}

function derSeq(items) {
  return derTag(0x30, Buffer.concat(items));
}

function derSet(items) {
  return derTag(0x31, Buffer.concat(items));
}

function derInt(buf) {
  let start = 0;
  while (start < buf.length - 1 && buf[start] === 0) start++;
  let trimmed = buf.subarray(start);
  if (trimmed[0] & 0x80) trimmed = Buffer.concat([Buffer.from([0x00]), trimmed]);
  return derTag(0x02, trimmed);
}

function derBitString(buf, unusedBits = 0) {
  return derTag(0x03, Buffer.concat([Buffer.from([unusedBits]), buf]));
}

function derOctetString(buf) {
  return derTag(0x04, buf);
}

function derNull() {
  return Buffer.from([0x05, 0x00]);
}

function derOid(dotStr) {
  const parts = dotStr.split('.').map((n) => parseInt(n, 10));
  const out = [parts[0] * 40 + parts[1]];
  for (let i = 2; i < parts.length; i++) {
    let v = parts[i];
    if (v === 0) {
      out.push(0);
      continue;
    }
    const enc = [];
    while (v > 0) {
      enc.unshift(v & 0x7f);
      v >>>= 7;
    }
    for (let j = 0; j < enc.length - 1; j++) enc[j] |= 0x80;
    out.push(...enc);
  }
  return derTag(0x06, Buffer.from(out));
}

function derUtf8(str) {
  return derTag(0x0c, Buffer.from(str, 'utf8'));
}

function derUtcTime(date) {
  const pad = (n) => String(n).padStart(2, '0');
  const yy = pad(date.getUTCFullYear() % 100);
  const mm = pad(date.getUTCMonth() + 1);
  const dd = pad(date.getUTCDate());
  const hh = pad(date.getUTCHours());
  const mi = pad(date.getUTCMinutes());
  const ss = pad(date.getUTCSeconds());
  return derTag(0x17, Buffer.from(`${yy}${mm}${dd}${hh}${mi}${ss}Z`, 'ascii'));
}

function parseIpv4Bytes(ip) {
  const parts = String(ip || '').trim().split('.');
  if (parts.length !== 4) return null;
  const bytes = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = parseInt(p, 10);
    if (n < 0 || n > 255) return null;
    bytes.push(n);
  }
  return Buffer.from(bytes);
}

function toPem(label, derBuf) {
  const b64 = derBuf.toString('base64');
  const lines = b64.match(/.{1,64}/g) || [];
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`;
}

function generateSelfSignedCertPureNode(validLanIps = []) {
  const { publicKey: spkiDer, privateKey: keyPem } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  // Positive 128-bit random serial number (MSB cleared, LSB set so never 0)
  const serialBytes = crypto.randomBytes(16);
  serialBytes[0] &= 0x7f;
  serialBytes[0] |= 0x01;

  // sha256WithRSAEncryption (1.2.840.113549.1.1.11)
  const sigAlg = derSeq([derOid('1.2.840.113549.1.1.11'), derNull()]);

  // CN=Knit Local HTTPS
  const name = derSeq([
    derSet([derSeq([derOid('2.5.4.3'), derUtf8('Knit Local HTTPS')])]),
  ]);

  // Validity: start 24h earlier to absorb PC/phone clock skew; valid for 2 years
  const now = Date.now();
  const notBefore = new Date(now - 86400 * 1000);
  const notAfter = new Date(now + 730 * 86400 * 1000);
  const validity = derSeq([derUtcTime(notBefore), derUtcTime(notAfter)]);

  // SubjectAlternativeName: DNS:localhost + IP:127.0.0.1 + all LAN/Tailscale IPv4s
  const sanEntries = [derTag(0x82, Buffer.from('localhost', 'ascii'))];
  const seenIps = new Set();
  for (const ip of ['127.0.0.1', ...validLanIps]) {
    if (seenIps.has(ip)) continue;
    const ipBytes = parseIpv4Bytes(ip);
    if (!ipBytes) continue;
    seenIps.add(ip);
    sanEntries.push(derTag(0x87, ipBytes));
  }

  // X.509 v3 Extensions
  const extBasicConstraints = derSeq([
    derOid('2.5.29.19'),
    Buffer.from([0x01, 0x01, 0xff]), // critical = TRUE
    derOctetString(derSeq([])),      // cA = FALSE
  ]);
  const extKeyUsage = derSeq([
    derOid('2.5.29.15'),
    Buffer.from([0x01, 0x01, 0xff]), // critical = TRUE
    derOctetString(derBitString(Buffer.from([0xa0]), 5)), // digitalSignature | keyEncipherment
  ]);
  const extExtKeyUsage = derSeq([
    derOid('2.5.29.37'),
    derOctetString(derSeq([derOid('1.3.6.1.5.5.7.3.1')])), // id-kp-serverAuth
  ]);
  const extSan = derSeq([
    derOid('2.5.29.17'),
    derOctetString(derSeq(sanEntries)),
  ]);

  const extensions = derTag(0xa3, derSeq([
    extBasicConstraints,
    extKeyUsage,
    extExtKeyUsage,
    extSan,
  ]));

  const tbsCert = derSeq([
    derTag(0xa0, derInt(Buffer.from([0x02]))), // version = v3 (2)
    derInt(serialBytes),
    sigAlg,
    name, // issuer
    validity,
    name, // subject
    spkiDer,
    extensions,
  ]);

  const signature = crypto.sign('sha256', tbsCert, keyPem);
  const certDer = derSeq([tbsCert, sigAlg, derBitString(signature, 0)]);
  const certPem = toPem('CERTIFICATE', certDer);

  // Self-verify via OpenSSL/Node X509Certificate before saving
  const x509 = new crypto.X509Certificate(certPem);
  if (!x509.verify(x509.publicKey)) {
    throw new Error('Generated X.509 self-signature verification failed');
  }
  const fingerprint256 = computeCertSha256(certPem);
  if (!/^[0-9a-f]{64}$/.test(fingerprint256)) {
    throw new Error('Generated X.509 SHA-256 fingerprint invalid');
  }
  return { key: keyPem, cert: certPem, fingerprint256 };
}

export function ensureLocalTlsCert(lanIps = []) {
  mkdirSync(CERT_DIR, { recursive: true });
  const validLanIps = [...new Set(
    (Array.isArray(lanIps) ? lanIps : []).filter((x) => typeof x === 'string' && parseIpv4Bytes(x) !== null)
  )].sort();
  const ipSig = ['127.0.0.1', ...validLanIps].sort().join(',');

  if (existsSync(KEY_PATH) && existsSync(CERT_PATH) && existsSync(META_PATH)) {
    try {
      const meta = JSON.parse(readFileSync(META_PATH, 'utf8'));
      if (meta.ipSig === ipSig && Date.now() - meta.createdAt < 300 * 86400 * 1000) {
        const key = readFileSync(KEY_PATH, 'utf8');
        const cert = readFileSync(CERT_PATH, 'utf8');
        // Validate cached cert & key pair before reusing
        const x509 = new crypto.X509Certificate(cert);
        const fp = computeCertSha256(cert);
        if (key.includes('PRIVATE KEY') && x509.verify(x509.publicKey) && /^[0-9a-f]{64}$/.test(fp)) {
          lockFileToCurrentUser(KEY_PATH);
          return { key, cert, fingerprint256: fp };
        }
      }
    } catch {}
  }

  try {
    const generated = generateSelfSignedCertPureNode(validLanIps);
    writeFileSync(CERT_PATH, generated.cert, 'utf8');
    writeFileSync(KEY_PATH, generated.key, { encoding: 'utf8', mode: 0o600 });
    lockFileToCurrentUser(KEY_PATH);
    writeFileSync(META_PATH, JSON.stringify({ ipSig, createdAt: Date.now() }));
    return generated;
  } catch (e) {
    console.error('[TLS] Pure-Node certificate generation failed:', e.message);
    return null;
  }
}
