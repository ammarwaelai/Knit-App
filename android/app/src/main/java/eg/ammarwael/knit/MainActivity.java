package eg.ammarwael.knit;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentCallbacks2;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.UriPermission;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Matrix;
import android.graphics.Outline;
import android.graphics.RectF;
import android.graphics.SurfaceTexture;
import android.media.MediaScannerConnection;
import android.media.projection.MediaProjectionManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.net.http.SslError;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.view.Surface;
import android.view.TextureView;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Knit — Native Android Companion App.
 * - Auto-Keep-Screen-Awake (FLAG_KEEP_SCREEN_ON)
 * - Smart Multi-PC LAN Auto-Discovery & PC Device Selector (UDP 7779)
 * - Native Landscape Auto-Rotation for PC Remote Fullscreen
 * - True Background Screen-Off Hardware Camera2 Foreground Service
 * - Zero-USB MediaProjection Screen Mirror + Optional Accessibility Touch Control
 */
public final class MainActivity extends Activity implements KnitCameraService.UiCallback {
    private static final String PREFS = "knit_prefs";
    private static final String KEY_LAST_IP = "last_pc_ip";
    private static final String KEY_LAST_PORT = "last_pc_http_port";
    private static final String KEY_TUNNEL_URL = "last_tunnel_url";
    private static final String KEY_TUNNEL_TOKEN = "last_tunnel_token";
    private static final String KEY_TUNNEL_HOST = "last_tunnel_pc_host";
    private static final String KEY_TAILSCALE_URL = "last_tailscale_url";
    private static final String KEY_SELECTOR_LANG = "selector_lang";
    private static final String KEY_LAST_WEB_URL = "last_active_web_url";
    private static final String KEY_LAST_CERT = "last_active_cert_sha256";
    private static final String KEY_FT_DEST_PRESET = "ft_dest_preset";
    private static final String KEY_FT_DEST_TREE_URI = "ft_dest_tree_uri";
    private static final String KEY_FT_DEST_TREE_LABEL = "ft_dest_tree_label";
    private static final int REQ_PERMS = 5001;
    private static final int REQ_MEDIA_PROJECTION = 5002;
    private static final int REQ_MEDIA_PROJECTION_SHOT = 5003;
    private static final int REQ_AUDIO_FOR_MIRROR = 5004;
    private static final int REQ_PICK_FILES = 5005;
    private static final int REQ_PICK_DEST_FOLDER = 5006;
    private static final int REQ_WEB_FILE_CHOOSER = 5007;
    private static final int REQ_PICK_FILES_STAGE = 5008;
    private static final int REQ_STORAGE_FOR_DOWNLOAD = 5009;
    private static final int REQ_PICK_UPLOAD_FOLDER = 5010;

    public static volatile boolean isActivityVisible = false;
    private static volatile MainActivity activeActivity = null;

    public static void requestShotFromBackground(String reqId) {
        MainActivity act = activeActivity;
        if (act != null && reqId != null && !reqId.isEmpty()) {
            act.runOnUiThread(() -> act.triggerScreenShotRequest(reqId));
        }
    }

    public static void exitAppCompletely() {
        MainActivity act = activeActivity;
        if (act == null) return;
        act.runOnUiThread(() -> {
            try {
                act.connectedToPc = false;
                act.instantResumeRetries = 0;
                act.instantResumeUrl = "";
                act.uiHandler.removeCallbacksAndMessages(null);
                act.detachPreviewView(true);
                if (act.discoverer != null) act.discoverer.stop();
                if (act.webView != null) {
                    act.webView.stopLoading();
                    act.webView.loadUrl("about:blank");
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    act.finishAndRemoveTask();
                } else {
                    act.finish();
                }
            } catch (Exception ignored) {}
        });
    }

    private final Handler uiHandler = new Handler(Looper.getMainLooper());
    private FrameLayout rootLayout;
    private WebView webView;
    private TextureView camPreviewView;
    private Surface camPreviewSurface;
    private boolean camPreviewWanted = false;
    private int camVideoW = 1280;
    private int camVideoH = 720;
    private int camRectX = 0;
    private int camRectY = 0;
    private int camRectW = 0;
    private int camRectH = 0;
    private boolean camPreviewMirror = false;
    private int camPreviewRotate = 0;
    private long lastResumeAtMs = 0L;
    private final Runnable resumePreviewTask = this::mountFreshPreviewViewIfWanted;

    private LanDiscoverer discoverer;
    private boolean connectedToPc = false;
    private String instantResumeUrl = "";
    private int instantResumeRetries = 0;
    private volatile boolean landscapeFullscreen = false;
    private volatile String activeCertSha256 = "";
    private volatile LanDiscoverer.DiscoveredPc pairingTargetPc = null;
    private volatile int pairingGen = 0;
    private final Map<String, LanDiscoverer.DiscoveredPc> discoveredMap = new LinkedHashMap<>();

    private String pendingCameraConfig = null;
    private String pendingMirrorWsUrl = null;
    private int pendingMirrorMaxSize = 1080;
    private int pendingMirrorFps = 30;
    private boolean pendingMirrorAudio = true;
    private String pendingShotReqId = null;
    private String pendingOpenTab = null;
    private String pendingAiProvider = null;
    private String pendingAlertId = null;

    // 100% Local Wi-Fi File & Full-Folder Transfer state (zero idle threads/timers!)
    private static final class StagedUploadItem {
        final String id;
        final String kind; // "file" | "folder"
        final Uri uri;
        final String name;
        final long size;
        final String mime;
        final int fileCount;
        final List<LanTransferEngine.UploadSpec> folderFiles;

        StagedUploadItem(String id, Uri uri, String name, long size, String mime) {
            this.id = id;
            this.kind = "file";
            this.uri = uri;
            this.name = name;
            this.size = size;
            this.mime = mime;
            this.fileCount = 1;
            this.folderFiles = null;
        }

        StagedUploadItem(String id, Uri treeUri, String folderName, long totalBytes, List<LanTransferEngine.UploadSpec> files) {
            this.id = id;
            this.kind = "folder";
            this.uri = treeUri;
            this.name = folderName;
            this.size = totalBytes;
            this.mime = "inode/directory";
            this.fileCount = files != null ? files.size() : 0;
            this.folderFiles = files;
        }
    }
    private final List<StagedUploadItem> stagedUploadQueue = new ArrayList<>();
    private ValueCallback<Uri[]> webFileChooserCallback = null;
    private volatile String pendingUploadBaseUrl = "";
    private volatile String pendingUploadToken = "";
    private volatile String pendingDlFileId = null;
    private volatile String pendingDlUrl = null;
    private volatile int pendingDlHttpPort = 7777;
    private volatile String pendingDlToken = null;
    private volatile String pendingDlName = null;
    private volatile String pendingDlMime = null;
    private volatile boolean pendingDlIsFolder = false;
    private final LanTransferEngine lanTransferEngine = new LanTransferEngine();

    private ClipboardManager clipboardManager;
    private ClipboardManager.OnPrimaryClipChangedListener clipListener;
    private static volatile String lastClipWrittenFromPc = "";
    private volatile String lastSyncedPhoneClip = "";
    private final Runnable syncPhoneClipboardTask = this::pushPhoneClipboardIfNew;

    public static void markPcClipboardWritten(String text) {
        if (text != null) lastClipWrittenFromPc = text;
    }

    private boolean hasOverlayPermission() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this);
    }

    private boolean isIgnoringBatteryOpt() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            return pm == null || pm.isIgnoringBatteryOptimizations(getPackageName());
        } catch (Exception ignored) {
            return true;
        }
    }

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        activeActivity = this;

        // Keep screen permanently awake while Knit is in foreground (like playing a video!)
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            getWindow().setStatusBarColor(Color.parseColor("#0A0A0D"));
            getWindow().setNavigationBarColor(Color.parseColor("#0A0A0D"));
        }

        // Dedicated dark FrameLayout with strict WindowInsets padding so Knit ALWAYS sits cleanly BELOW the status/notification bar!
        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.parseColor("#0A0A0D"));
        rootLayout.setFitsSystemWindows(true);

        webView = new WebView(this) {
            @Override
            public InputConnection onCreateInputConnection(EditorInfo outAttrs) {
                InputConnection ic = super.onCreateInputConnection(outAttrs);
                if (outAttrs != null) {
                    // Never cover PC Remote Landscape screen with Android's white fullscreen Extract UI —
                    // keeps Knit's Send + New Line toolbar & live PC screen visible right above the keyboard!
                    outAttrs.imeOptions |= EditorInfo.IME_FLAG_NO_EXTRACT_UI | EditorInfo.IME_FLAG_NO_FULLSCREEN;
                }
                return ic;
            }
        };
        webView.setBackgroundColor(Color.parseColor("#0A0A0D"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        // Preview TextureView is mounted fresh on demand and cleanly destroyed on pause/lock
        // so Android EGL/BufferQueue NEVER delivers green/black flickering bars after unlock!

        rootLayout.setOnApplyWindowInsetsListener((v, insets) -> {
            if (landscapeFullscreen) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    Insets ime = insets.getInsets(WindowInsets.Type.ime());
                    v.setPadding(0, 0, 0, ime.bottom);
                    return WindowInsets.CONSUMED;
                } else {
                    v.setPadding(0, 0, 0, Math.max(0, insets.getSystemWindowInsetBottom()));
                    return insets.consumeSystemWindowInsets();
                }
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars()
                                | WindowInsets.Type.displayCutout()
                                | WindowInsets.Type.ime()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            } else {
                v.setPadding(
                        insets.getSystemWindowInsetLeft(),
                        insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(),
                        insets.getSystemWindowInsetBottom()
                );
                return insets.consumeSystemWindowInsets();
            }
        });

        setContentView(rootLayout);
        rootLayout.requestApplyInsets();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController wic = getWindow().getInsetsController();
            if (wic != null) {
                wic.setSystemBarsAppearance(0, WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
            }
        }

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(false);
        s.setGeolocationEnabled(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        }

        webView.addJavascriptInterface(new KnitBridge(), "KnitNative");

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    try {
                        Uri orig = request != null ? request.getOrigin() : null;
                        String origStr = orig != null ? orig.toString() : "";
                        if (isAllowedKnitUrl(origStr)) {
                            request.grant(request.getResources());
                        } else if (request != null) {
                            request.deny();
                        }
                    } catch (Exception ignored) {}
                });
            }

            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
                if (webFileChooserCallback != null) {
                    try { webFileChooserCallback.onReceiveValue(null); } catch (Exception ignored) {}
                    webFileChooserCallback = null;
                }
                webFileChooserCallback = filePathCallback;
                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    startActivityForResult(intent, REQ_WEB_FILE_CHOOSER);
                    return true;
                } catch (Exception ignored) {
                    webFileChooserCallback = null;
                    return false;
                }
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                String u = error != null ? error.getUrl() : "";
                String pin = !activeCertSha256.isEmpty() ? activeCertSha256 : TlsPinning.getActivePin(MainActivity.this);
                if (isPrivateLanUrl(u) && TlsPinning.verifyWebViewSslError(error, pin)) {
                    handler.proceed();
                } else {
                    handler.cancel();
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String u = request != null && request.getUrl() != null ? request.getUrl().toString() : "";
                if (u.startsWith("http://") || u.startsWith("https://")) {
                    if (isAllowedKnitUrl(u)) return false;
                    openExternal(u);
                    return true;
                }
                // Block non-http/https schemes (javascript:, file://, content://, data:) inside WebView
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (connectedToPc && url != null && isAllowedKnitUrl(url)) {
                    instantResumeRetries = 0;
                }
                if (connectedToPc && pendingOpenTab != null) {
                    uiHandler.postDelayed(MainActivity.this::flushPendingDeepLink, 380);
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame() && connectedToPc) {
                    if (instantResumeRetries > 0 && instantResumeUrl != null && !instantResumeUrl.isEmpty()) {
                        instantResumeRetries--;
                        final String retryUrl = instantResumeUrl;
                        uiHandler.postDelayed(() -> {
                            if (connectedToPc && webView != null && !isFinishing() && !isDestroyed()) {
                                webView.loadUrl(retryUrl);
                            }
                        }, 450L);
                        return;
                    }
                    connectedToPc = false;
                    runOnUiThread(() -> {
                        showSelectorScreen("Connection lost — scanning Wi-Fi for PCs...", false);
                        startAutoDiscovery(false);
                    });
                }
            }
        });

        KnitCameraService.uiCallback = this;
        KnitScreenService.shotCallback = (reqId, dataUrl, error) -> {
            String js = "try{if(window.wsSend)wsSend({type:'native_shot_reply',reqId:"
                    + JSONObject.quote(reqId)
                    + (dataUrl != null ? ",dataUrl:" + JSONObject.quote(dataUrl) : "")
                    + (error != null ? ",error:" + JSONObject.quote(error) : "")
                    + "});}catch(e){}";
            evalJs(js);
        };
        clipboardManager = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        if (clipboardManager != null) {
            clipListener = () -> {
                if (isActivityVisible && connectedToPc) {
                    uiHandler.removeCallbacks(syncPhoneClipboardTask);
                    uiHandler.postDelayed(syncPhoneClipboardTask, 80);
                }
            };
            try { clipboardManager.addPrimaryClipChangedListener(clipListener); } catch (Exception ignored) {}
        }
        discoverer = new LanDiscoverer(this);

        captureIntentDeepLink(getIntent());
        requestBasePermissions();
        if (!tryInstantResumeActiveSession()) {
            showSelectorScreen("Scanning your Wi-Fi for Knit PCs...", false);
            startAutoDiscovery(false);
        }
    }

    /**
     * If Knit already has an active background PC connection (KnitLinkService / KnitCameraService)
     * or a paired last session URL, jump STRAIGHT into the live PC dashboard in 0ms without flashing
     * the First Screen or re-scanning Wi-Fi when reopened after swiping from Recent Apps!
     * Falls back automatically to the PC Selector if the saved PC is unreachable (onReceivedError).
     */
    private boolean isWifiConnected() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return false;
            Network active = cm.getActiveNetwork();
            if (active == null) return false;
            NetworkCapabilities caps = cm.getNetworkCapabilities(active);
            return caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean tryInstantResumeActiveSession() {
        try {
            SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
            String savedWebUrl = prefs.getString(KEY_LAST_WEB_URL, "");
            if (savedWebUrl == null || savedWebUrl.isEmpty() || !isAllowedKnitUrl(savedWebUrl)) {
                return false;
            }
            // If user returned home onto Wi-Fi after using an outside-home Cloudflare Tunnel,
            // prefer automatic 0 MB local LAN discovery instead of staying stuck on Internet Tunnel!
            if (!isPrivateLanUrl(savedWebUrl) && isWifiConnected()) {
                return false;
            }
            String savedCert = prefs.getString(KEY_LAST_CERT, "");
            if (savedCert != null && !savedCert.isEmpty()) {
                activeCertSha256 = savedCert;
                TlsPinning.setActivePin(this, savedCert);
            }
            connectedToPc = true;
            instantResumeUrl = savedWebUrl;
            instantResumeRetries = 2;
            // Ensure background KnitLinkService is running if Android stopped it after reboot
            if (!KnitLinkService.isRunning) {
                String savedLinkWs = prefs.getString("link_ws_url", "");
                if (savedLinkWs != null && !savedLinkWs.isEmpty()) {
                    try {
                        Intent svc = new Intent(this, KnitLinkService.class);
                        svc.setAction(KnitLinkService.ACTION_START);
                        svc.putExtra(KnitLinkService.EXTRA_WS_URL, savedLinkWs);
                        svc.putExtra(KnitLinkService.EXTRA_CERT_SHA256, savedCert != null ? savedCert : "");
                        svc.putExtra(KnitLinkService.EXTRA_PC_NAME, prefs.getString("link_pc_name", "PC"));
                        svc.putExtra(KnitLinkService.EXTRA_MODEL, getDeviceModelName());
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(svc);
                        else startService(svc);
                    } catch (Exception ignored) {}
                }
            }
            webView.loadUrl(savedWebUrl);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private void captureIntentDeepLink(Intent intent) {
        if (intent == null) return;
        String tab = intent.getStringExtra("knit_open_tab");
        if (tab != null && !tab.isEmpty()) {
            pendingOpenTab = tab;
            pendingAiProvider = intent.getStringExtra("knit_ai_provider");
            pendingAlertId = intent.getStringExtra("knit_alert_id");
        }
    }

    private void flushPendingDeepLink() {
        if (!connectedToPc || pendingOpenTab == null) return;
        final String tab = pendingOpenTab;
        final String prov = pendingAiProvider != null ? pendingAiProvider : "";
        final String aid = pendingAlertId != null ? pendingAlertId : "";
        pendingOpenTab = null;
        pendingAiProvider = null;
        pendingAlertId = null;
        if ("ag".equals(tab)) {
            evalJs("try{if(window.__knitOpenAiAlert){window.__knitOpenAiAlert(" + JSONObject.quote(prov) + "," + JSONObject.quote(aid) + ");}else if(window.switchView){window.switchView('ag');}}catch(e){}");
        } else {
            evalJs("try{if(window.switchView){window.switchView(" + JSONObject.quote(tab) + ");}}catch(e){}");
        }
    }

    private void detachPreviewView(boolean clearWanted) {
        uiHandler.removeCallbacks(resumePreviewTask);
        if (clearWanted) camPreviewWanted = false;
        KnitCameraService.setPreviewSurface(null);
        if (camPreviewView != null) {
            try { camPreviewView.setSurfaceTextureListener(null); } catch (Exception ignored) {}
            try { rootLayout.removeView(camPreviewView); } catch (Exception ignored) {}
            camPreviewView = null;
        }
        if (camPreviewSurface != null) {
            try { camPreviewSurface.release(); } catch (Exception ignored) {}
            camPreviewSurface = null;
        }
    }

    private void mountFreshPreviewViewIfWanted() {
        if (!camPreviewWanted || !isActivityVisible || rootLayout == null) return;
        if (camRectW < 20 || camRectH < 20) return;

        if (camPreviewView != null) {
            FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) camPreviewView.getLayoutParams();
            if (lp.width != camRectW || lp.height != camRectH || lp.leftMargin != camRectX || lp.topMargin != camRectY) {
                lp.width = camRectW;
                lp.height = camRectH;
                lp.leftMargin = camRectX;
                lp.topMargin = camRectY;
                camPreviewView.setLayoutParams(lp);
            }
            applyPreviewTransform(camRectW, camRectH);
            return;
        }

        final TextureView tv = new TextureView(this);
        tv.setOpaque(true);
        tv.setOutlineProvider(new ViewOutlineProvider() {
            @Override
            public void getOutline(View view, Outline outline) {
                float r = 14f * getResources().getDisplayMetrics().density;
                outline.setRoundRect(0, 0, view.getWidth(), view.getHeight(), r);
            }
        });
        tv.setClipToOutline(true);
        tv.setSurfaceTextureListener(new TextureView.SurfaceTextureListener() {
            @Override
            public void onSurfaceTextureAvailable(SurfaceTexture st, int width, int height) {
                if (tv != camPreviewView || !camPreviewWanted || !isActivityVisible) return;
                try { st.setDefaultBufferSize(camVideoW, camVideoH); } catch (Exception ignored) {}
                if (camPreviewSurface != null) {
                    try { camPreviewSurface.release(); } catch (Exception ignored) {}
                }
                camPreviewSurface = new Surface(st);
                applyPreviewTransform(width, height);
                KnitCameraService.setPreviewSurface(camPreviewSurface);
            }

            @Override
            public void onSurfaceTextureSizeChanged(SurfaceTexture st, int width, int height) {
                if (tv == camPreviewView) applyPreviewTransform(width, height);
            }

            @Override
            public boolean onSurfaceTextureDestroyed(SurfaceTexture st) {
                if (tv == camPreviewView) {
                    KnitCameraService.setPreviewSurface(null);
                    if (camPreviewSurface != null) {
                        try { camPreviewSurface.release(); } catch (Exception ignored) {}
                        camPreviewSurface = null;
                    }
                }
                return true;
            }

            @Override
            public void onSurfaceTextureUpdated(SurfaceTexture st) {}
        });

        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(camRectW, camRectH);
        lp.leftMargin = camRectX;
        lp.topMargin = camRectY;
        camPreviewView = tv;
        rootLayout.addView(tv, lp);
        applyPreviewTransform(camRectW, camRectH);
    }

    @Override
    protected void onResume() {
        super.onResume();
        isActivityVisible = true;
        lastResumeAtMs = System.currentTimeMillis();
        if (webView != null) {
            try { webView.onResume(); } catch (Exception ignored) {}
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        KnitCameraService.uiCallback = this;
        if (camPreviewWanted && hasWindowFocus()) {
            // Wait 220ms after unlock/resume so EGL & WindowManager settle cleanly before mounting a fresh TextureView!
            uiHandler.removeCallbacks(resumePreviewTask);
            uiHandler.postDelayed(resumePreviewTask, 220);
        }
        if (connectedToPc && webView != null) {
            boolean ov = hasOverlayPermission();
            boolean batOk = isIgnoringBatteryOpt();
            KnitLinkService.notifyOverlayChanged(this);
            evalJs("try{if(window.wsSend)wsSend({type:'native_phone_register',model:" + JSONObject.quote(Build.MANUFACTURER + " " + Build.MODEL) + ",accessibilityEnabled:false,overlayGranted:" + ov + "});if(window.__onKnitOverlayState)window.__onKnitOverlayState(" + ov + ");if(window.__onKnitBatteryOptState)window.__onKnitBatteryOptState(" + batOk + ");}catch(e){}");
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && isActivityVisible && camPreviewWanted && camPreviewView == null) {
            uiHandler.removeCallbacks(resumePreviewTask);
            uiHandler.postDelayed(resumePreviewTask, 180);
        }
        // Android 10-16 grants Clipboard read access the moment window gains focus — immediately sync latest phone Copy to PC!
        if (hasFocus && isActivityVisible && connectedToPc) {
            uiHandler.removeCallbacks(syncPhoneClipboardTask);
            uiHandler.postDelayed(syncPhoneClipboardTask, 140);
        }
    }

    private void pushPhoneClipboardIfNew() {
        if (!connectedToPc || !isActivityVisible || webView == null) return;
        try {
            if (clipboardManager == null || !clipboardManager.hasPrimaryClip()) return;
            ClipData cd = clipboardManager.getPrimaryClip();
            if (cd == null || cd.getItemCount() <= 0) return;
            CharSequence cs = cd.getItemAt(0).coerceToText(this);
            if (cs == null) return;
            String txt = cs.toString();
            if (txt.isEmpty()) return;
            // Never echo back the exact string PC just sent via "Copy to Phone"!
            if (txt.equals(lastClipWrittenFromPc) || txt.equals(lastSyncedPhoneClip)) return;
            lastSyncedPhoneClip = txt;
            evalJs("try{if(window.wsSend)wsSend({type:'phone_clip_sync',text:" + JSONObject.quote(txt) + "});}catch(e){}");
        } catch (Exception ignored) {}
    }

    @Override
    protected void onPause() {
        isActivityVisible = false;
        // Destroy old TextureView & Surface cleanly on screen lock/background so KnitCameraService
        // streams headlessly with zero corruption and mounts a brand-new Surface on unlock!
        detachPreviewView(false);
        // Pause WebView renderer & compositor textures when app goes to background (KnitLinkService & KnitCameraService keep running natively!)
        if (webView != null) {
            try { webView.onPause(); } catch (Exception ignored) {}
        }
        super.onPause();
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN && webView != null) {
            try {
                // Free in-memory HTTP/image decoded caches without touching localStorage or auth tokens
                webView.clearCache(false);
            } catch (Exception ignored) {}
        }
    }

    private void applyPreviewTransform(int viewW, int viewH) {
        if (camPreviewView == null || viewW <= 0 || viewH <= 0) return;
        // Official Camera2 TextureView aspect + display rotation transform (zero stretch in both Portrait & Landscape!)
        int rotation = Surface.ROTATION_0;
        try {
            rotation = getWindowManager().getDefaultDisplay().getRotation();
        } catch (Exception ignored) {}

        float centerX = viewW / 2f;
        float centerY = viewH / 2f;
        float vw = Math.max(1f, camVideoW);
        float vh = Math.max(1f, camVideoH);
        float landW = Math.max(vw, vh);
        float landH = Math.min(vw, vh);

        Matrix m = new Matrix();
        if (rotation == Surface.ROTATION_90 || rotation == Surface.ROTATION_270) {
            RectF viewRect = new RectF(0, 0, viewW, viewH);
            RectF bufferRect = new RectF(0, 0, landH, landW);
            bufferRect.offset(centerX - bufferRect.centerX(), centerY - bufferRect.centerY());
            m.setRectToRect(viewRect, bufferRect, Matrix.ScaleToFit.FILL);
            float scale = Math.min(viewH / landH, viewW / landW);
            m.postScale(scale, scale, centerX, centerY);
            m.postRotate(90 * (rotation - 2), centerX, centerY);
        } else {
            float viewRatio = viewW / (float) viewH;
            float bufRatio = landH / Math.max(1f, landW);
            float sx = viewRatio > bufRatio ? (bufRatio / viewRatio) : 1f;
            float sy = viewRatio > bufRatio ? 1f : (viewRatio / bufRatio);
            m.setScale(sx, sy, centerX, centerY);
            if (rotation == Surface.ROTATION_180) {
                m.postRotate(180f, centerX, centerY);
            }
        }
        if (camPreviewMirror) m.postScale(-1f, 1f, centerX, centerY);
        if (camPreviewRotate != 0) m.postRotate(camPreviewRotate, centerX, centerY);
        camPreviewView.setTransform(m);
    }

    @Override
    public void onConfigurationChanged(android.content.res.Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (camPreviewView != null) {
            uiHandler.post(() -> {
                if (camPreviewView != null && camPreviewView.getWidth() > 0 && camPreviewView.getHeight() > 0) {
                    applyPreviewTransform(camPreviewView.getWidth(), camPreviewView.getHeight());
                }
            });
        }
    }

    @Override
    protected void onDestroy() {
        isActivityVisible = false;
        uiHandler.removeCallbacksAndMessages(null);
        detachPreviewView(true);
        if (KnitCameraService.uiCallback == this) KnitCameraService.uiCallback = null;
        KnitScreenService.shotCallback = null;
        if (clipboardManager != null && clipListener != null) {
            try { clipboardManager.removePrimaryClipChangedListener(clipListener); } catch (Exception ignored) {}
        }
        if (discoverer != null) discoverer.stop();
        if (activeActivity == this) activeActivity = null;
        if (webView != null) {
            try {
                if (rootLayout != null) rootLayout.removeView(webView);
                webView.stopLoading();
                webView.loadUrl("about:blank");
                webView.clearHistory();
                webView.removeAllViews();
                webView.destroy();
            } catch (Exception ignored) {}
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent != null) {
            setIntent(intent);
            String shotReqId = intent.getStringExtra("knit_shot_req_id");
            if (shotReqId != null && !shotReqId.isEmpty()) {
                uiHandler.postDelayed(() -> triggerScreenShotRequest(shotReqId), 160);
            }
            captureIntentDeepLink(intent);
            if (connectedToPc && pendingOpenTab != null) {
                uiHandler.postDelayed(this::flushPendingDeepLink, 180);
            }
        }
    }

    private void triggerScreenShotRequest(String reqId) {
        if (reqId == null || reqId.isEmpty()) return;
        if (KnitScreenService.hasStandbySession()) {
            KnitScreenService.grabStandbyShot(reqId);
            return;
        }
        pendingShotReqId = reqId;
        try {
            MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
            if (mpm != null) {
                startActivityForResult(mpm.createScreenCaptureIntent(), REQ_MEDIA_PROJECTION_SHOT);
                return;
            }
        } catch (Exception ignored) {}
        pendingShotReqId = null;
        if (!KnitLinkService.sendShotReply(reqId, null, "Screen capture unavailable")) {
            evalJs("try{if(window.wsSend)wsSend({type:'native_shot_reply',reqId:" + JSONObject.quote(reqId) + ",error:'Screen capture unavailable'});}catch(e){}");
        }
    }

    @Override
    public void onBackPressed() {
        if (landscapeFullscreen) {
            applyLandscapeFullscreen(false);
            evalJs("try{window.__knitExitPcFullscreen&&window.__knitExitPcFullscreen();}catch(e){}");
            return;
        }
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            moveTaskToBack(true);
        }
    }

    private void applyLandscapeFullscreen(boolean enable) {
        landscapeFullscreen = enable;
        if (enable) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                WindowInsetsController wic = getWindow().getInsetsController();
                if (wic != null) {
                    wic.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    wic.hide(WindowInsets.Type.systemBars());
                }
            } else {
                getWindow().getDecorView().setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                                | View.SYSTEM_UI_FLAG_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                );
            }
            if (rootLayout != null) rootLayout.setPadding(0, 0, 0, 0);
        } else {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                WindowInsetsController wic = getWindow().getInsetsController();
                if (wic != null) {
                    wic.show(WindowInsets.Type.systemBars());
                    wic.setSystemBarsAppearance(0, WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                            | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
                }
            } else {
                getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
            }
            if (rootLayout != null) rootLayout.requestApplyInsets();
        }
    }

    private void requestBasePermissions() {
        List<String> needed = new ArrayList<>();
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.CAMERA);
        }
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.WRITE_EXTERNAL_STORAGE);
        }
        if (!needed.isEmpty()) {
            requestPermissions(needed.toArray(new String[0]), REQ_PERMS);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_PERMS) {
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
                KnitLinkService.refreshNotification(this);
            }
        }
        if (requestCode == REQ_PERMS && pendingCameraConfig != null) {
            if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                String cfg = pendingCameraConfig;
                pendingCameraConfig = null;
                launchCameraService(cfg);
            } else {
                pendingCameraConfig = null;
                onCamStatus("{\"running\":false,\"error\":\"Camera permission denied\"}");
            }
        } else if (requestCode == REQ_AUDIO_FOR_MIRROR && pendingMirrorWsUrl != null) {
            launchMediaProjectionIntent();
        } else if (requestCode == REQ_STORAGE_FOR_DOWNLOAD && pendingDlUrl != null) {
            String fid = pendingDlFileId;
            String dlUrl = pendingDlUrl;
            int httpPort = pendingDlHttpPort;
            String tok = pendingDlToken;
            String fn = pendingDlName;
            String mm = pendingDlMime;
            boolean isDir = pendingDlIsFolder;
            pendingDlFileId = null;
            pendingDlUrl = null;
            pendingDlToken = null;
            pendingDlName = null;
            pendingDlMime = null;
            pendingDlIsFolder = false;
            if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) {
                if (isDir) {
                    startFolderDownloadInternal(fid, dlUrl, httpPort, tok != null ? tok : "", fn);
                } else {
                    startSingleDownloadInternal(fid, dlUrl, httpPort, tok != null ? tok : "", fn, mm);
                }
            } else {
                try {
                    JSONObject err = new JSONObject();
                    err.put("phase", "error");
                    err.put("dir", "download");
                    err.put("fileId", fid != null ? fid : "");
                    err.put("error", "Allow Storage permission (or choose Custom Folder) to save files on Android 7-9.");
                    emitTransferProgress(err);
                } catch (Exception ignored) {}
            }
        }
    }

    private void launchMediaProjectionIntent() {
        try {
            MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
            if (mpm != null) {
                startActivityForResult(mpm.createScreenCaptureIntent(), REQ_MEDIA_PROJECTION);
            }
        } catch (Exception ignored) {}
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_MEDIA_PROJECTION) {
            if (resultCode == Activity.RESULT_OK && data != null && pendingMirrorWsUrl != null) {
                Intent svc = new Intent(this, KnitScreenService.class);
                svc.setAction(KnitScreenService.ACTION_START);
                svc.putExtra(KnitScreenService.EXTRA_RESULT_CODE, resultCode);
                svc.putExtra(KnitScreenService.EXTRA_RESULT_DATA, data);
                svc.putExtra(KnitScreenService.EXTRA_WS_URL, pendingMirrorWsUrl);
                svc.putExtra(KnitScreenService.EXTRA_MAX_SIZE, pendingMirrorMaxSize);
                svc.putExtra(KnitScreenService.EXTRA_FPS, pendingMirrorFps);
                svc.putExtra(KnitScreenService.EXTRA_AUDIO, pendingMirrorAudio);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(svc);
                } else {
                    startService(svc);
                }
            } else {
                evalJs("try{if(window.wsSend)wsSend({type:'native_phone_stopped'});}catch(e){}");
            }
            pendingMirrorWsUrl = null;
        } else if (requestCode == REQ_MEDIA_PROJECTION_SHOT) {
            String reqId = pendingShotReqId;
            pendingShotReqId = null;
            if (resultCode == Activity.RESULT_OK && data != null && reqId != null) {
                Intent svc = new Intent(this, KnitScreenService.class);
                svc.setAction(KnitScreenService.ACTION_ONE_SHOT);
                svc.putExtra(KnitScreenService.EXTRA_RESULT_CODE, resultCode);
                svc.putExtra(KnitScreenService.EXTRA_RESULT_DATA, data);
                svc.putExtra(KnitScreenService.EXTRA_SHOT_REQ_ID, reqId);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(svc);
                } else {
                    startService(svc);
                }
            } else if (reqId != null) {
                evalJs("try{if(window.wsSend)wsSend({type:'native_shot_reply',reqId:" + JSONObject.quote(reqId) + ",cancelled:true});}catch(e){}");
            }
        } else if (requestCode == REQ_WEB_FILE_CHOOSER) {
            ValueCallback<Uri[]> cb = webFileChooserCallback;
            webFileChooserCallback = null;
            if (cb != null) {
                Uri[] resUris = null;
                if (resultCode == Activity.RESULT_OK && data != null) {
                    List<Uri> picked = extractPickedUris(data);
                    if (!picked.isEmpty()) resUris = picked.toArray(new Uri[0]);
                }
                try { cb.onReceiveValue(resUris); } catch (Exception ignored) {}
            }
        } else if (requestCode == REQ_PICK_DEST_FOLDER) {
            if (resultCode == Activity.RESULT_OK && data != null && data.getData() != null) {
                Uri treeUri = data.getData();
                try {
                    final int flags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
                    getContentResolver().takePersistableUriPermission(treeUri, flags);
                    String label = formatTreeUriLabel(treeUri);
                    getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                            .putString(KEY_FT_DEST_PRESET, "custom")
                            .putString(KEY_FT_DEST_TREE_URI, treeUri.toString())
                            .putString(KEY_FT_DEST_TREE_LABEL, label)
                            .apply();
                } catch (Exception ignored) {}
            }
            JSONObject info = buildPhoneDestInfoJson();
            evalJs("try{window.__onKnitPhoneDestChanged&&window.__onKnitPhoneDestChanged(" + info.toString() + ");}catch(e){}");
        } else if (requestCode == REQ_PICK_FILES) {
            String baseUrl = pendingUploadBaseUrl;
            String tok = pendingUploadToken;
            pendingUploadBaseUrl = "";
            pendingUploadToken = "";
            if (resultCode == Activity.RESULT_OK && data != null && baseUrl != null && !baseUrl.isEmpty()) {
                List<Uri> uris = extractPickedUris(data);
                if (!uris.isEmpty()) {
                    List<LanTransferEngine.UploadSpec> specs = buildUploadSpecsFromUris(uris);
                    if (!specs.isEmpty()) {
                        startUploadSpecsInternal(specs, baseUrl, 7777, tok, "");
                    }
                }
            }
        } else if (requestCode == REQ_PICK_UPLOAD_FOLDER) {
            if (resultCode == Activity.RESULT_OK && data != null && data.getData() != null) {
                final Uri treeUri = data.getData();
                evalJs("try{window.__onKnitFolderScanState&&window.__onKnitFolderScanState({scanning:true});}catch(e){}");
                new Thread(() -> {
                    LanTransferEngine.ScannedFolder scanned = null;
                    try {
                        scanned = LanTransferEngine.scanSafFolder(getContentResolver(), treeUri, null, 5000);
                    } catch (Exception ignored) {}
                    if (scanned == null || scanned.files.isEmpty()) {
                        evalJs("try{window.__onKnitFolderScanState&&window.__onKnitFolderScanState({scanning:false,empty:true});}catch(e){}");
                        return;
                    }
                    final String fName = scanned.folderName;
                    final long fBytes = scanned.totalBytes;
                    final List<LanTransferEngine.UploadSpec> fList = scanned.files;
                    synchronized (stagedUploadQueue) {
                        boolean dup = false;
                        for (StagedUploadItem it : stagedUploadQueue) {
                            if ("folder".equals(it.kind) && treeUri.equals(it.uri)) { dup = true; break; }
                        }
                        if (!dup) {
                            String id = "qf_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
                            stagedUploadQueue.add(new StagedUploadItem(id, treeUri, fName, fBytes, fList));
                            if (stagedUploadQueue.size() > 100) stagedUploadQueue.remove(0);
                        }
                    }
                    evalJs("try{window.__onKnitFolderScanState&&window.__onKnitFolderScanState({scanning:false,count:" + fList.size() + "});}catch(e){}");
                    notifyPhoneQueueChanged();
                }, "KnitScanFolder").start();
            }
        } else if (requestCode == REQ_PICK_FILES_STAGE) {
            if (resultCode == Activity.RESULT_OK && data != null) {
                List<Uri> uris = extractPickedUris(data);
                if (!uris.isEmpty()) {
                    ContentResolver cr = getContentResolver();
                    synchronized (stagedUploadQueue) {
                        for (Uri uri : uris) {
                            if (uri == null) continue;
                            boolean dup = false;
                            for (StagedUploadItem it : stagedUploadQueue) {
                                if ("file".equals(it.kind) && uri.equals(it.uri)) { dup = true; break; }
                            }
                            if (dup) continue;
                            String displayName = "Knit_File_" + System.currentTimeMillis() + ".bin";
                            long fileSize = 0L;
                            try (Cursor c = cr.query(uri, new String[]{ OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE }, null, null, null)) {
                                if (c != null && c.moveToFirst()) {
                                    int ni = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                                    int si = c.getColumnIndex(OpenableColumns.SIZE);
                                    if (ni >= 0 && !c.isNull(ni)) {
                                        String n = c.getString(ni);
                                        if (n != null && !n.trim().isEmpty()) displayName = n.trim();
                                    }
                                    if (si >= 0 && !c.isNull(si)) {
                                        fileSize = Math.max(0L, c.getLong(si));
                                    }
                                }
                            } catch (Exception ignored) {}
                            if (fileSize <= 0L) fileSize = resolveUriLengthFallback(cr, uri);
                            String mime = "";
                            try { mime = cr.getType(uri); } catch (Exception ignored) {}
                            if (mime == null || mime.isEmpty()) mime = "application/octet-stream";
                            String id = "q_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
                            stagedUploadQueue.add(new StagedUploadItem(id, uri, displayName, fileSize, mime));
                            if (stagedUploadQueue.size() > 100) stagedUploadQueue.remove(0);
                        }
                    }
                    notifyPhoneQueueChanged();
                }
            }
        }
    }

    private JSONArray buildStagedQueueJson() {
        JSONArray arr = new JSONArray();
        synchronized (stagedUploadQueue) {
            for (StagedUploadItem it : stagedUploadQueue) {
                try {
                    JSONObject o = new JSONObject();
                    o.put("id", it.id);
                    o.put("kind", it.kind);
                    o.put("name", it.name);
                    o.put("size", it.size);
                    o.put("mime", it.mime);
                    o.put("fileCount", it.fileCount);
                    arr.put(o);
                } catch (Exception ignored) {}
            }
        }
        return arr;
    }

    private void notifyPhoneQueueChanged() {
        JSONArray arr = buildStagedQueueJson();
        evalJs("try{window.__onKnitPhoneQueueChanged&&window.__onKnitPhoneQueueChanged(" + arr.toString() + ");}catch(e){}");
    }

    private static long resolveUriLengthFallback(ContentResolver cr, Uri uri) {
        if (cr == null || uri == null) return 0L;
        try (AssetFileDescriptor afd = cr.openAssetFileDescriptor(uri, "r")) {
            if (afd != null && afd.getLength() > 0L) return afd.getLength();
        } catch (Exception ignored) {}
        return 0L;
    }

    private static List<Uri> extractPickedUris(Intent data) {
        List<Uri> out = new ArrayList<>();
        if (data == null) return out;
        ClipData cd = data.getClipData();
        if (cd != null && cd.getItemCount() > 0) {
            for (int i = 0; i < cd.getItemCount(); i++) {
                Uri u = cd.getItemAt(i).getUri();
                if (u != null) out.add(u);
            }
        } else if (data.getData() != null) {
            out.add(data.getData());
        }
        return out;
    }

    private static String presetToFriendlyPath(String preset) {
        if ("pictures".equals(preset)) return "Pictures/Knit";
        if ("movies".equals(preset)) return "Movies/Knit";
        if ("documents".equals(preset)) return "Documents/Knit";
        return "Downloads/Knit";
    }

    private static String formatTreeUriLabel(Uri treeUri) {
        if (treeUri == null) return "Downloads/Knit";
        try {
            String docId = DocumentsContract.getTreeDocumentId(treeUri);
            if (docId != null && !docId.isEmpty()) {
                int colon = docId.indexOf(':');
                if (colon >= 0) {
                    String vol = docId.substring(0, colon);
                    String rel = docId.substring(colon + 1);
                    String prefix = "primary".equalsIgnoreCase(vol) ? "Internal" : vol;
                    if (rel.isEmpty()) return prefix;
                    return prefix + "/" + rel;
                }
                return docId;
            }
        } catch (Exception ignored) {}
        String seg = treeUri.getLastPathSegment();
        return (seg != null && !seg.isEmpty()) ? seg : "Custom Folder";
    }

    private boolean hasPersistedTreePermission(Uri treeUri) {
        if (treeUri == null) return false;
        try {
            List<UriPermission> perms = getContentResolver().getPersistedUriPermissions();
            if (perms != null) {
                for (UriPermission p : perms) {
                    if (treeUri.equals(p.getUri()) && p.isWritePermission()) return true;
                }
            }
        } catch (Exception ignored) {}
        return false;
    }

    private JSONObject buildPhoneDestInfoJson() {
        JSONObject obj = new JSONObject();
        try {
            SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
            String preset = prefs.getString(KEY_FT_DEST_PRESET, "downloads");
            String treeStr = prefs.getString(KEY_FT_DEST_TREE_URI, "");
            String treeLabel = prefs.getString(KEY_FT_DEST_TREE_LABEL, "");
            if ("custom".equals(preset) && treeStr != null && !treeStr.isEmpty()) {
                Uri treeUri = Uri.parse(treeStr);
                if (hasPersistedTreePermission(treeUri)) {
                    obj.put("mode", "custom");
                    obj.put("preset", "custom");
                    obj.put("label", (treeLabel != null && !treeLabel.isEmpty()) ? treeLabel : formatTreeUriLabel(treeUri));
                    obj.put("treeUri", treeStr);
                    return obj;
                }
            }
            if (!"pictures".equals(preset) && !"movies".equals(preset) && !"documents".equals(preset)) {
                preset = "downloads";
            }
            obj.put("mode", "preset");
            obj.put("preset", preset);
            obj.put("label", presetToFriendlyPath(preset));
            obj.put("treeUri", "");
        } catch (Exception ignored) {}
        return obj;
    }

    private void emitTransferProgress(JSONObject payload) {
        if (payload == null) return;
        evalJs("try{window.__onKnitTransferProgress&&window.__onKnitTransferProgress(" + payload.toString() + ");}catch(e){}");
    }

    private LanTransferEngine.DestConfig buildDestConfig() {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String preset = prefs.getString(KEY_FT_DEST_PRESET, "downloads");
        String treeStr = prefs.getString(KEY_FT_DEST_TREE_URI, "");
        String treeLabel = prefs.getString(KEY_FT_DEST_TREE_LABEL, "");
        if ("custom".equals(preset) && treeStr != null && !treeStr.isEmpty()) {
            Uri treeUri = Uri.parse(treeStr);
            if (hasPersistedTreePermission(treeUri)) {
                String lbl = (treeLabel != null && !treeLabel.isEmpty()) ? treeLabel : formatTreeUriLabel(treeUri);
                return new LanTransferEngine.DestConfig("custom", treeUri, lbl);
            }
        }
        if (!"pictures".equals(preset) && !"movies".equals(preset) && !"documents".equals(preset)) {
            preset = "downloads";
        }
        return new LanTransferEngine.DestConfig(preset, null, presetToFriendlyPath(preset));
    }

    private List<LanTransferEngine.UploadSpec> buildUploadSpecsFromUris(List<Uri> uris) {
        List<LanTransferEngine.UploadSpec> out = new ArrayList<>();
        ContentResolver cr = getContentResolver();
        for (Uri uri : uris) {
            if (uri == null) continue;
            String displayName = "Knit_File_" + System.currentTimeMillis() + ".bin";
            long fileSize = -1L;
            try (Cursor c = cr.query(uri, new String[]{ OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE }, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    int ni = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    int si = c.getColumnIndex(OpenableColumns.SIZE);
                    if (ni >= 0 && !c.isNull(ni)) {
                        String n = c.getString(ni);
                        if (n != null && !n.trim().isEmpty()) displayName = n.trim();
                    }
                    if (si >= 0 && !c.isNull(si)) {
                        fileSize = c.getLong(si);
                    }
                }
            } catch (Exception ignored) {}
            if (fileSize <= 0L) {
                long fb = resolveUriLengthFallback(cr, uri);
                if (fb > 0L) fileSize = fb;
            }
            String mime = "";
            try { mime = cr.getType(uri); } catch (Exception ignored) {}
            if (mime == null || mime.isEmpty()) mime = "application/octet-stream";
            out.add(new LanTransferEngine.UploadSpec(uri, displayName, "", "", "", fileSize, mime));
        }
        return out;
    }

    private void startUploadSpecsInternal(List<LanTransferEngine.UploadSpec> specs, String baseUrl, int httpPort, String token, String approvalId) {
        final String certPin = !activeCertSha256.isEmpty() ? activeCertSha256 : TlsPinning.getActivePin(this);
        lanTransferEngine.startUploadBatch(
                this, specs, baseUrl, httpPort > 0 ? httpPort : 7777,
                token != null ? token : "", certPin, approvalId != null ? approvalId : "",
                this::emitTransferProgress
        );
    }

    private void startSingleDownloadInternal(String fileId, String lanBaseUrl, int httpPort, String token, String fileName, String mime) {
        final String certPin = !activeCertSha256.isEmpty() ? activeCertSha256 : TlsPinning.getActivePin(this);
        lanTransferEngine.startSingleDownload(
                this, fileId, lanBaseUrl, httpPort > 0 ? httpPort : 7777,
                token != null ? token : "", certPin, fileName, mime,
                buildDestConfig(), this::emitTransferProgress
        );
    }

    private void startFolderDownloadInternal(String folderId, String lanBaseUrl, int httpPort, String token, String folderName) {
        final String certPin = !activeCertSha256.isEmpty() ? activeCertSha256 : TlsPinning.getActivePin(this);
        lanTransferEngine.startFolderDownload(
                this, folderId, lanBaseUrl, httpPort > 0 ? httpPort : 7777,
                token != null ? token : "", certPin, folderName,
                buildDestConfig(), this::emitTransferProgress
        );
    }

    private static String extractOriginUrl(String url) {
        if (url == null) return "";
        try {
            Uri u = Uri.parse(url);
            String sch = u.getScheme() != null ? u.getScheme() : "https";
            String host = u.getHost();
            int port = u.getPort();
            if (host == null || host.isEmpty()) return url;
            return port > 0 ? (sch + "://" + host + ":" + port) : (sch + "://" + host);
        } catch (Exception ignored) {
            return url;
        }
    }

    private void startAutoDiscovery(boolean forceSelector) {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        final String cachedIp = prefs.getString(KEY_LAST_IP, "");
        synchronized (discoveredMap) { discoveredMap.clear(); }

        discoverer.start(cachedIp, forceSelector, new LanDiscoverer.Callback() {
            @Override
            public void onAutoConnect(LanDiscoverer.DiscoveredPc pc) {
                runOnUiThread(() -> connectToPc(pc));
            }

            @Override
            public void onDevicesUpdated(List<LanDiscoverer.DiscoveredPc> pcs) {
                synchronized (discoveredMap) {
                    discoveredMap.clear();
                    for (LanDiscoverer.DiscoveredPc p : pcs) discoveredMap.put(p.ip, p);
                }
                final JSONArray arr = LanDiscoverer.toJsonArray(pcs, cachedIp);
                runOnUiThread(() -> {
                    if (!connectedToPc) {
                        evalJs("try{window.__knitRenderPcs&&window.__knitRenderPcs(" + arr.toString() + ");}catch(e){}");
                    }
                });
            }
        });
    }

    private String getOrCreateDeviceId() {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String id = prefs.getString("knit_device_id", "");
        if (id == null || id.isEmpty()) {
            id = "and-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
            prefs.edit().putString("knit_device_id", id).apply();
        }
        return id;
    }

    private String getDeviceModelName() {
        String m = Build.MANUFACTURER != null ? Build.MANUFACTURER.trim() : "";
        String d = Build.MODEL != null ? Build.MODEL.trim() : "Android";
        if (!m.isEmpty() && !d.toLowerCase(Locale.US).startsWith(m.toLowerCase(Locale.US))) {
            return m.substring(0, 1).toUpperCase(Locale.US) + m.substring(1) + " " + d;
        }
        return d;
    }

    private String getSavedPcToken(LanDiscoverer.DiscoveredPc pc) {
        if (pc == null) return "";
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        if (pc.certSha256 != null && !pc.certSha256.isEmpty()) {
            String t = prefs.getString("pc_tok_" + pc.certSha256, "");
            if (t != null && !t.isEmpty()) return t;
        }
        String t2 = prefs.getString("pc_tok_ip_" + pc.ip, "");
        return t2 != null ? t2 : "";
    }

    private void savePcToken(LanDiscoverer.DiscoveredPc pc, String tok) {
        if (pc == null || tok == null || tok.isEmpty()) return;
        SharedPreferences.Editor ed = getSharedPreferences(PREFS, MODE_PRIVATE).edit();
        if (pc.certSha256 != null && !pc.certSha256.isEmpty()) {
            ed.putString("pc_tok_" + pc.certSha256, tok);
        }
        ed.putString("pc_tok_ip_" + pc.ip, tok);
        ed.apply();
    }

    private static String buildPcBaseUrl(LanDiscoverer.DiscoveredPc pc) {
        if (!"127.0.0.1".equals(pc.ip) && pc.httpsPort > 0) {
            return "https://" + pc.ip + ":" + pc.httpsPort;
        }
        return "http://" + pc.ip + ":" + (pc.httpPort > 0 ? pc.httpPort : 7777);
    }

    private static JSONObject httpJsonRequest(String urlStr, String method, String jsonBody, String certPin, int timeoutMs) throws Exception {
        return httpJsonRequest(urlStr, method, jsonBody, certPin, timeoutMs, null);
    }

    private static JSONObject httpJsonRequest(String urlStr, String method, String jsonBody, String certPin, int timeoutMs, String authToken) throws Exception {
        HttpURLConnection conn = TlsPinning.openConnection(urlStr, certPin, timeoutMs);
        try {
            conn.setRequestMethod(method);
            conn.setRequestProperty("Accept", "application/json");
            if (authToken != null && !authToken.isEmpty()) {
                conn.setRequestProperty("X-Nexus-Token", authToken);
            }
            if (jsonBody != null) {
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                byte[] outBytes = jsonBody.getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(outBytes);
                    os.flush();
                }
            }
            int code = conn.getResponseCode();
            BufferedReader br = new BufferedReader(new InputStreamReader(
                    code >= 400 ? (conn.getErrorStream() != null ? conn.getErrorStream() : conn.getInputStream()) : conn.getInputStream(),
                    StandardCharsets.UTF_8
            ));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
            br.close();
            JSONObject obj = sb.length() > 0 ? new JSONObject(sb.toString()) : new JSONObject();
            obj.put("_httpCode", code);
            return obj;
        } finally {
            try { conn.disconnect(); } catch (Exception ignored) {}
        }
    }

    private void connectToPc(LanDiscoverer.DiscoveredPc rawPc) {
        if (rawPc == null || rawPc.ip == null || rawPc.ip.isEmpty()) return;
        discoverer.stop();
        final int gen = ++pairingGen;
        pairingTargetPc = rawPc;
        evalJs("try{window.__knitSetStatus&&window.__knitSetStatus(" + JSONObject.quote("Connecting to " + rawPc.host + "...") + ");}catch(e){}");

        new Thread(() -> {
            LanDiscoverer.DiscoveredPc pc = rawPc;
            // Ensure we have the verified TLS certificate SHA-256 pin for LAN HTTPS connections
            if (!"127.0.0.1".equals(pc.ip) && (pc.certSha256 == null || pc.certSha256.isEmpty())) {
                LanDiscoverer.DiscoveredPc probed = LanDiscoverer.probePc(pc.ip, pc.httpPort, pc.httpsPort);
                if (probed != null) pc = probed;
            }
            if (gen != pairingGen) return;
            if (!"127.0.0.1".equals(pc.ip) && (pc.httpsPort <= 0 || pc.certSha256.isEmpty())) {
                evalJs("try{window.__knitManualErr&&window.__knitManualErr('PC HTTPS certificate not ready — restart Knit on PC.');}catch(e){}");
                return;
            }

            final LanDiscoverer.DiscoveredPc finalPc = pc;
            pairingTargetPc = finalPc;
            activeCertSha256 = finalPc.certSha256;
            if (!finalPc.certSha256.isEmpty()) {
                TlsPinning.setActivePin(MainActivity.this, finalPc.certSha256);
            }
            final String baseUrl = buildPcBaseUrl(finalPc);

            // Fast Path: Already paired before? Verify token in <80ms -> connect with ZERO taps!
            String savedTok = getSavedPcToken(finalPc);
            if (!savedTok.isEmpty()) {
                try {
                    JSONObject st = httpJsonRequest(
                            baseUrl + "/api/auth/status?token=" + Uri.encode(savedTok),
                            "GET", null, finalPc.certSha256, 2200
                    );
                    if (gen != pairingGen) return;
                    if (st.optBoolean("authorized", false)) {
                        runOnUiThread(() -> loadPairedPc(finalPc, savedTok));
                        return;
                    }
                } catch (Exception ignored) {}
            }

            // First-Time Pairing Path: Effortless 1-Tap Approval on PC (plus optional 6-digit PIN right below!)
            try {
                JSONObject reqBody = new JSONObject();
                reqBody.put("deviceId", getOrCreateDeviceId());
                reqBody.put("model", getDeviceModelName());
                JSONObject pr = httpJsonRequest(baseUrl + "/api/pair/request", "POST", reqBody.toString(), finalPc.certSha256, 3500);
                if (gen != pairingGen) return;
                int code = pr.optInt("_httpCode", 500);
                String reqId = pr.optString("reqId", "");
                if (code != 200 || reqId.isEmpty()) {
                    String errMsg = pr.optString("error", "Could not start pairing — enter 6-digit PIN from PC Settings.");
                    evalJs("try{window.__knitShowPairing&&window.__knitShowPairing(" + JSONObject.quote(finalPc.host) + "," + JSONObject.quote(finalPc.ip) + "," + JSONObject.quote(errMsg) + ");}catch(e){}");
                    return;
                }

                evalJs("try{window.__knitShowPairing&&window.__knitShowPairing(" + JSONObject.quote(finalPc.host) + "," + JSONObject.quote(finalPc.ip) + ",'');}catch(e){}");

                long deadline = System.currentTimeMillis() + 90_000L;
                while (gen == pairingGen && System.currentTimeMillis() < deadline) {
                    try { Thread.sleep(700); } catch (InterruptedException ie) { return; }
                    if (gen != pairingGen) return;
                    try {
                        JSONObject poll = httpJsonRequest(
                                baseUrl + "/api/pair/poll?reqId=" + Uri.encode(reqId),
                                "GET", null, finalPc.certSha256, 2500
                        );
                        String st = poll.optString("status", "pending");
                        if ("approved".equals(st)) {
                            String tok = poll.optString("token", "");
                            if (!tok.isEmpty()) {
                                savePcToken(finalPc, tok);
                                runOnUiThread(() -> loadPairedPc(finalPc, tok));
                                return;
                            }
                        } else if ("denied".equals(st)) {
                            evalJs("try{window.__knitPairErr&&window.__knitPairErr('Connection denied on PC — retry or enter 6-digit PIN.');}catch(e){}");
                            return;
                        } else if ("expired".equals(st)) {
                            evalJs("try{window.__knitPairErr&&window.__knitPairErr('Pairing timed out — tap Retry or enter 6-digit PIN.');}catch(e){}");
                            return;
                        }
                    } catch (Exception ignored) {}
                }
                if (gen == pairingGen) {
                    evalJs("try{window.__knitPairErr&&window.__knitPairErr('Pairing timed out — tap Retry or enter 6-digit PIN.');}catch(e){}");
                }
            } catch (Exception ex) {
                if (gen == pairingGen) {
                    evalJs("try{window.__knitShowPairing&&window.__knitShowPairing(" + JSONObject.quote(finalPc.host) + "," + JSONObject.quote(finalPc.ip) + "," + JSONObject.quote("Tap Allow on PC or enter 6-digit PIN from PC Settings.") + ");}catch(e){}");
                }
            }
        }, "KnitPairConnect").start();
    }

    private void loadPairedPc(LanDiscoverer.DiscoveredPc pc, String tok) {
        if (pc == null || tok == null || tok.isEmpty()) return;
        ++pairingGen;
        discoverer.stop();
        connectedToPc = true;
        activeCertSha256 = pc.certSha256;
        if (!pc.certSha256.isEmpty()) {
            TlsPinning.setActivePin(this, pc.certSha256);
        }
        String url = buildPcBaseUrl(pc) + "/?token=" + Uri.encode(tok) + "&native=1";
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        prefs.edit()
                .putString(KEY_LAST_IP, pc.ip)
                .putInt(KEY_LAST_PORT, pc.httpPort)
                .putString(KEY_LAST_WEB_URL, url)
                .putString(KEY_LAST_CERT, pc.certSha256 != null ? pc.certSha256 : "")
                .apply();

        startLinkService(pc, tok);
        webView.loadUrl(url);
    }

    private void loadInternetTunnel(String originUrl, String tok, String hostLabel) {
        if (originUrl == null || originUrl.isEmpty()) return;
        ++pairingGen;
        discoverer.stop();
        connectedToPc = true;
        String cleanOrigin = originUrl.replaceAll("/+$", "");
        String finalUrl = (tok != null && !tok.isEmpty())
                ? (cleanOrigin + "/?token=" + Uri.encode(tok) + "&native=1")
                : (cleanOrigin + "/?native=1");

        // Start persistent background KnitLinkService over CA-verified WSS when token is present!
        if (tok != null && !tok.isEmpty()) {
            try {
                String wsBase = cleanOrigin.startsWith("https://")
                        ? ("wss://" + cleanOrigin.substring("https://".length()))
                        : ("ws://" + cleanOrigin.substring("http://".length()));
                String linkWsUrl = wsBase + "/ws?token=" + Uri.encode(tok) + "&role=link";
                Intent svc = new Intent(this, KnitLinkService.class);
                svc.setAction(KnitLinkService.ACTION_START);
                svc.putExtra(KnitLinkService.EXTRA_WS_URL, linkWsUrl);
                svc.putExtra(KnitLinkService.EXTRA_CERT_SHA256, "");
                svc.putExtra(KnitLinkService.EXTRA_PC_NAME, (hostLabel != null && !hostLabel.isEmpty()) ? hostLabel : "Remote PC");
                svc.putExtra(KnitLinkService.EXTRA_MODEL, getDeviceModelName());
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(svc);
                } else {
                    startService(svc);
                }
            } catch (Exception ignored) {}
        }
        try {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                    .putString(KEY_LAST_WEB_URL, finalUrl)
                    .putString(KEY_LAST_CERT, "")
                    .apply();
        } catch (Exception ignored) {}
        webView.loadUrl(finalUrl);
    }

    private static boolean isAllowedKnitUrl(String url) {
        return isPrivateLanUrl(url) || TlsPinning.isAllowedTunnelUrl(url);
    }

    private static String extractOrigin(String urlStr) {
        try {
            Uri u = Uri.parse(urlStr.trim());
            String scheme = u.getScheme();
            String host = u.getHost();
            int port = u.getPort();
            if (scheme == null || host == null) return "";
            return scheme.toLowerCase(Locale.US) + "://" + host.toLowerCase(Locale.US) + (port > 0 ? (":" + port) : "");
        } catch (Exception ignored) {
            return "";
        }
    }

    private void startLinkService(LanDiscoverer.DiscoveredPc pc, String tok) {
        if (pc == null || pc.ip == null || pc.ip.isEmpty() || tok == null || tok.isEmpty()) return;
        try {
            String linkWsUrl;
            if (!"127.0.0.1".equals(pc.ip) && pc.httpsPort > 0 && !pc.certSha256.isEmpty()) {
                linkWsUrl = "wss://" + pc.ip + ":" + pc.httpsPort + "/ws?token=" + Uri.encode(tok) + "&role=link";
            } else {
                int port = pc.httpPort > 0 ? pc.httpPort : 7777;
                linkWsUrl = "ws://" + pc.ip + ":" + port + "/ws?token=" + Uri.encode(tok) + "&role=link";
            }
            Intent svc = new Intent(this, KnitLinkService.class);
            svc.setAction(KnitLinkService.ACTION_START);
            svc.putExtra(KnitLinkService.EXTRA_WS_URL, linkWsUrl);
            svc.putExtra(KnitLinkService.EXTRA_CERT_SHA256, pc.certSha256);
            svc.putExtra(KnitLinkService.EXTRA_PC_NAME, pc.host != null && !pc.host.isEmpty() ? pc.host : pc.ip);
            svc.putExtra(KnitLinkService.EXTRA_MODEL, getDeviceModelName());
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(svc);
            } else {
                startService(svc);
            }
        } catch (Exception ignored) {}
    }

    private void stopLinkService() {
        try {
            Intent svc = new Intent(this, KnitLinkService.class);
            svc.setAction(KnitLinkService.ACTION_STOP);
            startService(svc);
        } catch (Exception ignored) {}
    }

    private void launchCameraService(String configJson) {
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            pendingCameraConfig = configJson;
            requestPermissions(new String[]{ Manifest.permission.CAMERA }, REQ_PERMS);
            return;
        }
        try {
            Intent svc = new Intent(this, KnitCameraService.class);
            svc.setAction(KnitCameraService.ACTION_START);
            svc.putExtra(KnitCameraService.EXTRA_CONFIG, configJson);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(svc);
            } else {
                startService(svc);
            }
        } catch (Exception ex) {
            onCamStatus("{\"running\":false,\"error\":" + JSONObject.quote("Camera service failed: " + ex.getMessage()) + "}");
        }
    }

    private void openExternal(String url) {
        if (url == null) return;
        String clean = url.trim();
        if (!clean.startsWith("https://") && !clean.startsWith("http://")) return;
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(clean));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception ignored) {}
    }

    private static boolean isPrivateLanUrl(String url) {
        if (url == null) return false;
        try {
            Uri u = Uri.parse(url.trim());
            String scheme = u.getScheme() != null ? u.getScheme().toLowerCase(Locale.US) : "";
            if (!"http".equals(scheme) && !"https".equals(scheme)) return false;
            if (u.getUserInfo() != null) return false;
            String host = u.getHost();
            return host != null && TlsPinning.isPrivateLanHost(host);
        } catch (Exception ignored) {
            return false;
        }
    }

    private void evalJs(String script) {
        runOnUiThread(() -> {
            if (webView != null) {
                try { webView.evaluateJavascript(script, null); } catch (Exception ignored) {}
            }
        });
    }

    @Override
    public void onCamStatus(String json) {
        try {
            JSONObject st = new JSONObject(json);
            int pw = st.optInt("previewWidth", 0);
            int ph = st.optInt("previewHeight", 0);
            if (pw <= 0 || ph <= 0) {
                pw = st.optInt("width", 1280);
                ph = st.optInt("height", 720);
            }
            if (pw > 0 && ph > 0) {
                final int newW = pw;
                final int newH = ph;
                runOnUiThread(() -> {
                    boolean changed = (newW != camVideoW || newH != camVideoH);
                    camVideoW = newW;
                    camVideoH = newH;
                    if (camPreviewView != null) {
                        if (changed && camPreviewView.isAvailable()) {
                            try {
                                SurfaceTexture stTex = camPreviewView.getSurfaceTexture();
                                if (stTex != null) stTex.setDefaultBufferSize(camVideoW, camVideoH);
                            } catch (Exception ignored) {}
                        }
                        applyPreviewTransform(camPreviewView.getWidth(), camPreviewView.getHeight());
                    }
                });
            }
            if (!st.optBoolean("running", false)) {
                runOnUiThread(() -> detachPreviewView(true));
            }
        } catch (Exception ignored) {}
        evalJs("try{window.__onKnitNativeCamStatus&&window.__onKnitNativeCamStatus(" + JSONObject.quote(json) + ");}catch(e){}");
    }

    private String getAppVersionLabel() {
        try {
            String vn = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            if (vn != null && !vn.trim().isEmpty()) return vn.trim();
        } catch (Throwable ignored) {}
        return "Knit v1.0.1 Beta";
    }

    private boolean isSelectorArabic() {
        return "ar".equalsIgnoreCase(getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_SELECTOR_LANG, "en"));
    }

    private void showSelectorScreen(String statusMsg, boolean forced) {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String savedLang = prefs.getString(KEY_SELECTOR_LANG, "en");
        if (!"ar".equalsIgnoreCase(savedLang)) savedLang = "en";
        String savedTunnelUrl = prefs.getString(KEY_TUNNEL_URL, "");
        String savedTunnelHost = prefs.getString(KEY_TUNNEL_HOST, "");
        String savedTailscaleUrl = prefs.getString(KEY_TAILSCALE_URL, "");
        boolean hasSavedRemote = (savedTunnelUrl != null && !savedTunnelUrl.isEmpty())
                || (savedTailscaleUrl != null && !savedTailscaleUrl.isEmpty());
        String remotePcLabel = (savedTunnelHost != null && !savedTunnelHost.isEmpty()) ? savedTunnelHost : "";
        String safeMsg = statusMsg.replace("<", "&lt;").replace(">", "&gt;");
        String verRaw = getAppVersionLabel();
        String safeVerBadge = verRaw
                .replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                .replace("Knit", "KNIT").replace("Beta", "BETA");
        String html = "<!doctype html><html lang='" + savedLang + "' dir='" + ("ar".equals(savedLang) ? "rtl" : "ltr") + "'><head><meta charset='utf-8'>"
                + "<meta name='viewport' content='width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no'>"
                + "<style>"
                + "*{box-sizing:border-box;margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Tahoma,Roboto,sans-serif;}"
                + "body{background:#0a0a0d;color:#f4f0e8;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px;}"
                + ".bg{position:fixed;inset:0;background:radial-gradient(circle at 50% 20%,rgba(220,38,52,0.22),transparent 58%),radial-gradient(circle at 80% 88%,rgba(14,165,233,0.12),transparent 50%);pointer-events:none;}"
                + ".card{position:relative;width:100%;max-width:396px;background:rgba(20,17,19,0.93);border:1px solid rgba(255,255,255,0.09);border-radius:24px;padding:22px 20px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.58);}"
                + ".lang-btn{position:absolute;top:15px;inset-inline-end:15px;display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:999px;background:rgba(232,59,74,0.16);border:1px solid rgba(232,59,74,0.44);color:#fff5f5;font-size:12px;font-weight:800;cursor:pointer;box-shadow:0 4px 14px rgba(232,59,74,0.22);transition:transform .14s,background .14s;}"
                + ".lang-btn:active{transform:scale(0.95);background:rgba(232,59,74,0.3);}"
                + ".lang-btn svg{width:14px;height:14px;color:#ff8e97;flex-shrink:0;}"
                + ".logo{width:62px;height:62px;margin:0 auto 10px;border-radius:17px;background:linear-gradient(145deg,#19161b,#0e0c10);border:1px solid rgba(232,59,74,0.38);display:flex;align-items:center;justify-content:center;box-shadow:0 0 28px rgba(232,59,74,0.26);}"
                + "h1{font-size:25px;font-weight:800;letter-spacing:0.5px;margin-bottom:2px;}"
                + ".ver{font-size:11px;color:#e83b4a;font-weight:700;letter-spacing:1.2px;margin-bottom:13px;}"
                + ".pulse-row{display:flex;align-items:center;justify-content:center;gap:10px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);border-radius:14px;padding:9px 13px;margin-bottom:12px;font-size:12.5px;color:#d6d0c7;}"
                + ".dot{width:9px;height:9px;border-radius:50%;background:#e83b4a;box-shadow:0 0 12px #e83b4a;animation:p 1.2s infinite ease-in-out;flex-shrink:0;}"
                + "@keyframes p{0%,100%{transform:scale(0.85);opacity:.55}50%{transform:scale(1.2);opacity:1}}"
                + ".pc-list{display:flex;flex-direction:column;gap:8px;margin:10px 0 12px;text-align:start;}"
                + ".pc-item{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;padding:12px 13px;border-radius:15px;background:rgba(255,255,255,0.05);border:1.5px solid rgba(232,59,74,0.28);color:#fff;cursor:pointer;text-align:start;transition:transform .14s,background .14s;}"
                + ".pc-item:active{transform:scale(0.98);background:rgba(232,59,74,0.18);}"
                + ".pc-name{font-size:14.5px;font-weight:800;color:#fff8ee;display:flex;align-items:center;gap:7px;flex-wrap:wrap;}"
                + ".pc-ip{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:#b5aca1;margin-top:4px;font-family:monospace;padding:2px 7px;border-radius:7px;background:rgba(255,255,255,0.05);border:1px dashed rgba(232,59,74,0.38);}"
                + ".pc-ip.shown{border-style:solid;color:#fda4af;}"
                + ".pc-tag{font-size:10px;font-weight:800;padding:2px 7px;border-radius:999px;background:rgba(16,185,129,0.16);color:#6ee7b7;border:1px solid rgba(16,185,129,0.35);}"
                + ".pc-go{font-size:12px;font-weight:800;padding:7px 12px;border-radius:10px;background:linear-gradient(135deg,#e83b4a,#b91c2b);color:#fff;flex-shrink:0;}"
                + ".rescan{background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);color:#e4ddd4;border-radius:11px;padding:7px 14px;font-size:12px;font-weight:700;cursor:pointer;margin-bottom:13px;}"
                + ".remote-box{background:linear-gradient(160deg,rgba(14,165,233,0.10),rgba(232,59,74,0.09));border:1.5px solid rgba(56,189,248,0.32);border-radius:18px;padding:14px 13px;margin:4px 0 13px;text-align:center;}"
                + ".remote-eyebrow{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:800;letter-spacing:0.2px;color:#7dd3fc;margin-bottom:9px;}"
                + ".remote-dot{width:7px;height:7px;border-radius:50%;background:#38bdf8;box-shadow:0 0 8px #38bdf8;}"
                + ".tunnel-btn{width:100%;display:flex;align-items:center;justify-content:center;gap:9px;padding:12px 15px;border-radius:13px;border:none;background:linear-gradient(135deg,#0284c7,#0f766e);color:#fff;font-size:14px;font-weight:800;cursor:pointer;box-shadow:0 8px 24px rgba(2,132,199,0.32);transition:transform .14s,opacity .14s;}"
                + ".tunnel-btn:active{transform:scale(0.98);}"
                + ".tunnel-btn:disabled{opacity:0.65;}"
                + ".remote-sub{font-size:11.5px;color:#b8c7d4;line-height:1.5;margin-top:8px;}"
                + ".remote-sub.synced{color:#6ee7b7;font-weight:700;}"
                + ".remote-tip{margin-top:9px;padding:8px 10px;border-radius:11px;background:rgba(245,158,11,0.10);border:1px solid rgba(251,191,36,0.32);font-size:11.3px;color:#fde68a;line-height:1.52;text-align:start;}"
                + ".remote-tip b{color:#fffbeb;}"
                + ".paste-toggle{margin-top:8px;background:none;border:none;color:#93c5fd;font-size:11.5px;font-weight:700;text-decoration:underline;cursor:pointer;padding:2px 4px;}"
                + ".remote-paste{display:none;gap:7px;margin-top:9px;}"
                + ".remote-paste.show{display:flex;}"
                + ".hint{font-size:11.5px;color:#9b948b;line-height:1.5;margin-bottom:10px;}"
                + ".manual{display:flex;gap:8px;margin-top:4px;}"
                + "input{flex:1;min-width:0;background:#121015;border:1px solid rgba(255,255,255,0.12);border-radius:12px;padding:9px 11px;color:#fff;font-size:13px;outline:none;}"
                + "input:focus{border-color:#e83b4a;}"
                + ".go-btn{background:linear-gradient(135deg,#e83b4a,#b91c2b);color:#fff;border:none;border-radius:12px;padding:9px 14px;font-weight:700;font-size:13px;cursor:pointer;flex-shrink:0;}"
                + ".err{color:#ff8a95;font-size:12px;margin-top:8px;min-height:16px;line-height:1.45;}"
                + ".err.ok{color:#6ee7b7;}"
                + ".pair-box{display:none;flex-direction:column;gap:10px;background:rgba(16,185,129,0.08);border:1.5px solid rgba(52,211,153,0.42);border-radius:16px;padding:15px 14px;margin:10px 0;text-align:center;}"
                + ".pair-box.show{display:flex;}"
                + ".pair-title{font-size:15px;font-weight:800;color:#fff8ee;}"
                + ".pair-desc{font-size:12.5px;color:#cbd5e1;line-height:1.55;}"
                + ".pair-pin-row{display:flex;gap:8px;margin-top:4px;}"
                + ".pair-pin-row input{text-align:center;letter-spacing:4px;font-weight:800;font-family:monospace;}"
                + ".pair-pin-row input::placeholder{letter-spacing:0;font-family:inherit;font-weight:600;}"
                + ".pair-cancel{background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);color:#cbd5e1;border-radius:10px;padding:8px 12px;font-size:12px;font-weight:700;cursor:pointer;}"
                + ".foot{margin-top:12px;font-size:11px;color:#6f6861;}"
                + "</style></head><body><div class='bg'></div><div class='card'>"
                + "<button type='button' class='lang-btn' id='btn-lang' title='Switch Language / تغيير اللغة'>"
                + "  <svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='12' cy='12' r='9'/><path d='M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18'/></svg>"
                + "  <span id='lang-lbl'>عربي</span>"
                + "</button>"
                + "<div class='logo'><svg width='38' height='38' viewBox='0 0 128 128'><circle cx='64' cy='64' r='44' fill='#E83B4A'/><path d='M42 32 L42 96 M44 64 L84 34 M56 56 L88 94' stroke='#FFFDF8' stroke-width='13' stroke-linecap='round' fill='none'/></svg></div>"
                + "<h1 dir='ltr'>Knit</h1><div class='ver' dir='ltr'>" + safeVerBadge + "</div>"
                + "<div class='pulse-row'><span class='dot'></span><span id='st'>" + safeMsg + "</span></div>"
                + "<div id='pair-box' class='pair-box'>"
                + "  <div class='pair-title' id='pair-title'></div>"
                + "  <div class='pair-desc' id='pair-desc'></div>"
                + "  <div class='pair-pin-row'><input id='pair-pin' type='password' inputmode='numeric' maxlength='12' dir='ltr'><button type='button' class='go-btn' id='btn-pair-pin'></button></div>"
                + "  <button type='button' class='pair-cancel' id='btn-pair-cancel'></button>"
                + "</div>"
                + "<div id='pc-list' class='pc-list'></div>"
                + "<button type='button' class='rescan' id='btn-rescan'></button>"
                + "<div class='remote-box'>"
                + "  <div class='remote-eyebrow'><span class='remote-dot'></span><span id='remote-eyebrow-txt'></span></div>"
                + "  <button type='button' class='tunnel-btn' id='btn-start-tunnel'>"
                + "    <svg width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.1' stroke-linecap='round' stroke-linejoin='round'><circle cx='12' cy='12' r='9'/><path d='M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18'/></svg>"
                + "    <span id='tunnel-btn-lbl'></span>"
                + "  </button>"
                + "  <div class='remote-sub" + (hasSavedRemote ? " synced" : "") + "' id='tunnel-sub'></div>"
                + "  <div class='remote-tip' id='remote-tip'></div>"
                + "  <button type='button' class='paste-toggle' id='btn-toggle-paste'></button>"
                + "  <div class='remote-paste' id='tunnel-paste-row'>"
                + "    <input id='tunnel-url' type='url' dir='ltr' placeholder='https://xxxx.trycloudflare.com/?token=...' value=''>"
                + "    <button type='button' class='go-btn' id='btn-tunnel-go'></button>"
                + "  </div>"
                + "</div>"
                + "<div class='hint' id='hint-txt'></div>"
                + "<div class='manual'><input id='ip' dir='ltr' value=''><button type='button' class='go-btn' id='btn-manual-go'></button></div>"
                + "<div id='err' class='err'></div>"
                + "<div class='foot' id='foot-txt'></div>"
                + "</div><script>"
                + "var FORCED=" + (forced ? "true" : "false") + ";"
                + "var HAS_SAVED_REMOTE=" + (hasSavedRemote ? "true" : "false") + ";"
                + "var SAVED_REMOTE_HOST=" + JSONObject.quote(remotePcLabel) + ";"
                + "var LANG=" + JSONObject.quote(savedLang) + ";"
                + "var LAST_PCS=[];"
                + "var PAIRING_HOST='';"
                + "var TUNNEL_BUSY=false;"
                + "var CUSTOM_ST=false;"
                + "var T={"
                + "  en:{"
                + "    langBtn:'عربي',"
                + "    searching:'Searching your Wi-Fi for Knit PCs...',"
                + "    noPc:'No Wi-Fi PC found — use Internet Tunnel if away!',"
                + "    foundMany:'Found {n} PCs — select your PC:',"
                + "    selectPc:'Select a PC to connect:',"
                + "    foundOne:'Found 1 PC — connecting...',"
                + "    lastUsed:'Last Used',"
                + "    tap:'(Tap)',"
                + "    connect:'Connect',"
                + "    connectingTo:'Connecting to {h}...',"
                + "    rescan:'Rescan Wi-Fi PCs',"
                + "    notHome:'Not at home? • 4G / 5G Remote',"
                + "    startTunnel:'Start Internet Tunnel',"
                + "    connectingTunnel:'Connecting Internet Tunnel...',"
                + "    startingTunnel:'Starting / connecting Internet Tunnel...',"
                + "    tunnelSub:'Control your PC from kilometers away over 4G/5G',"
                + "    tunnelSynced:'Synced PC: {h} • Tap above to connect from anywhere!',"
                + "    yourPc:'Your PC',"
                + "    tipHtml:'<b>Important:</b> Enable <b>Auto-start Internet Tunnel</b> in Knit PC Settings so you can connect anytime from outside home (0 Wi-Fi data used at home).',"
                + "    pasteToggle:'Have a tunnel link? Paste it here',"
                + "    go:'Go',"
                + "    hintHtml:'At home? Open <b>Knit</b> on your PC on the same Wi-Fi, or enter its local IP below:',"
                + "    ipPh:'Manual PC IP (hidden for privacy)',"
                + "    connecting:'Connecting...',"
                + "    verifyingPin:'Verifying PIN...',"
                + "    pairTitle:'Approve on {h}',"
                + "    pairWait:'Waiting for 1-tap approval on {h}...',"
                + "    pairDesc:'Tap <b>Allow</b> on your Windows PC screen once to pair securely forever — or enter your 6-digit PIN below:',"
                + "    pinPh:'6-digit PIN',"
                + "    unlock:'Unlock',"
                + "    backList:'Back to PC List',"
                + "    foot:'By Ammar Wael • Made In Egypt'"
                + "  },"
                + "  ar:{"
                + "    langBtn:'EN',"
                + "    searching:'جاري البحث عن أجهزة Knit على الواي فاي...',"
                + "    noPc:'لم يتم العثور على كمبيوتر على الواي فاي — استخدم رابط الإنترنت لو خارج البيت!',"
                + "    foundMany:'تم العثور على {n} أجهزة — اختر جهازك:',"
                + "    selectPc:'اختر الكمبيوتر للاتصال:',"
                + "    foundOne:'تم العثور على جهاز واحد — جاري الاتصال...',"
                + "    lastUsed:'آخر استخدام',"
                + "    tap:'(اضغط)',"
                + "    connect:'اتصال',"
                + "    connectingTo:'جاري الاتصال بـ {h}...',"
                + "    rescan:'إعادة البحث عن أجهزة الواي فاي',"
                + "    notHome:'خارج البيت؟ • تحكم عبر 4G / 5G',"
                + "    startTunnel:'تشغيل الاتصال عبر الإنترنت',"
                + "    connectingTunnel:'جاري الاتصال عبر الإنترنت...',"
                + "    startingTunnel:'جاري تشغيل / الاتصال عبر رابط الإنترنت...',"
                + "    tunnelSub:'تحكم في كمبيوترك عن بُعد من على بُعد كيلومترات عبر 4G/5G',"
                + "    tunnelSynced:'الجهاز المتزامن: {h} • اضغط بالأعلى للاتصال من أي مكان!',"
                + "    yourPc:'كمبيوترك',"
                + "    tipHtml:'<b>ملاحظة مهمة:</b> فعّل خيار <b>تشغيل رابط الإنترنت تلقائياً (Auto-start Internet Tunnel)</b> من إعدادات Knit على الكمبيوتر عشان تقدر تتصل بجهازك في أي وقت ومن أي مكان وأنت خارج البيت (لا يسحب أي باقة نت وأنت على الواي فاي في البيت).',"
                + "    pasteToggle:'معاك رابط إنترنت جاهز؟ الصقه هنا',"
                + "    go:'اتصال',"
                + "    hintHtml:'في البيت؟ افتح <b>Knit</b> على الكمبيوتر على نفس الواي فاي، أو اكتب عنوان الـ IP المحلي بالأسفل:',"
                + "    ipPh:'IP الكمبيوتر اليدوي (مخفي)',"
                + "    connecting:'جاري الاتصال...',"
                + "    verifyingPin:'جاري التحقق من رمز PIN...',"
                + "    pairTitle:'وافق على الاتصال من {h}',"
                + "    pairWait:'في انتظار موافقتك بضغطة واحدة على {h}...',"
                + "    pairDesc:'اضغط <b>سماح (Allow)</b> على شاشة الكمبيوتر لمرة واحدة فقط للاقتران الآمن الدائم — أو أدخل رمز الحماية PIN (6 أرقام) بالأسفل:',"
                + "    pinPh:'رمز PIN (6 أرقام)',"
                + "    unlock:'دخول',"
                + "    backList:'الرجوع لقائمة الأجهزة',"
                + "    foot:'تطوير Ammar Wael • صُنع في مصر'"
                + "  }"
                + "};"
                + "function tr(k){return (T[LANG]||T.en)[k]||T.en[k]||k;}"
                + "function esc(s){return String(s||'').replace(/[&<>\"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'}[c];});}"
                + "function applyUiLang(){"
                + "  document.documentElement.lang=LANG;"
                + "  document.documentElement.dir=(LANG==='ar'?'rtl':'ltr');"
                + "  document.getElementById('lang-lbl').textContent=tr('langBtn');"
                + "  document.getElementById('btn-rescan').textContent=tr('rescan');"
                + "  document.getElementById('remote-eyebrow-txt').textContent=tr('notHome');"
                + "  document.getElementById('tunnel-btn-lbl').textContent=TUNNEL_BUSY?tr('connectingTunnel'):tr('startTunnel');"
                + "  var hostLbl=SAVED_REMOTE_HOST||tr('yourPc');"
                + "  document.getElementById('tunnel-sub').textContent=HAS_SAVED_REMOTE?tr('tunnelSynced').replace('{h}',hostLbl):tr('tunnelSub');"
                + "  document.getElementById('remote-tip').innerHTML=tr('tipHtml');"
                + "  document.getElementById('btn-toggle-paste').textContent=tr('pasteToggle');"
                + "  document.getElementById('btn-tunnel-go').textContent=tr('go');"
                + "  document.getElementById('hint-txt').innerHTML=tr('hintHtml');"
                + "  document.getElementById('ip').placeholder=tr('ipPh');"
                + "  document.getElementById('btn-manual-go').textContent=tr('connect');"
                + "  document.getElementById('pair-desc').innerHTML=tr('pairDesc');"
                + "  document.getElementById('pair-pin').placeholder=tr('pinPh');"
                + "  document.getElementById('btn-pair-pin').textContent=tr('unlock');"
                + "  document.getElementById('btn-pair-cancel').textContent=tr('backList');"
                + "  document.getElementById('foot-txt').textContent=tr('foot');"
                + "  if(PAIRING_HOST){document.getElementById('pair-title').textContent=tr('pairTitle').replace('{h}',PAIRING_HOST);document.getElementById('st').textContent=tr('pairWait').replace('{h}',PAIRING_HOST);}"
                + "  else if(!CUSTOM_ST){renderPcList(LAST_PCS,true);}"
                + "}"
                + "function renderPcList(list,keepSearchingIfEmpty){"
                + "  LAST_PCS=Array.isArray(list)?list:[];"
                + "  var box=document.getElementById('pc-list');"
                + "  var st=document.getElementById('st');"
                + "  if(!LAST_PCS.length){box.innerHTML='';st.textContent=keepSearchingIfEmpty?tr('searching'):tr('noPc');return;}"
                + "  st.textContent=LAST_PCS.length>1?tr('foundMany').replace('{n}',String(LAST_PCS.length)):(FORCED?tr('selectPc'):tr('foundOne'));"
                + "  box.innerHTML=LAST_PCS.map(function(p){"
                + "    var tag=p.lastUsed?'<span class=\"pc-tag\">'+esc(tr('lastUsed'))+'</span>':'';"
                + "    return '<button type=\"button\" class=\"pc-item\" data-ip=\"'+esc(p.ip)+'\" data-host=\"'+esc(p.host)+'\"><div><div class=\"pc-name\">'+esc(p.host)+tag+'</div><div class=\"pc-ip\" dir=\"ltr\" data-ip=\"'+esc(p.ip)+'\" data-shown=\"0\">&#8226;&#8226;&#8226;.&#8226;&#8226;&#8226;.&#8226;&#8226;&#8226;.&#8226;&#8226;&#8226; <span style=\"font-size:10px;opacity:.75;font-family:sans-serif\">'+esc(tr('tap'))+'</span></div></div><span class=\"pc-go\">'+esc(tr('connect'))+'</span></button>';"
                + "  }).join('');"
                + "}"
                + "window.__knitSetStatus=function(m){CUSTOM_ST=true;document.getElementById('st').textContent=m||tr('connecting');};"
                + "window.__knitTunnelState=function(busy,msg,isOk,showPaste){"
                + "  TUNNEL_BUSY=!!busy;"
                + "  var b=document.getElementById('btn-start-tunnel');"
                + "  var l=document.getElementById('tunnel-btn-lbl');"
                + "  var e=document.getElementById('err');"
                + "  if(b)b.disabled=TUNNEL_BUSY;"
                + "  if(l)l.textContent=TUNNEL_BUSY?tr('connectingTunnel'):tr('startTunnel');"
                + "  if(e){e.className=isOk?'err ok':'err';e.textContent=msg||'';}"
                + "  if(showPaste){document.getElementById('tunnel-paste-row').className='remote-paste show';}"
                + "};"
                + "window.__knitShowPairing=function(host,ip,errMsg){"
                + "  PAIRING_HOST=host||'PC';"
                + "  document.getElementById('pair-box').className='pair-box show';"
                + "  document.getElementById('pair-title').textContent=tr('pairTitle').replace('{h}',PAIRING_HOST);"
                + "  document.getElementById('st').textContent=tr('pairWait').replace('{h}',PAIRING_HOST);"
                + "  var e=document.getElementById('err');e.className='err';e.textContent=errMsg||'';"
                + "};"
                + "window.__knitPairErr=function(m){var e=document.getElementById('err');e.className='err';e.textContent=m||'';};"
                + "window.__knitRenderPcs=function(list){CUSTOM_ST=false;renderPcList(list,false);};"
                + "document.getElementById('btn-lang').addEventListener('click',function(){"
                + "  LANG=(LANG==='ar'?'en':'ar');"
                + "  try{localStorage.setItem('nexus_lang',LANG);}catch(e){}"
                + "  try{window.KnitNative.setSelectorLang(LANG);}catch(e){}"
                + "  applyUiLang();"
                + "});"
                + "document.getElementById('pc-list').addEventListener('click',function(ev){"
                + "  var ipEl=ev.target.closest('.pc-ip');"
                + "  if(ipEl){"
                + "    ev.stopPropagation();"
                + "    var s=ipEl.getAttribute('data-shown')==='1';"
                + "    ipEl.setAttribute('data-shown',s?'0':'1');"
                + "    ipEl.className='pc-ip'+(s?'':' shown');"
                + "    ipEl.innerHTML=s?'&#8226;&#8226;&#8226;.&#8226;&#8226;&#8226;.&#8226;&#8226;&#8226;.&#8226;&#8226;&#8226; <span style=\"font-size:10px;opacity:.75;font-family:sans-serif\">'+esc(tr('tap'))+'</span>':esc(ipEl.getAttribute('data-ip'));"
                + "    return;"
                + "  }"
                + "  var btn=ev.target.closest('.pc-item');"
                + "  if(!btn)return;"
                + "  var ip=btn.getAttribute('data-ip')||'';"
                + "  var host=btn.getAttribute('data-host')||'PC';"
                + "  CUSTOM_ST=true;"
                + "  document.getElementById('st').textContent=tr('connectingTo').replace('{h}',host);"
                + "  document.getElementById('err').textContent='';"
                + "  window.KnitNative.selectDiscoveredPc(ip);"
                + "});"
                + "document.getElementById('btn-rescan').addEventListener('click',function(){window.KnitNative.rescanPcs();});"
                + "document.getElementById('btn-start-tunnel').addEventListener('click',function(){"
                + "  var pasted=(document.getElementById('tunnel-url').value||'').trim();"
                + "  window.__knitTunnelState(true,tr('startingTunnel'),false,false);"
                + "  window.KnitNative.handleInternetTunnelAction(pasted);"
                + "});"
                + "document.getElementById('btn-toggle-paste').addEventListener('click',function(){"
                + "  var r=document.getElementById('tunnel-paste-row');"
                + "  r.className=r.className.indexOf('show')>=0?'remote-paste':'remote-paste show';"
                + "  if(r.className.indexOf('show')>=0)document.getElementById('tunnel-url').focus();"
                + "});"
                + "document.getElementById('btn-tunnel-go').addEventListener('click',function(){"
                + "  var v=(document.getElementById('tunnel-url').value||'').trim();"
                + "  if(!v)return;"
                + "  window.__knitTunnelState(true,tr('connectingTunnel'),false,true);"
                + "  window.KnitNative.handleInternetTunnelAction(v);"
                + "});"
                + "document.getElementById('btn-manual-go').addEventListener('click',function(){var v=document.getElementById('ip').value.trim();if(!v)return;var e=document.getElementById('err');e.className='err';e.textContent=tr('connecting');window.KnitNative.connectManualIp(v);});"
                + "document.getElementById('btn-pair-pin').addEventListener('click',function(){var p=document.getElementById('pair-pin').value.trim();if(!p)return;var e=document.getElementById('err');e.className='err';e.textContent=tr('verifyingPin');window.KnitNative.submitPairingPin(p);});"
                + "document.getElementById('btn-pair-cancel').addEventListener('click',function(){PAIRING_HOST='';document.getElementById('pair-box').className='pair-box';window.KnitNative.rescanPcs();});"
                + "window.__knitManualErr=function(m){var e=document.getElementById('err');e.className='err';e.textContent=m||'';};"
                + "applyUiLang();"
                + "</script></body></html>";
        webView.loadDataWithBaseURL("http://localhost/", html, "text/html", "UTF-8", null);
    }

    private final class KnitBridge {
        @JavascriptInterface
        public String getDeviceModel() {
            String m = Build.MANUFACTURER != null ? Build.MANUFACTURER.trim() : "";
            String d = Build.MODEL != null ? Build.MODEL.trim() : "Android";
            if (!m.isEmpty() && !d.toLowerCase(Locale.US).startsWith(m.toLowerCase(Locale.US))) {
                return m.substring(0, 1).toUpperCase(Locale.US) + m.substring(1) + " " + d;
            }
            return d;
        }

        @JavascriptInterface
        public String getAppVersion() {
            return getAppVersionLabel();
        }

        @JavascriptInterface
        public String getBatteryStatus() {
            try {
                Intent bi = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                if (bi == null) return "";
                int lvl = bi.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = bi.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
                if (lvl < 0 || scale <= 0) return "";
                int pct = Math.max(0, Math.min(100, Math.round((lvl * 100f) / scale)));
                int status = bi.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                int plugged = bi.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);
                boolean charging = (status == BatteryManager.BATTERY_STATUS_CHARGING
                        || status == BatteryManager.BATTERY_STATUS_FULL
                        || plugged > 0);
                JSONObject obj = new JSONObject();
                obj.put("level", pct);
                obj.put("charging", charging);
                return obj.toString();
            } catch (Exception ignored) {
                return "";
            }
        }

        @JavascriptInterface
        public boolean isAccessibilityEnabled() {
            return false;
        }

        @JavascriptInterface
        public void openAccessibilitySettings() {
            // Accessibility service intentionally omitted so sideloaded APK passes Google Play Protect Enhanced Fraud Protection cleanly
        }

        @JavascriptInterface
        public void selectDiscoveredPc(String ip) {
            if (ip == null || ip.trim().isEmpty()) return;
            LanDiscoverer.DiscoveredPc picked;
            synchronized (discoveredMap) {
                picked = discoveredMap.get(ip.trim());
            }
            if (picked != null) {
                runOnUiThread(() -> connectToPc(picked));
            } else {
                connectManualIp(ip);
            }
        }

        @JavascriptInterface
        public void rescanPcs() {
            runOnUiThread(() -> {
                ++pairingGen;
                pairingTargetPc = null;
                connectedToPc = false;
                showSelectorScreen("Scanning Wi-Fi for all Knit PCs...", true);
                startAutoDiscovery(true);
            });
        }

        @JavascriptInterface
        public void openPcSelector() {
            runOnUiThread(() -> {
                ++pairingGen;
                pairingTargetPc = null;
                try { getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove(KEY_LAST_WEB_URL).apply(); } catch (Exception ignored) {}
                detachPreviewView(true);
                // Stop active camera/screen streams cleanly before switching PCs!
                try {
                    Intent camStop = new Intent(MainActivity.this, KnitCameraService.class);
                    camStop.setAction(KnitCameraService.ACTION_STOP);
                    startService(camStop);
                } catch (Exception ignored) {}
                try {
                    Intent scrStop = new Intent(MainActivity.this, KnitScreenService.class);
                    scrStop.setAction(KnitScreenService.ACTION_STOP);
                    startService(scrStop);
                } catch (Exception ignored) {}
                stopLinkService();
                if (landscapeFullscreen) applyLandscapeFullscreen(false);
                connectedToPc = false;
                showSelectorScreen("Scanning Wi-Fi for all Knit PCs...", true);
                startAutoDiscovery(true);
            });
        }

        @JavascriptInterface
        public void setSelectorLang(String lang) {
            String clean = "ar".equalsIgnoreCase(lang) ? "ar" : "en";
            try {
                getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_SELECTOR_LANG, clean).apply();
            } catch (Exception ignored) {}
            KnitLinkService.refreshNotification(MainActivity.this);
        }

        @JavascriptInterface
        public void saveRemoteTunnel(String publicUrl, String tok, String pcHost, String tailscaleUrl) {
            try {
                SharedPreferences.Editor ed = getSharedPreferences(PREFS, MODE_PRIVATE).edit();
                if (publicUrl != null && !publicUrl.trim().isEmpty() && TlsPinning.isAllowedTunnelUrl(publicUrl.trim())) {
                    ed.putString(KEY_TUNNEL_URL, extractOrigin(publicUrl.trim()));
                }
                if (tok != null && !tok.trim().isEmpty()) {
                    ed.putString(KEY_TUNNEL_TOKEN, tok.trim());
                }
                if (pcHost != null && !pcHost.trim().isEmpty()) {
                    ed.putString(KEY_TUNNEL_HOST, pcHost.trim());
                }
                if (tailscaleUrl != null && !tailscaleUrl.trim().isEmpty() && TlsPinning.isAllowedTunnelUrl(tailscaleUrl.trim())) {
                    ed.putString(KEY_TAILSCALE_URL, extractOrigin(tailscaleUrl.trim()));
                }
                ed.apply();
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void handleInternetTunnelAction(String pastedUrl) {
            final String rawInput = pastedUrl != null ? pastedUrl.trim() : "";
            new Thread(() -> {
                SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);

                // 1) User pasted an explicit Internet Tunnel URL (https://xxxx.trycloudflare.com/?token=... or Tailscale)
                if (!rawInput.isEmpty()) {
                    String normalized = (rawInput.startsWith("http://") || rawInput.startsWith("https://"))
                            ? rawInput
                            : ("https://" + rawInput);
                    if (!TlsPinning.isAllowedTunnelUrl(normalized)) {
                        String badMsg = isSelectorArabic()
                                ? "أدخل رابط إنترنت صحيح من Knit (https://*.trycloudflare.com) أو عنوان Tailscale."
                                : "Enter a valid Knit Cloudflare (https://*.trycloudflare.com) or Tailscale link.";
                        evalJs("try{window.__knitTunnelState&&window.__knitTunnelState(false," + JSONObject.quote(badMsg) + ",false,true);}catch(e){}");
                        return;
                    }
                    String origin = extractOrigin(normalized);
                    String tok = "";
                    try {
                        String qt = Uri.parse(normalized).getQueryParameter("token");
                        if (qt != null && !qt.trim().isEmpty()) tok = qt.trim();
                    } catch (Exception ignored) {}
                    if (tok.isEmpty()) tok = prefs.getString(KEY_TUNNEL_TOKEN, "");
                    try {
                        String probeUrl = origin + "/api/auth/status" + (!tok.isEmpty() ? ("?token=" + Uri.encode(tok)) : "");
                        JSONObject st = httpJsonRequest(probeUrl, "GET", null, "", 6000);
                        int code = st.optInt("_httpCode", 0);
                        if (code == 200) {
                            String hostLbl = st.optString("hostname", prefs.getString(KEY_TUNNEL_HOST, "Remote PC"));
                            boolean authOk = st.optBoolean("authorized", false);
                            SharedPreferences.Editor ed = prefs.edit().putString(KEY_TUNNEL_URL, origin);
                            if (authOk && !tok.isEmpty()) ed.putString(KEY_TUNNEL_TOKEN, tok);
                            if (!hostLbl.isEmpty()) ed.putString(KEY_TUNNEL_HOST, hostLbl);
                            ed.apply();
                            final String fOrigin = origin;
                            final String fTok = authOk ? tok : "";
                            final String fHost = hostLbl;
                            runOnUiThread(() -> loadInternetTunnel(fOrigin, fTok, fHost));
                            return;
                        }
                    } catch (Exception ignored) {}
                    String unreachMsg = isSelectorArabic()
                            ? "تعذّر الوصول لرابط الإنترنت ده — تأكد إن الـ Tunnel شغال على الكمبيوتر."
                            : "Could not reach that Internet Tunnel — make sure Knit Tunnel is running on your PC.";
                    evalJs("try{window.__knitTunnelState&&window.__knitTunnelState(false," + JSONObject.quote(unreachMsg) + ",false,true);}catch(e){}");
                    return;
                }

                // 2) Button tapped directly (no pasted URL):
                //    2A) If a paired LAN PC is currently reachable (user is at home about to leave!) -> START its Internet Tunnel in 1 tap!
                LanDiscoverer.DiscoveredPc lanPc = null;
                synchronized (discoveredMap) {
                    for (LanDiscoverer.DiscoveredPc p : discoveredMap.values()) {
                        if (p != null && !"127.0.0.1".equals(p.ip) && !getSavedPcToken(p).isEmpty()) {
                            lanPc = p;
                            break;
                        }
                    }
                }
                if (lanPc == null) {
                    String lastIp = prefs.getString(KEY_LAST_IP, "");
                    if (lastIp != null && !lastIp.isEmpty() && !"127.0.0.1".equals(lastIp)) {
                        LanDiscoverer.DiscoveredPc probed = LanDiscoverer.probePc(lastIp, 7777, 7778);
                        if (probed != null && !getSavedPcToken(probed).isEmpty()) lanPc = probed;
                    }
                }
                if (lanPc != null) {
                    String tok = getSavedPcToken(lanPc);
                    if (!lanPc.certSha256.isEmpty()) TlsPinning.setActivePin(MainActivity.this, lanPc.certSha256);
                    try {
                        evalJs("try{window.__knitTunnelState&&window.__knitTunnelState(true," + JSONObject.quote("Starting Cloudflare Tunnel on " + lanPc.host + "...") + ",false,false);}catch(e){}");
                        JSONObject tun = httpJsonRequest(
                                buildPcBaseUrl(lanPc) + "/api/tunnel/start",
                                "POST", "{}", lanPc.certSha256, 15000, tok
                        );
                        String pubUrl = tun.optString("publicUrl", "");
                        String tsUrl = tun.optString("tailscaleUrl", "");
                        if (pubUrl != null && !pubUrl.isEmpty() && TlsPinning.isAllowedTunnelUrl(pubUrl)) {
                            String origin = extractOrigin(pubUrl);
                            SharedPreferences.Editor ed = prefs.edit()
                                    .putString(KEY_TUNNEL_URL, origin)
                                    .putString(KEY_TUNNEL_TOKEN, tok)
                                    .putString(KEY_TUNNEL_HOST, lanPc.host);
                            if (tsUrl != null && !tsUrl.isEmpty() && TlsPinning.isAllowedTunnelUrl(tsUrl)) {
                                ed.putString(KEY_TAILSCALE_URL, extractOrigin(tsUrl));
                            }
                            ed.apply();
                            final String fullLink = origin + "/?token=" + Uri.encode(tok);
                            final String fHost = lanPc.host;
                            runOnUiThread(() -> {
                                try {
                                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                                    if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("Knit Internet Tunnel", fullLink));
                                    Toast.makeText(MainActivity.this, "Internet Tunnel Live & Saved for 4G/5G!", Toast.LENGTH_LONG).show();
                                } catch (Exception ignored) {}
                                loadInternetTunnel(origin, tok, fHost);
                            });
                            return;
                        }
                        String errMsg = tun.optString("error", "Could not start Cloudflare Tunnel on PC (make sure cloudflared is installed).");
                        evalJs("try{window.__knitTunnelState&&window.__knitTunnelState(false," + JSONObject.quote(errMsg) + ",false,true);}catch(e){}");
                        return;
                    } catch (Exception ignored) {}
                }

                //    2B) User is ALREADY OUTSIDE HOME (4G/5G) -> Try connecting to synced Cloudflare Tunnel or Tailscale URL in 1 tap!
                String savedTun = prefs.getString(KEY_TUNNEL_URL, "");
                String savedTs = prefs.getString(KEY_TAILSCALE_URL, "");
                String savedTok = prefs.getString(KEY_TUNNEL_TOKEN, "");
                String savedHost = prefs.getString(KEY_TUNNEL_HOST, "Remote PC");
                String[] candidates = new String[]{ savedTun, savedTs };
                for (String cand : candidates) {
                    if (cand == null || cand.isEmpty() || !TlsPinning.isAllowedTunnelUrl(cand)) continue;
                    try {
                        String origin = extractOrigin(cand);
                        String probeUrl = origin + "/api/auth/status" + (!savedTok.isEmpty() ? ("?token=" + Uri.encode(savedTok)) : "");
                        JSONObject st = httpJsonRequest(probeUrl, "GET", null, "", 5500);
                        if (st.optInt("_httpCode", 0) == 200) {
                            boolean authOk = st.optBoolean("authorized", false);
                            String h = st.optString("hostname", savedHost);
                            final String fOrigin = origin;
                            final String fTok = authOk ? savedTok : "";
                            final String fHost = h;
                            runOnUiThread(() -> loadInternetTunnel(fOrigin, fTok, fHost));
                            return;
                        }
                    } catch (Exception ignored) {}
                }

                //    2C) No synced tunnel reachable yet -> reveal Paste Link box with clear instructions!
                boolean ar = isSelectorArabic();
                String msg = (savedTun != null && !savedTun.isEmpty())
                        ? (ar
                            ? "رابط الإنترنت المحفوظ غير متاح حالياً — الصق أحدث رابط بالأسفل أو تأكد من تفعيل خيار «تشغيل رابط الإنترنت تلقائياً» في إعدادات الكمبيوتر."
                            : "Saved Internet Tunnel is offline — paste your latest Knit Tunnel link below (or enable Auto-Start Tunnel on PC).")
                        : (ar
                            ? "الصق رابط الإنترنت من Knit بالأسفل — أو فعّل خيار «تشغيل رابط الإنترنت تلقائياً» من إعدادات الكمبيوتر قبل مغادرة البيت!"
                            : "Paste your Knit Internet Tunnel link below — or turn on 'Auto-start Internet Tunnel' in Knit PC Settings before leaving home!");
                evalJs("try{window.__knitTunnelState&&window.__knitTunnelState(false," + JSONObject.quote(msg) + ",false,true);}catch(e){}");
            }, "KnitInternetTunnel").start();
        }

        @JavascriptInterface
        public void submitPairingPin(String pin) {
            final LanDiscoverer.DiscoveredPc target = pairingTargetPc;
            if (target == null || pin == null || pin.trim().isEmpty()) return;
            final String cleanPin = pin.trim();
            new Thread(() -> {
                try {
                    JSONObject body = new JSONObject();
                    body.put("pin", cleanPin);
                    JSONObject r = httpJsonRequest(buildPcBaseUrl(target) + "/api/auth/pin", "POST", body.toString(), target.certSha256, 3500);
                    int code = r.optInt("_httpCode", 500);
                    if (code == 200 && r.optBoolean("ok", false)) {
                        String tok = r.optString("token", "");
                        if (!tok.isEmpty()) {
                            savePcToken(target, tok);
                            runOnUiThread(() -> loadPairedPc(target, tok));
                            return;
                        }
                    }
                    String err = r.optString("error", code == 429 ? "Too many attempts — wait a few minutes." : "Invalid PIN — check Knit Settings on PC.");
                    evalJs("try{window.__knitPairErr&&window.__knitPairErr(" + JSONObject.quote(err) + ");}catch(e){}");
                } catch (Exception ex) {
                    evalJs("try{window.__knitPairErr&&window.__knitPairErr('Could not verify PIN — check Wi-Fi.');}catch(e){}");
                }
            }, "KnitPinVerify").start();
        }

        @JavascriptInterface
        public void connectManualIp(String ip) {
            if (ip == null || ip.trim().isEmpty()) return;
            final String clean = ip.trim().replace("http://", "").replace("https://", "").split(":")[0].split("/")[0];
            if (!TlsPinning.isValidIpv4(clean) || !TlsPinning.isPrivateLanHost(clean)) {
                evalJs("try{window.__knitManualErr&&window.__knitManualErr('Enter a valid local Wi-Fi IPv4 address (e.g. 192.168.1.5)');}catch(e){}");
                return;
            }
            new Thread(() -> {
                LanDiscoverer.DiscoveredPc pc = LanDiscoverer.probePc(clean, 7777, 7778);
                if (pc != null) {
                    runOnUiThread(() -> connectToPc(pc));
                } else {
                    evalJs("try{window.__knitManualErr&&window.__knitManualErr(" + JSONObject.quote("Could not find Knit on " + clean + " — check PC app & Wi-Fi") + ");}catch(e){}");
                }
            }).start();
        }

        @JavascriptInterface
        public void reconnectPc() {
            openPcSelector();
        }

        @JavascriptInterface
        public String getClipboardText() {
            final String[] result = new String[]{ "" };
            Runnable readTask = () -> {
                try {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null && cm.hasPrimaryClip()) {
                        ClipData cd = cm.getPrimaryClip();
                        if (cd != null && cd.getItemCount() > 0) {
                            CharSequence cs = cd.getItemAt(0).coerceToText(MainActivity.this);
                            if (cs != null) result[0] = cs.toString();
                        }
                    }
                } catch (Exception ignored) {}
            };
            if (Looper.myLooper() == Looper.getMainLooper()) {
                readTask.run();
                return result[0];
            }
            final CountDownLatch latch = new CountDownLatch(1);
            runOnUiThread(() -> {
                try { readTask.run(); } finally { latch.countDown(); }
            });
            try { latch.await(900, TimeUnit.MILLISECONDS); } catch (InterruptedException ignored) {}
            return result[0];
        }

        @JavascriptInterface
        public void setClipboardText(String text) {
            runOnUiThread(() -> {
                try {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null && text != null) {
                        lastClipWrittenFromPc = text;
                        cm.setPrimaryClip(ClipData.newPlainText("Knit", text));
                    }
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public String getClipboardRich() {
            final JSONObject out = new JSONObject();
            KnitClipProvider.RichClip rc = KnitClipProvider.readClipboardRich(MainActivity.this);
            if ("empty".equals(rc.kind) && Looper.myLooper() != Looper.getMainLooper()) {
                final KnitClipProvider.RichClip[] box = new KnitClipProvider.RichClip[]{ rc };
                final CountDownLatch latch = new CountDownLatch(1);
                runOnUiThread(() -> {
                    try { box[0] = KnitClipProvider.readClipboardRich(MainActivity.this); } finally { latch.countDown(); }
                });
                try { latch.await(3500, TimeUnit.MILLISECONDS); } catch (InterruptedException ignored) {}
                rc = box[0];
            }
            try {
                out.put("kind", rc.kind);
                out.put("text", rc.text);
                out.put("imageBase64", rc.imageBase64);
                out.put("mime", rc.mime);
            } catch (Exception ignored) {}
            return out.toString();
        }

        @JavascriptInterface
        public boolean setClipboardImage(String base64, String mime) {
            if (base64 == null || base64.isEmpty()) return false;
            if (Looper.myLooper() == Looper.getMainLooper()) {
                return KnitClipProvider.writeImageToClipboard(MainActivity.this, base64, mime);
            }
            final boolean[] ok = new boolean[]{ false };
            final CountDownLatch latch = new CountDownLatch(1);
            runOnUiThread(() -> {
                try { ok[0] = KnitClipProvider.writeImageToClipboard(MainActivity.this, base64, mime); } finally { latch.countDown(); }
            });
            try { latch.await(3500, TimeUnit.MILLISECONDS); } catch (InterruptedException ignored) {}
            return ok[0];
        }

        @JavascriptInterface
        public String getPhoneDestFolderInfo() {
            return buildPhoneDestInfoJson().toString();
        }

        @JavascriptInterface
        public String setPhoneDestPreset(String preset) {
            String clean = "downloads";
            if ("pictures".equals(preset) || "movies".equals(preset) || "documents".equals(preset)) {
                clean = preset;
            }
            getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                    .putString(KEY_FT_DEST_PRESET, clean)
                    .remove(KEY_FT_DEST_TREE_URI)
                    .remove(KEY_FT_DEST_TREE_LABEL)
                    .apply();
            return buildPhoneDestInfoJson().toString();
        }

        @JavascriptInterface
        public void pickPhoneDestFolder() {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                            | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                            | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                            | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
                    startActivityForResult(i, REQ_PICK_DEST_FOLDER);
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public String pickFolderToQueue() {
            if (lanTransferEngine.isBusy()) return "BUSY";
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
                    startActivityForResult(i, REQ_PICK_UPLOAD_FOLDER);
                } catch (Exception ignored) {}
            });
            return "OK";
        }

        @JavascriptInterface
        public String pickFilesToQueue() {
            return pickFilesToQueueWithKind("document");
        }

        @JavascriptInterface
        public String pickFilesToQueueWithKind(String kind) {
            if (lanTransferEngine.isBusy()) return "BUSY";
            final String mode = (kind != null ? kind.trim().toLowerCase(Locale.US) : "document");
            if ("folder".equals(mode)) {
                return pickFolderToQueue();
            }
            runOnUiThread(() -> {
                // 1) WhatsApp-style Native Gallery / Photos / Videos Picker (Android 13+ MediaStore Photo Picker!)
                if ("gallery".equals(mode) || "image".equals(mode) || "video".equals(mode)) {
                    if (Build.VERSION.SDK_INT >= 33) {
                        try {
                            Intent photoPicker = new Intent(MediaStore.ACTION_PICK_IMAGES);
                            if ("image".equals(mode)) photoPicker.setType("image/*");
                            else if ("video".equals(mode)) photoPicker.setType("video/*");
                            int maxLimit = 100;
                            try { maxLimit = Math.min(100, Math.max(2, MediaStore.getPickImagesMaxLimit())); } catch (Exception ignored) {}
                            photoPicker.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, maxLimit);
                            startActivityForResult(photoPicker, REQ_PICK_FILES_STAGE);
                            return;
                        } catch (Exception ignored) {}
                    }
                    // Android 7-12 (e.g. Samsung Note 8) & OEM fallback: native multi-select Gallery/Media picker
                    try {
                        Intent media = new Intent(Intent.ACTION_GET_CONTENT);
                        media.addCategory(Intent.CATEGORY_OPENABLE);
                        if ("image".equals(mode)) {
                            media.setType("image/*");
                        } else if ("video".equals(mode)) {
                            media.setType("video/*");
                        } else {
                            // Use image/* primary type + EXTRA_MIME_TYPES so Samsung Note 8 & Android 7-12 show Gallery/Photos directly!
                            media.setType("image/*");
                            media.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{ "image/*", "video/*" });
                        }
                        media.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                        startActivityForResult(media, REQ_PICK_FILES_STAGE);
                        return;
                    } catch (Exception ignored) {}
                }

                // 2) Audio & Music picker
                if ("audio".equals(mode)) {
                    try {
                        Intent aud = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                        aud.addCategory(Intent.CATEGORY_OPENABLE);
                        aud.setType("audio/*");
                        aud.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                        startActivityForResult(aud, REQ_PICK_FILES_STAGE);
                        return;
                    } catch (Exception ignored) {}
                    try {
                        Intent aud2 = new Intent(Intent.ACTION_GET_CONTENT);
                        aud2.addCategory(Intent.CATEGORY_OPENABLE);
                        aud2.setType("audio/*");
                        aud2.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                        startActivityForResult(aud2, REQ_PICK_FILES_STAGE);
                        return;
                    } catch (Exception ignored) {}
                }

                // 3) Documents & All Files (PDF, ZIP, APK, Archives — up to 100 GB!)
                try {
                    Intent doc = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    doc.addCategory(Intent.CATEGORY_OPENABLE);
                    doc.setType("*/*");
                    doc.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    startActivityForResult(doc, REQ_PICK_FILES_STAGE);
                } catch (Exception ignored) {}
            });
            return "OK";
        }

        @JavascriptInterface
        public String getQueuedFiles() {
            return buildStagedQueueJson().toString();
        }

        @JavascriptInterface
        public String removeQueuedFile(String id) {
            if (id != null && !id.isEmpty()) {
                synchronized (stagedUploadQueue) {
                    for (int i = stagedUploadQueue.size() - 1; i >= 0; i--) {
                        if (id.equals(stagedUploadQueue.get(i).id)) {
                            stagedUploadQueue.remove(i);
                            break;
                        }
                    }
                }
            }
            return buildStagedQueueJson().toString();
        }

        @JavascriptInterface
        public void clearQueuedFiles() {
            synchronized (stagedUploadQueue) {
                stagedUploadQueue.clear();
            }
        }

        @JavascriptInterface
        public String startQueuedUpload(String lanBaseUrl, String token) {
            return startQueuedUploadWithApproval(lanBaseUrl, token, "", 7777);
        }

        @JavascriptInterface
        public String startQueuedUploadWithApproval(String lanBaseUrl, String token, String approvalId, int httpPort) {
            if (!isPrivateLanUrl(lanBaseUrl)) return "LAN_ONLY";
            if (lanTransferEngine.isBusy()) return "BUSY";
            List<LanTransferEngine.UploadSpec> specs = new ArrayList<>();
            synchronized (stagedUploadQueue) {
                for (StagedUploadItem it : stagedUploadQueue) {
                    if ("folder".equals(it.kind) && it.folderFiles != null && !it.folderFiles.isEmpty()) {
                        specs.addAll(it.folderFiles);
                    } else if (it.uri != null) {
                        specs.add(new LanTransferEngine.UploadSpec(it.uri, it.name, "", "", "", it.size, it.mime));
                    }
                }
                stagedUploadQueue.clear();
            }
            notifyPhoneQueueChanged();
            if (specs.isEmpty()) return "EMPTY";
            startUploadSpecsInternal(specs, lanBaseUrl, httpPort > 0 ? httpPort : 7777, token != null ? token : "", approvalId != null ? approvalId : "");
            return "OK";
        }

        @JavascriptInterface
        public String pickAndUploadFiles(String lanBaseUrl, String token) {
            if (!isPrivateLanUrl(lanBaseUrl)) return "LAN_ONLY";
            if (lanTransferEngine.isBusy()) return "BUSY";
            pendingUploadBaseUrl = lanBaseUrl;
            pendingUploadToken = token != null ? token : "";
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("*/*");
                    i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    startActivityForResult(i, REQ_PICK_FILES);
                } catch (Exception ignored) {
                    pendingUploadBaseUrl = "";
                    pendingUploadToken = "";
                }
            });
            return "OK";
        }

        @JavascriptInterface
        public String downloadFileToPhone(String fileId, String lanDownloadUrl, String token, String fileName, String mime) {
            return downloadFileToPhoneFast(fileId, extractOriginUrl(lanDownloadUrl), 7777, token, fileName, mime);
        }

        @JavascriptInterface
        public String downloadFileToPhoneFast(String fileId, String lanBaseUrl, int httpPort, String token, String fileName, String mime) {
            if (!isPrivateLanUrl(lanBaseUrl)) return "LAN_ONLY";
            if (lanTransferEngine.isBusy()) return "BUSY";
            // On Android 7-9 (API 24-28, e.g. Note 8), request WRITE_EXTERNAL_STORAGE cleanly if saving to preset folder!
            if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P) {
                SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
                boolean usingCustomSaf = "custom".equals(prefs.getString(KEY_FT_DEST_PRESET, "downloads"))
                        && !prefs.getString(KEY_FT_DEST_TREE_URI, "").isEmpty();
                if (!usingCustomSaf && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                    pendingDlFileId = fileId;
                    pendingDlUrl = lanBaseUrl;
                    pendingDlHttpPort = httpPort > 0 ? httpPort : 7777;
                    pendingDlToken = token;
                    pendingDlName = fileName;
                    pendingDlMime = mime;
                    pendingDlIsFolder = false;
                    runOnUiThread(() -> requestPermissions(new String[]{ Manifest.permission.WRITE_EXTERNAL_STORAGE }, REQ_STORAGE_FOR_DOWNLOAD));
                    return "OK";
                }
            }
            startSingleDownloadInternal(fileId, lanBaseUrl, httpPort > 0 ? httpPort : 7777, token != null ? token : "", fileName, mime);
            return "OK";
        }

        @JavascriptInterface
        public String downloadFolderToPhone(String folderId, String lanBaseUrl, int httpPort, String token, String folderName) {
            if (!isPrivateLanUrl(lanBaseUrl)) return "LAN_ONLY";
            if (lanTransferEngine.isBusy()) return "BUSY";
            if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P) {
                SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
                boolean usingCustomSaf = "custom".equals(prefs.getString(KEY_FT_DEST_PRESET, "downloads"))
                        && !prefs.getString(KEY_FT_DEST_TREE_URI, "").isEmpty();
                if (!usingCustomSaf && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                    pendingDlFileId = folderId;
                    pendingDlUrl = lanBaseUrl;
                    pendingDlHttpPort = httpPort > 0 ? httpPort : 7777;
                    pendingDlToken = token;
                    pendingDlName = folderName;
                    pendingDlMime = "inode/directory";
                    pendingDlIsFolder = true;
                    runOnUiThread(() -> requestPermissions(new String[]{ Manifest.permission.WRITE_EXTERNAL_STORAGE }, REQ_STORAGE_FOR_DOWNLOAD));
                    return "OK";
                }
            }
            startFolderDownloadInternal(folderId, lanBaseUrl, httpPort > 0 ? httpPort : 7777, token != null ? token : "", folderName);
            return "OK";
        }

        @JavascriptInterface
        public void cancelFileTransfer() {
            lanTransferEngine.cancelActive();
        }

        @JavascriptInterface
        public void startCamera(String configJson) {
            runOnUiThread(() -> launchCameraService(configJson));
        }

        @JavascriptInterface
        public void patchCamera(String patchJson) {
            runOnUiThread(() -> {
                if (!KnitCameraService.isRunning) {
                    launchCameraService(patchJson);
                    return;
                }
                try {
                    Intent svc = new Intent(MainActivity.this, KnitCameraService.class);
                    svc.setAction(KnitCameraService.ACTION_PATCH);
                    svc.putExtra(KnitCameraService.EXTRA_CONFIG, patchJson);
                    startService(svc);
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public boolean canDrawOverlays() {
            return hasOverlayPermission();
        }

        @JavascriptInterface
        public boolean isBatteryOptimizationIgnored() {
            return isIgnoringBatteryOpt();
        }

        @JavascriptInterface
        public void requestIgnoreBatteryOptimization() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
                try {
                    Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()));
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(i);
                    return;
                } catch (Exception ignored) {}
                try {
                    Intent i2 = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                    i2.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(i2);
                    return;
                } catch (Exception ignored) {}
                try {
                    Intent i3 = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
                    i3.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(i3);
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void openOverlaySettings() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    try {
                        Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()));
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(i);
                    } catch (Exception ignored) {}
                }
            });
        }

        @JavascriptInterface
        public boolean isDeveloperOptionsEnabled() {
            try {
                return Settings.Global.getInt(getContentResolver(), Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0) != 0;
            } catch (Exception ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean openBuildNumberSettings() {
            runOnUiThread(() -> {
                // 1) Try exported OEM direct Version / Software Information screens (where Build Number is directly visible)
                Intent[] oemDirect = new Intent[]{
                    new Intent("com.oplus.settings.action.DEVICE_VERSION_INFO"),
                    new Intent().setClassName("com.android.settings", "com.oplus.settings.feature.deviceinfo.aboutphone.DeviceVersionInfoActivity"),
                    new Intent().setClassName("com.android.settings", "com.coloros.settings.feature.deviceinfo.aboutphone.DeviceVersionInfoActivity"),
                    new Intent().setClassName("com.android.settings", "com.android.settings.Settings$SoftwareInformationActivity"),
                    new Intent().setClassName("com.android.settings", "com.vivo.settings.deviceinfo.VivoSoftwareInfoActivity"),
                };
                PackageManager pm = getPackageManager();
                for (Intent cand : oemDirect) {
                    try {
                        ResolveInfo ri = pm != null ? pm.resolveActivity(cand, 0) : null;
                        if (ri != null && ri.activityInfo != null && ri.activityInfo.exported) {
                            cand.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(cand);
                            return;
                        }
                    } catch (Exception ignored) {}
                }
                // 2) Standard Android About Phone / Device Info screen with build_number auto-scroll highlight hint (AOSP/Pixel/Stock)
                try {
                    Intent info = new Intent(Settings.ACTION_DEVICE_INFO_SETTINGS);
                    info.putExtra(":settings:fragment_args_key", "build_number");
                    Bundle args = new Bundle();
                    args.putString(":settings:fragment_args_key", "build_number");
                    info.putExtra(":settings:show_fragment_args", args);
                    info.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(info);
                    return;
                } catch (Exception ignored) {}
                // 3) Final fallback: Settings root
                try {
                    Intent fallback = new Intent(Settings.ACTION_SETTINGS);
                    fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(fallback);
                } catch (Exception ignored) {}
            });
            return true;
        }

        @JavascriptInterface
        public boolean openDeveloperOptionsSettings() {
            runOnUiThread(() -> {
                try {
                    Intent dev = new Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS);
                    dev.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(dev);
                    return;
                } catch (Exception ignored) {}
                openBuildNumberSettings();
            });
            return true;
        }

        @JavascriptInterface
        public void stopCamera() {
            runOnUiThread(() -> {
                detachPreviewView(true);
                Intent svc = new Intent(MainActivity.this, KnitCameraService.class);
                svc.setAction(KnitCameraService.ACTION_STOP);
                startService(svc);
            });
        }

        @JavascriptInterface
        public void setCameraTorch(boolean on) {
            runOnUiThread(() -> {
                Intent svc = new Intent(MainActivity.this, KnitCameraService.class);
                svc.setAction(KnitCameraService.ACTION_TORCH);
                svc.putExtra(KnitCameraService.EXTRA_TORCH, on);
                startService(svc);
            });
        }

        @JavascriptInterface
        public void setCameraZoom(float zoom) {
            if (KnitCameraService.isRunning) {
                KnitCameraService.setZoomDirect(zoom);
                return;
            }
            runOnUiThread(() -> {
                Intent svc = new Intent(MainActivity.this, KnitCameraService.class);
                svc.setAction(KnitCameraService.ACTION_ZOOM);
                svc.putExtra(KnitCameraService.EXTRA_ZOOM, zoom);
                startService(svc);
            });
        }

        @JavascriptInterface
        public void setCameraTransform(boolean mirror, int rotate) {
            if (KnitCameraService.isRunning) {
                KnitCameraService.setMirrorRotateDirect(mirror, rotate);
            }
        }

        @JavascriptInterface
        public void setCameraPreviewRect(float leftCss, float topCss, float wCss, float hCss, float dpr, boolean mirror, int rotate, boolean visible) {
            runOnUiThread(() -> {
                camPreviewMirror = mirror;
                camPreviewRotate = ((rotate % 360) + 360) % 360;
                if (!visible || wCss < 20 || hCss < 20 || !isActivityVisible) {
                    detachPreviewView(!visible || wCss < 20 || hCss < 20);
                    return;
                }
                float scale = dpr > 0.5f ? dpr : getResources().getDisplayMetrics().density;
                camRectX = Math.max(0, Math.round(leftCss * scale));
                camRectY = Math.max(0, Math.round(topCss * scale));
                camRectW = Math.max(1, Math.round(wCss * scale));
                camRectH = Math.max(1, Math.round(hCss * scale));
                camPreviewWanted = true;
                long sinceResume = System.currentTimeMillis() - lastResumeAtMs;
                if (camPreviewView == null && (sinceResume < 220 || !hasWindowFocus())) {
                    if (hasWindowFocus()) {
                        uiHandler.removeCallbacks(resumePreviewTask);
                        uiHandler.postDelayed(resumePreviewTask, Math.max(60, 220 - sinceResume));
                    }
                    return;
                }
                mountFreshPreviewViewIfWanted();
            });
        }

        @JavascriptInterface
        public void captureCameraSnapshot() {
            runOnUiThread(() -> {
                if (camPreviewView == null || !camPreviewView.isAvailable()) return;
                int dispRot = Surface.ROTATION_0;
                try { dispRot = getWindowManager().getDefaultDisplay().getRotation(); } catch (Exception ignored) {}
                int landW = Math.max(camVideoW, camVideoH);
                int landH = Math.min(camVideoW, camVideoH);
                if (landW < 320 || landH < 240) { landW = 1280; landH = 720; }
                // SurfaceTexture buffer in portrait orientation has aspect landH x landW (e.g. 720x1280) —
                // requesting exact aspect eliminates TextureView view-box stretching!
                final Bitmap rawBmp = camPreviewView.getBitmap(landH, landW);
                if (rawBmp == null) return;
                final int fDispRot = dispRot;
                final boolean fMirror = camPreviewMirror;
                final int fUserRot = camPreviewRotate;
                new Thread(() -> {
                    Bitmap finalBmp = rawBmp;
                    try {
                        int dispDeg = 0;
                        if (fDispRot == Surface.ROTATION_90) dispDeg = 270;
                        else if (fDispRot == Surface.ROTATION_270) dispDeg = 90;
                        else if (fDispRot == Surface.ROTATION_180) dispDeg = 180;
                        if (dispDeg != 0 || fMirror || fUserRot != 0) {
                            Matrix m = new Matrix();
                            if (dispDeg != 0) m.postRotate(dispDeg);
                            if (fMirror) m.postScale(-1f, 1f);
                            if (fUserRot != 0) m.postRotate(fUserRot);
                            Bitmap transformed = Bitmap.createBitmap(rawBmp, 0, 0, rawBmp.getWidth(), rawBmp.getHeight(), m, true);
                            if (transformed != rawBmp) {
                                rawBmp.recycle();
                                finalBmp = transformed;
                            }
                        }
                        ByteArrayOutputStream baos = new ByteArrayOutputStream(98304);
                        finalBmp.compress(Bitmap.CompressFormat.JPEG, 94, baos);
                        finalBmp.recycle();
                        String b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
                        evalJs("try{window.__onKnitNativeCamSnapshot&&window.__onKnitNativeCamSnapshot(" + JSONObject.quote(b64) + ");}catch(e){}");
                    } catch (Exception ignored) {
                        try { finalBmp.recycle(); } catch (Exception e2) {}
                    }
                }).start();
            });
        }

        @JavascriptInterface
        public boolean savePhotoToGallery(String base64Jpeg) {
            if (base64Jpeg == null || base64Jpeg.isEmpty()) return false;
            try {
                String clean = base64Jpeg;
                int comma = clean.indexOf(',');
                if (comma >= 0 && clean.startsWith("data:")) {
                    clean = clean.substring(comma + 1);
                }
                byte[] bytes = Base64.decode(clean, Base64.DEFAULT);
                if (bytes == null || bytes.length < 16) return false;

                long nowMs = System.currentTimeMillis();
                String name = "Knit_" + new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date(nowMs)) + ".jpg";

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                    cv.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                    cv.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Knit");
                    cv.put(MediaStore.Images.Media.DATE_ADDED, nowMs / 1000L);
                    cv.put(MediaStore.Images.Media.DATE_TAKEN, nowMs);
                    cv.put(MediaStore.Images.Media.IS_PENDING, 1);

                    ContentResolver cr = getContentResolver();
                    Uri uri = cr.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv);
                    if (uri == null) return false;
                    try (OutputStream os = cr.openOutputStream(uri)) {
                        if (os == null) return false;
                        os.write(bytes);
                        os.flush();
                    }
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.Images.Media.IS_PENDING, 0);
                    cr.update(uri, done, null, null);
                    return true;
                } else {
                    File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "Knit");
                    if (!dir.exists()) dir.mkdirs();
                    File out = new File(dir, name);
                    try (FileOutputStream fos = new FileOutputStream(out)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    MediaScannerConnection.scanFile(MainActivity.this, new String[]{ out.getAbsolutePath() }, new String[]{ "image/jpeg" }, null);
                    return true;
                }
            } catch (Exception ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public void startScreenMirror(String wsUrl, int maxSize, int fps) {
            startScreenMirrorWithAudio(wsUrl, maxSize, fps, true);
        }

        @JavascriptInterface
        public void startScreenMirrorWithAudio(String wsUrl, int maxSize, int fps, boolean audio) {
            runOnUiThread(() -> {
                pendingMirrorWsUrl = wsUrl;
                pendingMirrorMaxSize = maxSize > 0 ? maxSize : 1080;
                pendingMirrorFps = fps > 0 ? fps : 30;
                pendingMirrorAudio = audio;
                if (audio && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                        && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{ Manifest.permission.RECORD_AUDIO }, REQ_AUDIO_FOR_MIRROR);
                    return;
                }
                launchMediaProjectionIntent();
            });
        }

        @JavascriptInterface
        public void setScreenMirrorAudio(boolean enabled) {
            KnitScreenService.setAudioEnabledDirect(enabled);
        }

        @JavascriptInterface
        public void stopScreenMirror() {
            runOnUiThread(() -> {
                Intent svc = new Intent(MainActivity.this, KnitScreenService.class);
                svc.setAction(KnitScreenService.ACTION_STOP);
                startService(svc);
            });
        }

        @JavascriptInterface
        public void captureScreenShot(String reqId) {
            runOnUiThread(() -> triggerScreenShotRequest(reqId));
        }

        @JavascriptInterface
        public void injectTouch(int action, double nx, double ny) {}

        @JavascriptInterface
        public void injectScroll(double nx, double ny, double hx, double vy) {}

        @JavascriptInterface
        public void injectKey(int keycode) {}

        @JavascriptInterface
        public void injectText(String text) {}

        @JavascriptInterface
        public void injectEnter() {}

        @JavascriptInterface
        public void openExternalUrl(String url) {
            runOnUiThread(() -> openExternal(url));
        }

        @JavascriptInterface
        public void setLandscapeFullscreen(boolean enable) {
            runOnUiThread(() -> applyLandscapeFullscreen(enable));
        }
    }
}
