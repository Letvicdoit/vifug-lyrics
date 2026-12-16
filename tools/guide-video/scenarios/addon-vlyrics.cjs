// VLyrics as an app of its own: the Add-ons dialog, then the VLyrics app (#/vlyrics):
// pick a song, switch VLyrics on, choose a look, put a line on the screens, tap through it,
// and Tempo. Installing it is shown on a card (the recording is a browser, not an installer).
const { showCard, hideCard } = require("./_cards-bullets.cjs");
const btn = (h, re) => h.page.getByRole("button", { name: re }).filter({ visible: true }).first();

module.exports = {
  name: "addon-vlyrics",
  async setup(h) {
    await h.goto("/");
  },
  steps: [
    { caption: "VLyrics: songs a few words at a time, as an app of its own",
      say: "VLyrics plays a song a few words at a time, like a lyric video. It is part of Vifug, and it also works as an app of its own.",
      run: async (h) => { await h.glide(900, 200, 800); }, minHold: 4 },
    { caption: "1. Click Add-ons in the top bar.", say: "Click Add-ons in the top bar.",
      run: async (h) => { await h.click(btn(h, /^Add-ons$/), { after: 0.9 }); } },
    { caption: "2. Each add-on opens, installs or downloads from here.",
      say: "Each add-on can be opened from here, installed on a phone or tablet, or downloaded for your computer.",
      run: async (h) => { await h.glide(400, 560, 900); await h.sleep(0.6); await h.glide(560, 640, 700); }, minHold: 5 },
    { caption: "3. Click Open VLyrics.", say: "Click Open VLyrics.",
      run: async (h) => {
        await h.click(btn(h, /^Open VLyrics$/), { after: 0.2 });
        // In a browser it opens in a tab of its own; carry on in this one.
        await h.page.goto(h.BASE + "/#/vlyrics", { waitUntil: "domcontentloaded" });
        await h.page.waitForSelector('input[aria-label="Find a song"]'); await h.sleep(0.8);
      } },
    { caption: "4. Find a song and click it.", say: "Find a song, and click it. Its lines appear in the middle.",
      run: async (h) => {
        await h.type('input[aria-label="Find a song"]', "amazing", 70);
        await h.sleep(0.6);
        await h.click(h.page.getByRole("button", { name: "Amazing Grace!", exact: true }).first(), { after: 1.0 });
      } },
    { caption: "5. Switch on \"Play songs a few words at a time\".",
      say: "Switch on Play songs a few words at a time.",
      run: async (h) => { await h.click(h.page.getByLabel("Play songs a few words at a time"), { after: 0.6 }); } },
    { caption: "6. Choose a VLyrics look for the main screen.",
      say: "Choose a VLyrics look for the main screen. Screens without one keep showing whole lines.",
      run: async (h) => {
        const sel = h.page.getByLabel("VLyrics look on the main screen");
        await h.click(sel, { after: 0.3 });
        await sel.selectOption({ label: "VLyrics Bold" }); await h.sleep(0.8);
      }, minHold: 5 },
    { caption: "7. Click a line to put it on the screens.", say: "Click a line to put it on the screens.",
      run: async (h) => { await h.click(h.page.locator("ol button").first(), { after: 1.2 }); } },
    { caption: "8. Tap Next, or the space bar, on each word.",
      say: "Tap Next, or press the space bar, to move on a few words at a time. At the end of a line it goes to the next one.",
      run: async (h) => {
        for (let i = 0; i < 4; i++) { await h.click(btn(h, /Tap \/ Next/), { after: 0.9 }); }
        await h.press("Space", 1.0); await h.press("Space", 1.0);
      }, minHold: 9 },
    { caption: "9. Back goes back a piece. B blanks, Esc clears.",
      say: "Back goes back a piece. B blanks the screens, and Escape clears them.",
      run: async (h) => { await h.click(btn(h, /^Back$/), { after: 0.9 }); }, minHold: 4 },
    { caption: "10. Or choose Tempo, and set the beats.",
      say: "Or choose Tempo, set the beats a minute and the beats for each piece, and the words move on by themselves.",
      run: async (h) => {
        await h.click(h.page.getByRole("radio", { name: "Tempo" }), { after: 0.6 });
        await h.sleep(4);
        await h.click(h.page.getByRole("radio", { name: "I tap" }), { after: 0.4 });
      }, minHold: 7 },
    { caption: "Install VLyrics on its own",
      say: "To install VLyrics on its own: on a computer, download the VLyrics installer from the Add-ons page. On a phone or tablet, open the VLyrics address and choose Install app, or Add to Home Screen.",
      run: async (h) => { await showCard(h, { kicker: "Install it", title: "VLyrics on its own", lines: [
        "Computer: download VLyrics for Windows, Mac or Linux from Add-ons.",
        "With Vifug open, VLyrics opens inside it. With Vifug closed, it runs Vifug's server itself.",
        "Phone or tablet: open the VLyrics address, then Install app or Add to Home Screen.",
        "Same songs, looks and screens as Vifug, always."] }); }, minHold: 11 },
  ],
};
