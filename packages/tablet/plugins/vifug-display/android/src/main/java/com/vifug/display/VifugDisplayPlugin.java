package com.vifug.display;

import android.app.Activity;
import android.content.Context;
import android.hardware.display.DisplayManager;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Display;
import android.view.WindowManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Shows a web view on an external display (HDMI, USB-C, Cast) with android.app.Presentation.
 * All state is touched on the main thread only.
 */
@CapacitorPlugin(name = "VifugDisplay")
public class VifugDisplayPlugin extends Plugin {

    private static final String TAG = "VifugDisplay";

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private DisplayManager displayManager;
    private DisplayManager.DisplayListener displayListener;
    private VifugPresentation presentation;
    // Set by show(), cleared by hide(). While set, a returning display is re-shown automatically.
    private String desiredRoute;
    private String lastEmitted;
    private VifugLanServer lan;

    @Override
    public void load() {
        displayManager = (DisplayManager) getContext().getSystemService(Context.DISPLAY_SERVICE);
        displayListener =
            new DisplayManager.DisplayListener() {
                @Override
                public void onDisplayAdded(int displayId) {
                    onDisplaysChanged();
                }

                @Override
                public void onDisplayRemoved(int displayId) {
                    if (presentation != null && presentation.getDisplay() != null && presentation.getDisplay().getDisplayId() == displayId) {
                        dismissPresentation();
                    }
                    onDisplaysChanged();
                }

                @Override
                public void onDisplayChanged(int displayId) {
                    onDisplaysChanged();
                }
            };
        // The handler makes every callback arrive on the main thread.
        displayManager.registerDisplayListener(displayListener, mainHandler);
        lastEmitted = describe(findExternal()).toString();
    }

    @Override
    protected void handleOnDestroy() {
        if (displayManager != null && displayListener != null) {
            displayManager.unregisterDisplayListener(displayListener);
        }
        desiredRoute = null;
        if (lan != null) lan.stop();
        // handleOnDestroy runs on the main thread.
        dismissPresentation();
        super.handleOnDestroy();
    }

    // ---- JS methods -------------------------------------------------------------------------

    @PluginMethod
    public void getDisplays(PluginCall call) {
        mainHandler.post(() -> call.resolve(describe(findExternal())));
    }

    @PluginMethod
    public void show(PluginCall call) {
        String route = call.getString("route", "");
        mainHandler.post(() -> {
            desiredRoute = route == null ? "" : route;
            boolean shown = ensureShown();
            JSObject ret = new JSObject();
            ret.put("shown", shown);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void hide(PluginCall call) {
        mainHandler.post(() -> {
            desiredRoute = null;
            dismissPresentation();
            call.resolve();
        });
    }

    @PluginMethod
    public void send(PluginCall call) {
        String message = call.getString("message");
        if (message == null) {
            call.reject("message is required");
            return;
        }
        // Answers for a device on the network go to its socket, not to the second screen.
        try {
            org.json.JSONObject m = new org.json.JSONObject(message);
            if (lan != null && lan.deliver(m)) {
                call.resolve();
                return;
            }
        } catch (org.json.JSONException ignored) {
            /* not ours: fall through to the second screen */
        }
        mainHandler.post(() -> {
            if (presentation != null) {
                presentation.send(message);
            }
            call.resolve();
        });
    }

    /** Opens this tablet to the network (idempotent) and says where. */
    @PluginMethod
    public void lanStart(PluginCall call) {
        try {
            synchronized (this) {
                if (lan == null) {
                    String version = "";
                    try {
                        version = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0).versionName;
                    } catch (Exception ignored) {
                        /* version stays empty */
                    }
                    String model = android.os.Build.MODEL == null ? "Tablet" : android.os.Build.MODEL;
                    lan = new VifugLanServer(getContext().getAssets(), this::onWebMessage, model, version);
                }
                lan.start();
            }
            call.resolve(lanInfo());
        } catch (Exception e) {
            call.reject("Could not open the tablet to the network: " + e.getMessage());
        }
    }

    @PluginMethod
    public void lanInfo(PluginCall call) {
        call.resolve(lanInfo());
    }

    private JSObject lanInfo() {
        JSObject o = new JSObject();
        boolean on = lan != null && lan.isRunning();
        o.put("running", on);
        o.put("port", on ? lan.port() : 0);
        org.json.JSONArray ips = new org.json.JSONArray();
        for (String ip : VifugLanServer.addresses()) ips.put(ip);
        o.put("addresses", ips);
        return o;
    }

    // ---- Display plumbing -------------------------------------------------------------------

    private Display findExternal() {
        if (displayManager == null) {
            return null;
        }
        for (Display d : displayManager.getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION)) {
            if (d.getDisplayId() != Display.DEFAULT_DISPLAY) {
                return d;
            }
        }
        return null;
    }

    private static JSObject describe(Display d) {
        JSObject o = new JSObject();
        o.put("external", d != null);
        int w = 0;
        int h = 0;
        if (d != null) {
            Display.Mode mode = d.getMode();
            w = mode.getPhysicalWidth();
            h = mode.getPhysicalHeight();
        }
        o.put("width", w);
        o.put("height", h);
        return o;
    }

    private void onDisplaysChanged() {
        if (desiredRoute != null) {
            ensureShown();
        }
        JSObject info = describe(findExternal());
        String key = info.toString();
        if (!key.equals(lastEmitted)) {
            lastEmitted = key;
            notifyListeners("displayChanged", info);
        }
    }

    private String buildUrl(String route) {
        String base = null;
        if (getBridge() != null) {
            base = getBridge().getLocalUrl();
        }
        if (base == null || base.isEmpty()) {
            base = "https://localhost";
        }
        while (base.endsWith("/")) {
            base = base.substring(0, base.length() - 1);
        }
        String hash = route == null ? "" : route.trim();
        if (!hash.isEmpty() && !hash.startsWith("#")) {
            hash = "#" + hash;
        }
        return base + "/index.html" + hash;
    }

    /** Creates or updates the presentation for desiredRoute. Returns whether it is on screen. */
    private boolean ensureShown() {
        if (desiredRoute == null) {
            return false;
        }
        Display display = findExternal();
        if (display == null) {
            dismissPresentation();
            return false;
        }
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            return false;
        }
        String url = buildUrl(desiredRoute);

        if (presentation != null && presentation.isShowing() && presentation.getDisplay() != null && presentation.getDisplay().getDisplayId() == display.getDisplayId()) {
            presentation.load(url);
            return true;
        }

        dismissPresentation();
        android.net.Uri appUri = android.net.Uri.parse(url);
        VifugAssetServer server = new VifugAssetServer(activity.getAssets(), appUri.getScheme(), appUri.getHost());
        final VifugPresentation p = new VifugPresentation(activity, display, server, this::onWebMessage);
        p.setOnDismissListener(d -> {
            if (presentation == p) {
                presentation = null;
            }
        });
        try {
            p.show();
        } catch (WindowManager.InvalidDisplayException e) {
            // The display vanished between the lookup and show().
            Log.w(TAG, "Display went away while showing", e);
            return false;
        }
        presentation = p;
        p.load(url);
        return true;
    }

    private void dismissPresentation() {
        VifugPresentation p = presentation;
        presentation = null;
        if (p != null) {
            try {
                p.dismiss();
            } catch (RuntimeException e) {
                Log.w(TAG, "dismiss failed", e);
            }
        }
    }

    /** Called on the WebView's JavaScript bridge thread; hop to main, keeping message order. */
    private void onWebMessage(String message) {
        mainHandler.post(() -> {
            JSObject data = new JSObject();
            data.put("message", message);
            notifyListeners("message", data);
        });
    }
}
