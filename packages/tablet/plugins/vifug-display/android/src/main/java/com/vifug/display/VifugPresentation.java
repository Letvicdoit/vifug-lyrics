package com.vifug.display;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Presentation;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Display;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import org.json.JSONObject;

/**
 * Full-screen, black, non-interactive web view on an external display.
 * Everything here runs on the main thread.
 */
final class VifugPresentation extends Presentation {

    interface MessageSink {
        void onMessage(String message);
    }

    // Hides the cursor and scrollbars, and keeps the page black until the app paints.
    private static final String HOUSEKEEPING_JS =
        "(function(){var s=document.getElementById('__vifug_native_css');if(s)return;" +
        "s=document.createElement('style');s.id='__vifug_native_css';" +
        "s.textContent='html,body{background:#000;overflow:hidden!important;cursor:none!important;" +
        "-webkit-user-select:none;user-select:none}*{cursor:none!important}';" +
        "(document.head||document.documentElement).appendChild(s);})();";

    private final VifugAssetServer server;
    private final MessageSink sink;
    private WebView webView;
    private String currentUrl;

    VifugPresentation(Activity activity, Display display, VifugAssetServer server, MessageSink sink) {
        super(activity, display);
        this.server = server;
        this.sink = sink;
    }

    /** Exposed as window.__vifugNative: the page calls __vifugNative.post(string). */
    private final class NativeHost {

        @JavascriptInterface
        public void post(String message) {
            if (message != null) {
                sink.onMessage(message);
            }
        }
    }

    @SuppressLint({ "SetJavaScriptEnabled", "AddJavascriptInterface", "ClickableViewAccessibility" })
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Window window = getWindow();
        if (window != null) {
            window.setFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED, WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
            window.addFlags(
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE |
                WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE |
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON |
                WindowManager.LayoutParams.FLAG_FULLSCREEN
            );
            window.getDecorView().setBackgroundColor(Color.BLACK);
        }

        FrameLayout root = new FrameLayout(getContext());
        root.setBackgroundColor(Color.BLACK);

        WebView wv = new WebView(getContext());
        wv.setBackgroundColor(Color.BLACK);
        wv.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        wv.setVerticalScrollBarEnabled(false);
        wv.setHorizontalScrollBarEnabled(false);
        wv.setOverScrollMode(View.OVER_SCROLL_NEVER);
        wv.setFocusable(false);
        wv.setFocusableInTouchMode(false);
        wv.setLongClickable(false);
        wv.setOnTouchListener((v, event) -> true);

        WebSettings s = wv.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        // addJavascriptInterface objects exist in the page before any of its scripts run.
        wv.addJavascriptInterface(new NativeHost(), "__vifugNative");

        wv.setWebViewClient(
            new WebViewClient() {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    return server.handle(request);
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    // Stay on the app origin; never let the projector navigate away.
                    return !server.isAppOrigin(request.getUrl());
                }

                @Override
                public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                    view.evaluateJavascript(HOUSEKEEPING_JS, null);
                }

                @Override
                public void onPageCommitVisible(WebView view, String url) {
                    view.evaluateJavascript(HOUSEKEEPING_JS, null);
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    view.evaluateJavascript(HOUSEKEEPING_JS, null);
                }
            }
        );

        root.addView(wv, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        webView = wv;
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (webView != null) {
            WebView wv = webView;
            webView = null;
            wv.stopLoading();
            wv.removeJavascriptInterface("__vifugNative");
            wv.setWebViewClient(new WebViewClient());
            if (wv.getParent() instanceof ViewGroup) {
                ((ViewGroup) wv.getParent()).removeView(wv);
            }
            wv.destroy();
        }
        currentUrl = null;
    }

    /** Loads the URL unless it is already the current one. A hash-only change does not reload. */
    void load(String url) {
        if (webView == null || url.equals(currentUrl)) {
            return;
        }
        currentUrl = url;
        webView.loadUrl(url);
    }

    /** Calls window.__vifugBus(message) in the page, if the page has defined it yet. */
    void send(String message) {
        if (webView == null) {
            return;
        }
        // JSONObject.quote yields a valid JS string literal, so any content is safe and untruncated.
        String js =
            "(function(m){var f=window.__vifugBus;if(typeof f==='function'){try{f(m)}catch(e){console.error(e)}}})(" +
            JSONObject.quote(message) +
            ");";
        webView.evaluateJavascript(js, null);
    }
}
