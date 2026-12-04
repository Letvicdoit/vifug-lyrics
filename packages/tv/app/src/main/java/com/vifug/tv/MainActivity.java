package com.vifug.tv;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Vifug TV: shows the live screen of a Vifug on the local network, full screen.
 *
 * Two states in one screen. The list finds Vifugs by listening for their
 * broadcast (Discovery) and lets the remote pick one; the player is a WebView
 * on that Vifug's own live page, which draws the slides itself, so it is sharp
 * at the TV's resolution and works with no internet at all, only the same
 * network as the laptop. The last choice is remembered and opened straight
 * away next time. Back, or the Menu button, returns to the list.
 */
public class MainActivity extends Activity implements Discovery.Listener {
    private static final String PREFS = "vifug-tv";
    private static final String KEY_ORIGIN = "origin";
    private static final String KEY_MODE = "mode";
    private static final String KEY_NAME = "name";
    private static final String KEY_SCREEN = "screen";

    private static final int BG = Color.parseColor("#0A0A0C");
    private static final int ACCENT = Color.parseColor("#A6E22E");
    private static final int PANEL = Color.parseColor("#1E2028");
    private static final int DIM = Color.parseColor("#9AA0B4");

    private final Handler main = new Handler(Looper.getMainLooper());
    private SharedPreferences prefs;
    private Discovery discovery;

    private FrameLayout root;
    private LinearLayout listScreen;
    private LinearLayout rows;
    private TextView status;
    private TextView updateNote;
    private Button manualButton;
    private WebView web;
    private TextView overlay;

    private boolean playing;
    private String currentOrigin;
    private String currentMode = "projector";
    private String currentName = "";
    private String currentScreen;
    /** What each Vifug has said about its extra screens, by id (host:port). */
    private final Map<String, List<ExtraScreens.Screen>> extras = new HashMap<>();
    private List<Beacon> lastFound = new java.util.ArrayList<>();
    private String lastError;
    private int retries;

    private final Runnable retryLoad = new Runnable() {
        @Override
        public void run() {
            if (playing && web != null) web.reload();
        }
    };
    private final Runnable hideOverlay = new Runnable() {
        @Override
        public void run() {
            overlay.setVisibility(View.GONE);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        discovery = new Discovery(this, this);

        root = new FrameLayout(this);
        root.setBackgroundColor(BG);
        setContentView(root);

        buildList();
        buildPlayer();
        hideSystemBars();

        String saved = prefs.getString(KEY_ORIGIN, null);
        if (saved != null) {
            connect(saved, prefs.getString(KEY_MODE, "projector"), prefs.getString(KEY_SCREEN, null), prefs.getString(KEY_NAME, saved), true);
        } else {
            showList();
        }
        checkForUpdate();
    }

    /* ------------------------------------------------------------------ */
    /* The list                                                            */
    /* ------------------------------------------------------------------ */

    private TextView text(String s, float sp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    /** A button that is plain until the remote lands on it, then unmistakable. */
    private Button choice(String label) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        b.setTextColor(Color.WHITE);
        b.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
        b.setPadding(dp(24), dp(14), dp(24), dp(14));
        b.setFocusable(true);
        b.setFocusableInTouchMode(true);
        GradientDrawable normal = new GradientDrawable();
        normal.setColor(PANEL);
        normal.setCornerRadius(dp(10));
        GradientDrawable focused = new GradientDrawable();
        focused.setColor(ACCENT);
        focused.setCornerRadius(dp(10));
        StateListDrawable states = new StateListDrawable();
        states.addState(new int[] {android.R.attr.state_focused}, focused);
        states.addState(new int[] {android.R.attr.state_pressed}, focused);
        states.addState(new int[] {}, normal);
        b.setBackground(states);
        b.setOnFocusChangeListener((v, has) -> ((Button) v).setTextColor(has ? Color.BLACK : Color.WHITE));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(10);
        b.setLayoutParams(lp);
        return b;
    }

    private void buildList() {
        listScreen = new LinearLayout(this);
        listScreen.setOrientation(LinearLayout.VERTICAL);
        listScreen.setPadding(dp(80), dp(48), dp(80), dp(32));
        listScreen.setBackgroundColor(BG);

        listScreen.addView(text("Vifug TV", 40, Color.WHITE, true));
        TextView sub = text("Show the live screen of Vifug on this TV. The laptop and this TV must be on the same network. No internet is needed.", 18, DIM, false);
        sub.setPadding(0, dp(6), 0, dp(18));
        listScreen.addView(sub);

        status = text("Looking for Vifug on this network…", 20, ACCENT, true);
        status.setPadding(0, 0, 0, dp(6));
        listScreen.addView(status);

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(false);
        scroll.setFocusable(false);
        rows = new LinearLayout(this);
        rows.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(rows, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        listScreen.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        LinearLayout bottom = new LinearLayout(this);
        bottom.setOrientation(LinearLayout.HORIZONTAL);
        manualButton = choice("Type an address…");
        manualButton.setOnClickListener(v -> askForAddress());
        Button again = choice("Search again");
        again.setOnClickListener(v -> {
            extras.clear();
            status.setText("Looking for Vifug on this network…");
            discovery.restart();
        });
        LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        half.rightMargin = dp(10);
        manualButton.setLayoutParams(half);
        LinearLayout.LayoutParams half2 = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        again.setLayoutParams(half2);
        bottom.addView(manualButton);
        bottom.addView(again);
        listScreen.addView(bottom);

        updateNote = text("", 16, ACCENT, false);
        updateNote.setPadding(0, dp(14), 0, 0);
        updateNote.setVisibility(View.GONE);
        listScreen.addView(updateNote);

        root.addView(listScreen, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    @Override
    public void onChanged(List<Beacon> found, String error) {
        lastFound = found;
        lastError = error;
        for (final Beacon b : found) {
            if (extras.containsKey(b.id())) continue;
            // Ask each new Vifug which extra screens it has, once; the list is
            // redrawn when the answer arrives. An empty answer is remembered too.
            extras.put(b.id(), new java.util.ArrayList<ExtraScreens.Screen>());
            new Thread(() -> {
                final List<ExtraScreens.Screen> screens = ExtraScreens.fetch(b.origin());
                main.post(() -> {
                    extras.put(b.id(), screens);
                    if (!playing && !screens.isEmpty()) render();
                });
            }, "vifug-screens").start();
        }
        render();
    }

    private void render() {
        if (playing) return;
        rows.removeAllViews();
        if (lastError != null && lastFound.isEmpty()) {
            status.setText("Cannot listen on this network (" + lastError + "). You can still type an address.");
        } else if (lastFound.isEmpty()) {
            status.setText("Looking for Vifug on this network… Is Vifug open on the laptop?");
        } else {
            status.setText(lastFound.size() == 1 ? "Found 1 Vifug. Choose what this TV shows:" : "Found " + lastFound.size() + " Vifugs. Choose what this TV shows:");
        }
        Button first = null;
        for (final Beacon b : lastFound) {
            String label = b.name + "  (" + b.host + ")  -  ";
            Button live = choice(label + "Live screen");
            live.setOnClickListener(v -> connect(b.origin(), "projector", null, b.name, false));
            rows.addView(live);
            Button stage = choice(label + "Stage display");
            stage.setOnClickListener(v -> connect(b.origin(), "stage", null, b.name, false));
            rows.addView(stage);
            // Each extra screen carries its own picture, so several TVs can each
            // show something different from the one laptop.
            List<ExtraScreens.Screen> more = extras.get(b.id());
            if (more != null) {
                for (final ExtraScreens.Screen sc : more) {
                    Button extra = choice(label + sc.name);
                    extra.setOnClickListener(v -> connect(b.origin(), "projector", sc.id, b.name + " - " + sc.name, false));
                    rows.addView(extra);
                }
            }
            if (first == null) first = live;
        }
        if (first != null && getCurrentFocus() == null) first.requestFocus();
        else if (first == null && getCurrentFocus() == null) manualButton.requestFocus();
    }

    private void askForAddress() {
        final EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setHint("192.168.1.20:7373");
        input.setSingleLine(true);
        input.setText(prefs.getString(KEY_ORIGIN, "").replace("http://", ""));
        new AlertDialog.Builder(this)
                .setTitle("Address of the laptop's Vifug")
                .setMessage("On the laptop open Vifug, then Settings, Streaming and output, and read the address.")
                .setView(input)
                .setPositiveButton("Show live screen", (d, w) -> {
                    String origin = Beacon.normalizeOrigin(input.getText().toString());
                    if (origin == null) {
                        status.setText("That does not look like an address. Try 192.168.1.20:7373");
                        return;
                    }
                    connect(origin, "projector", null, origin.replaceFirst("^https?://", ""), false);
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    private void showList() {
        playing = false;
        main.removeCallbacks(retryLoad);
        main.removeCallbacks(hideOverlay);
        web.stopLoading();
        web.loadUrl("about:blank");
        web.setVisibility(View.GONE);
        overlay.setVisibility(View.GONE);
        listScreen.setVisibility(View.VISIBLE);
        status.setText("Looking for Vifug on this network…");
        extras.clear();
        discovery.start();
        manualButton.requestFocus();
    }

    /* ------------------------------------------------------------------ */
    /* The player                                                          */
    /* ------------------------------------------------------------------ */

    private void buildPlayer() {
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setVisibility(View.GONE);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setFocusable(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                if (playing && !"about:blank".equals(url)) {
                    retries = 0;
                    main.removeCallbacks(retryLoad);
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) loadFailed();
            }

            /** Android 5 and 6 report load errors only through this older callback. */
            @Override
            @SuppressWarnings("deprecation")
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                if (Build.VERSION.SDK_INT < 23 && currentOrigin != null && (currentOrigin + "/").equals(failingUrl)) loadFailed();
            }

            @Override
            @android.annotation.TargetApi(26)
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // The web view's process died (memory on a small TV). Start it again.
                root.removeView(web);
                web.destroy();
                buildPlayer();
                if (playing) connect(currentOrigin, currentMode, currentScreen, currentName, false);
                return true;
            }
        });
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        if (overlay == null) {
            overlay = text("", 24, Color.WHITE, true);
            overlay.setGravity(Gravity.CENTER);
            overlay.setPadding(dp(60), dp(40), dp(60), dp(40));
            overlay.setBackground(new ColorDrawable(Color.argb(210, 0, 0, 0)));
            overlay.setVisibility(View.GONE);
            root.addView(overlay, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));
        } else {
            overlay.bringToFront();
        }
    }

    private void loadFailed() {
        if (!playing) return;
        retries++;
        showOverlay("Cannot reach " + currentName + ". Is Vifug open on the laptop, and are both on the same network? Trying again… (Back to choose another)", true);
        main.removeCallbacks(retryLoad);
        // Quick at first, then every few seconds: a laptop being woken up is back soon.
        main.postDelayed(retryLoad, retries < 4 ? 2000 : 5000);
    }

    private void showOverlay(String message, boolean sticky) {
        overlay.setText(message);
        overlay.setVisibility(View.VISIBLE);
        main.removeCallbacks(hideOverlay);
        if (!sticky) main.postDelayed(hideOverlay, 5000);
    }

    private void connect(String origin, String mode, String screen, String name, boolean fromSaved) {
        currentOrigin = origin;
        currentMode = mode;
        currentScreen = screen;
        currentName = name;
        retries = 0;
        prefs.edit().putString(KEY_ORIGIN, origin).putString(KEY_MODE, mode).putString(KEY_SCREEN, screen).putString(KEY_NAME, name).apply();
        discovery.stop();
        playing = true;
        listScreen.setVisibility(View.GONE);
        web.setVisibility(View.VISIBLE);
        web.requestFocus();
        web.loadUrl(ExtraScreens.pageUrl(origin, mode, screen));
        showOverlay((fromSaved ? "Opening " : "Connecting to ") + name + ". Press Back or Menu to choose another.", false);
    }

    /* ------------------------------------------------------------------ */
    /* Keys, lifecycle, updates                                            */
    /* ------------------------------------------------------------------ */

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (playing && (keyCode == KeyEvent.KEYCODE_BACK || keyCode == KeyEvent.KEYCODE_MENU || keyCode == KeyEvent.KEYCODE_SETTINGS)) {
            showList();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    private void hideSystemBars() {
        View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        if (!playing) discovery.start();
    }

    @Override
    protected void onPause() {
        discovery.stop();
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        discovery.stop();
        main.removeCallbacksAndMessages(null);
        if (web != null) web.destroy();
        super.onDestroy();
    }

    /** One quiet look for a newer Vifug TV; says nothing when offline. */
    private void checkForUpdate() {
        new Thread(() -> {
            final UpdateCheck.Result r = UpdateCheck.check(BuildConfig.UPDATE_REPO, BuildConfig.VERSION_NAME);
            if (r == null) return;
            main.post(() -> {
                updateNote.setText("A newer Vifug TV (" + r.version + ") is available. You have " + BuildConfig.VERSION_NAME + ". Get it from " + r.url);
                updateNote.setVisibility(View.VISIBLE);
            });
        }, "vifug-update-check").start();
    }
}
