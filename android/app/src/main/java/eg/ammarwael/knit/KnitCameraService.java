package eg.ammarwael.knit;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Rect;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Range;
import android.util.Size;
import android.view.OrientationEventListener;
import android.view.Surface;
import android.view.WindowManager;
import java.nio.ByteBuffer;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/**
 * DroidCam/Iriun-grade Universal Hardware Camera Engine (Camera2 + MediaCodec H.264).
 * Designed for 100% zero-freeze smoothness across ALL Android devices (Realme, Oppo, MediaTek,
 * Vivo, Xiaomi, Samsung, Pixel) AND all Windows laptops:
 *  - Uses ONLY Google CTS Mandatory PRIV + PRIV streams (MediaCodec Surface + optional native TextureView Surface).
 *    ZERO CPU YUV conversion, ZERO Base64 preview lag, ZERO 3-surface HAL failures!
 *  - Seamlessly detaches preview surface when screen locks -> keeps streaming at full 30/60fps with screen OFF!
 *  - Strict Constrained-Baseline / No B-Frames H.264 with 4-tier vendor HAL fallback.
 *  - Dedicated non-blocking SendQueue thread: drops stale delta frames on Wi-Fi hiccups & triggers instant IDR
 *    so MediaCodec & Camera2 NEVER stall or freeze!
 */
public final class KnitCameraService extends Service {
    public static final String ACTION_START = "eg.ammarwael.knit.CAM_START";
    public static final String ACTION_PATCH = "eg.ammarwael.knit.CAM_PATCH";
    public static final String ACTION_STOP = "eg.ammarwael.knit.CAM_STOP";
    public static final String ACTION_TORCH = "eg.ammarwael.knit.CAM_TORCH";
    public static final String ACTION_ZOOM = "eg.ammarwael.knit.CAM_ZOOM";
    public static final String EXTRA_CONFIG = "config";
    public static final String EXTRA_TORCH = "torch";
    public static final String EXTRA_ZOOM = "zoom";

    private static final String CHANNEL_ID = "knit_camera_channel";
    private static final int NOTIF_ID = 4101;
    private static final int MAX_PENDING_PACKETS = 16; // Absorb zoom/rotation motion bursts without triggering 1.5s keyframe blackouts!

    public interface UiCallback {
        void onCamStatus(String json);
    }

    private static final class FramePkt {
        final byte[] data;
        final boolean isConfig;
        final boolean isKey;
        FramePkt(byte[] data, boolean isConfig, boolean isKey) {
            this.data = data;
            this.isConfig = isConfig;
            this.isKey = isKey;
        }
    }

    public static volatile UiCallback uiCallback = null;
    public static volatile boolean isRunning = false;
    private static volatile KnitCameraService activeInstance = null;
    private static volatile Surface externalPreviewSurface = null;

    /**
     * Called by MainActivity when the native hardware TextureView becomes visible or hidden (or screen locks).
     * Reconfigures Camera2 capture session seamlessly WITHOUT stopping the encoder or disconnecting WS!
     */
    public static void setPreviewSurface(Surface surface) {
        if (externalPreviewSurface == surface) return;
        externalPreviewSurface = surface;
        KnitCameraService inst = activeInstance;
        if (inst != null && inst.streaming) {
            inst.rebindPreviewSurfaceAsync();
        }
    }

    private String wsUrl = "";
    private String facing = "back";
    private int reqWidth = 1280;
    private int reqHeight = 720;
    private int actualWidth = 1280;
    private int actualHeight = 720;
    private int previewWidth = 1280;
    private int previewHeight = 720;
    private volatile int sessionGen = 0;
    private Runnable pendingRebindTask = null;
    private int sensorOrientation = 90;
    private volatile int displayRotationDeg = 0; // CCW display rotation in degrees (0, 90, 180, 270)
    private OrientationEventListener orientationListener;
    private int targetFps = 30;
    private boolean torchOn = false;
    private boolean mirrorOn = false;
    private int rotateDeg = 0;
    private volatile float zoomLevel = 1.0f;
    private volatile float minZoom = 1.0f;
    private volatile float maxZoom = 1.0f;
    private volatile boolean useZoomRatioApi = false;
    private Rect activeArraySize = null;
    private boolean flashAvailable = false;

    private static final long MIN_LIVE_APPLY_MS = 33L; // Max 1 Camera2 setRepeatingRequest per video frame (zero HAL stall!)
    private volatile long lastLiveApplyMs = 0L;
    private final Runnable applyLiveSettingsTask = new Runnable() {
        @Override
        public void run() {
            lastLiveApplyMs = android.os.SystemClock.uptimeMillis();
            if (!streaming || captureSession == null || captureBuilder == null) return;
            try {
                applyBuilderControls(captureBuilder);
                captureSession.setRepeatingRequest(captureBuilder.build(), null, camHandler);
            } catch (Exception ignored) {}
        }
    };
    private final Runnable debouncedStateTask = new Runnable() {
        @Override
        public void run() {
            if (streaming) sendPublishState();
        }
    };

    /**
     * Direct in-process zero-IPC zoom update called straight from MainActivity.KnitBridge.
     * Coalesces rapid 60-120Hz slider drags into frame-paced 30Hz Camera2 updates with 0ms freeze!
     */
    public static void setZoomDirect(float zoom) {
        KnitCameraService inst = activeInstance;
        if (inst == null || !inst.streaming) return;
        inst.updateZoomFast(zoom);
    }

    /**
     * Direct in-process zero-IPC mirror/rotate sync called from MainActivity.KnitBridge.
     * Updates mirrorOn/rotateDeg WITHOUT calling Camera2 setRepeatingRequest() so video NEVER freezes!
     */
    public static void setMirrorRotateDirect(boolean mirror, int rotate) {
        KnitCameraService inst = activeInstance;
        if (inst == null || !inst.streaming) return;
        inst.mirrorOn = mirror;
        inst.rotateDeg = ((rotate % 360) + 360) % 360;
        inst.sendPublishState();
    }

    private void updateZoomFast(float zoom) {
        float clamped = Math.max(minZoom, Math.min(maxZoom, zoom));
        if (Math.abs(clamped - zoomLevel) < 0.005f) return;
        zoomLevel = clamped;
        applyLiveCaptureSettings();
        scheduleDebouncedPublishState();
    }

    private void scheduleDebouncedPublishState() {
        Handler h = camHandler;
        if (h == null) {
            sendPublishState();
            return;
        }
        h.removeCallbacks(debouncedStateTask);
        h.postDelayed(debouncedStateTask, 180L);
    }

    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;

    private HandlerThread camThread;
    private Handler camHandler;
    private CameraDevice cameraDevice;
    private volatile CountDownLatch cameraCloseLatch;
    private volatile int pipelineEpoch = 0;
    private volatile boolean switchingCamera = false;
    private volatile int encoderRecoveryCount = 0;
    private final ExecutorService pipelineExec = Executors.newSingleThreadExecutor();
    private CameraCharacteristics activeChars;
    private CameraCaptureSession captureSession;
    private CaptureRequest.Builder captureBuilder;
    private MediaCodec encoder;
    private Surface encoderSurface;
    private Thread encoderOutThread;
    private Thread senderThread;
    private volatile boolean streaming = false;

    private SimpleWsClient wsClient;
    private volatile byte[] cachedConfigBytes = null;
    private volatile boolean publishStartedOnWs = false;
    private volatile boolean needAnnounceSwitch = false;
    private volatile boolean needKeyAfterDrop = false;

    private final Object queueLock = new Object();
    private final ArrayDeque<FramePkt> sendQueue = new ArrayDeque<>(20);
    private final ArrayDeque<String> textSendQueue = new ArrayDeque<>(8);
    private volatile long lastSyncReqMs = 0L;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        activeInstance = this;
        ensureChannel();
        syncInitialDisplayRotation();
        try {
            orientationListener = new OrientationEventListener(this) {
                @Override
                public void onOrientationChanged(int orientation) {
                    if (orientation == ORIENTATION_UNKNOWN) return;
                    // Snap clockwise sensor tilt to 0 / 90 / 180 / 270 with +/-25 deg deadband hysteresis
                    int cw = -1;
                    if (orientation >= 335 || orientation <= 25) cw = 0;
                    else if (orientation >= 65 && orientation <= 115) cw = 90;
                    else if (orientation >= 155 && orientation <= 205) cw = 180;
                    else if (orientation >= 245 && orientation <= 295) cw = 270;
                    if (cw < 0) return;
                    int nextDisp = (360 - cw) % 360; // Convert CW device tilt to Surface CCW display rotation
                    if (nextDisp != displayRotationDeg) {
                        displayRotationDeg = nextDisp;
                        if (streaming) sendPublishState();
                    }
                }
            };
            if (orientationListener.canDetectOrientation()) {
                orientationListener.enable();
            }
        } catch (Exception ignored) {}
    }

    private void syncInitialDisplayRotation() {
        try {
            WindowManager wm = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
            if (wm != null && wm.getDefaultDisplay() != null) {
                int r = wm.getDefaultDisplay().getRotation();
                if (r == Surface.ROTATION_90) displayRotationDeg = 90;
                else if (r == Surface.ROTATION_180) displayRotationDeg = 180;
                else if (r == Surface.ROTATION_270) displayRotationDeg = 270;
                else displayRotationDeg = 0;
            }
        } catch (Exception ignored) {}
    }

    private int computeAutoRotateDeg() {
        // Maps raw landscape Camera2 sensor buffer to upright orientation matching the phone's physical hold!
        if ("front".equalsIgnoreCase(facing)) {
            return (sensorOrientation + displayRotationDeg) % 360;
        }
        return (sensorOrientation - displayRotationDeg + 360) % 360;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) return START_NOT_STICKY;
        String action = intent.getAction();
        if (ACTION_STOP.equals(action)) {
            ++pipelineEpoch;
            pipelineExec.execute(() -> {
                stopCameraPipeline(true);
                stopSelf();
            });
            return START_NOT_STICKY;
        }
        if (ACTION_TORCH.equals(action)) {
            torchOn = intent.getBooleanExtra(EXTRA_TORCH, false);
            applyLiveCaptureSettings();
            sendPublishState();
            return START_STICKY;
        }
        if (ACTION_ZOOM.equals(action)) {
            updateZoomFast(intent.getFloatExtra(EXTRA_ZOOM, 1.0f));
            return START_STICKY;
        }
        if (ACTION_PATCH.equals(action)) {
            if (!isRunning) return START_NOT_STICKY;
            final String cfg = intent.getStringExtra(EXTRA_CONFIG);
            final boolean prevTorch = torchOn;
            final float prevZoom = zoomLevel;
            final boolean needRestart = parsePatch(cfg);
            if (needRestart) {
                scheduleRestartPipeline(true);
            } else {
                if (torchOn != prevTorch || Math.abs(zoomLevel - prevZoom) >= 0.005f) {
                    applyLiveCaptureSettings();
                }
                sendPublishState();
            }
            return START_STICKY;
        }
        if (ACTION_START.equals(action)) {
            final boolean wasRunning = isRunning;
            parseConfig(intent.getStringExtra(EXTRA_CONFIG));
            if (!startForegroundWithCameraType()) {
                // Foreground contract already satisfied safely inside fallback; stop cleanly without crashing app!
                isRunning = false;
                stopSelf();
                return START_NOT_STICKY;
            }
            acquireLocks();
            scheduleRestartPipeline(wasRunning);
            return START_STICKY;
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onTimeout(int startId) {
        ++pipelineEpoch;
        pipelineExec.execute(() -> {
            stopCameraPipeline(true);
            stopSelf(startId);
        });
    }

    @Override
    public void onTimeout(int startId, int fgsType) {
        ++pipelineEpoch;
        pipelineExec.execute(() -> {
            stopCameraPipeline(true);
            stopSelf(startId);
        });
    }

    private boolean parsePatch(String jsonStr) {
        if (jsonStr == null || jsonStr.isEmpty()) return false;
        boolean needRestart = false;
        try {
            JSONObject obj = new JSONObject(jsonStr);
            if (obj.has("wsUrl")) {
                String u = obj.optString("wsUrl", wsUrl);
                if (u != null && !u.isEmpty()) wsUrl = u;
            }
            if (obj.has("facing")) {
                String f = obj.optString("facing", facing);
                if (!f.equalsIgnoreCase(facing)) {
                    facing = f;
                    torchOn = false;
                    zoomLevel = 1.0f;
                    needRestart = true;
                }
            }
            if (obj.has("width") || obj.has("height")) {
                int nw = obj.optInt("width", reqWidth);
                int nh = obj.optInt("height", reqHeight);
                if (nw != reqWidth || nh != reqHeight) {
                    reqWidth = nw;
                    reqHeight = nh;
                    needRestart = true;
                }
            }
            if (obj.has("resolution")) {
                String r = obj.optString("resolution", "720p");
                int nw = 1280, nh = 720;
                if ("1080p".equalsIgnoreCase(r) || "4k".equalsIgnoreCase(r)) { nw = 1920; nh = 1080; }
                else if ("480p".equalsIgnoreCase(r)) { nw = 854; nh = 480; }
                if (nw != reqWidth || nh != reqHeight) {
                    reqWidth = nw;
                    reqHeight = nh;
                    needRestart = true;
                }
            }
            if (obj.has("fps")) {
                int nf = Math.max(15, Math.min(60, obj.optInt("fps", targetFps)));
                if (nf != targetFps) {
                    targetFps = nf;
                    needRestart = true;
                }
            }
            if (obj.has("torch")) torchOn = obj.optBoolean("torch", torchOn);
            if (obj.has("mirror")) mirrorOn = obj.optBoolean("mirror", mirrorOn);
            if (obj.has("rotate")) rotateDeg = ((obj.optInt("rotate", rotateDeg) % 360) + 360) % 360;
            if (obj.has("zoom")) zoomLevel = Math.max(1.0f, Math.min(maxZoom, (float) obj.optDouble("zoom", zoomLevel)));
        } catch (Exception ignored) {}
        return needRestart;
    }

    private void scheduleRestartPipeline(boolean isSwitch) {
        final int epoch = ++pipelineEpoch;
        switchingCamera = isSwitch;
        pipelineExec.execute(() -> {
            if (epoch != pipelineEpoch) return;
            restartCameraPipeline(isSwitch, epoch);
        });
    }

    private void parseConfig(String jsonStr) {
        if (jsonStr == null || jsonStr.isEmpty()) return;
        try {
            JSONObject obj = new JSONObject(jsonStr);
            if (obj.has("wsUrl")) wsUrl = obj.optString("wsUrl", wsUrl);
            if (obj.has("facing")) facing = obj.optString("facing", facing);
            if (obj.has("width")) reqWidth = obj.optInt("width", reqWidth);
            if (obj.has("height")) reqHeight = obj.optInt("height", reqHeight);
            if (obj.has("fps")) targetFps = Math.max(15, Math.min(60, obj.optInt("fps", targetFps)));
            if (obj.has("torch")) torchOn = obj.optBoolean("torch", torchOn);
            if (obj.has("mirror")) mirrorOn = obj.optBoolean("mirror", mirrorOn);
            if (obj.has("rotate")) rotateDeg = ((obj.optInt("rotate", rotateDeg) % 360) + 360) % 360;
            if (obj.has("zoom")) zoomLevel = Math.max(1.0f, (float) obj.optDouble("zoom", zoomLevel));
        } catch (Exception ignored) {}
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null && nm.getNotificationChannel(CHANNEL_ID) == null) {
                NotificationChannel ch = new NotificationChannel(
                        CHANNEL_ID,
                        getString(R.string.notif_cam_channel),
                        NotificationManager.IMPORTANCE_LOW
                );
                ch.setSound(null, null);
                ch.enableVibration(false);
                nm.createNotificationChannel(ch);
            }
        }
    }

    private Notification buildNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent openPi = PendingIntent.getActivity(this, 10, openIntent, piFlags);

        Intent stopIntent = new Intent(this, KnitCameraService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(this, 11, stopIntent, piFlags);

        Notification.Builder nb = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        nb.setContentTitle(getString(R.string.notif_cam_title))
                .setContentText(getString(R.string.notif_cam_text))
                .setSmallIcon(R.drawable.ic_stat_knit)
                .setOngoing(true)
                .setContentIntent(openPi)
                .addAction(new Notification.Action.Builder(null, "Stop", stopPi).build());
        return nb.build();
    }

    private boolean startForegroundWithCameraType() {
        Notification n = buildNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA);
                return true;
            } catch (Exception ex) {
                // CRITICAL Android 14/15 fix: when started via startForegroundService() from background,
                // FOREGROUND_SERVICE_TYPE_CAMERA throws SecurityException. MUST satisfy startForeground()
                // with connectedDevice BEFORE calling stopSelf(), otherwise Android crashes the entire app
                // 5 seconds later with ForegroundServiceDidNotStartInTimeException!
                try {
                    startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
                } catch (Exception ignored) {
                    try { startForeground(NOTIF_ID, n); } catch (Exception ignored2) {}
                }
                emitUiStatus(false, "Open Knit once on phone to start camera (" + ex.getMessage() + ")");
                return false;
            }
        }
        try {
            startForeground(NOTIF_ID, n);
            return true;
        } catch (Exception ex) {
            emitUiStatus(false, "Cannot start camera service: " + ex.getMessage());
            return false;
        }
    }

    private void acquireLocks() {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Knit:CameraWakeLock");
                    wakeLock.setReferenceCounted(false);
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire(8 * 60 * 60 * 1000L);
        } catch (Exception ignored) {}

        try {
            if (wifiLock == null) {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                            ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                            : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                    wifiLock = wm.createWifiLock(mode, "Knit:CameraWifiLock");
                    wifiLock.setReferenceCounted(false);
                }
            }
            if (wifiLock != null && !wifiLock.isHeld()) wifiLock.acquire();
        } catch (Exception ignored) {}
    }

    private void releaseLocks() {
        try { if (wakeLock != null && wakeLock.isHeld()) wakeLock.release(); } catch (Exception ignored) {}
        try { if (wifiLock != null && wifiLock.isHeld()) wifiLock.release(); } catch (Exception ignored) {}
    }

    private synchronized void restartCameraPipeline(boolean isSwitch, final int epoch) {
        stopCameraResourcesOnly();
        if (epoch != pipelineEpoch) return;
        // Samsung Exynos / MediaTek single-ISP devices need a brief settle window after CameraDevice.onClosed()
        if (isSwitch) {
            try { Thread.sleep(110); } catch (InterruptedException ignored) {}
            if (epoch != pipelineEpoch) return;
        }
        isRunning = true;
        streaming = true;
        needKeyAfterDrop = false;
        if (isSwitch) needAnnounceSwitch = true;
        clearSendQueue();
        ensureWsConnected(isSwitch);

        senderThread = new Thread(this::wsSenderLoop, "KnitWsSender");
        senderThread.setPriority(Thread.NORM_PRIORITY + 1);
        senderThread.start();

        camThread = new HandlerThread("KnitCam2", android.os.Process.THREAD_PRIORITY_DISPLAY);
        camThread.start();
        camHandler = new Handler(camThread.getLooper());
        camHandler.post(() -> openCameraInternal(0, epoch));
    }

    private void rebindPreviewSurfaceAsync() {
        if (switchingCamera) return;
        Handler h = camHandler;
        if (h == null) return;
        if (pendingRebindTask != null) {
            h.removeCallbacks(pendingRebindTask);
        }
        pendingRebindTask = () -> {
            pendingRebindTask = null;
            if (!streaming || cameraDevice == null || encoderSurface == null || activeChars == null) return;
            final int gen = ++sessionGen;
            try {
                if (captureSession != null) {
                    // Per Android Camera2 spec: ONLY stopRepeating() before createCaptureSession()!
                    // NEVER call captureSession.close() here — closing tears down encoderSurface HAL pipelines
                    // and causes green/black flickering bars on Snapdragon/MediaTek/Vivo Android 15/16!
                    try { captureSession.stopRepeating(); } catch (Exception ignored) {}
                }
            } catch (Exception ignored) {}
            Handler h2 = camHandler;
            if (h2 != null) {
                h2.postDelayed(() -> {
                    if (!streaming || gen != sessionGen || cameraDevice == null || encoderSurface == null || activeChars == null) return;
                    startCaptureSession(activeChars, true, gen);
                }, 60);
            }
        };
        h.post(pendingRebindTask);
    }

    private void ensureWsConnected(boolean deferStateUntilConfigured) {
        if (wsUrl == null || wsUrl.isEmpty()) return;
        if (wsClient != null && wsClient.isOpen()) {
            if (!deferStateUntilConfigured) {
                if (!publishStartedOnWs) sendPublishStart();
                else sendPublishState();
                requestSyncFrame();
            }
            return;
        }
        if (wsClient != null) {
            wsClient.close();
            wsClient = null;
        }
        publishStartedOnWs = false;
        wsClient = new SimpleWsClient(wsUrl, TlsPinning.getActivePin(this), new SimpleWsClient.Listener() {
            @Override
            public void onOpen() {
                sendPublishStart();
                if (cachedConfigBytes != null) {
                    byte[] cfgPkt = new byte[2 + cachedConfigBytes.length];
                    cfgPkt[0] = 0x05;
                    cfgPkt[1] = 0x01;
                    System.arraycopy(cachedConfigBytes, 0, cfgPkt, 2, cachedConfigBytes.length);
                    enqueueFrame(new FramePkt(cfgPkt, true, false));
                }
                requestSyncFrame();
            }

            @Override
            public void onText(String text) {
                handleServerMessage(text);
            }

            @Override
            public void onClosed(String reason) {
                publishStartedOnWs = false;
                if (streaming) {
                    Handler h = camHandler;
                    if (h != null) {
                        h.postDelayed(() -> {
                            if (streaming && (wsClient == null || !wsClient.isOpen())) {
                                ensureWsConnected(false);
                            }
                        }, 1200);
                    }
                }
            }
        });
        wsClient.connectAsync();
    }

    private void requestSyncFrame() {
        MediaCodec enc = encoder;
        if (enc == null) return;
        long now = android.os.SystemClock.uptimeMillis();
        if (now - lastSyncReqMs < 250L) return;
        lastSyncReqMs = now;
        try {
            Bundle b = new Bundle();
            b.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0);
            enc.setParameters(b);
        } catch (Exception ignored) {}
    }

    private void handleServerMessage(String text) {
        if (text == null || !text.startsWith("{")) return;
        try {
            JSONObject msg = new JSONObject(text);
            String type = msg.optString("type", "");
            if ("cam_remote_ctrl".equals(type)) {
                JSONObject patch = msg.optJSONObject("patch");
                if (patch == null) return;
                if (patch.optBoolean("requestKeyframe", false)) {
                    requestSyncFrame();
                    return;
                }
                if (patch.optBoolean("stop", false)) {
                    ++pipelineEpoch;
                    pipelineExec.execute(() -> {
                        stopCameraPipeline(true);
                        stopSelf();
                    });
                    return;
                }
                boolean needRestart = false;
                if (patch.has("facing")) {
                    String f = patch.optString("facing", facing);
                    if (!f.equals(facing)) {
                        facing = f;
                        torchOn = false;
                        zoomLevel = 1.0f;
                        needRestart = true;
                    }
                }
                if (patch.has("resolution")) {
                    String r = patch.optString("resolution", "720p");
                    int nw = 1280, nh = 720;
                    if ("1080p".equalsIgnoreCase(r) || "4k".equalsIgnoreCase(r)) { nw = 1920; nh = 1080; }
                    else if ("480p".equalsIgnoreCase(r)) { nw = 854; nh = 480; }
                    if (nw != reqWidth || nh != reqHeight) {
                        reqWidth = nw;
                        reqHeight = nh;
                        needRestart = true;
                    }
                }
                if (patch.has("fps")) {
                    int nf = Math.max(15, Math.min(60, patch.optInt("fps", targetFps)));
                    if (nf != targetFps) {
                        targetFps = nf;
                        needRestart = true;
                    }
                }
                boolean onlyZoomChanged = patch.has("zoom")
                        && !patch.has("facing") && !patch.has("resolution") && !patch.has("fps")
                        && !patch.has("mirror") && !patch.has("rotate") && !patch.has("torch");
                boolean hwControlChanged = patch.has("torch") || patch.has("zoom");
                if (patch.has("mirror")) mirrorOn = patch.optBoolean("mirror", mirrorOn);
                if (patch.has("rotate")) rotateDeg = ((patch.optInt("rotate", rotateDeg) % 360) + 360) % 360;
                if (patch.has("torch")) torchOn = patch.optBoolean("torch", torchOn);
                if (patch.has("zoom")) zoomLevel = Math.max(minZoom, Math.min(maxZoom, (float) patch.optDouble("zoom", zoomLevel)));

                if (needRestart) {
                    scheduleRestartPipeline(true);
                } else if (onlyZoomChanged) {
                    applyLiveCaptureSettings();
                    scheduleDebouncedPublishState();
                } else {
                    // NEVER call setRepeatingRequest() for pure mirror/rotate changes (zero Camera2 HAL stall!)
                    if (hwControlChanged) applyLiveCaptureSettings();
                    sendPublishState();
                }
            }
        } catch (Exception ignored) {}
    }

    private JSONObject buildStateJson() {
        JSONObject st = new JSONObject();
        try {
            st.put("facing", facing);
            st.put("resolution", actualHeight >= 1000 ? "1080p" : (actualHeight >= 700 ? "720p" : "480p"));
            st.put("fps", targetFps);
            st.put("torch", torchOn);
            st.put("torchSupported", flashAvailable);
            st.put("mirror", mirrorOn);
            st.put("rotate", rotateDeg);
            st.put("zoom", zoomLevel);
            if (maxZoom > 1.05f) {
                JSONObject zr = new JSONObject();
                zr.put("min", minZoom);
                zr.put("max", maxZoom);
                zr.put("step", 0.1);
                st.put("zoomRange", zr);
            }
            st.put("width", actualWidth);
            st.put("height", actualHeight);
            st.put("sensorOrientation", sensorOrientation);
            st.put("autoRotate", computeAutoRotateDeg());
            st.put("nativeService", true);
            st.put("screenOffReady", true);
        } catch (Exception ignored) {}
        return st;
    }

    private void enqueueTextMessage(String json, boolean coalesceState) {
        if (json == null || json.isEmpty()) return;
        synchronized (queueLock) {
            if (coalesceState && !textSendQueue.isEmpty()) {
                // Keep only the latest cam_publish_state so rapid zoom/rotate updates never pile up
                String last = textSendQueue.peekLast();
                if (last != null && last.contains("\"cam_publish_state\"")) {
                    textSendQueue.pollLast();
                }
            }
            if (textSendQueue.size() >= 8) textSendQueue.pollFirst();
            textSendQueue.addLast(json);
            queueLock.notifyAll();
        }
    }

    private void sendPublishStart() {
        SimpleWsClient c = wsClient;
        if (c == null || !c.isOpen()) return;
        try {
            JSONObject msg = new JSONObject();
            msg.put("type", "cam_publish_start");
            msg.put("state", buildStateJson());
            publishStartedOnWs = true;
            enqueueTextMessage(msg.toString(), false);
        } catch (Exception ignored) {}
    }

    private void sendPublishState() {
        SimpleWsClient c = wsClient;
        if (c == null || !c.isOpen()) return;
        try {
            JSONObject msg = new JSONObject();
            msg.put("type", "cam_publish_state");
            msg.put("state", buildStateJson());
            enqueueTextMessage(msg.toString(), true);
        } catch (Exception ignored) {}
    }

    private void emitUiStatus(boolean running, String error) {
        UiCallback cb = uiCallback;
        if (cb == null) return;
        try {
            JSONObject st = new JSONObject();
            st.put("running", running);
            st.put("width", actualWidth);
            st.put("height", actualHeight);
            st.put("previewWidth", previewWidth);
            st.put("previewHeight", previewHeight);
            st.put("fps", targetFps);
            st.put("maxZoom", maxZoom);
            st.put("facing", facing);
            st.put("sensorOrientation", sensorOrientation);
            st.put("torchSupported", flashAvailable);
            if (error != null && !error.isEmpty()) st.put("error", error);
            cb.onCamStatus(st.toString());
        } catch (Exception ignored) {}
    }

    private void openCameraInternal(final int retryAttempt, final int epoch) {
        if (!streaming || epoch != pipelineEpoch) return;
        try {
            CameraManager cm = (CameraManager) getSystemService(Context.CAMERA_SERVICE);
            if (cm == null) {
                switchingCamera = false;
                emitUiStatus(false, "CameraManager unavailable");
                return;
            }
            int wantLens = "front".equalsIgnoreCase(facing)
                    ? CameraCharacteristics.LENS_FACING_FRONT
                    : CameraCharacteristics.LENS_FACING_BACK;

            String chosenId = null;
            CameraCharacteristics chosenChars = null;
            for (String id : cm.getCameraIdList()) {
                CameraCharacteristics cc = cm.getCameraCharacteristics(id);
                Integer lens = cc.get(CameraCharacteristics.LENS_FACING);
                if (lens != null && lens == wantLens) {
                    chosenId = id;
                    chosenChars = cc;
                    break;
                }
            }
            if (chosenId == null && cm.getCameraIdList().length > 0) {
                chosenId = cm.getCameraIdList()[0];
                chosenChars = cm.getCameraCharacteristics(chosenId);
            }
            if (chosenId == null || chosenChars == null) {
                switchingCamera = false;
                emitUiStatus(false, "No camera found on device");
                return;
            }

            activeChars = chosenChars;
            syncInitialDisplayRotation();
            Integer so = chosenChars.get(CameraCharacteristics.SENSOR_ORIENTATION);
            sensorOrientation = so != null ? so : ("front".equalsIgnoreCase(facing) ? 270 : 90);
            Boolean hasFlash = chosenChars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
            flashAvailable = Boolean.TRUE.equals(hasFlash);
            minZoom = 1.0f;
            useZoomRatioApi = false;
            activeArraySize = chosenChars.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE);
            Float mz = chosenChars.get(CameraCharacteristics.SCALER_AVAILABLE_MAX_DIGITAL_ZOOM);
            maxZoom = (mz != null && mz > 1.0f) ? Math.min(mz, 8.0f) : 1.0f;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                try {
                    Range<Float> zr = chosenChars.get(CameraCharacteristics.CONTROL_ZOOM_RATIO_RANGE);
                    if (zr != null && zr.getUpper() > 1.01f) {
                        minZoom = Math.max(1.0f, zr.getLower());
                        // Prefer pure active-sensor SCALER_CROP_REGION for >= 1.0x zoom when activeArraySize is available:
                        // avoids 1-1.5s multi-camera physical lens switch stalls on Vivo/Realme/Samsung!
                        if (activeArraySize == null || maxZoom <= 1.05f) {
                            maxZoom = Math.min(8.0f, zr.getUpper());
                            useZoomRatioApi = true;
                        } else {
                            maxZoom = Math.min(maxZoom, Math.min(8.0f, zr.getUpper()));
                        }
                    }
                } catch (Exception ignored) {}
            }
            if (zoomLevel < minZoom) zoomLevel = minZoom;
            if (zoomLevel > maxZoom) zoomLevel = maxZoom;

            StreamConfigurationMap map = chosenChars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            Size chosenSize = pickBestVideoSize(map, reqWidth, reqHeight);
            actualWidth = chosenSize.getWidth();
            actualHeight = chosenSize.getHeight();
            if (actualWidth < 320) actualWidth = 640;
            if (actualHeight < 240) actualHeight = 480;
            Size prevSize = pickBestPreviewSize(map, actualWidth, actualHeight);
            previewWidth = prevSize.getWidth();
            previewHeight = prevSize.getHeight();

            if (encoder == null || encoderSurface == null) {
                setupEncoderWithFallback(actualWidth, actualHeight, targetFps);
            }

            final CameraCharacteristics finalChars = chosenChars;
            final CountDownLatch myCloseLatch = new CountDownLatch(1);
            cameraCloseLatch = myCloseLatch;
            cm.openCamera(chosenId, new CameraDevice.StateCallback() {
                @Override
                public void onOpened(CameraDevice camera) {
                    if (!streaming || epoch != pipelineEpoch) {
                        try { camera.close(); } catch (Exception ignored) { myCloseLatch.countDown(); }
                        return;
                    }
                    cameraDevice = camera;
                    switchingCamera = false;
                    startCaptureSession(finalChars, true, ++sessionGen);
                }

                @Override
                public void onClosed(CameraDevice camera) {
                    if (cameraDevice == camera) cameraDevice = null;
                    myCloseLatch.countDown();
                }

                @Override
                public void onDisconnected(CameraDevice camera) {
                    try { camera.close(); } catch (Exception ignored) { myCloseLatch.countDown(); }
                    if (cameraDevice == camera) cameraDevice = null;
                    // Self-heal brief OS camera arbitration (e.g. Face Unlock / lock-screen wake on Vivo/Realme/Samsung)
                    if (streaming && epoch == pipelineEpoch && retryAttempt < 4) {
                        long delayMs = 600L * (retryAttempt + 1);
                        Handler h = camHandler;
                        if (h != null) {
                            h.postDelayed(() -> openCameraInternal(retryAttempt + 1, epoch), delayMs);
                            return;
                        }
                    }
                    if (epoch == pipelineEpoch) {
                        emitUiStatus(false, "Camera disconnected by system");
                    }
                }

                @Override
                public void onError(CameraDevice camera, int error) {
                    try { camera.close(); } catch (Exception ignored) { myCloseLatch.countDown(); }
                    if (cameraDevice == camera) cameraDevice = null;
                    // Samsung A13 (Exynos 850) / MediaTek HAL frequently returns transient ERROR_CAMERA_IN_USE (1)
                    // or ERROR_MAX_CAMERAS_IN_USE (2) during rapid Back<->Front flip — silently retry instead of closing camera!
                    if (streaming && epoch == pipelineEpoch && retryAttempt < 3) {
                        long delayMs = 260L * (retryAttempt + 1);
                        Handler h = camHandler;
                        if (h != null) {
                            h.postDelayed(() -> openCameraInternal(retryAttempt + 1, epoch), delayMs);
                            return;
                        }
                    }
                    switchingCamera = false;
                    if (epoch == pipelineEpoch) {
                        emitUiStatus(false, "Camera2 error (" + error + ")");
                    }
                }
            }, camHandler);
        } catch (SecurityException se) {
            switchingCamera = false;
            emitUiStatus(false, "Camera permission required");
        } catch (Exception ex) {
            if (streaming && epoch == pipelineEpoch && retryAttempt < 3) {
                long delayMs = 260L * (retryAttempt + 1);
                Handler h = camHandler;
                if (h != null) {
                    h.postDelayed(() -> openCameraInternal(retryAttempt + 1, epoch), delayMs);
                    return;
                }
            }
            switchingCamera = false;
            if (epoch == pipelineEpoch) {
                emitUiStatus(false, "Camera open failed: " + ex.getMessage());
            }
        }
    }

    private static Size pickBestVideoSize(StreamConfigurationMap map, int wantW, int wantH) {
        if (map == null) return new Size(1280, 720);
        Size[] sizes = map.getOutputSizes(MediaCodec.class);
        if (sizes == null || sizes.length == 0) sizes = map.getOutputSizes(SurfaceTexture.class);
        if (sizes == null || sizes.length == 0) return new Size(1280, 720);
        Size best = null;
        long bestScore = Long.MAX_VALUE;
        for (Size s : sizes) {
            int w = s.getWidth();
            int h = s.getHeight();
            if (w < 320 || h < 240 || w > 1920 || h > 1080) continue;
            if ((w & 1) != 0 || (h & 1) != 0) continue;
            long diff = Math.abs(w - wantW) * 2L + Math.abs(h - wantH) * 2L;
            if (diff < bestScore) {
                bestScore = diff;
                best = s;
            }
        }
        return best != null ? best : new Size(1280, 720);
    }

    private static Size pickBestPreviewSize(StreamConfigurationMap map, int encW, int encH) {
        if (map == null) return new Size(1280, 720);
        Size[] sizes = map.getOutputSizes(SurfaceTexture.class);
        if (sizes == null || sizes.length == 0) return new Size(1280, 720);
        double targetAspect = (double) Math.max(encW, encH) / Math.max(1, Math.min(encW, encH));
        Size best = null;
        double bestScore = Double.MAX_VALUE;
        for (Size s : sizes) {
            int w = s.getWidth();
            int h = s.getHeight();
            if (w < 320 || h < 240 || w > 1280 || h > 720) continue;
            double aspect = (double) Math.max(w, h) / Math.max(1, Math.min(w, h));
            double aspectPenalty = Math.abs(aspect - targetAspect) * 5000.0;
            double sizePenalty = Math.abs(1280 - w) + Math.abs(720 - h);
            double score = aspectPenalty + sizePenalty;
            if (score < bestScore) {
                bestScore = score;
                best = s;
            }
        }
        return best != null ? best : new Size(1280, 720);
    }

    private boolean tryConfigureEncoder(int width, int height, int fps, boolean strictBaseline, boolean noBFrames) {
        MediaCodec enc = null;
        try {
            // Wi-Fi friendly smooth VBR bitrates (VBR absorbs full-frame zoom/rotation spikes with ZERO encoder frame-skip freezes!)
            int bitrate = width >= 1900 ? 4_500_000 : (width >= 1200 ? 2_800_000 : 1_600_000);
            if (fps >= 50) bitrate = (int) (bitrate * 1.25f);

            MediaFormat fmt = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height);
            fmt.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
            fmt.setInteger(MediaFormat.KEY_BIT_RATE, bitrate);
            fmt.setInteger(MediaFormat.KEY_FRAME_RATE, fps);
            fmt.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1);

            if (strictBaseline) {
                fmt.setInteger(MediaFormat.KEY_PROFILE, MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline);
                fmt.setInteger(MediaFormat.KEY_LEVEL, width >= 1900
                        ? MediaCodecInfo.CodecProfileLevel.AVCLevel4
                        : MediaCodecInfo.CodecProfileLevel.AVCLevel31);
                fmt.setInteger(MediaFormat.KEY_BITRATE_MODE, MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_VBR);
            }
            if (noBFrames && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                fmt.setInteger(MediaFormat.KEY_MAX_B_FRAMES, 0);
            }

            enc = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC);
            enc.configure(fmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            Surface surf = enc.createInputSurface();
            enc.start();

            encoder = enc;
            encoderSurface = surf;
            actualWidth = width;
            actualHeight = height;
            targetFps = fps;
            return true;
        } catch (Exception ex) {
            if (enc != null) {
                try { enc.release(); } catch (Exception ignored) {}
            }
            return false;
        }
    }

    private void setupEncoderWithFallback(int width, int height, int fps) throws Exception {
        // 4-tier universal compatibility ladder (Snapdragon, MediaTek/Realme, Exynos, Kirin!)
        boolean ok = tryConfigureEncoder(width, height, fps, true, true)
                || tryConfigureEncoder(width, height, fps, false, true)
                || tryConfigureEncoder(width, height, fps, false, false)
                || tryConfigureEncoder(1280, 720, 30, false, false)
                || tryConfigureEncoder(640, 480, 30, false, false);
        if (!ok) throw new IllegalStateException("Hardware H.264 encoder unavailable on this device");

        cachedConfigBytes = null;
        encoderOutThread = new Thread(this::drainEncoderLoop, "KnitH264Out");
        encoderOutThread.setPriority(Thread.MAX_PRIORITY);
        encoderOutThread.start();
    }

    private void startCaptureSession(CameraCharacteristics chars, boolean allowPreviewSurface, final int gen) {
        if (cameraDevice == null || encoderSurface == null || gen != sessionGen) return;
        try {
            Surface prevSurf = allowPreviewSurface ? externalPreviewSurface : null;
            if (prevSurf != null && !prevSurf.isValid()) prevSurf = null;

            List<Surface> surfaces = new ArrayList<>(2);
            surfaces.add(encoderSurface);
            if (prevSurf != null) surfaces.add(prevSurf);

            captureBuilder = cameraDevice.createCaptureRequest(CameraDevice.TEMPLATE_RECORD);
            captureBuilder.addTarget(encoderSurface);
            if (prevSurf != null) captureBuilder.addTarget(prevSurf);

            // Pick flexible AE FPS range (e.g. [15, 30] or [24, 30]) so dim rooms NEVER freeze sensor!
            Range<Integer>[] ranges = chars.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES);
            if (ranges != null && ranges.length > 0) {
                Range<Integer> best = null;
                for (Range<Integer> r : ranges) {
                    if (r.getUpper() == targetFps && r.getLower() <= targetFps) {
                        // Prefer flexible range like [15,30] over locked [30,30] on mid-range Realme sensors
                        if (best == null || (r.getLower() >= 15 && r.getLower() < best.getLower())) best = r;
                    }
                }
                if (best != null) {
                    captureBuilder.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, best);
                }
            }
            captureBuilder.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO);
            captureBuilder.set(CaptureRequest.CONTROL_AE_MODE, CaptureRequest.CONTROL_AE_MODE_ON);
            applyBuilderControls(captureBuilder);

            final boolean hadPreview = (prevSurf != null);
            cameraDevice.createCaptureSession(surfaces, new CameraCaptureSession.StateCallback() {
                @Override
                public void onConfigured(CameraCaptureSession session) {
                    if (!streaming || cameraDevice == null || gen != sessionGen) {
                        try { session.close(); } catch (Exception ignored) {}
                        return;
                    }
                    captureSession = session;
                    try {
                        session.setRepeatingRequest(captureBuilder.build(), null, camHandler);
                        if (!publishStartedOnWs || needAnnounceSwitch) {
                            needAnnounceSwitch = false;
                            sendPublishStart();
                        } else {
                            sendPublishState();
                        }
                        requestSyncFrame();
                        emitUiStatus(true, null);
                    } catch (Exception ex) {
                        emitUiStatus(false, "Capture request failed: " + ex.getMessage());
                    }
                }

                @Override
                public void onConfigureFailed(CameraCaptureSession session) {
                    if (!streaming || gen != sessionGen) return;
                    if (hadPreview) {
                        startCaptureSession(chars, false, gen);
                    } else {
                        emitUiStatus(false, "Camera session configure failed");
                    }
                }
            }, camHandler);
        } catch (Exception ex) {
            if (allowPreviewSurface) {
                startCaptureSession(chars, false, gen);
            } else {
                emitUiStatus(false, "Session start error: " + ex.getMessage());
            }
        }
    }

    private void applyBuilderControls(CaptureRequest.Builder b) {
        if (b == null) return;
        try {
            if (flashAvailable && !"front".equalsIgnoreCase(facing)) {
                b.set(CaptureRequest.FLASH_MODE, torchOn ? CaptureRequest.FLASH_MODE_TORCH : CaptureRequest.FLASH_MODE_OFF);
            }
            if (useZoomRatioApi && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                b.set(CaptureRequest.CONTROL_ZOOM_RATIO, Math.max(minZoom, Math.min(maxZoom, zoomLevel)));
            } else if (activeArraySize != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    try { b.set(CaptureRequest.CONTROL_ZOOM_RATIO, 1.0f); } catch (Exception ignored) {}
                }
                if (zoomLevel > 1.01f) {
                    int w = activeArraySize.width();
                    int h = activeArraySize.height();
                    int cw = Math.max(64, ((int) (w / zoomLevel)) & ~1);
                    int ch = Math.max(64, ((int) (h / zoomLevel)) & ~1);
                    int dx = ((w - cw) / 2) & ~1;
                    int dy = ((h - ch) / 2) & ~1;
                    b.set(CaptureRequest.SCALER_CROP_REGION, new Rect(dx, dy, dx + cw, dy + ch));
                } else {
                    b.set(CaptureRequest.SCALER_CROP_REGION, activeArraySize);
                }
            }
        } catch (Exception ignored) {}
    }

    private void applyLiveCaptureSettings() {
        Handler h = camHandler;
        if (h == null) return;
        h.removeCallbacks(applyLiveSettingsTask);
        long elapsed = android.os.SystemClock.uptimeMillis() - lastLiveApplyMs;
        if (elapsed >= MIN_LIVE_APPLY_MS) {
            h.post(applyLiveSettingsTask);
        } else {
            h.postDelayed(applyLiveSettingsTask, MIN_LIVE_APPLY_MS - elapsed);
        }
    }

    private static boolean containsSpsNal(byte[] buf) {
        if (buf == null || buf.length < 5) return false;
        int limit = Math.min(buf.length - 4, 96);
        for (int i = 0; i < limit; i++) {
            if (buf[i] == 0 && buf[i + 1] == 0) {
                if (buf[i + 2] == 1 && (buf[i + 3] & 0x1F) == 7) return true;
                if (i + 4 < buf.length && buf[i + 2] == 0 && buf[i + 3] == 1 && (buf[i + 4] & 0x1F) == 7) return true;
            }
        }
        return false;
    }

    private void enqueueFrame(FramePkt pkt) {
        synchronized (queueLock) {
            if (pkt.isConfig) {
                sendQueue.addFirst(pkt);
            } else {
                // Non-blocking drop policy: if Wi-Fi momentarily stalls, drop stale delta frames (NEVER stall MediaCodec!)
                if (sendQueue.size() >= MAX_PENDING_PACKETS) {
                    if (pkt.isKey) {
                        // Clear stale backlog so the fresh keyframe goes out IMMEDIATELY!
                        sendQueue.clear();
                        needKeyAfterDrop = false;
                        sendQueue.addLast(pkt);
                    } else {
                        // Drop this delta frame and ask encoder for a clean next keyframe
                        needKeyAfterDrop = true;
                        requestSyncFrame();
                        return;
                    }
                } else {
                    if (needKeyAfterDrop && !pkt.isKey) {
                        return; // Wait for clean keyframe after drop (prevents corrupted macroblocks/freezes!)
                    }
                    if (pkt.isKey) needKeyAfterDrop = false;
                    sendQueue.addLast(pkt);
                }
            }
            queueLock.notifyAll();
        }
    }

    private void clearSendQueue() {
        synchronized (queueLock) {
            sendQueue.clear();
            textSendQueue.clear();
            queueLock.notifyAll();
        }
    }

    private void wsSenderLoop() {
        while (streaming) {
            String txtMsg = null;
            FramePkt pkt = null;
            synchronized (queueLock) {
                while (streaming && textSendQueue.isEmpty() && sendQueue.isEmpty()) {
                    try { queueLock.wait(250); } catch (InterruptedException ignored) {}
                }
                if (!streaming) break;
                if (!textSendQueue.isEmpty()) {
                    txtMsg = textSendQueue.pollFirst();
                } else {
                    pkt = sendQueue.pollFirst();
                }
            }
            SimpleWsClient c = wsClient;
            if (c == null || !c.isOpen()) continue;
            if (txtMsg != null) {
                c.sendText(txtMsg);
            } else if (pkt != null) {
                c.sendBinary(pkt.data, 0, pkt.data.length);
            }
        }
    }

    private void drainEncoderLoop() {
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        long healthyFrames = 0;
        while (streaming) {
            MediaCodec enc = encoder;
            if (enc == null) break;
            try {
                int idx = enc.dequeueOutputBuffer(info, 25000);
                if (idx >= 0) {
                    ByteBuffer outBuf = enc.getOutputBuffer(idx);
                    if (outBuf != null && info.size > 0) {
                        outBuf.position(info.offset);
                        outBuf.limit(info.offset + info.size);

                        boolean isCfg = (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0;
                        boolean isKey = (info.flags & MediaCodec.BUFFER_FLAG_KEY_FRAME) != 0;
                        byte[] cfgCache = cachedConfigBytes;

                        if (isCfg) {
                            byte[] raw = new byte[info.size];
                            outBuf.get(raw);
                            cachedConfigBytes = raw;
                            byte[] pkt = new byte[2 + raw.length];
                            pkt[0] = 0x05;
                            pkt[1] = (byte) (1 | (isKey ? 2 : 0));
                            System.arraycopy(raw, 0, pkt, 2, raw.length);
                            enqueueFrame(new FramePkt(pkt, !isKey, isKey));
                        } else if (isKey && cfgCache != null) {
                            // Read directly into single packet buffer (zero double-copy GC churn!)
                            int probeLen = Math.min(info.size, 96);
                            byte[] head = new byte[probeLen];
                            outBuf.get(head);
                            outBuf.position(info.offset);
                            if (!containsSpsNal(head)) {
                                byte[] pkt = new byte[2 + cfgCache.length + info.size];
                                pkt[0] = 0x05;
                                pkt[1] = 0x03;
                                System.arraycopy(cfgCache, 0, pkt, 2, cfgCache.length);
                                outBuf.get(pkt, 2 + cfgCache.length, info.size);
                                enqueueFrame(new FramePkt(pkt, false, true));
                            } else {
                                byte[] pkt = new byte[2 + info.size];
                                pkt[0] = 0x05;
                                pkt[1] = 0x03;
                                outBuf.get(pkt, 2, info.size);
                                enqueueFrame(new FramePkt(pkt, false, true));
                            }
                        } else {
                            // Common P-frame path: SINGLE allocation straight from MediaCodec ByteBuffer!
                            byte[] pkt = new byte[2 + info.size];
                            pkt[0] = 0x05;
                            pkt[1] = (byte) (isKey ? 2 : 0);
                            outBuf.get(pkt, 2, info.size);
                            enqueueFrame(new FramePkt(pkt, false, isKey));
                        }
                        if (++healthyFrames == 90) {
                            encoderRecoveryCount = 0;
                        }
                    }
                    enc.releaseOutputBuffer(idx, false);
                }
            } catch (IllegalStateException ise) {
                if (streaming && !switchingCamera && encoderRecoveryCount < 3) {
                    encoderRecoveryCount++;
                    scheduleRestartPipeline(true);
                }
                break;
            } catch (Exception ignored) {}
        }
    }

    private synchronized void stopCameraResourcesOnly() {
        streaming = false;
        ++sessionGen;
        if (camHandler != null) {
            try { camHandler.removeCallbacks(applyLiveSettingsTask); } catch (Exception ignored) {}
            try { camHandler.removeCallbacks(debouncedStateTask); } catch (Exception ignored) {}
            if (pendingRebindTask != null) {
                try { camHandler.removeCallbacks(pendingRebindTask); } catch (Exception ignored) {}
                pendingRebindTask = null;
            }
        }
        clearSendQueue();
        CameraCaptureSession prevSess = captureSession;
        captureSession = null;
        if (prevSess != null) {
            try { prevSess.stopRepeating(); } catch (Exception ignored) {}
            try { prevSess.abortCaptures(); } catch (Exception ignored) {}
            try { prevSess.close(); } catch (Exception ignored) {}
        }
        CameraDevice prevCam = cameraDevice;
        CountDownLatch prevLatch = cameraCloseLatch;
        cameraDevice = null;
        cameraCloseLatch = null;
        if (prevCam != null) {
            try { prevCam.close(); } catch (Exception ignored) { if (prevLatch != null) prevLatch.countDown(); }
            // Wait for CameraDevice.StateCallback.onClosed() on the still-alive camThread BEFORE quitting camThread
            // or opening the opposite lens — critical on Samsung A13 Exynos 850 single-ISP HAL!
            if (prevLatch != null) {
                try { prevLatch.await(750, TimeUnit.MILLISECONDS); } catch (InterruptedException ignored) {}
            }
        }
        try { if (encoder != null) encoder.stop(); } catch (Exception ignored) {}
        try { if (encoder != null) encoder.release(); } catch (Exception ignored) {}
        encoder = null;
        try { if (encoderSurface != null) encoderSurface.release(); } catch (Exception ignored) {}
        encoderSurface = null;
        if (encoderOutThread != null) {
            try { encoderOutThread.join(400); } catch (Exception ignored) {}
            encoderOutThread = null;
        }
        if (senderThread != null) {
            try { senderThread.join(400); } catch (Exception ignored) {}
            senderThread = null;
        }
        if (camThread != null) {
            try { camThread.quitSafely(); } catch (Exception ignored) {}
            camThread = null;
            camHandler = null;
        }
    }

    private synchronized void stopCameraPipeline(boolean notifyServer) {
        stopCameraResourcesOnly();
        isRunning = false;
        publishStartedOnWs = false;
        if (notifyServer && wsClient != null && wsClient.isOpen()) {
            wsClient.sendText("{\"type\":\"cam_publish_stop\"}");
        }
        if (wsClient != null) {
            wsClient.close();
            wsClient = null;
        }
        releaseLocks();
        emitUiStatus(false, null);
        try { stopForeground(true); } catch (Exception ignored) {}
    }

    @Override
    public void onDestroy() {
        if (orientationListener != null) {
            try { orientationListener.disable(); } catch (Exception ignored) {}
            orientationListener = null;
        }
        stopCameraPipeline(true);
        try { pipelineExec.shutdownNow(); } catch (Exception ignored) {}
        if (activeInstance == this) activeInstance = null;
        super.onDestroy();
    }
}
