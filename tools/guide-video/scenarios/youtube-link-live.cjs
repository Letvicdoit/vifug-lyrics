// Show a live YouTube service full screen from a link (Media > Capture > Choose source).
// The recording sandbox cannot reach YouTube, so the YouTube player is replaced by a plain
// "live service" stand-in picture; everything else is the real app.
const { installDesktopStub } = require("./_desktop-stub.cjs");
const { showCard, hideCard } = require("./_cards-bullets.cjs");
const LINK = "https://www.youtube.com/watch?v=Kx7Sunday01";
const STANDIN = `<!doctype html><html><body style="margin:0;background:#000;overflow:hidden;font-family:system-ui,sans-serif">
<style>@keyframes d{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}</style><div style="position:fixed;inset:0;background:radial-gradient(circle at 25% 20%,rgba(255,196,120,.55),transparent 45%),radial-gradient(circle at 78% 25%,rgba(140,120,255,.5),transparent 45%),linear-gradient(120deg,#1b1030,#3a1d4a,#12324a,#1b1030);background-size:200% 200%;animation:d 9s ease-in-out infinite"></div><div style="position:fixed;left:0;right:0;bottom:0;height:38%;background:linear-gradient(transparent,#000c)"></div>
<div style="position:fixed;left:6%;bottom:12%;color:#fff">
 <div style="display:inline-flex;align-items:center;gap:.5em;background:#d92d20;border-radius:6px;padding:.25em .7em;font-weight:700;font-size:min(4vw,22px)"><span style="width:.6em;height:.6em;border-radius:50%;background:#fff"></span>LIVE</div>
 <div style="font-weight:700;font-size:min(8vw,56px);margin-top:.3em;text-shadow:0 2px 12px #000">Sunday Service</div>
 <div style="font-size:min(4vw,24px);opacity:.9;text-shadow:0 2px 8px #000">Example stream</div>
</div></body></html>`;
const btn = (h, re) => h.page.getByRole("button", { name: re });
module.exports = {
  name: "youtube-link-live",
  async setup(h) {
    await h.page.context().route(/youtube-nocookie\.com\/embed/, (r) => r.fulfill({ contentType: "text/html", body: STANDIN }));
    await installDesktopStub(h, "1.51.1");
    await h.goto("/");
  },
  steps: [
    { caption: "Show a YouTube live service on your screen", say: "Here is how to show a live service from YouTube on your screen in Vifug, straight from its link.",
      run: async (h) => { await h.glide(640, 300, 800); }, minHold: 4 },
    { caption: "1. Copy the link of the live video from YouTube.", say: "First, open the live service on YouTube, and copy the address from the browser bar. It has watch, question mark, v, equals, or slash live, in it. A channel page with an at-sign name will not work, so open the live video itself.",
      run: async (h) => { await showCard(h, { kicker: "Step 1, in your web browser", title: "Copy the link from YouTube", lines: [
        "Open the live service (or any video) on YouTube.",
        "Copy the address from the browser bar. It has watch?v= or /live/ in it.",
        "A channel page (youtube.com/@name) will not work: open the live video itself.",
        "Vimeo links and most web pages work too."] }); }, minHold: 12 },
    { caption: "2. In Vifug, open the Media tab.", say: "Now in Vifug, open the Media tab.",
      run: async (h) => { await hideCard(h); await h.sleep(0.3); await h.click(btn(h, /^Media/).first()); } },
    { caption: "3. Click Capture.", say: "Click Capture.",
      run: async (h) => { await h.click(btn(h, /^Capture$/).first()); } },
    { caption: "4. Click Choose source.", say: "Then click Choose source.",
      run: async (h) => { await h.click(btn(h, /Choose source/).first(), { after: 0.9 }); } },
    { caption: "5. Pick a layout. Full screen shows the video only.", say: "Pick a layout. Full screen shows the video only. Lyrics over video puts your words on top, and Side by side puts the video beside the words.",
      run: async (h) => {
        await h.glide(480, 180, 700); await h.sleep(0.6); await h.glide(640, 180, 600); await h.sleep(0.6);
        await h.click(btn(h, /^Full screen/).first());
      }, minHold: 8 },
    { caption: "6. Open \"Web page or YouTube service from a link\".", say: "Open the box called Web page or YouTube service from a link.",
      run: async (h) => { await h.click(btn(h, /Web page or YouTube service/).first(), { fx: 0.85, after: 0.8 }); } },
    { caption: "7. Paste the link. Give it a name if you like.", say: "Paste the link into the first box. You can give it a name, such as Sunday service, so it is easy to find next week.",
      run: async (h) => {
        await h.page.evaluate((t) => navigator.clipboard.writeText(t), LINK);
        await h.click(h.page.getByLabel("Web page or video link"));
        await h.press("Control+V", 0.8);
        await h.type(h.page.getByLabel("Name for this link"), "Sunday service", 70);
      }, minHold: 7 },
    { caption: "Tick \"Start muted\" if the sound should start off.", say: "If you want the sound to start off, tick Start muted.",
      run: async (h) => { await h.glide(...await (async () => { const b = await h.page.getByText("Start muted", { exact: true }).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; })(), 700); } },
    { caption: "8. Click \"Add and use\". You see how it will look on air.", say: "Click Add and use. The link is saved, and Vifug shows how it will look on air. Nothing goes to the screen yet.",
      run: async (h) => {
        await h.click(btn(h, "Add and use"), { after: 0.8 });
        await h.page.getByRole("button", { name: "Cue to Preview" }).scrollIntoViewIfNeeded(); await h.sleep(0.4);
      }, minHold: 7 },
    { caption: "9. Click \"Cue to Preview\".", say: "Click Cue to Preview. It goes into the Preview panel, so you can check it first.",
      run: async (h) => { await h.click(btn(h, "Cue to Preview"), { after: 1.0 }); }, minHold: 5 },
    { caption: "10. Press GO LIVE. The service fills the screen.", say: "When you are ready, press GO LIVE. The service fills the screen, and it starts by itself.",
      run: async (h) => { await h.click(btn(h, /GO LIVE/).first(), { after: 1.2 }); await h.glide(1150, 160, 900); }, minHold: 6 },
    { caption: "11. To take it off the screen, click Stop capture.", say: "To take it off the screen, click Stop capture here, or Stop on the Live picture.",
      run: async (h) => { const b = await btn(h, /Stop capture/).first().boundingBox(); await h.glide(b.x + b.width / 2, b.y + b.height / 2, 800); }, minHold: 5 },
    { caption: "Next week, the saved link is one click away.", say: "Next week, open Choose source again, and your saved link is waiting, one click away. Remember, this needs an internet connection.",
      run: async (h) => { await showCard(h, { kicker: "Good to know", title: "Showing a YouTube service", lines: [
        "Saved links are listed under \"Web page or YouTube service from a link\".",
        "It needs an internet connection.",
        "If the video's owner has switched embedding off, YouTube says so on the screen and it will not play.",
        "Lyrics over video works with a link; colour looks and chroma key do not."] }); }, minHold: 10 },
  ],
};
