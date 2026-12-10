# Third-Party Notices & Bundled Components

Knit itself is licensed under the **GNU General Public License v3.0 (GPL-3.0-or-later)** (see [`LICENSE`](./LICENSE)).

Knit also uses or bundles the following open-source / platform components in its Windows installer (`Knit-v1.0.1-Beta-Setup.exe`):

| Component | Purpose | License / Upstream |
| :--- | :--- | :--- |
| **[Node.js](https://nodejs.org/)** | Runs Knit's local HTTP/HTTPS/WebSocket server | MIT License |
| **[ws](https://github.com/websockets/ws)** | High-performance WebSocket server for Node.js | MIT License |
| **[qrcode](https://github.com/soldair/node-qrcode)** | Local pairing QR code generation | MIT License |
| **[scrcpy](https://github.com/Genymobile/scrcpy) & Android Platform Tools (`adb`)** | Wireless & USB Android screen mirroring and input control | Apache License 2.0 |
| **[FFmpeg](https://ffmpeg.org/)** | Low-latency H.264/audio stream processing for Virtual Camera & Remote Audio | LGPL / GPL |
| **[UnityCapture](https://github.com/schellingb/UnityCapture)** (`UnityCaptureFilter32.dll`, `UnityCaptureFilter64.dll`) | Open-source DirectShow Virtual Webcam filters for Windows 10 compatibility | MIT License |
| **[cloudflared](https://github.com/cloudflare/cloudflared)** | Optional user-initiated encrypted HTTPS/WSS Quick Tunnel for outside-home PC Remote | Apache License 2.0 |
| **[Microsoft Edge WebView2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)** | Lightweight native Windows desktop UI host | Microsoft Software License Terms |

---

## Virtual Camera Binaries (`vcam/`)

The `vcam/` directory contains the three prebuilt Windows Virtual Camera COM DLLs registered during installation:

- **`UnityCaptureFilter64.dll`** (`157,696 bytes`) — Upstream open-source 64-bit DirectShow filter from `schellingb/UnityCapture`  
  `SHA-256: 72812F5363D8ECB45632253F8C8C888844B1B62E27616F3C8CC21064CCDE25E5`
- **`UnityCaptureFilter32.dll`** (`168,448 bytes`) — Upstream open-source 32-bit DirectShow filter from `schellingb/UnityCapture`  
  `SHA-256: AA3EBDF03DEA7F3AAB3DD7B724751F49ED71672256B57C6A19AA6809CABF30BA`
- **`KnitCameraSource.dll`** (`210,944 bytes`) — Windows 11 Media Foundation FrameServer Virtual Camera COM source reading NV12 frames from Knit's owner-only local named pipe `\\.\pipe\NexusHub_VCamNV12`  
  `SHA-256: F82455106FD691AAB5F0084063BC9F51BEC4C9AB00103BC0BBAF09BADBFFAF85`

*(Knit's installer does **not** install any kernel-mode driver `.sys` — all virtual camera filters run strictly in standard user-mode COM / FrameServer.)*
