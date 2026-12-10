package eg.ammarwael.knit;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ComponentCallbacks2;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioPlaybackCaptureConfiguration;
import android.media.AudioRecord;
import android.media.Image;
import android.media.ImageReader;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.view.Display;
import android.view.Surface;
import android.view.WindowManager;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.util.ArrayDeque;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

/**
 * Zero-USB Native Phone Screen Mirroring Service (MediaProjection + Hardware H.264 Baseline).
 * Dynamically adapts Portrait <-> Landscape in real time (zero double-letterboxing on fullscreen games/videos!)
 * without disconnecting or re-asking for Share Screen permission — works on ALL Android 7–16 phones!
 */
public final class KnitScreenService extends Service {
    public static final String ACTION_START = "eg.ammarwael.knit.SCREEN_START";
    public static final String ACTION_STOP = "eg.ammarwael.knit.SCREEN_STOP";
    public static final String ACTION_ONE_SHOT = "eg.ammarwael.knit.SCREEN_ONE_SHOT";
    public static final String EXTRA_RESULT_CODE = "resultCode";
    public static final String EXTRA_RESULT_DATA = "resultData";
    public static final String EXTRA_WS_URL = "wsUrl";
    public static final String EXTRA_MAX_SIZE = "maxSize";
    public static final String EXTRA_FPS = "fps";
    public static final String EXTRA_AUDIO = "audio";
    public static final String EXTRA_SHOT_REQ_ID = "shotReqId";

    public interface ShotCallback {
        void onShotCaptured(String reqId, String dataUrl, String error);
    }
    public static volatile ShotCallback shotCallback = null;

    private static final String CHANNEL_ID = "knit_screen_channel";
    private static final int NOTIF_ID = 4102;
    private static final int MAX_PENDING_PACKETS = 5;

    public static volatile boolean isRunning = false;
    private static volatile KnitScreenService activeInstance = null;
    private static volatile boolean standbyActive = false;

    public static boolean hasStandbySession() {
        KnitScreenService inst = activeInstance;
        return standbyActive && inst != null && inst.standbyProj != null && inst.standbyVd != null && !inst.streaming;
    }

    public static boolean grabStandbyShot(String reqId) {
        KnitScreenService inst = activeInstance;
        if (!hasStandbySession() || inst == null || reqId == null || reqId.isEmpty()) return false;
        inst.requestStandbyCapture(reqId);
        return true;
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

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private DisplayManager displayManager;
    private DisplayManager.DisplayListener displayListener;

    private MediaProjection mediaProjection;
    private VirtualDisplay virtualDisplay;
    private MediaCodec encoder;
    private Surface encoderSurface;
    private SimpleWsClient wsClient;
    private Thread outThread;
    private Thread senderThread;
    private Thread audioThread;
    private volatile AudioRecord audioRecord;
    private volatile boolean audioCaptureWanted = true;
    private volatile boolean audioCaptureActive = false;
    private volatile boolean streaming = false;
    private int savedMusicVolume = -1;
    private boolean phoneSpeakerSilenced = false;

    public static void setAudioEnabledDirect(boolean enabled) {
        KnitScreenService inst = activeInstance;
        if (inst == null) return;
        inst.audioCaptureWanted = enabled;
        if (inst.streaming) {
            if (enabled) inst.startAudioCaptureIfSupported();
            else inst.stopAudioCapture();
        }
    }
    private volatile boolean encoderActive = false;
    private volatile boolean reconfiguring = false;
    private volatile byte[] cachedConfigBytes = null;
    private volatile boolean needKeyAfterDrop = false;

    // Reusable Zero-Bandwidth Standby Screenshot Session (asks "Share Screen" ONLY ONCE per session!)
    private MediaProjection standbyProj;
    private VirtualDisplay standbyVd;
    private ImageReader standbyReader;
    private HandlerThread standbyThread;
    private Handler standbyHandler;
    private final Object standbyLock = new Object();
    private Bitmap lastStandbyBmp = null;
    private int standbyW = 0;
    private int standbyH = 0;
    private int standbyDpi = 420;
    private long lastStandbyCopyMs = 0L;
    private volatile String pendingStandbyReqId = null;
    private volatile long pendingStandbyStartMs = 0L;
    private DisplayManager.DisplayListener standbyDisplayListener;

    private int configuredMaxSize = 1080;
    private int configuredFps = 30;
    private int currentDensityDpi = 420;
    private int streamWidth = 720;
    private int streamHeight = 1280;
    private int lastDisplayW = 0;
    private int lastDisplayH = 0;
    private long lastResizeAtMs = 0L;

    private final Object queueLock = new Object();
    private final ArrayDeque<FramePkt> sendQueue = new ArrayDeque<>(6);

    private final Runnable orientationPollTask = new Runnable() {
        @Override
        public void run() {
            if (!streaming) return;
            checkOrientationAndResize();
            mainHandler.postDelayed(this, 450);
        }
    };

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        activeInstance = this;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null && nm.getNotificationChannel(CHANNEL_ID) == null) {
                NotificationChannel ch = new NotificationChannel(
                        CHANNEL_ID,
                        getString(R.string.notif_screen_channel),
                        NotificationManager.IMPORTANCE_LOW
                );
                ch.setSound(null, null);
                ch.enableVibration(false);
                nm.createNotificationChannel(ch);
            }
        }
        displayManager = (DisplayManager) getSystemService(Context.DISPLAY_SERVICE);
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (streaming) {
            mainHandler.postDelayed(this::checkOrientationAndResize, 120);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) return START_NOT_STICKY;
        String action = intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopStandbySession(false);
            stopScreenMirror(true, true);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_ONE_SHOT.equals(action)) {
            int resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED);
            Intent resultData = intent.getParcelableExtra(EXTRA_RESULT_DATA);
            String reqId = intent.getStringExtra(EXTRA_SHOT_REQ_ID);
            if (reqId != null && !reqId.isEmpty() && hasStandbySession()) {
                requestStandbyCapture(reqId);
                return START_STICKY;
            }
            if (resultCode != Activity.RESULT_OK || resultData == null || reqId == null || reqId.isEmpty()) {
                deliverOneShot(reqId, null, "Screenshot permission denied");
                if (!streaming && !standbyActive) stopSelf();
                return START_NOT_STICKY;
            }
            if (!startForegroundProjection(true)) {
                deliverOneShot(reqId, null, "Could not start screen capture service");
                if (!streaming && !standbyActive) stopSelf();
                return START_NOT_STICKY;
            }
            startStandbyAndCaptureFirst(resultCode, resultData, reqId);
            return START_STICKY;
        }
        if (ACTION_START.equals(action)) {
            int resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED);
            Intent resultData = intent.getParcelableExtra(EXTRA_RESULT_DATA);
            String wsUrl = intent.getStringExtra(EXTRA_WS_URL);
            int maxSize = intent.getIntExtra(EXTRA_MAX_SIZE, 1080);
            int fps = Math.max(15, Math.min(60, intent.getIntExtra(EXTRA_FPS, 30)));
            boolean wantAudio = intent.getBooleanExtra(EXTRA_AUDIO, true);
            if (resultCode != Activity.RESULT_OK || resultData == null || wsUrl == null || wsUrl.isEmpty()) {
                if (!standbyActive) stopSelf();
                return START_NOT_STICKY;
            }
            stopStandbySession(false);
            if (!startForegroundProjection(false)) {
                stopSelf();
                return START_NOT_STICKY;
            }
            audioCaptureWanted = wantAudio;
            startMirroring(resultCode, resultData, wsUrl, maxSize, fps);
            return START_STICKY;
        }
        return START_NOT_STICKY;
    }

    private boolean startForegroundProjection(boolean isStandbyShotMode) {
        try {
            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
            PendingIntent openPi = PendingIntent.getActivity(this, 20, openIntent, piFlags);

            Intent stopIntent = new Intent(this, KnitScreenService.class);
            stopIntent.setAction(ACTION_STOP);
            PendingIntent stopPi = PendingIntent.getService(this, 21, stopIntent, piFlags);

            Notification.Builder nb = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(this, CHANNEL_ID)
                    : new Notification.Builder(this);
            String title = isStandbyShotMode ? "Knit Instant Phone Shot Ready" : getString(R.string.notif_screen_title);
            String text = isStandbyShotMode
                    ? "Zero-popup instant screenshots enabled — 0 KB/s idle."
                    : getString(R.string.notif_screen_text);
            Notification n = nb.setContentTitle(title)
                    .setContentText(text)
                    .setSmallIcon(R.drawable.ic_stat_knit)
                    .setOngoing(true)
                    .setContentIntent(openPi)
                    .addAction(new Notification.Action.Builder(null, "Stop", stopPi).build())
                    .build();

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
            } else {
                startForeground(NOTIF_ID, n);
            }
            return true;
        } catch (Exception ex) {
            return false;
        }
    }

    private void acquireLocks() {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Knit:ScreenMirrorWake");
                    wakeLock.setReferenceCounted(false);
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire();
        } catch (Exception ignored) {}
        try {
            if (wifiLock == null) {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                            ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                            : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                    wifiLock = wm.createWifiLock(mode, "Knit:ScreenMirrorWifi");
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

    private DisplayMetrics readRealDisplayMetrics() {
        DisplayMetrics dm = new DisplayMetrics();
        try {
            Display disp = displayManager != null ? displayManager.getDisplay(Display.DEFAULT_DISPLAY) : null;
            if (disp == null) {
                WindowManager wm = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
                if (wm != null) disp = wm.getDefaultDisplay();
            }
            if (disp != null) {
                disp.getRealMetrics(dm);
                int rot = disp.getRotation();
                boolean rotated90 = (rot == Surface.ROTATION_90 || rot == Surface.ROTATION_270);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    Display.Mode mode = disp.getMode();
                    if (mode != null && mode.getPhysicalWidth() >= 240 && mode.getPhysicalHeight() >= 240) {
                        int physW = mode.getPhysicalWidth();
                        int physH = mode.getPhysicalHeight();
                        dm.widthPixels = rotated90 ? physH : physW;
                        dm.heightPixels = rotated90 ? physW : physH;
                    }
                }
                if (dm.widthPixels >= 240 && dm.heightPixels >= 240) {
                    if (dm.densityDpi <= 0) dm.densityDpi = 420;
                    return dm;
                }
            }
        } catch (Exception ignored) {}
        dm.widthPixels = 1080;
        dm.heightPixels = 2400;
        dm.densityDpi = 420;
        return dm;
    }

    private int[] computeTargetDims(int rawW, int rawH, int maxSizeCap) {
        int cap = Math.min(Math.max(720, maxSizeCap), 1440);
        int maxDim = Math.max(rawW, rawH);
        double scale = maxDim > cap ? (cap / (double) maxDim) : 1.0;
        int w = Math.max(320, ((int) Math.round(rawW * scale) / 16) * 16);
        int h = Math.max(320, ((int) Math.round(rawH * scale) / 16) * 16);
        return new int[]{ w, h };
    }

    private boolean tryConfigureEncoder(int w, int h, int fps, boolean strictBaseline, boolean noBFrames) {
        MediaCodec enc = null;
        try {
            int longSide = Math.max(w, h);
            int bitrate = longSide >= 1200 ? 5_000_000 : (longSide >= 960 ? 3_500_000 : 2_200_000);
            MediaFormat fmt = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, w, h);
            fmt.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
            fmt.setInteger(MediaFormat.KEY_BIT_RATE, bitrate);
            fmt.setInteger(MediaFormat.KEY_FRAME_RATE, fps);
            fmt.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1);
            // Critical for VirtualDisplay: repeat static screen frames every 100ms so PC NEVER sits on black screen!
            fmt.setLong(MediaFormat.KEY_REPEAT_PREVIOUS_FRAME_AFTER, 100_000L);

            if (strictBaseline) {
                fmt.setInteger(MediaFormat.KEY_PROFILE, MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline);
                fmt.setInteger(MediaFormat.KEY_LEVEL, MediaCodecInfo.CodecProfileLevel.AVCLevel4);
                fmt.setInteger(MediaFormat.KEY_BITRATE_MODE, MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_CBR);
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
            streamWidth = w;
            streamHeight = h;
            return true;
        } catch (Exception ex) {
            if (enc != null) {
                try { enc.release(); } catch (Exception ignored) {}
            }
            return false;
        }
    }

    private boolean openEncoderWithLadder(int rawW, int rawH, int maxSizeCap, int fps) {
        int[] d1 = computeTargetDims(rawW, rawH, maxSizeCap);
        int[] d2 = computeTargetDims(rawW, rawH, 960);
        return tryConfigureEncoder(d1[0], d1[1], fps, true, true)
                || tryConfigureEncoder(d1[0], d1[1], fps, false, true)
                || tryConfigureEncoder(d1[0], d1[1], 30, false, false)
                || tryConfigureEncoder(d2[0], d2[1], 30, false, false);
    }

    private void registerDisplayWatcher() {
        unregisterDisplayWatcher();
        if (displayManager != null) {
            displayListener = new DisplayManager.DisplayListener() {
                @Override
                public void onDisplayAdded(int displayId) {}
                @Override
                public void onDisplayRemoved(int displayId) {}
                @Override
                public void onDisplayChanged(int displayId) {
                    if (displayId == Display.DEFAULT_DISPLAY && streaming) {
                        mainHandler.postDelayed(() -> checkOrientationAndResize(), 110);
                    }
                }
            };
            try {
                displayManager.registerDisplayListener(displayListener, mainHandler);
            } catch (Exception ignored) {}
        }
        mainHandler.removeCallbacks(orientationPollTask);
        mainHandler.postDelayed(orientationPollTask, 450);
    }

    private void unregisterDisplayWatcher() {
        mainHandler.removeCallbacks(orientationPollTask);
        if (displayManager != null && displayListener != null) {
            try { displayManager.unregisterDisplayListener(displayListener); } catch (Exception ignored) {}
        }
        displayListener = null;
    }

    /**
     * Detects live Portrait <-> Landscape flips (e.g. launching landscape games or fullscreen videos)
     * and dynamically resizes VirtualDisplay + MediaCodec in-place WITHOUT losing MediaProjection!
     */
    private void checkOrientationAndResize() {
        if (!streaming || reconfiguring || mediaProjection == null) return;
        DisplayMetrics dm = readRealDisplayMetrics();
        int rawW = dm.widthPixels;
        int rawH = dm.heightPixels;
        if (rawW < 240 || rawH < 240) return;
        boolean nowLand = rawW > rawH;
        boolean prevLand = lastDisplayW > lastDisplayH;
        if (lastDisplayW > 0 && lastDisplayH > 0 && nowLand == prevLand) return;
        lastDisplayW = rawW;
        lastDisplayH = rawH;
        requestResizeIfNeeded(rawW, rawH, dm.densityDpi);
    }

    private void requestResizeIfNeeded(int rawW, int rawH, int dpi) {
        if (!streaming || reconfiguring || mediaProjection == null) return;
        if (rawW < 240 || rawH < 240) return;
        int[] target = computeTargetDims(rawW, rawH, configuredMaxSize);
        if (target[0] == streamWidth && target[1] == streamHeight) return;
        long now = android.os.SystemClock.uptimeMillis();
        if (now - lastResizeAtMs < 320L) return;
        lastResizeAtMs = now;

        reconfiguring = true;
        final int fRawW = rawW;
        final int fRawH = rawH;
        final int fDpi = dpi > 0 ? dpi : currentDensityDpi;
        new Thread(() -> reconfigureForOrientation(fRawW, fRawH, fDpi), "KnitScreenResize").start();
    }

    private synchronized void reconfigureForOrientation(int rawW, int rawH, int dpi) {
        try {
            if (!streaming || mediaProjection == null) return;
            currentDensityDpi = dpi;

            // 1. Stop current encoder loop cleanly while keeping MediaProjection + WS alive!
            encoderActive = false;
            try { if (virtualDisplay != null) virtualDisplay.setSurface(null); } catch (Exception ignored) {}
            try { if (encoder != null) encoder.stop(); } catch (Exception ignored) {}
            try { if (encoder != null) encoder.release(); } catch (Exception ignored) {}
            encoder = null;
            try { if (encoderSurface != null) encoderSurface.release(); } catch (Exception ignored) {}
            encoderSurface = null;
            if (outThread != null) {
                try { outThread.join(350); } catch (Exception ignored) {}
                outThread = null;
            }

            // 2. Configure fresh encoder at new Portrait or Landscape dimensions (e.g. 1280x576!)
            cachedConfigBytes = null;
            needKeyAfterDrop = false;
            clearSendQueue();
            if (!openEncoderWithLadder(rawW, rawH, configuredMaxSize, configuredFps)) {
                return;
            }

            // 3. Resize existing VirtualDisplay in-place (fallback: recreate with same MediaProjection!)
            boolean vdOk = false;
            if (virtualDisplay != null) {
                try {
                    virtualDisplay.resize(streamWidth, streamHeight, currentDensityDpi);
                    virtualDisplay.setSurface(encoderSurface);
                    vdOk = true;
                } catch (Exception ignored) {
                    try { virtualDisplay.release(); } catch (Exception e2) {}
                    virtualDisplay = null;
                }
            }
            if (!vdOk && mediaProjection != null) {
                virtualDisplay = mediaProjection.createVirtualDisplay(
                        "KnitScreenMirror",
                        streamWidth,
                        streamHeight,
                        currentDensityDpi,
                        DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                        encoderSurface,
                        null,
                        mainHandler
                );
            }

            // 4. Notify PC of exact new width x height so bezel & Fullscreen flip cleanly!
            sendMeta();

            encoderActive = true;
            outThread = new Thread(this::drainLoop, "KnitScreenH264");
            outThread.setPriority(Thread.MAX_PRIORITY);
            outThread.start();

            requestSyncFrame();
            mainHandler.postDelayed(() -> { if (streaming && encoderActive) requestSyncFrame(); }, 250);
        } catch (Exception ignored) {
        } finally {
            reconfiguring = false;
        }
    }

    private void deliverOneShot(String reqId, String dataUrl, String error) {
        if (reqId == null || reqId.isEmpty()) return;
        // Prefer persistent KnitLinkService WS first (works even when user is inside WhatsApp/background!)
        boolean sentLink = KnitLinkService.sendShotReply(reqId, dataUrl, error);
        if (!sentLink) {
            ShotCallback cb = shotCallback;
            if (cb != null) {
                try { cb.onShotCaptured(reqId, dataUrl, error); } catch (Exception ignored) {}
            }
        }
    }

    private static String encodeBitmapToDataUrl(Bitmap bmp) {
        if (bmp == null) return null;
        try {
            ByteArrayOutputStream baos = new ByteArrayOutputStream(131072);
            bmp.compress(Bitmap.CompressFormat.PNG, 100, baos);
            byte[] rawBytes = baos.toByteArray();
            String mime = "image/png";
            if (rawBytes.length > 2_600_000) {
                baos.reset();
                bmp.compress(Bitmap.CompressFormat.JPEG, 94, baos);
                rawBytes = baos.toByteArray();
                mime = "image/jpeg";
            }
            return "data:" + mime + ";base64," + Base64.encodeToString(rawBytes, Base64.NO_WRAP);
        } catch (Exception ignored) {
            return null;
        }
    }

    private static boolean isBitmapNonBlack(Bitmap bmp) {
        if (bmp == null) return false;
        int w = bmp.getWidth();
        int h = bmp.getHeight();
        if (w < 8 || h < 8) return false;
        int stepX = Math.max(1, w / 6);
        int stepY = Math.max(1, h / 6);
        for (int y = stepY; y < h - stepY; y += stepY) {
            for (int x = stepX; x < w - stepX; x += stepX) {
                int px = bmp.getPixel(x, y);
                int r = (px >> 16) & 0xFF;
                int g = (px >> 8) & 0xFF;
                int b = px & 0xFF;
                if (r > 12 || g > 12 || b > 12) return true;
            }
        }
        return false;
    }

    private static Bitmap extractBitmapFromImage(Image img, int w, int h) {
        if (img == null) return null;
        Image.Plane[] planes = img.getPlanes();
        if (planes == null || planes.length == 0) return null;
        ByteBuffer buf = planes[0].getBuffer();
        int pixelStride = planes[0].getPixelStride();
        int rowStride = planes[0].getRowStride();
        int rowPadding = rowStride - pixelStride * w;
        int padPx = pixelStride > 0 ? (rowPadding / pixelStride) : 0;
        Bitmap padded = Bitmap.createBitmap(w + padPx, h, Bitmap.Config.ARGB_8888);
        padded.copyPixelsFromBuffer(buf);
        Bitmap cropped = padPx > 0 ? Bitmap.createBitmap(padded, 0, 0, w, h) : padded;
        if (cropped != padded) padded.recycle();
        return cropped;
    }

    private void attachStandbyReaderLocked(int w, int h) {
        if (standbyReader != null) {
            try { standbyReader.setOnImageAvailableListener(null, null); } catch (Exception ignored) {}
            try { standbyReader.close(); } catch (Exception ignored) {}
            standbyReader = null;
        }
        standbyW = w;
        standbyH = h;
        final int fw = w;
        final int fh = h;
        ImageReader r = ImageReader.newInstance(fw, fh, PixelFormat.RGBA_8888, 2);
        r.setOnImageAvailableListener(ir -> {
            Image img = null;
            try {
                img = ir.acquireLatestImage();
                if (img == null) return;
                long now = android.os.SystemClock.uptimeMillis();
                String reqId = pendingStandbyReqId;
                boolean wantNow = (reqId != null);
                // When idle (no shot requested), drop frames with ZERO pixel copy except a lazy 1.5s cache refresh
                // so static screens can still be captured in <100ms while keeping idle CPU ~0%!
                if (!wantNow && (now - lastStandbyCopyMs) < 1500L) {
                    return;
                }
                Bitmap bmp = extractBitmapFromImage(img, fw, fh);
                if (bmp == null) return;
                if (!isBitmapNonBlack(bmp)) {
                    bmp.recycle();
                    return;
                }
                synchronized (standbyLock) {
                    if (lastStandbyBmp != null) {
                        try { lastStandbyBmp.recycle(); } catch (Exception ignored) {}
                    }
                    lastStandbyBmp = bmp;
                    lastStandbyCopyMs = now;
                }
                if (wantNow) {
                    long elapsed = now - pendingStandbyStartMs;
                    // On initial permission dialog fade, wait 340ms so the OS dialog isn't caught in the shot
                    if (elapsed < 340L && pendingStandbyStartMs > 0L) return;
                    String deliverId = pendingStandbyReqId;
                    if (deliverId != null) {
                        pendingStandbyReqId = null;
                        Bitmap copy = null;
                        synchronized (standbyLock) {
                            if (lastStandbyBmp != null && !lastStandbyBmp.isRecycled()) {
                                copy = lastStandbyBmp.copy(Bitmap.Config.ARGB_8888, false);
                            }
                        }
                        if (copy != null) {
                            String url = encodeBitmapToDataUrl(copy);
                            try { copy.recycle(); } catch (Exception ignored) {}
                            deliverOneShot(deliverId, url, url == null ? "Encode failed" : null);
                        }
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (img != null) { try { img.close(); } catch (Exception ignored) {} }
            }
        }, standbyHandler);
        standbyReader = r;
    }

    private void checkStandbyOrientationResize() {
        if (!standbyActive || standbyVd == null || standbyHandler == null) return;
        DisplayMetrics dm = readRealDisplayMetrics();
        int[] dims = computeTargetDims(Math.max(360, dm.widthPixels), Math.max(360, dm.heightPixels), 1280);
        if (dims[0] == standbyW && dims[1] == standbyH) return;
        standbyHandler.post(() -> {
            synchronized (standbyLock) {
                if (!standbyActive || standbyVd == null) return;
                try {
                    standbyDpi = dm.densityDpi > 0 ? dm.densityDpi : 420;
                    attachStandbyReaderLocked(dims[0], dims[1]);
                    standbyVd.resize(dims[0], dims[1], standbyDpi);
                    standbyVd.setSurface(standbyReader.getSurface());
                } catch (Exception ignored) {}
            }
        });
    }

    /**
     * Starts a lightweight zero-bandwidth standby MediaProjection session ONCE so the FIRST
     * zero-ADB Phone Shot asks "Share Screen" once, and EVERY subsequent Phone Shot (2nd, 3rd, 50th...)
     * captures INSTANTLY in the background with ZERO popups and ZERO Phone Mirror required!
     */
    private void startStandbyAndCaptureFirst(int resultCode, Intent resultData, String reqId) {
        stopStandbySession(false);
        try {
            DisplayMetrics dm = readRealDisplayMetrics();
            int[] dims = computeTargetDims(Math.max(360, dm.widthPixels), Math.max(360, dm.heightPixels), 1280);
            standbyDpi = dm.densityDpi > 0 ? dm.densityDpi : 420;

            MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
            if (mpm == null) {
                deliverOneShot(reqId, null, "MediaProjection unavailable");
                stopForeground(true);
                stopSelf();
                return;
            }
            MediaProjection proj = mpm.getMediaProjection(resultCode, resultData);
            if (proj == null) {
                deliverOneShot(reqId, null, "Screen capture token rejected");
                stopForeground(true);
                stopSelf();
                return;
            }

            standbyThread = new HandlerThread("KnitShotStandby");
            standbyThread.start();
            standbyHandler = new Handler(standbyThread.getLooper());
            standbyProj = proj;
            standbyActive = true;
            pendingStandbyReqId = reqId;
            pendingStandbyStartMs = android.os.SystemClock.uptimeMillis();

            proj.registerCallback(new MediaProjection.Callback() {
                @Override
                public void onCapturedContentResize(int width, int height) {
                    if (standbyActive && width >= 240 && height >= 240) {
                        checkStandbyOrientationResize();
                    }
                }

                @Override
                public void onStop() {
                    stopStandbySession(true);
                    if (!streaming) stopSelf();
                }
            }, mainHandler);

            synchronized (standbyLock) {
                attachStandbyReaderLocked(dims[0], dims[1]);
                standbyVd = proj.createVirtualDisplay(
                        "KnitInstantShot",
                        dims[0],
                        dims[1],
                        standbyDpi,
                        DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                        standbyReader.getSurface(),
                        null,
                        standbyHandler
                );
            }

            if (displayManager != null) {
                standbyDisplayListener = new DisplayManager.DisplayListener() {
                    @Override public void onDisplayAdded(int displayId) {}
                    @Override public void onDisplayRemoved(int displayId) {}
                    @Override public void onDisplayChanged(int displayId) {
                        if (displayId == Display.DEFAULT_DISPLAY && standbyActive) {
                            mainHandler.postDelayed(() -> checkStandbyOrientationResize(), 120);
                        }
                    }
                };
                try { displayManager.registerDisplayListener(standbyDisplayListener, mainHandler); } catch (Exception ignored) {}
            }

            KnitLinkService.sendShotReady(true);

            // Safety fallback for the initial capture if screen goes static right after dialog closes
            standbyHandler.postDelayed(() -> flushPendingStandbyShot(reqId), 850L);
            standbyHandler.postDelayed(() -> {
                if (reqId.equals(pendingStandbyReqId)) {
                    pendingStandbyReqId = null;
                    deliverOneShot(reqId, null, "Phone screen appears locked or protected (black frame)");
                }
            }, 3400L);
        } catch (Exception ex) {
            stopStandbySession(true);
            deliverOneShot(reqId, null, "Screenshot failed: " + ex.getMessage());
            if (!streaming) stopSelf();
        }
    }

    private void requestStandbyCapture(final String reqId) {
        if (!hasStandbySession() || standbyHandler == null) {
            deliverOneShot(reqId, null, "Standby shot session inactive");
            return;
        }
        checkStandbyOrientationResize();
        pendingStandbyStartMs = 0L; // No dialog fade delay on instant subsequent shots!
        pendingStandbyReqId = reqId;
        // Wait briefly (160ms) in case a live frame is arriving right now; otherwise deliver cached latest frame immediately!
        standbyHandler.postDelayed(() -> flushPendingStandbyShot(reqId), 160L);
    }

    private void flushPendingStandbyShot(String reqId) {
        if (!reqId.equals(pendingStandbyReqId)) return;
        Bitmap copy = null;
        synchronized (standbyLock) {
            if (lastStandbyBmp != null && !lastStandbyBmp.isRecycled()) {
                copy = lastStandbyBmp.copy(Bitmap.Config.ARGB_8888, false);
            }
        }
        if (copy != null) {
            pendingStandbyReqId = null;
            String url = encodeBitmapToDataUrl(copy);
            try { copy.recycle(); } catch (Exception ignored) {}
            deliverOneShot(reqId, url, url == null ? "Encode failed" : null);
        }
    }

    private void stopStandbySession(boolean dropForegroundIfNotStreaming) {
        standbyActive = false;
        pendingStandbyReqId = null;
        KnitLinkService.sendShotReady(false);
        if (displayManager != null && standbyDisplayListener != null) {
            try { displayManager.unregisterDisplayListener(standbyDisplayListener); } catch (Exception ignored) {}
            standbyDisplayListener = null;
        }
        synchronized (standbyLock) {
            try { if (standbyVd != null) standbyVd.release(); } catch (Exception ignored) {}
            standbyVd = null;
            try { if (standbyReader != null) standbyReader.close(); } catch (Exception ignored) {}
            standbyReader = null;
            try { if (standbyProj != null) standbyProj.stop(); } catch (Exception ignored) {}
            standbyProj = null;
            if (lastStandbyBmp != null) {
                try { lastStandbyBmp.recycle(); } catch (Exception ignored) {}
                lastStandbyBmp = null;
            }
        }
        if (standbyThread != null) {
            try { standbyThread.quitSafely(); } catch (Exception ignored) {}
            standbyThread = null;
            standbyHandler = null;
        }
        if (dropForegroundIfNotStreaming && !streaming) {
            try { stopForeground(true); } catch (Exception ignored) {}
        }
    }

    private void startMirroring(int resultCode, Intent resultData, String wsUrl, int maxSize, int fps) {
        // IMPORTANT: pass dropForeground=false so we NEVER demote FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
        // before calling getMediaProjection() (mandatory on Android 14/15/16)!
        stopScreenMirror(false, false);
        try {
            configuredMaxSize = Math.min(Math.max(720, maxSize), 1440);
            configuredFps = Math.max(15, Math.min(60, fps));

            DisplayMetrics dm = readRealDisplayMetrics();
            int rawW = Math.max(360, dm.widthPixels);
            int rawH = Math.max(360, dm.heightPixels);
            lastDisplayW = rawW;
            lastDisplayH = rawH;
            currentDensityDpi = dm.densityDpi > 0 ? dm.densityDpi : 420;

            MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
            if (mpm == null) {
                stopScreenMirror(true, true);
                stopSelf();
                return;
            }
            mediaProjection = mpm.getMediaProjection(resultCode, resultData);
            if (mediaProjection == null) {
                stopScreenMirror(true, true);
                stopSelf();
                return;
            }
            // Android 14/15/16 requires registering a Callback BEFORE createVirtualDisplay()!
            // Also handles dynamic single-app & full-screen Portrait <-> Landscape resizes cleanly!
            mediaProjection.registerCallback(new MediaProjection.Callback() {
                @Override
                public void onCapturedContentResize(int width, int height) {
                    if (streaming && width >= 240 && height >= 240) {
                        requestResizeIfNeeded(width, height, currentDensityDpi);
                    }
                }

                @Override
                public void onStop() {
                    stopScreenMirror(true, true);
                    stopSelf();
                }
            }, mainHandler);

            // 4-tier universal H.264 Baseline encoder ladder (Snapdragon, MediaTek/Realme, Vivo, Exynos)
            if (!openEncoderWithLadder(rawW, rawH, configuredMaxSize, configuredFps)) {
                stopScreenMirror(true, true);
                stopSelf();
                return;
            }

            acquireLocks();
            streaming = true;
            encoderActive = true;
            reconfiguring = false;
            isRunning = true;
            cachedConfigBytes = null;
            needKeyAfterDrop = false;
            clearSendQueue();

            wsClient = new SimpleWsClient(wsUrl, TlsPinning.getActivePin(this), new SimpleWsClient.Listener() {
                @Override
                public void onOpen() {
                    sendMeta();
                    byte[] cfg = cachedConfigBytes;
                    if (cfg != null && cfg.length > 0) {
                        byte[] cfgPkt = new byte[2 + cfg.length];
                        cfgPkt[0] = 0x06;
                        cfgPkt[1] = 0x01;
                        System.arraycopy(cfg, 0, cfgPkt, 2, cfg.length);
                        enqueueFrame(new FramePkt(cfgPkt, true, false));
                    }
                    // Force fresh IDR keyframes so PC renders in <150ms even on a static phone screen!
                    requestSyncFrame();
                    mainHandler.postDelayed(() -> { if (streaming && encoderActive) requestSyncFrame(); }, 300);
                    mainHandler.postDelayed(() -> { if (streaming && encoderActive) requestSyncFrame(); }, 900);
                }

                @Override
                public void onText(String text) {
                    if (text == null) return;
                    if (text.contains("native_screen_stop")) {
                        stopScreenMirror(false, true);
                        stopSelf();
                    } else if (text.contains("native_screen_audio")) {
                        try {
                            JSONObject o = new JSONObject(text);
                            boolean en = o.optBoolean("enabled", true);
                            audioCaptureWanted = en;
                            if (en) startAudioCaptureIfSupported();
                            else stopAudioCapture();
                        } catch (Exception ignored) {}
                    } else if (text.contains("requestKeyframe") || text.contains("android_reset_video")) {
                        requestSyncFrame();
                    }
                }

                @Override
                public void onClosed(String reason) {
                    if (streaming) {
                        stopScreenMirror(false, true);
                        stopSelf();
                    }
                }
            });
            wsClient.connectAsync();

            virtualDisplay = mediaProjection.createVirtualDisplay(
                    "KnitScreenMirror",
                    streamWidth,
                    streamHeight,
                    currentDensityDpi,
                    DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                    encoderSurface,
                    null,
                    mainHandler
            );

            registerDisplayWatcher();

            senderThread = new Thread(this::wsSenderLoop, "KnitScreenWs");
            senderThread.setPriority(Thread.NORM_PRIORITY + 1);
            senderThread.start();

            outThread = new Thread(this::drainLoop, "KnitScreenH264");
            outThread.setPriority(Thread.MAX_PRIORITY);
            outThread.start();

            if (audioCaptureWanted) {
                startAudioCaptureIfSupported();
            }
        } catch (Exception ex) {
            stopScreenMirror(true, true);
            stopSelf();
        }
    }

    private void requestSyncFrame() {
        MediaCodec enc = encoder;
        if (enc == null) return;
        try {
            Bundle b = new Bundle();
            b.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0);
            enc.setParameters(b);
        } catch (Exception ignored) {}
    }

    private void sendMeta() {
        SimpleWsClient c = wsClient;
        if (c == null || !c.isOpen()) return;
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "native_phone_meta");
            obj.put("width", streamWidth);
            obj.put("height", streamHeight);
            obj.put("model", Build.MANUFACTURER + " " + Build.MODEL);
            c.sendText(obj.toString());
        } catch (Exception ignored) {}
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
                if (sendQueue.size() >= MAX_PENDING_PACKETS) {
                    if (pkt.isKey) {
                        sendQueue.clear();
                        needKeyAfterDrop = false;
                        sendQueue.addLast(pkt);
                    } else {
                        needKeyAfterDrop = true;
                        requestSyncFrame();
                        return;
                    }
                } else {
                    if (needKeyAfterDrop && !pkt.isKey) return;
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
            queueLock.notifyAll();
        }
    }

    private void wsSenderLoop() {
        while (streaming) {
            FramePkt pkt;
            synchronized (queueLock) {
                while (streaming && sendQueue.isEmpty()) {
                    try { queueLock.wait(250); } catch (InterruptedException ignored) {}
                }
                if (!streaming) break;
                pkt = sendQueue.pollFirst();
            }
            if (pkt == null) continue;
            SimpleWsClient c = wsClient;
            if (c != null && c.isOpen()) {
                c.sendBinary(pkt.data, 0, pkt.data.length);
            }
        }
    }

    private void drainLoop() {
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        while (streaming && encoderActive) {
            MediaCodec enc = encoder;
            if (enc == null) break;
            try {
                int idx = enc.dequeueOutputBuffer(info, 25000);
                if (idx >= 0) {
                    ByteBuffer buf = enc.getOutputBuffer(idx);
                    if (buf != null && info.size > 0) {
                        buf.position(info.offset);
                        buf.limit(info.offset + info.size);
                        byte[] raw = new byte[info.size];
                        buf.get(raw);

                        boolean isCfg = (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0;
                        boolean isKey = (info.flags & MediaCodec.BUFFER_FLAG_KEY_FRAME) != 0;

                        if (isCfg) {
                            cachedConfigBytes = raw;
                        }

                        if (isKey && !isCfg && cachedConfigBytes != null && !containsSpsNal(raw)) {
                            byte[] pkt = new byte[2 + cachedConfigBytes.length + raw.length];
                            pkt[0] = 0x06;
                            pkt[1] = 0x03;
                            System.arraycopy(cachedConfigBytes, 0, pkt, 2, cachedConfigBytes.length);
                            System.arraycopy(raw, 0, pkt, 2 + cachedConfigBytes.length, raw.length);
                            enqueueFrame(new FramePkt(pkt, false, true));
                        } else {
                            boolean hasSps = isCfg || (isKey && containsSpsNal(raw));
                            byte[] pkt = new byte[2 + raw.length];
                            pkt[0] = 0x06;
                            pkt[1] = (byte) ((hasSps ? 1 : 0) | (isKey ? 2 : 0));
                            System.arraycopy(raw, 0, pkt, 2, raw.length);
                            enqueueFrame(new FramePkt(pkt, isCfg && !isKey, isKey));
                        }
                    }
                    enc.releaseOutputBuffer(idx, false);
                }
            } catch (IllegalStateException ise) {
                break;
            } catch (Exception ignored) {}
        }
    }

    private synchronized void silencePhoneSpeakerForPcAudio() {
        try {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;
            if (!phoneSpeakerSilenced) {
                savedMusicVolume = am.getStreamVolume(AudioManager.STREAM_MUSIC);
                phoneSpeakerSilenced = true;
            }
            if (am.getStreamVolume(AudioManager.STREAM_MUSIC) != 0) {
                am.setStreamVolume(AudioManager.STREAM_MUSIC, 0, 0);
            }
        } catch (Exception ignored) {}
    }

    private synchronized void restorePhoneSpeakerVolume() {
        if (!phoneSpeakerSilenced) return;
        phoneSpeakerSilenced = false;
        int restore = savedMusicVolume;
        savedMusicVolume = -1;
        if (restore <= 0) return;
        try {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am != null && am.getStreamVolume(AudioManager.STREAM_MUSIC) == 0) {
                int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
                am.setStreamVolume(AudioManager.STREAM_MUSIC, Math.min(restore, Math.max(1, max)), 0);
            }
        } catch (Exception ignored) {}
    }

    private synchronized void startAudioCaptureIfSupported() {
        if (!streaming || !audioCaptureWanted || audioCaptureActive) return;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return; // AudioPlaybackCapture requires Android 10+ (API 29+)
        if (mediaProjection == null) return;
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) return;

        try {
            final int sampleRate = 48000;
            final int channels = 2;
            AudioPlaybackCaptureConfiguration cfg = new AudioPlaybackCaptureConfiguration.Builder(mediaProjection)
                    .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
                    .addMatchingUsage(AudioAttributes.USAGE_GAME)
                    .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
                    .build();
            AudioFormat fmt = new AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(sampleRate)
                    .setChannelMask(AudioFormat.CHANNEL_IN_STEREO)
                    .build();
            int minBuf = AudioRecord.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_IN_STEREO, AudioFormat.ENCODING_PCM_16BIT);
            int bufSize = Math.max(minBuf * 2, 15360);
            AudioRecord rec = new AudioRecord.Builder()
                    .setAudioFormat(fmt)
                    .setBufferSizeInBytes(bufSize)
                    .setAudioPlaybackCaptureConfig(cfg)
                    .build();
            if (rec.getState() != AudioRecord.STATE_INITIALIZED) {
                try { rec.release(); } catch (Exception ignored) {}
                return;
            }
            rec.startRecording();
            // Route sound exclusively to PC speakers while Phone Audio = ON (auto-restored when OFF or stopped!)
            silencePhoneSpeakerForPcAudio();
            audioRecord = rec;
            audioCaptureActive = true;
            audioThread = new Thread(() -> {
                final int chunkBytes = 3840; // 20ms @ 48kHz stereo 16-bit
                byte[] pkt = new byte[6 + chunkBytes];
                pkt[0] = 0x07;
                pkt[1] = (byte) ((sampleRate >>> 24) & 0xFF);
                pkt[2] = (byte) ((sampleRate >>> 16) & 0xFF);
                pkt[3] = (byte) ((sampleRate >>> 8) & 0xFF);
                pkt[4] = (byte) (sampleRate & 0xFF);
                pkt[5] = (byte) channels;
                int silentStreak = 0;
                while (streaming && audioCaptureActive) {
                    AudioRecord r = audioRecord;
                    if (r == null) break;
                    try {
                        int n = r.read(pkt, 6, chunkBytes);
                        if (n <= 0) {
                            if (n < 0) break;
                            continue;
                        }
                        // Gate pure-zero silence after 10 packets (200ms) to keep idle Wi-Fi at 0 KB/s
                        boolean nonSilent = false;
                        for (int i = 6; i < 6 + n - 1; i += 8) {
                            if (pkt[i] != 0 || pkt[i + 1] != 0) { nonSilent = true; break; }
                        }
                        if (nonSilent) {
                            silentStreak = 0;
                        } else if (++silentStreak > 10) {
                            continue;
                        }
                        SimpleWsClient c = wsClient;
                        if (c != null && c.isOpen()) {
                            c.sendBinary(pkt, 0, 6 + n);
                        }
                    } catch (Exception ignored) {
                        break;
                    }
                }
            }, "KnitScreenAudio");
            audioThread.setPriority(Thread.NORM_PRIORITY + 1);
            audioThread.start();
        } catch (Exception ignored) {
            stopAudioCapture();
        }
    }

    private synchronized void stopAudioCapture() {
        audioCaptureActive = false;
        restorePhoneSpeakerVolume();
        AudioRecord rec = audioRecord;
        audioRecord = null;
        if (rec != null) {
            try { rec.stop(); } catch (Exception ignored) {}
            try { rec.release(); } catch (Exception ignored) {}
        }
        Thread th = audioThread;
        audioThread = null;
        if (th != null && th != Thread.currentThread()) {
            try { th.join(250); } catch (Exception ignored) {}
        }
    }

    private synchronized void stopScreenMirror(boolean notifyServer, boolean dropForeground) {
        streaming = false;
        encoderActive = false;
        reconfiguring = false;
        isRunning = false;
        stopAudioCapture();
        unregisterDisplayWatcher();
        clearSendQueue();
        if (notifyServer && wsClient != null && wsClient.isOpen()) {
            wsClient.sendText("{\"type\":\"native_phone_stopped\"}");
        }
        try { if (virtualDisplay != null) virtualDisplay.release(); } catch (Exception ignored) {}
        virtualDisplay = null;
        try { if (encoder != null) encoder.stop(); } catch (Exception ignored) {}
        try { if (encoder != null) encoder.release(); } catch (Exception ignored) {}
        encoder = null;
        try { if (encoderSurface != null) encoderSurface.release(); } catch (Exception ignored) {}
        encoderSurface = null;
        try { if (mediaProjection != null) mediaProjection.stop(); } catch (Exception ignored) {}
        mediaProjection = null;
        if (outThread != null) {
            try { outThread.join(400); } catch (Exception ignored) {}
            outThread = null;
        }
        if (senderThread != null) {
            try { senderThread.join(400); } catch (Exception ignored) {}
            senderThread = null;
        }
        if (wsClient != null) {
            wsClient.close();
            wsClient = null;
        }
        releaseLocks();
        if (dropForeground) {
            try { stopForeground(true); } catch (Exception ignored) {}
        }
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW && pendingStandbyReqId == null) {
            synchronized (standbyLock) {
                if (lastStandbyBmp != null) {
                    try { lastStandbyBmp.recycle(); } catch (Exception ignored) {}
                    lastStandbyBmp = null;
                }
            }
        }
    }

    @Override
    public void onDestroy() {
        stopStandbySession(false);
        stopScreenMirror(true, true);
        if (activeInstance == this) activeInstance = null;
        super.onDestroy();
    }
}
