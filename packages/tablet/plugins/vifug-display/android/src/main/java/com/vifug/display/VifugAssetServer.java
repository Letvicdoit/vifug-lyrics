package com.vifug.display;

import android.content.res.AssetManager;
import android.net.Uri;
import android.util.Log;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Serves the app bundle (assets/public) and the /_capacitor_file_/ device-file route to the
 * external web view, with the same URL shape as Capacitor's own web view: https://localhost/...
 * Capacitor's WebViewLocalServer cannot be constructed outside its package, hence this class.
 *
 * shouldInterceptRequest runs on WebView background threads; this class keeps no mutable state.
 */
final class VifugAssetServer {

    private static final String TAG = "VifugDisplay";
    static final String FILE_PREFIX = "/_capacitor_file_";
    private static final String ASSET_ROOT = "public";

    private final AssetManager assets;
    private final String scheme;
    private final String host;

    VifugAssetServer(AssetManager assets, String scheme, String host) {
        this.assets = assets;
        this.scheme = scheme;
        this.host = host;
    }

    /** True when the URL points at the app origin (the one this server answers for). */
    boolean isAppOrigin(Uri uri) {
        return uri != null && scheme.equalsIgnoreCase(uri.getScheme()) && host.equalsIgnoreCase(uri.getHost());
    }

    /** Returns null for requests that are not for the app origin, so the WebView does them itself. */
    WebResourceResponse handle(WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (!isAppOrigin(uri)) {
            return null;
        }
        String path = uri.getPath();
        if (path == null || path.isEmpty()) {
            path = "/";
        }

        if (path.startsWith(FILE_PREFIX + "/") || path.equals(FILE_PREFIX)) {
            // Device files are data for sub-resources (media, images, fetch), never a page.
            if (request.isForMainFrame()) {
                return error(403, "Forbidden");
            }
            return serveFile(path.substring(FILE_PREFIX.length()), request);
        }
        return serveAsset(path);
    }

    private WebResourceResponse serveAsset(String path) {
        for (String segment : path.split("/")) {
            if (segment.equals("..")) {
                return error(403, "Forbidden");
            }
        }
        String last = path.substring(path.lastIndexOf('/') + 1);
        // Same SPA rule as Capacitor's router: no extension means the app shell.
        boolean shell = path.equals("/") || !last.contains(".");
        String assetPath = ASSET_ROOT + (shell ? "/index.html" : path);
        try {
            InputStream in = assets.open(assetPath, AssetManager.ACCESS_STREAMING);
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache");
            String mime = shell ? "text/html" : mimeFor(last);
            return new WebResourceResponse(mime, charsetFor(mime), 200, "OK", headers, in);
        } catch (IOException e) {
            return error(404, "Not Found");
        }
    }

    private WebResourceResponse serveFile(String filePath, WebResourceRequest request) {
        File file = new File(filePath);
        if (filePath.isEmpty() || !file.isFile() || !file.canRead()) {
            return error(404, "Not Found");
        }
        long length = file.length();
        String mime = mimeFor(file.getName());
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-cache");
        headers.put("Accept-Ranges", "bytes");
        // Same as Capacitor: a proxied file that ever ends up rendered as a document stays inert.
        headers.put("Content-Security-Policy", "sandbox; frame-ancestors 'none'");

        String range = null;
        Map<String, String> requestHeaders = request.getRequestHeaders();
        if (requestHeaders != null) {
            for (Map.Entry<String, String> e : requestHeaders.entrySet()) {
                if ("Range".equalsIgnoreCase(e.getKey())) {
                    range = e.getValue();
                }
            }
        }

        try {
            if (range == null || !range.startsWith("bytes=")) {
                headers.put("Content-Length", String.valueOf(length));
                return new WebResourceResponse(mime, charsetFor(mime), 200, "OK", headers, new FileInputStream(file));
            }

            // Only the first range of a multi-range request is honoured, as browsers send one.
            String spec = range.substring("bytes=".length()).split(",")[0].trim();
            int dash = spec.indexOf('-');
            if (dash < 0) {
                return rangeNotSatisfiable(length);
            }
            String from = spec.substring(0, dash).trim();
            String to = spec.substring(dash + 1).trim();
            long start;
            long end;
            try {
                if (from.isEmpty()) {
                    // "-N": the last N bytes.
                    long suffix = Long.parseLong(to);
                    if (suffix <= 0) {
                        return rangeNotSatisfiable(length);
                    }
                    start = Math.max(0, length - suffix);
                    end = length - 1;
                } else {
                    start = Long.parseLong(from);
                    end = to.isEmpty() ? length - 1 : Math.min(Long.parseLong(to), length - 1);
                }
            } catch (NumberFormatException e) {
                return rangeNotSatisfiable(length);
            }
            if (start >= length || start > end) {
                return rangeNotSatisfiable(length);
            }

            FileInputStream fis = new FileInputStream(file);
            try {
                fis.getChannel().position(start);
            } catch (IOException e) {
                fis.close();
                throw e;
            }
            long count = end - start + 1;
            headers.put("Content-Range", "bytes " + start + "-" + end + "/" + length);
            headers.put("Content-Length", String.valueOf(count));
            return new WebResourceResponse(mime, charsetFor(mime), 206, "Partial Content", headers, new LimitedInputStream(fis, count));
        } catch (IOException e) {
            Log.w(TAG, "Cannot read " + filePath, e);
            return error(404, "Not Found");
        }
    }

    private static WebResourceResponse rangeNotSatisfiable(long length) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Content-Range", "bytes */" + length);
        return new WebResourceResponse("text/plain", "UTF-8", 416, "Range Not Satisfiable", headers, new ByteArrayInputStream(new byte[0]));
    }

    private static WebResourceResponse error(int code, String reason) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        return new WebResourceResponse("text/plain", "UTF-8", code, reason, headers, new ByteArrayInputStream(new byte[0]));
    }

    private static String charsetFor(String mime) {
        return mime.startsWith("text/") || mime.equals("application/javascript") || mime.equals("application/json") || mime.equals("image/svg+xml")
            ? "UTF-8"
            : null;
    }

    /** MimeTypeMap lacks a few types a Vite build needs (modules, wasm, modern fonts), so list them first. */
    private static String mimeFor(String fileName) {
        int dot = fileName.lastIndexOf('.');
        String ext = dot >= 0 ? fileName.substring(dot + 1).toLowerCase(Locale.ROOT) : "";
        switch (ext) {
            case "js":
            case "mjs":
                return "text/javascript";
            case "css":
                return "text/css";
            case "html":
            case "htm":
                return "text/html";
            case "json":
            case "map":
                return "application/json";
            case "wasm":
                return "application/wasm";
            case "svg":
                return "image/svg+xml";
            case "woff":
                return "font/woff";
            case "woff2":
                return "font/woff2";
            case "ttf":
                return "font/ttf";
            case "otf":
                return "font/otf";
            case "webmanifest":
                return "application/manifest+json";
            case "mp4":
            case "m4v":
                return "video/mp4";
            case "webm":
                return "video/webm";
            case "mov":
                return "video/quicktime";
            case "mp3":
                return "audio/mpeg";
            case "m4a":
                return "audio/mp4";
            case "webp":
                return "image/webp";
            case "avif":
                return "image/avif";
            default:
                break;
        }
        String mime = ext.isEmpty() ? null : MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        return mime != null ? mime : "application/octet-stream";
    }

    /** Stops reading after a fixed number of bytes (the end of a Range request). */
    private static final class LimitedInputStream extends FilterInputStream {

        private long remaining;

        LimitedInputStream(InputStream in, long limit) {
            super(in);
            this.remaining = limit;
        }

        @Override
        public int read() throws IOException {
            if (remaining <= 0) {
                return -1;
            }
            int b = super.read();
            if (b >= 0) {
                remaining--;
            }
            return b;
        }

        @Override
        public int read(byte[] buffer, int offset, int length) throws IOException {
            if (remaining <= 0) {
                return -1;
            }
            int n = super.read(buffer, offset, (int) Math.min(length, remaining));
            if (n > 0) {
                remaining -= n;
            }
            return n;
        }

        @Override
        public long skip(long n) throws IOException {
            long skipped = super.skip(Math.min(n, remaining));
            remaining -= skipped;
            return skipped;
        }

        @Override
        public int available() throws IOException {
            return (int) Math.min(super.available(), remaining);
        }

        @Override
        public boolean markSupported() {
            return false;
        }
    }
}
