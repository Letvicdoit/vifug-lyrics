// VTheme: Vifug Studio as an app of its own (#/vtheme): themes, lyric looks, songs, save and open files.
const { showCard } = require("./_cards-bullets.cjs");
const tab = (h, name) => h.page.getByRole("tab", { name }).first();

module.exports = {
  name: "addon-vtheme",
  async setup(h) {
    await h.goto("/#/vtheme", '[role="tab"]');
  },
  steps: [
    { caption: "VTheme: design themes and looks",
      say: "VTheme is Vifug Studio as an app of its own: where themes, lyric looks and songs with their own look are designed.",
      run: async (h) => { await h.glide(300, 60, 800); }, minHold: 5 },
    { caption: "1. Themes: the text box, fonts, colours and layers.",
      say: "Themes sets the text box, fonts, colours, layers and the lower third, on a canvas that looks like your screen.",
      run: async (h) => { await h.click(tab(h, /Themes/), { after: 1.2 }); await h.glide(640, 400, 900); }, minHold: 6 },
    { caption: "2. Lyric looks: how VLyrics plays a song.",
      say: "Lyric looks is where VLyrics styles are made. Five come ready: Bold, Layers, Build, Headline and Minimal.",
      run: async (h) => {
        await h.click(tab(h, /Lyric looks/), { after: 1.0 });
        for (const n of ["VLyrics Build", "VLyrics Headline", "VLyrics Minimal"]) {
          await h.click(h.page.getByRole("button", { name: n, exact: true }), { after: 1.6 });
        }
      }, minHold: 7 },
    { caption: "3. Make it your own: motion, size, colour and more.",
      say: "Make your own copies the style you are on. Then choose how the main word comes in, its size and colour, capitals, the small words and a giant outline behind.",
      run: async (h) => {
        await h.click(h.page.getByRole("button", { name: /^\+ Make your own/ }), { after: 1.4 });
        const m = h.page.getByLabel("How the main word comes in");
        await h.click(m, { after: 0.3 }); await m.selectOption("zoom"); await h.sleep(1.2);
        await h.page.getByLabel("Main word size").fill("90"); await h.sleep(0.8);
        await h.click(h.page.getByLabel("Giant outline of the word behind"), { after: 1.4 });
      }, minHold: 8 },
    { caption: "4. Songs: write a song and give it its own look.",
      say: "Songs is for writing a song and giving it a look of its own.",
      run: async (h) => { await h.click(tab(h, /Songs/), { after: 1.4 }); }, minHold: 5 },
    { caption: "5. Everything saves into Vifug's library as you go.",
      say: "Everything saves into Vifug's library as you go, so it is in Vifug and VLyrics straight away.",
      run: async (h) => { await h.click(tab(h, /Themes/), { after: 0.8 }); }, minHold: 5 },
    { caption: "6. Save to file and Open file carry designs between computers.",
      say: "Save to file makes a .vtheme or .vsong file, pictures included. Open file, or drop a file on the window, brings one in.",
      run: async (h) => { await h.glide(1100, 30, 900); await h.sleep(0.6); await h.glide(1180, 30, 600); }, minHold: 7 },
    { caption: "Install VTheme on its own",
      say: "Install VTheme on its own from the Add-ons page, on a computer or as an app on a tablet.",
      run: async (h) => { await showCard(h, { kicker: "Install it", title: "VTheme on its own", lines: [
        "Computer: download VTheme for Windows, Mac or Linux from Add-ons.",
        "Inside Vifug it is still Studio: Add-ons, or Ctrl/Cmd+Shift+D.",
        "Tablet: open the VTheme address, then Install app or Add to Home Screen.",
        ".vtheme and .vsong files open in Vifug on any computer."] }); }, minHold: 10 },
  ],
};
