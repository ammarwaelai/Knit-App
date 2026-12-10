# Contributing to Knit

Thank you for your interest in contributing to **Knit**! Every bug report, security audit, translation fix, and pull request helps make Knit faster, safer, and better for everyone.

---

## Development Setup

### Prerequisites
- **Node.js 20+** (for the local PC server & security tests)
- **Windows 10 / 11 (x64)** with `.NET Framework 4.x` (`csc.exe` is built into Windows) to compile `WinBridge.exe` and `Knit.exe`
- **Inno Setup 6** (optional, only if building the Windows `.exe` installer)
- **JDK 17 + Android SDK Build-Tools 35 + Platform 35** (optional, only if building the Android `.apk`)

### Running the PC Server Locally
```bash
npm install
npm start
```
The local server starts on `http://127.0.0.1:7777` (and HTTPS on `7778`). Runtime secrets (`config.json` and `certs/`) are stored automatically in `%LOCALAPPDATA%\Knit\` (or overridden via `KNIT_DATA_DIR`), never in the repository folder.

### Running the Security Verification Suite
Before opening any Pull Request, **always run the automated security test suite**:
```bash
npm run test:security
```
All security checks must pass with zero regressions.

---

## Building From Source

### 1. Build Windows Native Helper (`WinBridge.exe`)
```powershell
npm run build-native
```

### 2. Build Full Windows Installer (`dist/Knit-v<version>-Setup.exe`)
Make sure `node`, `ffmpeg`, `scrcpy`, WebView2 SDK assemblies, and Inno Setup 6 (`ISCC.exe`) are available on `PATH` or configured via environment variables (`KNIT_FFMPEG`, `KNIT_SCRCPY_DIR`, `KNIT_WV2_DIR`, `KNIT_CLOUDFLARED`), then run:
```powershell
powershell -ExecutionPolicy Bypass -File build/build-windows.ps1
```

### 3. Build Android APK (`dist/Knit-v<version>.apk`)
Set `JAVA_HOME` (JDK 17+) and `ANDROID_HOME` (SDK with `build-tools/35.0.0` and `platforms/android-35`), then run:
```powershell
# Optional: supply your own release keystore password via environment variable
# $env:KNIT_KEYSTORE_PASS = "your-local-password"
powershell -ExecutionPolicy Bypass -File build/build-apk.ps1
```
*(If `build/knit-beta.keystore` is absent, the script generates a local debug/dev keystore in `build/knit-dev.keystore` automatically — never commit `.keystore` files to Git!)*

---

## Pull Request Guidelines
1. **Security First**: Never disable authentication, Host/Origin validation, TLS pinning, path containment, or input allowlists.
2. **Zero Hardcoded Secrets or Personal Paths**: Never commit `config.json`, `certs/`, `.keystore`, `.pem`, or hardcoded machine-specific user profile paths.
3. **Keep Knit Lightweight**: Avoid adding heavy npm dependencies or background polling loops that bloat RAM or battery usage.
4. **Bilingual UI (EN + AR)**: If you add new UI text in `public/index.html` or `public/js/app.js`, please add both English and Arabic entries to `public/js/i18n.js`.
5. **License**: By contributing, you agree that your contributions are licensed under **GNU GPL-3.0-or-later** (see [`LICENSE`](./LICENSE)).
