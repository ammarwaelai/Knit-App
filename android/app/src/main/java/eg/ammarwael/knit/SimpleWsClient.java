package eg.ammarwael.knit;

import android.util.Base64;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/**
 * Ultra-lightweight zero-dependency RFC 6455 WebSocket client for LAN binary H.264 & JSON streaming.
 * Supports both ws:// (USB loopback 127.0.0.1) and TLS-pinned wss:// (Wi-Fi LAN HTTPS).
 */
public final class SimpleWsClient {
    public interface Listener {
        void onOpen();
        void onText(String text);
        void onClosed(String reason);
    }

    private final String wsUrl;
    private final String pinnedCertSha256;
    private final Listener listener;
    private final Object writeLock = new Object();
    private final SecureRandom rng = new SecureRandom();
    private int fastMaskState = 0x5A17C3E9;
    private byte[] maskBuf = new byte[65536];
    private final byte[] maskKeyOut = new byte[4];
    private volatile boolean closed = false;
    private volatile boolean open = false;
    private Socket sock;
    private OutputStream out;

    public SimpleWsClient(String wsUrl, Listener listener) {
        this(wsUrl, TlsPinning.activePinnedSha256, listener);
    }

    public SimpleWsClient(String wsUrl, String pinnedCertSha256, Listener listener) {
        this.wsUrl = wsUrl;
        this.pinnedCertSha256 = TlsPinning.normalizeSha256(pinnedCertSha256);
        this.listener = listener;
    }

    public boolean isOpen() {
        return open && !closed;
    }

    public void connectAsync() {
        Thread t = new Thread(this::runLoop, "KnitWs");
        t.setDaemon(true);
        t.start();
    }

    private void runLoop() {
        String reason = "closed";
        try {
            if (!TlsPinning.isAllowedWsUrl(wsUrl)) {
                throw new IllegalStateException("Blocked untrusted or unencrypted WebSocket URL");
            }
            URI u = new URI(wsUrl);
            boolean isWss = "wss".equalsIgnoreCase(u.getScheme());
            String host = u.getHost();
            boolean isLan = TlsPinning.isPrivateLanHost(host);
            int port = u.getPort() > 0 ? u.getPort() : (isWss ? (isLan ? 7778 : 443) : 7777);
            String path = u.getRawPath();
            if (path == null || path.isEmpty()) path = "/";
            if (u.getRawQuery() != null && !u.getRawQuery().isEmpty()) path += "?" + u.getRawQuery();
            path = path.replace("\r", "").replace("\n", "").replace("\0", "");
            host = host != null ? host.replace("\r", "").replace("\n", "").replace("\0", "") : "";

            Socket s;
            if (isWss) {
                SSLSocketFactory sf;
                if (isLan) {
                    String pin = !pinnedCertSha256.isEmpty() ? pinnedCertSha256 : TlsPinning.activePinnedSha256;
                    sf = TlsPinning.createPinnedSocketFactory(pin);
                } else {
                    sf = (SSLSocketFactory) SSLSocketFactory.getDefault();
                }
                Socket raw = new Socket();
                raw.setTcpNoDelay(true);
                raw.setKeepAlive(true);
                raw.setSoTimeout(12000);
                raw.setSendBufferSize(512 * 1024);
                raw.connect(new InetSocketAddress(host, port), 7000);
                SSLSocket ssl = (SSLSocket) sf.createSocket(raw, host, port, true);
                ssl.setTcpNoDelay(true);
                ssl.setSoTimeout(12000);
                ssl.startHandshake();
                if (!isLan && !HttpsURLConnection.getDefaultHostnameVerifier().verify(host, ssl.getSession())) {
                    try { ssl.close(); } catch (Exception ignored) {}
                    throw new IllegalStateException("TLS hostname mismatch");
                }
                s = ssl;
            } else {
                s = new Socket();
                s.setTcpNoDelay(true);
                s.setKeepAlive(true);
                s.setSoTimeout(12000);
                s.setSendBufferSize(512 * 1024);
                s.connect(new InetSocketAddress(host, port), 5000);
            }
            this.sock = s;
            InputStream in = new BufferedInputStream(s.getInputStream(), 32768);
            this.out = new BufferedOutputStream(s.getOutputStream(), 65536);

            byte[] keyBytes = new byte[16];
            rng.nextBytes(keyBytes);
            int seed = ((keyBytes[0] & 0xFF) << 24) | ((keyBytes[1] & 0xFF) << 16) | ((keyBytes[2] & 0xFF) << 8) | (keyBytes[3] & 0xFF);
            fastMaskState = seed != 0 ? seed : 0x5A17C3E9;
            String secKey = Base64.encodeToString(keyBytes, Base64.NO_WRAP);
            String hostHdr = ((isWss && port == 443) || (!isWss && port == 80)) ? host : (host + ":" + port);
            String req = "GET " + path + " HTTP/1.1\r\n"
                    + "Host: " + hostHdr + "\r\n"
                    + "Upgrade: websocket\r\n"
                    + "Connection: Upgrade\r\n"
                    + "Sec-WebSocket-Key: " + secKey + "\r\n"
                    + "Sec-WebSocket-Version: 13\r\n\r\n";
            synchronized (writeLock) {
                out.write(req.getBytes(StandardCharsets.US_ASCII));
                out.flush();
            }

            // Read HTTP 101 upgrade response headers
            ByteArrayOutputStream hdrBuf = new ByteArrayOutputStream();
            int prev3 = 0, prev2 = 0, prev1 = 0, b;
            while ((b = in.read()) != -1) {
                hdrBuf.write(b);
                if (prev3 == '\r' && prev2 == '\n' && prev1 == '\r' && b == '\n') break;
                prev3 = prev2; prev2 = prev1; prev1 = b;
                if (hdrBuf.size() > 8192) throw new IllegalStateException("Header too large");
            }
            String hdrStr = hdrBuf.toString("US-ASCII");
            String firstLine = hdrStr.split("\r\n", 2)[0];
            if (!firstLine.startsWith("HTTP/1.1 101")) throw new IllegalStateException("WS upgrade rejected");
            // Verify RFC 6455 Sec-WebSocket-Accept integrity digest!
            MessageDigest sha1 = MessageDigest.getInstance("SHA-1");
            String expectedAccept = Base64.encodeToString(
                    sha1.digest((secKey + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes(StandardCharsets.US_ASCII)),
                    Base64.NO_WRAP
            );
            String actualAccept = "";
            for (String hLine : hdrStr.split("\r\n")) {
                int colon = hLine.indexOf(':');
                if (colon > 0 && hLine.substring(0, colon).trim().equalsIgnoreCase("Sec-WebSocket-Accept")) {
                    actualAccept = hLine.substring(colon + 1).trim();
                    break;
                }
            }
            if (!TlsPinning.constantTimeEquals(actualAccept, expectedAccept)) {
                throw new IllegalStateException("Invalid Sec-WebSocket-Accept");
            }

            open = true;
            if (listener != null) listener.onOpen();

            // Frame receive loop (with automatic RFC 6455 Ping/Pong dead-socket detection)
            long lastRxMs = System.currentTimeMillis();
            while (!closed) {
                int b0;
                try {
                    b0 = in.read();
                } catch (java.net.SocketTimeoutException ste) {
                    if (System.currentTimeMillis() - lastRxMs >= 22000L) {
                        reason = "timeout";
                        break;
                    }
                    if (!sendPing()) {
                        reason = "ping_failed";
                        break;
                    }
                    continue;
                }
                if (b0 == -1) break;
                lastRxMs = System.currentTimeMillis();
                int b1 = in.read();
                if (b1 == -1) break;
                int opcode = b0 & 0x0F;
                boolean masked = (b1 & 0x80) != 0;
                long len = b1 & 0x7F;
                if (len == 126) {
                    int h = in.read(), l = in.read();
                    if (h == -1 || l == -1) break;
                    len = ((h & 0xFF) << 8) | (l & 0xFF);
                } else if (len == 127) {
                    len = 0;
                    for (int i = 0; i < 8; i++) {
                        int x = in.read();
                        if (x == -1) { len = -1; break; }
                        len = (len << 8) | (x & 0xFF);
                    }
                    if (len < 0) break;
                }
                if (len > 24 * 1024 * 1024) break;
                byte[] maskKey = null;
                if (masked) {
                    maskKey = readExact(in, 4);
                    if (maskKey == null) break;
                }
                byte[] payload = readExact(in, (int) len);
                if (payload == null) break;
                if (masked && maskKey != null) {
                    for (int i = 0; i < payload.length; i++) payload[i] ^= maskKey[i & 3];
                }
                if (opcode == 0x08) {
                    break; // Close
                } else if (opcode == 0x09) {
                    sendFrame(0x0A, payload, 0, payload.length); // Pong
                } else if (opcode == 0x01) {
                    if (listener != null) listener.onText(new String(payload, StandardCharsets.UTF_8));
                }
            }
        } catch (Exception ex) {
            reason = ex.getMessage() != null ? ex.getMessage() : "error";
        } finally {
            open = false;
            closeQuiet();
            if (listener != null) listener.onClosed(reason);
        }
    }

    private static byte[] readExact(InputStream in, int len) throws Exception {
        byte[] buf = new byte[len];
        int off = 0;
        while (off < len) {
            int n = in.read(buf, off, len - off);
            if (n < 0) return null;
            off += n;
        }
        return buf;
    }

    public boolean sendText(String txt) {
        if (!open || closed || txt == null) return false;
        byte[] data = txt.getBytes(StandardCharsets.UTF_8);
        return sendFrame(0x01, data, 0, data.length);
    }

    public boolean sendBinary(byte[] data, int offset, int length) {
        if (!open || closed || data == null || length <= 0) return false;
        return sendFrame(0x02, data, offset, length);
    }

    public boolean sendPing() {
        if (!open || closed) return false;
        return sendFrame(0x09, new byte[0], 0, 0);
    }

    private boolean sendFrame(int opcode, byte[] data, int offset, int length) {
        synchronized (writeLock) {
            if (!open || closed || out == null) return false;
            try {
                // Fast lock-free xorshift32 (seeded from SecureRandom per connection) + 4-byte unrolled masking!
                int x = fastMaskState;
                x ^= (x << 13);
                x ^= (x >>> 17);
                x ^= (x << 5);
                fastMaskState = x;
                byte m0 = (byte) (x >>> 24);
                byte m1 = (byte) (x >>> 16);
                byte m2 = (byte) (x >>> 8);
                byte m3 = (byte) x;
                maskKeyOut[0] = m0; maskKeyOut[1] = m1; maskKeyOut[2] = m2; maskKeyOut[3] = m3;
                out.write(0x80 | (opcode & 0x0F));
                if (length < 126) {
                    out.write(0x80 | length);
                } else if (length <= 65535) {
                    out.write(0x80 | 126);
                    out.write((length >> 8) & 0xFF);
                    out.write(length & 0xFF);
                } else {
                    out.write(0x80 | 127);
                    long l = length;
                    for (int i = 7; i >= 0; i--) out.write((int) ((l >>> (8 * i)) & 0xFF));
                }
                out.write(maskKeyOut);
                if (maskBuf.length < length) {
                    maskBuf = new byte[Math.max(length, maskBuf.length * 2)];
                }
                int i = 0;
                int limit4 = length & ~3;
                while (i < limit4) {
                    maskBuf[i]     = (byte) (data[offset + i]     ^ m0);
                    maskBuf[i + 1] = (byte) (data[offset + i + 1] ^ m1);
                    maskBuf[i + 2] = (byte) (data[offset + i + 2] ^ m2);
                    maskBuf[i + 3] = (byte) (data[offset + i + 3] ^ m3);
                    i += 4;
                }
                for (; i < length; i++) {
                    int r = i & 3;
                    byte mk = (r == 0) ? m0 : (r == 1 ? m1 : (r == 2 ? m2 : m3));
                    maskBuf[i] = (byte) (data[offset + i] ^ mk);
                }
                out.write(maskBuf, 0, length);
                out.flush();
                return true;
            } catch (Exception ex) {
                open = false;
                closeQuiet();
                return false;
            }
        }
    }

    public void close() {
        closed = true;
        open = false;
        closeQuiet();
    }

    private void closeQuiet() {
        try { if (out != null) out.close(); } catch (Exception ignored) {}
        try { if (sock != null) sock.close(); } catch (Exception ignored) {}
        out = null;
        sock = null;
    }
}
