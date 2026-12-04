package com.vifug.tv;

import android.content.Context;
import android.media.tv.TvInputService;
import android.net.Uri;
import android.view.ContextThemeWrapper;
import android.view.KeyEvent;
import android.view.Surface;
import android.view.View;

/**
 * Vifug TV as a TV input.
 *
 * This is what lets "Vifug TV" be chosen on the TV itself, in the same place as
 * HDMI 1 and HDMI 2, on TVs that list app inputs (Android TV and Google TV
 * decide that, not this app). Choosing it opens the Vifug TV screen over the
 * TV's picture: it looks for the laptop and shows its live screen, exactly as
 * the app does from the apps list.
 *
 * A TV input is meant to deliver video, which this has none of: the picture is
 * a web page, so it is put in the input's overlay view, which the TV shows full
 * screen over the (empty) video.
 */
public class VifugInputService extends TvInputService {
    @Override
    public Session onCreateSession(String inputId) {
        return new VifugSession(this);
    }

    private static final class VifugSession extends Session implements TvController.Host {
        private final Context context;
        private TvController controller;
        /** A key whose press was used here, so its release is not passed on as well. */
        private int usedKey = -1;

        VifugSession(Context context) {
            super(context);
            this.context = context;
        }

        @Override
        public View onCreateOverlayView() {
            Context themed = new ContextThemeWrapper(context, android.R.style.Theme_DeviceDefault);
            controller = new TvController(themed, this);
            controller.begin();
            controller.resume();
            return controller.view();
        }

        @Override
        public boolean canType() {
            // An input's overlay is not a window of its own, so a keyboard may not appear.
            return false;
        }

        @Override
        public void onRelease() {
            if (controller != null) {
                controller.pause();
                controller.destroy();
                controller = null;
            }
        }

        @Override
        public boolean onSetSurface(Surface surface) {
            // There is no video to draw.
            return true;
        }

        @Override
        public void onSetStreamVolume(float volume) {}

        @Override
        public boolean onTune(Uri channelUri) {
            setOverlayViewEnabled(true);
            // Without this the TV puts "no signal" over the overlay.
            notifyVideoAvailable();
            return true;
        }

        @Override
        public void onSetCaptionEnabled(boolean enabled) {}

        @Override
        public boolean onKeyDown(int keyCode, KeyEvent event) {
            if (controller == null) return false;
            if (controller.onKey(keyCode)) {
                usedKey = keyCode;
                return true;
            }
            return controller.view().dispatchKeyEvent(event);
        }

        @Override
        public boolean onKeyUp(int keyCode, KeyEvent event) {
            if (controller == null) return false;
            if (usedKey == keyCode) {
                usedKey = -1;
                return true;
            }
            return controller.view().dispatchKeyEvent(event);
        }
    }
}
