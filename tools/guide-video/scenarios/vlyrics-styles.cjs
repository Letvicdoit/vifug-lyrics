// VLyrics styles: the five looks playing side by side, putting each on the screen, then making
// your own style in VTheme (motion, size, colour, capitals, small words, the outline behind).
const btn = (h, re) => h.page.getByRole("button", { name: re }).filter({ visible: true }).first();
const look = (h, name) => h.page.getByRole("radio", { name: new RegExp("^" + name + ":") }).first();
// For the recording only: the real projector page, big, over the top of the song's lines,
// so each style can be seen at size. Clicks go through it to the lines below.
const showScreen = (h) =>
  h.page.evaluate((base) => {
    if (document.getElementById("rec-screen")) return;
    const f = document.createElement("iframe");
    f.id = "rec-screen";
    f.src = base + "/#/projector";
    Object.assign(f.style, { position: "fixed", left: "296px", top: "66px", width: "636px", height: "358px", border: "2px solid #f59e0b", borderRadius: "10px", zIndex: 9999, background: "#000", pointerEvents: "none", boxShadow: "0 10px 40px rgba(0,0,0,.6)" });
    document.body.appendChild(f);
  }, h.BASE);
const hideScreen = (h) => h.page.evaluate(() => document.getElementById("rec-screen")?.remove());
const line = (h, n) => h.page.locator("ol button").nth(n);
const next = async (h, n, gap = 0.8) => {
  for (let i = 0; i < n; i++) await h.click(btn(h, /Tap \/ Next/), { after: gap });
};

module.exports = {
  name: "vlyrics-styles",
  async setup(h) {
    await h.goto("/#/vlyrics", 'input[aria-label="Find a song"]');
  },
  steps: [
    { caption: "VLyrics styles, and making your own",
      say: "VLyrics has five styles, and you can make your own. Here is each one, and then how to build a style of your own.",
      run: async (h) => {
        await h.type('input[aria-label="Find a song"]', "amazing", 60);
        await h.sleep(0.5);
        await h.click(h.page.getByRole("button", { name: "Amazing Grace!", exact: true }).first(), { after: 0.6 });
        const on = h.page.getByLabel("Play songs a few words at a time");
        if (!(await on.isChecked())) await h.click(on, { after: 0.4 });
      }, minHold: 6 },
    { caption: "1. Every style plays in its own small picture.",
      say: "Under Look on the main screen, every style is playing in its own small picture, so you can see it before you use it.",
      run: async (h) => { await showScreen(h); await h.glide(1270, 520, 900); await h.sleep(0.6); await h.glide(1340, 640, 700); }, minHold: 6 },
    { caption: "2. Bold: one or two words, very big.",
      say: "Click a style to put it on the main screen. Bold shows one or two words at a time, very big.",
      run: async (h) => {
        await h.click(look(h, "VLyrics Bold"), { after: 0.5 });
        await h.click(line(h, 4), { after: 1.0 });
        await next(h, 3);
      }, minHold: 6 },
    { caption: "3. Layers: small words, changing fonts, a giant outline behind.",
      say: "Layers puts the small words in spaced capitals, changes the font of the main word, and drifts a giant outline behind it.",
      run: async (h) => {
        await h.click(look(h, "VLyrics Layers"), { after: 0.5 });
        await h.click(line(h, 5), { after: 1.0 });
        await next(h, 3);
      }, minHold: 6 },
    { caption: "4. Build: the line builds up, word by word.",
      say: "Build stacks the line up as it is sung: the main words big, the small words small, on bright colour.",
      run: async (h) => {
        await h.click(look(h, "VLyrics Build"), { after: 0.5 });
        await h.click(line(h, 4), { after: 1.0 });
        await next(h, 3, 1.0);
      }, minHold: 7 },
    { caption: "5. Headline: the whole line, lighting up as it is sung.",
      say: "Headline shows the whole line in big letters. Each word lights up as it is sung, and the next line waits small below.",
      run: async (h) => {
        await h.click(look(h, "VLyrics Headline"), { after: 0.5 });
        await h.click(line(h, 6), { after: 1.0 });
        await next(h, 3, 1.0);
      }, minHold: 7 },
    { caption: "6. Minimal: one quiet word in the middle.",
      say: "Minimal is one quiet word in the middle, the line small at the top, and the part of the song in the corner.",
      run: async (h) => {
        await h.click(look(h, "VLyrics Minimal"), { after: 0.5 });
        await h.click(line(h, 7), { after: 1.0 });
        await next(h, 3, 1.0);
      }, minHold: 6 },
    { caption: "7. Click Make your own style.",
      say: "To build your own, click Make your own style. VTheme opens on Lyric looks.",
      run: async (h) => {
        await hideScreen(h);
        const make = btn(h, /Make your own style/);
        await make.scrollIntoViewIfNeeded();
        await h.click(make, { after: 0.3 });
        // In a browser VTheme opens in a tab of its own; carry on in this one.
        await h.page.goto(h.BASE + "/#/vtheme", { waitUntil: "domcontentloaded" });
        await h.page.waitForSelector('[role="tab"]'); await h.sleep(1.0);
      }, minHold: 5 },
    { caption: "8. Pick the style to start from, then Make your own.",
      say: "Pick the style to start from, then click Make your own. You get a copy to change, and the ready styles stay as they are.",
      run: async (h) => {
        await h.click(h.page.getByRole("button", { name: "VLyrics Build", exact: true }), { after: 0.8 });
        await h.click(btn(h, /^\+ Make your own/), { after: 1.4 });
      }, minHold: 6 },
    { caption: "9. Choose how the main word comes in.",
      say: "Under Make it your own, choose how the main word comes in: slide, wipe, rise, pop, zoom, drop, a soft fade, or no movement.",
      run: async (h) => {
        const m = h.page.getByLabel("How the main word comes in");
        await h.click(m, { after: 0.3 });
        await m.selectOption("drop"); await h.sleep(1.5);
      }, minHold: 7 },
    { caption: "10. Set its size and colour.",
      say: "Set the main word's size, and give it a colour of its own.",
      run: async (h) => {
        const s = h.page.getByLabel("Main word size");
        await h.click(s, { after: 0.2 });
        await s.fill("85"); await h.sleep(0.8);
        await h.page.getByLabel("Colour of the main word").fill("#ffd166"); await h.sleep(1.2);
      }, minHold: 6 },
    { caption: "11. Capitals or as written, small words, the outline behind.",
      say: "Keep the words as written or in capitals, show or hide the small words, and add the giant outline behind.",
      run: async (h) => {
        await h.click(h.page.getByLabel("Words as written, not in capitals"), { after: 1.2 });
        await h.click(h.page.getByLabel("Giant outline of the word behind"), { after: 1.6 });
      }, minHold: 7 },
    { caption: "12. It saves as you go, and shows up in VLyrics.",
      say: "It saves as you go. Font, text colour and background come from the look's theme, on the Themes tab. Your style shows up in VLyrics and Vifug straight away.",
      run: async (h) => {
        await h.page.goto(h.BASE + "/#/vlyrics", { waitUntil: "domcontentloaded" });
        await h.page.waitForSelector('input[aria-label="Find a song"]'); await h.sleep(1.0);
        const mine = h.page.getByRole("radio", { name: /^My VLyrics style:/ }).first();
        await mine.scrollIntoViewIfNeeded();
        await h.click(mine, { after: 1.0 });
      }, minHold: 8 },
  ],
};
