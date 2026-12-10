package eg.ammarwael.knit;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.graphics.PixelFormat;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.wifi.WifiManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.service.notification.StatusBarNotification;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Toast;
import java.util.Locale;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Persistent lightweight Foreground Service that keeps the Phone <-> PC WebSocket link
 * alive indefinitely while the user switches to WhatsApp or any other app (beyond Android's
 * 30-second WebView background freeze), AND reads/writes the Android clipboard cleanly in
 * the background using a 1x1 invisible focusable overlay (when Display Over Other Apps is granted).
 */
public final class KnitLinkService extends Service {
    public static final String ACTION_START = "eg.ammarwael.knit.LINK_START";
    public static final String ACTION_STOP = "eg.ammarwael.knit.LINK_STOP";
    public static final String ACTION_EXIT = "eg.ammarwael.knit.LINK_EXIT";
    public static final String ACTION_RESTORE_NOTIF = "eg.ammarwael.knit.LINK_RESTORE_NOTIF";
    public static final String ACTION_SYNC_STATE = "eg.ammarwael.knit.LINK_SYNC_STATE";
    public static final String ACTION_AI_RESPOND = "eg.ammarwael.knit.AI_RESPOND";
    public static final String EXTRA_WS_URL = "wsUrl";
    public static final String EXTRA_CERT_SHA256 = "certSha256";
    public static final String EXTRA_PC_NAME = "pcName";
    public static final String EXTRA_MODEL = "model";
    public static final String EXTRA_ALERT_ID = "alertId";
    public static final String EXTRA_ACTION_ID = "actionId";
    public static final String EXTRA_ACTION_LABEL = "actionLabel";
    public static final String EXTRA_NOTIF_ID = "notifId";

    private static final String LEGACY_CHANNEL_ID = "knit_link_channel";
    private static final String CHANNEL_ID = "knit_bg_running_v2";
    private static final String AI_CHANNEL_ID = "knit_ai_alerts_channel";
    private static final String PREFS = "knit_prefs";
    private static final String KEY_LINK_WS = "link_ws_url";
    private static final String KEY_LINK_CERT = "link_cert_sha256";
    private static final String KEY_LINK_PC = "link_pc_name";
    private static final String KEY_LINK_MODEL = "link_device_model";
    private static final int NOTIF_ID = 4103;
    private static final int AI_NOTIF_BASE = 5200;

    public static volatile boolean isRunning = false;
    private static volatile KnitLinkService activeInstance = null;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor();
    private ScheduledFuture<?> pingTask;
    private ScheduledFuture<?> reconnectTask;

    private String wsUrl = "";
    private String certSha256 = "";
    private String pcName = "PC";
    private String deviceModel = "Android Phone";
    private volatile boolean stopped = false;
    private int reconnectAttempt = 0;

    private SimpleWsClient wsClient;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private BroadcastReceiver batteryReceiver;
    private volatile int lastBatteryLevel = -1;
    private volatile boolean lastBatteryCharging = false;

    public static void notifyOverlayChanged(Context ctx) {
        KnitLinkService inst = activeInstance;
        if (inst != null && !inst.stopped) {
            inst.sendRegister();
        }
    }

    public static void refreshNotification(Context ctx) {
        KnitLinkService inst = activeInstance;
        if (inst != null && !inst.stopped && isRunning) {
            inst.mainHandler.post(() -> {
                if (!inst.stopped && isRunning) {
                    inst.postLockedNotification();
                }
            });
        }
    }

    public static void sendShotReady(boolean ready) {
        KnitLinkService inst = activeInstance;
        if (inst == null || inst.stopped) return;
        SimpleWsClient c = inst.wsClient;
        if (c == null || !c.isOpen()) return;
        try {
            JSONObject msg = new JSONObject();
            msg.put("type", "native_shot_ready");
            msg.put("ready", ready);
            c.sendText(msg.toString());
        } catch (Exception ignored) {}
    }

    public static boolean sendShotReply(String reqId, String dataUrl, String error) {
        KnitLinkService inst = activeInstance;
        if (inst == null || inst.stopped || reqId == null || reqId.isEmpty()) return false;
        SimpleWsClient c = inst.wsClient;
        if (c == null || !c.isOpen()) return false;
        try {
            JSONObject msg = new JSONObject();
            msg.put("type", "native_shot_reply");
            msg.put("reqId", reqId);
            if (dataUrl != null) msg.put("dataUrl", dataUrl);
            if (error != null) msg.put("error", error);
            return c.sendText(msg.toString());
        } catch (Exception ignored) {
            return false;
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        activeInstance = this;
        ensureChannel();
        registerBatteryWatcher();
    }

    private void readCurrentBattery() {
        try {
            Intent bi = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (bi != null) parseBatteryIntent(bi, false);
        } catch (Exception ignored) {}
    }

    private void parseBatteryIntent(Intent bi, boolean pushIfChanged) {
        if (bi == null) return;
        int lvl = bi.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = bi.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        if (lvl < 0 || scale <= 0) return;
        int pct = Math.max(0, Math.min(100, Math.round((lvl * 100f) / scale)));
        int status = bi.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        int plugged = bi.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);
        boolean charging = (status == BatteryManager.BATTERY_STATUS_CHARGING
                || status == BatteryManager.BATTERY_STATUS_FULL
                || plugged > 0);
        boolean changed = (pct != lastBatteryLevel || charging != lastBatteryCharging);
        lastBatteryLevel = pct;
        lastBatteryCharging = charging;
        if (pushIfChanged && changed) {
            sendBatteryUpdate();
        }
    }

    private void registerBatteryWatcher() {
        if (batteryReceiver != null) return;
        readCurrentBattery();
        batteryReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (intent != null && Intent.ACTION_BATTERY_CHANGED.equals(intent.getAction())) {
                    parseBatteryIntent(intent, true);
                }
            }
        };
        try {
            IntentFilter f = new IntentFilter(Intent.ACTION_BATTERY_CHANGED);
            if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(batteryReceiver, f, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(batteryReceiver, f);
            }
        } catch (Exception ignored) {}
    }

    private void unregisterBatteryWatcher() {
        if (batteryReceiver != null) {
            try { unregisterReceiver(batteryReceiver); } catch (Exception ignored) {}
            batteryReceiver = null;
        }
    }

    private void sendBatteryUpdate() {
        SimpleWsClient c = wsClient;
        if (c == null || !c.isOpen() || lastBatteryLevel < 0) return;
        try {
            JSONObject msg = new JSONObject();
            msg.put("type", "phone_battery");
            msg.put("level", lastBatteryLevel);
            msg.put("charging", lastBatteryCharging);
            msg.put("model", deviceModel);
            c.sendText(msg.toString());
        } catch (Exception ignored) {}
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            // Android START_STICKY process revival (e.g., after OEM LMK trim): restore saved PC link automatically!
            try {
                SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
                String savedUrl = prefs.getString(KEY_LINK_WS, "");
                if (savedUrl != null && !savedUrl.isEmpty()) {
                    wsUrl = savedUrl;
                    certSha256 = prefs.getString(KEY_LINK_CERT, "");
                    if (certSha256 != null && !certSha256.isEmpty()) {
                        TlsPinning.setActivePin(this, certSha256);
                    }
                    pcName = prefs.getString(KEY_LINK_PC, "PC");
                    deviceModel = prefs.getString(KEY_LINK_MODEL, buildDeviceModel());
                    stopped = false;
                    isRunning = true;
                    if (startForegroundSafe()) {
                        acquireLocks();
                        reconnectAttempt = 0;
                        connectWs();
                        ensurePingLoop();
                        return START_STICKY;
                    }
                    isRunning = false;
                }
            } catch (Exception ignored) {}
            stopSelf();
            return START_NOT_STICKY;
        }
        String action = intent.getAction();
        if (ACTION_EXIT.equals(action)) {
            performFullAppExit();
            return START_NOT_STICKY;
        }
        if (ACTION_RESTORE_NOTIF.equals(action)) {
            if (!stopped && isRunning) {
                startForegroundSafe();
                mainHandler.postDelayed(() -> {
                    if (!stopped && isRunning) {
                        postLockedNotification();
                    }
                }, 180L);
                return START_STICKY;
            }
            return START_NOT_STICKY;
        }
        if (ACTION_STOP.equals(action)) {
            try {
                getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                        .remove(KEY_LINK_WS)
                        .remove("last_active_web_url")
                        .remove("last_active_cert_sha256")
                        .commit();
            } catch (Exception ignored) {}
            shutdownPipeline();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_SYNC_STATE.equals(action)) {
            sendRegister();
            return START_STICKY;
        }
        if (ACTION_AI_RESPOND.equals(action)) {
            String alertId = intent.getStringExtra(EXTRA_ALERT_ID);
            String actId = intent.getStringExtra(EXTRA_ACTION_ID);
            String actLabel = intent.getStringExtra(EXTRA_ACTION_LABEL);
            int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, 0);
            if (notifId > 0) {
                try {
                    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                    if (nm != null) nm.cancel(notifId);
                } catch (Exception ignored) {}
            }
            if (alertId != null && !alertId.isEmpty()) {
                sendAiAlertResponse(alertId, actId != null ? actId : "", actLabel != null ? actLabel : "");
                final String toastLabel = (actLabel != null && !actLabel.isEmpty()) ? actLabel : "Sent";
                mainHandler.post(() -> {
                    try { Toast.makeText(getApplicationContext(), "Knit AI: " + toastLabel, Toast.LENGTH_SHORT).show(); } catch (Exception ignored) {}
                });
            }
            return START_STICKY;
        }
        if (ACTION_START.equals(action)) {
            String nextUrl = intent.getStringExtra(EXTRA_WS_URL);
            String nextCert = intent.getStringExtra(EXTRA_CERT_SHA256);
            String nextPc = intent.getStringExtra(EXTRA_PC_NAME);
            String nextModel = intent.getStringExtra(EXTRA_MODEL);
            if (nextUrl == null || nextUrl.isEmpty() || !TlsPinning.isAllowedWsUrl(nextUrl)) {
                stopSelf();
                return START_NOT_STICKY;
            }
            boolean urlChanged = !nextUrl.equals(wsUrl);
            wsUrl = nextUrl;
            certSha256 = TlsPinning.normalizeSha256(nextCert != null ? nextCert : TlsPinning.getActivePin(this));
            if (!certSha256.isEmpty()) {
                TlsPinning.setActivePin(this, certSha256);
            }
            if (nextPc != null && !nextPc.isEmpty()) pcName = nextPc;
            if (nextModel != null && !nextModel.isEmpty()) deviceModel = nextModel;
            else deviceModel = buildDeviceModel();
            try {
                getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                        .putString(KEY_LINK_WS, wsUrl)
                        .putString(KEY_LINK_CERT, certSha256)
                        .putString(KEY_LINK_PC, pcName)
                        .putString(KEY_LINK_MODEL, deviceModel)
                        .apply();
            } catch (Exception ignored) {}

            stopped = false;
            isRunning = true;
            if (!startForegroundSafe()) {
                isRunning = false;
                stopSelf();
                return START_NOT_STICKY;
            }
            acquireLocks();
            if (urlChanged || wsClient == null || !wsClient.isOpen()) {
                reconnectAttempt = 0;
                connectWs();
            } else {
                sendRegister();
            }
            ensurePingLoop();
            return START_STICKY;
        }
        return START_NOT_STICKY;
    }

    private static String buildDeviceModel() {
        String m = Build.MANUFACTURER != null ? Build.MANUFACTURER.trim() : "";
        String d = Build.MODEL != null ? Build.MODEL.trim() : "Android";
        if (!m.isEmpty() && !d.toLowerCase(Locale.US).startsWith(m.toLowerCase(Locale.US))) {
            return m.substring(0, 1).toUpperCase(Locale.US) + m.substring(1) + " " + d;
        }
        return d;
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) {
                try { nm.deleteNotificationChannel(LEGACY_CHANNEL_ID); } catch (Exception ignored) {}
                if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                    NotificationChannel ch = new NotificationChannel(
                            CHANNEL_ID,
                            getString(R.string.notif_link_channel),
                            NotificationManager.IMPORTANCE_LOW
                    );
                    ch.setSound(null, null);
                    ch.enableVibration(false);
                    ch.setShowBadge(false);
                    ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                    nm.createNotificationChannel(ch);
                }
                if (nm.getNotificationChannel(AI_CHANNEL_ID) == null) {
                    NotificationChannel aiCh = new NotificationChannel(
                            AI_CHANNEL_ID,
                            getString(R.string.notif_ai_channel),
                            NotificationManager.IMPORTANCE_HIGH
                    );
                    aiCh.enableVibration(true);
                    aiCh.setVibrationPattern(new long[]{0L, 180L, 90L, 180L});
                    aiCh.setShowBadge(true);
                    aiCh.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                    try {
                        AudioAttributes attrs = new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                .build();
                        aiCh.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION), attrs);
                    } catch (Exception ignored) {}
                    nm.createNotificationChannel(aiCh);
                }
            }
        }
    }

    private int aiNotifIdFor(String alertId) {
        if (alertId == null || alertId.isEmpty()) return AI_NOTIF_BASE;
        int h = alertId.hashCode();
        if (h == Integer.MIN_VALUE) h = 0;
        return AI_NOTIF_BASE + (Math.abs(h) % 750);
    }

    private boolean isScreenInteractive() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) return pm.isInteractive();
        } catch (Exception ignored) {}
        return true;
    }

    private void sendAiAlertResponse(String alertId, String actionId, String label) {
        try {
            JSONObject msg = new JSONObject();
            msg.put("type", "ai_alert_respond");
            msg.put("alertId", alertId);
            msg.put("actionId", actionId);
            msg.put("label", label);
            final String payload = msg.toString();
            SimpleWsClient c = wsClient;
            if (c != null && c.isOpen()) {
                c.sendText(payload);
            } else {
                connectWs();
                scheduler.schedule(() -> {
                    SimpleWsClient c2 = wsClient;
                    if (c2 != null && c2.isOpen()) c2.sendText(payload);
                }, 1400, TimeUnit.MILLISECONDS);
            }
        } catch (Exception ignored) {}
    }

    private void postAiAlertNotification(JSONObject alert, String lang) {
        if (alert == null) return;
        try {
            String alertId = alert.optString("id", "");
            if (alertId.isEmpty()) return;
            String source = alert.optString("source", "");
            // If user is actively looking at Knit with screen ON (and not a manual Test Alert),
            // Knit's in-app interactive banner handles it cleanly without double-covering the screen.
            if (MainActivity.isActivityVisible && isScreenInteractive() && !"test".equals(source)) {
                return;
            }
            ensureChannel();
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm == null) return;

            String provider = alert.optString("provider", "antigravity");
            String kind = alert.optString("kind", "done");
            boolean isAr = "ar".equalsIgnoreCase(lang);
            String title = isAr && !alert.optString("titleAr", "").isEmpty()
                    ? alert.optString("titleAr")
                    : alert.optString("title", "Knit AI Alert");
            String body = alert.optString("body", "");
            int qIdx = alert.optInt("questionIndex", 0);
            int notifId = aiNotifIdFor(alertId);
            // Cancel prior notification cleanly when advancing Q1 -> Q2 so Q2 pops fresh!
            try { nm.cancel(notifId); } catch (Exception ignored) {}

            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);

            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            openIntent.putExtra("knit_open_tab", "ag");
            openIntent.putExtra("knit_ai_provider", provider);
            openIntent.putExtra("knit_alert_id", alertId);
            PendingIntent openPi = PendingIntent.getActivity(this, notifId * 20 + qIdx * 4, openIntent, piFlags);

            Notification.Builder nb = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(this, AI_CHANNEL_ID)
                    : new Notification.Builder(this);

            nb.setContentTitle(title)
                    .setContentText(body)
                    .setStyle(new Notification.BigTextStyle().bigText(body))
                    .setSmallIcon(R.drawable.ic_stat_knit)
                    .setAutoCancel(true)
                    .setContentIntent(openPi)
                    .setCategory(Notification.CATEGORY_MESSAGE)
                    .setVisibility(Notification.VISIBILITY_PUBLIC);

            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                nb.setPriority(Notification.PRIORITY_HIGH);
                nb.setDefaults(Notification.DEFAULT_ALL);
            }

            JSONArray actions = alert.optJSONArray("actions");
            if (actions != null && actions.length() > 0) {
                int maxDirect = "question".equals(kind) && actions.length() > 2 ? 2 : Math.min(3, actions.length());
                for (int i = 0; i < maxDirect; i++) {
                    JSONObject act = actions.optJSONObject(i);
                    if (act == null) continue;
                    String actId = act.optString("id", "act_" + i);
                    String rawLabel = act.optString("label", "").trim();
                    if (rawLabel.isEmpty()) continue;
                    String shortLabel = rawLabel.length() > 22 ? rawLabel.substring(0, 21) + "…" : rawLabel;

                    Intent actIntent = new Intent(this, KnitLinkService.class);
                    actIntent.setAction(ACTION_AI_RESPOND);
                    actIntent.putExtra(EXTRA_ALERT_ID, alertId);
                    actIntent.putExtra(EXTRA_ACTION_ID, actId);
                    actIntent.putExtra(EXTRA_ACTION_LABEL, rawLabel);
                    actIntent.putExtra(EXTRA_NOTIF_ID, notifId);
                    PendingIntent actPi = PendingIntent.getService(this, notifId * 20 + qIdx * 4 + 1 + i, actIntent, piFlags);
                    nb.addAction(new Notification.Action.Builder(null, shortLabel, actPi).build());
                }
                if ("question".equals(kind) && actions.length() > 2) {
                    String moreLbl = isAr ? "كل الاختيارات" : "All Choices";
                    nb.addAction(new Notification.Action.Builder(null, moreLbl, openPi).build());
                }
            }

            nm.notify(notifId, nb.build());
        } catch (Exception ignored) {}
    }

    private void cancelAiAlertNotification(String alertId) {
        if (alertId == null || alertId.isEmpty()) return;
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(aiNotifIdFor(alertId));
        } catch (Exception ignored) {}
    }

    private Notification buildNotification() {
        boolean isAr = false;
        try {
            isAr = "ar".equalsIgnoreCase(getSharedPreferences(PREFS, MODE_PRIVATE).getString("selector_lang", "en"));
        } catch (Exception ignored) {}

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent openPi = PendingIntent.getActivity(this, 30, openIntent, piFlags);

        Intent exitIntent = new Intent(this, KnitLinkService.class);
        exitIntent.setAction(ACTION_EXIT);
        PendingIntent exitPi = PendingIntent.getService(this, 31, exitIntent, piFlags);

        Intent restoreIntent = new Intent(this, KnitLinkService.class);
        restoreIntent.setAction(ACTION_RESTORE_NOTIF);
        PendingIntent restorePi = PendingIntent.getService(this, 32, restoreIntent, piFlags);

        String title = isAr ? "Knit شغال في الخلفية" : "Knit is running in background";
        String body = isAr
                ? ("متصل بـ " + pcName + " • اضغط للفتح أو Exit للإغلاق التام")
                : ("Connected to " + pcName + " • Tap to open Hub or Exit to close");
        String exitLabel = isAr ? "خروج (Exit)" : "Exit";

        Notification.Builder nb = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        nb.setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setSmallIcon(R.drawable.ic_stat_knit)
                .setOngoing(true)
                .setAutoCancel(false)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setCategory(Notification.CATEGORY_SERVICE)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(openPi)
                .setDeleteIntent(restorePi)
                .addAction(new Notification.Action.Builder(null, exitLabel, exitPi).build());

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            nb.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            nb.setPriority(Notification.PRIORITY_LOW);
        }

        Notification n = nb.build();
        n.flags |= Notification.FLAG_ONGOING_EVENT
                | Notification.FLAG_NO_CLEAR
                | Notification.FLAG_FOREGROUND_SERVICE;
        return n;
    }

    private void postLockedNotification() {
        if (stopped || !isRunning) return;
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(NOTIF_ID, buildNotification());
            }
        } catch (Exception ignored) {}
    }

    private void ensureLockedNotificationVisible() {
        if (stopped || !isRunning) return;
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm == null) return;
            StatusBarNotification[] active = nm.getActiveNotifications();
            if (active != null) {
                for (StatusBarNotification sbn : active) {
                    if (sbn != null && sbn.getId() == NOTIF_ID) return;
                }
            }
            mainHandler.post(() -> {
                if (!stopped && isRunning) startForegroundSafe();
            });
        } catch (Exception ignored) {}
    }

    private void performFullAppExit() {
        stopped = true;
        isRunning = false;
        mainHandler.removeCallbacksAndMessages(null);
        try {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                    .remove(KEY_LINK_WS)
                    .remove("last_active_web_url")
                    .remove("last_active_cert_sha256")
                    .commit();
        } catch (Exception ignored) {}
        try { stopService(new Intent(this, KnitCameraService.class)); } catch (Exception ignored) {}
        try { stopService(new Intent(this, KnitScreenService.class)); } catch (Exception ignored) {}
        MainActivity.exitAppCompletely();
        shutdownPipeline();
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.cancel(NOTIF_ID);
                nm.cancelAll();
            }
        } catch (Exception ignored) {}
        stopSelf();
    }

    private boolean startForegroundSafe() {
        Notification n = buildNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                // connectedDevice has ZERO 6-hour Android 15 timeout (unlike dataSync) and higher OEM survival priority!
                startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
                return true;
            } catch (Exception ex1) {
                try {
                    startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
                    return true;
                } catch (Exception ex2) {
                    try {
                        startForeground(NOTIF_ID, n);
                        return true;
                    } catch (Exception ignored) {
                        return false;
                    }
                }
            }
        }
        try {
            startForeground(NOTIF_ID, n);
            return true;
        } catch (Exception ex) {
            return false;
        }
    }

    @Override
    public void onTimeout(int startId) {
        shutdownPipeline();
        stopSelf(startId);
    }

    @Override
    public void onTimeout(int startId, int fgsType) {
        shutdownPipeline();
        stopSelf(startId);
    }

    private void acquireLocks() {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Knit:LinkWakeLock");
                    wakeLock.setReferenceCounted(false);
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire(12 * 60 * 60 * 1000L);
        } catch (Exception ignored) {}

        try {
            if (wifiLock == null) {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                            ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                            : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                    wifiLock = wm.createWifiLock(mode, "Knit:LinkWifiLock");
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

    private void ensurePingLoop() {
        if (pingTask != null && !pingTask.isCancelled()) return;
        pingTask = scheduler.scheduleAtFixedRate(() -> {
            if (stopped) return;
            if (wakeLock == null || !wakeLock.isHeld()) acquireLocks();
            ensureLockedNotificationVisible();
            SimpleWsClient c = wsClient;
            if (c != null && c.isOpen()) {
                c.sendPing();
                c.sendText("{\"type\":\"link_ping\"}");
            } else if (!stopped) {
                connectWs();
            }
        }, 12, 12, TimeUnit.SECONDS);
    }

    private synchronized void connectWs() {
        if (stopped || wsUrl == null || wsUrl.isEmpty()) return;
        if (reconnectTask != null) {
            reconnectTask.cancel(false);
            reconnectTask = null;
        }
        if (wsClient != null) {
            try { wsClient.close(); } catch (Exception ignored) {}
            wsClient = null;
        }
        final String targetUrl = wsUrl;
        final String targetPin = !certSha256.isEmpty() ? certSha256 : TlsPinning.getActivePin(this);
        final SimpleWsClient client = new SimpleWsClient(targetUrl, targetPin, new SimpleWsClient.Listener() {
            @Override
            public void onOpen() {
                reconnectAttempt = 0;
                sendRegister();
            }

            @Override
            public void onText(String text) {
                handleServerMessage(text);
            }

            @Override
            public void onClosed(String reason) {
                if (stopped || !targetUrl.equals(wsUrl)) return;
                int delayMs = Math.min(6000, 1200 + (reconnectAttempt * 1100));
                reconnectAttempt = Math.min(reconnectAttempt + 1, 6);
                try {
                    reconnectTask = scheduler.schedule(() -> {
                        if (!stopped && targetUrl.equals(wsUrl)) connectWs();
                    }, delayMs, TimeUnit.MILLISECONDS);
                } catch (Exception ignored) {}
            }
        });
        wsClient = client;
        client.connectAsync();
    }

    private boolean hasOverlayPermission() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this);
    }

    private void sendRegister() {
        SimpleWsClient c = wsClient;
        if (c == null || !c.isOpen()) return;
        readCurrentBattery();
        try {
            JSONObject msg = new JSONObject();
            msg.put("type", "native_phone_register");
            msg.put("role", "link");
            msg.put("model", deviceModel);
            msg.put("accessibilityEnabled", false);
            msg.put("overlayGranted", hasOverlayPermission());
            msg.put("shotReady", KnitScreenService.hasStandbySession());
            if (lastBatteryLevel >= 0) {
                msg.put("batteryLevel", lastBatteryLevel);
                msg.put("batteryCharging", lastBatteryCharging);
            }
            c.sendText(msg.toString());
        } catch (Exception ignored) {}
    }

    private void handleServerMessage(String text) {
        if (text == null || !text.startsWith("{")) return;
        try {
            JSONObject msg = new JSONObject(text);
            String type = msg.optString("type", "");
            if ("phone_clip_request".equals(type)) {
                String reqId = msg.optString("reqId", "");
                if (!reqId.isEmpty()) {
                    readClipboardEvenInBackground(reqId);
                }
            } else if ("phone_clip_push".equals(type)) {
                String kind = msg.optString("kind", "text");
                String imgB64 = msg.optString("imageBase64", "");
                String imgMime = msg.optString("mime", "image/png");
                String clipTxt = msg.optString("text", "");
                if ("image".equals(kind) && !imgB64.isEmpty()) {
                    mainHandler.post(() -> KnitClipProvider.writeImageToClipboard(KnitLinkService.this, imgB64, imgMime));
                } else if (!clipTxt.isEmpty()) {
                    mainHandler.post(() -> {
                        try {
                            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                            if (cm != null) {
                                MainActivity.markPcClipboardWritten(clipTxt);
                                cm.setPrimaryClip(ClipData.newPlainText("Knit", clipTxt));
                            }
                        } catch (Exception ignored) {}
                    });
                }
            } else if ("native_screen_stop".equals(type)) {
                try {
                    Intent scrStop = new Intent(this, KnitScreenService.class);
                    scrStop.setAction(KnitScreenService.ACTION_STOP);
                    startService(scrStop);
                } catch (Exception ignored) {}
            } else if ("native_screen_shot".equals(type)) {
                String reqId = msg.optString("reqId", "");
                if (!reqId.isEmpty()) {
                    if (KnitScreenService.hasStandbySession()) {
                        // Instant 0-popup capture directly from background standby VirtualDisplay!
                        KnitScreenService.grabStandbyShot(reqId);
                    } else if (MainActivity.isActivityVisible) {
                        MainActivity.requestShotFromBackground(reqId);
                    } else if (hasOverlayPermission()) {
                        // Bring Knit Activity forward ONCE to show Android's 1-time Share Screen confirmation
                        try {
                            Intent i = new Intent(this, MainActivity.class);
                            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                            i.putExtra("knit_shot_req_id", reqId);
                            startActivity(i);
                        } catch (Exception ignored) {
                            sendShotReply(reqId, null, "Open Knit once to grant Instant Phone Shot");
                        }
                    } else {
                        sendShotReply(reqId, null, "Open Knit once on your phone to enable Instant Phone Shot");
                    }
                }
            } else if ("cam_remote_start".equals(type)) {
                try {
                    JSONObject cfg = msg.optJSONObject("config");
                    if (cfg == null) cfg = new JSONObject();
                    String camWsUrl = wsUrl.replace("&role=link", "").replace("?role=link&", "?");
                    cfg.put("wsUrl", camWsUrl);
                    String res = cfg.optString("resolution", "720p");
                    if (!cfg.has("width")) {
                        if ("1080p".equalsIgnoreCase(res) || "4k".equalsIgnoreCase(res)) { cfg.put("width", 1920); cfg.put("height", 1080); }
                        else if ("480p".equalsIgnoreCase(res)) { cfg.put("width", 854); cfg.put("height", 480); }
                        else { cfg.put("width", 1280); cfg.put("height", 720); }
                    }
                    Intent camSvc = new Intent(this, KnitCameraService.class);
                    camSvc.putExtra(KnitCameraService.EXTRA_CONFIG, cfg.toString());
                    if (KnitCameraService.isRunning) {
                        camSvc.setAction(KnitCameraService.ACTION_PATCH);
                        startService(camSvc);
                    } else {
                        camSvc.setAction(KnitCameraService.ACTION_START);
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(camSvc);
                        else startService(camSvc);
                    }
                } catch (Exception ignored) {}
            } else if ("ai_alert".equals(type)) {
                JSONObject alert = msg.optJSONObject("alert");
                String lang = msg.optString("lang", "en");
                postAiAlertNotification(alert, lang);
            } else if ("ai_alert_dismiss".equals(type)) {
                String alertId = msg.optString("alertId", "");
                cancelAiAlertNotification(alertId);
            }
        } catch (Exception ignored) {}
    }

    private void sendClipReply(String reqId, KnitClipProvider.RichClip clip, boolean needsOverlay) {
        SimpleWsClient c = wsClient;
        if (c == null || !c.isOpen()) return;
        new Thread(() -> {
            try {
                JSONObject rep = new JSONObject();
                rep.put("type", "phone_clip_reply");
                rep.put("reqId", reqId);
                if (clip != null && "image".equals(clip.kind) && !clip.imageBase64.isEmpty()) {
                    rep.put("kind", "image");
                    rep.put("imageBase64", clip.imageBase64);
                    rep.put("mime", clip.mime);
                    rep.put("text", "");
                } else {
                    rep.put("kind", (clip != null && !clip.text.isEmpty()) ? "text" : "empty");
                    rep.put("text", clip != null ? clip.text : "");
                }
                if (needsOverlay) rep.put("needsOverlay", true);
                c.sendText(rep.toString());
            } catch (Exception ignored) {}
        }, "KnitClipReply").start();
    }

    /**
     * Reads Android clipboard (Text OR Image!) instantly even when the user is inside WhatsApp or any other app!
     */
    private void readClipboardEvenInBackground(final String reqId) {
        mainHandler.post(() -> {
            // Fast path: Knit is already foreground OR direct read succeeds (Android <= 9 / permissive OEMs)
            KnitClipProvider.RichClip direct = KnitClipProvider.readClipboardRich(this);
            if (!"empty".equals(direct.kind)) {
                sendClipReply(reqId, direct, false);
                return;
            }
            if (MainActivity.isActivityVisible) {
                sendClipReply(reqId, direct, false);
                return;
            }
            if (!hasOverlayPermission()) {
                sendClipReply(reqId, direct, true);
                return;
            }

            final WindowManager wm = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
            if (wm == null) {
                sendClipReply(reqId, direct, false);
                return;
            }

            final AtomicBoolean finished = new AtomicBoolean(false);
            final View[] holder = new View[1];
            final Runnable cleanupAndReply = () -> {
                if (!finished.compareAndSet(false, true)) return;
                KnitClipProvider.RichClip clip = KnitClipProvider.readClipboardRich(KnitLinkService.this);
                View v = holder[0];
                holder[0] = null;
                if (v != null) {
                    try { wm.removeViewImmediate(v); } catch (Exception e1) {
                        try { wm.removeView(v); } catch (Exception ignored) {}
                    }
                }
                sendClipReply(reqId, clip, false);
            };

            View focusProbe = new View(this) {
                @Override
                public void onWindowFocusChanged(boolean hasWindowFocus) {
                    super.onWindowFocusChanged(hasWindowFocus);
                    if (hasWindowFocus) {
                        // Read clipboard on the very next UI frame once WindowManager completes focus grant
                        mainHandler.post(cleanupAndReply);
                    }
                }
            };
            focusProbe.setAlpha(0f);
            holder[0] = focusProbe;

            int overlayType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                    : WindowManager.LayoutParams.TYPE_PHONE;
            WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                    1,
                    1,
                    overlayType,
                    WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                            | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH
                            | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                    PixelFormat.TRANSLUCENT
            );
            lp.gravity = Gravity.TOP | Gravity.START;
            lp.x = 0;
            lp.y = 0;

            try {
                wm.addView(focusProbe, lp);
                // Hard safety ceiling so the 1x1 overlay is ALWAYS removed within 420ms even if screen is locked
                mainHandler.postDelayed(cleanupAndReply, 420);
            } catch (Exception ex) {
                holder[0] = null;
                finished.set(true);
                sendClipReply(reqId, new KnitClipProvider.RichClip("empty", "", "", ""), true);
            }
        });
    }

    private synchronized void shutdownPipeline() {
        stopped = true;
        isRunning = false;
        if (pingTask != null) {
            pingTask.cancel(false);
            pingTask = null;
        }
        if (reconnectTask != null) {
            reconnectTask.cancel(false);
            reconnectTask = null;
        }
        if (wsClient != null) {
            try { wsClient.close(); } catch (Exception ignored) {}
            wsClient = null;
        }
        releaseLocks();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // Keep persistent PC connection + locked background notification alive even when swiped from Recent Apps!
        // Ensures AI alerts, live camera, clipboard sync, and 0ms instant Hub resume stay connected 24/7 until Exit.
        if (!stopped && wsUrl != null && !wsUrl.isEmpty()) {
            startForegroundSafe();
            ensurePingLoop();
            if (wsClient == null || !wsClient.isOpen()) {
                connectWs();
            }
        }
    }

    @Override
    public void onDestroy() {
        unregisterBatteryWatcher();
        shutdownPipeline();
        try { scheduler.shutdownNow(); } catch (Exception ignored) {}
        if (activeInstance == this) activeInstance = null;
        super.onDestroy();
    }
}
