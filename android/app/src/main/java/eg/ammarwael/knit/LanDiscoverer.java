package eg.ammarwael.knit;

import android.content.Context;
import android.net.wifi.WifiManager;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Hardened Multi-PC LAN Auto-Discovery (UDP 7779 + TLS HTTPS /api/discover + USB 127.0.0.1).
 * - Zero secrets/tokens are ever read from unauthenticated discovery beacons!
 * - Strictly validates discovered IPv4 addresses and extracts each PC's TLS SHA-256 certificate pin.
 */
public final class LanDiscoverer {
    public static final int DISCOVERY_PORT = 7779;
    private static final long INITIAL_SCAN_MS = 1150L;

    public static final class DiscoveredPc {
        public final String host;
        public final String ip;
        public final int httpPort;
        public final int httpsPort;
        public final String certSha256;

        public DiscoveredPc(String host, String ip, int httpPort, int httpsPort, String certSha256) {
            String safeHost = (host == null ? "" : host.replaceAll("[\\x00-\\x1F\\x7F]", "").trim());
            if (safeHost.length() > 64) safeHost = safeHost.substring(0, 64);
            this.host = safeHost.isEmpty() ? "Windows PC" : safeHost;
            this.ip = ip;
            this.httpPort = (httpPort >= 1 && httpPort <= 65535) ? httpPort : 7777;
            this.httpsPort = (httpsPort >= 1 && httpsPort <= 65535) ? httpsPort : 0;
            this.certSha256 = TlsPinning.normalizeSha256(certSha256);
        }

        public JSONObject toJson(String cachedIp) {
            JSONObject o = new JSONObject();
            try {
                o.put("host", host);
                o.put("ip", ip);
                o.put("httpPort", httpPort);
                o.put("httpsPort", httpsPort);
                o.put("hasTls", httpsPort > 0 && !certSha256.isEmpty());
                o.put("lastUsed", cachedIp != null && !cachedIp.isEmpty() && cachedIp.equals(ip));
            } catch (Exception ignored) {}
            return o;
        }
    }

    public interface Callback {
        void onAutoConnect(DiscoveredPc pc);
        void onDevicesUpdated(List<DiscoveredPc> pcs);
    }

    private final Context ctx;
    private volatile boolean running = false;
    private DatagramSocket sock;
    private WifiManager.MulticastLock mLock;

    public LanDiscoverer(Context ctx) {
        this.ctx = ctx.getApplicationContext();
    }

    public static JSONArray toJsonArray(List<DiscoveredPc> list, String cachedIp) {
        JSONArray arr = new JSONArray();
        if (list != null) {
            for (DiscoveredPc pc : list) arr.put(pc.toJson(cachedIp));
        }
        return arr;
    }

    /**
     * Probes a Knit PC over TLS HTTPS (port 7778) on LAN, or localhost HTTP (port 7777) for USB adb reverse.
     * Verifies that the TLS peer certificate SHA-256 matches the server's reported certSha256!
     */
    public static DiscoveredPc probePc(String ip, int httpPort, int httpsPort) {
        if (ip == null) return null;
        String cleanIp = ip.trim();
        if (!TlsPinning.isValidIpv4(cleanIp) || !TlsPinning.isPrivateLanHost(cleanIp)) return null;

        if ("127.0.0.1".equals(cleanIp)) {
            return probeLoopbackHttp(httpPort > 0 ? httpPort : 7777);
        }

        int targetHttps = httpsPort > 0 ? httpsPort : 7778;
        HttpsURLConnection conn = null;
        try {
            final String[] peerSha = new String[]{ "" };
            URL url = new URL("https://" + cleanIp + ":" + targetHttps + "/api/discover");
            conn = (HttpsURLConnection) url.openConnection();
            conn.setSSLSocketFactory(TlsPinning.createDiscoverSocketFactory(peerSha));
            conn.setHostnameVerifier(TlsPinning.LAN_HOSTNAME_VERIFIER);
            conn.setConnectTimeout(1100);
            conn.setReadTimeout(1100);
            conn.setRequestMethod("GET");
            if (conn.getResponseCode() != 200) return null;
            BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
            br.close();
            JSONObject obj = new JSONObject(sb.toString());
            if (!"Knit".equals(obj.optString("app"))) return null;
            String reportedSha = TlsPinning.normalizeSha256(obj.optString("certSha256", ""));
            String finalSha = !peerSha[0].isEmpty() ? peerSha[0] : reportedSha;
            if (!reportedSha.isEmpty() && !peerSha[0].isEmpty() && !TlsPinning.constantTimeEquals(reportedSha, peerSha[0])) {
                return null; // Reject mismatched TLS peer certificate!
            }
            return new DiscoveredPc(
                    obj.optString("host", "Windows PC"),
                    cleanIp,
                    obj.optInt("httpPort", 7777),
                    obj.optInt("httpsPort", targetHttps),
                    finalSha
            );
        } catch (Exception ignored) {
            return null;
        } finally {
            if (conn != null) try { conn.disconnect(); } catch (Exception ignored) {}
        }
    }

    private static DiscoveredPc probeLoopbackHttp(int httpPort) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL("http://127.0.0.1:" + httpPort + "/api/discover");
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(650);
            conn.setReadTimeout(650);
            conn.setRequestMethod("GET");
            if (conn.getResponseCode() != 200) return null;
            BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
            br.close();
            JSONObject obj = new JSONObject(sb.toString());
            if (!"Knit".equals(obj.optString("app"))) return null;
            return new DiscoveredPc(
                    obj.optString("host", "Windows PC") + " (USB)",
                    "127.0.0.1",
                    obj.optInt("httpPort", httpPort),
                    0,
                    obj.optString("certSha256", "")
            );
        } catch (Exception ignored) {
            return null;
        } finally {
            if (conn != null) try { conn.disconnect(); } catch (Exception ignored) {}
        }
    }

    public void start(String cachedIp, boolean forceSelector, Callback cb) {
        stop();
        running = true;
        Thread t = new Thread(() -> {
            final Map<String, DiscoveredPc> found = new LinkedHashMap<>();

            // 1. Probe USB Zero-Lag tunnel (127.0.0.1:7777 via adb reverse) & cached Wi-Fi IP over HTTPS in parallel!
            Thread usbProbe = new Thread(() -> {
                DiscoveredPc usbPc = probePc("127.0.0.1", 7777, 0);
                if (usbPc != null && running) {
                    synchronized (found) { found.put("127.0.0.1", usbPc); }
                    cb.onDevicesUpdated(snapshot(found));
                }
            }, "KnitUsbProbe");
            usbProbe.setDaemon(true);
            usbProbe.start();

            if (cachedIp != null && !cachedIp.isEmpty() && !"127.0.0.1".equals(cachedIp) && TlsPinning.isValidIpv4(cachedIp)) {
                Thread probeThread = new Thread(() -> {
                    DiscoveredPc fast = probePc(cachedIp, 7777, 7778);
                    if (fast != null && running) {
                        synchronized (found) { found.put(fast.ip, fast); }
                        cb.onDevicesUpdated(snapshot(found));
                    }
                }, "KnitCachedProbe");
                probeThread.setDaemon(true);
                probeThread.start();
            }

            // 2. Acquire Wi-Fi multicast lock for reliable UDP broadcast reception
            try {
                WifiManager wm = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    mLock = wm.createMulticastLock("KnitLanDiscover");
                    mLock.setReferenceCounted(false);
                    mLock.acquire();
                }
            } catch (Exception ignored) {}

            try {
                try {
                    sock = new DatagramSocket(null);
                    sock.setReuseAddress(true);
                    sock.setBroadcast(true);
                    sock.bind(new InetSocketAddress(DISCOVERY_PORT));
                } catch (Exception bindEx) {
                    if (sock != null) try { sock.close(); } catch (Exception ignored) {}
                    sock = new DatagramSocket();
                    sock.setBroadcast(true);
                }
                sock.setSoTimeout(320);

                byte[] ping = "KNIT_DISCOVER_V1".getBytes(StandardCharsets.UTF_8);
                byte[] buf = new byte[2048];
                long startMs = System.currentTimeMillis();
                long lastPing = 0L;
                boolean initialDecisionMade = false;

                while (running) {
                    long now = System.currentTimeMillis();
                    if (now - lastPing >= (initialDecisionMade ? 1300L : 420L)) {
                        lastPing = now;
                        for (InetAddress addr : getBroadcastTargets()) {
                            try {
                                sock.send(new DatagramPacket(ping, ping.length, addr, DISCOVERY_PORT));
                            } catch (Exception ignored) {}
                        }
                    }

                    try {
                        DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                        sock.receive(pkt);
                        String txt = new String(pkt.getData(), pkt.getOffset(), pkt.getLength(), StandardCharsets.UTF_8).trim();
                        if (txt.startsWith("{")) {
                            JSONObject obj = new JSONObject(txt);
                            if ("Knit".equals(obj.optString("app"))) {
                                String ip = pkt.getAddress() != null ? pkt.getAddress().getHostAddress() : "";
                                if (!TlsPinning.isValidIpv4(ip) || "127.0.0.1".equals(ip)) {
                                    ip = obj.optString("ip", "");
                                }
                                if (TlsPinning.isValidIpv4(ip) && TlsPinning.isPrivateLanHost(ip)) {
                                    DiscoveredPc pc = new DiscoveredPc(
                                            obj.optString("host", "Windows PC"),
                                            ip,
                                            obj.optInt("httpPort", 7777),
                                            obj.optInt("httpsPort", 7778),
                                            obj.optString("certSha256", "")
                                    );
                                    boolean changed = false;
                                    synchronized (found) {
                                        if (found.containsKey(ip) || found.size() < 20) {
                                            DiscoveredPc prev = found.put(ip, pc);
                                            changed = (prev == null || !prev.host.equals(pc.host) || !prev.certSha256.equals(pc.certSha256));
                                        }
                                    }
                                    if (changed) {
                                        List<DiscoveredPc> snap = snapshot(found);
                                        cb.onDevicesUpdated(snap);
                                        if (initialDecisionMade && !forceSelector && snap.size() == 1) {
                                            running = false;
                                            cb.onAutoConnect(snap.get(0));
                                            return;
                                        }
                                    }
                                }
                            }
                        }
                    } catch (Exception ignored) {
                        // SoTimeout -> continue scanning
                    }

                    if (!initialDecisionMade && (System.currentTimeMillis() - startMs >= INITIAL_SCAN_MS)) {
                        initialDecisionMade = true;
                        List<DiscoveredPc> snap = snapshot(found);
                        if (!forceSelector && snap.size() == 1) {
                            running = false;
                            cb.onAutoConnect(snap.get(0));
                            return;
                        }
                        cb.onDevicesUpdated(snap);
                    }
                }
            } catch (Exception ignored) {
            } finally {
                cleanup();
            }
        }, "KnitLanDiscovery");
        t.setDaemon(true);
        t.start();
    }

    private static List<DiscoveredPc> snapshot(Map<String, DiscoveredPc> map) {
        synchronized (map) {
            return new ArrayList<>(map.values());
        }
    }

    private static Set<InetAddress> getBroadcastTargets() {
        Set<InetAddress> targets = new HashSet<>();
        try { targets.add(InetAddress.getByName("255.255.255.255")); } catch (Exception ignored) {}
        try {
            Enumeration<NetworkInterface> nis = NetworkInterface.getNetworkInterfaces();
            while (nis != null && nis.hasMoreElements()) {
                NetworkInterface ni = nis.nextElement();
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                    InetAddress b = ia.getBroadcast();
                    if (b != null) targets.add(b);
                }
            }
        } catch (Exception ignored) {}
        return targets;
    }

    public void stop() {
        running = false;
        cleanup();
    }

    private void cleanup() {
        try { if (sock != null) sock.close(); } catch (Exception ignored) {}
        sock = null;
        try { if (mLock != null && mLock.isHeld()) mLock.release(); } catch (Exception ignored) {}
        mLock = null;
    }
}
