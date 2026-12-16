// Vlume: the Visuals mixer as an app of its own (#/vlume). Fire clips, a column, layer opacity and
// blend, a beat effect, Tap tempo, what the main screen shows, screens and mapping, and MIDI learn.
const { showCard } = require("./_cards-bullets.cjs");
const btn = (h, re) => h.page.getByRole("button", { name: re }).filter({ visible: true }).first();

module.exports = {
  name: "addon-vlume",
  async setup(h) {
    await h.goto("/#/vlume", 'button:has-text("Beat 1 now")');
  },
  steps: [
    { caption: "Vlume: live visuals on the beat",
      say: "Vlume is Vifug's visuals mixer, as an app of its own. Clips and moving backgrounds in layers, effects on the beat, sent to the same screens as Vifug.",
      run: async (h) => { await h.glide(200, 160, 800); }, minHold: 5 },
    { caption: "1. Click a clip to play it on its layer.", say: "Click a clip to play it. It fades in over what was on that layer.",
      run: async (h) => { await h.click(btn(h, /^Play Aurora/), { after: 1.2 }); await h.click(btn(h, /^Play Plasma/), { after: 1.2 }); } },
    { caption: "2. Click a column's number to play the whole column.",
      say: "Click a column's number to play that column on every layer at once.",
      run: async (h) => { await h.click(h.page.getByRole("button", { name: /^Play column 2/ }).first(), { after: 1.2 }); } },
    { caption: "3. Each layer has opacity, a blend mode and a fade.",
      say: "Each layer has its own opacity, a blend mode such as Screen or Add, a fade time, and an autopilot that changes clip every few beats.",
      run: async (h) => {
        const head = h.page.locator("text=Layer 1").first();
        await h.glide(120, 640, 700);
        await head.scrollIntoViewIfNeeded().catch(() => {});
      }, minHold: 7 },
    { caption: "4. Add an effect to the whole mix. Beat makes it hit on every beat.",
      say: "Add an effect to the whole mix. With Beat on, zoom, flash and strobe hit on every beat.",
      run: async (h) => {
        const add = h.page.getByLabel("Add an effect").first();
        await h.click(add, { after: 0.3 }); await add.selectOption("zoom"); await h.sleep(1.5);
      }, minHold: 6 },
    { caption: "5. Tap along four times to set the tempo.", say: "Tap along four times to set the tempo, or type the beats a minute.",
      run: async (h) => {
        // Taps half a second apart (120 BPM): the pointer travels once, then taps in place.
        const b = await btn(h, /^Tap$/).boundingBox();
        await h.glide(b.x + b.width / 2, b.y + b.height / 2, 600);
        for (let i = 0; i < 4; i++) { await h.page.mouse.down(); await h.page.mouse.up(); await h.sleep(0.5); }
      }, minHold: 5 },
    { caption: "6. Follow the music listens for the kick drum.", say: "Or click Follow the music, and Vlume listens for the kick drum through the microphone.",
      run: async (h) => { await h.glide(820, 105, 800); }, minHold: 5 },
    { caption: "7. Choose what each screen shows.",
      say: "Choose what each screen shows: words only, visuals behind the words, words as a layer, or visuals only.",
      run: async (h) => {
        const s = h.page.getByLabel("What Main screen shows").first();
        await h.click(s, { after: 0.3 }); await s.selectOption("both"); await h.sleep(1.0);
      }, minHold: 6 },
    { caption: "8. Show on a screen: put the mix on a projector by itself.",
      say: "Show on a screen puts the main screen on a projector or monitor, so Vlume works on its own, even with Vifug's operator window closed. In a browser it opens the output, to drag onto the projector.",
      run: async (h) => {
        const b = btn(h, /^Open the output$|^Show on the projector$/);
        await b.scrollIntoViewIfNeeded().catch(() => {});
        const box = await b.boundingBox(); if (box) await h.glide(box.x + box.width / 2, box.y + box.height / 2, 800);
      }, minHold: 9 },
    { caption: "9. Screens and mapping: part of the picture, and corners.",
      say: "Screens and mapping gives a screen part of the picture, for an LED wall split over outputs, and lets you drag its corners to fit an angled screen.",
      run: async (h) => { await h.click(btn(h, /Screens and mapping/), { after: 1.5 }); await h.glide(640, 420, 900); }, minHold: 8 },
    { caption: "10. MIDI: choose an action, press Learn, touch the control.",
      say: "To use a MIDI controller, choose what a pad or fader should do, press Learn, then touch the control.",
      run: async (h) => {
        await h.click(btn(h, /Back to the mixer/), { after: 1.0 });
        const setup = btn(h, /^Set up|^Show \(/);
        await setup.scrollIntoViewIfNeeded().catch(() => {});
        await h.click(setup, { after: 1.0 });
      }, minHold: 7 },
    { caption: "Install Vlume on its own",
      say: "Install Vlume on its own from the Add-ons page: the Vlume installer on a computer, or Install app on a phone or tablet.",
      run: async (h) => { await showCard(h, { kicker: "Install it", title: "Vlume on its own", lines: [
        "Computer: download Vlume for Windows, Mac or Linux from Add-ons.",
        "Phone or tablet: open the Vlume address, then Install app or Add to Home Screen.",
        "Phones and tablets used as screens show the visuals too.",
        "Autopilot, Follow the music and MIDI keep going while any Vifug window is open."] }); }, minHold: 10 },
  ],
};
