package com.vifug.tv;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * The extra output screens a Vifug has set up (Settings, Extra screens): a
 * foyer, an overflow room, a stage monitor. Each has its own live page, so two
 * TVs can show two different things from one laptop. They are listed in the
 * laptop's settings, which this reads over the local network.
 */
final class ExtraScreens {
    static final class Screen {
        final String id;
        final String name;

        Screen(String id, String name) {
            this.id = id;
            this.name = name;
        }
    }

    /** Matches isValidScreenId in the web app: the id goes into an address. */
    private static final Pattern VALID_ID = Pattern.compile("^[a-z0-9][a-z0-9-]{0,31}$");

    private ExtraScreens() {}

    /** The screens in a /api/settings reply, leaving out the main one and anything malformed. */
    static List<Screen> parse(String json) {
        List<Screen> out = new ArrayList<>();
        try {
            JSONArray list = new JSONObject(json).getJSONObject("config").optJSONArray("screens");
            if (list == null) return out;
            for (int i = 0; i < list.length(); i++) {
                JSONObject s = list.optJSONObject(i);
                if (s == null) continue;
                String id = s.optString("id", "");
                if (!VALID_ID.matcher(id).matches() || "main".equals(id)) continue;
                String name = s.optString("name", "").trim();
                if (name.isEmpty()) name = id;
                if (name.length() > 40) name = name.substring(0, 40);
                out.add(new Screen(id, name));
            }
        } catch (Exception ignored) {
            // Not the reply we expected: no extra screens, the main one still works.
        }
        return out;
    }

    /** Blocking; call off the main thread. An empty list when the laptop does not answer. */
    static List<Screen> fetch(String origin) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(origin + "/api/settings").openConnection();
            c.setConnectTimeout(3000);
            c.setReadTimeout(3000);
            if (c.getResponseCode() != 200) return new ArrayList<>();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = c.getInputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            }
            return parse(out.toString("UTF-8"));
        } catch (Exception e) {
            return new ArrayList<>();
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** The address of the page for a screen: main, the stage display, or an extra screen. */
    static String pageUrl(String origin, String mode, String screenId) {
        if ("stage".equals(mode)) return origin + "/#/stage?instant=1";
        if (screenId != null && VALID_ID.matcher(screenId).matches() && !"main".equals(screenId)) {
            return origin + "/#/projector?instant=1&screen=" + screenId;
        }
        return origin + "/#/projector?instant=1";
    }
}
