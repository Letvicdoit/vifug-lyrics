package com.vifug.display;

import android.content.res.AssetManager;
import android.util.Base64;
import android.util.Log;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Lets other devices on the Wi-Fi (a TV running Vifug TV, a phone, another tablet) open this
 * tablet's Vifug over the network.
 *
 * The tablet's server lives inside its main web view, so this does not serve the API itself:
 * the app's own files are served from the bundle, and every /api request is handed to the
 * main page as the same small message a second screen on the tablet uses (see
 * web/src/embedded/bus.ts). The page's answer comes back through deliver() and is written to
 * the waiting socket. A live-screen stream is simply an answer that never ends.
 *
 * A UDP beacon announces the tablet so Vifug TV lists it without typing an address.
 */
final class VifugLanServer {

    private static final String TAG = "VifugLan";
    private static final int PREFERRED_PORT = 7373;
    private static final int BEACON_PORT = 47890;
    private static final long MAX_BODY = 32L * 1024 * 1024;

    /** Where a message for the main page goes. Called from any thread. */
    interface Sink {
        void toPage(String json);
    }

    private final AssetManager assets;
    private final Sink sink;
    private final String name;
    private final String version;
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private final Map<String, Pending> pending = new ConcurrentHashMap<>();
    private final AtomicLong counter = new AtomicLong();
    private volatile ServerSocket server;
    private volatile boolean running;
    private volatile DatagramSocket beacon;

    private static final class Pending {
        final Socket socket;
        final OutputStream out;
        boolean headSent;
        boolean chunked;

        Pending(Socket socket) throws IOException {
            this.socket = socket;
            this.out = socket.getOutputStream();
        }
    }

    VifugLanServer(AssetManager assets, Sink sink, String name, String version) {
        this.assets = assets;
        this.sink = sink;
        this.name = name == null ? "Tablet" : name;
        this.version = version == null ? "" : version;
    }

    synchronized int start() throws IOException {
        if (running && server != null) {
            return server.getLocalPort();
        }
        ServerSocket s;
        try {
            s = new ServerSocket(PREFERRED_PORT);
        } catch (IOException busy) {
            s = new ServerSocket(0);
        }
        s.setReuseAddress(true);
        server = s;
        running = true;
        final ServerSocket accepting = s;
        pool.execute(() -> acceptLoop(accepting));
        pool.execute(this::beaconLoop);
        return s.getLocalPort();
    }

    synchronized void stop() {
        running = false;
        try {
            if (server != null) server.close();
        } catch (IOException ignored) {
            /* closing anyway */
        }
        server = null;
        DatagramSocket b = beacon;
        if (b != null) b.close();
        for (Pending p : pending.values()) closeQuietly(p.socket);
        pending.clear();
    }

    boolean isRunning() {
        return running && server != null;
    }

    int port() {
        ServerSocket s = server;
        return s == null ? 0 : s.getLocalPort();
    }

    /**
     * This tablet's IPv4 addresses on local networks, best first: joined Wi-Fi (wlan), the
     * tablet's own hotspot (ap, swlan), wired (eth) and Wi-Fi Direct (p2p). Mobile data,
     * tunnels and virtual adapters are left out: nothing nearby can reach those.
     */
    static List<String> addresses() {
        List<String> wifi = new ArrayList<>();
        List<String> hotspot = new ArrayList<>();
        List<String> wired = new ArrayList<>();
        List<String> other = new ArrayList<>();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                String n = ni.getName().toLowerCase(Locale.ROOT);
                if (n.startsWith("rmnet") || n.startsWith("ccmni") || n.startsWith("pdp") || n.startsWith("tun") || n.startsWith("dummy")
                    || n.startsWith("v4-") || n.startsWith("ppp") || n.startsWith("clat")) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (!(a instanceof Inet4Address) || a.isLoopbackAddress() || a.isLinkLocalAddress()) continue;
                    String ip = a.getHostAddress();
                    if (n.startsWith("wlan")) wifi.add(ip);
                    else if (n.startsWith("ap") || n.startsWith("swlan") || n.startsWith("softap")) hotspot.add(ip);
                    else if (n.startsWith("eth")) wired.add(ip);
                    else other.add(ip);
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "Cannot list addresses", e);
        }
        List<String> all = new ArrayList<>(wifi);
        all.addAll(hotspot);
        all.addAll(wired);
        all.addAll(other);
        return all;
    }

    // ---- Answers from the page --------------------------------------------------------------

    /** A head/chunk/end/err message the page sent for a request id this server issued. */
    boolean deliver(JSONObject m) {
        String id = m.optString("id", "");
        if (!id.startsWith("lan-")) return false;
        Pending p = pending.get(id);
        if (p == null) return true; // client already gone
        String t = m.optString("t");
        try {
            synchronized (p) {
                switch (t) {
                    case "head":
                        writeHead(p, m);
                        break;
                    case "chunk": {
                        if (!p.headSent) break;
                        byte[] data = Base64.decode(m.optString("data"), Base64.DEFAULT);
                        if (data.length == 0) break;
                        if (p.chunked) {
                            p.out.write((Integer.toHexString(data.length) + "\r\n").getBytes(StandardCharsets.US_ASCII));
                            p.out.write(data);
                            p.out.write("\r\n".getBytes(StandardCharsets.US_ASCII));
                        } else {
                            p.out.write(data);
                        }
                        p.out.flush();
                        break;
                    }
                    case "end":
                        if (p.headSent && p.chunked) p.out.write("0\r\n\r\n".getBytes(StandardCharsets.US_ASCII));
                        p.out.flush();
                        finish(id, p);
                        break;
                    case "err":
                        if (!p.headSent) {
                            writeSimple(p.out, 502, "Bad Gateway", "text/plain", m.optString("message", "Error").getBytes(StandardCharsets.UTF_8));
                        }
                        finish(id, p);
                        break;
                    default:
                        break;
                }
            }
        } catch (IOException e) {
            // The client went away mid-stream: tell the page to stop producing.
            abort(id, p);
        }
        return true;
    }

    private void writeHead(Pending p, JSONObject m) throws IOException {
        int status = m.optInt("status", 200);
        String text = m.optString("statusText", "");
        boolean noBody = status == 204 || status == 205 || status == 304;
        StringBuilder sb = new StringBuilder("HTTP/1.1 ").append(status).append(' ').append(text.isEmpty() ? "OK" : text).append("\r\n");
        JSONArray headers = m.optJSONArray("headers");
        boolean hasCache = false;
        long contentLength = -1;
        if (headers != null) {
            for (int i = 0; i < headers.length(); i++) {
                JSONArray kv = headers.optJSONArray(i);
                if (kv == null || kv.length() < 2) continue;
                String k = kv.optString(0);
                String lk = k.toLowerCase(Locale.ROOT);
                if (lk.equals("cache-control")) hasCache = true;
                if (lk.equals("content-length")) {
                    try {
                        contentLength = Long.parseLong(kv.optString(1).trim());
                    } catch (NumberFormatException e) {
                        contentLength = -1;
                    }
                }
                if (lk.equals("content-length") || lk.equals("transfer-encoding") || lk.equals("connection") || lk.equals("content-encoding")) continue;
                sb.append(k).append(": ").append(kv.optString(1).replace("\r", " ").replace("\n", " ")).append("\r\n");
            }
        }
        // A known length is passed on as it is: a video player sizes its seek bar from it.
        // Only an answer of unknown length (a live stream) is sent in pieces.
        p.chunked = !noBody && contentLength < 0;
        if (contentLength >= 0 && !noBody) sb.append("Content-Length: ").append(contentLength).append("\r\n");
        else if (p.chunked) sb.append("Transfer-Encoding: chunked\r\n");
        if (!hasCache) sb.append("Cache-Control: no-store\r\n");
        sb.append("X-Accel-Buffering: no\r\nConnection: close\r\n\r\n");
        p.out.write(sb.toString().getBytes(StandardCharsets.ISO_8859_1));
        p.out.flush();
        p.headSent = true;
    }

    private void finish(String id, Pending p) {
        pending.remove(id);
        closeQuietly(p.socket);
    }

    private void abort(String id, Pending p) {
        if (pending.remove(id) == null) return;
        closeQuietly(p.socket);
        try {
            JSONObject o = new JSONObject();
            o.put("t", "abort");
            o.put("id", id);
            sink.toPage(o.toString());
        } catch (JSONException ignored) {
            /* cannot happen with these keys */
        }
    }

    // ---- Requests from the network ----------------------------------------------------------

    private void acceptLoop(ServerSocket s) {
        while (running && !s.isClosed()) {
            try {
                final Socket c = s.accept();
                pool.execute(() -> handle(c));
            } catch (IOException e) {
                if (running && !s.isClosed()) Log.w(TAG, "accept failed", e);
            }
        }
    }

    private void handle(Socket c) {
        try {
            c.setTcpNoDelay(true);
            c.setSoTimeout(15000);
            InputStream in = c.getInputStream();
            String head = readHead(in);
            if (head == null) {
                closeQuietly(c);
                return;
            }
            String[] lines = head.split("\r\n");
            String[] first = lines[0].split(" ");
            if (first.length < 2) {
                closeQuietly(c);
                return;
            }
            String method = first[0].toUpperCase(Locale.ROOT);
            String target = first[1];
            JSONArray headers = new JSONArray();
            int length = 0;
            for (int i = 1; i < lines.length; i++) {
                int colon = lines[i].indexOf(':');
                if (colon <= 0) continue;
                String k = lines[i].substring(0, colon).trim();
                String v = lines[i].substring(colon + 1).trim();
                String lk = k.toLowerCase(Locale.ROOT);
                if (lk.equals("content-length")) {
                    try {
                        length = Integer.parseInt(v);
                    } catch (NumberFormatException e) {
                        length = 0;
                    }
                }
                if (lk.equals("host") || lk.equals("connection") || lk.equals("content-length") || lk.equals("accept-encoding") || lk.equals("expect") || lk.equals("upgrade")) continue;
                headers.put(new JSONArray().put(k).put(v));
            }
            if (length > MAX_BODY) {
                writeSimple(c.getOutputStream(), 413, "Payload Too Large", "text/plain", new byte[0]);
                closeQuietly(c);
                return;
            }
            byte[] body = new byte[length];
            int got = 0;
            while (got < length) {
                int n = in.read(body, got, length - got);
                if (n < 0) break;
                got += n;
            }
            c.setSoTimeout(0);

            String path = target;
            int hash = path.indexOf('#');
            if (hash >= 0) path = path.substring(0, hash);
            if (method.equals("OPTIONS")) {
                writeSimple(c.getOutputStream(), 204, "No Content", "text/plain", new byte[0]);
                closeQuietly(c);
                return;
            }
            if (path.startsWith("/api/") || path.equals("/api")) {
                forward(c, in, method, path, headers, body);
            } else {
                serveStatic(c, method, path);
            }
        } catch (IOException e) {
            closeQuietly(c);
        }
    }

    private void forward(Socket c, InputStream in, String method, String path, JSONArray headers, byte[] body) throws IOException {
        String id = "lan-" + counter.incrementAndGet();
        Pending p = new Pending(c);
        pending.put(id, p);
        try {
            JSONObject req = new JSONObject();
            req.put("t", "req");
            req.put("id", id);
            req.put("method", method);
            req.put("path", path);
            req.put("headers", headers);
            if (body.length > 0 && !method.equals("GET") && !method.equals("HEAD")) {
                req.put("body", Base64.encodeToString(body, Base64.NO_WRAP));
            }
            sink.toPage(req.toString());
        } catch (JSONException e) {
            pending.remove(id);
            closeQuietly(c);
            return;
        }
        // The client sends nothing more; a read that ends means it hung up (a closed
        // live-screen stream), and the page should stop answering.
        try {
            while (in.read() >= 0) {
                /* ignore stray bytes */
            }
        } catch (IOException ignored) {
            /* reset */
        }
        abort(id, p);
    }

    private void serveStatic(Socket c, String method, String path) throws IOException {
        VifugAssetServer files = new VifugAssetServer(assets, "http", "lan");
        WebResourceResponse r = files.serveAsset(path.isEmpty() ? "/" : path);
        OutputStream out = c.getOutputStream();
        byte[] data = new byte[0];
        if (r.getData() != null) {
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] tmp = new byte[16384];
            int n;
            try (InputStream is = r.getData()) {
                while ((n = is.read(tmp)) > 0) buf.write(tmp, 0, n);
            }
            data = buf.toByteArray();
        }
        String mime = r.getMimeType() == null ? "application/octet-stream" : r.getMimeType();
        if (r.getEncoding() != null) mime += "; charset=" + r.getEncoding();
        writeSimple(out, r.getStatusCode(), r.getReasonPhrase() == null ? "OK" : r.getReasonPhrase(), mime, method.equals("HEAD") ? new byte[0] : data);
        closeQuietly(c);
    }

    private static String readHead(InputStream in) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        int state = 0;
        int b;
        while ((b = in.read()) >= 0) {
            buf.write(b);
            if (buf.size() > 65536) return null;
            // \r\n\r\n
            if ((state == 0 || state == 2) && b == '\r') state++;
            else if ((state == 1 || state == 3) && b == '\n') state++;
            else state = b == '\r' ? 1 : 0;
            if (state == 4) return new String(buf.toByteArray(), StandardCharsets.ISO_8859_1);
        }
        return null;
    }

    private static void writeSimple(OutputStream out, int status, String reason, String mime, byte[] data) throws IOException {
        String head = "HTTP/1.1 " + status + " " + reason + "\r\nContent-Type: " + mime + "\r\nContent-Length: " + data.length
            + "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n";
        out.write(head.getBytes(StandardCharsets.ISO_8859_1));
        out.write(data);
        out.flush();
    }

    private static void closeQuietly(Socket s) {
        try {
            s.close();
        } catch (IOException ignored) {
            /* already closed */
        }
    }

    // ---- Beacon -----------------------------------------------------------------------------

    private void beaconLoop() {
        DatagramSocket sock = null;
        try {
            sock = new DatagramSocket();
            sock.setBroadcast(true);
            beacon = sock;
            while (running) {
                byte[] msg = new JSONObject()
                    .put("vifug", 1)
                    .put("name", name)
                    .put("port", port())
                    .put("v", version)
                    .toString()
                    .getBytes(StandardCharsets.UTF_8);
                for (InetAddress target : targets()) {
                    try {
                        sock.send(new DatagramPacket(msg, msg.length, target, BEACON_PORT));
                    } catch (IOException ignored) {
                        /* a network with no broadcast path is a normal case */
                    }
                }
                Thread.sleep(2000);
            }
        } catch (Exception e) {
            if (running) Log.w(TAG, "Beacon stopped", e);
        } finally {
            if (sock != null) sock.close();
        }
    }

    private static List<InetAddress> targets() {
        List<InetAddress> out = new ArrayList<>();
        try {
            out.add(InetAddress.getByName("255.255.255.255"));
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                    if (ia.getBroadcast() != null) out.add(ia.getBroadcast());
                }
            }
        } catch (Exception ignored) {
            /* limited broadcast only */
        }
        return out;
    }
}
