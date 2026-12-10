import { DICT } from './i18n.js';
import { initSumieBackground } from './sumie-bg.js';
import { sumiIcon, hydrateSumiIcons } from './sumi-icons.js';

const $ = (id) => document.getElementById(id);
const qsAll = (sel) => Array.from(document.querySelectorAll(sel));

function setSlotIcon(id, iconName, cls = 'btn-ico') {
  const el = typeof id === 'string' ? $(id) : id;
  if (!el) return;
  const sig = `${iconName}|${cls}`;
  if (el.dataset.icoSig === sig) return;
  el.dataset.icoSig = sig;
  el.innerHTML = sumiIcon(iconName, cls);
}

function setHtmlIfChanged(el, sig, html) {
  if (!el) return;
  if (el.dataset.domSig === sig) return;
  el.dataset.domSig = sig;
  el.innerHTML = html;
}

// Hydrate every bespoke Sumi-e SVG icon slot across the DOM
hydrateSumiIcons(document);

// ==================== STATE ====================
let token = new URLSearchParams(location.search).get('token') || localStorage.getItem('nexus_token') || '';
if (new URLSearchParams(location.search).get('token')) {
  localStorage.setItem('nexus_token', token);
  history.replaceState({}, '', location.pathname + location.hash);
}

const isNativeAndroidApp = typeof window.KnitNative === 'object' && window.KnitNative !== null;
const isMobileDevice = isNativeAndroidApp || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
document.body.classList.add(isMobileDevice ? 'client-mobile' : 'client-desktop');
if (isNativeAndroidApp) document.body.classList.add('knit-native-app');

let lang = localStorage.getItem('nexus_lang') || 'en';
// Mobile is ALWAYS locked to ultra-lightweight Eco mode for buttery-smooth performance!
let ecoMode = isMobileDevice ? true : (localStorage.getItem('nexus_eco') === '1');
let darkMode = localStorage.getItem('nexus_dark') !== '0';
let showAntigravity = localStorage.getItem('nexus_show_ag') !== '0';
let aiNotifyEnabled = localStorage.getItem('knit_ai_notify') !== '0';
let aiNotifyDone = localStorage.getItem('knit_ai_notify_done') !== '0';
let aiNotifyPrompts = localStorage.getItem('knit_ai_notify_prompts') !== '0';
let startWithWindows = false;
let autoStartTunnel = false;
let lastAiAlerts = { active: [], history: [], pendingCount: 0 };
let lastAiAlertsSig = '';
const popupAiAlerts = new Map(); // alertId -> { alert, timer }
let activeView = 'hub';
let ws = null;
let myClientId = null;
let connInfo = null;
let audioTarget = 'all'; // 'all' | 'spotify'
let lastAudio = { volume: 50, muted: false, peak: 0 };
let lastMedia = null;
let lastDiscord = null;
let lastSys = null;
let lastAg = null;
let lastAi = null;
let activeAiTab = localStorage.getItem('knit_ai_tab') || 'antigravity';
let wsReconnectTimer = null;
let wsKeepaliveTimer = null;
let lastCam = null;
let lastAndroidData = null;
let volDragging = false;
let seekDragging = false;
let mediaTimeline = { posSec: 0, durSec: 0, playing: false, canSeek: false, updatedAt: 0 };
let lastMediaPlaying = false;
let currentArtKey = '';
let toastTimer = null;

// PC Remote state (OFF by default -> 0 KB/s network & 0% CPU until user taps Start!)
let pcStreamEnabled = false;
const isLocalhostPc = (location.hostname === '127.0.0.1' || location.hostname === 'localhost');
let pcAudioEnabled = isLocalhostPc ? false : (localStorage.getItem('knit_pc_audio') !== '0');
let pcAudioCtx = null;
let pcAudioNextTime = 0;
let phoneAudioEnabled = (() => { try { return localStorage.getItem('knit_phone_audio') !== '0'; } catch { return true; } })();
let phoneAudioVol = (() => {
  try {
    const raw = localStorage.getItem('knit_phone_audio_vol');
    if (raw === null || raw === '') return 100;
    const v = Number(raw);
    return Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : 100;
  } catch { return 100; }
})();
let phoneAudioCtx = null;
let phoneAudioGain = null;
let phoneAudioNextTime = 0;
let browserZoomApplying = false;
let browserZoomQueued = null;
let pubZoomDragging = false;
let rcamZoomDragging = false;
let lastRcamZoomSentAt = 0;
let rcamZoomTimer = null;
let rcamZoomPendingVal = null;
let pcMonitor = 0;
let pcTouchMode = 'direct'; // 'direct' | 'trackpad'
let pcRightClickArmed = false;
let pcFrameCount = 0;
let pcBytesRecv = 0;
let pcFpsTick = performance.now();
let pcDecoding = false;

// Android H.264 WebCodecs state
let h264Decoder = null;
let h264Configured = false;
let h264ConfigChunk = null;
let phoneWidth = 0;
let phoneHeight = 0;
let phoneDecodingPng = false;
let lastKnownPhoneIp = '';
let phonePipWin = null;
const phoneBezelEl = $('phone-bezel');
const phoneScreenWrapEl = $('phone-screen-wrap');
const phonePlaceholderEl = $('phone-placeholder');
const phonePlaceholderTextEl = $('phone-placeholder-text');
const phoneFloatDockedEl = $('phone-float-docked');
const phoneHudShotBtn = $('btn-hud-phone-shot');
const phoneHudFloatBtn = $('btn-hud-phone-float');
const phoneHudFullBtn = $('btn-hud-phone-full');

// Live Phone Camera state (Native Android Camera2 Service OR Hardware WebCodecs H.264 30/60fps + JPEG fallback)
let nativeCamRunning = false;
function getNativeWsUrl() {
  const host = location.hostname || '';
  const isLoop = host === '127.0.0.1' || host === 'localhost';
  const isPublicTunnel = !isLoop && !/^(?:192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[0-1])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(host);
  if (isPublicTunnel && location.protocol === 'https:') {
    return `wss://${location.host}/ws?token=${encodeURIComponent(token)}`;
  }
  if (!isLoop && location.protocol === 'https:') {
    const sport = connInfo?.httpsPort || Number(location.port) || 7778;
    return `wss://${host}:${sport}/ws?token=${encodeURIComponent(token)}`;
  }
  const port = connInfo?.httpPort || (location.protocol === 'https:' ? 7777 : Number(location.port) || 7777);
  return `ws://${host}:${port}/ws?token=${encodeURIComponent(token)}`;
}
let camRole = isMobileDevice ? 'phone' : 'pc';
let camPubStream = null;
let camPublishing = false;
let camWakeLock = null;
let camH264Decoder = null;
let camH264Codec = '';
let camH264NeedKey = true;
let camH264Ts = 0;
let camWatchMode = 'h264'; // 'h264' (Software WebCodecs) | 'mjpeg' (FFmpeg Universal Fallback)
let lastCamH264RecvAt = 0;
let lastCamDecodedAt = 0;
let camWatchStartedAt = 0;
let camFreezeRecoveries = 0;
let lastCamKfReqAt = 0;
let camState = {
  facing: 'back',
  deviceId: '',
  torch: false,
  torchSupported: false,
  mirror: false,
  rotate: 0,
  autoRotate: 0,
  resolution: '720p',
  fps: 30,
  zoom: 1,
  zoomRange: null,
  audio: false,
  cameras: [],
};

// Interactive Sumi-e Ink Wash & Crimson Calligraphy Background Engine
const sumieBg = initSumieBackground($('sumie-bg'), $('main-scroll'));

// ==================== HELPERS ====================
function t(key) {
  return (DICT[lang] || DICT.ar)[key] ?? DICT.en[key] ?? key;
}

function haptic(ms = 12) {
  try {
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    navigator.vibrate?.(ms);
  } catch {}
}

function toast(msg, kind = '') {
  const el = $('toast');
  $('toast-msg').textContent = msg;
  el.className = 'toast-island show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function fmtNum(n) {
  const v = Number(n || 0);
  if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
  if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
  if (v >= 1e3) return (v / 1e3).toFixed(1) + 'K';
  return String(v);
}

function escHtml(s = '') {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ==================== CLICK-TO-REVEAL IP PRIVACY SHIELD ====================
const IP_EYE_OPEN_SVG = '<svg class="ip-eye-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const IP_EYE_OFF_SVG = '<svg class="ip-eye-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.9 10.9 0 0 1 12 18.5C5.8 18.5 2 12 2 12a18.6 18.6 0 0 1 5.06-5.94"/><path d="M9.9 4.24A10.9 10.9 0 0 1 12 5.5c6.2 0 10 6.5 10 6.5a18.7 18.7 0 0 1-3.16 4.19"/><line x1="2" y1="2" x2="22" y2="22"/></svg>';

function maskIpInText(str = '') {
  return String(str).replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '•••.•••.•••.•••');
}

function renderSecretIpEl(el) {
  if (!el) return;
  const raw = el.dataset.rawVal || '';
  const masked = el.dataset.maskedVal || maskIpInText(raw);
  const revealed = el.dataset.revealed === '1';
  el.classList.add('ip-secret');
  el.classList.toggle('revealed', revealed);
  el.classList.toggle('masked', !revealed);
  const hint = revealed
    ? (lang === 'ar' ? 'إخفاء' : 'Hide')
    : (lang === 'ar' ? 'اضغط للإظهار' : 'Click to reveal');
  el.title = revealed
    ? (lang === 'ar' ? 'اضغط لإخفاء العنوان' : 'Click to hide IP')
    : (lang === 'ar' ? 'اضغط لإظهار الـ IP' : 'Click to reveal IP');

  if (el.id === 'topbar-quick-info') {
    el.innerHTML = `${revealed ? IP_EYE_OPEN_SVG : IP_EYE_OFF_SVG}<span>${escHtml(revealed ? raw : masked)}</span>`;
  } else if (el.classList.contains('ip-inline-secret')) {
    el.textContent = revealed ? raw : masked;
  } else {
    el.innerHTML = `<span class="ip-secret-val">${escHtml(revealed ? raw : masked)}</span><span class="ip-secret-hint">${revealed ? IP_EYE_OPEN_SVG : IP_EYE_OFF_SVG}<span>${escHtml(hint)}</span></span>`;
  }
}

function setSecretIpField(el, rawVal, maskedVal = '') {
  if (!el) return;
  el.dataset.rawVal = rawVal || '';
  el.dataset.maskedVal = maskedVal || maskIpInText(rawVal || '');
  if (el.dataset.revealed !== '1') el.dataset.revealed = '0';
  if (!el.dataset.secretBound) {
    el.dataset.secretBound = '1';
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      haptic(8);
      el.dataset.revealed = el.dataset.revealed === '1' ? '0' : '1';
      renderSecretIpEl(el);
    });
  }
  renderSecretIpEl(el);
}

document.addEventListener('click', (e) => {
  const inlineIp = e.target?.closest?.('.ip-inline-secret');
  if (!inlineIp) return;
  e.stopPropagation();
  haptic(8);
  inlineIp.dataset.revealed = inlineIp.dataset.revealed === '1' ? '0' : '1';
  renderSecretIpEl(inlineIp);
});

async function api(path, method = 'GET', body = null) {
  const headers = {};
  if (token) headers['X-Nexus-Token'] = token;
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { method, headers, credentials: 'same-origin', body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function wsSend(obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}
window.wsSend = wsSend;

// ==================== I18N, ECO MODE, DARK MODE & PERSISTENT SETTINGS ====================
function syncPrefControlsUi() {
  if ($('toggle-start-windows')) $('toggle-start-windows').checked = startWithWindows;
  if ($('toggle-auto-tunnel')) $('toggle-auto-tunnel').checked = autoStartTunnel;
  if ($('toggle-dark-mode')) $('toggle-dark-mode').checked = darkMode;
  if ($('toggle-show-ag')) $('toggle-show-ag').checked = showAntigravity;
  if ($('toggle-ai-notify')) $('toggle-ai-notify').checked = aiNotifyEnabled;
  if ($('toggle-ai-notify-done')) $('toggle-ai-notify-done').checked = aiNotifyDone;
  if ($('toggle-ai-notify-prompts')) $('toggle-ai-notify-prompts').checked = aiNotifyPrompts;
  $('pref-ai-notify-sub')?.classList.toggle('disabled', !aiNotifyEnabled);
  qsAll('#pref-lang-switch [data-set-lang]').forEach((b) =>
    b.classList.toggle('active', b.dataset.setLang === lang)
  );
  qsAll('#pref-eco-switch [data-set-eco]').forEach((b) =>
    b.classList.toggle('active', (b.dataset.setEco === '1') === ecoMode)
  );
}

function applyDarkMode() {
  document.body.classList.toggle('dark-mode', darkMode);
  if ($('toggle-dark-mode')) $('toggle-dark-mode').checked = darkMode;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', darkMode ? '#0f0c0b' : '#f2eadb');
  if (phonePipWin && !phonePipWin.closed) {
    phonePipWin.document.body.classList.toggle('dark-mode', darkMode);
  }
  sumieBg?.setDarkMode(darkMode);
}

function applyShowAntigravity() {
  document.body.classList.toggle('hide-ag', !showAntigravity);
  if ($('toggle-show-ag')) $('toggle-show-ag').checked = showAntigravity;
  if (!showAntigravity && activeView === 'ag') {
    switchView('hub');
  }
}

function applySettingsFromServer(s) {
  if (!s || typeof s !== 'object') return;
  if (typeof s.darkMode === 'boolean' && s.darkMode !== darkMode) {
    darkMode = s.darkMode;
    localStorage.setItem('nexus_dark', darkMode ? '1' : '0');
    applyDarkMode();
  }
  if (typeof s.showAntigravity === 'boolean') {
    showAntigravity = s.showAntigravity;
    localStorage.setItem('nexus_show_ag', showAntigravity ? '1' : '0');
    applyShowAntigravity();
  }
  if (typeof s.aiNotifyEnabled === 'boolean') {
    aiNotifyEnabled = s.aiNotifyEnabled;
    localStorage.setItem('knit_ai_notify', aiNotifyEnabled ? '1' : '0');
  }
  if (typeof s.aiNotifyDone === 'boolean') {
    aiNotifyDone = s.aiNotifyDone;
    localStorage.setItem('knit_ai_notify_done', aiNotifyDone ? '1' : '0');
  }
  if (typeof s.aiNotifyPrompts === 'boolean') {
    aiNotifyPrompts = s.aiNotifyPrompts;
    localStorage.setItem('knit_ai_notify_prompts', aiNotifyPrompts ? '1' : '0');
  }
  if ((s.language === 'ar' || s.language === 'en') && s.language !== lang) {
    lang = s.language;
    localStorage.setItem('nexus_lang', lang);
    applyLang();
  }
  if (!isMobileDevice && typeof s.ecoMode === 'boolean' && s.ecoMode !== ecoMode) {
    ecoMode = s.ecoMode;
    localStorage.setItem('nexus_eco', ecoMode ? '1' : '0');
    applyEco();
  }
  if (typeof s.startWithWindows === 'boolean') {
    startWithWindows = s.startWithWindows;
  }
  if (typeof s.autoStartTunnel === 'boolean') {
    autoStartTunnel = s.autoStartTunnel;
  }
  if (typeof s.firstRunDiscordDone === 'boolean') {
    if (s.firstRunDiscordDone) {
      localStorage.setItem('knit_first_run_discord_v1', '1');
      hideDiscordOnboardingImmediate();
    } else {
      maybeShowDiscordOnboarding();
      renderDiscordOnboarding();
    }
  }
  if (isNativeAndroidApp && window.KnitNative?.setSelectorLang) {
    try { window.KnitNative.setSelectorLang(lang); } catch {}
  }
  syncPrefControlsUi();
}

// ==================== FIRST-RUN PC DISCORD ATTENTION OVERLAY ====================
let onbLang = 'en';
let onbShownOnce = false;

const ONB_COPY = {
  en: {
    dir: 'ltr',
    badge: 'ATTENTION • QUICK FIRST-TIME SETUP',
    langBtn: 'العربية',
    title: 'Enable One-Tap Discord & Phone Controls',
    lead: 'Complete these quick one-time steps so <strong>Discord Mute / Deafen / Disconnect</strong> and seamless background <strong>Copy from Phone</strong> work effortlessly.',
    step1: 'Head to <code>Discord › User Settings › System › Custom Keybinds</code>',
    step2: 'Click <strong>Add a Keybind</strong> <strong>3 times</strong> and select:<br/><span class="onb-tags"><span class="onb-tag">Toggle Mute</span><span class="onb-tag">Toggle Deafen</span><span class="onb-tag">Disconnect from Voice Channel</span></span>',
    step3: 'Assign your preferred shortcut key for each one — <strong>Knit will detect them automatically!</strong>',
    step4: 'On your <strong>Knit Phone App</strong>, tap <strong>Enable (1 Tap)</strong> in the quick prompt (or <code>Settings</code>) once — so your PC can copy from WhatsApp/any app in the background automatically, and take Phone Screenshots anytime inside <strong>Phone Mirror</strong>!',
    ready: 'Knit Engine is loaded and ready — choose an option below to enter Knit.',
    btnAssigned: "I've Assigned Them",
    btnLater: "I'll Do That Later",
  },
  ar: {
    dir: 'rtl',
    badge: 'تنبيه مهم • إعداد سريع لأول مرة',
    langBtn: 'English',
    title: 'تفعيل التحكم السريع في ديسكورد والموبايل',
    lead: 'أكمل الخطوات البسيطة دي مرة واحدة فقط عشان <strong>أزرار ديسكورد (Mute / Deafen / Disconnect)</strong> والنسخ التلقائي من الموبايل في الخلفية يشتغلوا بضغطة واحدة.',
    step1: 'افتح <code dir="ltr">Discord › User Settings › System › Custom Keybinds</code>',
    step2: 'اضغط على <strong>Add a Keybind</strong> <strong>3 مرات</strong> واختر:<br/><span class="onb-tags" dir="ltr"><span class="onb-tag">Toggle Mute</span><span class="onb-tag">Toggle Deafen</span><span class="onb-tag">Disconnect from Voice Channel</span></span>',
    step3: 'عيّن الاختصار المفضّل لكل وظيفة — و<strong>Knit هيلقط الاختصارات تلقائياً!</strong>',
    step4: 'في تطبيق <strong>Knit على موبايلك</strong>، اضغط <strong>تفعيل (ضغطة واحدة)</strong> في رسالة الترحيب (أو من <code>الإعدادات</code>) مرة واحدة بس — عشان الكمبيوتر ينسخ من واتساب وأي تطبيق في الخلفية تلقائياً، وتاخد سكرين شوت للموبايل من جوا <strong>شاشة الموبايل (Phone Mirror)</strong> في أي وقت!',
    ready: 'محرك Knit جاهز للعمل الآن في الخلفية — اختر أحد الخيارات بالأسفل للدخول.',
    btnAssigned: 'قمت بتعيينها بالفعل',
    btnLater: 'سأفعل ذلك لاحقاً',
  },
};

function renderDiscordOnboarding() {
  const c = ONB_COPY[onbLang] || ONB_COPY.en;
  const card = $('onb-card');
  if (!card) return;
  card.setAttribute('dir', c.dir);
  $('onb-badge').textContent = c.badge;
  $('onb-lang-lbl').textContent = c.langBtn;
  $('onb-title').textContent = c.title;
  $('onb-lead').innerHTML = c.lead;
  $('onb-step-1').innerHTML = c.step1;
  $('onb-step-2').innerHTML = c.step2;
  $('onb-step-3').innerHTML = c.step3;
  if ($('onb-step-4')) $('onb-step-4').innerHTML = c.step4;
  const engineReady = !!(ws && ws.readyState === 1);
  $('onb-ready-txt').textContent = engineReady
    ? c.ready
    : (onbLang === 'ar' ? 'جاري تجهيز محرك Knit في الخلفية...' : 'Loading Knit Engine in the background...');
  $('btn-onb-assigned').textContent = c.btnAssigned;
  $('btn-onb-later').textContent = c.btnLater;
}

function hideDiscordOnboardingImmediate() {
  const ov = $('discord-onboarding-overlay');
  if (ov) {
    ov.classList.add('hidden');
    ov.classList.remove('closing');
  }
}

function maybeShowDiscordOnboarding() {
  if (isMobileDevice || onbShownOnce) return;
  if (localStorage.getItem('knit_first_run_discord_v1') === '1') return;
  const ov = $('discord-onboarding-overlay');
  if (!ov) return;
  onbShownOnce = true;
  onbLang = lang === 'ar' ? 'ar' : 'en';
  renderDiscordOnboarding();
  ov.classList.remove('hidden', 'closing');
}

function finishDiscordOnboarding(detectNow) {
  localStorage.setItem('knit_first_run_discord_v1', '1');
  const ov = $('discord-onboarding-overlay');
  if (ov) {
    ov.classList.add('closing');
    setTimeout(() => hideDiscordOnboardingImmediate(), 220);
  }
  saveAppSettings({ firstRunDiscordDone: true }, false);
  if (detectNow) {
    api('/api/discord/keybinds/autodetect', 'POST', {}).then((r) => {
      if (r?.discord) updateDiscordUi(r.discord);
    }).catch(() => {});
  }
}

$('btn-onb-lang')?.addEventListener('click', () => {
  onbLang = onbLang === 'en' ? 'ar' : 'en';
  renderDiscordOnboarding();
});
$('btn-onb-assigned')?.addEventListener('click', () => finishDiscordOnboarding(true));
$('btn-onb-later')?.addEventListener('click', () => finishDiscordOnboarding(false));

async function saveAppSettings(patch, showToast = false) {
  try {
    const r = await api('/api/settings', 'POST', patch);
    if (r?.settings) applySettingsFromServer(r.settings);
    if (showToast) toast(t('toastSettingsSaved'), 'ok');
  } catch (e) {
    if (showToast) toast(e.message, 'err');
  }
}

function syncDynamicLangUi() {
  // Connection pill
  if ($('conn-text')) {
    $('conn-text').textContent = (ws && ws.readyState === 1) ? t('statusConnected') : t('statusReconnecting');
  }
  // Audio scope + Media + Discord + Resources + Antigravity + Camera + Tunnel
  applyAudioTargetUi(audioTarget);
  applyAudioUi(lastAudio);
  if (lastMedia) applyMediaUi(lastMedia);
  if (lastDiscord) updateDiscordUi(lastDiscord);
  if ($('dc-cfg-badge') && $('dc-cfg-badge').classList.contains('green')) {
    $('dc-cfg-badge').innerHTML = `<span class="live-dot-pip"></span><span>${escHtml(t('dcAutoSyncedBadge'))}</span>`;
  }
  if (lastSys) applyPcResourcesUi(lastSys);
  if (lastAg) updateAntigravityUi(lastAg);
  if (lastAi) updateAiHubUi(lastAi);
  lastAiAlertsSig = '';
  renderAiAlertsUi(lastAiAlerts);
  renderAiPopupStack();
  syncOverlayPermUi();
  if (lastCam) updateCameraMetaUi(lastCam);
  if (connInfo) {
    if ($('https-url-text')) {
      if (connInfo.httpsUrl) setSecretIpField($('https-url-text'), connInfo.httpsUrl);
      else $('https-url-text').textContent = t('notEnabled');
    }
    if (connInfo.tunnel) applyTunnelUi(connInfo.tunnel);
  }
  qsAll('.ip-secret').forEach((el) => renderSecretIpEl(el));
  // PC Remote dynamic button labels (preserving bespoke Sumi-e SVG icons!)
  if ($('btn-pc-power-lbl')) $('btn-pc-power-lbl').textContent = pcStreamEnabled ? t('pcStopBtn') : t('pcStartBtn');
  setSlotIcon('btn-pc-power-ico', pcStreamEnabled ? 'stop' : 'play');
  if (!pcStreamEnabled && $('pc-fps-badge')) $('pc-fps-badge').textContent = t('pcStoppedBadge');
  if ($('btn-pc-touch-lbl')) $('btn-pc-touch-lbl').textContent = pcTouchMode === 'direct' ? t('touchDirect') : t('touchTrackpad');
  setSlotIcon('btn-pc-touch-ico', pcTouchMode === 'direct' ? 'touch' : 'trackpad');
  if ($('btn-fs-touch-lbl')) $('btn-fs-touch-lbl').textContent = pcTouchMode === 'direct' ? t('fsTouch') : t('fsPad');
  setSlotIcon('btn-fs-touch-ico', pcTouchMode === 'direct' ? 'touch' : 'trackpad');
  if ($('btn-fs-fill-lbl')) $('btn-fs-fill-lbl').textContent = pcFillScreen ? t('fsFill') : t('fsOrig');
  setSlotIcon('btn-fs-fill-ico', pcFillScreen ? 'fill' : 'fit');
  syncPcAudioButtons();
  syncPhoneAudioButtons();

  // Phone Mirror dynamic labels
  if (phonePlaceholderTextEl && !phoneWidth) {
    phonePlaceholderTextEl.textContent = t('noPhoneFound');
  }
  if ($('phone-stream-badge') && !phoneWidth && $('btn-android-stop')?.classList.contains('hidden')) {
    $('phone-stream-badge').textContent = t('phoneIdleBadge');
  }
  if ($('btn-phone-float')) {
    const isFloating = !!(phonePipWin && !phonePipWin.closed);
    const sp = $('btn-phone-float').querySelector('span[data-i18n]') || $('btn-phone-float').querySelector('span');
    if (sp) sp.textContent = isFloating ? t('phoneFloatCloseBtn') : t('phoneFloatBtn');
  }
  if ($('btn-phone-fullscreen')) {
    const isFs = document.fullscreenElement === phoneScreenWrapEl || phoneScreenWrapEl?.classList.contains('pseudo-fs');
    const sp = $('btn-phone-fullscreen').querySelector('span[data-i18n]') || $('btn-phone-fullscreen').querySelector('span');
    if (sp) sp.textContent = isFs ? t('phoneExitFullBtn') : t('phoneFullBtn');
  }
  if ($('btn-adb-qr-lbl')) {
    const qrOpen = !$('adb-qr-panel')?.classList.contains('hidden');
    $('btn-adb-qr-lbl').textContent = qrOpen ? t('adbQrHideBtn') : t('adbQrShowBtn');
  }
  if ($('btn-adb-code-lbl')) {
    const codeOpen = !$('adb-code-panel')?.classList.contains('hidden');
    $('btn-adb-code-lbl').textContent = codeOpen ? t('adbCodeHideBtn') : t('adbCodeShowBtn');
  }
  if (lastAndroidData) renderAndroidDevices(lastAndroidData);

  // Camera Publisher & PC Live Cam toggle dynamic labels
  syncPhonePublisherUi();
  syncPcCamToggleBtn(!!lastCam?.online);
  if (typeof renderFilesUi === 'function') renderFilesUi();
  if (typeof renderFtApprovalStack === 'function') renderFtApprovalStack();
}

function applyLang() {
  const d = DICT[lang] || DICT.ar;
  document.documentElement.lang = lang;
  document.documentElement.dir = d.dir;
  if (phonePipWin && !phonePipWin.closed) {
    try {
      phonePipWin.document.documentElement.lang = lang;
      phonePipWin.document.documentElement.dir = d.dir;
    } catch {}
  }
  $('btn-lang').textContent = lang === 'ar' ? 'EN' : 'عربي';
  if ($('ov-onb-lang-lbl')) $('ov-onb-lang-lbl').textContent = lang === 'ar' ? 'English' : 'العربية';
  if ($('ov-onb-card')) $('ov-onb-card').setAttribute('dir', d.dir);

  qsAll('[data-i18n]').forEach((el) => {
    const k = el.getAttribute('data-i18n');
    if (d[k] !== undefined) el.textContent = d[k];
  });
  qsAll('[data-i18n-html]').forEach((el) => {
    const k = el.getAttribute('data-i18n-html');
    if (d[k] !== undefined) el.innerHTML = d[k];
  });
  qsAll('[data-i18n-placeholder]').forEach((el) => {
    const k = el.getAttribute('data-i18n-placeholder');
    if (d[k] !== undefined) el.placeholder = d[k];
  });
  qsAll('[data-i18n-title]').forEach((el) => {
    const k = el.getAttribute('data-i18n-title');
    if (d[k] !== undefined) el.title = d[k];
  });

  // Desktop PC App ONLY: clipboard quick actions target the Android Phone!
  if (!isMobileDevice) {
    const getSpan = $('btn-act-clip-get')?.querySelector('span[data-i18n]');
    const sendSpan = $('btn-act-clip-send')?.querySelector('span[data-i18n]');
    if (getSpan && d.actClipGetPc) getSpan.textContent = d.actClipGetPc;
    if (sendSpan && d.actClipSendPc) sendSpan.textContent = d.actClipSendPc;
  }

  applyEco();
  updateTopbarTitle();
  if (isNativeAndroidApp && window.KnitNative?.setSelectorLang) {
    try { window.KnitNative.setSelectorLang(lang); } catch {}
  }
  syncPrefControlsUi();
  syncDynamicLangUi();
}

function applyEco() {
  if (isMobileDevice) ecoMode = true;
  document.body.classList.toggle('eco-mode', ecoMode);
  if (!isMobileDevice && $('btn-eco')) {
    if ($('btn-eco-lbl')) $('btn-eco-lbl').textContent = ecoMode ? t('ecoOn') : t('eco60');
    setSlotIcon('btn-eco-ico', ecoMode ? 'leaf' : 'bolt');
    $('btn-eco').classList.toggle('active', !ecoMode);
  }
  sumieBg?.setEco(ecoMode);
  if (isNativeAndroidApp && window.KnitNative?.setSelectorLang) {
    try { window.KnitNative.setSelectorLang(lang); } catch {}
  }
  syncPrefControlsUi();
}

function updateTopbarTitle() {
  const map = { hub: 'navHub', pc: 'navPc', phone: 'navPhone', cam: 'navCam', files: 'navFiles', ag: 'navAg', connect: 'navConnect', about: 'navAbout' };
  const key = map[activeView] || 'navHub';
  $('topbar-title').textContent = t(key) || 'Knit';
}

// ==================== BENTO SPOTLIGHT EFFECT ====================
document.addEventListener('pointermove', (e) => {
  if (ecoMode || isMobileDevice) return;
  const card = e.target.closest?.('.card');
  if (!card) return;
  const r = card.getBoundingClientRect();
  card.style.setProperty('--mx', `${e.clientX - r.left}px`);
  card.style.setProperty('--my', `${e.clientY - r.top}px`);
}, { passive: true });

// Build 14 EQ bars
const eqContainer = $('eq-bars');
const eqBars = [];
for (let i = 0; i < 14; i++) {
  const b = document.createElement('div');
  b.className = 'eq-bar';
  eqContainer.appendChild(b);
  eqBars.push(b);
}
let eqTick = 0;
let eqAtRest = true;
setInterval(() => {
  if (document.hidden || activeView !== 'hub') return;
  const peak = lastAudio.muted ? 0 : (lastAudio.peak || 0);
  const active = lastMediaPlaying || peak > 0.015;
  if (!active) {
    if (!eqAtRest) {
      for (let i = 0; i < eqBars.length; i++) eqBars[i].style.transform = 'scaleY(0.18)';
      eqAtRest = true;
    }
    return;
  }
  eqAtRest = false;
  eqTick += isMobileDevice ? 0.45 : 0.35;
  const boost = Math.max(0.28, Math.min(1, peak * 3.8 + 0.18));
  for (let i = 0; i < eqBars.length; i++) {
    const wave = 0.5 + 0.5 * Math.sin(eqTick + i * 0.72) * Math.cos(eqTick * 0.6 - i * 0.3);
    const scale = (0.18 + wave * 0.82 * boost).toFixed(2);
    eqBars[i].style.transform = `scaleY(${scale})`;
  }
}, isMobileDevice ? 140 : 95);

// ==================== NAVIGATION ====================
function switchView(view) {
  if (!view) return;
  // Platform-specific & optional tab guards
  if (!isMobileDevice && view === 'pc') view = 'hub';
  if (isMobileDevice && view === 'phone') view = 'hub';
  if (!showAntigravity && view === 'ag') view = 'hub';
  haptic(8);
  activeView = view;
  document.body.classList.toggle('viewing-pc', view === 'pc');
  qsAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${view}`));
  qsAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  updateTopbarTitle();
  syncFtFloatingPillVisibility();

  // Demand-driven streaming: 0 KB/s & 0% CPU whenever PC Remote is OFF or user leaves the tab!
  if (view !== 'pc' && pcStreamEnabled) {
    setPcStreamEnabled(false, true);
  } else {
    wsSend({ type: 'sub_pc_screen', enabled: view === 'pc' && pcStreamEnabled, config: getPcStreamCfg() });
  }
  // Keep phone screen subscribed if Floating PiP Window is open even when switching main NexusHub tabs!
  const subPhone = view === 'phone' || !!(phonePipWin && !phonePipWin.closed);
  wsSend({ type: 'sub_phone_screen', enabled: subPhone });
  wsSend({ type: 'sub_phone_audio', enabled: subPhone && phoneAudioEnabled });
  if (!subPhone) resetPhoneAudioQueue();

  if (view === 'hub') {
    if (lastSys) applyPcResourcesUi(lastSys);
    if (lastMedia) applyMediaUi(lastMedia);
    if (lastDiscord) updateDiscordUi(lastDiscord);
  }
  if (view === 'ag') {
    // Clear duplicate floating permission/question popups once user is viewing the AI tab directly
    for (const [pid, entry] of popupAiAlerts) {
      if (entry.alert.kind !== 'done') {
        if (entry.timer) clearTimeout(entry.timer);
        popupAiAlerts.delete(pid);
      }
    }
    if (lastAg) updateAntigravityUi(lastAg);
    if (lastAi) updateAiHubUi(lastAi);
    lastAiAlertsSig = '';
    renderAiAlertsUi(lastAiAlerts);
    renderAiPopupStack();
    switchAiTab(activeAiTab, false);
  }
  if (view === 'phone') {
    refreshAndroidDevices();
  }
  if (view === 'files') {
    ftUnreadCount = 0;
    syncFilesBadgeUi();
    loadFilesState();
    renderFilesUi();
  }
  if (view === 'connect' && !isMobileDevice) {
    api('/api/info').then((info) => {
      if (info?.settings) applySettingsFromServer(info.settings);
    }).catch(() => {});
  }
  if (view === 'cam') {
    updateCamRoleUi();
    if (camRole === 'pc') startCamWatchPc();
  } else if (camRole === 'pc') {
    stopCamWatchPc();
  }
  scheduleSyncNativeCamPreview();
}

// Host window tray/minimize hooks called by Knit.exe WebView2 shell to instantly shed VRAM & telemetry traffic!
window.__knitOnHostHidden = () => {
  sumieBg?.setHostHidden?.(true);
  if (pcStreamEnabled) setPcStreamEnabled(false, true);
  wsSend({ type: 'client_visibility', hidden: true });
};
window.__knitOnHostShown = () => {
  sumieBg?.setHostHidden?.(false);
  if (!ws || ws.readyState !== 1) {
    if (wsReconnectTimer) { clearTimeout(wsReconnectTimer); wsReconnectTimer = null; }
    connectWs();
  } else {
    wsSend({ type: 'client_visibility', hidden: false });
  }
};

// Auto-pause PC screen & background telemetry whenever phone locks or user switches apps -> 0 KB/s!
// On returning from WhatsApp or another app, immediately wake/reconnect WebSocket in 0ms!
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (pcStreamEnabled) setPcStreamEnabled(false, true);
    wsSend({ type: 'client_visibility', hidden: true });
  } else {
    if (!ws || ws.readyState !== 1) {
      if (wsReconnectTimer) { clearTimeout(wsReconnectTimer); wsReconnectTimer = null; }
      connectWs();
    } else {
      wsSend({ type: 'client_visibility', hidden: false });
    }
    syncOverlayPermUi();
  }
  scheduleSyncNativeCamPreview();
});

qsAll('[data-view]').forEach((btn) => btn.addEventListener('click', () => switchView(btn.dataset.view)));
if ($('btn-ag-expand')) $('btn-ag-expand').onclick = () => switchView('ag');
$('btn-dc-open-settings').onclick = () => switchView('connect');
$('btn-act-open-cam')?.addEventListener('click', () => switchView('cam'));
$('btn-act-open-phone')?.addEventListener('click', () => switchView('phone'));

// Topbar quick toggles (persist permanently to config.json & sync live across PC + Phone!)
$('btn-lang').onclick = () => {
  lang = lang === 'ar' ? 'en' : 'ar';
  localStorage.setItem('nexus_lang', lang);
  applyLang();
  saveAppSettings({ language: lang }, false);
};
$('btn-eco').onclick = () => {
  if (isMobileDevice) return;
  ecoMode = !ecoMode;
  localStorage.setItem('nexus_eco', ecoMode ? '1' : '0');
  applyEco();
  saveAppSettings({ ecoMode }, false);
};

// Settings Page Preferences Controls
$('toggle-start-windows')?.addEventListener('change', async (e) => {
  haptic(12);
  const el = e.target;
  const desired = !!el.checked;
  el.disabled = true;
  try {
    const r = await api('/api/settings', 'POST', { startWithWindows: desired });
    if (r?.settings && typeof r.settings.startWithWindows === 'boolean') {
      startWithWindows = r.settings.startWithWindows;
    } else {
      startWithWindows = desired;
    }
    el.checked = startWithWindows;
    if (r && r.ok === false && r.error) {
      toast(r.error, 'err');
    } else {
      toast(startWithWindows ? t('toastStartWinOn') : t('toastStartWinOff'), 'ok');
    }
  } catch (err) {
    el.checked = startWithWindows;
    toast(err?.message || 'Failed to update Windows startup', 'err');
  } finally {
    el.disabled = false;
  }
});

$('toggle-auto-tunnel')?.addEventListener('change', (e) => {
  haptic(12);
  autoStartTunnel = !!e.target.checked;
  saveAppSettings({ autoStartTunnel }, true);
});

$('toggle-dark-mode')?.addEventListener('change', (e) => {
  haptic(12);
  darkMode = !!e.target.checked;
  localStorage.setItem('nexus_dark', darkMode ? '1' : '0');
  applyDarkMode();
  saveAppSettings({ darkMode }, true);
});

$('toggle-show-ag')?.addEventListener('change', (e) => {
  haptic(12);
  showAntigravity = !!e.target.checked;
  localStorage.setItem('nexus_show_ag', showAntigravity ? '1' : '0');
  applyShowAntigravity();
  saveAppSettings({ showAntigravity }, true);
});

$('toggle-ai-notify')?.addEventListener('change', (e) => {
  haptic(12);
  aiNotifyEnabled = !!e.target.checked;
  localStorage.setItem('knit_ai_notify', aiNotifyEnabled ? '1' : '0');
  if (isNativeAndroidApp && window.KnitNative?.setSelectorLang) {
    try { window.KnitNative.setSelectorLang(lang); } catch {}
  }
  syncPrefControlsUi();
  saveAppSettings({ aiNotifyEnabled }, true);
});

$('toggle-ai-notify-done')?.addEventListener('change', (e) => {
  haptic(10);
  aiNotifyDone = !!e.target.checked;
  localStorage.setItem('knit_ai_notify_done', aiNotifyDone ? '1' : '0');
  saveAppSettings({ aiNotifyDone }, true);
});

$('toggle-ai-notify-prompts')?.addEventListener('change', (e) => {
  haptic(10);
  aiNotifyPrompts = !!e.target.checked;
  localStorage.setItem('knit_ai_notify_prompts', aiNotifyPrompts ? '1' : '0');
  saveAppSettings({ aiNotifyPrompts }, true);
});

$('btn-test-ai-notify')?.addEventListener('click', async () => {
  haptic(14);
  try {
    const r = await api('/api/ai/alerts/test', 'POST', { kind: 'permission' });
    if (r?.state) renderAiAlertsUi(r.state);
    toast(t('aiAlertTestSent'), 'ok');
  } catch (e) {
    toast(e.message || 'Failed to send test alert', 'err');
  }
});

$('btn-ai-alerts-clear')?.addEventListener('click', async () => {
  haptic(10);
  try {
    const r = await api('/api/ai/alerts/clear', 'POST', {});
    if (r?.state) renderAiAlertsUi(r.state);
  } catch {}
});

qsAll('#pref-lang-switch [data-set-lang]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const next = btn.dataset.setLang === 'en' ? 'en' : 'ar';
    if (next === lang) return;
    haptic(10);
    lang = next;
    localStorage.setItem('nexus_lang', lang);
    applyLang();
    saveAppSettings({ language: lang }, true);
  });
});

qsAll('#pref-eco-switch [data-set-eco]').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (isMobileDevice) return;
    const next = btn.dataset.setEco === '1';
    if (next === ecoMode) return;
    haptic(10);
    ecoMode = next;
    localStorage.setItem('nexus_eco', ecoMode ? '1' : '0');
    applyEco();
    saveAppSettings({ ecoMode }, true);
  });
});

// ==================== AUTH, 1-TAP PAIRING & WEBSOCKET ====================
const pendingPairRequests = new Map(); // reqId -> { reqId, model, ip, deviceId }
const pendingFileTransferReqs = new Map(); // reqId -> { reqId, deviceName, kind, folderName, fileCount, totalBytes, sampleNames, pcDestDir }
let authPairPollTimer = null;
let wsAuthFailCount = 0;

function setAuthLockStatus(msg, kind = '') {
  const el = $('auth-lock-status');
  if (!el) return;
  if (!msg) {
    el.className = 'auth-lock-status hidden';
    el.textContent = '';
    return;
  }
  el.textContent = msg;
  el.className = 'auth-lock-status' + (kind ? ' ' + kind : '');
}

function showAuthLockOverlay(canLanPair = false) {
  const ov = $('auth-lock-overlay');
  if (!ov) return;
  ov.classList.remove('hidden');
  $('btn-auth-req-pair')?.classList.toggle('hidden', !canLanPair);
  setTimeout(() => $('inp-auth-pin')?.focus(), 80);
}

function hideAuthLockOverlay() {
  if (authPairPollTimer) { clearInterval(authPairPollTimer); authPairPollTimer = null; }
  $('auth-lock-overlay')?.classList.add('hidden');
  setAuthLockStatus('');
}

function renderPairRequestStack() {
  const stack = $('pair-req-stack');
  if (!stack || isMobileDevice) return;
  if (pendingPairRequests.size === 0) {
    stack.innerHTML = '';
    return;
  }
  const items = [...pendingPairRequests.values()];
  stack.innerHTML = items.map((r) => `
    <div class="pair-req-card" data-pair-id="${escHtml(r.reqId)}">
      <div class="pair-req-badge"><span class="onb-ready-dot"></span><span>${escHtml(t('pairReqTag'))}</span></div>
      <div class="pair-req-dev">
        <span>${escHtml(r.model || 'Unknown Device')}</span>
        <span class="pair-req-ip" dir="ltr">${escHtml(r.ip || '')}</span>
      </div>
      <div class="pair-req-sub">${escHtml(t('pairReqSub'))}</div>
      <div class="pair-req-actions">
        <button type="button" class="ai-act-btn approve" data-pair-act="allow" data-pair-id="${escHtml(r.reqId)}">${escHtml(t('pairAllowBtn'))}</button>
        <button type="button" class="ai-act-btn reject" data-pair-act="deny" data-pair-id="${escHtml(r.reqId)}">${escHtml(t('pairDenyBtn'))}</button>
      </div>
    </div>
  `).join('');
}

$('pair-req-stack')?.addEventListener('click', async (e) => {
  const btn = e.target?.closest?.('[data-pair-act]');
  if (!btn) return;
  const reqId = btn.dataset.pairId;
  const approve = btn.dataset.pairAct === 'allow';
  if (!reqId) return;
  btn.disabled = true;
  haptic(14);
  try {
    await api('/api/pair/decide', 'POST', { reqId, approve });
    pendingPairRequests.delete(reqId);
    renderPairRequestStack();
    toast(approve ? t('pairApprovedToast') : t('pairDeniedToast'), approve ? 'ok' : 'err');
  } catch (err) {
    pendingPairRequests.delete(reqId);
    renderPairRequestStack();
    toast(err?.message || 'Pairing action failed', 'err');
  }
});

async function submitPinUnlock() {
  const inp = $('inp-auth-pin');
  const pin = String(inp?.value || '').trim();
  if (!pin) return;
  const btn = $('btn-auth-unlock');
  if (btn) btn.disabled = true;
  setAuthLockStatus('');
  try {
    const res = await fetch('/api/auth/pin', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      if (data.token) {
        token = data.token;
        localStorage.setItem('nexus_token', token);
      }
      wsAuthFailCount = 0;
      if (inp) inp.value = '';
      hideAuthLockOverlay();
      toast(t('toastUnlocked'), 'ok');
      connectWs();
      loadInitialInfo();
      return;
    }
    if (res.status === 429) {
      setAuthLockStatus(data.error || t('authRateLimited'), 'err');
    } else {
      setAuthLockStatus(t('authWrongPin'), 'err');
    }
  } catch {
    setAuthLockStatus(t('authWrongPin'), 'err');
  } finally {
    if (btn) btn.disabled = false;
  }
}

$('btn-auth-unlock')?.addEventListener('click', submitPinUnlock);
$('inp-auth-pin')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') submitPinUnlock();
});

$('btn-auth-req-pair')?.addEventListener('click', async () => {
  const btn = $('btn-auth-req-pair');
  if (btn) btn.disabled = true;
  setAuthLockStatus(t('authPairWaiting'));
  try {
    let devId = localStorage.getItem('knit_device_id');
    if (!devId) {
      devId = 'web-' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem('knit_device_id', devId);
    }
    const ua = navigator.userAgent || '';
    const model = /iPhone/i.test(ua) ? 'iPhone Browser'
      : /iPad/i.test(ua) ? 'iPad Browser'
      : /Android/i.test(ua) ? 'Android Browser'
      : 'LAN Browser';
    const res = await fetch('/api/pair/request', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: devId, model }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.reqId) {
      setAuthLockStatus(data.error || t('authPairDenied'), 'err');
      if (btn) btn.disabled = false;
      return;
    }
    const reqId = data.reqId;
    if (authPairPollTimer) clearInterval(authPairPollTimer);
    authPairPollTimer = setInterval(async () => {
      try {
        const pr = await fetch(`/api/pair/poll?reqId=${encodeURIComponent(reqId)}`, { credentials: 'same-origin' });
        const pd = await pr.json().catch(() => ({}));
        if (pd.status === 'approved' && pd.token) {
          clearInterval(authPairPollTimer);
          authPairPollTimer = null;
          token = pd.token;
          localStorage.setItem('nexus_token', token);
          wsAuthFailCount = 0;
          hideAuthLockOverlay();
          toast(t('toastUnlocked'), 'ok');
          connectWs();
          loadInitialInfo();
        } else if (pd.status === 'denied') {
          clearInterval(authPairPollTimer);
          authPairPollTimer = null;
          setAuthLockStatus(t('authPairDenied'), 'err');
          if (btn) btn.disabled = false;
        } else if (pd.status === 'expired') {
          clearInterval(authPairPollTimer);
          authPairPollTimer = null;
          setAuthLockStatus(t('authPairExpired'), 'err');
          if (btn) btn.disabled = false;
        }
      } catch {}
    }, 750);
  } catch {
    setAuthLockStatus(t('authPairExpired'), 'err');
    if (btn) btn.disabled = false;
  }
});

async function initAuth() {
  try {
    const q = token ? `?token=${encodeURIComponent(token)}` : '';
    const st = await fetch(`/api/auth/status${q}`, { credentials: 'same-origin' }).then((r) => r.json());
    if (st.authorized) {
      if (st.token) {
        token = st.token;
        localStorage.setItem('nexus_token', token);
      }
      wsAuthFailCount = 0;
      hideAuthLockOverlay();
      maybeShowDiscordOnboarding();
      connectWs();
      loadInitialInfo();
      return;
    }
    // Clear any revoked/stale token and prompt user cleanly (1-Tap LAN Approval or 6-digit PIN)
    if (token) {
      token = '';
      localStorage.removeItem('nexus_token');
    }
    showAuthLockOverlay(!!(st.lan && !st.local));
  } catch {
    setTimeout(initAuth, 1500);
  }
}

function connectWs() {
  if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
  if (wsReconnectTimer) { clearTimeout(wsReconnectTimer); wsReconnectTimer = null; }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const qTok = token ? `?token=${encodeURIComponent(token)}` : '';
  ws = new WebSocket(`${proto}//${location.host}/ws${qTok}`);
  ws.binaryType = 'arraybuffer';

  ws.onopen = () => {
    wsAuthFailCount = 0;
    $('conn-pill').classList.remove('offline');
    $('conn-text').textContent = t('statusConnected');
    wsSend({ type: 'client_visibility', hidden: !!document.hidden });
    wsSend({ type: 'sub_pc_screen', enabled: activeView === 'pc' && pcStreamEnabled, config: getPcStreamCfg() });
    wsSend({ type: 'sub_pc_audio', enabled: activeView === 'pc' && pcStreamEnabled && pcAudioEnabled });
    const subPhone = activeView === 'phone' || !!(phonePipWin && !phonePipWin.closed);
    wsSend({ type: 'sub_phone_screen', enabled: subPhone });
    wsSend({ type: 'sub_phone_audio', enabled: subPhone && phoneAudioEnabled });
    if (activeView === 'cam' && camRole === 'pc') startCamWatchPc();
    if (camPublishing && !nativeCamRunning) announceCamPublisher();
    if (isNativeAndroidApp) {
      try {
        let batObj = null;
        try {
          const rawBat = window.KnitNative.getBatteryStatus?.();
          if (rawBat) batObj = JSON.parse(rawBat);
        } catch {}
        wsSend({
          type: 'native_phone_register',
          model: window.KnitNative.getDeviceModel?.() || 'Android Phone',
          accessibilityEnabled: !!window.KnitNative.isAccessibilityEnabled?.(),
          overlayGranted: !!window.KnitNative.canDrawOverlays?.(),
          ...(batObj && typeof batObj.level === 'number' ? { batteryLevel: batObj.level, batteryCharging: !!batObj.charging } : {}),
        });
      } catch {}
    } else if (isMobileDevice && navigator.getBattery) {
      initWebBatteryReporter();
    }
    if (wsKeepaliveTimer) clearInterval(wsKeepaliveTimer);
    wsKeepaliveTimer = setInterval(() => {
      if (ws && ws.readyState === 1) wsSend({ type: 'link_ping' });
    }, 20000);
  };

  ws.onclose = (ev) => {
    if (wsKeepaliveTimer) { clearInterval(wsKeepaliveTimer); wsKeepaliveTimer = null; }
    $('conn-pill').classList.add('offline');
    $('conn-text').textContent = t('statusReconnecting');
    if (wsReconnectTimer) clearTimeout(wsReconnectTimer);
    wsAuthFailCount++;
    if (ev?.code === 1008 || wsAuthFailCount >= 3) {
      wsReconnectTimer = setTimeout(() => { initAuth(); }, 1000);
    } else {
      wsReconnectTimer = setTimeout(connectWs, 1200);
    }
  };

  ws.onmessage = (ev) => {
    if (ev.data instanceof ArrayBuffer) {
      handleBinaryFrame(ev.data);
      return;
    }
    if (typeof Blob !== 'undefined' && ev.data instanceof Blob) {
      if (typeof ev.data.arrayBuffer === 'function') {
        ev.data.arrayBuffer().then((ab) => handleBinaryFrame(ab)).catch(() => {});
      } else {
        try {
          const fr = new FileReader();
          fr.onload = () => { if (fr.result instanceof ArrayBuffer) handleBinaryFrame(fr.result); };
          fr.readAsArrayBuffer(ev.data);
        } catch {}
      }
      return;
    }
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    handleWsJson(msg);
  };
}

async function loadInitialInfo() {
  try {
    const info = await api('/api/info');
    if (info.perfProfile) applyPcPerfProfile(info.perfProfile);
    if (info.settings) applySettingsFromServer(info.settings);
    if (info.aiAlerts) renderAiAlertsUi(info.aiAlerts);
    if (info.phoneBattery) applyPhoneBatteryUi(info.phoneBattery);
    applyConnectionInfo(info.connection);
    populateMonitors(info.monitors || []);
    updateDiscordUi(info.discord);
    fillDiscordConfigInputs(info.discord);
    updateCameraMetaUi(info.camera);
    loadFilesState();
  } catch {}
}

function handleWsJson(msg) {
  switch (msg.type) {
    case 'welcome':
      myClientId = msg.clientId;
      if (msg.settings) applySettingsFromServer(msg.settings);
      if (msg.aiAlerts) renderAiAlertsUi(msg.aiAlerts);
      if (msg.phoneBattery) applyPhoneBatteryUi(msg.phoneBattery);
      if (!isMobileDevice && Array.isArray(msg.pendingPairs) && msg.pendingPairs.length) {
        for (const p of msg.pendingPairs) {
          if (p?.reqId) pendingPairRequests.set(p.reqId, p);
        }
        renderPairRequestStack();
      }
      if (!isMobileDevice && Array.isArray(msg.pendingFileTransfers) && msg.pendingFileTransfers.length) {
        for (const r of msg.pendingFileTransfers) {
          if (r?.reqId) pendingFileTransferReqs.set(r.reqId, r);
        }
        renderFtApprovalStack();
      }
      populateMonitors(msg.monitors || []);
      applyConnectionInfo(msg.connection);
      if (msg.audioTarget) applyAudioTargetUi(msg.audioTarget);
      if (msg.art) applyMediaArt(msg.artKey, msg.art);
      updateCameraMetaUi(msg.camera);
      loadFilesState();
      if (msg.activeFileTransfer?.active) {
        applyRemoteLiveTransfer(msg.activeFileTransfer);
      } else if (!ftLocalNativeActive && !ftWebBusy) {
        setFtProgress(false);
      }
      break;
    case 'settings_state':
      if (msg.settings) applySettingsFromServer(msg.settings);
      break;
    case 'phone_battery_state':
      if (msg.data) applyPhoneBatteryUi(msg.data);
      break;
    case 'pair_request': {
      const pr = msg.request || msg;
      if (!isMobileDevice && pr?.reqId) {
        pendingPairRequests.set(pr.reqId, {
          reqId: pr.reqId,
          model: pr.model || 'Unknown Device',
          ip: pr.ip || '',
          deviceId: pr.deviceId || '',
        });
        renderPairRequestStack();
      }
      break;
    }
    case 'pair_resolved':
      if (msg.reqId && pendingPairRequests.has(msg.reqId)) {
        pendingPairRequests.delete(msg.reqId);
        renderPairRequestStack();
      }
      break;
    case 'ai_alert':
      if (msg.alert) handleIncomingAiAlert(msg.alert);
      break;
    case 'ai_alert_dismiss':
      if (msg.alertId) removePopupAiAlert(msg.alertId);
      break;
    case 'ai_alerts_state':
      if (msg.data) renderAiAlertsUi(msg.data);
      break;
    case 'telemetry':
      applyTelemetry(msg.data);
      break;
    case 'audio_target_state':
      if (msg.target) applyAudioTargetUi(msg.target);
      break;
    case 'pc_stream_err':
      if (!pcStreamEnabled) break;
      $('pc-stage-placeholder').classList.remove('hidden');
      $('pc-stage-placeholder').innerHTML = `${t('pcStreamErrHtml')}<br/><span style="opacity:.65;font-size:11px">(${escHtml(msg.msg)})</span>`;
      break;
    case 'media_art':
      applyMediaArt(msg.artKey, msg.art);
      break;
    case 'audio_state':
      applyAudioUi(msg.data);
      break;
    case 'discord_state':
      updateDiscordUi(msg.data);
      break;
    case 'discord_ack':
      if (msg.result?.mode === 'uia') {
        const lbl = msg.action === 'mute'
          ? (msg.result.muted
              ? (lang === 'ar' ? 'تم كتم المايك (مزامنة مباشرة)' : 'Mic Muted (Live Sync)')
              : (lang === 'ar' ? 'تم فتح المايك (مزامنة مباشرة)' : 'Mic Unmuted (Live Sync)'))
          : msg.action === 'deafen'
            ? (msg.result.deafened
                ? (lang === 'ar' ? 'تم تفعيل الديفن (مزامنة مباشرة)' : 'Deafened (Live Sync)')
                : (lang === 'ar' ? 'تم إلغاء الديفن (مزامنة مباشرة)' : 'Undeafened (Live Sync)'))
            : (lang === 'ar' ? 'تم الخروج من الكول' : 'Left Voice Call');
        toast(lbl, 'ok');
      } else if (msg.result?.mode === 'keybinds') {
        toast(`Discord ${msg.action} (${msg.result.combo})`, 'ok');
      } else {
        toast(`Discord ${msg.action}`, 'ok');
      }
      break;
    case 'tunnel_state':
      applyTunnelUi(msg.data);
      break;
    case 'android_meta':
      phoneWidth = msg.data.width;
      phoneHeight = msg.data.height;
      applyPhoneOrientation(phoneWidth, phoneHeight);
      phonePlaceholderEl?.classList.add('hidden');
      $('phone-stream-badge').textContent = `LIVE ${phoneWidth}×${phoneHeight}`;
      $('phone-stream-badge').className = 'badge green';
      resetH264Decoder();
      break;
    case 'android_stopped':
      setPhoneStoppedScreen();
      break;
    case 'android_qr_status':
      if ($('adb-qr-status')) {
        $('adb-qr-status').textContent = msg.data?.message || t('adbQrWaiting');
        if (msg.data?.state === 'connected') {
          $('adb-qr-panel')?.classList.add('hidden');
          document.getElementById('adb-qr-zoom-overlay')?.classList.add('hidden');
          if ($('btn-adb-qr-lbl')) $('btn-adb-qr-lbl').textContent = t('adbQrShowBtn');
          if (!isMobileDevice) {
            const qrKey = String(msg.data?.pairedIp || msg.data?.serial || '');
            if (qrKey) {
              window._lastAcToastKey = qrKey;
              window._lastAcToastAt = Date.now();
            }
            toast(msg.data.message || (lang === 'ar' ? 'تم تفعيل التحكم الكامل تلقائياً!' : 'Full Control paired automatically!'), 'ok');
            refreshAndroidDevices().then(() => {
              if (msg.data?.serial && $('sel-android-dev')) {
                const hasOpt = [...$('sel-android-dev').options].some((o) => o.value === msg.data.serial);
                if (hasOpt) $('sel-android-dev').value = msg.data.serial;
              }
            }).catch(() => {});
          }
        }
      }
      break;
    case 'android_devices_changed':
      if (!isMobileDevice && activeView === 'phone') refreshAndroidDevices();
      break;
    case 'android_auto_connected':
      // PC-only notification & strictly deduplicated (NEVER spam on Mobile or every 3 seconds!)
      if (!isMobileDevice) {
        const acKey = String(msg.data?.ip || msg.data?.serial || '');
        const nowTs = Date.now();
        if (acKey && (acKey !== window._lastAcToastKey || nowTs - (window._lastAcToastAt || 0) > 30000)) {
          window._lastAcToastKey = acKey;
          window._lastAcToastAt = nowTs;
          toast(t('toastAutoConnected'), 'ok');
        }
        refreshAndroidDevices();
      }
      break;
    case 'android_usb_promoted':
      toast(
        lang === 'ar'
          ? `تم تحويل ${msg.data?.model || 'موبايلك'} للواي فاي (${msg.data?.endpoint}) — تقدر تفصل الـ USB دلوقتي!`
          : `Switched ${msg.data?.model || 'your phone'} to Wi-Fi (${msg.data?.endpoint}) — you can unplug USB now!`,
        'ok'
      );
      refreshAndroidDevices();
      break;
    case 'camera_state':
      updateCameraMetaUi(msg.data);
      break;
    case 'camera_image_state':
      applyCameraImageUi(msg.data);
      break;
    case 'cam_viewer_join':
      if (camPublishing) createOfferForViewer(msg.viewerId);
      break;
    case 'cam_viewer_leave':
      closePublisherPeer(msg.viewerId);
      break;
    case 'cam_rtc_signal':
      handleCamRtcSignal(msg.fromId, msg.signal);
      break;
    case 'cam_remote_ctrl':
      if (camPublishing) applyRemoteCameraPatch(msg.patch || {});
      break;
    case 'cam_remote_start':
      if (isMobileDevice) {
        const cfg = msg.config || {};
        if (cfg.facing) camState.facing = cfg.facing === 'front' ? 'front' : 'back';
        if (cfg.resolution) camState.resolution = cfg.resolution;
        if (cfg.fps) camState.fps = Number(cfg.fps) || 30;
        if (typeof cfg.mirror === 'boolean') camState.mirror = cfg.mirror;
        if (typeof cfg.rotate === 'number') camState.rotate = cfg.rotate % 360;
        startPhoneCameraStream().catch((e) => toast(e.message || 'Camera failed', 'err'));
      }
      break;
    case 'cam_remote_start_ack':
      if (msg.ok) toast(t('toastCamRemoteStarting'), 'ok');
      else toast(t('toastCamNeedPhoneApp'), 'err');
      break;
    case 'cam_snapshot_ready':
      if (msg.dataUrl) saveCameraSnapshotToPc(msg.dataUrl);
      break;
    case 'phone_clip_request':
      if (isMobileDevice && msg.reqId) {
        (async () => {
          if (isNativeAndroidApp && window.KnitNative?.getClipboardRich) {
            try {
              const raw = window.KnitNative.getClipboardRich();
              if (raw) {
                const rc = JSON.parse(raw);
                if (rc.kind === 'image' && rc.imageBase64) {
                  wsSend({ type: 'phone_clip_reply', reqId: msg.reqId, kind: 'image', imageBase64: rc.imageBase64, mime: rc.mime || 'image/png' });
                  return;
                }
                if (rc.text) {
                  wsSend({ type: 'phone_clip_reply', reqId: msg.reqId, kind: 'text', text: rc.text });
                  return;
                }
              }
            } catch {}
          }
          let txt = '';
          if (isNativeAndroidApp && window.KnitNative.getClipboardText) {
            try { txt = window.KnitNative.getClipboardText() || ''; } catch {}
          }
          if (!txt) {
            try { txt = await navigator.clipboard.readText(); } catch {}
          }
          wsSend({ type: 'phone_clip_reply', reqId: msg.reqId, kind: txt ? 'text' : 'empty', text: txt || '' });
        })();
      }
      break;
    case 'files_state':
      if (msg.data) applyFilesState(msg.data, msg.newItems);
      break;
    case 'ft_live_progress':
      if (msg.data) applyRemoteLiveTransfer(msg.data);
      break;
    case 'ft_cancel_active':
      ftLocalNativeActive = false;
      if (isNativeAndroidApp && window.KnitNative?.cancelFileTransfer) {
        try { window.KnitNative.cancelFileTransfer(); } catch {}
      }
      if (ftActiveXhr) {
        try { ftActiveXhr.abort(); } catch {}
      }
      setFtProgress(false);
      toast(t('ftLiveTransferCancelledRemote'));
      break;
    case 'file_transfer_request': {
      const req = msg.request || msg;
      if (!isMobileDevice && req?.reqId) {
        pendingFileTransferReqs.set(req.reqId, {
          ...req,
          pcDestDir: msg.pcDestDir || ftState.pcDestDir || '',
        });
        renderFtApprovalStack();
        notifyPcIncomingTransfer(req);
      }
      break;
    }
    case 'file_transfer_resolved':
      if (msg.reqId && pendingFileTransferReqs.has(msg.reqId)) {
        pendingFileTransferReqs.delete(msg.reqId);
        renderFtApprovalStack();
      }
      if (msg.reqId && msg.reqId === ftPendingApprovalReqId && typeof ftApprovalResolveFn === 'function') {
        const fn = ftApprovalResolveFn;
        fn({
          status: msg.approved ? 'approved' : (msg.reason || 'declined'),
          httpPort: msg.httpPort || ftState.httpPort || 7777,
          pcDestDir: msg.pcDestDir || '',
        });
      }
      break;
    case 'native_screen_start':
      if (isNativeAndroidApp) {
        try {
          if (window.KnitNative.startScreenMirrorWithAudio) {
            window.KnitNative.startScreenMirrorWithAudio(getNativeWsUrl(), Number(msg.maxSize) || 1080, Number(msg.fps) || 30, msg.audio !== false);
          } else if (window.KnitNative.startScreenMirror) {
            window.KnitNative.startScreenMirror(getNativeWsUrl(), Number(msg.maxSize) || 1080, Number(msg.fps) || 30);
          }
        } catch {}
      }
      break;
    case 'native_screen_audio':
      if (isNativeAndroidApp && window.KnitNative?.setScreenMirrorAudio) {
        try { window.KnitNative.setScreenMirrorAudio(!!msg.enabled); } catch {}
      }
      break;
    case 'native_screen_stop':
      if (isNativeAndroidApp && window.KnitNative.stopScreenMirror) {
        try { window.KnitNative.stopScreenMirror(); } catch {}
      }
      break;
    case 'native_screen_shot':
      if (isNativeAndroidApp && msg.reqId && window.KnitNative.captureScreenShot) {
        try { window.KnitNative.captureScreenShot(String(msg.reqId)); } catch {}
      }
      break;
    case 'phone_shot_prompt':
      if (!isMobileDevice) {
        toast(t('toastPhoneShotPrompt'), 'ok');
      }
      break;
    case 'native_touch':
      if (isNativeAndroidApp && window.KnitNative.injectTouch) {
        try { window.KnitNative.injectTouch(Number(msg.action), Number(msg.nx), Number(msg.ny)); } catch {}
      }
      break;
    case 'native_scroll':
      if (isNativeAndroidApp && window.KnitNative.injectScroll) {
        try { window.KnitNative.injectScroll(Number(msg.nx), Number(msg.ny), Number(msg.hx || 0), Number(msg.vy || 0)); } catch {}
      }
      break;
    case 'native_key':
      if (isNativeAndroidApp && window.KnitNative.injectKey) {
        try { window.KnitNative.injectKey(Number(msg.keycode)); } catch {}
      }
      break;
    case 'native_text':
      if (isNativeAndroidApp && window.KnitNative.injectText) {
        try { window.KnitNative.injectText(String(msg.text || '')); } catch {}
      }
      break;
    case 'native_enter':
      if (isNativeAndroidApp && window.KnitNative.injectEnter) {
        try { window.KnitNative.injectEnter(); } catch {}
      }
      break;
    case 'phone_clip_push':
      if (isMobileDevice && msg.kind === 'image' && typeof msg.imageBase64 === 'string' && msg.imageBase64.length > 32) {
        if (isNativeAndroidApp && window.KnitNative?.setClipboardImage) {
          try { window.KnitNative.setClipboardImage(msg.imageBase64, msg.mime || 'image/png'); } catch {}
        } else {
          writeBrowserClipboardImage(msg.imageBase64, msg.mime || 'image/png').catch(() => {});
        }
        haptic(14);
        toast(t('toastReceivedImgFromPc'), 'ok');
      } else if (isMobileDevice && typeof msg.text === 'string' && msg.text.length > 0) {
        if (isNativeAndroidApp && window.KnitNative.setClipboardText) {
          try { window.KnitNative.setClipboardText(msg.text); } catch {}
        }
        navigator.clipboard?.writeText(msg.text).catch(() => {});
        haptic(14);
        toast(`${t('toastReceivedFromPc')} "${msg.text.slice(0, 42)}"`, 'ok');
      }
      break;
  }
}

// ==================== TELEMETRY, MEDIA, VOLUME, DISCORD, ANTIGRAVITY ====================
let lastPhoneBattery = { connected: false, level: null, charging: false, model: '' };
let webBatteryHooked = false;

function initWebBatteryReporter() {
  if (webBatteryHooked || !navigator.getBattery) return;
  webBatteryHooked = true;
  navigator.getBattery().then((bat) => {
    const push = () => {
      const pct = Math.max(0, Math.min(100, Math.round((bat.level || 0) * 100)));
      wsSend({ type: 'phone_battery', level: pct, charging: !!bat.charging });
    };
    push();
    bat.addEventListener('levelchange', push);
    bat.addEventListener('chargingchange', push);
  }).catch(() => {});
}

function applyPhoneBatteryUi(bat) {
  if (bat && typeof bat === 'object') lastPhoneBattery = bat;
  const el = $('topbar-phone-bat');
  if (!el || isMobileDevice) return;
  const show = !!(lastPhoneBattery?.connected && typeof lastPhoneBattery.level === 'number');
  el.classList.toggle('hidden', !show);
  if (!show) return;

  const pct = Math.max(0, Math.min(100, Math.round(lastPhoneBattery.level)));
  const charging = !!lastPhoneBattery.charging;
  const low = !charging && pct <= 20;
  const model = lastPhoneBattery.model || (lang === 'ar' ? 'الموبايل المتصل' : 'Connected Phone');
  const sig = `${pct}|${charging ? 1 : 0}|${model}|${lang}`;
  if (el.dataset.batSig === sig) return;
  el.dataset.batSig = sig;

  el.classList.toggle('charging', charging);
  el.classList.toggle('low', low);
  const fill = $('pbat-fill');
  if (fill) {
    const w = Math.max(1.6, Math.min(17, (pct / 100) * 17));
    fill.setAttribute('width', w.toFixed(1));
  }
  $('pbat-bolt')?.classList.toggle('hidden', !charging);
  if ($('pbat-pct')) $('pbat-pct').textContent = `${pct}%`;
  const chgLbl = charging
    ? (lang === 'ar' ? ' • جاري الشحن' : ' • Charging')
    : (low ? (lang === 'ar' ? ' • بطارية منخفضة' : ' • Low Battery') : '');
  el.title = `${model} — ${pct}%${chgLbl}`;
}

$('topbar-phone-bat')?.addEventListener('click', () => {
  haptic(10);
  switchView('phone');
});

function applyTempPill(el, tempC, tooltipExtra = '') {
  if (!el) return;
  if (typeof tempC === 'number' && !Number.isNaN(tempC)) {
    const rounded = Math.round(tempC);
    el.textContent = `${rounded}°C`;
    el.classList.remove('warm', 'hot');
    if (rounded >= 82) el.classList.add('hot');
    else if (rounded >= 68) el.classList.add('warm');
    if (tooltipExtra) el.title = tooltipExtra;
  } else {
    el.textContent = '--°C';
    el.classList.remove('warm', 'hot');
  }
}

function applyPcResourcesUi(sys) {
  if (!sys) return;
  lastSys = sys;
  if (activeView !== 'hub') return;
  const cpu = Math.max(0, Math.min(100, Number(sys.cpu || 0)));
  const ramPct = Math.max(0, Math.min(100, Number(sys.ramPct || 0)));
  const gpuPct = Math.max(0, Math.min(100, Number(sys.gpuPct || 0)));
  const vramPct = Math.max(0, Math.min(100, Number(sys.vramPct || 0)));

  if ($('res-cpu-pct')) $('res-cpu-pct').textContent = `${cpu.toFixed(1)}%`;
  if ($('res-cpu-bar')) $('res-cpu-bar').style.width = `${cpu}%`;
  if ($('res-cpu-sub')) $('res-cpu-sub').textContent = sys.cpuName || `${sys.cores || '--'} Threads`;
  const cpuTip = sys.cpuTempSource === 'acpi' ? t('resCpuTempAcpiTitle') : t('resCpuTempTitle');
  applyTempPill($('res-cpu-temp'), sys.cpuTempC, cpuTip);

  if ($('res-ram-pct')) $('res-ram-pct').textContent = `${ramPct}%`;
  if ($('res-ram-bar')) $('res-ram-bar').style.width = `${ramPct}%`;
  if ($('res-ram-gb-pill')) $('res-ram-gb-pill').textContent = `${sys.ramUsedGb} / ${sys.ramTotalGb} GB`;

  if (sys.gpuAvailable) {
    if ($('res-gpu-badge')) $('res-gpu-badge').textContent = sys.gpuName || t('resDedicatedGpu');
    if ($('res-gpu-pct')) $('res-gpu-pct').textContent = `${gpuPct}%`;
    if ($('res-gpu-bar')) $('res-gpu-bar').style.width = `${gpuPct}%`;
    applyTempPill($('res-gpu-temp'), sys.gpuTempC, sys.gpuFullName || t('resGpuTempTitle'));
    if ($('res-vram-val')) $('res-vram-val').textContent = `${sys.vramUsedGb} / ${sys.vramTotalGb} GB (${vramPct}%)`;
    if ($('res-vram-bar')) $('res-vram-bar').style.width = `${vramPct}%`;
  } else {
    if ($('res-gpu-badge')) $('res-gpu-badge').textContent = t('resNoDedicatedGpu');
    if ($('res-gpu-pct')) $('res-gpu-pct').textContent = '--%';
    if ($('res-vram-val')) $('res-vram-val').textContent = '-- / -- GB';
    applyTempPill($('res-gpu-temp'), null);
  }
}

function applyTelemetry(d) {
  if (!d) return;
  if (d.sys) {
    const nexusMb = d.sys.nexusTotalRamMb || '--';
    $('sidebar-nexus-ram').textContent = `${nexusMb} MB`;
    if ($('hub-nexus-ram-val')) $('hub-nexus-ram-val').textContent = `RAM ${nexusMb} MB`;
    if ($('hub-sys-cpu')) $('hub-sys-cpu').textContent = `${d.sys.cpu}%`;
    if ($('hub-sys-ram')) $('hub-sys-ram').textContent = `${d.sys.ramUsedGb} / ${d.sys.ramTotalGb} GB (${d.sys.ramPct}%)`;
    applyPcResourcesUi(d.sys);
  }
  if (d.audioTarget) applyAudioTargetUi(d.audioTarget);
  if (d.audio) applyAudioUi(d.audio);
  if (d.media) applyMediaUi(d.media);
  if (d.discord) updateDiscordUi(d.discord);
  if (d.antigravity) updateAntigravityUi(d.antigravity);
  if (d.ai) updateAiHubUi(d.ai);
  if (d.aiAlerts) renderAiAlertsUi(d.aiAlerts);
  if (d.camera) updateCameraMetaUi(d.camera);
  if (d.phoneBattery) applyPhoneBatteryUi(d.phoneBattery);
}

function applyAudioTargetUi(target) {
  audioTarget = target === 'spotify' ? 'spotify' : 'all';
  const isSp = audioTarget === 'spotify';
  $('media-card-box')?.classList.toggle('spotify-mode', isSp);
  qsAll('[data-audio-target]').forEach((b) => b.classList.toggle('active', b.dataset.audioTarget === audioTarget));
  const lbl = $('vol-scope-label');
  if (lbl) {
    lbl.textContent = isSp ? t('spotifyVolumeOnly') : t('masterVolume');
  }
}

qsAll('[data-audio-target]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const next = btn.dataset.audioTarget === 'spotify' ? 'spotify' : 'all';
    haptic(12);
    applyAudioTargetUi(next);
    wsSend({ type: 'audio_target_set', target: next });
    toast(next === 'spotify' ? t('toastSpotifyMode') : t('toastAllAudioMode'), 'ok');
  });
});

function applyAudioUi(a) {
  if (!a) return;
  lastAudio = a;
  if (!volDragging) {
    $('vol-slider').value = a.volume;
    $('vol-slider').style.setProperty('--pct', `${a.volume}%`);
  }
  if (audioTarget === 'spotify' && a.active === false) {
    $('vol-pct').textContent = t('offLabel');
  } else {
    $('vol-pct').textContent = a.muted ? t('muted') : `${a.volume}%`;
  }
  $('btn-vol-mute').classList.toggle('muted', !!a.muted);
  setSlotIcon('vol-mute-ico', a.muted ? 'speakerMute' : 'speaker', 'vol-ico');
}

function fmtMediaTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function renderMediaSeekBar(posSec, durSec) {
  const wrap = $('media-seek-wrap');
  const sl = $('media-seek-slider');
  const curEl = $('media-time-cur');
  const durEl = $('media-time-dur');
  if (!wrap || !sl) return;
  const d = Math.max(0, Number(durSec) || 0);
  const p = d > 0 ? Math.max(0, Math.min(d, Number(posSec) || 0)) : 0;
  const hasTimeline = d > 0.5;
  wrap.classList.toggle('disabled', !hasTimeline);
  sl.disabled = !hasTimeline;
  sl.max = hasTimeline ? String(d.toFixed(1)) : '100';
  sl.value = hasTimeline ? String(p.toFixed(1)) : '0';
  const pct = hasTimeline ? Math.max(0, Math.min(100, (p / d) * 100)) : 0;
  sl.style.setProperty('--seek-pct', `${pct.toFixed(2)}%`);
  if (curEl) curEl.textContent = fmtMediaTime(p);
  if (durEl) durEl.textContent = fmtMediaTime(d);
}

function applyMediaUi(m) {
  if (!m) return;
  lastMedia = m;
  const playing = m.status === 'Playing';
  lastMediaPlaying = playing;
  if (activeView !== 'hub') return;
  $('media-art-box').classList.toggle('playing', playing);
  $('icon-play').classList.toggle('hidden', playing);
  $('icon-pause').classList.toggle('hidden', !playing);
  if (m.active && m.title) {
    $('media-title').textContent = m.title;
    $('media-artist').textContent = [m.artist, m.album].filter(Boolean).join(' • ') || m.app;
    $('media-app-badge').textContent = `${m.app || 'Media'} • ${m.status}`;
    $('media-app-badge').className = playing ? 'badge green' : 'badge cyan';
    const durSec = Math.max(0, Number(m.durationSec) || 0);
    const posSec = Math.max(0, Math.min(durSec || 0, Number(m.positionSec) || 0));
    mediaTimeline = {
      posSec,
      durSec,
      playing,
      canSeek: m.canSeek !== false,
      updatedAt: performance.now(),
    };
    if (!seekDragging) renderMediaSeekBar(posSec, durSec);
  } else {
    $('media-title').textContent = audioTarget === 'spotify' ? t('spotifyNotPlaying') : t('nothingPlaying');
    $('media-artist').textContent = audioTarget === 'spotify' ? t('spotifyPlayHint') : t('openPlayerHint');
    $('media-app-badge').textContent = audioTarget === 'spotify' ? 'Spotify' : t('audioIdle');
    $('media-app-badge').className = 'badge';
    mediaTimeline = { posSec: 0, durSec: 0, playing: false, canSeek: false, updatedAt: performance.now() };
    if (!seekDragging) renderMediaSeekBar(0, 0);
  }
  if (!m.hasArt && currentArtKey !== '') {
    currentArtKey = '';
    $('media-glow').style.backgroundImage = 'none';
    $('media-art-box').innerHTML = `<svg class="sumi-ico" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 17.5V5.6Q15.2 4.6 20.5 3.4V15" stroke-width="2"/><ellipse cx="6.8" cy="18" rx="3" ry="2.2" transform="rotate(-16 6.8 18)" class="ico-crimson-fill"/><ellipse cx="17.8" cy="15.8" rx="3" ry="2.2" transform="rotate(-16 17.8 15.8)" fill="currentColor"/></svg>`;
  }
}

// Smooth live playback timeline ticker (zero network traffic — interpolates locally between telemetry frames!)
setInterval(() => {
  if (document.hidden || activeView !== 'hub' || seekDragging) return;
  if (!mediaTimeline.playing || mediaTimeline.durSec <= 0.5) return;
  const elapsed = (performance.now() - mediaTimeline.updatedAt) / 1000;
  const cur = Math.min(mediaTimeline.durSec, mediaTimeline.posSec + elapsed);
  renderMediaSeekBar(cur, mediaTimeline.durSec);
}, 500);

function applyMediaArt(key, artUrl) {
  currentArtKey = key || '';
  const box = $('media-art-box');
  const glow = $('media-glow');
  if (artUrl && /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(String(artUrl))) {
    if (box) {
      box.textContent = '';
      const img = document.createElement('img');
      img.src = artUrl;
      img.alt = 'cover';
      box.appendChild(img);
    }
    if (glow) glow.style.backgroundImage = `url("${artUrl}")`;
  }
}

// Media & Volume Events (respects audioTarget: 'all' | 'spotify')
$('btn-media-play').onclick = () => { haptic(14); wsSend({ type: 'media_ctrl', action: 'play_pause', target: audioTarget }); };
$('btn-media-prev').onclick = () => { haptic(10); wsSend({ type: 'media_ctrl', action: 'prev', target: audioTarget }); };
$('btn-media-next').onclick = () => { haptic(10); wsSend({ type: 'media_ctrl', action: 'next', target: audioTarget }); };
$('btn-vol-mute').onclick = () => { haptic(14); wsSend({ type: 'volume_mute', target: audioTarget }); };
$('btn-vol-down').onclick = () => { haptic(8); wsSend({ type: 'volume_set', volume: Math.max(0, (lastAudio.volume || 0) - 10), target: audioTarget }); };
$('btn-vol-up').onclick = () => { haptic(8); wsSend({ type: 'volume_set', volume: Math.min(100, (lastAudio.volume || 0) + 10), target: audioTarget }); };

let lastSeekSentAt = 0;
function commitMediaSeek(valSec) {
  if (mediaTimeline.durSec <= 0.5) return;
  const clamped = Math.max(0, Math.min(mediaTimeline.durSec, Number(valSec) || 0));
  const now = performance.now();
  if (now - lastSeekSentAt < 65) return;
  lastSeekSentAt = now;
  mediaTimeline.posSec = clamped;
  mediaTimeline.updatedAt = now;
  renderMediaSeekBar(clamped, mediaTimeline.durSec);
  haptic(8);
  wsSend({ type: 'media_seek', positionSec: Number(clamped.toFixed(2)), target: audioTarget });
}

const seekSliderEl = $('media-seek-slider');
if (seekSliderEl) {
  seekSliderEl.addEventListener('pointerdown', () => { seekDragging = true; });
  seekSliderEl.addEventListener('input', (e) => {
    const v = Number(e.target.value) || 0;
    const d = mediaTimeline.durSec || 100;
    const pct = d > 0 ? Math.max(0, Math.min(100, (v / d) * 100)) : 0;
    e.target.style.setProperty('--seek-pct', `${pct.toFixed(2)}%`);
    if ($('media-time-cur')) $('media-time-cur').textContent = fmtMediaTime(v);
  });
  seekSliderEl.addEventListener('change', (e) => {
    const v = Number(e.target.value) || 0;
    seekDragging = false;
    commitMediaSeek(v);
  });
}

let volSendTimer = null;
$('vol-slider').addEventListener('pointerdown', () => { volDragging = true; });
window.addEventListener('pointerup', () => { volDragging = false; seekDragging = false; });
window.addEventListener('pointercancel', () => { volDragging = false; seekDragging = false; });
$('vol-slider').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  e.target.style.setProperty('--pct', `${v}%`);
  $('vol-pct').textContent = `${v}%`;
  clearTimeout(volSendTimer);
  volSendTimer = setTimeout(() => wsSend({ type: 'volume_set', volume: v, target: audioTarget }), 35);
});

// Discord UI & Actions
function updateDiscordUi(dc) {
  if (!dc) return;
  lastDiscord = dc;
  if (activeView !== 'hub') return;
  const isRpc = dc.mode === 'rpc';
  const isLiveSync = dc.mode === 'live_sync';
  const modeLabel = isRpc ? t('discordModeRpc') : isLiveSync ? t('discordModeLive') : t('discordModeKeys');
  setHtmlIfChanged(
    $('dc-mode-badge'),
    `${isRpc}|${isLiveSync}|${modeLabel}`,
    (isRpc || isLiveSync)
      ? `<span class="live-dot-pip"></span><span>${escHtml(modeLabel)}</span>`
      : escHtml(modeLabel)
  );
  $('dc-mode-badge').className = (isRpc || isLiveSync) ? 'badge green' : 'badge purple';

  const isMuted = !!dc.voice?.muted;
  const isDeaf = !!dc.voice?.deafened;
  $('btn-dc-mute').classList.toggle('active-mute', isMuted);
  $('btn-dc-deafen').classList.toggle('active-deaf', isDeaf);
  setSlotIcon('dc-mute-ico', isMuted ? 'micOff' : 'mic', 'dc-ico');
  setSlotIcon('dc-deaf-ico', isDeaf ? 'deafenOff' : 'headphones', 'dc-ico');

  const dcLineEl = $('dc-status-line');
  if (!dc.running) {
    setHtmlIfChanged(dcLineEl, `off|${lang}`, escHtml(t('discordNotRunning')));
  } else if (dc.voice?.inCall) {
    const sig = `call|${dc.voice.channelName || ''}|${isDeaf}|${isMuted}|${lang}`;
    if (dcLineEl.dataset.domSig !== sig) {
      dcLineEl.dataset.domSig = sig;
      const stateIco = dc.voice.deafened ? sumiIcon('deafenOff', 'inline-ico') : dc.voice.muted ? sumiIcon('micOff', 'inline-ico') : sumiIcon('mic', 'inline-ico');
      dcLineEl.innerHTML = `${sumiIcon('speaker', 'inline-ico')}${escHtml(t('discordInCall'))} ${escHtml(dc.voice.channelName || 'Voice')} ${stateIco}`;
    }
  } else if (isRpc) {
    const u = dc.rpc?.user?.username || 'RPC';
    setHtmlIfChanged(dcLineEl, `rpc|${u}|${lang}`, `${sumiIcon('check', 'inline-ico')}${escHtml(u)} • ${escHtml(t('discordNoCall'))}`);
  } else {
    const sig = `kb|${isDeaf}|${isMuted}|${dc.keybinds?.mute || ''}|${dc.keybinds?.deafen || ''}|${lang}`;
    if (dcLineEl.dataset.domSig !== sig) {
      dcLineEl.dataset.domSig = sig;
      const stIco = dc.voice?.deafened ? sumiIcon('deafenOff', 'inline-ico') : dc.voice?.muted ? sumiIcon('micOff', 'inline-ico') : sumiIcon('mic', 'inline-ico');
      const st = dc.voice?.deafened ? t('discordDeafened')
        : dc.voice?.muted ? t('discordMicMuted')
        : t('discordMicLive');
      dcLineEl.innerHTML = `${stIco}${escHtml(st)} • (${escHtml(dc.keybinds?.mute || '')} / ${escHtml(dc.keybinds?.deafen || '')})`;
    }
  }

  const memEl = $('dc-members');
  const members = dc.voice?.members || [];
  const memSig = members.map((m) => `${m.name}|${m.speaking ? 1 : 0}|${m.muted ? 1 : 0}|${m.deafened ? 1 : 0}`).join(';');
  if (memEl.dataset.domSig !== memSig) {
    memEl.dataset.domSig = memSig;
    if (members.length) {
      memEl.innerHTML = members.map((m) =>
        `<span class="dc-member ${m.speaking ? 'speaking' : ''}">${escHtml(m.name)}${m.muted ? ' ' + sumiIcon('micOff', 'inline-ico') : ''}${m.deafened ? ' ' + sumiIcon('deafenOff', 'inline-ico') : ''}</span>`
      ).join('');
    } else {
      memEl.innerHTML = '';
    }
  }

  if (dc.keybindsAutoDetected && $('dc-cfg-badge')) {
    setHtmlIfChanged(
      $('dc-cfg-badge'),
      `auto|${lang}`,
      `<span class="live-dot-pip"></span><span>${escHtml(t('dcAutoSyncedBadge'))}</span>`
    );
    $('dc-cfg-badge').className = 'badge green';
  }
  // Keep Settings inputs synced with newly auto-detected Discord keybinds unless user is actively typing in them
  const activeTag = document.activeElement;
  if (dc.keybinds && !(activeTag && activeTag.classList?.contains('kb-rec'))) {
    if ($('inp-kb-mute') && dc.keybinds.mute) $('inp-kb-mute').value = dc.keybinds.mute;
    if ($('inp-kb-deafen') && dc.keybinds.deafen) $('inp-kb-deafen').value = dc.keybinds.deafen;
    if ($('inp-kb-disconnect') && dc.keybinds.disconnect) $('inp-kb-disconnect').value = dc.keybinds.disconnect;
  }

  if (dc.rpc?.error) $('dc-rpc-msg').textContent = dc.rpc.error;
  else if (isRpc) {
    $('dc-rpc-msg').innerHTML = lang === 'ar'
      ? `${sumiIcon('check', 'inline-ico')}تم الربط مع RPC كـ ${escHtml(dc.rpc?.user?.username || 'User')}`
      : `${sumiIcon('check', 'inline-ico')}Live RPC connected as ${escHtml(dc.rpc?.user?.username || 'User')}`;
  }
}

function fillDiscordConfigInputs(dc) {
  if (!dc) return;
  if (dc.keybinds) {
    $('inp-kb-mute').value = dc.keybinds.mute || 'Ctrl+Shift+M';
    $('inp-kb-deafen').value = dc.keybinds.deafen || 'Ctrl+Shift+D';
    $('inp-kb-disconnect').value = dc.keybinds.disconnect || 'Ctrl+Shift+X';
  }
  if (dc.rpc?.clientId) $('inp-dc-cid').value = dc.rpc.clientId;
}

$('btn-dc-mute').onclick = () => { haptic(16); wsSend({ type: 'discord_action', action: 'mute' }); };
$('btn-dc-deafen').onclick = () => { haptic(16); wsSend({ type: 'discord_action', action: 'deafen' }); };
$('btn-dc-leave').onclick = () => { haptic(28); wsSend({ type: 'discord_action', action: 'disconnect' }); };

// Keybind recorder inputs (supports standalone Alt, LAlt, RAlt, Ctrl, LCtrl, RCtrl, Shift, Ctrl+Alt, and full combos!)
let activeKbInput = $('inp-kb-mute');
const MOD_CODE_MAP = {
  AltLeft: 'LAlt', AltRight: 'RAlt',
  ControlLeft: 'LCtrl', ControlRight: 'RCtrl',
  ShiftLeft: 'LShift', ShiftRight: 'RShift',
  MetaLeft: 'Win', MetaRight: 'Win',
};

qsAll('.kb-rec').forEach((inp) => {
  let heldMods = [];
  let recordedFull = false;

  inp.addEventListener('focus', () => {
    activeKbInput = inp;
    heldMods = [];
    recordedFull = false;
  });

  inp.addEventListener('keydown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;

    const modName = MOD_CODE_MAP[e.code];
    if (modName) {
      if (!heldMods.includes(modName)) heldMods.push(modName);
      recordedFull = false;
      inp.value = heldMods.join('+');
      return;
    }

    const parts = [];
    if (e.ctrlKey) parts.push(heldMods.find((m) => m.includes('Ctrl')) || 'Ctrl');
    if (e.altKey) parts.push(heldMods.find((m) => m.includes('Alt')) || 'Alt');
    if (e.shiftKey) parts.push(heldMods.find((m) => m.includes('Shift')) || 'Shift');
    if (e.metaKey) parts.push('Win');

    let keyName = e.key;
    if (keyName === ' ') keyName = 'Space';
    else if (keyName.length === 1) keyName = keyName.toUpperCase();
    parts.push(keyName);
    inp.value = parts.join('+');
    recordedFull = true;
  });

  inp.addEventListener('keyup', (e) => {
    const modName = MOD_CODE_MAP[e.code];
    if (modName) {
      if (!recordedFull && heldMods.length > 0) {
        inp.value = heldMods.join('+');
        recordedFull = true;
      }
      heldMods = heldMods.filter((m) => m !== modName);
    }
  });
});

qsAll('.kb-quick').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!activeKbInput) activeKbInput = $('inp-kb-mute');
    activeKbInput.value = btn.dataset.key;
    activeKbInput.focus();
    toast(
      lang === 'ar'
        ? `تم تعيين ${btn.dataset.key} — اضغط حفظ الاختصارات`
        : `Set ${btn.dataset.key} — click Save Keybinds`,
      'ok'
    );
  });
});

$('btn-auto-detect-kb')?.addEventListener('click', async () => {
  try {
    haptic(12);
    const r = await api('/api/discord/keybinds/autodetect', 'POST', {});
    if (r.discord) {
      fillDiscordConfigInputs(r.discord);
      updateDiscordUi(r.discord);
    }
    if (r.found) {
      const parts = [r.detected?.mute, r.detected?.deafen, r.detected?.disconnect].filter(Boolean).join(' / ');
      toast(`${t('toastKbAutoDetected')} (${parts})`, 'ok');
    } else {
      toast(t('toastKbNotFoundDiscord'));
    }
  } catch (e) { toast(e.message, 'err'); }
});

$('btn-preset-kb').onclick = () => {
  $('inp-kb-mute').value = 'Ctrl+Alt+M';
  $('inp-kb-deafen').value = 'Ctrl+Alt+D';
  $('inp-kb-disconnect').value = 'Ctrl+Alt+X';
  toast(t('toastPresetLoaded'), 'ok');
};

$('btn-save-kb').onclick = async () => {
  try {
    const r = await api('/api/discord/config', 'POST', {
      keybinds: {
        mute: $('inp-kb-mute').value,
        deafen: $('inp-kb-deafen').value,
        disconnect: $('inp-kb-disconnect').value,
      },
    });
    updateDiscordUi(r.discord);
    toast(t('toastKbSaved'), 'ok');
  } catch (e) { toast(e.message, 'err'); }
};

$('btn-dc-rpc-save').onclick = async () => {
  try {
    $('dc-rpc-msg').textContent = lang === 'ar'
      ? 'جاري الاتصال بديسكورد... وافق على نافذة Authorize داخل Discord!'
      : 'Connecting to Discord Desktop... Check Discord for Authorize popup!';
    await api('/api/discord/config', 'POST', {
      clientId: $('inp-dc-cid').value.trim(),
      clientSecret: $('inp-dc-secret').value.trim(),
    });
    const r = await api('/api/discord/rpc/connect', 'POST', {});
    updateDiscordUi(r.discord);
    if (r.ok) toast(lang === 'ar' ? 'تم ربط Discord Local RPC!' : 'Discord Local RPC Connected!', 'ok');
    else toast(r.error || 'RPC failed', 'err');
  } catch (e) { toast(e.message, 'err'); }
};

$('btn-dc-rpc-disc').onclick = async () => {
  try {
    const r = await api('/api/discord/rpc/disconnect', 'POST', {});
    updateDiscordUi(r.discord);
    toast(lang === 'ar' ? 'تم فصل Discord RPC' : 'Discord RPC Disconnected');
  } catch (e) { toast(e.message, 'err'); }
};

// ==================== ANTIGRAVITY LIVE INSPECTOR ====================
function renderSparkline(svgEl, values, colorStart, colorEnd, fixedMax = null) {
  if (!svgEl) return;
  const W = 300, H = 68;
  if (!values.length) {
    if (svgEl.dataset.sparkSig !== '') { svgEl.dataset.sparkSig = ''; svgEl.innerHTML = ''; }
    return;
  }
  const sig = `${colorStart}|${colorEnd}|${fixedMax || ''}|${values.map((v) => Math.round(v)).join(',')}`;
  if (svgEl.dataset.sparkSig === sig) return;
  svgEl.dataset.sparkSig = sig;
  const max = fixedMax || Math.max(10, ...values) * 1.15;
  const stepX = values.length > 1 ? W / (values.length - 1) : W;
  const pts = values.map((v, i) => {
    const x = +(i * stepX).toFixed(1);
    const y = +(H - 6 - (Math.min(v, max) / max) * (H - 14)).toFixed(1);
    return `${x},${y}`;
  });
  const lineD = 'M' + pts.join(' L');
  const areaD = `${lineD} L${W},${H} L0,${H} Z`;
  const gradId = `g_${svgEl.id}`;
  svgEl.innerHTML = `
    <defs>
      <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${colorStart}" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="${colorEnd}" stop-opacity="0.02"/>
      </linearGradient>
    </defs>
    <path d="${areaD}" fill="url(#${gradId})"/>
    <path d="${lineD}" fill="none" stroke="${colorStart}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  `;
}

function updateAntigravityUi(ag) {
  if (!ag) return;
  lastAg = ag;
  const hw = ag.hardware || {};
  const act = ag.active;
  const working = act?.liveState === 'WORKING';
  const waiting = act?.liveState === 'WAITING_USER';

  $('nav-dot-ag')?.classList.toggle('on', working);
  if (activeView !== 'ag') return;
  $('hub-ag-orbit')?.classList.toggle('working', working);
  $('ag-orbit-big')?.classList.toggle('working', working);

  const stateLabel = !hw.running ? t('agOffline')
    : working ? t('agWorking')
    : waiting ? t('agWaiting')
    : t('agIdle');
  const stateCls = working ? 'badge green' : waiting ? 'badge amber' : 'badge';

  if ($('hub-ag-state')) { $('hub-ag-state').textContent = stateLabel; $('hub-ag-state').className = stateCls; }
  $('ag-live-pill').textContent = stateLabel;
  $('ag-live-pill').className = stateCls;

  const modelStr = act?.model || 'Antigravity';
  if ($('hub-ag-model')) $('hub-ag-model').textContent = modelStr;
  $('ag-model-name').textContent = modelStr;
  if ($('hub-ag-hw')) $('hub-ag-hw').textContent = `CPU ${hw.cpuPct ?? 0}% • RAM ${Math.round(hw.totalRamMb ?? 0)} MB`;

  const focusText = act?.currentFocus || act?.title || '--';
  if ($('hub-ag-focus')) $('hub-ag-focus').textContent = focusText;
  $('ag-focus-big').textContent = focusText;
  $('ag-prompt-preview').textContent = act?.latestPrompt || '';
  $('ag-age-badge').textContent = act
    ? (act.ageSec < 5 ? t('agJustNow') : (lang === 'ar' ? `منذ ${act.ageSec}${t('agAgoSec')}` : `${act.ageSec}${t('agAgoSec')}`))
    : '--';

  if ($('hub-ag-session-tok')) $('hub-ag-session-tok').textContent = fmtNum(act?.tokens?.total || 0);
  if ($('hub-ag-cache')) $('hub-ag-cache').textContent = `${t('agCacheHit')} ${act?.tokens?.cacheHitPct || 0}%`;
  if ($('hub-ag-today-tok')) $('hub-ag-today-tok').textContent = fmtNum(ag.todayTokens?.total || 0);
  if ($('hub-ag-sessions-cnt')) $('hub-ag-sessions-cnt').textContent = `${ag.todayTokens?.sessionsToday || 0} ${t('agSessionsToday')}`;

  $('ag-cpu-val').textContent = `${hw.cpuPct ?? 0}%`;
  $('ag-proc-val').textContent = `${(hw.uiProcesses || 0) + (hw.engineProcesses || 0)} ${t('agProcesses')}`;
  $('ag-ram-val').textContent = `${Math.round(hw.totalRamMb ?? 0)} MB`;
  $('ag-ram-split').textContent = `UI ${Math.round(hw.uiRamMb || 0)} • Engine ${Math.round(hw.engineRamMb || 0)} MB`;

  $('ag-tok-in').textContent = fmtNum(act?.tokens?.input || 0);
  $('ag-tok-steps').textContent = `${act?.tokens?.stepCount || 0} ${t('agStepsCount')}`;
  $('ag-tok-cache').textContent = fmtNum(act?.tokens?.cacheRead || 0);
  $('ag-tok-hit').textContent = `${act?.tokens?.cacheHitPct || 0}% ${t('agCacheHitSuffix')}`;
  $('ag-tok-out').textContent = fmtNum(act?.tokens?.output || 0);
  $('ag-tok-today').textContent = fmtNum(ag.todayTokens?.total || 0);
  $('ag-tok-today-s').textContent = `${ag.todayTokens?.sessionsToday || 0} ${t('agSessions')}`;

  // Sumi-e Crimson & Indigo Sparklines
  const hist = ag.history || [];
  $('spark-cpu-now').textContent = `${hw.cpuPct ?? 0}%`;
  $('spark-ram-now').textContent = `${Math.round(hw.totalRamMb ?? 0)} MB`;
  renderSparkline($('spark-cpu'), hist.map((x) => x.cpu), '#c8232c', '#2b241f', 100);
  renderSparkline($('spark-ram'), hist.map((x) => x.ramMb), '#4338ca', '#6d28d9');

  // Session Dropdown
  const sel = $('sel-ag-session');
  if (Array.isArray(ag.sessions) && ag.sessions.length) {
    const curVal = act?.id || '';
    const sig = ag.sessions.map((s) => s.id + s.liveState).join('|');
    if (sel.dataset.sig !== sig) {
      sel.dataset.sig = sig;
      sel.innerHTML = ag.sessions.map((s) =>
        `<option value="${escHtml(s.id)}" ${s.id === curVal ? 'selected' : ''}>${s.liveState === 'WORKING' ? '[LIVE] ' : ''}${escHtml(s.title)} (${fmtNum(s.totalTokens)})</option>`
      ).join('');
    }
  }

  // Steps checklist (signature-guarded -> ZERO DOM churn when unchanged!)
  const stepsEl = $('ag-steps-list');
  const steps = act?.steps || [];
  const stepsSig = `${lang}|${steps.map((s) => `${s.status}:${s.title}`).join('|')}`;
  if (stepsEl.dataset.domSig !== stepsSig) {
    stepsEl.dataset.domSig = stepsSig;
    if (steps.length) {
      stepsEl.innerHTML = steps.map((st) => {
        const icon = st.status === 'done'
          ? sumiIcon('check', 'btn-ico')
          : st.status === 'in_progress'
            ? sumiIcon('liveDot', 'btn-ico')
            : sumiIcon('home', 'btn-ico');
        return `<div class="step-item ${escHtml(st.status)}"><span class="step-icon">${icon}</span><span>${escHtml(st.title)}</span></div>`;
      }).join('');
    } else {
      stepsEl.innerHTML = `<div style="color:var(--text-muted);font-size:12.5px">${escHtml(t('agNoSteps'))}</div>`;
    }
  }

  $('ag-thinking-box').textContent = act?.latestThinking || t('agNoThinking');

  // Tool Calls Feed (signature-guarded -> ZERO DOM churn when unchanged!)
  const feedEl = $('ag-tools-feed');
  const tools = act?.recentTools || [];
  const toolsSig = `${lang}|${tools.map((x) => `${x.step || ''}:${x.name}:${x.detail}:${x.at || ''}`).join('|')}`;
  if (feedEl.dataset.domSig !== toolsSig) {
    feedEl.dataset.domSig = toolsSig;
    if (tools.length) {
      feedEl.innerHTML = tools.map((item) => {
        const timeStr = item.at ? new Date(item.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
        return `<div class="tool-row"><span class="tool-tag">${escHtml(item.name)}</span><span class="tool-detail" title="${escHtml(item.detail)}">${escHtml(item.detail || '—')}</span><span class="tool-time">${timeStr}</span></div>`;
      }).join('');
    } else {
      feedEl.innerHTML = `<div style="color:var(--text-muted);font-size:12.5px">${escHtml(t('agNoTools'))}</div>`;
    }
  }
}

$('sel-ag-session').onchange = (e) => wsSend({ type: 'ag_select', id: e.target.value });

// ==================== MULTI-AI HUB (ANTIGRAVITY + CLAUDE + CHATGPT + GEMINI) ====================
const AI_BRAND_META = {
  antigravity: { icon: 'aiAntigravity', color: '#c8232c', colorEnd: '#2b241f', label: 'Antigravity' },
  claude: { icon: 'aiClaude', color: '#d97757', colorEnd: '#5a2b1c', label: 'Claude' },
  chatgpt: { icon: 'aiChatgpt', color: '#10a37f', colorEnd: '#0b3d30', label: 'ChatGPT' },
  gemini: { icon: 'aiGemini', color: '#4e86f7', colorEnd: '#1e3a8a', label: 'Gemini' },
};

function aiStatusLabel(status) {
  if (status === 'WORKING') return t('agWorking');
  if (status === 'ACTIVE') return t('aiStateActive');
  if (status === 'OPEN') return t('aiStateOpen');
  if (status === 'STANDBY') return t('aiStateStandby');
  return t('aiStateOffline');
}

function switchAiTab(tabId, persist = true) {
  const valid = AI_BRAND_META[tabId] ? tabId : 'antigravity';
  activeAiTab = valid;
  if (persist) localStorage.setItem('knit_ai_tab', valid);

  qsAll('#ai-provider-tabs .ai-tab-btn').forEach((btn) => {
    const isAct = btn.dataset.aiTab === valid;
    btn.classList.toggle('active', isAct);
    btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
  });

  const isAg = valid === 'antigravity';
  $('ai-panel-antigravity')?.classList.toggle('hidden', !isAg);
  $('ai-panel-external')?.classList.toggle('hidden', isAg);

  if (isAg) {
    if (lastAg) updateAntigravityUi(lastAg);
  } else {
    renderExternalAiProvider(valid, lastAi?.providers?.[valid] || null);
  }
}

qsAll('#ai-provider-tabs .ai-tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    haptic(10);
    switchAiTab(btn.dataset.aiTab, true);
  });
});

$('btn-ai-ext-open')?.addEventListener('click', async () => {
  if (!activeAiTab || activeAiTab === 'antigravity') return;
  haptic(14);
  try {
    await api('/api/ai/open', 'POST', { provider: activeAiTab });
    toast(t('aiOpenedToast'), 'ok');
  } catch (e) {
    toast(e.message || 'Could not open AI app', 'err');
  }
});

function renderExternalAiProvider(providerId, p) {
  const panel = $('ai-panel-external');
  if (!panel) return;
  const meta = AI_BRAND_META[providerId] || AI_BRAND_META.claude;
  panel.setAttribute('data-provider', providerId);

  const name = p?.name || meta.label;
  const detected = !!p?.detected;
  const status = p?.status || 'OFFLINE';
  const active = status === 'WORKING' || status === 'ACTIVE';

  setSlotIcon('ai-ext-head-ico', meta.icon);
  if ($('ai-ext-head-title')) $('ai-ext-head-title').textContent = `${name} • ${t('aiAutoDetected')}`;
  setSlotIcon('ai-ext-orbit-ico', meta.icon, 'orbit-ico');
  $('ai-ext-orbit')?.classList.toggle('working', active || detected);

  if ($('ai-ext-name')) $('ai-ext-name').textContent = name;
  if ($('ai-ext-fg-pill')) $('ai-ext-fg-pill').classList.toggle('hidden', !p?.foreground);

  if ($('ai-ext-mode-badge')) {
    const rawMode = p?.mode || '';
    const modeTxt = rawMode === 'Not Detected' ? t('aiStateOffline')
      : rawMode === 'Installed' ? t('aiInstalledYes')
      : rawMode === 'Desktop App' ? t('aiDesktopTag')
      : rawMode === 'Browser Tab' ? t('aiBrowserTag')
      : (rawMode || t('aiStateOffline'));
    $('ai-ext-mode-badge').textContent = modeTxt;
    $('ai-ext-mode-badge').className = detected ? 'badge cyan' : 'badge';
  }
  if ($('ai-ext-status-pill')) {
    $('ai-ext-status-pill').textContent = aiStatusLabel(status);
    $('ai-ext-status-pill').className = active ? 'badge green' : detected ? 'badge cyan' : (status === 'STANDBY' ? 'badge amber' : 'badge');
  }
  if ($('btn-ai-ext-open-lbl')) {
    $('btn-ai-ext-open-lbl').textContent = detected ? t('aiFocusPcBtn') : t('aiOpenWebBtn');
  }

  if ($('ai-ext-chat-title')) {
    $('ai-ext-chat-title').textContent = p?.activeChatTitle || (detected ? `${name} (${p?.mode || ''})` : t('aiStateOffline'));
  }
  if ($('ai-ext-source-sub')) {
    $('ai-ext-source-sub').textContent = detected
      ? `${p?.activeApp ? p.activeApp + ' • ' : ''}${p?.activeWindowTitle || p?.mode || ''}`
      : t('aiIdleHint');
  }

  const wins = Array.isArray(p?.windows) ? p.windows : [];
  const cliSessions = Array.isArray(p?.sessions) ? p.sessions : [];
  const todayTok = p?.todayTokens || { total: 0, sessionsToday: 0 };

  if ($('ai-ext-cpu-val')) $('ai-ext-cpu-val').textContent = `${p?.cpuPct ?? 0}%`;
  if ($('ai-ext-proc-sub')) $('ai-ext-proc-sub').textContent = `${p?.processes || 0} ${t('agProcesses')}`;
  if ($('ai-ext-ram-val')) $('ai-ext-ram-val').textContent = `${Math.round(p?.ramMb || 0)} MB`;
  if ($('ai-ext-ram-sub')) $('ai-ext-ram-sub').textContent = p?.desktopRunning ? t('aiDesktopTag') : (p?.browserActive ? t('aiBrowserTag') : t('aiStateStandby'));
  if ($('ai-ext-win-val')) $('ai-ext-win-val').textContent = String(wins.length);
  if ($('ai-ext-win-sub')) $('ai-ext-win-sub').textContent = wins[0]?.app || t('aiWatching');
  if ($('ai-ext-cli-val')) $('ai-ext-cli-val').textContent = todayTok.total > 0 ? fmtNum(todayTok.total) : String(cliSessions.length);
  if ($('ai-ext-cli-sub')) $('ai-ext-cli-sub').textContent = `${todayTok.sessionsToday || cliSessions.length} ${t('agSessions')}`;

  // Dual Sparklines tinted with provider's authentic brand accent
  const hist = Array.isArray(p?.history) ? p.history : [];
  if ($('ai-ext-spark-cpu-now')) $('ai-ext-spark-cpu-now').textContent = `${p?.cpuPct ?? 0}%`;
  if ($('ai-ext-spark-ram-now')) $('ai-ext-spark-ram-now').textContent = `${Math.round(p?.ramMb || 0)} MB`;
  if ($('ai-ext-spark-cpu')) renderSparkline($('ai-ext-spark-cpu'), hist.map((x) => x.cpu), meta.color, meta.colorEnd, 100);
  if ($('ai-ext-spark-ram')) renderSparkline($('ai-ext-spark-ram'), hist.map((x) => x.ramMb), meta.color, meta.colorEnd);

  // Auto-Detected Windows & Browser Tabs (signature-guarded -> ZERO DOM churn!)
  const winBox = $('ai-ext-windows-list');
  if (winBox) {
    const winSig = `${providerId}|${lang}|${wins.map((w) => `${w.foreground ? 1 : 0}:${w.browser ? 1 : 0}:${w.app}:${w.chatTitle || w.title}`).join('|')}`;
    if (winBox.dataset.domSig !== winSig) {
      winBox.dataset.domSig = winSig;
      if (wins.length) {
        winBox.innerHTML = wins.map((w) => {
          const tag = w.browser ? t('aiBrowserTag') : t('aiDesktopTag');
          return `<div class="ai-win-row${w.foreground ? ' fg' : ''}">
            <div style="min-width:0;flex:1">
              <div class="ai-win-title" title="${escHtml(w.title)}">${escHtml(w.chatTitle || w.title)}</div>
              <div class="ai-win-sub">${escHtml(w.app)} • ${escHtml(tag)}</div>
            </div>
            <span class="badge ${w.foreground ? 'green' : ''}">${w.foreground ? escHtml(t('aiForegroundTag')) : escHtml(tag)}</span>
          </div>`;
        }).join('');
      } else {
        winBox.innerHTML = `<div style="color:var(--text-muted);font-size:12.5px;line-height:1.55">${escHtml(t('aiNoWindows'))}</div>`;
      }
    }
  }

  // Auto-Detect Sensor Status + Local CLI Sessions (signature-guarded)
  const sensBox = $('ai-ext-sensors-list');
  if (sensBox) {
    const sensSig = `${providerId}|${lang}|${p?.desktopRunning ? 1 : 0}|${p?.installed ? 1 : 0}|${p?.browserActive ? 1 : 0}|${p?.cliActive ? 1 : 0}|${cliSessions.length}`;
    if (sensBox.dataset.domSig !== sensSig) {
      sensBox.dataset.domSig = sensSig;
      const rows = [
        {
          label: t('aiDetectDesktop'),
          dot: p?.desktopRunning ? 'on' : (p?.installed ? 'installed' : ''),
          badge: p?.desktopRunning ? t('aiDetectedYes') : (p?.installed ? t('aiInstalledYes') : t('aiWatching')),
          badgeCls: p?.desktopRunning ? 'badge green' : (p?.installed ? 'badge amber' : 'badge'),
        },
        {
          label: t('aiDetectBrowser'),
          dot: p?.browserActive ? 'on' : '',
          badge: p?.browserActive ? t('aiDetectedYes') : t('aiWatching'),
          badgeCls: p?.browserActive ? 'badge green' : 'badge',
        },
        {
          label: t('aiDetectCli'),
          dot: p?.cliActive ? 'on' : (cliSessions.length ? 'installed' : ''),
          badge: p?.cliActive ? t('aiDetectedYes') : (cliSessions.length ? `${cliSessions.length} ${t('agSessions')}` : t('aiWatching')),
          badgeCls: p?.cliActive ? 'badge green' : (cliSessions.length ? 'badge cyan' : 'badge'),
        },
      ];
      sensBox.innerHTML = rows.map((r) => `
        <div class="ai-sensor-row">
          <span class="ai-sensor-left"><span class="ai-sensor-dot ${r.dot}"></span><span>${escHtml(r.label)}</span></span>
          <span class="${r.badgeCls}">${escHtml(r.badge)}</span>
        </div>`).join('');
    }
  }

  const cliBox = $('ai-ext-cli-list');
  if (cliBox) {
    const cliSig = `${providerId}|${cliSessions.slice(0, 6).map((s) => `${s.id}:${s.tokens?.total || 0}:${Math.floor((s.ageSec || 0) / 30)}`).join('|')}`;
    if (cliBox.dataset.domSig !== cliSig) {
      cliBox.dataset.domSig = cliSig;
      if (cliSessions.length) {
        cliBox.innerHTML = cliSessions.slice(0, 6).map((s) => `
          <div class="tool-row">
            <span class="tool-tag">${escHtml(s.model || name)}</span>
            <span class="tool-detail" title="${escHtml(s.title)}">${escHtml(s.title)}</span>
            <span class="tool-time">${s.tokens?.total ? fmtNum(s.tokens.total) : (s.ageSec < 60 ? `${s.ageSec}s` : `${Math.round(s.ageSec / 60)}m`)}</span>
          </div>`).join('');
      } else {
        cliBox.innerHTML = '';
      }
    }
  }
}

function updateAiHubUi(ai) {
  if (!ai) return;
  lastAi = ai;
  const provs = ai.providers || {};
  const summary = ai.summary || { activeCount: 0, totalCount: 4, workingIds: [] };

  // Pulse sidebar AI dot if ANY detected AI is working or active!
  const anyWorking = (summary.workingIds && summary.workingIds.length > 0) || ai.antigravity?.active?.liveState === 'WORKING';
  $('nav-dot-ag')?.classList.toggle('on', anyWorking);

  if ($('ai-autodetect-txt')) {
    $('ai-autodetect-txt').textContent = `${t('aiAutoDetected')}: ${summary.activeCount || 0} / ${summary.totalCount || 4}`;
  }
  if ($('ai-autodetect-pill')) {
    $('ai-autodetect-pill').className = (summary.activeCount > 0) ? 'badge green' : 'badge';
  }

  for (const key of ['antigravity', 'claude', 'chatgpt', 'gemini']) {
    const p = provs[key];
    const dot = $(`ai-dot-${key}`);
    const sub = $(`ai-tab-sub-${key}`);
    if (dot) {
      dot.className = 'ai-detect-dot' + (p?.detected ? ' live' : (p?.status === 'STANDBY' ? ' standby' : ''));
    }
    if (sub) {
      if (p?.detected) {
        sub.textContent = p.status === 'WORKING' ? t('agWorking') : (p.browserActive && !p.desktopRunning ? t('aiBrowserTag') : aiStatusLabel(p.status));
      } else {
        sub.textContent = aiStatusLabel(p?.status || 'OFFLINE');
      }
    }
  }

  if (activeView === 'ag' && activeAiTab !== 'antigravity') {
    renderExternalAiProvider(activeAiTab, provs[activeAiTab] || null);
  }
}

// ==================== LIVE AI ALERTS, IN-APP NOTIFICATIONS & REMOTE APPROVALS ====================
let aiChimeCtx = null;
function playAiChime(kind = 'done') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!aiChimeCtx) aiChimeCtx = new AudioCtx();
    if (aiChimeCtx.state === 'suspended') aiChimeCtx.resume().catch(() => {});
    const now = aiChimeCtx.currentTime;
    const notes = kind === 'done' ? [587.33, 880] : [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = aiChimeCtx.createOscillator();
      const gain = aiChimeCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.085);
      gain.gain.setValueAtTime(0.0001, now + i * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.06, now + i * 0.085 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.085 + 0.22);
      osc.connect(gain);
      gain.connect(aiChimeCtx.destination);
      osc.start(now + i * 0.085);
      osc.stop(now + i * 0.085 + 0.24);
    });
  } catch {}
}

function fmtRelativeTime(ts) {
  const sec = Math.max(0, Math.round((Date.now() - (Number(ts) || Date.now())) / 1000));
  if (sec < 12) return t('aiAlertJustNow');
  if (sec < 60) return `${sec}s`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m`;
  return `${Math.round(min / 60)}h`;
}

function getAlertTitle(alert) {
  if (!alert) return '';
  return (lang === 'ar' && alert.titleAr) ? alert.titleAr : (alert.title || '');
}

function getAlertKindLabel(kind) {
  if (kind === 'done') return t('aiAlertKindDone');
  if (kind === 'question') return t('aiAlertKindQuestion');
  return t('aiAlertKindPerm');
}

function buildAlertActionsHtml(alert, surface) {
  const actions = Array.isArray(alert.actions) ? alert.actions : [];
  const isQ = alert.kind === 'question';
  let html = '';
  if (actions.length > 0) {
    html += `<div class="ai-action-row${isQ ? ' options-col' : ''}">`;
    actions.forEach((act, idx) => {
      const roleCls = act.role === 'reject' ? 'reject' : (act.role === 'option' || isQ ? 'option' : 'approve');
      const prefix = (roleCls === 'option') ? `<span class="ai-opt-idx">${idx + 1}</span>` : '';
      html += `<button type="button" class="ai-act-btn ${roleCls}" data-ai-act="respond" data-alert-id="${escHtml(alert.id)}" data-action-id="${escHtml(act.id || '')}" data-action-label="${escHtml(act.label || '')}" data-surface="${surface}">${prefix}<span>${escHtml(act.label || '')}</span></button>`;
    });
    html += '</div>';
  }
  if (alert.allowCustomReply) {
    html += `<form class="ai-reply-row" data-ai-reply-form="${escHtml(alert.id)}" data-surface="${surface}">
      <input type="text" class="ai-reply-input" placeholder="${escHtml(t('aiAlertReplyPh'))}" maxlength="400" />
      <button type="submit" class="chip-btn primary" style="padding:7px 11px;font-size:11.5px;flex-shrink:0">${escHtml(t('aiAlertReplySend'))}</button>
    </form>`;
  }
  return html;
}

function handleIncomingAiAlert(alert) {
  if (!alert || !alert.id) return;
  if (!aiNotifyEnabled && alert.source !== 'test') return;
  if (alert.kind === 'done' && !aiNotifyDone && alert.source !== 'test') return;
  if ((alert.kind === 'permission' || alert.kind === 'question') && !aiNotifyPrompts && alert.source !== 'test') return;

  haptic(alert.kind === 'done' ? 18 : 28);
  playAiChime(alert.kind);

  // When user is already viewing the AI tab, permission/question alerts render directly
  // at the top of #ai-alerts-hub-card without overlapping a duplicate floating card on top!
  if (activeView === 'ag' && alert.kind !== 'done') {
    return;
  }

  // Store in floating popup map (keep newest 2 so mobile screen never gets crowded)
  if (popupAiAlerts.has(alert.id)) {
    const old = popupAiAlerts.get(alert.id);
    if (old.timer) clearTimeout(old.timer);
  }
  const timer = alert.kind === 'done'
    ? setTimeout(() => removePopupAiAlert(alert.id), 11000)
    : null;
  popupAiAlerts.set(alert.id, { alert, timer });
  while (popupAiAlerts.size > 2) {
    const firstKey = popupAiAlerts.keys().next().value;
    removePopupAiAlert(firstKey);
  }

  renderAiPopupStack();
}

function removePopupAiAlert(alertId) {
  const entry = popupAiAlerts.get(alertId);
  if (entry) {
    if (entry.timer) clearTimeout(entry.timer);
    popupAiAlerts.delete(alertId);
    renderAiPopupStack();
  }
}

function renderAiPopupStack() {
  const stack = $('ai-alert-stack');
  if (!stack) return;
  if (popupAiAlerts.size === 0) {
    stack.innerHTML = '';
    return;
  }
  const items = Array.from(popupAiAlerts.values()).map((x) => x.alert).reverse();
  stack.innerHTML = items.map((a) => {
    const provCls = ['claude', 'chatgpt', 'gemini'].includes(a.provider) ? a.provider : 'ag';
    const kindCls = a.kind === 'done' ? 'done' : (a.kind === 'question' ? 'question' : 'permission');
    const qStepBadge = (a.kind === 'question' && (a.questionTotal || 1) > 1)
      ? `<span class="ai-alert-kind-tag">${(a.questionIndex || 0) + 1} / ${a.questionTotal}</span>`
      : '';
    const hasMoreQ = a.kind === 'question' && ((a.questionIndex || 0) + 1) < (a.questionTotal || 1);
    return `<div class="ai-toast-card kind-${kindCls}" data-popup-alert-id="${escHtml(a.id)}">
      <div class="ai-alert-top">
        <div class="ai-alert-meta">
          <span class="ai-alert-prov-tag ${provCls}">${escHtml(a.providerName || a.provider || 'AI')}</span>
          <span class="ai-alert-kind-tag ${kindCls}">${escHtml(getAlertKindLabel(a.kind))}</span>
          ${qStepBadge}
        </div>
        <button type="button" class="ai-alert-close" data-ai-act="close-popup" data-alert-id="${escHtml(a.id)}" aria-label="Dismiss">×</button>
      </div>
      <div class="ai-alert-title">${escHtml(getAlertTitle(a))}</div>
      ${a.body ? `<div class="ai-alert-body">${escHtml(a.body)}</div>` : ''}
      ${buildAlertActionsHtml(a, 'popup')}
      <div class="ai-toast-foot">
        <span>${escHtml(fmtRelativeTime(a.createdAt))}</span>
        <div style="display:flex;align-items:center;gap:10px">
          ${hasMoreQ ? `<button type="button" class="ai-link-btn" data-ai-act="next-q" data-alert-id="${escHtml(a.id)}">${escHtml(t('aiAlertNextQ'))} →</button>` : ''}
          <button type="button" class="ai-link-btn" data-ai-act="open-tab" data-provider="${escHtml(a.provider || 'antigravity')}" data-alert-id="${escHtml(a.id)}">${escHtml(t('aiAlertOpenTab'))}</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

function renderAiAlertsUi(state) {
  if (!state || typeof state !== 'object') return;
  lastAiAlerts = {
    active: Array.isArray(state.active) ? state.active : [],
    history: Array.isArray(state.history) ? state.history : [],
    pendingCount: Number(state.pendingCount) || 0,
  };

  // Sync nav & mobile dock pending count badges
  const pending = lastAiAlerts.active.filter((a) => a.kind === 'permission' || a.kind === 'question');
  const badgeCount = pending.length;
  for (const id of ['nav-ai-alert-badge', 'dock-ai-alert-badge']) {
    const el = $(id);
    if (!el) continue;
    el.textContent = badgeCount > 9 ? '9+' : String(badgeCount);
    el.classList.toggle('hidden', badgeCount === 0);
  }

  // Sync & prune floating popups (remove resolved ones, and live-update multi-question step changes!)
  const activeById = new Map(lastAiAlerts.active.map((a) => [a.id, a]));
  let popupsChanged = false;
  for (const [pid, entry] of popupAiAlerts) {
    if (entry.alert.kind !== 'done') {
      const fresh = activeById.get(pid);
      if (!fresh) {
        if (entry.timer) clearTimeout(entry.timer);
        popupAiAlerts.delete(pid);
        popupsChanged = true;
      } else if (fresh.questionIndex !== entry.alert.questionIndex || fresh.body !== entry.alert.body) {
        entry.alert = fresh;
        popupsChanged = true;
      }
    }
  }
  if (popupsChanged) renderAiPopupStack();

  const card = $('ai-alerts-hub-card');
  const activeBox = $('ai-alerts-active-list');
  const histBox = $('ai-alerts-history-list');
  const countBadge = $('ai-alerts-count-badge');
  if (!card || !activeBox || !histBox) return;

  const hasAnything = lastAiAlerts.active.length > 0 || lastAiAlerts.history.length > 0;
  card.classList.toggle('hidden', !hasAnything);
  if (!hasAnything) {
    lastAiAlertsSig = '';
    return;
  }

  if (countBadge) {
    if (badgeCount > 0) {
      countBadge.textContent = `${badgeCount} ${t('aiAlertsPendingLbl')}`;
      countBadge.className = 'badge red';
    } else {
      countBadge.textContent = `${lastAiAlerts.history.length} ${t('aiAlertsRecentLbl')}`;
      countBadge.className = 'badge green';
    }
  }

  // Avoid clobbering active DOM if nothing changed (preserves typing inside custom reply input!)
  const sig = lang + '|' + JSON.stringify(lastAiAlerts.active.map((a) => [a.id, a.questionIndex || 0, a.body, (a.actions || []).length])) + '|' + JSON.stringify(lastAiAlerts.history.slice(0, 5).map((h) => [h.id, h.resolvedLabel]));
  if (sig === lastAiAlertsSig) return;
  lastAiAlertsSig = sig;

  activeBox.innerHTML = lastAiAlerts.active.map((a) => {
    const provCls = ['claude', 'chatgpt', 'gemini'].includes(a.provider) ? a.provider : 'ag';
    const kindCls = a.kind === 'question' ? 'question' : 'permission';
    const qStepBadge = (a.kind === 'question' && (a.questionTotal || 1) > 1)
      ? `<span class="ai-alert-kind-tag">${(a.questionIndex || 0) + 1} / ${a.questionTotal}</span>`
      : '';
    const hasMoreQ = a.kind === 'question' && ((a.questionIndex || 0) + 1) < (a.questionTotal || 1);
    return `<div class="ai-hub-alert-box kind-${kindCls}" data-hub-alert-id="${escHtml(a.id)}">
      <div class="ai-alert-top">
        <div class="ai-alert-meta">
          <span class="ai-alert-prov-tag ${provCls}">${escHtml(a.providerName || a.provider || 'AI')}</span>
          <span class="ai-alert-kind-tag ${kindCls}">${escHtml(getAlertKindLabel(a.kind))}</span>
          ${qStepBadge}
        </div>
        <button type="button" class="ai-alert-close" data-ai-act="dismiss" data-alert-id="${escHtml(a.id)}" aria-label="Dismiss">×</button>
      </div>
      <div class="ai-alert-title">${escHtml(getAlertTitle(a))}</div>
      ${a.body ? `<div class="ai-alert-body">${escHtml(a.body)}</div>` : ''}
      ${buildAlertActionsHtml(a, 'hub')}
      ${hasMoreQ ? `<div class="ai-toast-foot"><span></span><button type="button" class="ai-link-btn" data-ai-act="next-q" data-alert-id="${escHtml(a.id)}">${escHtml(t('aiAlertNextQ'))} →</button></div>` : ''}
    </div>`;
  }).join('');

  histBox.innerHTML = lastAiAlerts.history.slice(0, 5).map((h) => {
    const provCls = ['claude', 'chatgpt', 'gemini'].includes(h.provider) ? h.provider : 'ag';
    const rightBadge = h.resolvedLabel
      ? `<span class="badge">${escHtml(h.resolvedLabel)}</span>`
      : `<span class="ai-history-time">${escHtml(fmtRelativeTime(h.createdAt))}</span>`;
    return `<div class="ai-history-row">
      <span class="ai-alert-prov-tag ${provCls}">${escHtml(h.providerName || h.provider || 'AI')}</span>
      <div class="ai-history-main">
        <div class="ai-history-title">${escHtml(getAlertTitle(h))}</div>
        ${h.body ? `<div class="ai-history-sub">${escHtml(h.body)}</div>` : ''}
      </div>
      ${rightBadge}
    </div>`;
  }).join('');
}

async function respondToAiAlert(alertId, { actionId = '', label = '', customReply = '' } = {}, triggerEl = null) {
  if (!alertId) return;
  haptic(14);
  const container = triggerEl?.closest?.('.ai-toast-card, .ai-hub-alert-box');
  const btns = container ? Array.from(container.querySelectorAll('button')) : [];
  btns.forEach((b) => { b.disabled = true; });
  try {
    const r = await api('/api/ai/alerts/respond', 'POST', { alertId, actionId, label, customReply });
    if (r?.state) renderAiAlertsUi(r.state);
    if (r?.ok) {
      if (r.hasNextQuestion && r.alert) {
        // Multi-question wizard: smoothly show the next question inside the same popup & AI Tab!
        if (popupAiAlerts.has(alertId)) {
          popupAiAlerts.get(alertId).alert = r.alert;
          renderAiPopupStack();
        }
        toast(`${t('aiAlertNextQToast')} (${(r.nextQuestionIndex || 0) + 1}/${r.questionTotal || 2})`, 'ok');
      } else {
        removePopupAiAlert(alertId);
        toast(`${t('aiAlertSentOk')} ${r.clickedLabel || label || customReply}`, 'ok');
      }
    } else {
      btns.forEach((b) => { b.disabled = false; });
      toast(r?.error || 'Could not send response to PC window', 'err');
    }
  } catch (e) {
    btns.forEach((b) => { b.disabled = false; });
    toast(e.message || 'Failed to respond', 'err');
  }
}

async function dismissAiAlert(alertId) {
  if (!alertId) return;
  removePopupAiAlert(alertId);
  try {
    const r = await api('/api/ai/alerts/dismiss', 'POST', { alertId });
    if (r?.state) renderAiAlertsUi(r.state);
  } catch {}
}

document.addEventListener('click', (e) => {
  const btn = e.target?.closest?.('[data-ai-act]');
  if (!btn) return;
  const act = btn.dataset.aiAct;
  const alertId = btn.dataset.alertId || '';
  if (act === 'respond') {
    respondToAiAlert(alertId, {
      actionId: btn.dataset.actionId || '',
      label: btn.dataset.actionLabel || '',
    }, btn);
  } else if (act === 'close-popup') {
    haptic(8);
    // Permanently dismiss the alert on server too so it never re-fires after closing!
    dismissAiAlert(alertId);
  } else if (act === 'next-q') {
    haptic(10);
    respondToAiAlert(alertId, { actionId: '__next_question__' }, btn);
  } else if (act === 'dismiss') {
    haptic(8);
    dismissAiAlert(alertId);
  } else if (act === 'open-tab') {
    haptic(10);
    const prov = btn.dataset.provider || 'antigravity';
    removePopupAiAlert(alertId);
    window.__knitOpenAiAlert(prov, alertId);
  }
});

document.addEventListener('submit', (e) => {
  const form = e.target?.closest?.('[data-ai-reply-form]');
  if (!form) return;
  e.preventDefault();
  const alertId = form.dataset.aiReplyForm || '';
  const inp = form.querySelector('.ai-reply-input');
  const txt = (inp?.value || '').trim();
  if (!txt) return;
  respondToAiAlert(alertId, { customReply: txt }, form.querySelector('button[type="submit"]'));
});

window.__knitOpenAiAlert = (provider, alertId) => {
  if (!showAntigravity) {
    showAntigravity = true;
    applyShowAntigravity();
  }
  switchView('ag');
  if (provider && AI_BRAND_META[provider]) {
    switchAiTab(provider, true);
  }
  setTimeout(() => {
    const card = $('ai-alerts-hub-card');
    if (card && !card.classList.contains('hidden')) {
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, 120);
};
window.switchView = switchView;

// Mobile-only 1-Tap Background Clipboard Permission Row + Automatic One-Time First-Launch Prompt
function syncOverlayPermUi(explicitState = null) {
  const row = $('pref-row-overlay');
  const btn = $('btn-overlay-perm');
  const modal = $('overlay-onb-overlay');
  if (!isNativeAndroidApp || !window.KnitNative?.openOverlaySettings) {
    row?.classList.add('hidden');
    modal?.classList.add('hidden');
    return;
  }
  row?.classList.remove('hidden');
  let granted = false;
  if (typeof explicitState === 'boolean') granted = explicitState;
  else {
    try { granted = !!window.KnitNative.canDrawOverlays?.(); } catch {}
  }
  if (btn) {
    btn.textContent = granted ? t('prefOverlayEnabled') : t('prefOverlayEnableBtn');
    btn.className = granted ? 'chip-btn active' : 'chip-btn primary';
  }
  if (granted) {
    modal?.classList.add('hidden');
    localStorage.setItem('knit_overlay_prompt_done', '1');
  } else if (modal && localStorage.getItem('knit_overlay_prompt_done') !== '1') {
    // Automatically show 1-time prompt on first mobile open so user never has to hunt in Settings!
    modal.classList.remove('hidden');
  }
}
window.__onKnitOverlayState = (granted) => syncOverlayPermUi(!!granted);
function syncBatteryOptUi(ignored) {
  const banner = $('cam-bat-opt-banner');
  if (!banner) return;
  if (!isNativeAndroidApp || !window.KnitNative?.isBatteryOptimizationIgnored) {
    banner.classList.add('hidden');
    return;
  }
  let ok = ignored;
  if (typeof ok !== 'boolean') {
    try { ok = !!window.KnitNative.isBatteryOptimizationIgnored(); } catch { ok = true; }
  }
  banner.classList.toggle('hidden', !!ok);
}
window.__onKnitBatteryOptState = (ignored) => syncBatteryOptUi(!!ignored);
$('btn-cam-bat-opt')?.addEventListener('click', () => {
  haptic(14);
  try { window.KnitNative?.requestIgnoreBatteryOptimization?.(); } catch {}
});
syncBatteryOptUi();
$('btn-overlay-perm')?.addEventListener('click', () => {
  haptic(14);
  try { window.KnitNative?.openOverlaySettings?.(); } catch {}
});
$('btn-ov-onb-lang')?.addEventListener('click', () => {
  haptic(10);
  lang = lang === 'ar' ? 'en' : 'ar';
  localStorage.setItem('nexus_lang', lang);
  applyLang();
  saveAppSettings({ language: lang }, true);
});
$('btn-ov-onb-enable')?.addEventListener('click', () => {
  haptic(16);
  localStorage.setItem('knit_overlay_prompt_done', '1');
  $('overlay-onb-overlay')?.classList.add('hidden');
  try { window.KnitNative?.openOverlaySettings?.(); } catch {}
});
$('btn-ov-onb-later')?.addEventListener('click', () => {
  haptic(10);
  localStorage.setItem('knit_overlay_prompt_done', '1');
  $('overlay-onb-overlay')?.classList.add('hidden');
});
setTimeout(() => syncOverlayPermUi(), 900);

// ==================== QUICK PC ACTIONS ====================
$('btn-act-lock').onclick = async () => {
  haptic(20);
  await api('/api/sys/action', 'POST', { action: 'lock' }).catch(() => {});
  toast(t('toastPcLocked'), 'ok');
};
$('btn-act-sleep').onclick = async () => {
  haptic(16);
  await api('/api/sys/action', 'POST', { action: 'sleep_display' }).catch(() => {});
  toast(t('toastDisplaySleep'), 'ok');
};
async function capturePcScreenshotToPhoneGallery() {
  try {
    haptic(14);
    toast(t('toastCapturingShot'));
    const shot = await api(`/api/screenshot?monitor=${pcMonitor}`);
    if (!shot?.data) throw new Error(lang === 'ar' ? 'تعذر التقاط شاشة الكمبيوتر' : 'Failed to capture PC screen');
    const b64 = String(shot.data).replace(/^data:image\/[^;]+;base64,/, '');
    if (isNativeAndroidApp && window.KnitNative?.savePhotoToGallery) {
      const ok = window.KnitNative.savePhotoToGallery(b64);
      if (ok === false) throw new Error(lang === 'ar' ? 'تعذر حفظ اللقطة في الجاليري' : 'Failed to save to Gallery');
      toast(`${t('toastShotSavedGallery')} (${shot.w}×${shot.h})`, 'ok');
      return;
    }
    const a = document.createElement('a');
    a.href = shot.data;
    a.download = `Knit_PC_${Date.now()}.jpg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast(`${t('toastShotSaved')} (${shot.w}×${shot.h})`, 'ok');
  } catch (e) {
    toast(e.message || 'Screenshot failed', 'err');
  }
}

$('btn-act-shot')?.addEventListener('click', () => capturePcScreenshotToPhoneGallery());
$('btn-hub-dev-opt')?.addEventListener('click', () => {
  haptic(14);
  if (isNativeAndroidApp && window.KnitNative?.openBuildNumberSettings) {
    try {
      window.KnitNative.openBuildNumberSettings();
      toast(t('toastOpeningBuildNum'), 'ok');
      return;
    } catch {}
  }
  if (/Android/i.test(navigator.userAgent || '')) {
    try {
      window.location.href = 'intent:#Intent;action=android.settings.DEVICE_INFO_SETTINGS;end';
      toast(t('toastOpeningBuildNum'), 'ok');
      return;
    } catch {}
  }
  toast(t('toastDevOptPhoneOnly'));
});
function base64ToBlob(b64, mime = 'image/png') {
  const clean = String(b64 || '').replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
  const bin = atob(clean);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => {
      const s = String(fr.result || '');
      const idx = s.indexOf(',');
      resolve(idx >= 0 ? s.slice(idx + 1) : s);
    };
    fr.onerror = () => reject(new Error('Read failed'));
    fr.readAsDataURL(blob);
  });
}

async function writeBrowserClipboardImage(b64, mime = 'image/png') {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return false;
  try {
    const blob = base64ToBlob(b64, mime);
    let pngBlob = blob;
    if (mime !== 'image/png') {
      const bmp = await createImageBitmap(blob);
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      c.getContext('2d').drawImage(bmp, 0, 0);
      bmp.close?.();
      pngBlob = await new Promise((res) => c.toBlob(res, 'image/png'));
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
    return true;
  } catch {
    return false;
  }
}

async function readBrowserClipboardImage() {
  if (!navigator.clipboard?.read) return null;
  try {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const imgType = item.types.find((tp) => tp.startsWith('image/'));
      if (imgType) {
        const blob = await item.getType(imgType);
        if (blob && blob.size > 16 && blob.size < 14 * 1024 * 1024) {
          const imageBase64 = await blobToBase64(blob);
          return { imageBase64, mime: imgType };
        }
      }
    }
  } catch {}
  return null;
}

$('btn-act-clip-get').onclick = async () => {
  try {
    if (!isMobileDevice) {
      // Desktop PC App: "Copy from Phone" -> pull latest image OR text from Android phone straight to Windows PC clipboard!
      toast(t('toastPullingPhoneClip'));
      const r = await api('/api/phone/clipboard');
      if (r.kind === 'image' && r.ok) {
        toast(t('toastCopiedImgFromPhone'), 'ok');
        return;
      }
      if (!r.text) {
        return toast((r.needsOverlayPermission || r.needsForeground) ? t('toastPhoneClipForeground') : t('toastPhoneClipEmpty'), 'err');
      }
      await navigator.clipboard?.writeText(r.text).catch(() => {});
      toast(`${t('toastCopiedFromPhone')} "${r.text.slice(0, 45)}"`, 'ok');
      return;
    }
    // Mobile App: "Copy from PC" -> pull Windows PC image OR text directly into Android system clipboard!
    haptic(14);
    const r = await api('/api/clipboard');
    if (r.kind === 'image' && r.imageBase64) {
      let wrote = false;
      if (isNativeAndroidApp && window.KnitNative?.setClipboardImage) {
        try { wrote = !!window.KnitNative.setClipboardImage(r.imageBase64, r.mime || 'image/png'); } catch {}
      } else {
        wrote = await writeBrowserClipboardImage(r.imageBase64, r.mime || 'image/png');
      }
      toast(wrote ? t('toastPulledPcImgClip') : t('toastPcClipEmpty'), wrote ? 'ok' : 'err');
      return;
    }
    if (!r.text) return toast(t('toastPcClipEmpty'));
    if (isNativeAndroidApp && window.KnitNative?.setClipboardText) {
      try { window.KnitNative.setClipboardText(r.text); } catch {}
    }
    await navigator.clipboard?.writeText(r.text).catch(() => {});
    toast(`${t('toastPulledPcClip')} "${r.text.slice(0, 40)}"`, 'ok');
  } catch (e) { toast(e.message, 'err'); }
};
$('btn-act-clip-send').onclick = async () => {
  try {
    if (!isMobileDevice) {
      // Desktop PC App: "Copy to Phone" -> send current Windows PC image OR text directly to Android Phone clipboard!
      toast(t('toastPushingPhoneClip'));
      let r = await api('/api/phone/clipboard', 'POST', {});
      if (!r.ok && r.kind !== 'image' && !r.text) {
        // Fallback: try WebView2 / Browser Clipboard API (image first, then text) before ever prompting!
        const webImg = await readBrowserClipboardImage();
        if (webImg) {
          r = await api('/api/phone/clipboard', 'POST', webImg);
        } else {
          let webClip = '';
          try { webClip = String((await navigator.clipboard?.readText?.()) || ''); } catch {}
          if (webClip) {
            r = await api('/api/phone/clipboard', 'POST', { text: webClip });
          }
        }
      }
      if (r.ok && r.kind === 'image') {
        toast(t('toastCopiedImgToPhone'), 'ok');
        return;
      }
      if (!r.ok && !r.text && r.kind !== 'image') {
        const manual = prompt(t('promptPcEmptyToPhone')) || '';
        if (!manual) return;
        const r2 = await api('/api/phone/clipboard', 'POST', { text: manual });
        if (!r2.ok) return toast(t('toastPhoneWifiErr'), 'err');
        return toast(`${t('toastCopiedToPhone')} "${manual.slice(0, 45)}"`, 'ok');
      }
      if (!r.ok) return toast(r.error || t('toastPhoneWifiErr'), 'err');
      toast(`${t('toastCopiedToPhone')} "${r.text.slice(0, 45)}"`, 'ok');
      return;
    }
    // Mobile App: "Send to PC" -> grab latest Phone image OR text directly & push to Windows PC clipboard!
    haptic(14);
    if (isNativeAndroidApp && window.KnitNative?.getClipboardRich) {
      try {
        const raw = window.KnitNative.getClipboardRich();
        if (raw) {
          const rc = JSON.parse(raw);
          if (rc.kind === 'image' && rc.imageBase64) {
            await api('/api/clipboard', 'POST', { imageBase64: rc.imageBase64, mime: rc.mime || 'image/png' });
            toast(t('toastSentImgToPc'), 'ok');
            return;
          }
          if (rc.text) {
            await api('/api/clipboard', 'POST', { text: rc.text });
            toast(`${t('toastSentToPc')} "${rc.text.slice(0, 42)}"`, 'ok');
            return;
          }
        }
      } catch {}
    } else {
      const webImg = await readBrowserClipboardImage();
      if (webImg) {
        await api('/api/clipboard', 'POST', webImg);
        toast(t('toastSentImgToPc'), 'ok');
        return;
      }
    }
    let text = '';
    if (isNativeAndroidApp && window.KnitNative?.getClipboardText) {
      try { text = String(window.KnitNative.getClipboardText() || ''); } catch {}
    }
    if (!text) {
      try { text = String((await navigator.clipboard?.readText?.()) || ''); } catch {}
    }
    if (!text) {
      if (isNativeAndroidApp) {
        return toast(t('toastPhoneClipEmptySelf'), 'err');
      }
      text = prompt(t('promptPhoneToPc')) || '';
    }
    if (!text) return;
    await api('/api/clipboard', 'POST', { text });
    toast(`${t('toastSentToPc')} "${text.slice(0, 42)}"`, 'ok');
  } catch (e) { toast(e.message, 'err'); }
};

// ==================== 100% LOCAL WI-FI FILE TRANSFER (0 MB INTERNET CONSUMPTION!) ====================
let ftState = {
  pcDestDir: '',
  defaultPcDestDir: '',
  httpPort: 7777,
  httpsPort: 7778,
  lanHttpBase: '',
  lanHttpsBase: '',
  isLocalLan: true,
  items: [],
};
let ftPhoneDest = { mode: 'preset', preset: 'downloads', label: 'Downloads/Knit', treeUri: '' };
const ftDownloadedIds = new Set();
let ftStagedQueue = []; // [{ id, name, size, mime, kind: 'pc_path'|'web_file'|'web_folder'|'android_uri', isFolder?: boolean, fileCount?: number, file?: File, files?: File[] }]
let ftUnreadCount = 0;
let ftActiveXhr = null;
let ftWebBusy = false;
let ftLocalNativeActive = false;
let ftLiveProgressData = null;
let ftLastProgressSyncSentAt = 0;
let ftPendingApprovalReqId = '';
let ftApprovalPollTimer = null;
let ftApprovalResolveFn = null;

const FT_FOLDER_MINI_SVG = `<svg class="sumi-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.5a2 2 0 0 1 2-2h4.2l1.8 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" stroke-width="2"/></svg>`;

function notifyPcIncomingTransfer(req) {
  if (isMobileDevice || !req) return;
  const isDir = req.kind === 'folder' || !!req.folderName;
  const title = lang === 'ar'
    ? `Knit — طلب نقل من ${req.deviceName || 'الموبايل'}`
    : `Knit — Transfer from ${req.deviceName || 'Phone'}`;
  const summary = isDir
    ? `${req.folderName || t('ftFolderWord')} (${req.fileCount || 1} ${t('ftQueueFilesWord')} • ${fmtFileSize(req.totalBytes)})`
    : `${req.fileCount || 1} ${t('ftQueueFilesWord')} • ${fmtFileSize(req.totalBytes)}`;
  const body = lang === 'ar'
    ? `${summary} — افتح Knit للموافقة أو الرفض`
    : `${summary} — Click to Approve or Decline in Knit`;
  // 1) Native Knit PC Tray Balloon Tip (works even when Knit is minimized to tray!)
  try {
    if (window.chrome?.webview?.postMessage) {
      window.chrome.webview.postMessage(`notify_transfer|${title.replace(/\|/g, ' ')}|${body.replace(/\|/g, ' ')}`);
    }
  } catch {}
  // 2) Standard Browser Notification fallback when open in desktop browser tab in background
  try {
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      const n = new Notification(title, { body, icon: '/knit-icon.png', tag: `knit-ft-${req.reqId}` });
      n.onclick = () => { try { window.focus(); n.close(); } catch {} };
    }
  } catch {}
}

function renderFtApprovalStack() {
  const stack = $('ft-approval-stack');
  if (!stack || isMobileDevice) return;
  if (pendingFileTransferReqs.size === 0) {
    stack.innerHTML = '';
    return;
  }
  const destPath = ftState.pcDestDir || ftState.defaultPcDestDir || 'Downloads\\Knit';
  const items = [...pendingFileTransferReqs.values()];
  stack.innerHTML = items.map((r) => {
    const isDir = r.kind === 'folder' || !!r.folderName;
    const headline = isDir
      ? (r.folderName || t('ftFolderWord'))
      : `${r.fileCount || 1} ${t('ftQueueFilesWord')}`;
    const subMetaHtml = isDir
      ? `${Number(r.fileCount) || 1} ${escHtml(t('ftQueueFilesWord'))} • <bdi dir="ltr">${escHtml(fmtFileSize(r.totalBytes))}</bdi>`
      : `<bdi dir="ltr">${escHtml(fmtFileSize(r.totalBytes))}</bdi>`;
    const samples = Array.isArray(r.sampleNames) && r.sampleNames.length
      ? `<div class="ft-req-samples" title="${escHtml(r.sampleNames.join(', '))}">${escHtml(r.sampleNames.slice(0, 3).join(', '))}</div>`
      : '';
    return `
      <div class="ft-req-card" data-ft-req-id="${escHtml(r.reqId)}">
        <div class="ft-req-badge"><span class="live-dot-pip"></span><span>${escHtml(t('ftReqTag'))}</span></div>
        <div class="pair-req-dev">
          <span>${escHtml(r.deviceName || 'Phone')}</span>
          <span class="pair-req-ip" dir="ltr"><bdi dir="ltr">${escHtml(fmtFileSize(r.totalBytes))}</bdi></span>
        </div>
        <div class="ft-req-payload">
          <span class="ft-ext${isDir ? ' dir' : ''}">${isDir ? FT_FOLDER_MINI_SVG : escHtml(getFileExtTag((r.sampleNames && r.sampleNames[0]) || 'FILE'))}</span>
          <div class="ft-meta">
            <div class="ft-name" title="${escHtml(headline)}">${escHtml(headline)}</div>
            <div class="ft-sub">${subMetaHtml}</div>
            ${samples}
          </div>
        </div>
        <div class="ft-req-dest-row">
          <span>${escHtml(t('ftReqSaveToLbl'))}</span>
          <span class="ft-req-dest-path" dir="ltr" title="${escHtml(destPath)}">${escHtml(destPath)}</span>
          <button type="button" class="chip-btn" style="padding:3px 8px;font-size:10.5px;flex-shrink:0" data-ft-req-chdir="1">${escHtml(t('ftReqChangeDirBtn'))}</button>
        </div>
        <div class="pair-req-actions">
          <button type="button" class="ai-act-btn approve" data-ft-req-act="approve" data-ft-req-id="${escHtml(r.reqId)}">${escHtml(t('ftReqApproveBtn'))}</button>
          <button type="button" class="ai-act-btn reject" data-ft-req-act="decline" data-ft-req-id="${escHtml(r.reqId)}">${escHtml(t('ftReqDeclineBtn'))}</button>
        </div>
      </div>
    `;
  }).join('');
}

$('ft-approval-stack')?.addEventListener('click', async (e) => {
  const chBtn = e.target?.closest?.('[data-ft-req-chdir]');
  if (chBtn) {
    try {
      const r = await api('/api/files/pick-pc-folder', 'POST', {});
      if (!r.cancelled && r.pcDestDir) {
        ftState.pcDestDir = r.pcDestDir;
        renderFilesUi();
        renderFtApprovalStack();
        toast(t('ftToastPcDirUpdated'), 'ok');
      }
    } catch (err) { toast(err?.message || 'Folder picker error', 'err'); }
    return;
  }
  const btn = e.target?.closest?.('[data-ft-req-act]');
  if (!btn) return;
  const reqId = btn.dataset.ftReqId;
  const approve = btn.dataset.ftReqAct === 'approve';
  if (!reqId) return;
  btn.disabled = true;
  haptic(14);
  try {
    await api('/api/files/transfer/decide', 'POST', { reqId, approve });
    pendingFileTransferReqs.delete(reqId);
    renderFtApprovalStack();
    toast(approve ? t('ftReqApprovedToast') : t('ftReqDeclinedToast'), approve ? 'ok' : 'err');
  } catch (err) {
    pendingFileTransferReqs.delete(reqId);
    renderFtApprovalStack();
    toast(err?.message || 'Transfer decision failed', 'err');
  }
});

function syncFilesBadgeUi() {
  const show = ftUnreadCount > 0;
  const txt = ftUnreadCount > 9 ? '9+' : String(ftUnreadCount);
  const navB = $('nav-files-badge');
  const dockB = $('dock-files-badge');
  if (navB) { navB.textContent = txt; navB.classList.toggle('hidden', !show); }
  if (dockB) { dockB.textContent = txt; dockB.classList.toggle('hidden', !show); }
}

function isStrictLanBrowserHost(host = location.hostname) {
  const h = String(host || '').trim().toLowerCase();
  if (!h) return false;
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return true;
  if (/^192\.168\.\d+\.\d+$/.test(h)) return true;
  if (/^10\.\d+\.\d+\.\d+$/.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/.test(h)) return true;
  return false;
}

function getLanTransferOrigin() {
  if (isStrictLanBrowserHost(location.hostname)) {
    return location.origin.replace(/\/+$/, '');
  }
  return '';
}

function fmtFileSize(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function getFileExtTag(name = '') {
  const idx = String(name).lastIndexOf('.');
  if (idx <= 0 || idx >= name.length - 1) return 'FILE';
  return name.slice(idx + 1).replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'FILE';
}

function syncPhoneDestUi() {
  if (!isMobileDevice) return;
  if (isNativeAndroidApp && window.KnitNative?.getPhoneDestFolderInfo) {
    try {
      const raw = window.KnitNative.getPhoneDestFolderInfo();
      if (raw) ftPhoneDest = JSON.parse(raw);
    } catch {}
  }
  const pathEl = $('ft-phone-dest-path');
  if (pathEl) {
    pathEl.textContent = ftPhoneDest.label || 'Downloads/Knit';
    pathEl.title = ftPhoneDest.label || 'Downloads/Knit';
  }
  qsAll('[data-ft-preset]').forEach((btn) => {
    btn.classList.toggle('active', ftPhoneDest.mode === 'preset' && btn.dataset.ftPreset === ftPhoneDest.preset);
  });
  $('btn-ft-phone-pick-dir')?.classList.toggle('active', ftPhoneDest.mode === 'custom');
  $('btn-ft-phone-pick-dir')?.classList.toggle('hidden', !isNativeAndroidApp);
}

function fmtTransferEta(remainingBytes, mbps) {
  if (!Number.isFinite(remainingBytes) || remainingBytes <= 0 || !Number.isFinite(mbps) || mbps < 0.05) return '';
  const sec = Math.max(1, Math.round((remainingBytes / (1024 * 1024)) / mbps));
  if (sec < 60) return `~${sec}s ${t('ftEtaLeft')}`;
  const mins = Math.floor(sec / 60);
  const remS = sec % 60;
  return `~${mins}m ${remS}s ${t('ftEtaLeft')}`;
}

function syncFtFloatingPillVisibility() {
  const pill = $('ft-live-floating-pill');
  if (!pill) return;
  const active = !!(ftLiveProgressData && ftLiveProgressData.active);
  pill.classList.toggle('hidden', !active || activeView === 'files');
}

function syncFtProgressToRemote(payload, force = false) {
  const now = Date.now();
  if (!force && (now - ftLastProgressSyncSentAt) < 200) return;
  ftLastProgressSyncSentAt = now;
  wsSend({ type: 'ft_progress_sync', data: payload });
}

function setFtProgress(visible, { name = '', pct = 0, mbps = 0, transferred = 0, total = 0, index = 0, totalFiles = 0, mode = '', direction = '' } = {}) {
  const box = $('ft-progress-box');
  const dot = $('nav-dot-files');
  if (!visible) {
    ftLiveProgressData = null;
    if (box) box.classList.add('hidden');
    if (dot) dot.classList.remove('live');
    syncFtFloatingPillVisibility();
    return;
  }
  const cleanPct = Math.max(0, Math.min(100, Math.round(pct)));
  const cleanMbps = Math.max(0, Number(mbps || 0));
  const effDir = direction === 'pc_to_phone' ? 'pc_to_phone' : 'phone_to_pc';
  ftLiveProgressData = { active: true, name, pct: cleanPct, mbps: cleanMbps, transferred, total, index, totalFiles, mode, direction: effDir };

  if (dot) dot.classList.add('live');
  if (box) box.classList.remove('hidden');

  const idxTag = totalFiles > 1 ? ` (${index}/${totalFiles})` : '';
  const fullName = `${name || 'File'}${idxTag}`;
  if ($('ft-prog-status-lbl')) $('ft-prog-status-lbl').textContent = t('ftLiveTransferActive');
  if ($('ft-prog-dir-pill')) {
    $('ft-prog-dir-pill').textContent = effDir === 'pc_to_phone' ? t('ftDirPcToPhone') : t('ftDirPhoneToPc');
  }
  const modeEl = $('ft-prog-mode-pill');
  if (modeEl) {
    modeEl.classList.toggle('hidden', !mode);
    if (mode) modeEl.textContent = mode;
  }
  if ($('ft-prog-name')) $('ft-prog-name').textContent = fullName;
  if ($('ft-prog-speed')) $('ft-prog-speed').textContent = `${cleanMbps.toFixed(1)} MB/s • ${cleanPct}%`;
  if ($('ft-prog-fill')) $('ft-prog-fill').style.width = `${cleanPct}%`;
  const totBytes = Math.max(Number(total) || 0, Number(transferred) || 0);
  if ($('ft-prog-sub')) {
    $('ft-prog-sub').textContent = `${fmtFileSize(transferred)} / ${fmtFileSize(totBytes)}`;
  }
  if ($('ft-prog-eta')) {
    $('ft-prog-eta').textContent = fmtTransferEta(Math.max(0, totBytes - (Number(transferred) || 0)), cleanMbps);
  }

  // Update floating mini-pill for users viewing another tab!
  if ($('ft-flt-title')) $('ft-flt-title').textContent = `${effDir === 'pc_to_phone' ? t('ftDirPcToPhone') : t('ftDirPhoneToPc')} • ${fullName}`;
  if ($('ft-flt-sub')) $('ft-flt-sub').textContent = `${cleanMbps.toFixed(1)} MB/s${mode ? ` • ${mode}` : ''} • ${cleanPct}%`;
  if ($('ft-flt-fill')) $('ft-flt-fill').style.width = `${cleanPct}%`;
  syncFtFloatingPillVisibility();
}

function applyRemoteLiveTransfer(data) {
  if (!data || typeof data !== 'object') return;
  if (data.active) {
    // Yield to higher-FPS local native tracker when this device is already driving the transfer
    if (ftLocalNativeActive || ftWebBusy) return;
    setFtProgress(true, {
      name: data.name || '',
      pct: data.pct || 0,
      mbps: data.mbps || 0,
      transferred: data.transferred || 0,
      total: data.total || 0,
      index: data.index || 1,
      totalFiles: data.totalFiles || 1,
      mode: data.mode || '',
      direction: data.direction || 'phone_to_pc',
    });
  } else {
    if (!ftLocalNativeActive && !ftWebBusy) {
      const wasActive = !!(ftLiveProgressData && ftLiveProgressData.active);
      setFtProgress(false);
      if (wasActive && data.phase === 'done' && data.name) {
        const modeTag = data.mode ? ` • ${data.mode}` : '';
        const spdTag = data.mbps ? ` (${data.mbps} MB/s${modeTag})` : '';
        toast(`${t('ftLiveTransferDonePc')} ${data.name}${spdTag}`, 'ok');
      }
    }
  }
}

function renderFilesUi() {
  const card = $('hub-files-card');
  if (!card) return;
  const isLanOk = isStrictLanBrowserHost(location.hostname) && ftState.isLocalLan !== false;

  $('ft-dest-pc-bar')?.classList.toggle('hidden', isMobileDevice);
  $('ft-dest-phone-bar')?.classList.toggle('hidden', !isMobileDevice);
  $('btn-ft-pick-pc-folder')?.classList.toggle('hidden', isMobileDevice);
  $('ft-dropzone')?.classList.toggle('hidden', isMobileDevice || !isLanOk);
  $('ft-lan-warn')?.classList.toggle('hidden', isLanOk);

  const turboStrip = $('ft-turbo-strip');
  const turboTxt = $('ft-turbo-txt');
  const turboBtn = $('btn-ft-usb-turbo');
  if (turboStrip && turboTxt) {
    turboStrip.classList.toggle('hidden', !isLanOk);
    if (isLanOk) {
      const usbOn = !!ftState.usbTurboReady;
      const linkMbps = Number(ftState.pcLinkMbps) || 0;
      const is100Cap = !usbOn && linkMbps > 0 && linkMbps <= 100;
      turboStrip.classList.toggle('usb-on', usbOn);
      turboStrip.classList.toggle('lan-cap', is100Cap);
      turboTxt.textContent = usbOn
        ? t('ftUsbTurboReady')
        : is100Cap
          ? t('ftUsbTurboHint100')
          : t('ftUsbTurboHintLan');
      if (turboBtn) turboBtn.classList.toggle('hidden', usbOn);
    }
  }

  const badge = $('ft-lan-badge');
  const badgeTxt = $('ft-lan-badge-txt');
  if (badge && badgeTxt) {
    badge.className = isLanOk ? 'badge green' : 'badge amber';
    badgeTxt.textContent = isLanOk ? t('ftLanBadge') : t('ftLanBlockedBadge');
  }

  if ($('btn-ft-send')) $('btn-ft-send').disabled = !isLanOk;
  if ($('btn-ft-pick-pc-folder')) $('btn-ft-pick-pc-folder').disabled = !isLanOk;
  if ($('btn-ft-send-lbl')) $('btn-ft-send-lbl').textContent = t('ftChooseFilesBtn');

  renderFtQueueUi(isLanOk);

  const pcPath = ftState.pcDestDir || ftState.defaultPcDestDir || 'Downloads\\Knit';
  if ($('ft-pc-dest-path')) {
    $('ft-pc-dest-path').textContent = pcPath;
    $('ft-pc-dest-path').title = pcPath;
  }
  if ($('ft-phone-pc-dest-hint')) {
    $('ft-phone-pc-dest-hint').innerHTML = `${escHtml(t('ftPcDestPrefix'))} <bdi dir="ltr">${escHtml(pcPath)}</bdi>`;
  }
  if (isMobileDevice) syncPhoneDestUi();

  const items = Array.isArray(ftState.items) ? ftState.items : [];
  $('btn-ft-clear')?.classList.toggle('hidden', items.length === 0);

  const listEl = $('ft-list');
  if (!listEl) return;
  if (!items.length) {
    listEl.innerHTML = `<div class="ft-empty">${escHtml(t('ftEmptyHint'))}</div>`;
    return;
  }

  listEl.innerHTML = items.map((it) => {
    const isFromPc = it.direction === 'pc_to_phone';
    const isFolder = it.kind === 'folder';
    const dirLbl = isFromPc ? t('ftDirPcToPhone') : t('ftDirPhoneToPc');
    const savedOnPhone = ftDownloadedIds.has(it.id);
    const sizeSummaryHtml = isFolder
      ? `${Number(it.fileCount) || 0} ${escHtml(t('ftQueueFilesWord'))} • <bdi dir="ltr">${escHtml(fmtFileSize(it.size))}</bdi>`
      : `<bdi dir="ltr">${escHtml(fmtFileSize(it.size))}</bdi>`;
    let actionHtml = '';
    if (isMobileDevice && isFromPc) {
      if (savedOnPhone) {
        actionHtml = `<span class="badge green" style="font-size:11px">${escHtml(t('ftSavedTag'))}</span>`;
      } else if (isFolder) {
        actionHtml = `<button type="button" class="chip-btn primary" style="padding:5px 11px;font-size:11.5px" data-ft-save-folder="${escHtml(it.id)}" ${isLanOk ? '' : 'disabled'}>${escHtml(t('ftSaveFolderBtn'))}</button>`;
      } else {
        actionHtml = `<button type="button" class="chip-btn primary" style="padding:5px 11px;font-size:11.5px" data-ft-save="${escHtml(it.id)}" ${isLanOk ? '' : 'disabled'}>${escHtml(t('ftSaveBtn'))}</button>`;
      }
    } else if (!isMobileDevice && !isFromPc) {
      actionHtml = `<span class="badge green" style="font-size:11px">${escHtml(t('ftSavedTag'))}</span>`
        + `<button type="button" class="chip-btn" style="padding:4px 10px;font-size:11.5px" data-ft-open="${escHtml(it.id)}">${escHtml(isFolder ? t('ftOpenFolderBtn') : t('ftShowInFolderBtn'))}</button>`;
    } else if (!isMobileDevice && isFromPc) {
      actionHtml = `<span class="badge cyan" style="font-size:11px">${escHtml(t('ftWaitingPhoneTag'))}</span>`;
    } else {
      actionHtml = `<span class="badge green" style="font-size:11px">${escHtml(t('ftSavedTag'))}</span>`;
    }
    return `<div class="ft-row">
      <div class="ft-row-left">
        <span class="ft-ext${isFolder ? ' dir' : ''}">${isFolder ? FT_FOLDER_MINI_SVG : escHtml(getFileExtTag(it.name))}</span>
        <div class="ft-meta">
          <div class="ft-name" title="${escHtml(it.name)}">${escHtml(it.name)}</div>
          <div class="ft-sub">${sizeSummaryHtml} • ${escHtml(dirLbl)}</div>
        </div>
      </div>
      <div class="ft-row-actions">
        ${actionHtml}
        <button type="button" class="ft-rm-btn" data-ft-rm="${escHtml(it.id)}" title="Remove">×</button>
      </div>
    </div>`;
  }).join('');
}

function applyFilesState(data, newItems) {
  if (!data || typeof data !== 'object') return;
  ftState = { ...ftState, ...data };
  renderFilesUi();
  if (Array.isArray(newItems) && newItems.length) {
    const first = newItems[0];
    if (isMobileDevice && first.direction === 'pc_to_phone') {
      if (activeView !== 'files') { ftUnreadCount += newItems.length; syncFilesBadgeUi(); }
      haptic(14);
      toast(`${t('ftToastNewFromPc')} (${first.name})`, 'ok');
    } else if (!isMobileDevice && first.direction === 'phone_to_pc') {
      if (activeView !== 'files') { ftUnreadCount += newItems.length; syncFilesBadgeUi(); }
      toast(`${t('ftToastNewFromPhone')} (${first.name})`, 'ok');
    }
  }
}

async function loadFilesState() {
  try {
    const data = await api('/api/files/state');
    applyFilesState(data);
  } catch {}
}

async function uploadBrowserFilesSequentially(entries, dir, approvalId = '') {
  const origin = getLanTransferOrigin();
  if (!origin) return toast(t('ftToastLanOnlyErr'), 'err');
  if (ftWebBusy) return toast(t('ftToastBusyErr'), 'err');
  // Normalize: accept either plain File[] OR [{ file, folder, relPath, batchId, totalFiles }]
  const list = Array.from(entries || [])
    .map((x) => (x instanceof File ? { file: x } : x))
    .filter((x) => x && x.file && x.file.size >= 0);
  if (!list.length) return;
  ftWebBusy = true;
  let uploaded = 0;
  try {
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const f = item.file;
      let url = `${origin}/api/files/upload?name=${encodeURIComponent(f.name)}&dir=${encodeURIComponent(dir)}&mime=${encodeURIComponent(f.type || 'application/octet-stream')}`;
      if (item.folder) {
        url += `&folder=${encodeURIComponent(item.folder)}&relPath=${encodeURIComponent(item.relPath || f.name)}&batchId=${encodeURIComponent(item.batchId || '')}&totalFiles=${encodeURIComponent(item.totalFiles || list.length)}`;
      }
      if (approvalId) url += `&approvalId=${encodeURIComponent(approvalId)}`;
      const ok = await new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        ftActiveXhr = xhr;
        const t0 = performance.now();
        xhr.open('POST', url, true);
        if (token) xhr.setRequestHeader('X-Nexus-Token', token);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.upload.onprogress = (ev) => {
          const sent = ev.loaded || 0;
          const total = ev.total || f.size || sent;
          const sec = Math.max(0.05, (performance.now() - t0) / 1000);
          const mbps = (sent / (1024 * 1024)) / sec;
          const pct = total > 0 ? (sent / total) * 100 : 0;
          const progObj = {
            name: item.folder ? `${item.folder} / ${f.name}` : f.name,
            pct,
            mbps,
            transferred: sent,
            total,
            index: i + 1,
            totalFiles: list.length,
            mode: 'LAN Direct',
            direction: dir,
          };
          setFtProgress(true, progObj);
          syncFtProgressToRemote({ active: true, phase: 'progress', ...progObj }, false);
        };
        xhr.onload = () => {
          ftActiveXhr = null;
          if (xhr.status === 200) return resolve('ok');
          if (xhr.status === 403) return resolve('lan_only');
          resolve('err');
        };
        xhr.onerror = () => { ftActiveXhr = null; resolve('err'); };
        xhr.onabort = () => { ftActiveXhr = null; resolve('cancelled'); };
        xhr.send(f);
      });
      if (ok === 'ok') uploaded++;
      else if (ok === 'lan_only') { toast(t('ftToastLanOnlyErr'), 'err'); break; }
      else if (ok === 'cancelled') { toast(t('ftToastCancelled')); break; }
      else { toast(`Upload failed: ${f.name}`, 'err'); break; }
    }
    if (uploaded > 0) {
      toast(dir === 'pc_to_phone' ? t('ftToastAddedPc') : t('ftToastSentOk'), 'ok');
    }
  } finally {
    ftActiveXhr = null;
    ftWebBusy = false;
    setFtProgress(false);
    syncFtProgressToRemote({ active: false, phase: uploaded > 0 ? 'done' : 'cancelled', direction: dir, name: list[0]?.file?.name || '' }, true);
  }
}

function setFtWaitingApprovalUi(waiting) {
  $('ft-wait-approval')?.classList.toggle('hidden', !waiting);
  if ($('btn-ft-start')) $('btn-ft-start').disabled = !!waiting || ftWebBusy;
}

function cancelPendingApprovalWait(notifyServer = true) {
  const reqId = ftPendingApprovalReqId;
  ftPendingApprovalReqId = '';
  if (ftApprovalPollTimer) { clearInterval(ftApprovalPollTimer); ftApprovalPollTimer = null; }
  const resolveFn = ftApprovalResolveFn;
  ftApprovalResolveFn = null;
  setFtWaitingApprovalUi(false);
  if (notifyServer && reqId) {
    api('/api/files/transfer/cancel', 'POST', { reqId }).catch(() => {});
  }
  if (typeof resolveFn === 'function') {
    resolveFn({ status: 'cancelled' });
  }
}

async function requestPcTransferApproval(queueSnapshot) {
  const totalFiles = queueSnapshot.reduce((s, q) => s + (q.isFolder ? (Number(q.fileCount) || 1) : 1), 0);
  const totalBytes = queueSnapshot.reduce((s, q) => s + (Number(q.size) || 0), 0);
  const folderItem = queueSnapshot.find((q) => q.isFolder);
  const sampleNames = queueSnapshot.slice(0, 4).map((q) => q.name);
  let deviceName = 'Phone';
  if (isNativeAndroidApp && window.KnitNative?.getDeviceModel) {
    try { deviceName = window.KnitNative.getDeviceModel() || 'Android Phone'; } catch {}
  } else if (/iPhone|iPad/i.test(navigator.userAgent || '')) {
    deviceName = 'iPhone / iPad';
  }
  const resp = await api('/api/files/transfer/request', 'POST', {
    deviceName,
    kind: folderItem ? 'folder' : 'files',
    folderName: folderItem ? folderItem.name : '',
    fileCount: totalFiles,
    totalBytes,
    sampleNames,
  });
  if (!resp?.reqId) throw new Error('Could not send approval request to PC');
  const reqId = resp.reqId;
  ftPendingApprovalReqId = reqId;
  setFtWaitingApprovalUi(true);

  return await new Promise((resolve) => {
    let settled = false;
    const finish = (outcome) => {
      if (settled) return;
      settled = true;
      if (ftPendingApprovalReqId === reqId) ftPendingApprovalReqId = '';
      if (ftApprovalPollTimer) { clearInterval(ftApprovalPollTimer); ftApprovalPollTimer = null; }
      ftApprovalResolveFn = null;
      setFtWaitingApprovalUi(false);
      resolve({ httpPort: resp.httpPort || ftState.httpPort || 7777, ...outcome, reqId });
    };
    ftApprovalResolveFn = finish;
    ftApprovalPollTimer = setInterval(async () => {
      if (settled) return;
      try {
        const pr = await api(`/api/files/transfer/poll?reqId=${encodeURIComponent(reqId)}`);
        if (pr && pr.status && pr.status !== 'pending') {
          finish({ status: pr.status, httpPort: pr.httpPort || resp.httpPort || 7777, pcDestDir: pr.pcDestDir || '' });
        }
      } catch {}
    }, 800);
  });
}

function renderFtQueueUi(isLanOk = true) {
  const box = $('ft-queue-box');
  const listEl = $('ft-queue-list');
  const titleEl = $('ft-queue-title');
  const startBtn = $('btn-ft-start');
  const startLbl = $('btn-ft-start-lbl');
  if (!box || !listEl) return;
  const count = ftStagedQueue.length;
  box.classList.toggle('hidden', count === 0);
  if (!count) {
    setFtWaitingApprovalUi(false);
    return;
  }
  const totalBytes = ftStagedQueue.reduce((s, x) => s + (Number(x.size) || 0), 0);
  const totalFiles = ftStagedQueue.reduce((s, x) => s + (x.isFolder ? (Number(x.fileCount) || 1) : 1), 0);
  if (titleEl) {
    titleEl.innerHTML = `${escHtml(t('ftQueueReadyTitle'))} (${totalFiles} ${escHtml(t('ftQueueFilesWord'))} • <bdi dir="ltr">${escHtml(fmtFileSize(totalBytes))}</bdi>)`;
  }
  if (startBtn) startBtn.disabled = !isLanOk || ftWebBusy || !!ftPendingApprovalReqId;
  if (startLbl) {
    const baseLbl = isMobileDevice ? t('ftStartTransferToPc') : t('ftStartTransferToPhone');
    startLbl.textContent = `${baseLbl} (${totalFiles})`;
  }
  listEl.innerHTML = ftStagedQueue.map((q) => {
    const subHtml = q.isFolder
      ? `${Number(q.fileCount) || 0} ${escHtml(t('ftQueueFilesWord'))} • <bdi dir="ltr">${escHtml(fmtFileSize(q.size))}</bdi>`
      : `<bdi dir="ltr">${escHtml(fmtFileSize(q.size))}</bdi>`;
    return `<div class="ft-queue-row">
      <div class="ft-row-left">
        <span class="ft-ext${q.isFolder ? ' dir' : ''}">${q.isFolder ? FT_FOLDER_MINI_SVG : escHtml(getFileExtTag(q.name))}</span>
        <div class="ft-meta">
          <div class="ft-name" title="${escHtml(q.name)}">${escHtml(q.name)}</div>
          <div class="ft-sub">${subHtml}</div>
        </div>
      </div>
      <button type="button" class="ft-rm-btn" data-ft-qrm="${escHtml(q.id)}" title="Remove">×</button>
    </div>`;
  }).join('');
}

window.__onKnitPhoneQueueChanged = (arr) => {
  if (!Array.isArray(arr)) return;
  ftStagedQueue = arr.map((x) => ({
    id: String(x.id || ''),
    name: String(x.name || 'file'),
    size: Number(x.size) || 0,
    mime: String(x.mime || 'application/octet-stream'),
    kind: 'android_uri',
    isFolder: x.kind === 'folder',
    fileCount: Number(x.fileCount) || 1,
  }));
  renderFilesUi();
};

window.__onKnitFolderScanState = (st) => {
  if (!st || typeof st !== 'object') return;
  if (st.scanning) toast(t('ftScanningFolder'));
  else if (st.empty) toast(t('ftFolderEmptyErr'), 'err');
};

window.__onKnitPhoneDestChanged = (info) => {
  if (info && typeof info === 'object') {
    ftPhoneDest = info;
    renderFilesUi();
    toast(`${t('ftToastPhoneDirUpdated')} ${info.label}`, 'ok');
  }
};

window.__onKnitTransferProgress = (p) => {
  if (!p || typeof p !== 'object') return;
  const effDir = p.dir === 'download' ? 'pc_to_phone' : 'phone_to_pc';
  if (p.phase === 'progress') {
    const wasIdle = !ftLocalNativeActive;
    ftLocalNativeActive = true;
    const bytes = p.dir === 'upload' ? (p.sent || 0) : (p.received || 0);
    const progObj = {
      name: p.fileName || '',
      pct: p.pct || 0,
      mbps: p.mbps || 0,
      transferred: bytes,
      total: p.size || bytes,
      index: p.index || 1,
      totalFiles: p.total || 1,
      mode: p.mode || '',
      direction: effDir,
    };
    setFtProgress(true, progObj);
    syncFtProgressToRemote({ active: true, phase: 'progress', ...progObj }, wasIdle);
  } else if (p.phase === 'file_done') {
    ftLocalNativeActive = true;
    const progObj = {
      name: p.fileName || '',
      pct: 100,
      mbps: p.mbps || 0,
      transferred: p.size || p.sent || 0,
      total: p.size || p.sent || 0,
      index: p.index || 1,
      totalFiles: p.total || 1,
      mode: p.mode || '',
      direction: effDir,
    };
    setFtProgress(true, progObj);
    syncFtProgressToRemote({ active: true, phase: 'progress', ...progObj }, true);
  } else if (p.phase === 'done') {
    ftLocalNativeActive = false;
    setFtProgress(false);
    syncFtProgressToRemote({
      active: false,
      phase: 'done',
      direction: effDir,
      name: p.fileName || '',
      mbps: p.mbps || 0,
      mode: p.mode || '',
    }, true);
    const modeSuffix = p.mode ? ` • ${p.mode}` : '';
    const speedTag = p.mbps ? ` (${p.mbps} MB/s${modeSuffix})` : '';
    if (p.dir === 'download') {
      if (p.fileId) ftDownloadedIds.add(p.fileId);
      renderFilesUi();
      toast(`${t('ftToastSavedPhone')} ${p.savedTo || ftPhoneDest.label}${speedTag}`, 'ok');
    } else {
      toast(`${t('ftToastSentOk')}${speedTag}`, 'ok');
    }
  } else if (p.phase === 'cancelled') {
    ftLocalNativeActive = false;
    setFtProgress(false);
    syncFtProgressToRemote({ active: false, phase: 'cancelled', direction: effDir, name: p.fileName || '' }, true);
    toast(t('ftToastCancelled'));
  } else if (p.phase === 'error') {
    ftLocalNativeActive = false;
    setFtProgress(false);
    syncFtProgressToRemote({ active: false, phase: 'error', direction: effDir, name: p.fileName || '' }, true);
    toast(p.error === 'LAN_ONLY' ? t('ftToastLanOnlyErr') : (p.error || 'Transfer failed'), 'err');
  }
};

$('btn-ft-pc-pick-dir')?.addEventListener('click', async () => {
  try {
    const r = await api('/api/files/pick-pc-folder', 'POST', {});
    if (!r.cancelled && r.pcDestDir) {
      ftState.pcDestDir = r.pcDestDir;
      renderFilesUi();
      toast(t('ftToastPcDirUpdated'), 'ok');
    }
  } catch (e) { toast(e.message, 'err'); }
});

$('btn-ft-pc-open-dir')?.addEventListener('click', async () => {
  try { await api('/api/files/open-folder', 'POST', {}); } catch (e) { toast(e.message, 'err'); }
});

$('btn-ft-usb-turbo')?.addEventListener('click', async () => {
  const btn = $('btn-ft-usb-turbo');
  if (btn) btn.disabled = true;
  haptic(14);
  try {
    const r = await api('/api/files/usb-turbo', 'POST', {});
    if (r?.usbReady) {
      ftState.usbTurboReady = true;
      ftState.usbTurboModel = r.model || '';
      renderFilesUi();
      toast(t('ftUsbTurboToastOk'), 'ok');
    } else {
      toast(t('ftUsbTurboToastNoDev'), 'err');
    }
  } catch (e) {
    toast(e?.message || t('ftUsbTurboToastNoDev'), 'err');
  } finally {
    if (btn) btn.disabled = false;
  }
});

qsAll('[data-ft-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    haptic(10);
    const preset = btn.dataset.ftPreset || 'downloads';
    if (isNativeAndroidApp && window.KnitNative?.setPhoneDestPreset) {
      try {
        const raw = window.KnitNative.setPhoneDestPreset(preset);
        if (raw) ftPhoneDest = JSON.parse(raw);
      } catch {}
    } else {
      const lbls = { downloads: 'Downloads/Knit', pictures: 'Pictures/Knit', movies: 'Movies/Knit', documents: 'Documents/Knit' };
      ftPhoneDest = { mode: 'preset', preset, label: lbls[preset] || 'Downloads/Knit', treeUri: '' };
    }
    renderFilesUi();
    toast(`${t('ftToastPhoneDirUpdated')} ${ftPhoneDest.label}`, 'ok');
  });
});

$('btn-ft-phone-pick-dir')?.addEventListener('click', () => {
  haptic(12);
  if (isNativeAndroidApp && window.KnitNative?.pickPhoneDestFolder) {
    try { window.KnitNative.pickPhoneDestFolder(); } catch {}
  }
});

function openFtAttachSheet() {
  $('ft-attach-sheet')?.classList.remove('hidden');
}
function closeFtAttachSheet() {
  $('ft-attach-sheet')?.classList.add('hidden');
}

function triggerPhoneFilePickKind(kind) {
  closeFtAttachSheet();
  haptic(12);
  if (kind === 'folder') {
    if (isNativeAndroidApp && window.KnitNative?.pickFolderToQueue) {
      try {
        const st = window.KnitNative.pickFolderToQueue();
        if (st === 'BUSY') toast(t('ftToastBusyErr'), 'err');
        return;
      } catch {}
    }
    const dirInp = $('ft-web-folder-inp');
    if (dirInp) {
      dirInp.value = '';
      dirInp.click();
    }
    return;
  }
  if (isNativeAndroidApp) {
    if (window.KnitNative?.pickFilesToQueueWithKind) {
      try {
        const st = window.KnitNative.pickFilesToQueueWithKind(kind);
        if (st === 'BUSY') toast(t('ftToastBusyErr'), 'err');
        return;
      } catch {}
    } else if (window.KnitNative?.pickFilesToQueue) {
      try {
        const st = window.KnitNative.pickFilesToQueue();
        if (st === 'BUSY') toast(t('ftToastBusyErr'), 'err');
        return;
      } catch {}
    }
  }
  const inp = $('ft-web-file-inp');
  if (inp) {
    const acceptMap = {
      gallery: 'image/*,video/*',
      image: 'image/*',
      video: 'video/*',
      audio: 'audio/*',
      document: '*/*',
    };
    inp.accept = acceptMap[kind] || '*/*';
    inp.value = '';
    inp.click();
  }
}

$('btn-ft-sheet-close')?.addEventListener('click', closeFtAttachSheet);
$('ft-attach-sheet')?.addEventListener('click', (e) => {
  if (e.target === $('ft-attach-sheet')) closeFtAttachSheet();
});
qsAll('[data-ft-pick]').forEach((btn) => {
  btn.addEventListener('click', () => triggerPhoneFilePickKind(btn.dataset.ftPick || 'document'));
});

$('btn-ft-send')?.addEventListener('click', async () => {
  const origin = getLanTransferOrigin();
  if (!origin) return toast(t('ftToastLanOnlyErr'), 'err');
  haptic(14);
  if (!isMobileDevice) {
    try {
      const r = await api('/api/files/pick-pc-files', 'POST', { stageOnly: true });
      if (!r.cancelled && Array.isArray(r.staged) && r.staged.length) {
        for (const s of r.staged) {
          if (!ftStagedQueue.some((q) => q.id === s.id)) {
            ftStagedQueue.push({ id: s.id, name: s.name, size: s.size, mime: s.mime, kind: 'pc_path' });
          }
        }
        renderFilesUi();
      }
    } catch (e) { toast(e.message, 'err'); }
    return;
  }
  // On Phone: open WhatsApp-style sleek Attachment Sheet (Gallery / Documents / Videos / Audio)!
  openFtAttachSheet();
});

$('ft-web-file-inp')?.addEventListener('change', (e) => {
  const files = Array.from(e.target.files || []);
  if (files.length) {
    for (const f of files) {
      ftStagedQueue.push({
        id: 'wf_' + Math.random().toString(36).slice(2, 10),
        name: f.name,
        size: f.size,
        mime: f.type || 'application/octet-stream',
        kind: 'web_file',
        file: f,
      });
    }
    renderFilesUi();
  }
});

function stageDroppedFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  for (const f of files) {
    ftStagedQueue.push({
      id: 'df_' + Math.random().toString(36).slice(2, 10),
      name: f.name,
      size: f.size,
      mime: f.type || 'application/octet-stream',
      kind: 'web_file',
      file: f,
    });
  }
  renderFilesUi();
}

const ftDropEl = $('ft-dropzone');
if (ftDropEl) {
  ftDropEl.addEventListener('dragover', (e) => {
    e.preventDefault();
    ftDropEl.classList.add('dragover');
  });
  ftDropEl.addEventListener('dragleave', () => ftDropEl.classList.remove('dragover'));
  ftDropEl.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    ftDropEl.classList.remove('dragover');
    if (e.dataTransfer?.files?.length) stageDroppedFiles(e.dataTransfer.files);
  });
}

// Prevent accidental file drop outside #ft-dropzone from ever navigating WebView2 away from Knit!
window.addEventListener('dragover', (e) => {
  if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
    e.preventDefault();
  }
});
window.addEventListener('drop', (e) => {
  if (e.dataTransfer?.files?.length) {
    e.preventDefault();
    if (activeView === 'files' && !isMobileDevice && isStrictLanBrowserHost(location.hostname)) {
      stageDroppedFiles(e.dataTransfer.files);
    }
  }
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeFtAttachSheet();
});

$('ft-queue-list')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-ft-qrm]');
  if (!btn) return;
  const qid = btn.dataset.ftQrm;
  const target = ftStagedQueue.find((x) => x.id === qid);
  ftStagedQueue = ftStagedQueue.filter((x) => x.id !== qid);
  if (target?.kind === 'pc_path') {
    api('/api/files/stage-clear', 'POST', { id: qid }).catch(() => {});
  } else if (target?.kind === 'android_uri' && isNativeAndroidApp && window.KnitNative?.removeQueuedFile) {
    try { window.KnitNative.removeQueuedFile(qid); } catch {}
  }
  renderFilesUi();
});

$('btn-ft-pick-pc-folder')?.addEventListener('click', async () => {
  const origin = getLanTransferOrigin();
  if (!origin) return toast(t('ftToastLanOnlyErr'), 'err');
  haptic(14);
  try {
    const r = await api('/api/files/pick-pc-folder-send', 'POST', {});
    if (r.empty) {
      toast(t('ftFolderEmptyErr'), 'err');
      return;
    }
    if (!r.cancelled && r.staged) {
      const s = r.staged;
      if (!ftStagedQueue.some((q) => q.id === s.id)) {
        ftStagedQueue.push({
          id: s.id,
          name: s.name,
          size: Number(s.size) || 0,
          mime: 'inode/directory',
          kind: 'pc_path',
          isFolder: true,
          fileCount: Number(s.fileCount) || 0,
        });
      }
      renderFilesUi();
    }
  } catch (e) { toast(e.message, 'err'); }
});

$('ft-web-folder-inp')?.addEventListener('change', (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return toast(t('ftFolderEmptyErr'), 'err');
  const firstRel = String(files[0].webkitRelativePath || '');
  const rootName = firstRel.includes('/') ? firstRel.split('/')[0] : 'Folder';
  const totalSize = files.reduce((s, f) => s + (Number(f.size) || 0), 0);
  ftStagedQueue.push({
    id: 'wdir_' + Math.random().toString(36).slice(2, 10),
    name: rootName,
    size: totalSize,
    mime: 'inode/directory',
    kind: 'web_folder',
    isFolder: true,
    fileCount: files.length,
    files,
  });
  renderFilesUi();
});

$('btn-ft-wait-cancel')?.addEventListener('click', () => {
  cancelPendingApprovalWait(true);
});

$('btn-ft-queue-clear')?.addEventListener('click', () => {
  if (ftPendingApprovalReqId) cancelPendingApprovalWait(true);
  const hadPc = ftStagedQueue.some((x) => x.kind === 'pc_path');
  const hadAnd = ftStagedQueue.some((x) => x.kind === 'android_uri');
  ftStagedQueue = [];
  if (hadPc) api('/api/files/stage-clear', 'POST', { all: true }).catch(() => {});
  if (hadAnd && isNativeAndroidApp && window.KnitNative?.clearQueuedFiles) {
    try { window.KnitNative.clearQueuedFiles(); } catch {}
  }
  renderFilesUi();
});

$('btn-ft-start')?.addEventListener('click', async () => {
  const origin = getLanTransferOrigin();
  if (!origin) return toast(t('ftToastLanOnlyErr'), 'err');
  if (!ftStagedQueue.length) return;
  if (ftPendingApprovalReqId) return;
  haptic(16);

  if (!isMobileDevice) {
    const pcIds = ftStagedQueue.filter((x) => x.kind === 'pc_path').map((x) => x.id);
    const dropFiles = ftStagedQueue.filter((x) => x.kind === 'web_file' && x.file).map((x) => x.file);
    ftStagedQueue = [];
    renderFilesUi();
    if (pcIds.length) {
      try {
        const r = await api('/api/files/stage-send', 'POST', { ids: pcIds });
        if (Array.isArray(r.added) && r.added.length && !dropFiles.length) {
          toast(t('ftToastAddedPc'), 'ok');
        }
      } catch (e) { toast(e.message, 'err'); }
    }
    if (dropFiles.length) {
      await uploadBrowserFilesSequentially(dropFiles, 'pc_to_phone');
    }
    return;
  }

  // Phone -> PC explicit Start Transfer WITH PC Approve / Decline Handshake!
  let decision;
  try {
    decision = await requestPcTransferApproval(ftStagedQueue);
  } catch (e) {
    toast(e?.message === 'LAN_ONLY' ? t('ftToastLanOnlyErr') : (e?.message || 'Approval error'), 'err');
    return;
  }
  if (!decision || decision.status !== 'approved') {
    if (decision?.status === 'declined') toast(t('ftDeclinedPcToast'), 'err');
    else if (decision?.status === 'expired') toast(t('ftExpiredPcToast'), 'err');
    else if (decision?.status === 'cancelled') toast(t('ftToastCancelled'));
    return;
  }

  const tok = connInfo?.token || token || '';
  const rawHttpPort = Number(decision.httpPort || ftState.httpPort || 7777) || 7777;

  if (isNativeAndroidApp && ftStagedQueue.some((x) => x.kind === 'android_uri')) {
    let st = '';
    if (window.KnitNative?.startQueuedUploadWithApproval) {
      st = window.KnitNative.startQueuedUploadWithApproval(origin, tok, decision.reqId || '', rawHttpPort);
    } else if (window.KnitNative?.startQueuedUpload) {
      st = window.KnitNative.startQueuedUpload(origin, tok);
    }
    if (st === 'LAN_ONLY') toast(t('ftToastLanOnlyErr'), 'err');
    else if (st === 'BUSY') toast(t('ftToastBusyErr'), 'err');
    return;
  }

  // Browser fallback (files + full webkitdirectory folders!)
  const uploadItems = [];
  for (const q of ftStagedQueue) {
    if (q.kind === 'web_folder' && Array.isArray(q.files)) {
      const bId = 'wbf_' + Date.now().toString(36);
      for (const f of q.files) {
        const rawRel = String(f.webkitRelativePath || f.name);
        const relPath = rawRel.startsWith(q.name + '/') ? rawRel.slice(q.name.length + 1) : rawRel;
        uploadItems.push({ file: f, folder: q.name, relPath, batchId: bId, totalFiles: q.files.length });
      }
    } else if (q.kind === 'web_file' && q.file) {
      uploadItems.push({ file: q.file });
    }
  }
  ftStagedQueue = [];
  renderFilesUi();
  if (uploadItems.length) {
    await uploadBrowserFilesSequentially(uploadItems, 'phone_to_pc', decision.reqId || '');
  }
});

$('btn-ft-cancel')?.addEventListener('click', () => {
  ftLocalNativeActive = false;
  if (isNativeAndroidApp && window.KnitNative?.cancelFileTransfer) {
    try { window.KnitNative.cancelFileTransfer(); } catch {}
  }
  if (ftActiveXhr) {
    try { ftActiveXhr.abort(); } catch {}
  }
  wsSend({ type: 'ft_cancel_remote' });
  setFtProgress(false);
});

$('ft-live-floating-pill')?.addEventListener('click', () => {
  haptic(10);
  switchView('files');
});

$('btn-ft-clear')?.addEventListener('click', async () => {
  try {
    ftDownloadedIds.clear();
    await api('/api/files/remove', 'POST', { all: true });
  } catch (e) { toast(e.message, 'err'); }
});

$('ft-list')?.addEventListener('click', async (e) => {
  const saveFolderBtn = e.target.closest('[data-ft-save-folder]');
  if (saveFolderBtn) {
    const id = saveFolderBtn.dataset.ftSaveFolder;
    const item = (ftState.items || []).find((x) => x.id === id);
    if (!item) return;
    const origin = getLanTransferOrigin();
    if (!origin) return toast(t('ftToastLanOnlyErr'), 'err');
    const tok = connInfo?.token || token || '';
    const rawHttpPort = Number(ftState.httpPort || 7777) || 7777;
    haptic(16);
    if (isNativeAndroidApp && window.KnitNative?.downloadFolderToPhone) {
      const st = window.KnitNative.downloadFolderToPhone(id, origin, rawHttpPort, tok, item.name);
      if (st === 'LAN_ONLY') toast(t('ftToastLanOnlyErr'), 'err');
      else if (st === 'BUSY') toast(t('ftToastBusyErr'), 'err');
      return;
    }
    // Mobile browser fallback: fetch manifest & trigger downloads cleanly
    try {
      const man = await api(`/api/files/folder-manifest/${encodeURIComponent(id)}`);
      const files = Array.isArray(man?.files) ? man.files : [];
      for (const f of files.slice(0, 25)) {
        const a = document.createElement('a');
        a.href = `${origin}/api/files/download/${encodeURIComponent(id)}?fileIdx=${f.idx}&token=${encodeURIComponent(tok)}`;
        a.download = f.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        await new Promise((r) => setTimeout(r, 180));
      }
      ftDownloadedIds.add(id);
      renderFilesUi();
    } catch (err) { toast(err?.message || 'Folder download failed', 'err'); }
    return;
  }
  const saveBtn = e.target.closest('[data-ft-save]');
  if (saveBtn) {
    const id = saveBtn.dataset.ftSave;
    const item = (ftState.items || []).find((x) => x.id === id);
    if (!item) return;
    const origin = getLanTransferOrigin();
    if (!origin) return toast(t('ftToastLanOnlyErr'), 'err');
    const tok = connInfo?.token || token || '';
    const rawHttpPort = Number(ftState.httpPort || 7777) || 7777;
    const dlUrl = `${origin}/api/files/download/${encodeURIComponent(id)}`;
    haptic(14);
    if (isNativeAndroidApp && window.KnitNative?.downloadFileToPhoneFast) {
      const st = window.KnitNative.downloadFileToPhoneFast(id, origin, rawHttpPort, tok, item.name, item.mime || 'application/octet-stream');
      if (st === 'LAN_ONLY') toast(t('ftToastLanOnlyErr'), 'err');
      else if (st === 'BUSY') toast(t('ftToastBusyErr'), 'err');
      return;
    }
    if (isNativeAndroidApp && window.KnitNative?.downloadFileToPhone) {
      const st = window.KnitNative.downloadFileToPhone(id, dlUrl, tok, item.name, item.mime || 'application/octet-stream');
      if (st === 'LAN_ONLY') toast(t('ftToastLanOnlyErr'), 'err');
      else if (st === 'BUSY') toast(t('ftToastBusyErr'), 'err');
      return;
    }
    const a = document.createElement('a');
    a.href = `${dlUrl}?token=${encodeURIComponent(tok)}`;
    a.download = item.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    ftDownloadedIds.add(id);
    renderFilesUi();
    return;
  }
  const openBtn = e.target.closest('[data-ft-open]');
  if (openBtn) {
    try { await api('/api/files/open-folder', 'POST', { fileId: openBtn.dataset.ftOpen }); } catch (err) { toast(err.message, 'err'); }
    return;
  }
  const rmBtn = e.target.closest('[data-ft-rm]');
  if (rmBtn) {
    try { await api('/api/files/remove', 'POST', { id: rmBtn.dataset.ftRm }); } catch {}
  }
});

// ==================== PC REMOTE (PHONE -> PC) ====================
function populateMonitors(mons) {
  const sel = $('sel-pc-monitor');
  if (!mons.length) return;
  sel.innerHTML = mons.map((m) => `<option value="${m.index}">Display ${m.index + 1} (${m.width}×${m.height})</option>`).join('');
}

function getPcStreamCfg() {
  const q = $('sel-pc-quality').value;
  if (q === 'eco') return { monitor: pcMonitor, maxWidth: 960, fps: 14, quality: 50 };
  if (q === 'crisp') return { monitor: pcMonitor, maxWidth: 1600, fps: 26, quality: 74 };
  return { monitor: pcMonitor, maxWidth: 1280, fps: 22, quality: 62 };
}

$('sel-pc-monitor').onchange = (e) => {
  pcMonitor = Number(e.target.value) || 0;
  wsSend({ type: 'pc_stream_config', config: getPcStreamCfg() });
};
$('sel-pc-quality').onchange = () => wsSend({ type: 'pc_stream_config', config: getPcStreamCfg() });

let pcFillScreen = true;

function ensurePcAudioCtx() {
  if (!pcAudioEnabled) return null;
  try {
    if (!pcAudioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      pcAudioCtx = new AC({ latencyHint: 'interactive' });
      pcAudioNextTime = 0;
    }
    if (pcAudioCtx.state === 'suspended') {
      pcAudioCtx.resume().catch(() => {});
    }
    return pcAudioCtx;
  } catch {
    return null;
  }
}

function resetPcAudioQueue() {
  pcAudioNextTime = 0;
  if (pcAudioCtx && pcAudioCtx.state === 'running') {
    pcAudioCtx.suspend().catch(() => {});
  }
}

function playPcAudioPcm(sampleRate, channels, pcmBytes) {
  if (!pcStreamEnabled || !pcAudioEnabled || activeView !== 'pc') return;
  const ctx = ensurePcAudioCtx();
  if (!ctx || ctx.state !== 'running') return;
  const ch = Math.max(1, Math.min(2, channels || 2));
  const sr = Math.max(8000, Math.min(96000, sampleRate || 48000));
  const bytesPerFrame = ch * 2;
  const frameCount = Math.floor(pcmBytes.byteLength / bytesPerFrame);
  if (frameCount <= 0) return;

  const dv = new DataView(pcmBytes.buffer, pcmBytes.byteOffset, frameCount * bytesPerFrame);
  const abuf = ctx.createBuffer(ch, frameCount, sr);
  if (ch === 2) {
    const ch0 = abuf.getChannelData(0);
    const ch1 = abuf.getChannelData(1);
    for (let i = 0; i < frameCount; i++) {
      const off = i * 4;
      ch0[i] = dv.getInt16(off, true) / 32768;
      ch1[i] = dv.getInt16(off + 2, true) / 32768;
    }
  } else {
    const ch0 = abuf.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      ch0[i] = dv.getInt16(i * 2, true) / 32768;
    }
  }

  const now = ctx.currentTime;
  // Tight 55ms jitter buffer + automatic 240ms drift clamp so audio stays crystal-clear & in lip-sync!
  if (pcAudioNextTime < now + 0.015 || pcAudioNextTime > now + 0.24) {
    pcAudioNextTime = now + 0.055;
  }
  const src = ctx.createBufferSource();
  src.buffer = abuf;
  src.connect(ctx.destination);
  try { src.start(pcAudioNextTime); } catch {}
  pcAudioNextTime += abuf.duration;
}

function syncPcAudioButtons() {
  const on = !!pcAudioEnabled;
  $('btn-pc-audio')?.classList.toggle('active', on);
  $('btn-fs-audio')?.classList.toggle('active', on);
  if ($('btn-pc-audio-lbl')) $('btn-pc-audio-lbl').textContent = on ? t('pcAudioOn') : t('pcAudioOff');
  setSlotIcon('btn-pc-audio-ico', on ? 'speaker' : 'speakerMute');
  setSlotIcon('btn-fs-audio-ico', on ? 'speaker' : 'speakerMute');
}

function setPcAudioEnabled(on, showFeedback = true) {
  pcAudioEnabled = !!on;
  if (!isLocalhostPc) {
    try { localStorage.setItem('knit_pc_audio', pcAudioEnabled ? '1' : '0'); } catch {}
  }
  syncPcAudioButtons();
  if (pcAudioEnabled && pcStreamEnabled && activeView === 'pc') {
    ensurePcAudioCtx();
    wsSend({ type: 'sub_pc_audio', enabled: true });
  } else {
    wsSend({ type: 'sub_pc_audio', enabled: false });
    resetPcAudioQueue();
  }
  if (showFeedback) {
    haptic(10);
    toast(pcAudioEnabled ? t('toastPcAudioOn') : t('toastPcAudioOff'), 'ok');
  }
}

$('btn-pc-audio')?.addEventListener('click', () => setPcAudioEnabled(!pcAudioEnabled, true));
$('btn-fs-audio')?.addEventListener('click', () => setPcAudioEnabled(!pcAudioEnabled, true));
$('pc-stage')?.addEventListener('pointerdown', () => {
  if (pcStreamEnabled && pcAudioEnabled) ensurePcAudioCtx();
}, { passive: true });
syncPcAudioButtons();

let pcStartWatchdog1 = null;
let pcStartWatchdog2 = null;
let pcFirstFrameSeen = false;

function clearPcStartWatchdogs() {
  if (pcStartWatchdog1) { clearTimeout(pcStartWatchdog1); pcStartWatchdog1 = null; }
  if (pcStartWatchdog2) { clearTimeout(pcStartWatchdog2); pcStartWatchdog2 = null; }
}

function setPcStreamEnabled(on, silent = false) {
  const next = !!on;
  clearPcStartWatchdogs();
  if (!next) {
    pcFirstFrameSeen = false;
    if (pcPtr.dragging) {
      pcPtr.dragging = false;
      wsSend({ type: 'pc_mouse_btn', btn: 'left', action: 'up', monitor: pcMonitor });
    }
    closePcLiveKeyboard();
    resetPcAudioQueue();
  } else {
    pcFirstFrameSeen = false;
    if (pcAudioEnabled) {
      // Unlock Web Audio API immediately inside Start Remote click gesture!
      ensurePcAudioCtx();
    }
  }
  pcStreamEnabled = next;
  pcFrameCount = 0;
  pcBytesRecv = 0;
  pcFpsTick = performance.now();

  const btn = $('btn-pc-power');
  if (btn) {
    if ($('btn-pc-power-lbl')) $('btn-pc-power-lbl').textContent = pcStreamEnabled ? t('pcStopBtn') : t('pcStartBtn');
    setSlotIcon('btn-pc-power-ico', pcStreamEnabled ? 'stop' : 'play');
    btn.className = pcStreamEnabled ? 'chip-btn danger' : 'chip-btn primary';
  }
  $('pc-standby-overlay')?.classList.toggle('hidden', pcStreamEnabled);
  $('pc-stage-placeholder')?.classList.toggle('hidden', !pcStreamEnabled);
  if ($('pc-stage-placeholder') && pcStreamEnabled) {
    $('pc-stage-placeholder').textContent = t('pcStartingText');
  }

  const badge = $('pc-fps-badge');
  if (!pcStreamEnabled) {
    if (badge) {
      badge.textContent = t('pcStoppedBadge');
      badge.className = 'badge green';
    }
    try {
      pcCtx.clearRect(0, 0, pcCanvas.width, pcCanvas.height);
      pcCanvas.width = 1;
      pcCanvas.height = 1;
    } catch {}
    if (document.fullscreenElement || $('pc-stage')?.classList.contains('pseudo-fs')) {
      exitPcLandscapeFullscreen();
    }
  } else if (badge) {
    badge.textContent = t('pcStreamingBadge');
    badge.className = 'badge cyan';
  }

  const activePc = pcStreamEnabled && activeView === 'pc';
  if (activePc && (!ws || ws.readyState !== 1)) {
    connectWs();
  }
  wsSend({ type: 'sub_pc_screen', enabled: activePc, config: getPcStreamCfg() });
  wsSend({ type: 'sub_pc_audio', enabled: activePc && pcAudioEnabled });
  if (activePc) {
    // Self-healing watchdog for older Android 9 / Wi-Fi hiccups so stream NEVER hangs silently forever!
    pcStartWatchdog1 = setTimeout(() => {
      if (!pcStreamEnabled || pcFirstFrameSeen || activeView !== 'pc') return;
      if ($('pc-stage-placeholder')) $('pc-stage-placeholder').textContent = t('pcStartingRetry');
      if (!ws || ws.readyState !== 1) connectWs();
      else wsSend({ type: 'sub_pc_screen', enabled: true, config: getPcStreamCfg() });
    }, 3000);
    pcStartWatchdog2 = setTimeout(() => {
      if (!pcStreamEnabled || pcFirstFrameSeen || activeView !== 'pc') return;
      if ($('pc-stage-placeholder')) $('pc-stage-placeholder').textContent = t('pcStartingStalled');
    }, 9000);
  }
  if (!silent) {
    haptic(14);
    toast(pcStreamEnabled ? t('toastPcStarted') : t('toastPcStopped'), 'ok');
  }
}

$('btn-pc-power').onclick = () => setPcStreamEnabled(!pcStreamEnabled);
$('btn-pc-power-hero').onclick = () => setPcStreamEnabled(true);
$('btn-fs-power').onclick = () => setPcStreamEnabled(false);

function togglePcFillMode() {
  pcFillScreen = !pcFillScreen;
  $('pc-stage').classList.toggle('fill-screen', pcFillScreen);
  $('btn-pc-fill-mode').classList.toggle('active', pcFillScreen);
  $('btn-fs-fill').classList.toggle('active', pcFillScreen);
  if ($('btn-fs-fill-lbl')) $('btn-fs-fill-lbl').textContent = pcFillScreen ? t('fsFill') : t('fsOrig');
  setSlotIcon('btn-fs-fill-ico', pcFillScreen ? 'fill' : 'fit');
  syncPcAudioButtons();
  toast(pcFillScreen ? t('toastFillOn') : t('toastFillOff'));
}

$('btn-pc-fill-mode').classList.add('active');
$('btn-pc-fill-mode').onclick = togglePcFillMode;
$('btn-fs-fill').onclick = togglePcFillMode;

function togglePcTouchMode() {
  pcTouchMode = pcTouchMode === 'direct' ? 'trackpad' : 'direct';
  if ($('btn-pc-touch-lbl')) $('btn-pc-touch-lbl').textContent = pcTouchMode === 'direct' ? t('touchDirect') : t('touchTrackpad');
  setSlotIcon('btn-pc-touch-ico', pcTouchMode === 'direct' ? 'touch' : 'trackpad');
  $('btn-pc-touch-mode').classList.toggle('active', pcTouchMode === 'direct');
  if ($('btn-fs-touch-lbl')) $('btn-fs-touch-lbl').textContent = pcTouchMode === 'direct' ? t('fsTouch') : t('fsPad');
  setSlotIcon('btn-fs-touch-ico', pcTouchMode === 'direct' ? 'touch' : 'trackpad');
  toast(`${pcTouchMode === 'direct' ? t('touchDirect') : t('touchTrackpad')}`);
}
$('btn-pc-touch-mode').onclick = togglePcTouchMode;
$('btn-fs-touch').onclick = togglePcTouchMode;

// Collapsible PC Fullscreen HUD Edge Toggle Button (always visible on screen edge!)
$('btn-fs-hud-toggle')?.addEventListener('click', (e) => {
  e.stopPropagation();
  const shell = $('fs-hud-shell');
  if (!shell) return;
  const collapsed = shell.classList.toggle('collapsed');
  $('btn-fs-hud-toggle').setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  haptic(8);
});

function togglePcRightClick() {
  pcRightClickArmed = !pcRightClickArmed;
  $('btn-pc-rclick').classList.toggle('active', pcRightClickArmed);
  $('btn-fs-rclick').classList.toggle('active', pcRightClickArmed);
}
$('btn-pc-rclick').onclick = togglePcRightClick;
$('btn-fs-rclick').onclick = togglePcRightClick;

// ==================== DIRECT LIVE PHONE KEYBOARD -> PC TYPING (ZERO TEXT ENTRY BOX!) ====================
const pcLiveImeEl = $('pc-live-ime');
const pcImeActionsEl = $('pc-ime-actions');
const IME_SENTINEL = '\u200B';
let pcImeActive = false;
let pcImePrev = '';

function syncPcImeViewport() {
  if (!pcImeActionsEl) return;
  const vv = window.visualViewport;
  if (vv) {
    const kbHeight = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    pcImeActionsEl.style.setProperty('--ime-bottom', `${kbHeight + 10}px`);
  } else {
    pcImeActionsEl.style.setProperty('--ime-bottom', '10px');
  }
}
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', syncPcImeViewport);
  window.visualViewport.addEventListener('scroll', syncPcImeViewport);
}

function resetPcLiveImeBuffer() {
  pcImePrev = '';
  if (!pcLiveImeEl) return;
  pcLiveImeEl.value = IME_SENTINEL;
  try { pcLiveImeEl.setSelectionRange(1, 1); } catch {}
}

function openPcLiveKeyboard() {
  if (!pcLiveImeEl) return;
  pcImeActive = true;
  document.body.classList.add('pc-ime-open');
  resetPcLiveImeBuffer();
  syncPcImeViewport();
  pcImeActionsEl?.classList.add('open');
  $('btn-pc-kb-toggle')?.classList.add('active');
  $('btn-fs-kb')?.classList.add('active');
  const isFs = document.body.classList.contains('pc-fs-active') || $('pc-stage')?.classList.contains('pseudo-fs') || !!document.fullscreenElement;
  if (!isFs) $('pc-kb-panel')?.classList.remove('hidden');
  pcLiveImeEl.focus({ preventScroll: true });
  setTimeout(() => {
    try { pcLiveImeEl.setSelectionRange(pcLiveImeEl.value.length, pcLiveImeEl.value.length); } catch {}
    syncPcImeViewport();
  }, 60);
}

function closePcLiveKeyboard() {
  pcImeActive = false;
  pcImePrev = '';
  document.body.classList.remove('pc-ime-open');
  pcImeActionsEl?.classList.remove('open');
  $('btn-pc-kb-toggle')?.classList.remove('active');
  $('btn-fs-kb')?.classList.remove('active');
  $('pc-kb-panel')?.classList.add('hidden');
  if (pcLiveImeEl && document.activeElement === pcLiveImeEl) {
    try { pcLiveImeEl.blur(); } catch {}
  }
}

function togglePcLiveKeyboard() {
  if (pcImeActive && document.activeElement === pcLiveImeEl) closePcLiveKeyboard();
  else openPcLiveKeyboard();
}

function applyPcLiveImeDiff(newText) {
  const prev = pcImePrev;
  const next = newText;
  let lcp = 0;
  const minLen = Math.min(prev.length, next.length);
  while (lcp < minLen && prev.charCodeAt(lcp) === next.charCodeAt(lcp)) lcp++;
  const delCount = prev.length - lcp;
  for (let i = 0; i < delCount; i++) {
    wsSend({ type: 'pc_key_combo', combo: 'Backspace' });
  }
  const addStr = next.slice(lcp);
  if (addStr.length > 0) {
    wsSend({ type: 'pc_type_text', text: addStr });
  }
  pcImePrev = next;
}

let pcImeJustPastedAt = 0;
let pcImePendingPaste = false;

pcLiveImeEl?.addEventListener('paste', (e) => {
  if (!pcImeActive) return;
  const pasted = e.clipboardData?.getData('text/plain') || e.clipboardData?.getData('text') || '';
  if (!pasted) return;
  e.preventDefault();
  pcImeJustPastedAt = Date.now();
  pcImePendingPaste = false;
  // Paste verbatim via Windows Clipboard + Ctrl+V -> puts ALL lines cleanly in the PC input box, NEVER presses Enter!
  wsSend({ type: 'pc_paste_text', text: pasted });
  resetPcLiveImeBuffer();
});

pcLiveImeEl?.addEventListener('beforeinput', (e) => {
  if (!pcImeActive) return;
  if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') {
    pcImePendingPaste = true;
  }
});

pcLiveImeEl?.addEventListener('input', (e) => {
  if (!pcImeActive) return;
  const wasPasteEvent = pcImePendingPaste || e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop';
  pcImePendingPaste = false;

  // Ignore duplicate trailing input fired right after our DOM paste listener already handled it
  if (Date.now() - pcImeJustPastedAt < 180) {
    resetPcLiveImeBuffer();
    return;
  }

  const raw = pcLiveImeEl.value || '';
  // Sentinel removed -> user pressed Backspace on an empty buffer -> send Windows Backspace immediately!
  if (!raw.startsWith(IME_SENTINEL)) {
    if (pcImePrev.length > 0) {
      applyPcLiveImeDiff('');
    } else {
      wsSend({ type: 'pc_key_combo', combo: 'Backspace' });
    }
    resetPcLiveImeBuffer();
    return;
  }
  const cur = raw.slice(IME_SENTINEL.length);

  // Explicit clipboard paste (including Gboard / Android keyboard clipboard bar!) -> paste verbatim via Ctrl+V, NEVER press Enter!
  if (wasPasteEvent) {
    const pasted = cur.startsWith(pcImePrev) ? cur.slice(pcImePrev.length) : cur;
    if (pasted) {
      pcImeJustPastedAt = Date.now();
      wsSend({ type: 'pc_paste_text', text: pasted });
    }
    resetPcLiveImeBuffer();
    return;
  }

  // Newline handling: distinguish a single Enter key tap from a multi-line clipboard chip paste!
  if (cur.includes('\n') || cur.includes('\r')) {
    const normCur = cur.replace(/\r\n?/g, '\n');
    const added = normCur.startsWith(pcImePrev) ? normCur.slice(pcImePrev.length) : normCur;
    // ONLY press Enter if the user literally tapped Enter (single '\n' added or explicit insertLineBreak)
    if (e.inputType === 'insertLineBreak' || added === '\n') {
      const beforeNl = normCur.endsWith('\n') ? normCur.slice(0, -1) : normCur.split('\n')[0];
      if (beforeNl !== pcImePrev) applyPcLiveImeDiff(beforeNl);
      wsSend({ type: 'pc_key_combo', combo: 'Enter' });
    } else if (added.length > 0) {
      // Multi-line text inserted at once (Android clipboard suggestion chip / voice / paste) -> paste cleanly WITHOUT pressing Enter!
      pcImeJustPastedAt = Date.now();
      wsSend({ type: 'pc_paste_text', text: added });
    }
    resetPcLiveImeBuffer();
    return;
  }
  applyPcLiveImeDiff(cur);
  // Keep hidden buffer tiny after committed word boundary (when IME is not mid-composition)
  if (!e.isComposing && cur.length > 0 && /[\s.,!?;:؟،]$/.test(cur)) {
    resetPcLiveImeBuffer();
  }
});

pcLiveImeEl?.addEventListener('keydown', (e) => {
  if (!pcImeActive) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    resetPcLiveImeBuffer();
    wsSend({ type: 'pc_key_combo', combo: e.shiftKey ? 'Shift+Enter' : 'Enter' });
    return;
  }
  if (e.key === 'Backspace' && pcLiveImeEl.value === IME_SENTINEL) {
    e.preventDefault();
    wsSend({ type: 'pc_key_combo', combo: 'Backspace' });
  }
});

pcLiveImeEl?.addEventListener('blur', () => {
  setTimeout(() => {
    if (document.activeElement !== pcLiveImeEl && pcImeActive) {
      pcImeActive = false;
      pcImePrev = '';
      document.body.classList.remove('pc-ime-open');
      pcImeActionsEl?.classList.remove('open');
      $('btn-pc-kb-toggle')?.classList.remove('active');
      $('btn-fs-kb')?.classList.remove('active');
    }
  }, 140);
});

const bindImeBtn = (id, fn) => {
  const btn = $(id);
  if (!btn) return;
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
  btn.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    haptic(10);
    fn();
  });
};
bindImeBtn('btn-ime-newline', () => {
  resetPcLiveImeBuffer();
  wsSend({ type: 'pc_key_combo', combo: 'Shift+Enter' });
  pcLiveImeEl?.focus({ preventScroll: true });
});
bindImeBtn('btn-ime-send', () => {
  resetPcLiveImeBuffer();
  wsSend({ type: 'pc_key_combo', combo: 'Enter' });
  pcLiveImeEl?.focus({ preventScroll: true });
});
bindImeBtn('btn-ime-close', () => closePcLiveKeyboard());

$('btn-pc-kb-toggle').onclick = togglePcLiveKeyboard;
$('btn-pc-shot')?.addEventListener('click', () => capturePcScreenshotToPhoneGallery());
$('btn-fs-shot')?.addEventListener('click', (e) => {
  e.stopPropagation();
  capturePcScreenshotToPhoneGallery();
});

async function enterPcLandscapeFullscreen() {
  if (!pcStreamEnabled) setPcStreamEnabled(true, true);
  const st = $('pc-stage');
  document.body.classList.add('pc-fs-active');
  // In Knit Native Android APK: immediately rotate phone natively to Landscape (even with Auto-Rotate OFF!) + hide system bars!
  if (isNativeAndroidApp && window.KnitNative?.setLandscapeFullscreen) {
    st.classList.add('pseudo-fs');
    try { window.KnitNative.setLandscapeFullscreen(true); } catch {}
    return;
  }
  try {
    if (st.requestFullscreen) await st.requestFullscreen({ navigationUI: 'hide' });
    else if (st.webkitRequestFullscreen) st.webkitRequestFullscreen();
    else st.classList.add('pseudo-fs');
  } catch {
    st.classList.add('pseudo-fs');
  }
  // Automatically lock mobile browser screen to LANDSCAPE when supported
  try {
    if (screen.orientation?.lock) await screen.orientation.lock('landscape');
  } catch {}
}

async function exitPcLandscapeFullscreen() {
  const st = $('pc-stage');
  st.classList.remove('pseudo-fs');
  document.body.classList.remove('pc-fs-active');
  closePcLiveKeyboard();
  if (isNativeAndroidApp && window.KnitNative?.setLandscapeFullscreen) {
    try { window.KnitNative.setLandscapeFullscreen(false); } catch {}
  }
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.webkitFullscreenElement) document.webkitExitFullscreen?.();
  } catch {}
  try { screen.orientation?.unlock?.(); } catch {}
}
window.__knitExitPcFullscreen = exitPcLandscapeFullscreen;

$('btn-pc-full').onclick = () => {
  const st = $('pc-stage');
  if (!document.fullscreenElement && !st.classList.contains('pseudo-fs')) enterPcLandscapeFullscreen();
  else exitPcLandscapeFullscreen();
};
$('btn-fs-exit').onclick = exitPcLandscapeFullscreen;
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) {
    $('pc-stage').classList.remove('pseudo-fs');
    document.body.classList.remove('pc-fs-active');
    closePcLiveKeyboard();
    if (isNativeAndroidApp && window.KnitNative?.setLandscapeFullscreen) {
      try { window.KnitNative.setLandscapeFullscreen(false); } catch {}
    }
    try { screen.orientation?.unlock?.(); } catch {}
  }
});

// Fullscreen HUD keyboard toggle opens direct live typing immediately (NO text entry box!)
$('btn-fs-kb').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
$('btn-fs-kb').onclick = (e) => {
  e.stopPropagation();
  togglePcLiveKeyboard();
};
qsAll('.pc-hk').forEach((b) => b.addEventListener('click', () => {
  haptic(10);
  wsSend({ type: 'pc_key_combo', combo: b.dataset.hk });
}));

// PC Canvas rendering & pixel-accurate touch/mouse interaction (works in BOTH Fill and Contain modes!)
const pcCanvas = $('pc-canvas');
const pcCtx = pcCanvas.getContext('2d', { alpha: false });

function spawnRipple(container, clientX, clientY) {
  if (ecoMode || !container) return;
  const r = container.getBoundingClientRect();
  const doc = container.ownerDocument || document;
  const d = doc.createElement('div');
  d.className = 'tap-ripple';
  d.style.left = `${clientX - r.left}px`;
  d.style.top = `${clientY - r.top}px`;
  container.appendChild(d);
  setTimeout(() => d.remove(), 460);
}

function pcNormCoords(clientX, clientY) {
  const r = pcCanvas.getBoundingClientRect();
  let left = r.left, top = r.top, w = Math.max(1, r.width), h = Math.max(1, r.height);
  const effectiveFill = pcFillScreen && window.innerWidth >= window.innerHeight;
  if (!effectiveFill && pcCanvas.width > 0 && pcCanvas.height > 0) {
    const srcAspect = pcCanvas.width / pcCanvas.height;
    const boxAspect = w / h;
    if (boxAspect > srcAspect) {
      const drawnW = h * srcAspect;
      left += (w - drawnW) / 2;
      w = drawnW;
    } else {
      const drawnH = w / srcAspect;
      top += (h - drawnH) / 2;
      h = drawnH;
    }
  }
  return {
    nx: Math.max(0, Math.min(1, (clientX - left) / Math.max(1, w))),
    ny: Math.max(0, Math.min(1, (clientY - top) / Math.max(1, h))),
  };
}

let pcPtr = {
  active: false, lastX: 0, lastY: 0, startX: 0, startY: 0,
  startNx: 0, startNy: 0, moved: false, dragging: false,
  startAt: 0, lastTapAt: 0, longPressTimer: null,
};
const pcPointers = new Map();

pcCanvas.addEventListener('pointerdown', (e) => {
  if (!pcStreamEnabled) return;
  e.preventDefault();
  pcCanvas.setPointerCapture(e.pointerId);
  pcPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (pcPointers.size === 2) {
    clearTimeout(pcPtr.longPressTimer);
    if (pcPtr.dragging) {
      pcPtr.dragging = false;
      wsSend({ type: 'pc_mouse_btn', btn: 'left', action: 'up', monitor: pcMonitor });
    }
    return;
  }

  const { nx, ny } = pcNormCoords(e.clientX, e.clientY);
  const now = performance.now();
  const isTrackpadDblDrag = (pcTouchMode === 'trackpad' && (now - pcPtr.lastTapAt) < 280);

  pcPtr = {
    ...pcPtr,
    active: true,
    startX: e.clientX,
    startY: e.clientY,
    startNx: nx,
    startNy: ny,
    lastX: e.clientX,
    lastY: e.clientY,
    moved: false,
    dragging: false,
    startAt: now,
  };

  if (e.pointerType === 'mouse') {
    const btn = e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left';
    wsSend({ type: 'pc_mouse_btn', btn, action: 'down', monitor: pcMonitor, nx, ny });
    return;
  }

  if (isTrackpadDblDrag) {
    pcPtr.dragging = true;
    wsSend({ type: 'pc_mouse_btn', btn: 'left', action: 'down', monitor: pcMonitor });
    haptic(8);
    return;
  }

  pcPtr.longPressTimer = setTimeout(() => {
    if (!pcPtr.moved && !pcPtr.dragging && pcPtr.active) {
      haptic(26);
      wsSend({ type: 'pc_mouse_btn', btn: 'right', action: 'click', monitor: pcMonitor, nx: pcPtr.startNx, ny: pcPtr.startNy });
      spawnRipple($('pc-stage'), pcPtr.startX, pcPtr.startY);
      pcPtr.active = false;
    }
  }, 520);
});

pcCanvas.addEventListener('pointermove', (e) => {
  if (!pcStreamEnabled || !pcPointers.has(e.pointerId)) return;
  const prev = pcPointers.get(e.pointerId);
  const dx = e.clientX - prev.x;
  const dy = e.clientY - prev.y;
  pcPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (pcPointers.size === 2) {
    wsSend({ type: 'pc_mouse_scroll', dx: Math.round(dx * 3), dy: Math.round(dy * 5) });
    return;
  }

  if (e.pointerType === 'mouse') {
    const { nx, ny } = pcNormCoords(e.clientX, e.clientY);
    wsSend({ type: 'pc_mouse_move', monitor: pcMonitor, nx, ny });
    return;
  }

  if (!pcPtr.active) return;
  const dist = Math.hypot(e.clientX - pcPtr.startX, e.clientY - pcPtr.startY);
  if (!pcPtr.moved && dist > 7) {
    pcPtr.moved = true;
    clearTimeout(pcPtr.longPressTimer);
    if (pcTouchMode === 'direct' && !pcPtr.dragging) {
      pcPtr.dragging = true;
      haptic(6);
      wsSend({ type: 'pc_mouse_btn', btn: 'left', action: 'down', monitor: pcMonitor, nx: pcPtr.startNx, ny: pcPtr.startNy });
    }
  }
  if (pcTouchMode === 'trackpad') {
    wsSend({ type: 'pc_mouse_rel', dx: Math.round(dx * 1.9), dy: Math.round(dy * 1.9) });
  } else {
    const { nx, ny } = pcNormCoords(e.clientX, e.clientY);
    wsSend({ type: 'pc_mouse_move', monitor: pcMonitor, nx, ny });
  }
});

function finishPcPointer(e, canceled = false) {
  clearTimeout(pcPtr.longPressTimer);
  pcPointers.delete(e.pointerId);

  if (e.pointerType === 'mouse') {
    const { nx, ny } = pcNormCoords(e.clientX, e.clientY);
    const btn = e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left';
    wsSend({ type: 'pc_mouse_btn', btn, action: 'up', monitor: pcMonitor, nx, ny });
    return;
  }

  if (!pcPtr.active) return;
  pcPtr.active = false;

  if (pcPtr.dragging) {
    pcPtr.dragging = false;
    const { nx, ny } = pcNormCoords(e.clientX, e.clientY);
    if (pcTouchMode === 'trackpad') {
      wsSend({ type: 'pc_mouse_btn', btn: 'left', action: 'up', monitor: pcMonitor });
    } else {
      wsSend({ type: 'pc_mouse_btn', btn: 'left', action: 'up', monitor: pcMonitor, nx, ny });
    }
    return;
  }

  if (!canceled && !pcPtr.moved) {
    const now = performance.now();
    const isDbl = (now - pcPtr.lastTapAt) < 300;
    pcPtr.lastTapAt = now;
    const btn = pcRightClickArmed ? 'right' : 'left';
    if (pcRightClickArmed) {
      pcRightClickArmed = false;
      $('btn-pc-rclick').classList.remove('active');
      $('btn-fs-rclick').classList.remove('active');
    }
    haptic(10);
    spawnRipple($('pc-stage'), e.clientX, e.clientY);
    if (pcTouchMode === 'trackpad') {
      wsSend({ type: 'pc_mouse_btn', btn, action: isDbl ? 'dblclick' : 'click', monitor: pcMonitor });
    } else {
      const { nx, ny } = pcNormCoords(e.clientX, e.clientY);
      wsSend({ type: 'pc_mouse_btn', btn, action: isDbl ? 'dblclick' : 'click', monitor: pcMonitor, nx, ny });
    }
  }
}

pcCanvas.addEventListener('pointerup', (e) => finishPcPointer(e, false));
pcCanvas.addEventListener('pointercancel', (e) => finishPcPointer(e, true));
pcCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
pcCanvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  wsSend({ type: 'pc_mouse_scroll', dx: Math.round(e.deltaX), dy: Math.round(-e.deltaY * 1.2) });
}, { passive: false });

// ==================== BINARY FRAME HANDLER (PC JPEG + ANDROID H.264/PNG + LIVE CAM) ====================
const phoneCanvas = $('phone-canvas');
const phoneCtx = phoneCanvas.getContext('2d', { alpha: false });

const camRemoteCanvas = $('cam-remote-canvas');
const camRemoteCtx = camRemoteCanvas.getContext('2d', { alpha: false });
let camDecoding = false;
let camRecvFrames = 0;
let camRecvTick = performance.now();

function getPcCamEffectiveRotate() {
  return ((Number(camState.autoRotate || 0) + Number(camState.rotate || 0)) % 360 + 360) % 360;
}

function drawCamSourceToCanvas(canvas, ctx, src, srcW, srcH, effRot = 0, mirror = false) {
  const rot = ((Number(effRot) || 0) % 360 + 360) % 360;
  const isQuarter = rot === 90 || rot === 270;
  const outW = isQuarter ? srcH : srcW;
  const outH = isQuarter ? srcW : srcH;
  if (canvas.width !== outW || canvas.height !== outH) {
    canvas.width = outW;
    canvas.height = outH;
  }
  if (canvas.style.transform) canvas.style.transform = '';
  if (rot === 0 && !mirror) {
    ctx.drawImage(src, 0, 0, srcW, srcH);
  } else {
    ctx.save();
    ctx.translate(outW / 2, outH / 2);
    if (mirror) ctx.scale(-1, 1);
    if (rot) ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(src, -srcW / 2, -srcH / 2, srcW, srcH);
    ctx.restore();
  }
  return { w: outW, h: outH };
}

// ==================== LIVE PHONE MIRROR AUDIO (PHONE -> PC SPEAKERS) ====================
function applyPhoneAudioGain() {
  if (!phoneAudioCtx || !phoneAudioGain) return;
  const norm = Math.max(0, Math.min(1, phoneAudioVol / 100));
  // Smooth perceptual curve matching natural loudness
  const g = norm <= 0.001 ? 0 : Math.pow(norm, 1.6);
  try {
    phoneAudioGain.gain.setTargetAtTime(g, phoneAudioCtx.currentTime, 0.015);
  } catch {
    try { phoneAudioGain.gain.value = g; } catch {}
  }
}

function ensurePhoneAudioCtx() {
  if (!phoneAudioEnabled || isMobileDevice) return null;
  try {
    if (!phoneAudioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      phoneAudioCtx = new AC({ latencyHint: 'interactive' });
      phoneAudioGain = phoneAudioCtx.createGain();
      phoneAudioGain.connect(phoneAudioCtx.destination);
      applyPhoneAudioGain();
    }
    if (phoneAudioCtx.state === 'suspended') {
      phoneAudioCtx.resume().catch(() => {});
    }
    return phoneAudioCtx;
  } catch {
    return null;
  }
}

function resetPhoneAudioQueue() {
  phoneAudioNextTime = 0;
  if (phoneAudioCtx && phoneAudioCtx.state === 'running') {
    phoneAudioCtx.suspend().catch(() => {});
  }
}

function playPhoneAudioPcm(sampleRate, channels, pcmBytes) {
  if (!phoneAudioEnabled || isMobileDevice) return;
  const subPhone = activeView === 'phone' || !!(phonePipWin && !phonePipWin.closed);
  if (!subPhone) return;
  const ctx = ensurePhoneAudioCtx();
  if (!ctx || ctx.state !== 'running') return;
  const ch = Math.max(1, Math.min(2, channels || 2));
  const sr = Math.max(8000, Math.min(96000, sampleRate || 48000));
  const bytesPerFrame = ch * 2;
  const frameCount = Math.floor(pcmBytes.byteLength / bytesPerFrame);
  if (frameCount <= 0) return;

  const dv = new DataView(pcmBytes.buffer, pcmBytes.byteOffset, frameCount * bytesPerFrame);
  const abuf = ctx.createBuffer(ch, frameCount, sr);
  if (ch === 2) {
    const ch0 = abuf.getChannelData(0);
    const ch1 = abuf.getChannelData(1);
    for (let i = 0; i < frameCount; i++) {
      const off = i * 4;
      ch0[i] = dv.getInt16(off, true) / 32768;
      ch1[i] = dv.getInt16(off + 2, true) / 32768;
    }
  } else {
    const ch0 = abuf.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      ch0[i] = dv.getInt16(i * 2, true) / 32768;
    }
  }

  const now = ctx.currentTime;
  if (phoneAudioNextTime < now + 0.015 || phoneAudioNextTime > now + 0.24) {
    phoneAudioNextTime = now + 0.055;
  }
  const src = ctx.createBufferSource();
  src.buffer = abuf;
  src.connect(phoneAudioGain || ctx.destination);
  try { src.start(phoneAudioNextTime); } catch {}
  phoneAudioNextTime += abuf.duration;
}

function syncPhoneAudioButtons() {
  const on = !!phoneAudioEnabled;
  $('btn-phone-audio')?.classList.toggle('active', on);
  $('btn-hud-phone-audio')?.classList.toggle('active', on);
  if ($('btn-phone-audio-lbl')) $('btn-phone-audio-lbl').textContent = on ? t('phoneAudioOn') : t('phoneAudioOff');
  setSlotIcon('btn-phone-audio-ico', on ? 'speaker' : 'speakerMute');
  setSlotIcon('btn-hud-phone-audio-ico', on ? 'speaker' : 'speakerMute');
  $('phone-audio-vol-row')?.classList.toggle('hidden', !on);
  const volSl = $('phone-audio-vol-slider');
  if (volSl) {
    volSl.value = String(phoneAudioVol);
    volSl.style.setProperty('--pct', `${phoneAudioVol}%`);
  }
  if ($('phone-audio-vol-val')) $('phone-audio-vol-val').textContent = `${phoneAudioVol}%`;
}

async function setPhoneAudioEnabled(on, showFeedback = true) {
  phoneAudioEnabled = !!on;
  try { localStorage.setItem('knit_phone_audio', phoneAudioEnabled ? '1' : '0'); } catch {}
  syncPhoneAudioButtons();
  const subPhone = activeView === 'phone' || !!(phonePipWin && !phonePipWin.closed);
  if (phoneAudioEnabled && subPhone) {
    ensurePhoneAudioCtx();
    wsSend({ type: 'sub_phone_audio', enabled: true });
  } else {
    wsSend({ type: 'sub_phone_audio', enabled: false });
    resetPhoneAudioQueue();
  }
  const mirrorRunning = !$('btn-android-stop')?.classList.contains('hidden');
  if (mirrorRunning) {
    try {
      const r = await api('/api/android/stream/audio', 'POST', { enabled: phoneAudioEnabled });
      if (phoneAudioEnabled && r?.restarted && r.audioActive === false && r.audioSupported === false) {
        toast(t('toastPhoneAudioOldAndroid'));
        return;
      }
    } catch {}
  }
  if (showFeedback) {
    haptic(10);
    toast(phoneAudioEnabled ? t('toastPhoneAudioOn') : t('toastPhoneAudioOff'), 'ok');
  }
}

$('btn-phone-audio')?.addEventListener('click', () => setPhoneAudioEnabled(!phoneAudioEnabled, true));
$('btn-hud-phone-audio')?.addEventListener('click', (e) => { e.stopPropagation(); setPhoneAudioEnabled(!phoneAudioEnabled, true); });
$('phone-audio-vol-slider')?.addEventListener('input', (e) => {
  phoneAudioVol = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
  e.target.style.setProperty('--pct', `${phoneAudioVol}%`);
  if ($('phone-audio-vol-val')) $('phone-audio-vol-val').textContent = `${phoneAudioVol}%`;
  try { localStorage.setItem('knit_phone_audio_vol', String(phoneAudioVol)); } catch {}
  applyPhoneAudioGain();
});
$('phone-screen-wrap')?.addEventListener('pointerdown', () => {
  if (phoneAudioEnabled) ensurePhoneAudioCtx();
}, { passive: true });
window.addEventListener('storage', (e) => {
  if (e.key === 'knit_phone_audio') {
    const nextOn = e.newValue !== '0';
    if (nextOn !== phoneAudioEnabled) {
      phoneAudioEnabled = nextOn;
      syncPhoneAudioButtons();
      const subPhone = activeView === 'phone' || !!(phonePipWin && !phonePipWin.closed);
      wsSend({ type: 'sub_phone_audio', enabled: phoneAudioEnabled && subPhone });
      if (!phoneAudioEnabled) resetPhoneAudioQueue();
    }
  } else if (e.key === 'knit_phone_audio_vol') {
    const raw = e.newValue;
    const v = (raw === null || raw === '') ? 100 : Number(raw);
    phoneAudioVol = Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : 100;
    syncPhoneAudioButtons();
    applyPhoneAudioGain();
  }
});
syncPhoneAudioButtons();

// Universal Image Blob Decoder (fast createImageBitmap with automatic <img> fallback for Android 9 / Samsung Note 8 WebView!)
let useLegacyImgDecode = typeof createImageBitmap !== 'function';
function decodeBlobImage(blob, onDraw, onDone) {
  const runImgFallback = () => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try { onDraw(img, img.naturalWidth || img.width, img.naturalHeight || img.height); } catch {}
      try { URL.revokeObjectURL(url); } catch {}
      onDone();
    };
    img.onerror = () => {
      try { URL.revokeObjectURL(url); } catch {}
      onDone();
    };
    img.src = url;
  };
  if (useLegacyImgDecode) {
    runImgFallback();
    return;
  }
  try {
    createImageBitmap(blob).then((bmp) => {
      try { onDraw(bmp, bmp.width, bmp.height); } finally { try { bmp.close(); } catch {} }
      onDone();
    }).catch(() => {
      useLegacyImgDecode = true;
      runImgFallback();
    });
  } catch {
    useLegacyImgDecode = true;
    runImgFallback();
  }
}

function handleBinaryFrame(buf) {
  const view = new Uint8Array(buf);
  const type = view[0];

  if (type === 0x07) {
    // Live Phone Mirror Audio (48kHz Stereo Int16LE PCM -> PC Speakers!)
    if (view.byteLength > 6) {
      const dv = new DataView(buf);
      const sampleRate = dv.getUint32(1, false);
      const channels = view[5] || 2;
      playPhoneAudioPcm(sampleRate, channels, view.subarray(6));
    }
    return;
  }

  if (type === 0x06) {
    // Live PC System Audio (WASAPI Loopback Int16LE Stereo PCM)
    if (view.byteLength > 6) {
      const dv = new DataView(buf);
      const sampleRate = dv.getUint32(1, false);
      const channels = view[5] || 2;
      playPcAudioPcm(sampleRate, channels, view.subarray(6));
    }
    return;
  }

  if (type === 0x05) {
    // Hardware H.264 Live Phone Camera (30/60fps from WebCodecs VideoEncoder OR Direct scrcpy Hardware Cam!)
    if (camRole !== 'pc') return;
    const flags = view[1];
    const data = view.subarray(2);
    decodeCamH264(flags, data);
    return;
  }

  if (type === 0x04) {
    // Universal Phone Camera Live JPEG fallback frame
    if (camDecoding || camRole !== 'pc') return;
    camDecoding = true;
    const blob = new Blob([view.subarray(1)], { type: 'image/jpeg' });
    decodeBlobImage(blob, (src, sw, sh) => {
      const { w, h } = drawCamSourceToCanvas(
        camRemoteCanvas, camRemoteCtx, src, sw, sh,
        getPcCamEffectiveRotate(), !!camState.mirror
      );
      lastCamDecodedAt = performance.now();
      $('cam-pc-waiting').classList.add('hidden');
      $('cam-live-badge').classList.remove('offline');
      camRecvFrames++;
      const now = performance.now();
      if (now - camRecvTick >= 900) {
        const fps = Math.round((camRecvFrames * 1000) / (now - camRecvTick));
        if ($('cam-live-badge-txt')) $('cam-live-badge-txt').textContent = `LIVE ${fps} fps • ${w}×${h}`;
        camRecvFrames = 0;
        camRecvTick = now;
      }
    }, () => { camDecoding = false; });
    return;
  }

  if (type === 0x01) {
    // PC Screen JPEG (supports BOTH modern createImageBitmap AND Android 9 / Samsung Note 8 Image fallback!)
    if (!pcStreamEnabled || pcDecoding) return;
    pcDecoding = true;
    pcBytesRecv += view.byteLength;
    const blob = new Blob([view.subarray(6)], { type: 'image/jpeg' });
    decodeBlobImage(blob, (src, sw, sh) => {
      if (!pcStreamEnabled) return;
      if (pcCanvas.width !== sw || pcCanvas.height !== sh) {
        pcCanvas.width = sw;
        pcCanvas.height = sh;
      }
      pcCtx.drawImage(src, 0, 0);
      pcFirstFrameSeen = true;
      clearPcStartWatchdogs();
      $('pc-stage-placeholder').classList.add('hidden');
      $('pc-standby-overlay')?.classList.add('hidden');
      pcFrameCount++;
      const now = performance.now();
      if (now - pcFpsTick >= 1000) {
        const dt = (now - pcFpsTick) / 1000;
        const fps = Math.round(pcFrameCount / dt);
        const kbps = Math.round((pcBytesRecv / 1024) / dt);
        $('pc-fps-badge').textContent = `${fps} fps • ${kbps} KB/s`;
        $('pc-fps-badge').className = 'badge cyan';
        pcFrameCount = 0;
        pcBytesRecv = 0;
        pcFpsTick = now;
      }
    }, () => { pcDecoding = false; });
    return;
  }

  if (type === 0x02) {
    // Android scrcpy H.264 packet
    const flags = view[1];
    const data = view.subarray(2);
    decodeAndroidH264(flags, data);
    return;
  }

  if (type === 0x03) {
    // Android PNG fallback
    if (phoneDecodingPng) return;
    phoneDecodingPng = true;
    const blob = new Blob([view.subarray(1)], { type: 'image/png' });
    decodeBlobImage(blob, (src, sw, sh) => {
      phoneWidth = sw;
      phoneHeight = sh;
      if (phoneCanvas.width !== sw || phoneCanvas.height !== sh) {
        phoneCanvas.width = sw;
        phoneCanvas.height = sh;
      }
      phoneCtx.drawImage(src, 0, 0);
      phonePlaceholderEl?.classList.add('hidden');
    }, () => { phoneDecodingPng = false; });
  }
}

function applyPhoneOrientation(w, h) {
  const hasVid = w > 0 && h > 0;
  const isLand = hasVid && w > h;
  phoneBezelEl?.classList.toggle('landscape', isLand);
  phoneScreenWrapEl?.classList.toggle('landscape', isLand);
  phoneScreenWrapEl?.classList.toggle('has-video', hasVid);
  if (phoneScreenWrapEl) {
    phoneScreenWrapEl.style.aspectRatio = hasVid ? `${w} / ${h}` : '';
  }
  // Auto-adapt Floating Window dimensions smoothly when phone rotates Portrait <-> Landscape!
  if (phonePipWin && !phonePipWin.closed && hasVid) {
    try {
      const targetW = isLand ? 680 : 370;
      const targetH = Math.max(240, Math.min(760, Math.round(targetW * (h / w))));
      phonePipWin.resizeTo(targetW, targetH);
    } catch {}
  }
}

function setPhoneStoppedScreen() {
  resetH264Decoder();
  resetPhoneAudioQueue();
  phoneWidth = 0;
  phoneHeight = 0;
  applyPhoneOrientation(0, 0);
  try {
    phoneCtx.fillStyle = '#000';
    phoneCtx.fillRect(0, 0, phoneCanvas.width || 1, phoneCanvas.height || 1);
    phoneCanvas.width = 1;
    phoneCanvas.height = 1;
  } catch {}
  phonePlaceholderEl?.classList.remove('hidden');
  if (phonePlaceholderTextEl) phonePlaceholderTextEl.textContent = t('noPhoneFound');
  $('phone-stream-badge').textContent = t('phoneIdleBadge');
  $('phone-stream-badge').className = 'badge';
  $('btn-android-start').classList.remove('hidden');
  $('btn-android-stop').classList.add('hidden');
}

function resetH264Decoder() {
  try { h264Decoder?.close(); } catch {}
  h264Decoder = null;
  h264Configured = false;
  h264Codec = '';
  h264ConfigChunk = null;
  h264NeedKey = true;
}

function extractAvcCodecString(spsBytes) {
  for (let i = 0; i < spsBytes.length - 6; i++) {
    const sc3 = spsBytes[i] === 0 && spsBytes[i + 1] === 0 && spsBytes[i + 2] === 1;
    const sc4 = spsBytes[i] === 0 && spsBytes[i + 1] === 0 && spsBytes[i + 2] === 0 && spsBytes[i + 3] === 1;
    if (sc3 || sc4) {
      const off = i + (sc4 ? 4 : 3);
      if ((spsBytes[off] & 0x1f) === 7) {
        const hex = (b) => b.toString(16).padStart(2, '0').toUpperCase();
        return `avc1.${hex(spsBytes[off + 1])}${hex(spsBytes[off + 2])}${hex(spsBytes[off + 3])}`;
      }
    }
  }
  return 'avc1.42E01E';
}

let h264Ts = 0;
let h264Codec = '';
let h264NeedKey = true;
let h264LastResetAt = 0;
let h264StallTimes = [];
let pcServerPerfTier = 'high';
let runtimeSlowMirror = false;
let _cachedWeakGpu = null;
let phoneFpsFrames = 0;
let phoneFpsTick = performance.now();

function detectClientGpuIsWeak() {
  if (_cachedWeakGpu !== null) return _cachedWeakGpu;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
    if (!gl) { _cachedWeakGpu = true; return true; }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
    const weakRe = /swiftshader|microsoft basic render|llvmpipe|software\s*(adapter|rasterizer)|hd graphics\s*[234]000\b|geforce\s*gt\s*[2456][12]0|geforce\s*[2345]10|radeon\s*hd\s*[456]\d{3}/i;
    _cachedWeakGpu = weakRe.test(renderer);
    try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch {}
    return _cachedWeakGpu;
  } catch {
    _cachedWeakGpu = false;
    return false;
  }
}

function applyPcPerfProfile(profile) {
  if (!profile || !profile.tier) return;
  if (profile.tier === 'low' || profile.tier === 'medium' || profile.tier === 'high') {
    pcServerPerfTier = profile.tier;
  }
  // On genuinely weak legacy PCs, default UI Eco Mode ON automatically if user never explicitly chose one
  if (!isMobileDevice && localStorage.getItem('nexus_eco') === null && getAutoMirrorTier() === 'low') {
    ecoMode = true;
    applyEcoUi();
  }
}

function getAutoMirrorTier() {
  let tier = pcServerPerfTier || 'high';
  if (detectClientGpuIsWeak()) tier = 'low';
  if (runtimeSlowMirror) {
    tier = tier === 'high' ? 'medium' : 'low';
  }
  return tier;
}

function getAutoMirrorStreamParams() {
  const tier = getAutoMirrorTier();
  if (tier === 'low') {
    return { tier, maxSize: 720, maxFps: 30, fps: 24, bitRate: 2200000 };
  }
  if (tier === 'medium') {
    return { tier, maxSize: 1080, maxFps: 60, fps: 30, bitRate: 6000000 };
  }
  // Strong / modern PCs ALWAYS get ultra-crisp 1440p 60fps 10 Mbps regardless of UI Eco Mode!
  return { tier: 'high', maxSize: 1440, maxFps: 60, fps: 45, bitRate: 10000000 };
}

function initAndroidH264Decoder(codec) {
  try { h264Decoder?.close(); } catch {}
  h264Codec = codec;
  h264Decoder = new VideoDecoder({
    output: (frame) => {
      // Skip redundant software Canvas2D blits ONLY when genuinely falling behind (>3 queued frames)
      // so fast Wi-Fi 60fps bursts NEVER drop frames while weak CPUs stay responsive!
      if (h264Decoder && h264Decoder.decodeQueueSize > 3) {
        frame.close();
        return;
      }
      if (phoneCanvas.width !== frame.displayWidth || phoneCanvas.height !== frame.displayHeight) {
        phoneCanvas.width = frame.displayWidth;
        phoneCanvas.height = frame.displayHeight;
        phoneWidth = frame.displayWidth;
        phoneHeight = frame.displayHeight;
        applyPhoneOrientation(phoneWidth, phoneHeight);
      }
      phoneCtx.drawImage(frame, 0, 0);
      frame.close();
      phonePlaceholderEl?.classList.add('hidden');
      phoneFpsFrames++;
      const now = performance.now();
      if (now - phoneFpsTick >= 1000) {
        const fps = Math.round((phoneFpsFrames * 1000) / (now - phoneFpsTick));
        $('phone-stream-badge').textContent = `LIVE ${fps} fps • ${phoneCanvas.width}×${phoneCanvas.height}`;
        $('phone-stream-badge').className = 'badge green';
        phoneFpsFrames = 0;
        phoneFpsTick = now;
      }
    },
    error: () => {
      h264NeedKey = true;
      if (h264Codec || h264ConfigChunk) {
        try { initAndroidH264Decoder(h264Codec || extractAvcCodecString(h264ConfigChunk)); } catch {}
        wsSend({ type: 'android_reset_video' });
      }
    },
  });
  // prefer-software prevents Intel UHD / AMD Vega DXVA hardware decoder stalls on Windows laptops!
  h264Decoder.configure({ codec, optimizeForLatency: true, hardwareAcceleration: 'prefer-software' });
  h264Configured = true;
  h264NeedKey = true;
}

function decodeAndroidH264(flags, data) {
  if (typeof VideoDecoder === 'undefined') return;
  const isConfig = (flags & 1) !== 0;
  const isKey = (flags & 2) !== 0;

  if (isConfig && !isKey) {
    h264ConfigChunk = new Uint8Array(data);
    phoneFpsFrames = 0;
    phoneFpsTick = performance.now();
    initAndroidH264Decoder(extractAvcCodecString(h264ConfigChunk));
    return;
  }

  if (isConfig && isKey) {
    const codec = extractAvcCodecString(data);
    if (!h264Configured || !h264Decoder || h264Decoder.state !== 'configured' || h264Codec !== codec) {
      initAndroidH264Decoder(codec);
    }
  }

  if (!h264Configured || !h264Decoder || h264Decoder.state !== 'configured') {
    if (h264ConfigChunk) initAndroidH264Decoder(extractAvcCodecString(h264ConfigChunk));
    else return;
  }
  if (h264NeedKey && !isKey) return;

  // Prevent multi-second decode-queue lag buildup on older dual-core / software-rendered laptops
  if (!isKey && h264Decoder.decodeQueueSize > 10) {
    h264NeedKey = true;
    const now = Date.now();
    h264StallTimes = h264StallTimes.filter((ts) => now - ts < 12000);
    h264StallTimes.push(now);
    if (h264StallTimes.length >= 3) runtimeSlowMirror = true;
    if (now - h264LastResetAt > 1200) {
      h264LastResetAt = now;
      wsSend({ type: 'android_reset_video' });
    }
    return;
  }

  let payload = data;
  if (isKey && !isConfig && h264ConfigChunk) {
    payload = new Uint8Array(h264ConfigChunk.length + data.length);
    payload.set(h264ConfigChunk, 0);
    payload.set(data, h264ConfigChunk.length);
  }
  try {
    h264Decoder.decode(new EncodedVideoChunk({
      type: isKey ? 'key' : 'delta',
      timestamp: (h264Ts += 16667),
      data: payload,
    }));
    if (isKey) h264NeedKey = false;
  } catch {
    h264NeedKey = true;
    wsSend({ type: 'android_reset_video' });
  }
}

// Zero-Freeze Universal Live Phone Camera Decoder (Software WebCodecs H.264 + Auto FFmpeg MJPEG Fallback!)
let camH264ConfigChunk = null;

function startCamWatchPc() {
  camWatchMode = typeof VideoDecoder === 'undefined' ? 'mjpeg' : 'h264';
  camWatchStartedAt = performance.now();
  lastCamH264RecvAt = 0;
  lastCamDecodedAt = 0;
  camFreezeRecoveries = 0;
  camRecvFrames = 0;
  camRecvTick = performance.now();
  wsSend({ type: 'cam_watch_start', mode: camWatchMode });
}

function stopCamWatchPc() {
  camWatchMode = 'h264';
  camWatchStartedAt = 0;
  lastCamH264RecvAt = 0;
  lastCamDecodedAt = 0;
  camFreezeRecoveries = 0;
  try { camH264Decoder?.close(); } catch {}
  camH264Decoder = null;
  camH264ConfigChunk = null;
  camH264NeedKey = true;
  try {
    if (camRemoteCanvas) {
      camRemoteCanvas.width = 1;
      camRemoteCanvas.height = 1;
    }
  } catch {}
  wsSend({ type: 'cam_watch_stop' });
}

function switchCamWatchMode(mode) {
  const next = mode === 'mjpeg' ? 'mjpeg' : 'h264';
  if (camWatchMode === next) return;
  camWatchMode = next;
  camRecvFrames = 0;
  camRecvTick = performance.now();
  if (next === 'mjpeg') {
    try { camH264Decoder?.close(); } catch {}
    camH264Decoder = null;
    camH264ConfigChunk = null;
    camH264NeedKey = true;
  }
  wsSend({ type: 'cam_watch_mode', mode: next });
}

function initCamH264Decoder(codec) {
  try { camH264Decoder?.close(); } catch {}
  camH264Codec = codec;
  camH264Decoder = new VideoDecoder({
    output: (frame) => {
      const { w, h } = drawCamSourceToCanvas(
        camRemoteCanvas, camRemoteCtx, frame, frame.displayWidth, frame.displayHeight,
        getPcCamEffectiveRotate(), !!camState.mirror
      );
      frame.close();
      lastCamDecodedAt = performance.now();
      camFreezeRecoveries = 0;
      $('cam-pc-waiting').classList.add('hidden');
      $('cam-live-badge').classList.remove('offline');
      camRecvFrames++;
      const now = performance.now();
      if (now - camRecvTick >= 900) {
        const fps = Math.round((camRecvFrames * 1000) / (now - camRecvTick));
        if ($('cam-live-badge-txt')) $('cam-live-badge-txt').textContent = `LIVE ${fps} fps • ${w}×${h}`;
        camRecvFrames = 0;
        camRecvTick = now;
      }
    },
    error: () => {
      camH264NeedKey = true;
      if (camH264Codec) {
        try { initCamH264Decoder(camH264Codec); } catch {}
      }
      wsSend({ type: 'cam_remote_ctrl', patch: { requestKeyframe: true } });
    },
  });
  // prefer-software avoids buggy Intel UHD / AMD Vega DXVA hardware decoder freezes on Windows laptops!
  camH264Decoder.configure({ codec, optimizeForLatency: true, hardwareAcceleration: 'prefer-software' });
  camH264NeedKey = true;
}

function decodeCamH264(flags, data) {
  if (camWatchMode === 'mjpeg') return;
  if (typeof VideoDecoder === 'undefined') {
    switchCamWatchMode('mjpeg');
    return;
  }
  const now = performance.now();
  lastCamH264RecvAt = now;
  if (!camWatchStartedAt) camWatchStartedAt = now;

  const isConfig = (flags & 1) !== 0;
  const isKey = (flags & 2) !== 0;

  if (isConfig && !isKey) {
    camH264ConfigChunk = new Uint8Array(data);
    initCamH264Decoder(extractAvcCodecString(camH264ConfigChunk));
    return;
  }

  if (isConfig && isKey) {
    const codec = extractAvcCodecString(data);
    if (!camH264Decoder || camH264Decoder.state !== 'configured' || camH264Codec !== codec) {
      initCamH264Decoder(codec);
    }
  }

  if (!camH264Decoder || camH264Decoder.state !== 'configured') return;
  if (camH264NeedKey && !isKey) return;

  // Backpressure drop guard: absorb zoom/rotation motion bursts cleanly without false 1.5s keyframe waits
  if (!isKey && camH264Decoder.decodeQueueSize > 10) {
    camH264NeedKey = true;
    if (now - lastCamKfReqAt > 1200) {
      lastCamKfReqAt = now;
      wsSend({ type: 'cam_remote_ctrl', patch: { requestKeyframe: true } });
    }
    return;
  }

  let payload = data;
  if (isKey && !isConfig && camH264ConfigChunk) {
    payload = new Uint8Array(camH264ConfigChunk.length + data.length);
    payload.set(camH264ConfigChunk, 0);
    payload.set(data, camH264ConfigChunk.length);
  }
  try {
    camH264Decoder.decode(new EncodedVideoChunk({
      type: isKey ? 'key' : 'delta',
      timestamp: (camH264Ts += 16667),
      data: payload,
    }));
    if (isKey) camH264NeedKey = false;
  } catch {
    camH264NeedKey = true;
  }
}

// 1.2s Live Freeze Watchdog: auto-recovers stalled WebCodecs decoders or seamlessly upgrades to PC FFmpeg 30fps MJPEG!
setInterval(() => {
  if (document.hidden || activeView !== 'cam' || camRole !== 'pc') return;
  if (!lastCam?.online || camWatchMode !== 'h264') return;
  const now = performance.now();
  const recvRecent = lastCamH264RecvAt > 0 && (now - lastCamH264RecvAt) < 1100;
  const decodeStalled = lastCamDecodedAt === 0
    ? (lastCamH264RecvAt > 0 && (now - camWatchStartedAt) > 1300)
    : (now - lastCamDecodedAt) > 1200;
  if (recvRecent && decodeStalled) {
    if (camFreezeRecoveries < 1) {
      camFreezeRecoveries++;
      camH264NeedKey = true;
      if (camH264Codec) {
        try { initCamH264Decoder(camH264Codec); } catch {}
      }
      wsSend({ type: 'cam_remote_ctrl', patch: { requestKeyframe: true } });
      lastCamDecodedAt = now;
    } else {
      switchCamWatchMode('mjpeg');
    }
  }
}, 500);

// ==================== ANDROID PHONE REMOTE CONTROLS ====================

let lastAdbQrSrc = '';
function openAdbQrZoomModal() {
  if (!lastAdbQrSrc) return;
  let ov = document.getElementById('adb-qr-zoom-overlay');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'adb-qr-zoom-overlay';
    ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(235,235,235,0.92);backdrop-filter:blur(8px);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;cursor:pointer';
    ov.innerHTML = `<div style="background:#f4f4f4;padding:24px;border-radius:22px;box-shadow:0 20px 60px rgba(0,0,0,0.22);border:2px solid #d4d4d4"><img id="adb-qr-zoom-img" alt="Wireless ADB QR" style="width:360px;height:360px;max-width:78vw;max-height:78vw;display:block;image-rendering:pixelated"/></div><div id="adb-qr-zoom-hint" style="color:#18181b;font-size:14px;font-weight:700;text-align:center"></div>`;
    ov.addEventListener('click', () => ov.classList.add('hidden'));
    document.body.appendChild(ov);
  }
  const img = ov.querySelector('#adb-qr-zoom-img');
  if (img) img.src = lastAdbQrSrc;
  const hint = ov.querySelector('#adb-qr-zoom-hint');
  if (hint) hint.textContent = lang === 'ar' ? 'امسح الكود من Wireless Debugging ← اقتران برمز QR (اضغط في أي مكان للإغلاق)' : 'Scan from Wireless Debugging → Pair with QR (click anywhere to close)';
  ov.classList.remove('hidden');
}

async function openAdbQrPanel(reset = true) {
  const panel = $('adb-qr-panel');
  const svgBox = $('adb-qr-svg');
  if (!panel || !svgBox) return;
  $('adb-code-panel')?.classList.add('hidden');
  if ($('btn-adb-code-lbl')) $('btn-adb-code-lbl').textContent = t('adbCodeShowBtn');
  panel.classList.remove('hidden');
  if ($('btn-adb-qr-lbl')) $('btn-adb-qr-lbl').textContent = t('adbQrHideBtn');
  try {
    const r = await api(`/api/android/qr-pair${reset ? '?reset=1' : ''}`);
    if (r.qrDataUrl && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(r.qrDataUrl))) {
      lastAdbQrSrc = r.qrDataUrl;
      svgBox.innerHTML = `<img src="${escHtml(r.qrDataUrl)}" alt="Wireless ADB QR" style="width:100%;height:100%;display:block;image-rendering:pixelated;border-radius:6px"/>`;
      const zImg = document.getElementById('adb-qr-zoom-img');
      if (zImg) zImg.src = r.qrDataUrl;
    } else if (r.qrSvg) {
      svgBox.innerHTML = r.qrSvg;
      const svgEl = svgBox.querySelector('svg');
      if (svgEl) { svgEl.style.width = '100%'; svgEl.style.height = '100%'; }
    }
    if ($('adb-qr-status')) $('adb-qr-status').textContent = r.message || t('adbQrWaiting');
  } catch (e) {
    toast(e.message || 'Failed to generate QR', 'err');
  }
}

$('btn-adb-qr-zoom')?.addEventListener('click', openAdbQrZoomModal);
$('adb-qr-svg')?.addEventListener('click', openAdbQrZoomModal);

$('btn-adb-qr-toggle')?.addEventListener('click', () => {
  const panel = $('adb-qr-panel');
  if (!panel) return;
  if (panel.classList.contains('hidden')) {
    openAdbQrPanel(true);
  } else {
    panel.classList.add('hidden');
    if ($('btn-adb-qr-lbl')) $('btn-adb-qr-lbl').textContent = t('adbQrShowBtn');
  }
});
$('btn-adb-qr-refresh')?.addEventListener('click', () => { openAdbQrPanel(true); toast(t('toastQrRefreshed'), 'ok'); });

$('btn-adb-code-toggle')?.addEventListener('click', () => {
  const panel = $('adb-code-panel');
  if (!panel) return;
  const willOpen = panel.classList.contains('hidden');
  if (willOpen) {
    $('adb-qr-panel')?.classList.add('hidden');
    if ($('btn-adb-qr-lbl')) $('btn-adb-qr-lbl').textContent = t('adbQrShowBtn');
    panel.classList.remove('hidden');
    if ($('btn-adb-code-lbl')) $('btn-adb-code-lbl').textContent = t('adbCodeHideBtn');
    refreshAndroidDevices();
    const addrEl = $('adb-code-addr');
    const pinEl = $('adb-code-pin');
    if (addrEl?.value) pinEl?.focus();
    else addrEl?.focus();
  } else {
    panel.classList.add('hidden');
    if ($('btn-adb-code-lbl')) $('btn-adb-code-lbl').textContent = t('adbCodeShowBtn');
  }
});

async function submitAdbCodePair() {
  const addrEl = $('adb-code-addr');
  const pinEl = $('adb-code-pin');
  const btn = $('btn-adb-code-submit');
  if (!addrEl || !pinEl) return;
  let ipPort = String(addrEl.value || '').trim();
  const code = String(pinEl.value || '').trim();
  if (/^\d{4,5}$/.test(ipPort) && lastKnownPhoneIp) ipPort = `${lastKnownPhoneIp}:${ipPort}`;
  if (!ipPort || !code) return toast(t('adbCodeNeedFields'), 'err');
  try {
    if (btn) btn.disabled = true;
    toast(t('toastPairing'));
    const r = await api('/api/android/wireless/pair', 'POST', { ipPort, code });
    toast(r.message || 'Paired!', r.ok ? 'ok' : 'err');
    if (r.ok) {
      addrEl.value = '';
      addrEl.dataset.autoFilled = '';
      pinEl.value = '';
      $('adb-code-panel')?.classList.add('hidden');
      if ($('btn-adb-code-lbl')) $('btn-adb-code-lbl').textContent = t('adbCodeShowBtn');
      const next = await api('/api/android/devices').catch(() => null);
      if (next) {
        renderAndroidDevices(next);
        if (r.autoConnected && $('sel-android-dev')) {
          $('sel-android-dev').value = r.autoConnected;
        }
      }
    }
  } catch (e) {
    toast(e.message || 'Pairing failed', 'err');
  } finally {
    if (btn) btn.disabled = false;
  }
}
$('adb-code-addr')?.addEventListener('input', () => { $('adb-code-addr').dataset.autoFilled = ''; });
$('btn-adb-code-submit')?.addEventListener('click', submitAdbCodePair);
$('adb-code-pin')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submitAdbCodePair(); } });

let hadFullCtrlDevice = false;
let userPickedAndroidSerial = '';
$('sel-android-dev')?.addEventListener('change', () => {
  userPickedAndroidSerial = $('sel-android-dev')?.value || '';
});
function renderAndroidDevices(r) {
  if (!r) return;
  lastAndroidData = r;
  const sel = $('sel-android-dev');
  const banner = $('android-diag-banner');

  const devs = r.devices || [];
  const pairMdns = r.pairMdns || [];
  const usbPhones = r.usbPhones || [];
  const phoneIp = r.knownPhoneIp || '';
  if (phoneIp) lastKnownPhoneIp = phoneIp;

  const readyWifi = devs.find((d) => !d.nativeApp && d.state === 'device' && d.transport === 'wifi');
  const readyDev = readyWifi || devs.find((d) => !d.nativeApp && d.state === 'device');
  const unauthDev = devs.find((d) => !d.nativeApp && d.state === 'unauthorized');
  const needsFirstTrust = !!r.wirelessDetectedNeedsTrust;

  // NEVER hide #adb-qr-section when another phone (e.g. Vivo) connects — user must ALWAYS be able to pair a 2nd/3rd phone (e.g. Realme)!
  // Auto-fill Pair-with-Code IP:Port whenever ANY phone opens "Pair device with pairing code" on the Wi-Fi!
  const addrEl = $('adb-code-addr');
  const autoDiscEl = $('adb-code-autodisc');
  if (pairMdns.length && addrEl) {
    const detectedAddr = pairMdns[0].ipPort;
    if (!addrEl.value || addrEl.dataset.autoFilled === '1') {
      addrEl.value = detectedAddr;
      addrEl.dataset.autoFilled = '1';
    }
    if (autoDiscEl) {
      autoDiscEl.textContent = `${t('adbCodeAutoFound')} (${detectedAddr})`;
      autoDiscEl.classList.remove('hidden');
    }
  } else if (autoDiscEl) {
    autoDiscEl.classList.add('hidden');
  }

  banner.className = 'diag-banner';
  if (readyDev) {
    banner.classList.add('ok');
    const okIco = sumiIcon('check', 'inline-ico');
    const extraTrustHint = needsFirstTrust
      ? (lang === 'ar' ? ' • لقينا موبايل تاني جديد شغّل Wireless Debugging — تقدر تربطه من تحت بالـ QR أو بالكود!' : ' • Another new phone has Wireless Debugging ON — pair it below with QR or Code!')
      : '';
    if (lang === 'ar') {
      banner.innerHTML = (readyWifi
        ? `${okIco}<b>التحكم الكامل (Full Control) جاهز بالواي فاي (${escHtml(readyWifi.model)})!</b> اضغط <b>تشغيل الشاشة</b> للبدء فوراً.`
        : `${okIco}<b>التحكم الكامل جاهز (${escHtml(readyDev.model)})</b> — اضغط <b>تشغيل الشاشة</b> للبدء.`) + extraTrustHint;
    } else {
      banner.innerHTML = (readyWifi
        ? `${okIco}<b>Full Control ready over Wi-Fi (${escHtml(readyWifi.model)})!</b> Click <b>Start Mirror</b> whenever you are ready.`
        : `${okIco}<b>Full Control ready (${escHtml(readyDev.model)})</b> — click <b>Start Mirror</b> to begin.`) + extraTrustHint;
    }
  } else if (unauthDev) {
    banner.classList.add('warn');
    const wIco = sumiIcon('warn', 'inline-ico');
    banner.innerHTML = lang === 'ar'
      ? `${wIco}<b>تم اكتشاف موبايلك!</b> ابص على شاشة الموبايل دلوقتي واضغط <b>السماح دائماً (Always Allow)</b>.`
      : `${wIco}<b>Phone detected!</b> Check your phone screen now and tap <b>Always allow USB debugging</b>.`;
  } else if (usbPhones.length) {
    banner.classList.add('warn');
    const uIco = sumiIcon('usb', 'inline-ico');
    banner.innerHTML = lang === 'ar'
      ? `${uIco}<b>موبايلك (${escHtml(usbPhones[0])}) متوصل USB لكن USB Debugging مقفول!</b><br/>افتح <b>الإعدادات ← حول الهاتف ← اضغط رقم الإصدار 7 مرات ← خيارات المطور ← فعّل USB Debugging</b>.`
      : `${uIco}<b>Phone (${escHtml(usbPhones[0])}) detected on USB, but USB Debugging is OFF!</b><br/>Open <b>Settings → About Phone → tap Build Number 7 times → Developer Options → enable USB Debugging</b>.`;
  } else if (needsFirstTrust) {
    banner.classList.add('info');
    const wfIco = sumiIcon('wifi', 'inline-ico');
    banner.innerHTML = lang === 'ar'
      ? `${wfIco}<b>لقينا Wireless Debugging شغال على موبايلك!</b> عشان دي أول مرة على الكمبيوتر ده، اربطه مرة واحدة من تحت بـ <b>ربط بالـ QR</b> أو <b>ربط بالكود</b> (أو وصّل USB ثانية) — وبعدها هيلقط التحكم الكامل تلقائياً مدى الحياة!`
      : `${wfIco}<b>Wireless Debugging detected on your phone!</b> Because this is a new PC, pair it once below via <b>Pair with QR</b> or <b>Pair with Code</b> (or plug USB once) — after that, Full Control auto-connects forever!`;
  } else {
    const pIco = sumiIcon('phone', 'inline-ico');
    if (lang === 'ar') {
      banner.innerHTML = phoneIp
        ? `${pIco}<b>موبايلك متصل على الواي فاي للعرض (Screen View)</b> — وللتحكم الكامل (<b>Full Control</b>) بدون كابل، بس فعّل <b>Wireless Debugging</b> على موبايلك وهيلقطه Knit تلقائياً!`
        : `${pIco}<b>فعّل Wireless Debugging</b> على موبايلك (أو اربطه مرة واحدة من تحت بالـ QR أو بالكود) عشان Knit يلقط التحكم الكامل تلقائياً.`;
    } else {
      banner.innerHTML = phoneIp
        ? `${pIco}<b>Phone connected on Wi-Fi (Screen View ready)</b> — to unlock <b>Full Control</b> wirelessly, just switch ON <b>Wireless Debugging</b> on your phone and Knit detects it automatically!`
        : `${pIco}<b>Turn ON Wireless Debugging</b> on your phone (or pair once below with QR / Code) and Knit will detect Full Control automatically.`;
    }
  }

  const prevSel = sel.value;
  const streaming = !!r.status?.streaming;
  if (!devs.length) {
    sel.innerHTML = `<option value="">${escHtml(t('adbNoDeviceOpt'))}</option>`;
  } else {
    sel.innerHTML = devs.map((d) => {
      if (d.nativeApp) {
        const lbl = lang === 'ar'
          ? `[Wi-Fi • عرض الشاشة بدون USB] ${d.model}`
          : `[Wi-Fi • Screen View (No USB)] ${d.model}`;
        return `<option value="${escHtml(d.serial)}">${escHtml(lbl)}</option>`;
      }
      const modeTag = d.transport === 'wifi'
        ? (lang === 'ar' ? 'Wi-Fi • تحكم كامل' : 'Wi-Fi • Full Control')
        : (lang === 'ar' ? 'USB • تحكم كامل' : 'USB • Full Control');
      const suffix = d.state === 'device'
        ? (d.battery != null ? ` (${d.battery}%)` : '')
        : ` (${d.state})`;
      return `<option value="${escHtml(d.serial)}">[${escHtml(modeTag)}] ${escHtml(d.model)}${escHtml(suffix)}</option>`;
    }).join('');
    // ALWAYS respect the user's chosen device as long as it is still available in the list!
    // NEVER hijack or auto-revert a user's selection (e.g. Vivo Screen View) back to another phone (e.g. Realme Full Control)!
    if (prevSel && devs.some((d) => d.serial === prevSel)) {
      sel.value = prevSel;
    } else if (userPickedAndroidSerial && devs.some((d) => d.serial === userPickedAndroidSerial)) {
      sel.value = userPickedAndroidSerial;
    } else if (readyDev) {
      sel.value = readyDev.serial;
    } else {
      sel.value = devs[0].serial;
    }
  }
  hadFullCtrlDevice = !!readyDev;
  $('btn-android-start').classList.toggle('hidden', streaming);
  $('btn-android-stop').classList.toggle('hidden', !streaming);
}

async function refreshAndroidDevices() {
  try {
    const r = await api('/api/android/devices');
    renderAndroidDevices(r);
  } catch {}
}

setInterval(() => {
  if (!document.hidden && activeView === 'phone') refreshAndroidDevices();
}, 3500);

$('btn-android-scan').onclick = () => { refreshAndroidDevices(); toast(t('toastScannedDevs')); };
$('btn-android-start').onclick = async () => {
  try {
    if (phoneAudioEnabled) ensurePhoneAudioCtx();
    wsSend({ type: 'sub_phone_audio', enabled: phoneAudioEnabled });
    const serial = $('sel-android-dev').value || undefined;
    toast(t('toastMirrorStarting'));
    const autoParams = getAutoMirrorStreamParams();
    const r = await api('/api/android/stream/start', 'POST', {
      serial,
      maxSize: autoParams.maxSize,
      maxFps: autoParams.maxFps,
      fps: autoParams.fps,
      bitRate: autoParams.bitRate,
      audio: phoneAudioEnabled,
    });
    $('btn-android-start').classList.add('hidden');
    $('btn-android-stop').classList.remove('hidden');
    $('phone-stream-badge').textContent = r.mode === 'native_wifi'
      ? (lang === 'ar' ? 'بانتظار موافقة الموبايل...' : 'Waiting for Phone Share...')
      : `LIVE (${r.mode})`;
    $('phone-stream-badge').className = r.mode === 'native_wifi' ? 'badge amber' : 'badge green';
    if (r.mode === 'native_wifi') {
      if (phonePlaceholderTextEl) {
        phonePlaceholderTextEl.textContent = lang === 'ar'
          ? 'اضغط "Share Screen" على شاشة الموبايل عشان يبدأ البث فوراً!'
          : 'Tap "Share Screen" on your phone to start mirroring!';
      }
      toast(
        lang === 'ar'
          ? 'اضغط Share Screen على الموبايل لعرض الشاشة (للتحكم بالماوس اربط USB أو Wireless Debugging)'
          : 'Tap Share Screen on your phone to mirror! (Connect USB or Wireless Debugging for full mouse control)',
        'ok'
      );
    } else {
      toast(`${t('toastMirrorLive')} (${r.mode})`, 'ok');
    }
  } catch (e) { toast(e.message, 'err'); }
};
$('btn-android-stop').onclick = async () => {
  await api('/api/android/stream/stop', 'POST', {}).catch(() => {});
  setPhoneStoppedScreen();
};
$('btn-android-wifi').onclick = async () => {
  try {
    const serial = $('sel-android-dev').value || undefined;
    toast(t('toastWifiSwitching'));
    const r = await api('/api/android/wireless/enable', 'POST', { serial });
    toast(`${t('toastWifiReady')} (${r.endpoint})`, 'ok');
    refreshAndroidDevices();
  } catch (e) { toast(e.message, 'err'); }
};

qsAll('.android-key').forEach((b) => b.addEventListener('click', () => {
  wsSend({ type: 'android_key', keycode: Number(b.dataset.kc) });
}));
$('btn-android-send-text').onclick = () => {
  const inp = $('android-text-input');
  if (!inp.value) return;
  wsSend({ type: 'android_text', text: inp.value });
  inp.value = '';
};
$('android-text-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    const inp = $('android-text-input');
    const txt = inp.value;
    if (txt) {
      wsSend({ type: 'android_text', text: txt });
      inp.value = '';
      setTimeout(() => wsSend({ type: 'android_enter' }), 240);
    } else {
      wsSend({ type: 'android_enter' });
    }
  }
});

// ==================== PHONE MIRROR: INSTANT SCREENSHOT TO PICTURES/KNIT, FLOATING WINDOW & FULLSCREEN ====================
let phoneShotBusy = false;
function flashPhoneShutter() {
  if (!phoneScreenWrapEl) return;
  phoneScreenWrapEl.style.transition = 'filter 0.12s ease';
  phoneScreenWrapEl.style.filter = 'brightness(1.55)';
  setTimeout(() => { phoneScreenWrapEl.style.filter = ''; }, 130);
}

function isCanvasNonBlack(cv) {
  try {
    if (!cv || cv.width < 12 || cv.height < 12) return false;
    const g = cv.getContext('2d');
    if (!g) return false;
    const stepX = Math.max(1, Math.floor(cv.width / 6));
    const stepY = Math.max(1, Math.floor(cv.height / 6));
    for (let y = stepY; y < cv.height - stepY; y += stepY) {
      for (let x = stepX; x < cv.width - stepX; x += stepX) {
        const px = g.getImageData(x, y, 1, 1).data;
        if (px[0] > 12 || px[1] > 12 || px[2] > 12) return true;
      }
    }
  } catch {}
  return false;
}

async function capturePhoneScreenshotSaveAs() {
  if (phoneShotBusy) return;
  phoneShotBusy = true;
  try {
    haptic(14);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const suggestedName = `Knit_Phone_${stamp}.png`;
    // NEVER grab a blank/black canvas (e.g. if Phone Mirror wasn't rendered yet or screen was idle/black!)
    const hasLiveCanvas = phoneWidth > 10 && phoneHeight > 10 && phoneCanvas.width > 10 && phoneCanvas.height > 10
      && !!phonePlaceholderEl?.classList.contains('hidden')
      && isCanvasNonBlack(phoneCanvas);

    // 1) Desktop PC: Instant 1-click save straight to Pictures/Knit (works with ADB, active Mirror, OR zero-ADB One-Shot!)
    if (!isMobileDevice) {
      if (hasLiveCanvas) flashPhoneShutter();
      else toast(t('toastPhoneShotCapturing'));
      const dataUrl = hasLiveCanvas ? phoneCanvas.toDataURL('image/png') : '';
      const rawSerial = $('sel-android-dev')?.value || '';
      const serial = (rawSerial && !rawSerial.startsWith('native:')) ? rawSerial : undefined;
      const r = await api('/api/android/screenshot/save-as', 'POST', { dataUrl, serial });
      if (r.cancelled) {
        toast(t('toastPhoneShotCancelled'));
        return;
      }
      if (r.saved) {
        if (!hasLiveCanvas) flashPhoneShutter();
        const where = r.dir || r.filePath || 'Pictures/Knit';
        toast(
          lang === 'ar' ? `تم الحفظ في: ${where}` : `Saved to: ${where}`,
          'ok'
        );
        return;
      }
    }

    // 2) Mobile browser fallback download
    const blob = hasLiveCanvas
      ? await new Promise((resolve) => phoneCanvas.toBlob(resolve, 'image/png'))
      : await fetch('/api/android/screenshot', { headers: { 'X-Nexus-Token': token } }).then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.blob();
        });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = suggestedName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(t('toastPhoneShotSaved'), 'ok');
  } catch (e) {
    toast(e.message || 'Screenshot failed', 'err');
  } finally {
    phoneShotBusy = false;
  }
}

$('btn-phone-shot')?.addEventListener('click', capturePhoneScreenshotSaveAs);
$('btn-phone-open-folder')?.addEventListener('click', () => {
  api('/api/system/open-pictures-knit', 'POST', {}).catch(() => {});
});
phoneHudShotBtn?.addEventListener('click', (e) => { e.stopPropagation(); capturePhoneScreenshotSaveAs(); });

function syncPhoneStageButtons() {
  const isFloating = !!(phonePipWin && !phonePipWin.closed);
  const isFs = document.fullscreenElement === phoneScreenWrapEl || phoneScreenWrapEl?.classList.contains('pseudo-fs');
  if ($('btn-phone-float')) {
    const sp = $('btn-phone-float').querySelector('span');
    if (sp) sp.textContent = isFloating ? t('phoneFloatCloseBtn') : t('phoneFloatBtn');
    $('btn-phone-float').className = isFloating ? 'chip-btn active' : 'chip-btn cyan';
  }
  if ($('btn-phone-fullscreen')) {
    const sp = $('btn-phone-fullscreen').querySelector('span');
    if (sp) sp.textContent = isFs ? t('phoneExitFullBtn') : t('phoneFullBtn');
    $('btn-phone-fullscreen').classList.toggle('active', isFs);
  }
  if (phoneHudFloatBtn) {
    phoneHudFloatBtn.title = isFloating ? t('phoneFloatCloseBtn') : t('phoneFloatBtn');
    phoneHudFloatBtn.classList.toggle('active', isFloating);
  }
  if (phoneHudFullBtn) {
    phoneHudFullBtn.title = isFs ? t('phoneExitFullBtn') : t('phoneFullBtn');
    phoneHudFullBtn.classList.toggle('active', isFs);
  }
}

function dockPhoneBackFromPip(silent = false) {
  if (phoneScreenWrapEl && phoneBezelEl && phoneScreenWrapEl.parentElement !== phoneBezelEl) {
    phoneBezelEl.insertBefore(phoneScreenWrapEl, phoneFloatDockedEl || null);
  }
  phoneFloatDockedEl?.classList.add('hidden');
  const prevWin = phonePipWin;
  phonePipWin = null;
  if (prevWin && !prevWin.closed) {
    try { prevWin.close(); } catch {}
  }
  wsSend({ type: 'sub_phone_screen', enabled: activeView === 'phone' });
  wsSend({ type: 'sub_phone_audio', enabled: activeView === 'phone' && phoneAudioEnabled });
  syncPhoneStageButtons();
  if (!silent) toast(t('toastFloatClosed'));
}

async function togglePhoneFloatingWindow() {
  if (phonePipWin && !phonePipWin.closed) {
    try { phonePipWin.close(); } catch {}
    phonePipWin = null;
    syncPhoneStageButtons();
    toast(t('toastFloatClosed'));
    return;
  }
  // Exit fullscreen first if currently fullscreen
  if (document.fullscreenElement === phoneScreenWrapEl || phoneScreenWrapEl?.classList.contains('pseudo-fs')) {
    await exitPhoneFullscreen();
  }

  // Open dedicated Always-On-Top Floating Phone window (/phone-float) — intercepted natively by Knit.exe KnitPopoutForm (TopMost=true)
  // AND works cleanly in any browser without ever calling documentPictureInPicture (which caused WebView2 'about:blank' error!)
  const isLand = phoneWidth > 0 && phoneHeight > 0 && phoneWidth > phoneHeight;
  const w = isLand ? 680 : 385;
  const h = isLand
    ? Math.max(280, Math.min(540, Math.round(w * (phoneHeight / Math.max(1, phoneWidth)))))
    : (phoneWidth > 0 && phoneHeight > 0 ? Math.max(480, Math.min(760, Math.round(w * (phoneHeight / phoneWidth)))) : 760);
  const selectedSerial = $('sel-android-dev')?.value || '';
  const floatQs = new URLSearchParams();
  if (token) floatQs.set('token', token);
  if (selectedSerial) floatQs.set('serial', selectedSerial);
  const floatUrl = floatQs.toString() ? `/phone-float?${floatQs.toString()}` : '/phone-float';
  const popup = window.open(floatUrl, 'KnitFloatingPhone', `width=${w},height=${h},resizable=yes,menubar=no,toolbar=no,location=no,status=no`);
  if (popup) {
    phonePipWin = popup;
    try { popup.focus(); } catch {}
    const pollClosed = setInterval(() => {
      if (!phonePipWin || phonePipWin.closed) {
        clearInterval(pollClosed);
        phonePipWin = null;
        syncPhoneStageButtons();
      }
    }, 800);
    syncPhoneStageButtons();
  }
  toast(t('toastFloatOpened'), 'ok');
}

async function enterPhoneFullscreen() {
  if (!phoneScreenWrapEl) return;
  if (phonePipWin && !phonePipWin.closed) dockPhoneBackFromPip(true);
  try {
    if (phoneScreenWrapEl.requestFullscreen) await phoneScreenWrapEl.requestFullscreen();
    else if (phoneScreenWrapEl.webkitRequestFullscreen) phoneScreenWrapEl.webkitRequestFullscreen();
    else {
      phoneScreenWrapEl.classList.add('pseudo-fs');
      document.body.classList.add('phone-pseudo-fs');
    }
  } catch {
    phoneScreenWrapEl.classList.add('pseudo-fs');
    document.body.classList.add('phone-pseudo-fs');
  }
  syncPhoneStageButtons();
  phoneScreenWrapEl.focus({ preventScroll: true });
}

async function exitPhoneFullscreen() {
  phoneScreenWrapEl?.classList.remove('pseudo-fs');
  document.body.classList.remove('phone-pseudo-fs');
  try {
    if (document.fullscreenElement === phoneScreenWrapEl) await document.exitFullscreen();
    else if (document.webkitFullscreenElement === phoneScreenWrapEl) document.webkitExitFullscreen?.();
  } catch {}
  syncPhoneStageButtons();
}

function togglePhoneFullscreen() {
  const isFs = document.fullscreenElement === phoneScreenWrapEl || phoneScreenWrapEl?.classList.contains('pseudo-fs');
  if (isFs) exitPhoneFullscreen();
  else enterPhoneFullscreen();
}

$('btn-phone-float')?.addEventListener('click', togglePhoneFloatingWindow);
$('btn-phone-dock-back')?.addEventListener('click', () => dockPhoneBackFromPip(false));
phoneHudFloatBtn?.addEventListener('click', (e) => { e.stopPropagation(); togglePhoneFloatingWindow(); });
$('btn-phone-fullscreen')?.addEventListener('click', togglePhoneFullscreen);
phoneHudFullBtn?.addEventListener('click', (e) => { e.stopPropagation(); togglePhoneFullscreen(); });
$('btn-phone-hud-toggle')?.addEventListener('click', (e) => {
  e.stopPropagation();
  const shell = $('phone-hud-shell');
  if (!shell) return;
  const collapsed = shell.classList.toggle('collapsed');
  $('btn-phone-hud-toggle').setAttribute('aria-expanded', collapsed ? 'false' : 'true');
});
document.addEventListener('fullscreenchange', syncPhoneStageButtons);

// Direct PC Mouse (Click, Smooth Drag/Swipe, Right-Click=Back, Middle-Click=Home, Scroll) + Full PC Keyboard Typing!
let phoneDown = false;
function phoneNorm(e) {
  const r = phoneCanvas.getBoundingClientRect();
  let left = r.left;
  let top = r.top;
  let w = Math.max(1, r.width);
  let h = Math.max(1, r.height);
  // Map clicks accurately to the drawn video area even when scaled 100vw×100vh with object-fit: contain (Fullscreen & Floating PiP!)
  if (phoneCanvas.width > 1 && phoneCanvas.height > 1) {
    const srcAspect = phoneCanvas.width / phoneCanvas.height;
    const boxAspect = w / h;
    if (boxAspect > srcAspect) {
      const drawnW = h * srcAspect;
      left += (w - drawnW) / 2;
      w = drawnW;
    } else {
      const drawnH = w / srcAspect;
      top += (h - drawnH) / 2;
      h = drawnH;
    }
  }
  return {
    nx: Math.max(0, Math.min(1, (e.clientX - left) / Math.max(1, w))),
    ny: Math.max(0, Math.min(1, (e.clientY - top) / Math.max(1, h))),
  };
}
phoneCanvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  phoneScreenWrapEl?.focus({ preventScroll: true });
  if (e.button === 2) {
    wsSend({ type: 'android_key', keycode: 4 });
    return;
  }
  if (e.button === 1) {
    wsSend({ type: 'android_key', keycode: 3 });
    return;
  }
  phoneCanvas.setPointerCapture(e.pointerId);
  phoneDown = true;
  const { nx, ny } = phoneNorm(e);
  spawnRipple(phoneScreenWrapEl, e.clientX, e.clientY);
  wsSend({ type: 'android_touch', action: 0, nx, ny });
});
phoneCanvas.addEventListener('pointermove', (e) => {
  if (!phoneDown) return;
  const { nx, ny } = phoneNorm(e);
  wsSend({ type: 'android_touch', action: 2, nx, ny });
});
function releasePhonePointer(e) {
  if (!phoneDown) return;
  phoneDown = false;
  const { nx, ny } = phoneNorm(e);
  wsSend({ type: 'android_touch', action: 1, nx, ny });
}
phoneCanvas.addEventListener('pointerup', releasePhonePointer);
phoneCanvas.addEventListener('pointercancel', releasePhonePointer);
phoneCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

const ANDROID_SPECIAL_KEYS = {
  Backspace: 67, Escape: 4, Tab: 61, Delete: 112,
  ArrowUp: 19, ArrowDown: 20, ArrowLeft: 21, ArrowRight: 22,
  Home: 122, End: 123, PageUp: 92, PageDown: 93,
};
// Mapped by physical key e.code so Ctrl+A / C / V / X / Z work identically on BOTH Arabic & English PC keyboards!
const ANDROID_CTRL_CODE_MAP = {
  KeyA: 29,
  KeyC: 31,
  KeyV: 50,
  KeyX: 52,
  KeyZ: 54,
};

function isEditableEl(el) {
  if (!el || el.nodeType !== 1) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function handleAndroidKeydown(e, fromPip = false) {
  // Never hijack typing inside NexusHub's own input fields (so Ctrl+A inside #android-text-input selects ONLY that input!)
  if (isEditableEl(e.target)) return;

  const isPhoneFs = document.fullscreenElement === phoneScreenWrapEl || phoneScreenWrapEl?.classList.contains('pseudo-fs');
  const activeOnPhone = fromPip
    || isPhoneFs
    || (activeView === 'phone' && (document.activeElement === phoneScreenWrapEl || phoneWidth > 0));
  if (!activeOnPhone) return;

  // Escape exits pseudo-fullscreen cleanly if active
  if (e.key === 'Escape' && phoneScreenWrapEl?.classList.contains('pseudo-fs')) {
    e.preventDefault();
    exitPhoneFullscreen();
    return;
  }

  // Ctrl+A / Ctrl+C / Ctrl+V / Ctrl+X / Ctrl+Z -> STRICTLY inside Android phone text (NEVER selects NexusHub UI!)
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    const kc = ANDROID_CTRL_CODE_MAP[e.code];
    if (kc) {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'KeyV') {
        // Smart Paste: read PC clipboard directly into Android (fallback to Android Ctrl+V)
        navigator.clipboard?.readText().then((txt) => {
          if (txt) wsSend({ type: 'android_text', text: txt });
          else wsSend({ type: 'android_key', keycode: 50, metaState: 0x3000 });
        }).catch(() => wsSend({ type: 'android_key', keycode: 50, metaState: 0x3000 }));
        return;
      }
      wsSend({ type: 'android_key', keycode: kc, metaState: 0x3000 });
      return;
    }
  }

  // Enter -> Send chat message IMMEDIATELY! (Shift+Enter -> insert newline!)
  if (e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter') {
    e.preventDefault();
    e.stopPropagation();
    if (e.shiftKey) {
      wsSend({ type: 'android_key', keycode: 66, metaState: 0 });
    } else {
      wsSend({ type: 'android_enter' });
    }
    return;
  }

  const special = ANDROID_SPECIAL_KEYS[e.key];
  if (special) {
    if (e.key === 'Escape' && document.fullscreenElement === phoneScreenWrapEl) return; // let browser exit native FS
    e.preventDefault();
    e.stopPropagation();
    wsSend({ type: 'android_key', keycode: special });
    return;
  }

  if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
    e.preventDefault();
    e.stopPropagation();
    wsSend({ type: 'android_text', text: e.key });
  }
}

// Capture-phase listener guarantees Ctrl+A NEVER leaks to browser page selection!
document.addEventListener('keydown', (e) => handleAndroidKeydown(e, false), true);

phoneCanvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const { nx, ny } = phoneNorm(e);
  wsSend({ type: 'android_scroll', nx, ny, hx: -Math.sign(e.deltaX) * 0.25, vy: -Math.sign(e.deltaY) * 0.35 });
}, { passive: false });

// ==================== LIVE PHONE CAMERA ENGINE ====================
const RES_MAP = {
  '720p': { width: 1280, height: 720 },
  '1080p': { width: 1920, height: 1080 },
  '4k': { width: 3840, height: 2160 },
};

function updateCamRoleUi() {
  camRole = isMobileDevice ? 'phone' : 'pc';
  $('cam-pc-panel')?.classList.toggle('hidden', camRole !== 'pc');
  $('cam-phone-panel')?.classList.toggle('hidden', camRole !== 'phone');
  const gradeCard = $('cam-grade-card');
  if (gradeCard) {
    if (camRole === 'pc' && $('cam-pc-left-col')) {
      gradeCard.style.marginTop = '0';
      $('cam-pc-left-col').appendChild(gradeCard);
    } else if ($('cam-phone-panel')?.parentElement) {
      gradeCard.style.marginTop = '16px';
      $('cam-phone-panel').parentElement.appendChild(gradeCard);
    }
  }

  if (camRole === 'phone') {
    const insecure = !isNativeAndroidApp && !window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1';
    $('cam-https-warn')?.classList.toggle('hidden', !insecure);
    if (insecure && connInfo?.httpsUrl && $('btn-switch-https')) {
      $('btn-switch-https').href = `${connInfo.httpsUrl}/?token=${encodeURIComponent(token)}#cam`;
    }
  }
  scheduleSyncNativeCamPreview();
}

let camImage = { brightness: 0, contrast: 100, saturation: 100, vignette: 0 };
const CAM_IMAGE_PRESETS = {
  reset: { brightness: 0, contrast: 100, saturation: 100, vignette: 0 },
  studio: { brightness: 8, contrast: 114, saturation: 112, vignette: 24 },
  cinema: { brightness: -6, contrast: 124, saturation: 108, vignette: 52 },
  sumie: { brightness: 6, contrast: 132, saturation: 0, vignette: 48 },
};

function buildCamCssFilter(img = camImage) {
  const b = Math.max(0.2, Math.min(2.0, 1 + (Number(img.brightness) || 0) / 140));
  const c = Math.max(0, Math.min(2.5, (Number(img.contrast ?? 100)) / 100));
  const s = Math.max(0, Math.min(2.5, (Number(img.saturation ?? 100)) / 100));
  return (b === 1 && c === 1 && s === 1)
    ? ''
    : `brightness(${b.toFixed(3)}) contrast(${c.toFixed(3)}) saturate(${s.toFixed(3)})`;
}

function applyCameraImageVisuals(img = camImage) {
  const filterStr = buildCamCssFilter(img);
  if ($('cam-remote-canvas')) $('cam-remote-canvas').style.filter = filterStr;
  if ($('cam-local-video')) $('cam-local-video').style.filter = filterStr;
  if ($('cam-native-preview-img')) $('cam-native-preview-img').style.filter = filterStr;

  const v = Math.max(0, Math.min(100, Number(img.vignette) || 0));
  for (const vigId of ['cam-remote-vignette', 'cam-local-vignette']) {
    const el = $(vigId);
    if (!el) continue;
    if (v > 0) {
      const inner = Math.max(18, 68 - v * 0.42);
      const alpha = Math.min(0.92, (v / 100) * 0.88);
      el.style.background = `radial-gradient(ellipse at center, rgba(0,0,0,0) ${inner.toFixed(1)}%, rgba(0,0,0,${alpha.toFixed(3)}) 100%)`;
      el.style.opacity = '1';
    } else {
      el.style.opacity = '0';
    }
  }
}

function applyCameraImageUi(img) {
  if (!img) return;
  camImage = {
    brightness: Math.max(-100, Math.min(100, Math.round(Number(img.brightness) || 0))),
    contrast: Math.max(0, Math.min(200, Math.round(Number(img.contrast ?? 100)))),
    saturation: Math.max(0, Math.min(200, Math.round(Number(img.saturation ?? 100)))),
    vignette: Math.max(0, Math.min(100, Math.round(Number(img.vignette) || 0))),
  };

  const setSl = (id, val, min, max, labelText) => {
    const sl = $(id);
    if (sl) {
      sl.value = String(val);
      const pct = ((val - min) / (max - min)) * 100;
      sl.style.setProperty('--pct', `${pct.toFixed(1)}%`);
    }
    const lbl = $(id.replace('cam-sl-', 'cam-val-'));
    if (lbl) lbl.textContent = labelText;
  };
  setSl('cam-sl-brightness', camImage.brightness, -100, 100, camImage.brightness > 0 ? `+${camImage.brightness}` : `${camImage.brightness}`);
  setSl('cam-sl-contrast', camImage.contrast, 0, 200, `${camImage.contrast}%`);
  setSl('cam-sl-saturation', camImage.saturation, 0, 200, `${camImage.saturation}%`);
  setSl('cam-sl-vignette', camImage.vignette, 0, 100, `${camImage.vignette}%`);

  applyCameraImageVisuals(camImage);
}

let camImgSendTimer = null;
function pushCameraImageUpdate(saveNow = false) {
  applyCameraImageUi(camImage);
  if (saveNow) {
    clearTimeout(camImgSendTimer);
    wsSend({ type: 'cam_image_set', image: camImage, save: true });
  } else {
    clearTimeout(camImgSendTimer);
    camImgSendTimer = setTimeout(() => {
      wsSend({ type: 'cam_image_set', image: camImage, save: false });
    }, 35);
  }
}

[
  ['cam-sl-brightness', 'brightness'],
  ['cam-sl-contrast', 'contrast'],
  ['cam-sl-saturation', 'saturation'],
  ['cam-sl-vignette', 'vignette'],
].forEach(([id, key]) => {
  const sl = $(id);
  if (!sl) return;
  sl.addEventListener('input', () => {
    camImage[key] = Number(sl.value);
    pushCameraImageUpdate(false);
  });
  sl.addEventListener('change', () => {
    camImage[key] = Number(sl.value);
    pushCameraImageUpdate(true);
  });
});

qsAll('[data-cam-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const p = CAM_IMAGE_PRESETS[btn.dataset.camPreset];
    if (!p) return;
    haptic(10);
    camImage = { ...p };
    pushCameraImageUpdate(true);
  });
});
$('btn-cam-img-reset')?.addEventListener('click', () => {
  haptic(12);
  camImage = { ...CAM_IMAGE_PRESETS.reset };
  pushCameraImageUpdate(true);
  toast(t('toastCamImgReset'), 'ok');
});
applyCameraImageUi(camImage);

function renderGradedSnapshotFromSource(srcEl, w, h, mirror = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const flt = buildCamCssFilter(camImage);
  if (flt) ctx.filter = flt;
  ctx.save();
  if (mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
  ctx.drawImage(srcEl, 0, 0, w, h);
  ctx.restore();
  ctx.filter = 'none';
  if (camImage.vignette > 0) {
    const rOuter = Math.hypot(w / 2, h / 2);
    const innerFrac = Math.max(0.18, 0.68 - (camImage.vignette / 100) * 0.42);
    const alpha = Math.min(0.92, (camImage.vignette / 100) * 0.88);
    const grad = ctx.createRadialGradient(w / 2, h / 2, rOuter * innerFrac, w / 2, h / 2, rOuter);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${alpha.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  return c.toDataURL('image/jpeg', 0.94);
}

function applyVideoTransform(videoEl, state) {
  const sx = state.mirror ? -1 : 1;
  const rot = Number(state.rotate || 0);
  videoEl.style.transform = `scaleX(${sx}) rotate(${rot}deg)`;
}

function syncPcCamToggleBtn(online) {
  const btn = $('btn-rcam-toggle');
  if (!btn) return;
  btn.className = online ? 'chip-btn danger' : 'chip-btn primary';
  setSlotIcon('btn-rcam-toggle-ico', online ? 'stop' : 'play');
  if ($('btn-rcam-toggle-lbl')) {
    $('btn-rcam-toggle-lbl').textContent = online ? t('camStopBtn') : t('camStartBtn');
  }
}

let lastLocalCamPatchAt = 0;
function updateCameraMetaUi(cam) {
  if (!cam) return;
  lastCam = cam;
  if (cam.image) applyCameraImageUi(cam.image);
  if (!cam.directActive) camHandedOffDirect = false;
  const online = !!cam.online;
  syncPcCamToggleBtn(online);
  $('nav-dot-cam').classList.toggle('on', online || cam.nativeCameraRunning);
  $('cam-status-pill').textContent = online
    ? `LIVE • ${(cam.state?.facing || 'back').toUpperCase()} • ${cam.state?.resolution || '720p'}`
    : t('camOffline');
  $('cam-status-pill').className = online ? 'badge rose' : 'badge';
  if (camRole === 'phone') {
    if ((cam.directActive || nativeCamRunning) && cam.state) {
      if (Date.now() - lastLocalCamPatchAt > 1800) {
        camState = { ...camState, ...cam.state };
      }
    }
    syncPhonePublisherUi();
  }

  if (cam.state && camRole === 'pc') {
    camState = { ...camState, autoRotate: 0, ...cam.state };
    if (camRemoteCanvas) camRemoteCanvas.style.transform = '';
    $('btn-rcam-flash').classList.toggle('active', !!camState.torch);
    $('btn-rcam-mirror').classList.toggle('active', !!camState.mirror);
    if (camState.resolution) $('sel-rcam-res').value = camState.resolution;
    if (camState.fps) $('sel-rcam-fps').value = String(camState.fps);
    if (camState.zoomRange) {
      $('rcam-zoom-wrap').classList.remove('hidden');
      const sl = $('rcam-zoom-slider');
      sl.min = camState.zoomRange.min;
      sl.max = camState.zoomRange.max;
      sl.step = camState.zoomRange.step || 0.1;
      // Never fight the user's cursor/finger while actively dragging the zoom slider!
      if (!rcamZoomDragging && (performance.now() - lastRcamZoomSentAt) > 350) {
        sl.value = camState.zoom || 1;
        $('rcam-zoom-val').textContent = `${Number(camState.zoom || 1).toFixed(1)}x`;
      }
    } else {
      $('rcam-zoom-wrap').classList.add('hidden');
    }
  }

  if (!online && camRole === 'pc') {
    camState.autoRotate = 0;
    if ($('cam-live-badge-txt')) $('cam-live-badge-txt').textContent = t('camOffline').toUpperCase();
    $('cam-live-badge').classList.add('offline');
    $('cam-pc-waiting').classList.remove('hidden');
    try { camH264Decoder?.close(); } catch {}
    camH264Decoder = null;
    camH264ConfigChunk = null;
    camH264NeedKey = true;
    lastCamH264RecvAt = 0;
    lastCamDecodedAt = 0;
    camFreezeRecoveries = 0;
    if (camWatchMode === 'mjpeg' && typeof VideoDecoder !== 'undefined') {
      switchCamWatchMode('h264');
    }
    camRemoteCtx.clearRect(0, 0, camRemoteCanvas.width, camRemoteCanvas.height);
  }

  // Update Windows Virtual Webcam (Discord / Zoom / Meet / Teams / Chrome) status card
  if (cam.vcam) {
    const badge = $('vcam-status-badge');
    const desc = $('vcam-status-desc');
    const btn = $('btn-vcam-install');
    if (cam.vcam.installed) {
      if (cam.vcam.activeConsumer) {
        badge.innerHTML = `<span class="live-dot-pip"></span><span>${escHtml(t('vcamActiveNow'))}</span>`;
        badge.className = 'badge green';
      } else {
        badge.innerHTML = `${sumiIcon('check', 'btn-ico')}<span>${escHtml(cam.vcam.deviceName || 'Knit Camera')}</span>`;
        badge.className = 'badge cyan';
      }
      desc.innerHTML = `${sumiIcon('check', 'inline-ico')}${t('vcamDescReadyHtml')}`;
      if ($('btn-vcam-lbl')) $('btn-vcam-lbl').textContent = t('vcamReinstallBtn');
      setSlotIcon('btn-vcam-ico', 'refresh');
      btn.className = 'chip-btn';
    } else {
      badge.textContent = t('vcamNeedInstall');
      badge.className = 'badge amber';
      desc.innerHTML = `${sumiIcon('warn', 'inline-ico')}${t('vcamDescNeedHtml')}`;
      if ($('btn-vcam-lbl')) $('btn-vcam-lbl').textContent = t('vcamInstallBtn');
      setSlotIcon('btn-vcam-ico', 'kamon');
      btn.className = 'chip-btn primary';
    }
  }
}

$('btn-vcam-install').onclick = async () => {
  try {
    await api('/api/vcam/install', 'POST', {});
    toast(t('toastVcamUac'), 'ok');
  } catch (e) { toast(e.message, 'err'); }
};

// ==================== HARDWARE 30/60FPS LIVE CAMERA PUBLISHER ====================
let vcamPumpActive = false;
let vcamPumpNextTimer = null;
let vcamFpsTimer = null;
let vcamSentCount = 0;
let vcamLastOutW = 0;
let vcamLastOutH = 0;
let camVideoEncoder = null;
let camEncFrameSeq = 0;
let camEncMode = '';
let camRvfcHandle = null;
let camEncInterval = null;
let camTrackReader = null;
let camHandedOffDirect = false;
const vcamCanvas = document.createElement('canvas');
const vcamCtx = vcamCanvas.getContext('2d', { alpha: false });

async function startHardwareH264CamPump(vid) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return false;

  for (let i = 0; i < 40 && (!vid.videoWidth || !vid.videoHeight); i++) {
    await new Promise((r) => setTimeout(r, 50));
  }
  if (!vid.videoWidth || !vid.videoHeight) return false;

  const targetFps = Number(camState.fps) >= 60 ? 60 : 30;
  const maxEdge = camState.resolution === '4k' ? 1920 : camState.resolution === '1080p' ? 1280 : 960;
  const scale = Math.min(1, maxEdge / Math.max(vid.videoWidth, vid.videoHeight));
  const encW = Math.max(320, Math.round(vid.videoWidth * scale) & ~1);
  const encH = Math.max(240, Math.round(vid.videoHeight * scale) & ~1);
  const bitrate = camState.resolution === '4k' ? 5000000 : camState.resolution === '1080p' ? 3200000 : 2000000;

  let chosenCfg = null;
  for (const codec of ['avc1.42001f', 'avc1.42E01E', 'avc1.4D001F']) {
    const cfg = {
      codec,
      width: encW,
      height: encH,
      bitrate,
      framerate: targetFps,
      latencyMode: 'realtime',
      hardwareAcceleration: 'prefer-hardware',
      avc: { format: 'annexb' },
    };
    try {
      const sup = await VideoEncoder.isConfigSupported(cfg);
      if (sup?.supported) { chosenCfg = sup.config || cfg; break; }
    } catch {}
  }
  if (!chosenCfg) return false;

  camEncFrameSeq = 0;
  vcamLastOutW = encW;
  vcamLastOutH = encH;
  camEncMode = 'H.264 HW';

  const enc = new VideoEncoder({
    output: (chunk) => {
      if (!vcamPumpActive || !ws || ws.readyState !== 1) return;
      const pkt = new Uint8Array(2 + chunk.byteLength);
      pkt[0] = 0x05;
      const isKey = chunk.type === 'key';
      pkt[1] = isKey ? 3 : 0;
      chunk.copyTo(pkt.subarray(2));
      try {
        ws.send(pkt);
        vcamSentCount++;
      } catch {}
    },
    error: () => {
      if (vcamPumpActive) {
        stopHardwareH264Only();
        startFastJpegCamPump();
      }
    },
  });
  try {
    enc.configure(chosenCfg);
  } catch {
    try { enc.close(); } catch {}
    return false;
  }
  camVideoEncoder = enc;

  const keyEvery = targetFps;
  const videoTrack = camPubStream?.getVideoTracks?.()[0];

  // Prefer MediaStreamTrackProcessor (pulls raw camera VideoFrames independent of display VSync -> smooth even when screen dims!)
  if (videoTrack && typeof MediaStreamTrackProcessor !== 'undefined') {
    try {
      const processor = new MediaStreamTrackProcessor({ track: videoTrack });
      const reader = processor.readable.getReader();
      camTrackReader = reader;
      (async () => {
        try {
          while (vcamPumpActive && camVideoEncoder === enc && camTrackReader === reader) {
            const { value: frame, done } = await reader.read();
            if (done || !frame) break;
            try {
              if (
                vcamPumpActive
                && camVideoEncoder === enc
                && enc.state === 'configured'
                && ws && ws.readyState === 1
                && ws.bufferedAmount <= 512 * 1024
                && enc.encodeQueueSize <= 2
              ) {
                enc.encode(frame, { keyFrame: (camEncFrameSeq % keyEvery === 0) });
                camEncFrameSeq++;
              }
            } finally {
              frame.close();
            }
          }
        } catch {}
      })();
      return true;
    } catch {}
  }

  const feedFrame = () => {
    if (!vcamPumpActive || !camVideoEncoder || camVideoEncoder.state !== 'configured') return;
    if (!ws || ws.readyState !== 1 || ws.bufferedAmount > 512 * 1024) return;
    if (camVideoEncoder.encodeQueueSize > 2) return;
    if (!vid.videoWidth || !vid.videoHeight) return;
    try {
      const vf = new VideoFrame(vid, { timestamp: Math.round(performance.now() * 1000) });
      camVideoEncoder.encode(vf, { keyFrame: (camEncFrameSeq % keyEvery === 0) });
      vf.close();
      camEncFrameSeq++;
    } catch {}
  };

  if (typeof vid.requestVideoFrameCallback === 'function') {
    const onVidFrame = () => {
      if (!vcamPumpActive || !camVideoEncoder) return;
      feedFrame();
      camRvfcHandle = vid.requestVideoFrameCallback(onVidFrame);
    };
    camRvfcHandle = vid.requestVideoFrameCallback(onVidFrame);
  } else {
    camEncInterval = setInterval(feedFrame, Math.round(1000 / targetFps));
  }
  return true;
}

function stopHardwareH264Only() {
  const vid = $('cam-local-video');
  if (camTrackReader) {
    try { camTrackReader.cancel(); } catch {}
    camTrackReader = null;
  }
  if (camRvfcHandle != null && vid?.cancelVideoFrameCallback) {
    try { vid.cancelVideoFrameCallback(camRvfcHandle); } catch {}
  }
  camRvfcHandle = null;
  if (camEncInterval) { clearInterval(camEncInterval); camEncInterval = null; }
  if (camVideoEncoder) { try { camVideoEncoder.close(); } catch {} camVideoEncoder = null; }
}

function scheduleNextCamFrame(delayMs) {
  if (!vcamPumpActive) return;
  clearTimeout(vcamPumpNextTimer);
  vcamPumpNextTimer = setTimeout(pumpOneJpegFrame, Math.max(4, delayMs));
}

function pumpOneJpegFrame() {
  if (!vcamPumpActive || !camPublishing || !camPubStream) return;
  const tStart = performance.now();
  const targetInterval = Number(camState.fps) >= 60 ? 22 : 33;

  if (!ws || ws.readyState !== 1 || ws.bufferedAmount > 220 * 1024) {
    scheduleNextCamFrame(25);
    return;
  }
  const vid = $('cam-local-video');
  if (!vid.videoWidth || !vid.videoHeight) {
    vid.play?.().catch(() => {});
    scheduleNextCamFrame(60);
    return;
  }

  const maxEdge = camState.resolution === '4k' ? 960 : camState.resolution === '1080p' ? 854 : 640;
  const scale = Math.min(1, maxEdge / Math.max(vid.videoWidth, vid.videoHeight));
  const outW = Math.max(2, Math.round(vid.videoWidth * scale) & ~1);
  const outH = Math.max(2, Math.round(vid.videoHeight * scale) & ~1);
  vcamLastOutW = outW;
  vcamLastOutH = outH;
  if (vcamCanvas.width !== outW || vcamCanvas.height !== outH) {
    vcamCanvas.width = outW;
    vcamCanvas.height = outH;
  }
  vcamCtx.drawImage(vid, 0, 0, outW, outH);

  vcamCanvas.toBlob((blob) => {
    if (!vcamPumpActive) return;
    if (!blob || !ws || ws.readyState !== 1) { scheduleNextCamFrame(33); return; }
    blob.arrayBuffer().then((ab) => {
      if (ws && ws.readyState === 1 && vcamPumpActive) {
        const pkt = new Uint8Array(1 + ab.byteLength);
        pkt[0] = 0x04;
        pkt.set(new Uint8Array(ab), 1);
        ws.send(pkt);
        vcamSentCount++;
      }
    }).catch(() => {}).finally(() => {
      scheduleNextCamFrame(Math.max(4, targetInterval - (performance.now() - tStart)));
    });
  }, 'image/jpeg', 0.60);
}

function startFastJpegCamPump() {
  camEncMode = 'JPEG';
  scheduleNextCamFrame(10);
}

async function startVirtualCamPump() {
  stopVirtualCamPump();
  vcamPumpActive = true;
  vcamSentCount = 0;
  vcamFpsTimer = setInterval(() => {
    if (!vcamPumpActive) return;
    const fps = vcamSentCount;
    vcamSentCount = 0;
    const dims = vcamLastOutW ? ` • ${vcamLastOutW}×${vcamLastOutH}` : '';
    const tag = camEncMode ? ` (${camEncMode})` : '';
    if ($('cam-pub-badge-txt')) $('cam-pub-badge-txt').textContent = `LIVE ${fps} fps${dims}${tag}`;
  }, 1000);

  const vid = $('cam-local-video');
  const hwOk = await startHardwareH264CamPump(vid).catch(() => false);
  if (!hwOk && vcamPumpActive) {
    startFastJpegCamPump();
  }
}

function stopVirtualCamPump() {
  vcamPumpActive = false;
  stopHardwareH264Only();
  clearTimeout(vcamPumpNextTimer);
  clearInterval(vcamFpsTimer);
  vcamPumpNextTimer = null;
  vcamFpsTimer = null;
  try {
    vcamCanvas.width = 1;
    vcamCanvas.height = 1;
  } catch {}
}

// --- Native Android Camera2 Foreground Service & Zero-CPU Hardware TextureView Preview (DroidCam/Iriun Style!) ---
let nativePreviewSyncRaf = 0;
function syncNativeCamPreviewRect() {
  if (!isNativeAndroidApp || !window.KnitNative?.setCameraPreviewRect) return;
  const stage = $('cam-phone-panel')?.querySelector('.cam-stage');
  const scrollBox = $('main-scroll');
  const dimmed = !!$('oled-dim')?.classList.contains('on');
  const wantVisible = nativeCamRunning && activeView === 'cam' && camRole === 'phone' && !document.hidden && !dimmed && !!stage;

  const localVid = $('cam-local-video');
  const showBrowserVid = !!(camPublishing && !nativeCamRunning);
  if (localVid) localVid.style.display = showBrowserVid ? '' : 'none';
  $('cam-pub-placeholder')?.classList.toggle('hidden', !!(nativeCamRunning || camPublishing));

  if (!wantVisible) {
    try { window.KnitNative.setCameraPreviewRect(0, 0, 0, 0, window.devicePixelRatio || 1, !!camState.mirror, Number(camState.rotate) || 0, false); } catch {}
    return;
  }

  const r = stage.getBoundingClientRect();
  const s = scrollBox ? scrollBox.getBoundingClientRect() : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  const visLeft = Math.max(r.left, s.left);
  const visTop = Math.max(r.top, s.top);
  const visRight = Math.min(r.right, s.right);
  const visBottom = Math.min(r.bottom, s.bottom);
  const visW = Math.max(0, visRight - visLeft);
  const visH = Math.max(0, visBottom - visTop);
  const show = visW >= 40 && visH >= 40;
  try {
    window.KnitNative.setCameraPreviewRect(
      visLeft,
      visTop,
      visW,
      visH,
      window.devicePixelRatio || 1,
      !!camState.mirror,
      Number(camState.rotate) || 0,
      show
    );
  } catch {}
}

function scheduleSyncNativeCamPreview() {
  if (!isNativeAndroidApp) return;
  if (nativePreviewSyncRaf) cancelAnimationFrame(nativePreviewSyncRaf);
  nativePreviewSyncRaf = requestAnimationFrame(() => {
    nativePreviewSyncRaf = 0;
    syncNativeCamPreviewRect();
  });
}

if (isNativeAndroidApp) {
  window.addEventListener('resize', scheduleSyncNativeCamPreview, { passive: true });
  $('main-scroll')?.addEventListener('scroll', scheduleSyncNativeCamPreview, { passive: true });
}

window.__onKnitNativeCamStatus = (info) => {
  try {
    const st = typeof info === 'string' ? JSON.parse(info) : info;
    if (!st) return;
    nativeCamRunning = !!st.running;
    camPublishing = nativeCamRunning;
    if (st.facing === 'front' || st.facing === 'back') camState.facing = st.facing;
    if (st.running && $('cam-pub-badge-txt')) {
      const dims = st.width && st.height ? ` • ${st.width}×${st.height}` : '';
      const tag = lang === 'ar' ? 'شاشة مقفولة مدعومة' : 'Screen-Off Ready';
      $('cam-pub-badge-txt').textContent = `LIVE ${st.fps || camState.fps} fps${dims} (${tag})`;
    }
    if (typeof st.maxZoom === 'number' && st.maxZoom > 1.05) {
      camState.zoomRange = { min: 1.0, max: st.maxZoom, step: 0.1 };
      $('pub-zoom-wrap')?.classList.remove('hidden');
      const sl = $('pub-zoom-slider');
      if (sl) { sl.min = '1'; sl.max = String(st.maxZoom.toFixed(1)); sl.step = '0.1'; }
    }
    if (st.error) toast(st.error, 'err');
    syncPhonePublisherUi();
    scheduleSyncNativeCamPreview();
    setTimeout(syncNativeCamPreviewRect, 140);
  } catch {}
};

window.__onKnitNativeCamSnapshot = (b64Jpeg) => {
  if (!b64Jpeg) return;
  const img = new Image();
  img.onload = () => {
    // MainActivity.captureCameraSnapshot() already outputs exact upright aspect ratio + mirror/rotate!
    const dataUrl = renderGradedSnapshotFromSource(img, img.naturalWidth || 720, img.naturalHeight || 1280, false);
    try { window.KnitNative?.savePhotoToGallery?.(dataUrl.split(',')[1]); } catch {}
    saveCameraSnapshotToPc(dataUrl);
  };
  img.src = `data:image/jpeg;base64,${b64Jpeg}`;
};

// --- Phone Publisher ---
async function startPhoneCameraStream() {
  // Native Android Knit APK: ALWAYS use the real Android Camera2 + MediaCodec H.264 Foreground Service!
  // Keeps streaming smoothly at 720p/1080p 30/60fps even when the user locks the phone screen!
  if (isNativeAndroidApp && window.KnitNative.startCamera) {
    stopVirtualCamPump();
    stopPhoneCameraTracksOnly();
    const res = RES_MAP[camState.resolution] || RES_MAP['720p'];
    const cfg = {
      wsUrl: getNativeWsUrl(),
      facing: camState.facing,
      width: res.width,
      height: res.height,
      fps: Number(camState.fps) || 30,
      torch: !!camState.torch,
      mirror: !!camState.mirror,
      rotate: Number(camState.rotate) || 0,
      zoom: Number(camState.zoom) || 1.0,
    };
    nativeCamRunning = true;
    camPublishing = true;
    camHandedOffDirect = false;
    window.KnitNative.startCamera(JSON.stringify(cfg));
    syncPhonePublisherUi();
    syncNativeCamPreviewRect();
    setTimeout(syncNativeCamPreviewRect, 150);
    return;
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    toast(t('toastCamNeedHttps'), 'err');
    return;
  }
  stopPhoneCameraTracksOnly();

  const res = RES_MAP[camState.resolution] || RES_MAP['1080p'];
  const videoConstraint = {
    width: { ideal: res.width },
    height: { ideal: res.height },
    frameRate: { ideal: Number(camState.fps) || 30 },
  };
  if (camState.deviceId) videoConstraint.deviceId = { exact: camState.deviceId };
  else videoConstraint.facingMode = { ideal: camState.facing === 'front' ? 'user' : 'environment' };

  try {
    camPubStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraint, audio: false });
  } catch {
    camPubStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: camState.facing === 'front' ? 'user' : 'environment' },
      audio: false,
    });
  }

  const videoEl = $('cam-local-video');
  videoEl.srcObject = camPubStream;
  applyVideoTransform(videoEl, camState);
  await videoEl.play().catch(() => {});

  const track = camPubStream.getVideoTracks()[0];
  const caps = track.getCapabilities?.() || {};
  camState.torchSupported = !!caps.torch;
  camState.zoomRange = caps.zoom ? { min: caps.zoom.min, max: caps.zoom.max, step: caps.zoom.step || 0.1 } : null;

  try {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    camState.cameras = devs.map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}` }));
    const sel = $('sel-pub-lens');
    sel.innerHTML = `<option value="">${escHtml(t('camAutoLens'))} (${camState.facing === 'front' ? escHtml(t('camFront')) : escHtml(t('camBack'))})</option>` +
      camState.cameras.map((c) => `<option value="${escHtml(c.id)}" ${c.id === camState.deviceId ? 'selected' : ''}>${escHtml(c.label)}</option>`).join('');
  } catch {}

  if (camState.zoomRange) {
    $('pub-zoom-wrap').classList.remove('hidden');
    const sl = $('pub-zoom-slider');
    sl.min = camState.zoomRange.min;
    sl.max = camState.zoomRange.max;
    sl.step = camState.zoomRange.step;
    sl.value = camState.zoom || camState.zoomRange.min;
    $('pub-zoom-val').textContent = `${Number(sl.value).toFixed(1)}x`;
  } else {
    $('pub-zoom-wrap').classList.add('hidden');
  }

  await applyPhoneTorch(camState.torch);
  try { camWakeLock = await navigator.wakeLock?.request('screen'); } catch {}

  camHandedOffDirect = false;
  camPublishing = true;
  syncPhonePublisherUi();
  announceCamPublisher();
  startVirtualCamPump();
}

function stopPhoneCameraTracksOnly() {
  if (camPubStream) {
    camPubStream.getTracks().forEach((tr) => tr.stop());
    camPubStream = null;
  }
}

function stopPhoneCameraBroadcast() {
  camPublishing = false;
  camHandedOffDirect = false;
  if (nativeCamRunning) {
    nativeCamRunning = false;
    try { window.KnitNative?.stopCamera?.(); } catch {}
    if ($('cam-local-video')) $('cam-local-video').style.display = '';
    syncNativeCamPreviewRect();
  }
  stopVirtualCamPump();
  stopPhoneCameraTracksOnly();
  $('cam-local-video').srcObject = null;
  $('ring-light').classList.remove('on');
  try { camWakeLock?.release(); } catch {}
  camWakeLock = null;
  wsSend({ type: 'cam_publish_stop' });
  api('/api/android/direct-cam/stop', 'POST', {}).catch(() => {});
  syncPhonePublisherUi();
}

// Seamless Screen-Off / Power-Button Auto-Handoff:
// In Knit Native Android APK, the Foreground Camera2 Service ALREADY keeps streaming smoothly with screen OFF!
// In Chrome/Brave browser fallback, immediately hand off to Direct Hardware Camera2 engine!
function triggerDirectCameraHandoff() {
  if (nativeCamRunning || isNativeAndroidApp) return;
  if (!camPublishing || camHandedOffDirect) return;
  camHandedOffDirect = true;
  camPublishing = false;
  const snapState = { ...camState };
  stopVirtualCamPump();
  stopPhoneCameraTracksOnly();
  try { $('cam-local-video').srcObject = null; } catch {}
  try { wsSend({ type: 'cam_handoff_direct', state: snapState }); } catch {}
  try {
    fetch('/api/android/direct-cam/handoff', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', 'X-Nexus-Token': token },
      body: JSON.stringify(snapState),
    }).catch(() => {});
  } catch {}
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && camPublishing) {
    triggerDirectCameraHandoff();
  } else if (!document.hidden && camPublishing && !camWakeLock) {
    navigator.wakeLock?.request('screen').then((wl) => { camWakeLock = wl; }).catch(() => {});
  } else if (!document.hidden && camHandedOffDirect) {
    syncPhonePublisherUi();
  }
});
window.addEventListener('pagehide', () => {
  if (camPublishing) triggerDirectCameraHandoff();
});

function syncPhonePublisherUi() {
  if (!$('btn-pub-toggle')) return;
  const directActive = !!(lastCam?.directActive || camHandedOffDirect);
  const live = camPublishing || directActive;
  if ($('btn-pub-lbl')) $('btn-pub-lbl').textContent = live ? t('camStop') : t('camStart');
  setSlotIcon('btn-pub-ico', live ? 'stop' : 'play');
  $('btn-pub-toggle').className = live ? 'chip-btn danger' : 'chip-btn primary';
  if ($('cam-pub-badge-txt')) {
    $('cam-pub-badge-txt').textContent = directActive
      ? (lang === 'ar' ? `لايف هاردوير ${camState.resolution.toUpperCase()} (شاشة مقفولة مدعومة)` : `LIVE HW ${camState.resolution.toUpperCase()} (Screen-Off Ready)`)
      : camPublishing
        ? `LIVE ${camState.resolution.toUpperCase()}`
        : t('camStandby');
  }
  $('cam-pub-badge').classList.toggle('offline', !live);
  $('cam-pub-placeholder')?.classList.toggle('hidden', live);
  const localVidEl = $('cam-local-video');
  if (localVidEl) localVidEl.style.display = (live && !nativeCamRunning && !directActive) ? '' : 'none';
  $('btn-pub-flash').classList.toggle('active', !!camState.torch);
  $('btn-pub-mirror').classList.toggle('active', !!camState.mirror);
  $('sel-pub-res').value = camState.resolution;
  $('sel-pub-fps').value = String(camState.fps);
  applyVideoTransform($('cam-local-video'), camState);
  scheduleSyncNativeCamPreview();
}

function announceCamPublisher() {
  wsSend({ type: 'cam_publish_start', state: camState });
}

async function applyPhoneTorch(on) {
  camState.torch = !!on;
  if (nativeCamRunning && window.KnitNative?.setCameraTorch) {
    if (camState.facing === 'front') $('ring-light').classList.toggle('on', camState.torch);
    else { $('ring-light').classList.remove('on'); try { window.KnitNative.setCameraTorch(camState.torch); } catch {} }
    syncPhonePublisherUi();
    wsSend({ type: 'cam_publish_state', state: camState });
    return;
  }
  const track = camPubStream?.getVideoTracks?.()[0];
  if (camState.facing === 'front') {
    $('ring-light').classList.toggle('on', camState.torch);
  } else {
    $('ring-light').classList.remove('on');
    if (track && camState.torchSupported) {
      try { await track.applyConstraints({ advanced: [{ torch: camState.torch }] }); } catch {}
    }
  }
  syncPhonePublisherUi();
  wsSend({ type: 'cam_publish_state', state: camState });
}

function flushRcamZoom() {
  rcamZoomTimer = null;
  if (rcamZoomPendingVal === null) return;
  const z = rcamZoomPendingVal;
  rcamZoomPendingVal = null;
  lastRcamZoomSentAt = performance.now();
  wsSend({ type: 'cam_remote_ctrl', patch: { zoom: z } });
}

function sendRcamZoomSmooth(val) {
  const z = Number(val) || 1;
  $('rcam-zoom-val').textContent = `${z.toFixed(1)}x`;
  rcamZoomPendingVal = z;
  const elapsed = performance.now() - lastRcamZoomSentAt;
  if (elapsed >= 40) {
    if (rcamZoomTimer) { clearTimeout(rcamZoomTimer); rcamZoomTimer = null; }
    flushRcamZoom();
  } else if (!rcamZoomTimer) {
    rcamZoomTimer = setTimeout(flushRcamZoom, 40 - elapsed);
  }
}

async function applyPhoneZoom(val) {
  const z = Number(val) || 1;
  camState.zoom = z;
  lastLocalCamPatchAt = Date.now();
  $('pub-zoom-val').textContent = `${z.toFixed(1)}x`;
  if (nativeCamRunning && window.KnitNative?.setCameraZoom) {
    // Direct zero-IPC frame-paced zoom in KnitCameraService (0ms freeze!) — service sends debounced state itself!
    try { window.KnitNative.setCameraZoom(z); } catch {}
    return;
  }
  const track = camPubStream?.getVideoTracks?.()[0];
  if (track && camState.zoomRange) {
    browserZoomQueued = z;
    if (!browserZoomApplying) {
      browserZoomApplying = true;
      try {
        while (browserZoomQueued !== null) {
          const nextZ = browserZoomQueued;
          browserZoomQueued = null;
          try { await track.applyConstraints({ advanced: [{ zoom: nextZ }] }); } catch {}
        }
      } finally {
        browserZoomApplying = false;
      }
    }
  }
  wsSend({ type: 'cam_publish_state', state: camState });
}

async function applyRemoteCameraPatch(patch) {
  if (patch?.stop) {
    stopPhoneCameraBroadcast();
    return;
  }
  let needRestart = false;
  if (patch.facing && patch.facing !== camState.facing) {
    camState.facing = patch.facing;
    camState.deviceId = '';
    camState.torch = false;
    needRestart = true;
  }
  if (patch.resolution && patch.resolution !== camState.resolution) {
    camState.resolution = patch.resolution;
    needRestart = true;
  }
  if (patch.fps && Number(patch.fps) !== Number(camState.fps)) {
    camState.fps = Number(patch.fps);
    needRestart = true;
  }
  if (typeof patch.mirror === 'boolean') camState.mirror = patch.mirror;
  if (typeof patch.rotate === 'number') camState.rotate = patch.rotate % 360;

  if (needRestart) {
    await startPhoneCameraStream();
  } else {
    if (typeof patch.torch === 'boolean') await applyPhoneTorch(patch.torch);
    if (typeof patch.zoom === 'number') await applyPhoneZoom(patch.zoom);
    syncPhonePublisherUi();
    wsSend({ type: 'cam_publish_state', state: camState });
  }

  if (patch.snapshot && nativeCamRunning && window.KnitNative?.captureCameraSnapshot) {
    try { window.KnitNative.captureCameraSnapshot(); } catch {}
    return;
  }
  if (patch.snapshot && camPubStream) {
    const v = $('cam-local-video');
    const dataUrl = renderGradedSnapshotFromSource(v, v.videoWidth || 1920, v.videoHeight || 1080, !!camState.mirror);
    wsSend({ type: 'cam_snapshot_data', dataUrl });
  }
}

async function createOfferForViewer() {}
function closePublisherPeer() {}
async function handleCamRtcSignal() {}

// Phone Publisher Controls
$('btn-pub-toggle').onclick = () => {
  haptic(18);
  if (camPublishing || lastCam?.directActive || camHandedOffDirect) stopPhoneCameraBroadcast();
  else startPhoneCameraStream().catch((e) => toast(e.message, 'err'));
};
function applyPhoneLiveCameraPatch(patchObj) {
  lastLocalCamPatchAt = Date.now();
  if (isNativeAndroidApp && nativeCamRunning) {
    if (window.KnitNative?.patchCamera) {
      window.KnitNative.patchCamera(JSON.stringify(patchObj));
      syncPhonePublisherUi();
      return true;
    }
    // Compatibility path for older Knit APKs without patchCamera(): route via the exact same
    // live cam_remote_ctrl WS channel PC uses so KnitCameraService switches lenses WITHOUT closing/restarting WS!
    if (ws && ws.readyState === 1 && lastCam?.online) {
      wsSend({ type: 'cam_remote_ctrl', patch: patchObj });
      syncPhonePublisherUi();
      return true;
    }
  }
  return false;
}

$('btn-pub-flip').onclick = () => {
  haptic(14);
  camState.facing = camState.facing === 'back' ? 'front' : 'back';
  camState.deviceId = '';
  camState.torch = false;
  if (applyPhoneLiveCameraPatch({ facing: camState.facing, torch: false, zoom: 1.0 })) return;
  if (camPublishing) startPhoneCameraStream();
  else syncPhonePublisherUi();
};
$('btn-pub-flash').onclick = () => { haptic(14); applyPhoneTorch(!camState.torch); };
$('btn-pub-mirror').onclick = () => {
  haptic(12);
  camState.mirror = !camState.mirror;
  lastLocalCamPatchAt = Date.now();
  syncPhonePublisherUi();
  if (nativeCamRunning && window.KnitNative?.setCameraTransform) {
    try { window.KnitNative.setCameraTransform(!!camState.mirror, Number(camState.rotate) || 0); } catch {}
  }
  wsSend({ type: 'cam_publish_state', state: camState });
};
$('btn-pub-rotate').onclick = () => {
  haptic(12);
  camState.rotate = (Number(camState.rotate || 0) + 90) % 360;
  lastLocalCamPatchAt = Date.now();
  syncPhonePublisherUi();
  if (nativeCamRunning && window.KnitNative?.setCameraTransform) {
    try { window.KnitNative.setCameraTransform(!!camState.mirror, Number(camState.rotate) || 0); } catch {}
  }
  wsSend({ type: 'cam_publish_state', state: camState });
};
$('sel-pub-res').onchange = (e) => {
  camState.resolution = e.target.value;
  if (applyPhoneLiveCameraPatch({ resolution: camState.resolution })) return;
  if (camPublishing) startPhoneCameraStream();
};
$('sel-pub-fps').onchange = (e) => {
  camState.fps = Number(e.target.value);
  if (applyPhoneLiveCameraPatch({ fps: camState.fps })) return;
  if (camPublishing) startPhoneCameraStream();
};
$('sel-pub-lens').onchange = (e) => { camState.deviceId = e.target.value; if (camPublishing) startPhoneCameraStream(); };
const pubZoomEl = $('pub-zoom-slider');
if (pubZoomEl) {
  pubZoomEl.addEventListener('pointerdown', () => { pubZoomDragging = true; });
  pubZoomEl.addEventListener('pointerup', () => { pubZoomDragging = false; });
  pubZoomEl.addEventListener('pointercancel', () => { pubZoomDragging = false; });
  pubZoomEl.addEventListener('change', () => { pubZoomDragging = false; });
  pubZoomEl.oninput = (e) => applyPhoneZoom(e.target.value);
}
$('btn-pub-snap')?.addEventListener('click', () => {
  haptic(16);
  if (nativeCamRunning && window.KnitNative?.captureCameraSnapshot) {
    toast(t('toastSnapCapturing'));
    try { window.KnitNative.captureCameraSnapshot(); } catch {}
    return;
  }
  const v = $('cam-local-video');
  if (camPubStream && v && v.videoWidth > 10 && v.videoHeight > 10) {
    toast(t('toastSnapCapturing'));
    const dataUrl = renderGradedSnapshotFromSource(v, v.videoWidth, v.videoHeight, !!camState.mirror);
    // Save locally on Phone Downloads / Gallery AND sync copy to PC Pictures\NexusHub
    try {
      const a = document.createElement('a');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      a.href = dataUrl;
      a.download = `Knit_Cam_${stamp}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {}
    saveCameraSnapshotToPc(dataUrl);
    return;
  }
  toast(lang === 'ar' ? 'شغّل الكاميرا الأول عشان تصور لقطة' : 'Start camera first to capture a snapshot', 'err');
});
$('btn-pub-dim').onclick = () => { $('oled-dim').classList.add('on'); syncNativeCamPreviewRect(); };
$('oled-dim').ondblclick = () => { $('oled-dim').classList.remove('on'); syncNativeCamPreviewRect(); };

// PC Viewer Remote Controls (sends commands straight to Phone!)
$('btn-rcam-flip').onclick = () => {
  wsSend({ type: 'cam_remote_ctrl', patch: { facing: camState.facing === 'back' ? 'front' : 'back' } });
  toast(t('toastSwitchingLens'));
};
$('btn-rcam-flash').onclick = () => wsSend({ type: 'cam_remote_ctrl', patch: { torch: !camState.torch } });
$('btn-rcam-mirror').onclick = () => {
  const next = !camState.mirror;
  camState.mirror = next;
  $('btn-rcam-mirror').classList.toggle('active', next);
  wsSend({ type: 'cam_remote_ctrl', patch: { mirror: next } });
};
$('btn-rcam-rotate').onclick = () => {
  const next = (Number(camState.rotate || 0) + 90) % 360;
  camState.rotate = next;
  wsSend({ type: 'cam_remote_ctrl', patch: { rotate: next } });
};
$('sel-rcam-res').onchange = (e) => wsSend({ type: 'cam_remote_ctrl', patch: { resolution: e.target.value } });
$('sel-rcam-fps').onchange = (e) => wsSend({ type: 'cam_remote_ctrl', patch: { fps: Number(e.target.value) } });
const rcamZoomEl = $('rcam-zoom-slider');
if (rcamZoomEl) {
  rcamZoomEl.addEventListener('pointerdown', () => { rcamZoomDragging = true; });
  rcamZoomEl.addEventListener('pointerup', () => { rcamZoomDragging = false; flushRcamZoom(); });
  rcamZoomEl.addEventListener('pointercancel', () => { rcamZoomDragging = false; });
  rcamZoomEl.addEventListener('change', (e) => { rcamZoomDragging = false; sendRcamZoomSmooth(e.target.value); });
  rcamZoomEl.oninput = (e) => sendRcamZoomSmooth(e.target.value);
}
$('btn-rcam-snap').onclick = () => {
  if (camRemoteCanvas?.width > 10 && camRemoteCanvas?.height > 10) {
    toast(t('toastSnapCapturing'));
    // camRemoteCanvas is already drawn upright and mirrored -> pass mirror=false!
    const dataUrl = renderGradedSnapshotFromSource(camRemoteCanvas, camRemoteCanvas.width, camRemoteCanvas.height, false);
    saveCameraSnapshotToPc(dataUrl);
    return;
  }
  wsSend({ type: 'cam_remote_ctrl', patch: { snapshot: true } });
  toast(t('toastSnapCapturing'));
};
$('btn-rcam-popout').onclick = () => {
  window.open(`/cam-view?token=${encodeURIComponent(token)}`, 'NexusCamFeed', 'width=1280,height=720');
};
$('btn-rcam-obs').onclick = async () => {
  const obsUrl = `http://127.0.0.1:${connInfo?.httpPort || 7777}/cam-view?token=${encodeURIComponent(token)}`;
  await navigator.clipboard?.writeText(obsUrl).catch(() => {});
  toast(t('toastObsCopied'), 'ok');
};
$('btn-rcam-toggle')?.addEventListener('click', async () => {
  haptic(18);
  if (lastCam?.online) {
    wsSend({ type: 'cam_remote_ctrl', patch: { stop: true } });
    await api('/api/android/direct-cam/stop', 'POST', {}).catch(() => {});
    await api('/api/android/camera/stop', 'POST', {}).catch(() => {});
    try {
      if (camRemoteCanvas && camRemoteCtx) {
        camRemoteCtx.fillStyle = '#0b0908';
        camRemoteCtx.fillRect(0, 0, camRemoteCanvas.width || 1, camRemoteCanvas.height || 1);
      }
      $('cam-pc-waiting')?.classList.remove('hidden');
      $('cam-live-badge')?.classList.add('offline');
      if ($('cam-live-badge-txt')) $('cam-live-badge-txt').textContent = 'OFFLINE';
    } catch {}
    syncPcCamToggleBtn(false);
    toast(t('toastDcamStopped'), 'ok');
  } else {
    startCamWatchPc();
    wsSend({
      type: 'cam_remote_start',
      config: {
        facing: camState.facing || 'back',
        resolution: $('sel-rcam-res')?.value || camState.resolution || '720p',
        fps: Number($('sel-rcam-fps')?.value || camState.fps) || 30,
        mirror: !!camState.mirror,
        rotate: Number(camState.rotate) || 0,
      },
    });
  }
});

async function saveCameraSnapshotToPc(dataUrl) {
  try {
    const r = await api('/api/camera/save-snapshot', 'POST', { dataUrl });
    const where = r?.dir || r?.filePath || 'Pictures/Knit';
    toast(lang === 'ar' ? `تم حفظ الصورة في: ${where}` : `Saved to: ${where}`, 'ok');
  } catch (e) { toast(e.message, 'err'); }
}

$('btn-cam-usb-reverse').onclick = async () => {
  try {
    const r = await api('/api/android/usb-reverse', 'POST', {});
    toast(
      lang === 'ar'
        ? `USB فائق السرعة جاهز! افتح ${r.url} على الموبايل`
        : `USB Zero-Lag Ready! Open ${r.url} on Phone`,
      'ok'
    );
  } catch (e) { toast(e.message, 'err'); }
};

if ($('btn-dcam-start')) {
  $('btn-dcam-start').onclick = async () => {
    try {
      toast(t('toastDcamStarting'));
      startCamWatchPc();
      await api('/api/android/direct-cam/start', 'POST', {
        facing: $('sel-ncam-facing')?.value || 'back',
        size: $('sel-ncam-size')?.value || '1280x720',
        fps: Number($('sel-rcam-fps')?.value) || 30,
        torch: !!$('chk-ncam-torch')?.checked,
        mirror: !!$('chk-ncam-mirror')?.checked,
      });
    } catch (e) { toast(e.message, 'err'); }
  };
}
if ($('btn-dcam-stop')) {
  $('btn-dcam-stop').onclick = async () => {
    await api('/api/android/direct-cam/stop', 'POST', {}).catch(() => {});
    await api('/api/android/camera/stop', 'POST', {}).catch(() => {});
    toast(t('toastDcamStopped'));
  };
}
if ($('btn-ncam-start')) {
  $('btn-ncam-start').onclick = async () => {
    try {
      await api('/api/android/camera/start', 'POST', {
        facing: $('sel-ncam-facing')?.value || 'back',
        size: $('sel-ncam-size')?.value || '1280x720',
        fps: 30,
        torch: !!$('chk-ncam-torch')?.checked,
        mirror: !!$('chk-ncam-mirror')?.checked,
      });
    } catch (e) { toast(e.message, 'err'); }
  };
}
if ($('btn-ncam-stop')) {
  $('btn-ncam-stop').onclick = async () => {
    await api('/api/android/camera/stop', 'POST', {}).catch(() => {});
    toast(t('toastDcamStopped'));
  };
}

// ==================== SETTINGS & TUNNEL ====================
function applyConnectionInfo(info) {
  if (!info) return;
  connInfo = info;
  const mainUrl = info.primaryPhoneUrl || info.httpsUrl || info.httpUrl;
  if (isNativeAndroidApp && $('btn-switch-pc')) {
    $('btn-switch-pc').classList.remove('hidden');
    if ($('switch-pc-lbl')) $('switch-pc-lbl').textContent = info.hostname || 'PC';
  }
  if ($('cam-wifi-url')) setSecretIpField($('cam-wifi-url'), mainUrl);
  if ($('sec-pin-reveal') && info.pin) {
    setSecretIpField($('sec-pin-reveal'), String(info.pin), '••••••');
  }
  if ($('sec-card')) {
    $('sec-card').classList.toggle('hidden', isMobileDevice);
  }

  applyTunnelUi(info.tunnel);
}

$('btn-sec-set-pin')?.addEventListener('click', async () => {
  const newPin = String($('inp-sec-new-pin')?.value || '').trim();
  if (!/^\d{6,8}$/.test(newPin)) {
    toast(lang === 'ar' ? 'أدخل رمز PIN قوي مكون من 6 إلى 8 أرقام' : 'Enter a strong 6 to 8 digit numeric PIN', 'err');
    return;
  }
  try {
    const r = await api('/api/settings', 'POST', { pin: newPin });
    if (r?.connection) applyConnectionInfo(r.connection);
    if ($('inp-sec-new-pin')) $('inp-sec-new-pin').value = '';
    toast(t('toastPinUpdated'), 'ok');
  } catch (e) { toast(e.message, 'err'); }
});

$('btn-sec-rotate-tok')?.addEventListener('click', async () => {
  try {
    const r = await api('/api/settings', 'POST', { regenerateToken: true });
    if (r?.connection?.token) {
      token = r.connection.token;
      localStorage.setItem('nexus_token', token);
    }
    if (r?.connection) applyConnectionInfo(r.connection);
    toast(t('toastTokenRotated'), 'ok');
  } catch (e) { toast(e.message, 'err'); }
});

$('btn-switch-pc')?.addEventListener('click', () => {
  haptic(12);
  if (isNativeAndroidApp && window.KnitNative?.openPcSelector) {
    try { window.KnitNative.openPcSelector(); } catch {}
  }
});

function applyTunnelUi(tun) {
  if (!tun) return;
  if (connInfo) connInfo.tunnel = tun;
  const running = tun.status === 'running' && tun.publicUrl;
  const statusTxt = running
    ? t('tunnelRunning')
    : tun.status === 'starting'
      ? t('tunnelStarting')
      : t('tunnelStopped');
  $('tunnel-status-badge').textContent = statusTxt;
  $('tunnel-status-badge').className = running ? 'badge green' : tun.status === 'starting' ? 'badge amber' : 'badge';
  $('btn-tunnel-start').classList.toggle('hidden', running);
  $('btn-tunnel-stop').classList.toggle('hidden', !running);
  $('btn-copy-tunnel').classList.toggle('hidden', !running);
  $('btn-open-tunnel')?.classList.toggle('hidden', !running);
  $('tunnel-url-text').classList.toggle('hidden', !running);

  if (running) {
    setSecretIpField($('tunnel-url-text'), tun.publicUrl, 'https://••••••••••••.trycloudflare.com');
  }
  if (tun.tailscaleUrl) {
    $('tailscale-info').innerHTML = `${sumiIcon('check', 'inline-ico')}Tailscale: <code class="ip-inline-secret" dir="ltr" data-raw-val="${escHtml(tun.tailscaleUrl)}" data-masked-val="${escHtml(maskIpInText(tun.tailscaleUrl))}" data-revealed="0">${escHtml(maskIpInText(tun.tailscaleUrl))}</code>`;
  }
  // Auto-sync live Internet Tunnel URL & token into native Knit Android storage for 1-tap outside-home access!
  if (isNativeAndroidApp && window.KnitNative?.saveRemoteTunnel) {
    try {
      window.KnitNative.saveRemoteTunnel(
        running ? String(tun.publicUrl || '') : '',
        String(connInfo?.token || token || ''),
        String(connInfo?.hostname || ''),
        String(tun.tailscaleUrl || '')
      );
    } catch {}
  }
}

$('btn-tunnel-start').onclick = async () => {
  try {
    toast(t('toastTunnelStart'));
    const st = await api('/api/tunnel/start', 'POST', {});
    applyTunnelUi(st);
    if (st.publicUrl) toast(t('toastTunnelLive'), 'ok');
    else toast(st.error || 'Could not start tunnel', 'err');
  } catch (e) { toast(e.message, 'err'); }
};
$('btn-tunnel-stop').onclick = async () => {
  const st = await api('/api/tunnel/stop', 'POST', {});
  applyTunnelUi(st);
  toast(t('toastTunnelStop'));
};
function getTunnelFullUrl() {
  const raw = ($('tunnel-url-text')?.dataset.rawVal || $('tunnel-url-text')?.textContent || '').trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return '';
  return `${raw.replace(/\/+$/, '')}/?token=${encodeURIComponent(connInfo?.token || token)}`;
}
$('btn-copy-tunnel').onclick = async () => {
  const fullUrl = getTunnelFullUrl();
  if (!fullUrl) return;
  if (isNativeAndroidApp && window.KnitNative?.setClipboardText) {
    try { window.KnitNative.setClipboardText(fullUrl); } catch {}
  }
  await navigator.clipboard?.writeText(fullUrl).catch(() => {});
  toast(t('toastCopiedUrl'), 'ok');
};
$('btn-open-tunnel')?.addEventListener('click', () => {
  haptic(12);
  const fullUrl = getTunnelFullUrl();
  if (!fullUrl) return;
  if (isNativeAndroidApp && window.KnitNative?.openExternalUrl) {
    try {
      window.KnitNative.openExternalUrl(fullUrl);
      toast(t('toastOpenedUrl'), 'ok');
      return;
    } catch {}
  }
  window.open(fullUrl, '_blank', 'noopener,noreferrer');
  toast(t('toastOpenedUrl'), 'ok');
});

// ==================== APP INFO SMART SOCIAL DEEP LINKS ====================
const SOCIAL_LINKS = {
  instagram: {
    web: 'https://www.instagram.com/ammarwael.ai/',
    android: 'intent://instagram.com/_u/ammarwael.ai/#Intent;package=com.instagram.android;scheme=https;S.browser_fallback_url=https%3A%2F%2Fwww.instagram.com%2Fammarwael.ai%2F;end',
    ios: 'instagram://user?username=ammarwael.ai',
  },
  reddit: {
    web: 'https://www.reddit.com/user/ammarwaell19/',
    android: 'intent://www.reddit.com/user/ammarwaell19/#Intent;package=com.reddit.frontpage;scheme=https;S.browser_fallback_url=https%3A%2F%2Fwww.reddit.com%2Fuser%2Fammarwaell19%2F;end',
    ios: 'reddit://www.reddit.com/user/ammarwaell19',
  },
  facebook: {
    web: 'https://www.facebook.com/ammarwaelai',
    android: 'intent://www.facebook.com/ammarwaelai#Intent;package=com.facebook.katana;scheme=https;S.browser_fallback_url=https%3A%2F%2Fwww.facebook.com%2Fammarwaelai;end',
    ios: 'fb://facewebmodal/f?href=https%3A%2F%2Fwww.facebook.com%2Fammarwaelai',
  },
  github: {
    web: 'https://github.com/ammarwaelai/Knit-App',
    android: 'intent://github.com/ammarwaelai/Knit-App#Intent;package=com.github.android;scheme=https;S.browser_fallback_url=https%3A%2F%2Fgithub.com%2Fammarwaelai%2FKnit-App;end',
    ios: 'https://github.com/ammarwaelai/Knit-App',
  },
  linkedin: {
    web: 'https://www.linkedin.com/in/ammarwael19/',
    android: 'intent://www.linkedin.com/in/ammarwael19/#Intent;package=com.linkedin.android;scheme=https;S.browser_fallback_url=https%3A%2F%2Fwww.linkedin.com%2Fin%2Fammarwael19%2F;end',
    ios: 'linkedin://in/ammarwael19',
  },
};

function openSocialTarget(key) {
  const target = SOCIAL_LINKS[key];
  if (!target) return;
  haptic(12);
  if (isNativeAndroidApp && window.KnitNative.openExternalUrl) {
    try { window.KnitNative.openExternalUrl(target.web); return; } catch {}
  }
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) {
    // Opens native Android app directly (Instagram / Reddit / Facebook) with automatic web fallback if not installed!
    window.location.href = target.android;
    return;
  }
  if (/iPhone|iPad|iPod/i.test(ua)) {
    const startTs = Date.now();
    window.location.href = target.ios;
    setTimeout(() => {
      if (!document.hidden && Date.now() - startTs < 1500) {
        window.open(target.web, '_blank', 'noopener,noreferrer');
      }
    }, 700);
    return;
  }
  // Desktop PC: open normal web profile in a new tab
  window.open(target.web, '_blank', 'noopener,noreferrer');
}

qsAll('[data-social]').forEach((btn) => {
  btn.addEventListener('click', () => openSocialTarget(btn.dataset.social));
});

// ==================== BOOT ====================
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
applyDarkMode();
applyShowAntigravity();
applyLang();
applyEco();
updateCamRoleUi();
const initHash = location.hash.replace('#', '');
if (['hub', 'pc', 'phone', 'cam', 'files', 'ag', 'connect', 'about'].includes(initHash)) switchView(initHash);
initAuth();
