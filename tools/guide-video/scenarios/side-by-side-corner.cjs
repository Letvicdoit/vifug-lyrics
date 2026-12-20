// Side by side: the Corner style (Scripture full screen, camera in a corner that never
// covers it), pictures and videos from Media as a capture, and designing side by side in a
// theme (drag the camera to a corner; drag the video and the words anywhere; background picture).
// Needs a video called "Pastor camera" in the media library: the recording sandbox has no
// camera, so a photo of a preacher on stage, made into a short clip, stands in for one.
// Everything else is the real app.
const { installDesktopStub } = require("./_desktop-stub.cjs");
const { showCard, hideCard } = require("./_cards-bullets.cjs");

const btn = (h, re) => h.page.getByRole("button", { name: re }).filter({ visible: true }).first();
async function drag(h, loc, dx, dy, ms = 1100) {
  const b = await loc.boundingBox();
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await h.glide(x, y, 600);
  await h.page.mouse.down();
  await h.glide(x + dx, y + dy, ms);
  await h.sleep(0.2);
  await h.page.mouse.up();
  await h.sleep(0.5);
}
// Drag from a point inside the element (fractions of its width and height).
async function dragAt(h, loc, fx, fy, dx, dy, ms = 1100) {
  const b = await loc.boundingBox();
  const x = b.x + b.width * fx, y = b.y + b.height * fy;
  await h.glide(x, y, 600);
  await h.page.mouse.down();
  await h.glide(x + dx, y + dy, ms);
  await h.sleep(0.2);
  await h.page.mouse.up();
  await h.sleep(0.5);
}
async function dragHandle(h, loc, dx, dy) {
  const b = await loc.boundingBox();
  const x = b.x + b.width - 1, y = b.y + b.height - 1;
  await h.glide(x, y, 600);
  await h.page.mouse.down();
  await h.glide(x + dx, y + dy, 900);
  await h.page.mouse.up();
  await h.sleep(0.5);
}
// Bring the whole preview canvas into view (the designer scrolls at 720p).
async function showCanvas(h) {
  await h.page.locator('[aria-label^="Slide canvas"]').first().evaluate((el) => el.scrollIntoView({ block: "center" }));
  await h.sleep(0.3);
}
// The designer's sample buttons sit after a "Sample" label; other panels have buttons of the same name.
// Centre a control in its scroller first: at 720p the bottom edge of the
// designer sits under the window's footer, where a click would land on the footer.
// Scroll the element to the middle of its own scroll box, so sticky footers
// (the Settings "Done" bar) do not sit on top of it, then click it.
async function tap(h, loc, opts) {
  await loc.evaluate((el) => {
    let p = el.parentElement;
    while (p && !(p.scrollHeight > p.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
    if (!p) { el.scrollIntoView({ block: "center" }); return; }
    const r = el.getBoundingClientRect(), pr = p.getBoundingClientRect();
    p.scrollBy(0, r.top + r.height / 2 - (pr.top + pr.height / 2));
  });
  await h.sleep(0.3);
  const covered = await loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !(at && (at === el || el.contains(at)));
  });
  if (covered) await loc.click();
  else await h.click(loc, opts);
  if (covered && opts && opts.after) await h.sleep(opts.after);
}
const sample = (h, name) => h.page.locator(`xpath=//span[normalize-space()="Sample"]/following-sibling::button[normalize-space()="${name}"]`).first();
const canvas = (h) => h.page.getByRole("group", { name: /^Video\. Drag/ }).first();

module.exports = {
  name: "side-by-side-corner",
  async setup(h) {
    await installDesktopStub(h, "1.51.1");
    await h.goto("/");
  },
  steps: [
    { caption: "Side by side: a corner camera, and pictures from Media",
      say: "Here is what is new for side by side in Vifug. A corner camera that never covers the Scripture, pictures and videos from Media, and designing it all in your theme.",
      run: async (h) => { await h.glide(640, 300, 800); }, minHold: 5 },
    { caption: "1. Open the Media tab, then Capture.", say: "Open the Media tab, and click Capture.",
      run: async (h) => { await h.click(btn(h, /^Media/)); await h.click(btn(h, /^Capture$/), { after: 0.6 }); } },
    { caption: "2. Click Add capture.", say: "Click Add capture.",
      run: async (h) => { await h.click(btn(h, /Add capture/), { after: 1.0 }); } },
    { caption: "3. Open \"Picture or video from Media\" and choose one.",
      say: "Open Picture or video from Media. Any picture or video in your library now works like a camera. Choose one.",
      run: async (h) => {
        await h.click(btn(h, /Picture or video from Media/), { fx: 0.3, after: 0.7 });
        await h.click(h.page.getByRole("button", { name: /Pastor camera/ }).first(), { after: 1.0 });
      }, minHold: 6 },
    { caption: "4. Choose Side by side, then \"Custom for this capture\".",
      say: "Choose Side by side. Then click Custom for this capture, to set the look for this one.",
      run: async (h) => {
        await h.click(btn(h, /^Side by side/), { after: 0.8 });
        await h.click(btn(h, /^Custom for this capture/), { after: 0.8 });
      } },
    { caption: "5. Split, Clean card and Broadcast put the video beside the words.",
      say: "Split, Clean card and Broadcast put the video beside the words. Watch the preview change.",
      run: async (h) => {
        await h.click(btn(h, /^Split/), { after: 1.1 });
        await h.click(btn(h, /^Clean card/), { after: 1.1 });
        await h.click(btn(h, /^Broadcast/), { after: 1.1 });
      }, minHold: 6 },
    { caption: "6. Corner keeps the Scripture full screen, with the camera in a corner.",
      say: "The new Corner style keeps the Scripture full screen, and puts the camera in a corner.",
      run: async (h) => { await h.click(btn(h, /^Corner/), { after: 1.2 }); }, minHold: 5 },
    { caption: "7. Choose the corner and the shape. The words move aside.",
      say: "Choose the corner, and a shape: wide, square, circle or tall. The words move aside, so the camera never covers them.",
      run: async (h) => {
        await h.click(btn(h, /^Top left$/), { after: 1.0 });
        await h.click(btn(h, /^Circle$/), { after: 1.0 });
        await h.click(btn(h, /^Bottom right$/), { after: 1.0 });
      }, minHold: 8 },
    { caption: "8. Set the size, and a ring round it if you like.",
      say: "Set the size, and add a ring round it if you like.",
      run: async (h) => {
        const s = h.page.getByRole("slider").filter({ visible: true }).first();
        await s.scrollIntoViewIfNeeded();
        const b = await s.boundingBox();
        await h.click(s, { fx: 0.55, after: 0.8 });
        await h.click(h.page.getByRole("button", { name: "Colour #ffffff" }).filter({ visible: true }).first(), { after: 0.9 });
      }, minHold: 5 },
    { caption: "9. Click \"Add and cue to Preview\".",
      say: "Click Add and cue to Preview. It is kept in My captures, and goes into Preview.",
      run: async (h) => { await h.click(btn(h, /Add and cue to Preview/), { after: 1.2 }); } },
    { caption: "10. Press GO LIVE.", say: "When you are ready, press GO LIVE.",
      run: async (h) => { await h.click(btn(h, /GO LIVE/), { after: 1.2 }); await h.glide(1150, 160, 800); }, minHold: 4 },
    { caption: "11. To make it the look for every camera, open Vifug Studio.",
      say: "To make it the look for every camera, design it in your theme. Open Settings, then click Design in Vifug Studio.",
      run: async (h) => {
        await h.click(btn(h, /^Lyrics/), { after: 0.6 });
        await h.click(btn(h, /^Settings$/), { after: 1.0 });
        // Studio opens in a window of its own; the recording follows it in this one.
        h.page.context().once("page", (w) => w.close().catch(() => {}));
        await tap(h, btn(h, /Design in Vifug Studio/), { after: 0.6 });
        await h.goto("/#/studio", '[aria-label^="Slide canvas"]');
      } },
    { caption: "12. Under Layout, choose Side by side, and the Scripture sample.",
      say: "Under Layout, choose Side by side, and pick Scripture to see a verse.",
      run: async (h) => {
        await h.click(btn(h, /^Side by side/), { after: 0.8 });
        await tap(h, sample(h, "Scripture"), { after: 0.6 });
        await h.click(btn(h, /^Corner/), { after: 0.8 });
        await showCanvas(h);
      } },
    { caption: "13. Drag the camera anywhere. The words move round it.",
      say: "Now drag the camera anywhere you like, and pull its handle to resize it. The words always move round it, so it never covers them.",
      run: async (h) => {
        await drag(h, canvas(h), -420, 0);
        await drag(h, canvas(h), 0, -130);
        await drag(h, canvas(h), 0, -100);
        await dragHandle(h, canvas(h), 50, 25);
      }, minHold: 10 },
    { caption: "14. Add your logo, and a tag such as LIVE. Drag them anywhere.",
      say: "Add your logo, and a tag, such as Live, or the name of the service. Put each one in a corner, or drag it anywhere on the preview.",
      run: async (h) => {
        await tap(h, h.page.getByRole("button", { name: /^Logo/ }).filter({ visible: true }).first(), { after: 0.7 });
        const tagBox = h.page.getByLabel("Tag text").filter({ visible: true }).first();
        await tagBox.fill("");
        await h.type(tagBox, "Live", 90);
        await showCanvas(h);
        await h.sleep(0.4);
        await drag(h, h.page.getByRole("group", { name: /^Tag\./ }).first(), 0, 380, 1000);
      }, minHold: 9 },
    { caption: "15. Other styles: pick a background picture, drag the video and the words.",
      say: "In the other styles, you can pick a background picture, and drag the video and the words anywhere you like.",
      run: async (h) => {
        await h.click(btn(h, /^Clean card/), { after: 0.8 });
        await tap(h, h.page.locator('button[aria-label^="Background picture"]:has(img[src*="halftone"])').filter({ visible: true }).first(), { after: 0.8 });
        await showCanvas(h);
        // Swap them over without letting them overlap: shrink the video, put it top left,
        // then take the words by their lower right part (clear of the video) to the right half.
        const cv = await h.page.locator('[aria-label^="Slide canvas"]').first().boundingBox();
        const video = h.page.getByRole("group", { name: /^Video box/ }).first();
        const words = h.page.getByRole("group", { name: /^Words box/ }).first();
        let vb = await video.boundingBox();
        await dragHandle(h, video, -vb.width * 0.3, -vb.height * 0.3);
        vb = await video.boundingBox();
        await drag(h, video, cv.x + cv.width * 0.05 - vb.x, cv.y + cv.height * 0.08 - vb.y);
        const wb = await words.boundingBox();
        await dragAt(h, words, 0.85, 0.85, cv.x + cv.width * 0.5 - wb.x, cv.y + cv.height * 0.2 - wb.y);
      }, minHold: 10 },
    { caption: "16. \"Put them back\" returns to the style's own layout.",
      say: "Put them back returns them to the style's own layout.",
      run: async (h) => {
        await tap(h, btn(h, /^Put them back$/), { after: 0.8 });
        await showCanvas(h);
      } },
    { caption: "17. Lower third: drag the band anywhere, and add a logo and tag there too.",
      say: "The lower third is designed here too. Choose Lower third band, then drag the band to where you want it. It can have its own logo and tag as well.",
      run: async (h) => {
        await h.click(btn(h, /^Lower third/), { after: 0.8 });
        await tap(h, sample(h, "2 lines"), { after: 0.5 });
        await h.click(btn(h, /^Lower third band$/), { after: 0.8 });
        await showCanvas(h);
        await h.sleep(0.3);
        await drag(h, h.page.getByRole("group", { name: /^Lower third band/ }).first(), 0, -120, 1000);
      }, minHold: 10 },
    { caption: "18. Design for picks the screen: audience, stage display or another.",
      say: "And Design for, at the top, lets you design for the stage display, or another screen.",
      run: async (h) => {
        const s = btn(h, /^Stage display$/); const b = await s.boundingBox();
        await h.glide(b.x + b.width / 2, b.y + b.height / 2, 800);
      }, minHold: 5 },
    { caption: "Side by side, your way", say: "That is it. Every camera shown with this theme now follows the design you made.",
      run: async (h) => { await showCard(h, { kicker: "Good to know", title: "Side by side, your way", lines: [
        "Corner keeps the words full screen; the camera never covers them.",
        "Drag anything you add in the theme designer: camera, words, band, logo, tag.",
        "Pictures and videos from Media work like a camera, in any layout.",
        "Add your logo and a tag to any side-by-side style.",
        "Songs, Bible verses and presentation slides all show beside it.",
        "A capture can keep its own look: \"Use the theme's design\" takes it back."] }); }, minHold: 9 },
  ],
};
