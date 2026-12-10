<div align="center">

<p>
  <strong>English</strong> &nbsp;|&nbsp; <a href="./README.ar.md">العربية 🇪🇬</a> &nbsp;|&nbsp; <a href="./SECURITY.md">🛡️ Security Policy</a> &nbsp;|&nbsp; <a href="./CONTRIBUTING.md">🤝 Contributing</a> &nbsp;|&nbsp; <a href="./THIRD_PARTY_NOTICES.md">📄 Third-Party Notices</a>
</p>

<h1>Knit v1.0.1 Beta</h1>

<p>
  <strong>100% Open-Source (GNU GPL-3.0), Security-Hardened, Ultra-Lightweight Smart PC ↔ Phone Control Suite for Windows &amp; Android.</strong><br/>
  <strong>Control your entire PC remotely even kilometers away over 4G/5G</strong>, transfer huge files &amp; full folders locally with <strong>0 MB Internet (Experimental)</strong>, mirror screens at 60fps, use your phone as a 1080p 60fps webcam, control media &amp; Discord, and manage AI coding assistants — <strong>100% free, zero accounts, zero telemetry, zero obfuscation.</strong>
</p>

<p>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/Open%20Source-GNU%20GPL--3.0-10b981?style=for-the-badge&logo=gnu&logoColor=white" alt="Open Source: GNU GPL-3.0" />
  </a>
  <a href="https://github.com/ammarwaelai/Knit-App/actions/workflows/security-ci.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/ammarwaelai/Knit-App/security-ci.yml?style=for-the-badge&logo=githubactions&logoColor=white&label=Security%20CI%20(21%2F21)" alt="Security CI Status" />
  </a>
  <a href="https://github.com/ammarwaelai/Knit-App/releases/latest">
    <img src="https://img.shields.io/github/v/release/ammarwaelai/Knit-App?include_prereleases&style=for-the-badge&color=e83b4a&label=Release" alt="Latest Release" />
  </a>
  <img src="https://img.shields.io/badge/Windows-10%20%2F%2011-0078D6?style=for-the-badge&logo=windows&logoColor=white" alt="Windows 10/11" />
  <img src="https://img.shields.io/badge/Android-7.0%2B-3DDC84?style=for-the-badge&logo=android&logoColor=white" alt="Android 7.0+" />
  <img src="https://img.shields.io/badge/Remote%20PC-Anywhere%20(4G%20%2F%205G)-7c3aed?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Remote PC Control From Anywhere (4G / 5G)" />
  <img src="https://img.shields.io/badge/File%20Transfer-0%20MB%20LAN%20(Experimental)-f59e0b?style=for-the-badge" alt="Local Wi-Fi & USB File Transfer (Experimental)" />
  <img src="https://img.shields.io/badge/Made%20in-Egypt%20%F0%9F%87%AA%F0%9F%87%AC-1f2937?style=for-the-badge" alt="Made in Egypt" />
</p>

<p>
  <a href="https://github.com/ammarwaelai/Knit-App/releases/latest/download/Knit-v1.0.1-Beta-Setup.exe">
    <strong>⬇️ Download for Windows (.exe)</strong>
  </a>
  &nbsp;&nbsp;•&nbsp;&nbsp;
  <a href="https://github.com/ammarwaelai/Knit-App/releases/latest/download/Knit-v1.0.1-Beta.apk">
    <strong>📱 Download for Android (.apk)</strong>
  </a>
  &nbsp;&nbsp;•&nbsp;&nbsp;
  <a href="https://github.com/ammarwaelai/Knit-App/releases">
    <strong>📦 Releases &amp; Changelog</strong>
  </a>
  &nbsp;&nbsp;•&nbsp;&nbsp;
  <a href="#security-architecture">
    <strong>🛡️ Security Architecture</strong>
  </a>
</p>

</div>

<img width="2400" height="1350" alt="Knit v1.0.1 Beta Hero Showcase" src="https://github.com/user-attachments/assets/7dc8b191-bf4b-4669-a321-059ca7a12128" />

---

## Why Knit?

Most setups require **6 separate heavy apps** (often locked behind paywalls, subscriptions, accounts, or watermarks) to connect a Windows PC and an Android phone — one for remote desktop, another for local file transfers, another for phone mirroring, another for a virtual webcam, another for a media/Discord deck, plus cloud tools for clipboard sharing.

**Knit combines everything into one fast, 100% Open-Source, Sumi-e inspired app** with a tiny memory footprint (`~90–160 MB` RAM), instant Arabic (`RTL`) & English (`LTR`) switching, Dark & Light themes, direct local Wi-Fi speed at home, **AND built-in encrypted remote access so you can control your PC from anywhere in the world**.

---

<a id="security-architecture"></a>

## 🛡️ Security-First & 100% Open-Source Architecture

> [!NOTE]
> **Zero Trust Required — Verify Every Single Line Yourself:**  
> Because Knit connects your phone directly to your Windows PC, **you should never have to trust a closed-source black box.** The entire codebase — PC server ([`server.mjs`](./server.mjs), [`lib/`](./lib)), Windows native host & bridge ([`native/KnitLauncher.cs`](./native/KnitLauncher.cs), [`native/WinBridge.cs`](./native/WinBridge.cs)), Web UI ([`public/`](./public)), and Android companion app ([`android/`](./android)) — is **100% Open Source under GNU GPL-3.0**, built cleanly with **zero code obfuscation**, and continuously tested by our **21-check live automated security audit suite** ([`tests/security-audit.mjs`](./tests/security-audit.mjs)) on every push via [GitHub Actions Security CI](./.github/workflows/security-ci.yml).

### Network & Trust Boundary Architecture

```mermaid
flowchart LR
    subgraph PHONE["📱 Android Phone (allowBackup=false • 0 Accessibility Service)"]
        A1["Knit Android App\nSHA-256 TLS Pinning (TlsPinning.java)\nRFC 6455 WS Verify • No Cleartext"]
    end

    subgraph LAN["🏠 Home Wi-Fi / USB (0 MB Internet)"]
        L1["Direct Local HTTPS / WSS :7778\n2048-bit Self-Signed TLS\n256-bit Token + 1-Tap PC Approval"]
    end

    subgraph TUNNEL["🌍 Outside Home — Optional (OFF by Default)"]
        T1["Private Cloudflare Quick Tunnel / Tailscale\nEnd-to-End HTTPS/WSS\n⚠️ Strictly Sandboxed (No Admin / No Pairing / No Files)"]
    end

    subgraph PC["💻 Windows PC (Your Machine Only — Zero Central Server)"]
        S1["Knit Local Server (server.mjs)\nHost/Origin Guard • Strict CSP • Rate-Limit Circuit Breaker"]
        S2["Owner-Only NTFS ACLs (icacls)\n%LOCALAPPDATA%\\Knit\\config.json & certs/key.pem"]
        S3["Native Sandbox\nWebView2 Jailed to localhost:7777\nOwner-Only PipeSecurity (WinBridge.cs)"]
    end

    A1 <-->|"Local Wi-Fi / USB"| L1 <--> S1
    A1 -.->|"Optional 4G/5G"| T1 -.-> S1
    S1 <--> S2
    S1 <--> S3
```

### Complete 17-Layer Security Breakdown

| # | Security Layer | Verified Implementation (Auditable in Source) |
| :-: | :--- | :--- |
| **1** | **Per-Install Cryptographic Secrets** | Generates a unique **256-bit random token** (`crypto.randomBytes(32)`) and **6-digit random PIN** (`crypto.randomInt`) on first launch. Zero hardcoded credentials anywhere. |
| **2** | **Windows NTFS Owner-Only ACLs** | Locks `%LOCALAPPDATA%\Knit\config.json` and TLS private key `certs/key.pem` via `icacls` (`/inheritance:r /grant:r *USER:(F)`) so no other local Windows user can read your secrets. |
| **3** | **Constant-Time Verification & Instant Revocation** | Uses `crypto.timingSafeEqual` for all token/PIN comparisons; **Rotate Security Token** instantly revokes old tokens (`401`) and disconnects active remote WebSockets. |
| **4** | **Local 2048-bit TLS + Android SHA-256 Pinning** | Local Wi-Fi traffic runs over HTTPS/WSS (`:7778`). Android pins your PC's exact 64-hex SHA-256 cert fingerprint ([`TlsPinning.java`](./android/app/src/main/java/eg/ammarwael/knit/TlsPinning.java)), enforces `wss://` everywhere outside loopback/Tailscale, and sets `cleartextTrafficPermitted="false"` ([`network_security_config.xml`](./android/app/src/main/res/xml/network_security_config.xml)). |
| **5** | **RFC 6455 WebSocket Handshake Verification** | [`SimpleWsClient.java`](./android/app/src/main/java/eg/ammarwael/knit/SimpleWsClient.java) strictly verifies `HTTP/1.1 101` + SHA-1 `Sec-WebSocket-Accept` digest and strips `\r\n\0` to block header injection. |
| **6** | **Anti-DNS-Rebinding (`Host` Allowlist)** | Every HTTP request & WebSocket upgrade rejects spoofed `Host` headers (`403`) unless matching `localhost`, `127.0.0.1`, this PC's LAN/Tailscale IP, or the active Tunnel hostname. |
| **7** | **Cross-Origin CSRF Protection** | Blocks foreign `Origin` headers (`403`) across `GET`, `POST`, `OPTIONS`, and WebSocket upgrades. |
| **8** | **Strict CSP, Clickjacking & Cookie Hardening** | Enforces `X-Frame-Options: DENY`, `Cross-Origin-Resource-Policy: same-origin`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, strict `Content-Security-Policy` (`object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`), and `HttpOnly; SameSite=Strict` cookies (auto-stripping `?token=` from browser history via `history.replaceState`). |
| **9** | **Reverse-Proxy / Tunnel Loopback Isolation** | Detects all 9 proxy headers (`CF-Connecting-IP`, `CF-Ray`, `CF-Visitor`, `CF-IPCountry`, `CDN-Loop`, `X-Forwarded-For`, `X-Forwarded-Host`, `X-Forwarded-Proto`, `Forwarded`) and **hard-blocks (`403`)** Tunnel/proxied callers from pairing approval, PIN/token rotation, Startup toggle, Virtual Camera install, Discord OAuth credentials, local AI hooks, and **100% of File Transfers** — and never exposes the PC PIN to non-local clients. |
| **10** | **Brute-Force Lockout + Global Circuit Breaker** | Enforces 6–8 digit PIN policy, per-IP rate limiting (5 failures → 15 min lockout), **AND** a global lockout circuit breaker (20 failures / 10 min → 5 min lockout) that cannot be bypassed by rotating fake `CF-Connecting-IP` headers. |
| **11** | **Path Traversal & Reserved Filename Defense** | File uploads normalize relative paths and enforce strict destination containment (`isPathInsideDir`), neutralizing `../`, URL-encoded traversals, and Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1–9`, `LPT1–9`). |
| **12** | **Zero Shell Execution & Injection Defense** | All external helpers (`adb`, `scrcpy`, `ffmpeg`, `cloudflared`, `WinBridge.exe`) launch via argument arrays (`shell: false`), strict regex allowlists on serials/`ip:port`, and 100% pure-Node.js in-process X.509 v3 TLS certificate generation with zero PowerShell spawning ([`lib/tls-cert.mjs`](./lib/tls-cert.mjs)). |
| **13** | **HTTPS GitHub-Only `cloudflared` Allowlist** | Optional `cloudflared.exe` auto-download strictly enforces HTTPS and validates every redirect against `github.com` / `*.githubusercontent.com` only ([`lib/tunnel-manager.mjs`](./lib/tunnel-manager.mjs)). |
| **14** | **SSRF, Prototype Pollution & DoS Limits** | mDNS parser strictly rejects public IPs ([`lib/adb-mdns.mjs`](./lib/adb-mdns.mjs)); config saves strip `__proto__`/`constructor`/`prototype`; JSON payloads capped at `16 MB` (`413`), concurrent WebSockets capped at `24` (`503`), parallel uploads at `16`, and discovery caches strictly bounded. |
| **15** | **Windows Native Sandbox & Owner-Only Pipe** | Virtual Camera NV12 named pipe (`NexusHub_VCamNV12`) enforces an owner-only `PipeSecurity` ACL ([`native/WinBridge.cs`](./native/WinBridge.cs)), and WebView2 navigation is strictly jailed to `localhost:7777` ([`native/KnitLauncher.cs`](./native/KnitLauncher.cs)). |
| **16** | **Hardened Android Manifest & Zero Accessibility** | `android:allowBackup="false"`, **0 Accessibility Services** (`BIND_ACCESSIBILITY_SERVICE` is never declared), strictly **1 exported Activity**, WebView `onPermissionRequest` restricted to pinned Knit origins, and `openExternal` restricted to `http://`/`https://`. |
| **17** | **LAN-Scoped Firewall Rules & Zero Telemetry** | Installer firewall rules allow ports `7777/7778/7779/5353` **strictly on private RFC1918 local LAN subnets** (`localsubnet, 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12`), never on the public Internet. **Zero analytics, zero tracking, zero central backend.** |

<details>
<summary><strong>❓ Security & Trust FAQ (SmartScreen, Permissions, Tunnel Safety, Independent Audits)</strong></summary>

#### Q1: Why might Windows SmartScreen say "Windows protected your PC / Unknown Publisher"?
Because Knit is a **100% free, solo-developer open-source project** and does not pay ~$300–$600/year for a commercial EV Code Signing certificate yet. Every open-source indie Windows installer without a paid EV cert triggers SmartScreen until enough users run it. You don't have to guess whether it's safe:
1. Check the **21/21 live GitHub Actions Security CI** badge above.
2. Compare the **SHA-256 checksum** below against the installer you downloaded.
3. Or build `Knit-v1.0.1-Beta-Setup.exe` and `Knit-v1.0.1-Beta.apk` directly from this public source code yourself (`npm run build:windows` / `npm run build:android`).

#### Q2: Does Knit have any central server, cloud account, or hidden backdoor?
**No.** Knit runs **100% locally** between your PC and your Android phone. When you are at home, traffic never leaves your Wi-Fi router (`0 MB` Internet). If you explicitly turn on the optional outside-home link, your PC opens a direct private **Cloudflare Quick Tunnel** (`trycloudflare.com`) or uses your own **Tailscale** mesh — there is no Knit cloud server anywhere.

#### Q3: Why does the Android app ask for Camera / Microphone / Notification / Overlay permissions?
Every permission maps directly to a user-visible feature and is requested only when needed:
- **Camera / Audio**: Only used when you turn on **Live Cam** (1080p virtual webcam) or **Phone Audio** mirroring.
- **Notifications**: Used for **AI task alerts** and the foreground connection status with a 1-tap **Exit** button.
- **Zero Accessibility Service**: Knit **never** declares or requests `BIND_ACCESSIBILITY_SERVICE` (unlike many remote tools).

#### Q4: What if someone somehow guessed my optional Cloudflare Tunnel URL?
Even with your temporary random `trycloudflare.com` URL:
1. Every API and WebSocket route requires your **256-bit cryptographic token** (or your **6-digit PIN** behind a strict brute-force lockout circuit breaker).
2. Tunnel traffic is **hard-blocked (`403`)** from pairing new devices, rotating PIN/token, changing Startup/Discord settings, installing Virtual Camera, or transferring files.
3. You can stop the tunnel or click **Rotate Security Token** in 1 second to revoke all remote sessions immediately.

#### Q5: How do I audit Knit's security myself right now?
```bash
git clone https://github.com/ammarwaelai/Knit-App.git
cd Knit-App
npm install
npm run test:security
```
Read the full threat model and private vulnerability reporting guidelines in [`SECURITY.md`](./SECURITY.md).

</details>

---

## 🌍 Control Your PC From Kilometers Away — Anywhere in the World!

> [!IMPORTANT]
> **Knit is NOT limited to your home Wi-Fi!** You can use Knit and full **PC Remote** even when you are **kilometers away from your computer** — at work, university, a café, traveling, or on **4G / 5G mobile data**.

- **Full Remote Access Over Any Network**: View & control your Windows desktop live, type with your phone keyboard, stream PC audio, approve AI agent permissions, check CPU/GPU temperatures, lock/sleep your PC, and sync clipboards (text + images) — from **miles/kilometers away** as smoothly as sitting at your desk.
- **One-Click Encrypted Tunnel (Zero Router Setup)**: Turn on **Settings → Remote Control Over Internet** on your PC to launch a private HTTPS/WSS **Cloudflare Tunnel** (or connect seamlessly via **Tailscale**) — **no port forwarding, no static IP, no paid subscription, and zero third-party cloud accounts**.
- **Best of Both Worlds**: Automatic ultra-fast local Wi-Fi when you're at home + instant encrypted remote control whenever you step outside.

---

## ⚡ 100% Local Wi-Fi & USB Turbo File Transfer — **EXPERIMENTAL**

> [!WARNING]
> **EXPERIMENTAL FEATURE:** Local File & Full-Folder Transfer is currently marked **Experimental** and is under active performance tuning and optimization. It already works end-to-end on both PC and Android with strict local-only security.

- **Guaranteed `0 MB` Internet Usage**: Strictly locked to your local Wi-Fi LAN or direct USB cable (hard-blocked over Cloudflare Tunnel / mobile data) — transfer gigabytes without spending a single megabyte of your Internet quota.
- **Files & Full Nested Folders (Up to `100 GB` per File)**: Send single files, multiple photos/videos/documents (via a sleek WhatsApp-style picker on Android), or **entire folders with nested subfolders** in both directions — plus **1-Tap Save Full Folder to Phone**!
- **4× Parallel Raw LAN Engine + Automatic USB Turbo (`35–100+ MB/s`)**: Large files automatically split across **4 parallel raw TCP streams** to saturate your Wi-Fi hardware — and plugging in a USB cable unlocks automatic **USB Turbo (`35–100+ MB/s`)** to bypass slow 2.4 GHz Wi-Fi or 100 Mbps routers completely!
- **Choose Destination Before Sending + PC Approve/Decline Popup**: Pick your exact save folder on PC or Android before transferring, approve or decline incoming phone transfers from a floating PC popup & Windows tray alert, and watch **real-time synchronized speed, filename, direction, ETA, and progress on BOTH PC & Phone at the same time!**

---

## Features & Visual Tour

### Windows PC Desktop App

#### 1. Control Hub — Media, Discord, PC Hardware & Live Phone Battery
<img width="2560" height="1640" alt="PC Control Hub" src="https://github.com/user-attachments/assets/78b86a4c-293e-4332-962e-de547faf907f" />

- **Media & Volume Control**: Switch effortlessly between **All PC Audio** (YouTube, VLC, browser, games) and **Spotify Only** with live album artwork, animated EQ bars, interactive seek scrubbing, and precision volume controls.
- **Discord Live Sync**: Mute your mic, deafen audio, or leave your voice call in one click — with live voice channel name and active speakers synced directly from Discord.
- **Real-Time PC Resources Monitor**: Live CPU usage & temperature, RAM usage, and dedicated GPU usage, temperature & VRAM readout.
- **Live Phone Battery Indicator**: Shows your connected phone's exact battery percentage right in the top bar — glows **emerald green with a charging bolt ⚡** while charging, alerts in **crimson at ≤ 20%**, hides automatically on disconnect, and opens **Phone Mirror** on click.
- **Quick PC Actions & 2-Way Clipboard (Text + Images)**: Lock PC, turn off display, open Phone Mirror or Live Cam, and copy/send clipboard text & images between PC and phone in one tap.

---

#### 2. Multi-AI Workspace Hub & Interactive Live Alerts
<img width="2560" height="1640" alt="Multi-AI Workspace Hub" src="https://github.com/user-attachments/assets/7372de33-c971-4200-8626-efc74e4d4d45" />

- **Auto-Detects Your AI Tools**: Automatically tracks **Antigravity**, **Claude**, **ChatGPT**, and **Gemini** across desktop apps, browser tabs, and local CLI sessions — showing live `Working / Open / Ready` status, CPU/RAM usage, and live session progress.
- **Interactive Permission & Question Cards**: Whenever an AI coding assistant asks permission to run a command or presents a multi-choice question, Knit surfaces clean **Allow / Reject** buttons and answer choices directly inside the hub (and mirrors them instantly to your phone!).
- **Task Completion Alerts**: Get notified the moment a long AI task truly finishes so you never waste time checking back on your screen.

---

#### 3. Wireless Phone Mirror, Live Phone Audio & Full Control
<img width="2560" height="1640" alt="Wireless Phone Mirror" src="https://github.com/user-attachments/assets/1ee0d900-32c1-4c35-916a-fbfc3c1374f9" />

- **Crisp 60fps Wireless Mirroring**: Stream your Android phone screen directly to your Windows PC over Wi-Fi with ultra-low latency (`H.264`).
- **Live Phone Audio Routing to PC**: Toggle **Phone Audio** to hear your phone's audio cleanly on your PC speakers (auto-muting the phone speaker while routed so there's zero double echo, with synced volume control).
- **Two Seamless Modes**:
  - **Screen View (Zero USB)**: Instant one-tap viewing over Wi-Fi without touching Developer Options.
  - **Full Control (Wireless ADB / scrcpy)**: Click, swipe, scroll, type from your PC keyboard, press Android hardware keys (`Back`, `Home`, `Recents`, `Volume`, `Power`), and save instant screenshots.
- **Floating Picture-in-Picture Window**: Pop your phone screen out into an always-on-top mini window while you work or game on your PC.

---

#### 4. 1080p 60fps Phone Virtual Webcam (`Knit Camera`)
<img width="2560" height="1640" alt="1080p 60fps Virtual Webcam" src="https://github.com/user-attachments/assets/00439c3b-3b6e-4c94-b511-c54dee3d5ba8" />

- **Native Windows Virtual Camera**: Appears automatically as **`Knit Camera`** inside **Discord, OBS Studio, Zoom, Google Meet, Microsoft Teams**, and Windows Camera on both Windows 10 & Windows 11.
- **Up to 1080p @ 60fps (Wi-Fi or Fast USB)**: Use your phone's rear or front camera with hardware acceleration — and keep streaming smoothly even when your phone's screen is turned **OFF** to save battery.
- **Instant Zero-Freeze Zoom, Mirror, Rotate & Color Grading**: Smooth real-time zoom, torch/flash, instant mirror/rotation, brightness, contrast, saturation, vignette, and one-click presets (**Studio**, **Cinematic**, **B&W Ink**) — plus a direct **OBS Browser Source URL** copy button.

---

#### 5. Local Wi-Fi & USB Turbo File Transfer — PC ↔ Phone (**EXPERIMENTAL**)
<img width="2400" height="1350" alt="PC and Phone Live File Transfer" src="https://github.com/user-attachments/assets/e58da8bf-8c1e-4ace-8ab4-4dfe67fa1e18" />

- **⚠️ Experimental Feature**: Clearly marked **EXPERIMENTAL** inside the app while we continue pushing Wi-Fi & USB speeds even higher.
- **100% Local LAN & USB (`0 MB` Internet)**: Files stream directly between your PC and phone without ever using cloud servers or Internet data.
- **Live Synchronized Progress on BOTH PC & Phone**: Whether transferring **PC → Phone** or **Phone → PC**, BOTH screens display real-time transfer status, filename, direction, live speed (`MB/s`), transport badge (`LAN 4x` / `USB Turbo 4x`), ETA remaining, progress bar, and instant 2-way Cancel — plus a floating mini-pill if you switch tabs!
- **Full Folders, Up to `100 GB` & PC Approval Popup**: Pick destination folders beforehand, stage files or full folders before pressing **Start Transfer**, approve incoming transfers on PC with one click, and save received folders to your phone in a single tap.

---

### Android Companion App

#### 6. Zero-Scroll Mobile Control Hub
<p align="center">
  <img width="780" height="1688" alt="Mobile Control Hub" src="https://github.com/user-attachments/assets/e5418110-b4b8-45e7-8598-633a869eecd1" />
</p>

- **Everything Fits on One Screen**: Control PC media & Spotify volume, mute/deafen/leave Discord calls, check PC CPU/RAM/GPU temperatures, and trigger Lock PC, Display Off, Screenshot, and Two-Way Clipboard without endless scrolling.
- **Persistent Background Link + 1-Tap Exit**: Stays seamlessly connected even if swiped from Recent Apps (with a clean notification bar status and a 1-tap **Exit** button to fully shut down whenever you want).
- **Multi-PC Switching**: Switch between multiple PCs right from the top bar (`KNIT-STUDIO-PC ⇄`).

---

#### 7. Approve AI Prompts & Tasks From Anywhere
<p align="center">
  <img width="780" height="1688" alt="Mobile AI Alerts" src="https://github.com/user-attachments/assets/07d467f7-4e13-4af6-8ce2-44829af5a18b" />
</p>

- **Step Away — Even Kilometers Away**: Whether you're in the next room or miles away on **4G / 5G**, receive native Android push notifications the moment Antigravity, Claude, ChatGPT, or Gemini finishes a task or needs your input.
- **1-Tap Remote Approvals**: Approve or reject commands, pick multiple-choice answers, or send a custom reply directly from your phone — synced instantaneously to your PC.

---

#### 8. Low-Latency PC Remote Desktop — Works Locally & Kilometers Away (4G / 5G)
<p align="center">
  <img width="780" height="1688" alt="Mobile PC Remote" src="./docs/screenshots/08-mobile-pc-remote.png" />
</p>

- **Control Your PC From Anywhere on Earth**: Works seamlessly on your home Wi-Fi **AND kilometers away over 4G / 5G or any external Wi-Fi** via Knit's built-in one-click Cloudflare Tunnel or Tailscale — leave your PC running at home and control it from anywhere!
- **Full Windows Control From Your Phone**: Choose **Direct Touch** or **Trackpad** mode, pick your monitor (multi-monitor supported), tune quality (`Eco / Balanced / High`) for mobile data or Wi-Fi, stream **PC Audio** to your phone, or jump into **Landscape Fullscreen** with a collapsible edge HUD.
- **Built-In PC Hotkeys Strip**: Instant buttons for `Win`, `Alt+Tab`, `Esc`, `Backspace`, `New Line`, `Enter`, `Tab`, `Ctrl+C`, `Ctrl+V`, `Ctrl+Z`, `Desktop (Win+D)`, and arrow keys.
- **Zero-Box Direct Live Typing**: Type directly into any PC app with your phone's native keyboard — paired with a compact floating dock featuring **Send** and **New Line (`Shift+Enter`)** right underneath.

---

## Quick Setup (Under 2 Minutes)

| Step | Action |
| :---: | :--- |
| **1. Install on PC** | Download and run [`Knit-v1.0.1-Beta-Setup.exe`](https://github.com/ammarwaelai/Knit-App/releases/latest/download/Knit-v1.0.1-Beta-Setup.exe). It automatically configures **Knit**, **Knit Camera** (Virtual Webcam), and local-LAN-only firewall rules. |
| **2. Install on Android** | Download and install [`Knit-v1.0.1-Beta.apk`](https://github.com/ammarwaelai/Knit-App/releases/latest/download/Knit-v1.0.1-Beta.apk) on your Android phone (Android 7.0+). |
| **3. Connect on Local Wi-Fi** | Connect both devices to the **same Wi-Fi network** and open Knit on your phone — it auto-discovers your PC, or scan the QR code inside **Settings** once. |
| **4. Transfer Files Locally (Experimental)** | Open the **Files** tab on PC or Phone, choose your save folder, pick files or a full folder, and tap **Start Transfer** (`0 MB` Internet — or plug in a USB cable for **USB Turbo 4×**!). |
| **5. Control From Kilometers Away (4G / 5G)** | Open **Settings → Remote Control Over Internet** on your PC and click **Start Internet Link** — open or save the private link in Knit on your phone to control your PC from **anywhere in the world** over mobile data or any Wi-Fi! |

### Verify Official Release Integrity (`v1.0.1-beta` SHA-256)

Every official release binary is built cleanly from its matching immutable Git tag with **zero obfuscation**:

| Release File | Size | SHA-256 Checksum |
| :--- | :---: | :--- |
| `Knit-v1.0.1-Beta-Setup.exe` | `77.82 MB` | `8D3115D301F180F801FE0C2AB410C85CFE850963F543E89E21CC99159AD0D50E` |
| `Knit-v1.0.1-Beta.apk` (`v43`) | `438 KB` | `D061BDAD24789A845C42EAAE61DC5BA1A4E59C5CA77E9D1C10D45669072BAECF` |

Verify on Windows PowerShell:
```powershell
Get-FileHash .\Knit-v1.0.1-Beta-Setup.exe -Algorithm SHA256
Get-FileHash .\Knit-v1.0.1-Beta.apk -Algorithm SHA256
```

---

## Repository Layout & Building From Source

```text
Knit-App/
├── server.mjs                 # Core local HTTP/HTTPS/WebSocket server & security guards
├── lib/                       # Modular subsystems (TLS cert, Tunnel, ADB/mDNS, AI monitors, Discord)
├── native/                    # Windows native C# WebView2 host (KnitLauncher.cs) & WinBridge.cs
├── public/                    # 100% self-hosted bilingual EN/AR Web UI (zero external CDNs)
├── android/                   # Native Android companion app (Java, Camera2, TLS pinning, LAN engine)
├── vcam/                      # Windows user-mode Virtual Camera COM DLLs (see THIRD_PARTY_NOTICES.md)
├── build/                     # Reproducible Open-Source Windows & Android build scripts
├── tests/security-audit.mjs   # 21-check live automated security verification suite
├── .github/workflows/         # Automated Security & Integrity CI (Windows + Ubuntu)
├── SECURITY.md                # Full Threat Model & Responsible Disclosure Policy
└── LICENSE                    # GNU General Public License v3.0
```

```bash
# 1. Clone the repository
git clone https://github.com/ammarwaelai/Knit-App.git
cd Knit-App

# 2. Install runtime dependencies (only 2 lightweight packages: ws + qrcode — 0 vulnerabilities)
npm install

# 3. Run the 21-check live automated security audit suite
npm run test:security

# 4. Run Knit PC server directly from source
npm start
```

### Build Full Installers From Source (Windows PowerShell)
```powershell
npm run build-native     # Compile native WinBridge.exe
npm run build:windows    # Build standalone Windows Setup.exe (Inno Setup 6 + FFmpeg + scrcpy + WebView2)
npm run build:android    # Build signed Android APK (JDK 17 + Android SDK Build-Tools 35)
```
See [`CONTRIBUTING.md`](./CONTRIBUTING.md) and [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) for environment options and third-party attributions.

---

## License, About & Community

**Knit v1.0.1 Beta** is free, Open-Source software licensed under the **GNU General Public License v3.0 ([`LICENSE`](./LICENSE))** — crafted with care by **Ammar Wael** (**Made in Egypt 🇪🇬**).

Found a bug, have a feature idea, or want to contribute? Open a [GitHub Issue](https://github.com/ammarwaelai/Knit-App/issues), submit a Pull Request, or report security findings privately via [`SECURITY.md`](./SECURITY.md):

<p align="center">
  <a href="https://github.com/ammarwaelai/Knit-App"><img src="https://img.shields.io/badge/GitHub-Knit--App-181717?style=for-the-badge&logo=github" alt="GitHub" /></a>
  <a href="https://www.linkedin.com/in/ammarwael19/"><img src="https://img.shields.io/badge/LinkedIn-ammarwael19-0A66C2?style=for-the-badge&logo=data:image/svg%2Bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0iI2ZmZmZmZiI+PHBhdGggZD0iTTE5IDNhMiAyIDAgMCAxIDIgMnYxNGEyIDIgMCAwIDEtMiAySDVhMiAyIDAgMCAxLTItMlY1YTIgMiAwIDAgMSAyLTJoMTRtLS41IDE1LjV2LTUuM2EzLjI2IDMuMjYgMCAwIDAtMy4yNi0zLjI2Yy0uODUgMC0xLjg0LjUyLTIuMjggMS4zdi0xLjExaC0yLjc5djguMzdoMi43OXYtNC45M2MwLS43Ny42Mi0xLjQgMS4zOS0xLjRhMS40IDEuNCAwIDAgMSAxLjQgMS40djQuOTNoMi43NU02Ljg4IDguNTZhMS42OCAxLjY4IDAgMCAwIDEuNjgtMS42OGMwLS45My0uNzUtMS42OS0xLjY4LTEuNjlhMS42OSAxLjY5IDAgMCAwLTEuNjkgMS42OWMwIC45My43NiAxLjY4IDEuNjkgMS42OG0xLjM5IDkuOTR2LTguMzdINS41djguMzdoMi43N3oiLz48L3N2Zz4=" alt="LinkedIn" /></a>
  <a href="https://www.instagram.com/ammarwael.ai/"><img src="https://img.shields.io/badge/Instagram-@ammarwael.ai-E4405F?style=for-the-badge&logo=instagram&logoColor=white" alt="Instagram" /></a>
  <a href="https://www.facebook.com/ammarwaelai"><img src="https://img.shields.io/badge/Facebook-ammarwaelai-1877F2?style=for-the-badge&logo=facebook&logoColor=white" alt="Facebook" /></a>
  <a href="https://www.reddit.com/user/ammarwaell19/"><img src="https://img.shields.io/badge/Reddit-u/ammarwaell19-FF4500?style=for-the-badge&logo=reddit&logoColor=white" alt="Reddit" /></a>
</p>
