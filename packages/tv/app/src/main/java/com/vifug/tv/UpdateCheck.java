package com.vifug.tv;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Is there a newer Vifug TV? Asks GitHub for the newest release tagged tv-v...
 * and compares it with this build. Silent when there is no internet: the app
 * must work with or without a data connection, and never nag about having none.
 */
final class UpdateCheck {
    static final class Result {
        final String version;
        final String url;

        Result(String version, String url) {
            this.version = version;
            this.url = url;
        }
    }

    private UpdateCheck() {}

    /** "1.2.3" or "v1.2.3" -> [1,2,3], or null. */
    static int[] parse(String v) {
        if (v == null) return null;
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("^v?(\\d+)\\.(\\d+)\\.(\\d+)").matcher(v.trim());
        if (!m.find()) return null;
        return new int[] {Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)), Integer.parseInt(m.group(3))};
    }

    static boolean isNewer(String latest, String current) {
        int[] l = parse(latest);
        int[] c = parse(current);
        if (l == null || c == null) return false;
        for (int i = 0; i < 3; i++) {
            if (l[i] != c[i]) return l[i] > c[i];
        }
        return false;
    }

    /** The newest tv-v release from a GitHub releases list, or null. */
    static Result newestTv(String json) {
        try {
            JSONArray list = new JSONArray(json);
            for (int i = 0; i < list.length(); i++) {
                JSONObject r = list.getJSONObject(i);
                String tag = r.optString("tag_name", "");
                if (!tag.startsWith("tv-v") || r.optBoolean("draft", false)) continue;
                return new Result(tag.substring(4), r.optString("html_url", ""));
            }
        } catch (Exception ignored) {
            // Not the shape we expected: no answer.
        }
        return null;
    }

    /** Blocking; call off the main thread. Returns a result only when it is newer. */
    static Result check(String repo, String current) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL("https://api.github.com/repos/" + repo + "/releases?per_page=30").openConnection();
            c.setConnectTimeout(6000);
            c.setReadTimeout(6000);
            c.setRequestProperty("Accept", "application/vnd.github+json");
            if (c.getResponseCode() != 200) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = c.getInputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            }
            Result r = newestTv(out.toString("UTF-8"));
            return r != null && isNewer(r.version, current) ? r : null;
        } catch (Exception e) {
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }
}
