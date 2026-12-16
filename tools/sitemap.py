#!/usr/bin/env python3
"""Build docs/sitemap.xml from the pages in docs/.

Addresses are the ones the site serves: https://www.vifug.com with clean paths
(vercel.json cleanUrls). lastmod is today for a page with uncommitted changes,
otherwise the date of its last commit. Every VideoObject in a page's JSON-LD
becomes a video entry, so search and answer engines find the guide videos.

    python3 tools/sitemap.py
"""
import json, re, subprocess
from datetime import date
from pathlib import Path
from xml.sax.saxutils import escape

SITE = "https://www.vifug.com"
DOCS = Path(__file__).resolve().parent.parent / "docs"
# path in docs -> (address, changefreq, priority)
PAGES = [
    ("index.html", "/", "weekly", "1.0"),
    ("download.html", "/download", "weekly", "0.9"),
    ("addons.html", "/addons", "monthly", "0.8"),
    ("guide.html", "/guide", "weekly", "0.8"),
    ("blog/index.html", "/blog/", "weekly", "0.7"),
    ("deepgram-api-key.html", "/deepgram-api-key", "monthly", "0.6"),
    ("support.html", "/support", "yearly", "0.5"),
    ("contact.html", "/contact", "yearly", "0.5"),
]


def lastmod(rel: str) -> str:
    f = f"docs/{rel}"
    dirty = subprocess.run(["git", "status", "--porcelain", "--", f], capture_output=True, text=True, cwd=DOCS.parent).stdout.strip()
    if dirty:
        return date.today().isoformat()
    out = subprocess.run(["git", "log", "-1", "--format=%cs", "--", f], capture_output=True, text=True, cwd=DOCS.parent).stdout.strip()
    return out or date.today().isoformat()


def videos(html: str):
    for block in re.findall(r'<script type="application/ld\+json">\s*(.*?)\s*</script>', html, re.S):
        try:
            data = json.loads(block)
        except ValueError:
            continue
        items = data.get("@graph", [data]) if isinstance(data, dict) else data
        for it in items:
            if isinstance(it, dict) and it.get("@type") == "VideoObject" and it.get("contentUrl"):
                yield it


def entry(loc, mod, freq, prio, vids=()):
    x = [f"  <url>\n    <loc>{escape(loc)}</loc>\n    <lastmod>{mod}</lastmod>\n    <changefreq>{freq}</changefreq>\n    <priority>{prio}</priority>"]
    for v in vids:
        dur = re.fullmatch(r"PT(?:(\d+)M)?(?:(\d+)S)?", v.get("duration", "")) if v.get("duration") else None
        secs = (int(dur.group(1) or 0) * 60 + int(dur.group(2) or 0)) if dur else None
        x.append("    <video:video>")
        x.append(f"      <video:thumbnail_loc>{escape(v.get('thumbnailUrl', ''))}</video:thumbnail_loc>")
        x.append(f"      <video:title>{escape(v.get('name', ''))}</video:title>")
        x.append(f"      <video:description>{escape(v.get('description', ''))}</video:description>")
        x.append(f"      <video:content_loc>{escape(v['contentUrl'])}</video:content_loc>")
        if secs:
            x.append(f"      <video:duration>{secs}</video:duration>")
        x.append("    </video:video>")
    x.append("  </url>")
    return "\n".join(x)


def main():
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">']
    for rel, path, freq, prio in PAGES:
        html = (DOCS / rel).read_text(encoding="utf-8")
        out.append(entry(SITE + path, lastmod(rel), freq, prio, list(videos(html))))
    for f in sorted((DOCS / "blog").glob("*.html"), key=lambda p: p.name):
        if f.name == "index.html":
            continue
        rel = f"blog/{f.name}"
        out.append(entry(f"{SITE}/blog/{f.stem}", lastmod(rel), "yearly", "0.6"))
    out.append("</urlset>")
    (DOCS / "sitemap.xml").write_text("\n".join(out) + "\n", encoding="utf-8")
    print("sitemap.xml:", sum(1 for l in out if l.startswith("  <url>")), "pages,", sum(l.count("<video:video>") for l in out), "videos")


if __name__ == "__main__":
    main()
