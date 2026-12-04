package com.vifug.tv;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;

/**
 * One Vifug announcing itself on the network.
 *
 * The Vifug desktop app broadcasts a small UDP packet every couple of seconds
 * (packages/desktop/electron/beacon.ts) saying who and where: the computer's
 * name, the port its server listens on and the version. The address is taken
 * from the packet's sender, not from its contents, so a laptop with several
 * adapters is found on the one that actually reaches this TV.
 */
final class Beacon {
    /** Sender and listeners agree on this; keep in step with beacon.ts. */
    static final int PORT = 47890;

    private static final Pattern IPV4 = Pattern.compile("^\\d{1,3}(\\.\\d{1,3}){3}$");

    final String name;
    final String host;
    final int port;
    final String version;
    long lastSeen;

    Beacon(String name, String host, int port, String version, long lastSeen) {
        this.name = name;
        this.host = host;
        this.port = port;
        this.version = version;
        this.lastSeen = lastSeen;
    }

    /** Same host and port is the same Vifug, whatever its name. */
    String id() {
        return host + ":" + port;
    }

    String origin() {
        return "http://" + host + ":" + port;
    }

    /** A packet from `host`, or null if it is not ours or not sane. */
    static Beacon parse(byte[] data, int length, String host, long now) {
        if (host == null || !IPV4.matcher(host).matches()) return null;
        try {
            JSONObject m = new JSONObject(new String(data, 0, length, StandardCharsets.UTF_8));
            if (m.optInt("vifug", 0) != 1) return null;
            int port = m.optInt("port", -1);
            if (port < 1 || port > 65535) return null;
            String name = m.optString("name", "").trim();
            if (name.isEmpty()) name = host;
            if (name.length() > 60) name = name.substring(0, 60);
            String v = m.optString("v", "");
            if (v.length() > 20) v = v.substring(0, 20);
            return new Beacon(name, host, port, v, now);
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * What a person typed: "192.168.1.20:7373", "http://laptop.local:7373/" or a
     * bare address. Returns an origin like http://192.168.1.20:7373, or null.
     * Plain http is the default because a Vifug on the local network has no
     * certificate; https is kept only if it was typed.
     */
    static String normalizeOrigin(String typed) {
        if (typed == null) return null;
        String t = typed.trim();
        if (t.isEmpty()) return null;
        if (!t.matches("^[A-Za-z][A-Za-z0-9+.-]*://.*")) t = "http://" + t;
        try {
            java.net.URI u = new java.net.URI(t);
            String scheme = u.getScheme();
            if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) return null;
            if (u.getHost() == null || u.getHost().isEmpty()) return null;
            return scheme.toLowerCase() + "://" + u.getHost() + (u.getPort() > 0 ? ":" + u.getPort() : "");
        } catch (Exception e) {
            return null;
        }
    }
}
