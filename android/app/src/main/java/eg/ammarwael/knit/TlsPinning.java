package eg.ammarwael.knit;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.net.http.SslCertificate;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Locale;
import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * Strict SHA-256 Certificate Pinning for Knit local LAN HTTPS & WSS connections.
 * Prevents Wi-Fi MITM attacks while working seamlessly with each PC's auto-generated local TLS certificate.
 */
public final class TlsPinning {
    private static final String PREFS = "knit_prefs";
    private static final String KEY_ACTIVE_PIN = "active_cert_sha256";

    public static volatile String activePinnedSha256 = "";

    private TlsPinning() {}

    public static void setActivePin(Context ctx, String sha256) {
        String norm = normalizeSha256(sha256);
        activePinnedSha256 = norm;
        if (ctx != null) {
            try {
                ctx.getApplicationContext()
                        .getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                        .edit()
                        .putString(KEY_ACTIVE_PIN, norm)
                        .apply();
            } catch (Exception ignored) {}
        }
    }

    public static String getActivePin(Context ctx) {
        String cur = activePinnedSha256;
        if (cur != null && cur.length() == 64) return cur;
        if (ctx != null) {
            try {
                String saved = ctx.getApplicationContext()
                        .getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                        .getString(KEY_ACTIVE_PIN, "");
                String norm = normalizeSha256(saved);
                if (norm.length() == 64) {
                    activePinnedSha256 = norm;
                    return norm;
                }
            } catch (Exception ignored) {}
        }
        return "";
    }

    public static String normalizeSha256(String s) {
        if (s == null) return "";
        String clean = s.replace(":", "").trim().toLowerCase(Locale.US);
        if (clean.length() != 64) return "";
        for (int i = 0; i < 64; i++) {
            char c = clean.charAt(i);
            boolean hex = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f');
            if (!hex) return "";
        }
        return clean;
    }

    public static boolean constantTimeEquals(String a, String b) {
        if (a == null || b == null || a.length() != b.length() || a.isEmpty()) return false;
        int diff = 0;
        for (int i = 0; i < a.length(); i++) {
            diff |= (a.charAt(i) ^ b.charAt(i));
        }
        return diff == 0;
    }

    public static String sha256Hex(byte[] data) {
        if (data == null || data.length == 0) return "";
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] dig = md.digest(data);
            StringBuilder sb = new StringBuilder(64);
            for (byte b : dig) {
                sb.append(Character.forDigit((b >>> 4) & 0xF, 16));
                sb.append(Character.forDigit(b & 0xF, 16));
            }
            return sb.toString();
        } catch (Exception ignored) {
            return "";
        }
    }

    public static boolean isValidIpv4(String ip) {
        if (ip == null) return false;
        String s = ip.trim();
        String[] parts = s.split("\\.", -1);
        if (parts.length != 4) return false;
        for (String p : parts) {
            if (p.isEmpty() || p.length() > 3) return false;
            int v = 0;
            for (int i = 0; i < p.length(); i++) {
                char c = p.charAt(i);
                if (c < '0' || c > '9') return false;
                v = v * 10 + (c - '0');
            }
            if (v < 0 || v > 255) return false;
        }
        return true;
    }

    public static boolean isPrivateLanHost(String host) {
        if (host == null) return false;
        String h = host.trim();
        if ("localhost".equals(h) || "127.0.0.1".equals(h)) return true;
        if (!isValidIpv4(h)) return false;
        String[] p = h.split("\\.");
        int a = Integer.parseInt(p[0]);
        int b = Integer.parseInt(p[1]);
        if (a == 10) return true;
        if (a == 192 && b == 168) return true;
        if (a == 172 && b >= 16 && b <= 31) return true;
        if (a == 100 && b >= 64 && b <= 127) return true; // Tailscale CGNAT
        return false;
    }

    public static boolean isAllowedTunnelUrl(String urlStr) {
        if (urlStr == null || urlStr.trim().isEmpty()) return false;
        try {
            Uri u = Uri.parse(urlStr.trim());
            String scheme = u.getScheme() != null ? u.getScheme().toLowerCase(Locale.US) : "";
            String host = u.getHost() != null ? u.getHost().toLowerCase(Locale.US) : "";
            if (host.isEmpty() || u.getUserInfo() != null) return false;
            // Strict Cloudflare Quick Tunnel over CA-verified HTTPS
            if ("https".equals(scheme) && host.endsWith(".trycloudflare.com")) {
                String sub = host.substring(0, host.length() - ".trycloudflare.com".length());
                return !sub.isEmpty() && sub.matches("^[a-z0-9-]+$");
            }
            // Tailscale CGNAT private VPN IP (100.64.0.0/10)
            if (("https".equals(scheme) || "http".equals(scheme)) && isValidIpv4(host)) {
                String[] p = host.split("\\.");
                int a = Integer.parseInt(p[0]);
                int b = Integer.parseInt(p[1]);
                if (a == 100 && b >= 64 && b <= 127) return true;
            }
            return false;
        } catch (Exception ignored) {
            return false;
        }
    }

    public static boolean isLoopbackOrTailscaleHost(String host) {
        if (host == null) return false;
        String h = host.trim().toLowerCase(Locale.US);
        if ("localhost".equals(h) || "127.0.0.1".equals(h)) return true;
        if (!isValidIpv4(h)) return false;
        String[] p = h.split("\\.");
        int a = Integer.parseInt(p[0]);
        int b = Integer.parseInt(p[1]);
        return a == 100 && b >= 64 && b <= 127;
    }

    public static boolean isAllowedWsUrl(String wsUrl) {
        if (wsUrl == null || wsUrl.trim().isEmpty()) return false;
        try {
            Uri u = Uri.parse(wsUrl.trim());
            String scheme = u.getScheme() != null ? u.getScheme().toLowerCase(Locale.US) : "";
            String host = u.getHost() != null ? u.getHost().toLowerCase(Locale.US) : "";
            if (host.isEmpty() || u.getUserInfo() != null) return false;
            if ("ws".equals(scheme)) {
                return isLoopbackOrTailscaleHost(host);
            }
            if ("wss".equals(scheme)) {
                if (isPrivateLanHost(host)) return true;
                if (host.endsWith(".trycloudflare.com")) {
                    String sub = host.substring(0, host.length() - ".trycloudflare.com".length());
                    return !sub.isEmpty() && sub.matches("^[a-z0-9-]+$");
                }
            }
            return false;
        } catch (Exception ignored) {
            return false;
        }
    }

    public static SSLSocketFactory createPinnedSocketFactory(String expectedSha256) throws Exception {
        final String pin = normalizeSha256(expectedSha256);
        if (pin.isEmpty()) {
            throw new CertificateException("Missing Knit TLS certificate pin");
        }
        X509TrustManager tm = new X509TrustManager() {
            @Override
            public void checkClientTrusted(X509Certificate[] chain, String authType) throws CertificateException {
                throw new CertificateException("Client auth not supported");
            }

            @Override
            public void checkServerTrusted(X509Certificate[] chain, String authType) throws CertificateException {
                if (chain == null || chain.length == 0 || chain[0] == null) {
                    throw new CertificateException("Empty server certificate chain");
                }
                String actual = sha256Hex(chain[0].getEncoded());
                if (!constantTimeEquals(actual, pin)) {
                    throw new CertificateException("Knit TLS certificate pin mismatch");
                }
            }

            @Override
            public X509Certificate[] getAcceptedIssuers() {
                return new X509Certificate[0];
            }
        };
        SSLContext ctx = SSLContext.getInstance("TLS");
        ctx.init(null, new TrustManager[]{ tm }, new SecureRandom());
        return ctx.getSocketFactory();
    }

    /**
     * Used exclusively during /api/discover probes on a private LAN IP to read the peer's
     * X.509 SHA-256 fingerprint directly from the TLS handshake (never used for authenticated traffic!).
     */
    public static SSLSocketFactory createDiscoverSocketFactory(final String[] outPeerSha256) throws Exception {
        X509TrustManager tm = new X509TrustManager() {
            @Override
            public void checkClientTrusted(X509Certificate[] chain, String authType) {}

            @Override
            public void checkServerTrusted(X509Certificate[] chain, String authType) throws CertificateException {
                if (chain == null || chain.length == 0 || chain[0] == null) {
                    throw new CertificateException("Empty peer cert");
                }
                if (outPeerSha256 != null && outPeerSha256.length > 0) {
                    outPeerSha256[0] = sha256Hex(chain[0].getEncoded());
                }
            }

            @Override
            public X509Certificate[] getAcceptedIssuers() {
                return new X509Certificate[0];
            }
        };
        SSLContext ctx = SSLContext.getInstance("TLS");
        ctx.init(null, new TrustManager[]{ tm }, new SecureRandom());
        return ctx.getSocketFactory();
    }

    public static final HostnameVerifier LAN_HOSTNAME_VERIFIER = (hostname, session) -> isPrivateLanHost(hostname);

    public static HttpURLConnection openConnection(String urlStr, String expectedSha256, int timeoutMs) throws Exception {
        URL url = new URL(urlStr);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setConnectTimeout(timeoutMs);
        conn.setReadTimeout(timeoutMs);
        if (conn instanceof HttpsURLConnection) {
            HttpsURLConnection hconn = (HttpsURLConnection) conn;
            if (isPrivateLanHost(url.getHost())) {
                hconn.setSSLSocketFactory(createPinnedSocketFactory(expectedSha256));
                hconn.setHostnameVerifier(LAN_HOSTNAME_VERIFIER);
            }
            // Public HTTPS hosts (e.g. *.trycloudflare.com) use Android's default Root CA verification!
        }
        return conn;
    }

    public static boolean verifyWebViewSslError(SslError error, String expectedSha256) {
        String pin = normalizeSha256(expectedSha256);
        if (error == null || pin.isEmpty()) return false;
        SslCertificate cert = error.getCertificate();
        if (cert == null) return false;
        try {
            byte[] der = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                X509Certificate x509 = cert.getX509Certificate();
                if (x509 != null) der = x509.getEncoded();
            }
            if (der == null) {
                Bundle b = SslCertificate.saveState(cert);
                if (b != null) der = b.getByteArray("x509-certificate");
            }
            if (der == null || der.length == 0) return false;
            String actual = sha256Hex(der);
            return constantTimeEquals(actual, pin);
        } catch (Exception ignored) {
            return false;
        }
    }
}
