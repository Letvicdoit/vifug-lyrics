package com.vifug.tv;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.os.Handler;
import android.os.Looper;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetSocketAddress;
import java.net.SocketTimeoutException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Listens for Vifugs announcing themselves on the local network (see Beacon).
 * Needs no internet: it is a UDP broadcast on the same network as the TV, which
 * can be a router with no connection or a hotspot made by the laptop itself.
 */
final class Discovery {
    interface Listener {
        /** Called on the main thread whenever the list changes. */
        void onChanged(List<Beacon> found, String error);
    }

    /** A Vifug that has not been heard for this long is dropped from the list. */
    private static final long STALE_MS = 7000;

    private final Context context;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, Beacon> found = new LinkedHashMap<>();

    private Thread thread;
    /** Bumped by every start and stop, so a listener that was replaced knows to quit quietly. */
    private volatile int generation;
    private DatagramSocket socket;
    private WifiManager.MulticastLock lock;
    private String error;

    Discovery(Context context, Listener listener) {
        this.context = context.getApplicationContext();
        this.listener = listener;
    }

    synchronized void start() {
        stop();
        final int mine = ++generation;
        try {
            WifiManager wifi = (WifiManager) context.getSystemService(Context.WIFI_SERVICE);
            if (wifi != null) {
                lock = wifi.createMulticastLock("vifug-tv");
                lock.setReferenceCounted(false);
                lock.acquire();
            }
        } catch (Exception ignored) {
            // A TV on Ethernet has no Wi-Fi manager to ask; broadcast still arrives.
        }
        thread = new Thread(() -> loop(mine), "vifug-discovery");
        thread.setDaemon(true);
        thread.start();
    }

    synchronized void stop() {
        generation++;
        if (socket != null) {
            socket.close();
            socket = null;
        }
        if (lock != null) {
            try {
                if (lock.isHeld()) lock.release();
            } catch (Exception ignored) {
                // Already released.
            }
            lock = null;
        }
        thread = null;
    }

    /** Forget everything heard so far and listen again. */
    void restart() {
        synchronized (found) {
            found.clear();
        }
        publish();
        start();
    }

    private void loop(final int mine) {
        DatagramSocket s;
        try {
            s = new DatagramSocket(null);
            s.setReuseAddress(true);
            s.setBroadcast(true);
            s.setSoTimeout(1000);
            s.bind(new InetSocketAddress(Beacon.PORT));
        } catch (Exception e) {
            // Another app holding the port, or a locked-down TV: say so rather
            // than leave an empty list that looks like "no Vifug found".
            if (mine == generation) {
                error = e.getMessage() != null ? e.getMessage() : e.toString();
                publish();
            }
            return;
        }
        synchronized (this) {
            if (mine != generation) {
                s.close();
                return;
            }
            socket = s;
        }
        error = null;
        publish();

        byte[] buf = new byte[2048];
        while (mine == generation) {
            try {
                DatagramPacket p = new DatagramPacket(buf, buf.length);
                s.receive(p);
                Beacon b = Beacon.parse(p.getData(), p.getLength(), p.getAddress().getHostAddress(), System.currentTimeMillis());
                if (b != null) {
                    boolean isNew;
                    synchronized (found) {
                        isNew = !found.containsKey(b.id());
                        found.put(b.id(), b);
                    }
                    if (isNew) publish();
                }
            } catch (SocketTimeoutException timeout) {
                // Nothing this second: use it to drop whoever went quiet.
            } catch (Exception e) {
                if (mine == generation) {
                    error = e.getMessage();
                    publish();
                }
                break;
            }
            if (mine == generation) prune();
        }
        s.close();
    }

    private void prune() {
        long now = System.currentTimeMillis();
        boolean changed = false;
        synchronized (found) {
            for (java.util.Iterator<Beacon> it = found.values().iterator(); it.hasNext(); ) {
                if (now - it.next().lastSeen > STALE_MS) {
                    it.remove();
                    changed = true;
                }
            }
        }
        if (changed) publish();
    }

    private void publish() {
        final List<Beacon> copy;
        synchronized (found) {
            copy = new ArrayList<>(found.values());
        }
        final String err = error;
        main.post(() -> listener.onChanged(copy, err));
    }
}
