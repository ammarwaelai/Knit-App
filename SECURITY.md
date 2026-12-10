# Security Policy & Threat Model — Knit

Knit connects your Windows PC and Android phone with powerful remote-control, camera, screen-mirroring, and local file-transfer capabilities. Because remote-control software is inherently high-privilege, **security is treated as a first-class engineering requirement**, and Knit is **100% Open Source (GNU GPL-3.0)** so every line of code can be independently inspected, audited, and built from source.

---

## Reporting a Vulnerability (Responsible Disclosure)

If you discover a security vulnerability in Knit, **please DO NOT open a public GitHub Issue** with exploit details before we can patch it.

Instead, please report it privately using either of these channels:
1. **GitHub Private Vulnerability Reporting (Preferred):**  
   Go to the **Security** tab of [`ammarwaelai/Knit-App`](https://github.com/ammarwaelai/Knit-App/security/advisories/new) and click **"Report a vulnerability"**.
2. **Direct Maintainer Contact:**  
   Reach out via [GitHub (`@ammarwaelai`)](https://github.com/ammarwaelai) or [LinkedIn (`ammarwael19`)](https://www.linkedin.com/in/ammarwael19/) referencing **"Knit Security Report"**.

We aim to acknowledge reports within **48 hours** and release a verified fix as quickly as possible. Valid reports will be credited in release notes (unless you prefer anonymity).

---

## Supported Versions

| Version | Supported |
| :--- | :---: |
| **Knit v1.0.1 Beta+ (latest Open-Source release)** | ✅ Actively Maintained |
| Older pre-open-source / closed-source beta builds | ❌ Please upgrade immediately |

---

## Threat Model & Security Architecture (Verified Controls)

Every official release is verified by our automated 21-check live security suite (`npm run test:security`) and GitHub Actions CI.

### 1. Zero Hardcoded Credentials & Cryptographic Authentication
- **Per-Install Random Secrets**: On first launch, Knit generates a cryptographically random **256-bit API/WebSocket token** (`crypto.randomBytes(32)`) and a random **6-digit PIN** (`crypto.randomInt`) stored exclusively inside the user's private profile (`%LOCALAPPDATA%\Knit\config.json`).
- **Strict OS File Permissions (NTFS ACLs)**: On Windows, `config.json` and the TLS private key (`certs/key.pem`) are locked down via `icacls` (`/inheritance:r /grant:r *USER:(F)`) so **no other local Windows user account** can read them.
- **Constant-Time Token & PIN Verification**: All token and PIN checks use `crypto.timingSafeEqual` to eliminate timing side-channels.
- **Instant Token Rotation**: Clicking **Rotate Security Token** immediately revokes the old token (`401`) and disconnects all active remote WebSocket sessions.
- **Brute-Force Protection + Global Circuit Breaker**: `/api/auth/pin` enforces per-IP rate limiting (5 failures → 15-minute lockout) **AND** a global circuit breaker (20 total failures in 10 minutes → 5-minute global lockout) that cannot be bypassed by spoofing `CF-Connecting-IP` or `X-Forwarded-For` headers.

### 2. Transport Encryption & Certificate Pinning
- **Local HTTPS / WSS with 2048-bit TLS**: Knit generates a per-device 2048-bit RSA TLS certificate on the PC and serves all LAN/Wi-Fi traffic over HTTPS/WSS (`port 7778`).
- **SHA-256 Certificate Pinning on Android**: During pairing, the Android app pins the exact SHA-256 fingerprint of your PC's TLS certificate (`TlsPinning.java`) and enforces **strict `wss://`** on every non-loopback / non-Tailscale connection.
- **Android Network Security Config**: `network_security_config.xml` sets `cleartextTrafficPermitted="false"` globally (only permitting loopback `127.0.0.1`/`localhost` for USB ADB reverse tunnels).
- **RFC 6455 WebSocket Handshake Verification**: Android's `SimpleWsClient.java` verifies both `HTTP/1.1 101` and the exact RFC 6455 SHA-1 `Sec-WebSocket-Accept` digest, with CRLF header-injection sanitization.
- **Encrypted Remote Access (Optional, Off by Default)**: Outside-home control uses a user-initiated private **Cloudflare Quick Tunnel** (`HTTPS/WSS`, auto-downloaded strictly over HTTPS from `github.com` / `*.githubusercontent.com` only) or **Tailscale**. No central Knit relay server exists.

### 3. Anti-DNS-Rebinding, Anti-CSRF, Anti-Clickjacking & Strict CSP
- **Host Header Allowlist (`isAllowedHost`)**: Every HTTP request and WebSocket upgrade rejects spoofed `Host` headers (`403`) unless they match `localhost`, `127.0.0.1`, this PC's LAN/Tailscale IP, or the active Cloudflare Tunnel hostname.
- **Cross-Origin CSRF Defense**: Requests carrying a foreign `Origin` header are blocked (`403`) on HTTP endpoints, `OPTIONS` preflight, and WebSocket upgrades.
- **Strict Security Headers**: Every HTTP response enforces `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-origin`, and strict `Content-Security-Policy` (`frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`).
- **Session Cookie Hardening**: Browser URL `?token=` parameters are immediately upgraded to an `HttpOnly; SameSite=Strict` cookie (`Secure` over HTTPS) and stripped from `window.location` via `history.replaceState`.

### 4. Reverse-Proxy & Loopback Impersonation Defense
- Because `cloudflared` forwards Internet requests from `127.0.0.1`, Knit treats **any request bearing any of 9 proxy headers** (`CF-Connecting-IP`, `CF-Ray`, `CF-Visitor`, `CF-IPCountry`, `CDN-Loop`, `X-Forwarded-For`, `X-Forwarded-Host`, `X-Forwarded-Proto`, `Forwarded`) as **non-local**.
- High-privilege local-only actions — pairing approval (`/api/pair/decide`), PIN rotation, token rotation, Start-with-Windows toggle, Virtual Camera installation, Discord OAuth credentials, local AI CLI hooks, and **100% of File Transfers** — are **hard-blocked (`403`)** from proxied/tunnel requests.
- The PC's PIN is never included in non-local `/api/info` or WebSocket `welcome` payloads.

### 5. Local-Only File Transfer & Path/Injection Hardening
- **Strict Containment (`isPathInsideDir`)**: Uploaded files and nested folders are normalized and verified to resolve strictly inside the user-selected destination directory; Windows reserved device filenames (`CON`, `PRN`, `AUX`, `NUL`, `COM1–9`, `LPT1–9`) are safely prefixed.
- **Zero Shell Execution / Injection Defense**: External tools (`adb`, `scrcpy`, `ffmpeg`, `cloudflared`, `WinBridge.exe`) are spawned via argument arrays (`execFile` / `spawn` with `shell: false`), strict regex allowlists on ADB serials & `ip:port` targets, and env-var passing for PowerShell TLS certificate paths.
- **Prototype Pollution & DoS Limits**: Config writes strip `__proto__`, `constructor`, and `prototype`; HTTP JSON bodies are capped at 16 MB (`413`); concurrent WebSockets are capped at `24` (`503`), parallel file uploads at `16`, and mDNS/LAN discovery caches are strictly bounded and reject public IPs (SSRF prevention).

### 6. Native Windows & Android Isolation
- **Owner-Only Named Pipe ACL (`WinBridge.cs`)**: The Virtual Camera NV12 named pipe (`NexusHub_VCamNV12`) enforces a `PipeSecurity` ACL granting access exclusively to `WindowsIdentity.GetCurrent().User`.
- **WebView2 Origin Jail (`KnitLauncher.cs`)**: Both the main window and floating Phone Mirror window restrict navigation strictly to `http://127.0.0.1:7777` / `http://localhost:7777`, with external URLs gated behind explicit `http://`/`https://` validation.
- **Android Hardening (`AndroidManifest.xml` & `MainActivity.java`)**:
  - `android:allowBackup="false"` (prevents ADB backup extraction of app tokens/config).
  - **ZERO Accessibility Service** (`BIND_ACCESSIBILITY_SERVICE` is never declared or requested).
  - Strictly **1 exported component** (`MainActivity`); all Services and ContentProviders are `android:exported="false"`.
  - WebView camera/mic permissions (`onPermissionRequest`) are granted exclusively to pinned Knit origins.
- **Windows Firewall Scope**: Installer firewall rules allow ports `7777/7778/7779/5353` **strictly on RFC1918 local LAN subnets** (`localsubnet, 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12`), never on public Internet interfaces.

---

## Independent Verification

Anyone can verify Knit's security controls locally in seconds:

```bash
npm install
npm run test:security
```

All official GitHub Releases publish **SHA-256 checksums** for both the Windows installer (`Knit-v<version>-Setup.exe`) and Android APK (`Knit-v<version>.apk`), built directly from this public repository with **zero obfuscation**.
