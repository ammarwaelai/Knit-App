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

export function ensureLocalTlsCert(lanIps = []) {
  mkdirSync(CERT_DIR, { recursive: true });
  const ipSig = ['127.0.0.1', ...lanIps].sort().join(',');

  if (existsSync(KEY_PATH) && existsSync(CERT_PATH) && existsSync(META_PATH)) {
    try {
      const meta = JSON.parse(readFileSync(META_PATH, 'utf8'));
      if (meta.ipSig === ipSig && Date.now() - meta.createdAt < 300 * 86400 * 1000) {
        lockFileToCurrentUser(KEY_PATH);
        const key = readFileSync(KEY_PATH, 'utf8');
        const cert = readFileSync(CERT_PATH, 'utf8');
        return {
          key,
          cert,
          fingerprint256: computeCertSha256(cert),
        };
      }
    } catch {}
  }

  // Generate local self-signed TLS certificate natively via Windows PowerShell + .NET Framework 4.x (no OpenSSL required!)
  // Strict IP validation + environment-variable file output paths -> ZERO string interpolation into PowerShell!
  const validLanIps = lanIps.filter((x) => typeof x === 'string' && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(x));
  const dnsNames = ['localhost', '127.0.0.1', ...validLanIps].map((x) => `'${x}'`).join(',');
  const psScript = `
$ErrorActionPreference = "Stop"
$cert = New-SelfSignedCertificate -DnsName ${dnsNames} -CertStoreLocation "Cert:\\CurrentUser\\My" -KeyAlgorithm RSA -KeyLength 2048 -KeyExportPolicy Exportable -Provider "Microsoft Enhanced RSA and AES Cryptographic Provider" -NotAfter (Get-Date).AddYears(2) -FriendlyName "Knit Local HTTPS"
try {
  $certBytes = $cert.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Cert)
  $certPem = "-----BEGIN CERTIFICATE-----\`n" + [Convert]::ToBase64String($certBytes, [Base64FormattingOptions]::InsertLineBreaks) + "\`n-----END CERTIFICATE-----\`n"

  $rsa = [System.Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($cert)
  $p = $rsa.ExportParameters($true)

  function Encode-Len([int]$len) {
    if ($len -lt 128) { return ,([byte[]]@([byte]$len)) }
    $bytes = New-Object System.Collections.Generic.List[byte]
    $v = $len
    while ($v -gt 0) { $bytes.Insert(0, [byte]($v -band 0xFF)); $v = $v -shr 8 }
    $bytes.Insert(0, [byte](0x80 -bor $bytes.Count))
    return ,($bytes.ToArray())
  }
  function Encode-Int([byte[]]$raw) {
    $i = 0
    while ($i -lt ($raw.Length - 1) -and $raw[$i] -eq 0) { $i++ }
    $trim = New-Object byte[] ($raw.Length - $i)
    [Array]::Copy($raw, $i, $trim, 0, $trim.Length)
    $list = New-Object System.Collections.Generic.List[byte]
    if (($trim[0] -band 0x80) -ne 0) { $list.Add(0) }
    $list.AddRange([byte[]]$trim)
    $body = $list.ToArray()
    $out = New-Object System.Collections.Generic.List[byte]
    $out.Add(0x02)
    $out.AddRange([byte[]](Encode-Len $body.Length))
    $out.AddRange([byte[]]$body)
    return ,($out.ToArray())
  }

  $seq = New-Object System.Collections.Generic.List[byte]
  $seq.AddRange([byte[]](Encode-Int ([byte[]]@(0))))
  $seq.AddRange([byte[]](Encode-Int $p.Modulus))
  $seq.AddRange([byte[]](Encode-Int $p.Exponent))
  $seq.AddRange([byte[]](Encode-Int $p.D))
  $seq.AddRange([byte[]](Encode-Int $p.P))
  $seq.AddRange([byte[]](Encode-Int $p.Q))
  $seq.AddRange([byte[]](Encode-Int $p.DP))
  $seq.AddRange([byte[]](Encode-Int $p.DQ))
  $seq.AddRange([byte[]](Encode-Int $p.InverseQ))

  $der = New-Object System.Collections.Generic.List[byte]
  $der.Add(0x30)
  $der.AddRange([byte[]](Encode-Len $seq.Count))
  $der.AddRange([byte[]]$seq.ToArray())

  $keyPem = "-----BEGIN RSA PRIVATE KEY-----\`n" + [Convert]::ToBase64String($der.ToArray(), [Base64FormattingOptions]::InsertLineBreaks) + "\`n-----END RSA PRIVATE KEY-----\`n"

  [System.IO.File]::WriteAllText($env:KNIT_CERT_OUT, $certPem)
  [System.IO.File]::WriteAllText($env:KNIT_KEY_OUT, $keyPem)
} finally {
  Remove-Item "Cert:\\CurrentUser\\My\\$($cert.Thumbprint)" -ErrorAction SilentlyContinue
}
`;

  if (process.platform === 'win32') {
    try {
      execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript], {
        windowsHide: true,
        timeout: 15000,
        env: { ...process.env, KNIT_CERT_OUT: CERT_PATH, KNIT_KEY_OUT: KEY_PATH },
      });
    } catch (e) {
      console.warn('[TLS] PowerShell self-signed cert generation skipped:', e.message);
    }
  }

  // Cross-platform fallback via OpenSSL (handles Linux/macOS & non-interactive Windows Server CI environments)
  if (!existsSync(KEY_PATH) || !existsSync(CERT_PATH)) {
    try {
      const sanList = ['DNS:localhost', 'IP:127.0.0.1', ...validLanIps.map((ip) => `IP:${ip}`)].join(',');
      execFileSync('openssl', [
        'req', '-x509', '-newkey', 'rsa:2048', '-sha256', '-days', '730', '-nodes',
        '-keyout', KEY_PATH, '-out', CERT_PATH,
        '-subj', '/CN=Knit Local HTTPS',
        '-addext', `subjectAltName=${sanList}`,
      ], {
        windowsHide: true,
        timeout: 15000,
        stdio: 'ignore',
      });
    } catch (e) {
      console.warn('[TLS] OpenSSL fallback cert generation skipped:', e.message);
    }
  }

  if (existsSync(KEY_PATH) && existsSync(CERT_PATH)) {
    lockFileToCurrentUser(KEY_PATH);
    writeFileSync(META_PATH, JSON.stringify({ ipSig, createdAt: Date.now() }));
    const key = readFileSync(KEY_PATH, 'utf8');
    const cert = readFileSync(CERT_PATH, 'utf8');
    return {
      key,
      cert,
      fingerprint256: computeCertSha256(cert),
    };
  }
  return null;
}
