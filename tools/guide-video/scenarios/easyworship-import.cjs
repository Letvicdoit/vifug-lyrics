// Move an EasyWorship 6/7 song library into Vifug: Lyrics > Import > From EasyWorship.
// The desktop app looks for EasyWorship's library on the computer by itself. The recording
// runs the web build, so the desktop search is stood in for: it "finds" one library, a small
// sample built for the video (EW_DIR holds its Songs.db and SongWords.db). Reading the
// library and importing every song is the app's real code.
const fs = require("fs");
const path = require("path");
const { installDesktopStub } = require("./_desktop-stub.cjs");
const { showCard, hideCard } = require("./_cards-bullets.cjs");
const EW_DIR = process.env.EW_DIR;
if (!EW_DIR) throw new Error("set EW_DIR to the folder with Songs.db and SongWords.db");
const btn = (h, re) => h.page.getByRole("button", { name: re });
module.exports = {
  name: "easyworship-import",
  async setup(h) {
    await installDesktopStub(h, "1.51.1");
    const songs = [...fs.readFileSync(path.join(EW_DIR, "Songs.db"))];
    const words = [...fs.readFileSync(path.join(EW_DIR, "SongWords.db"))];
    await h.page.addInitScript(({ songs, words }) => {
      const lib = { dir: "C:\\Users\\Public\\Documents\\Softouch\\EasyWorship\\Default\\v6.1\\Databases\\Data", profile: "Default", modified: Date.now(), size: words.length };
      const add = () => {
        if (!window.electronAPI) return setTimeout(add, 0);
        window.electronAPI.findEasyWorship = () => new Promise((r) => setTimeout(() => r([lib]), 1800));
        window.electronAPI.readEasyWorship = () => Promise.resolve({ songs: new Uint8Array(songs), words: new Uint8Array(words) });
      };
      add();
    }, { songs, words });
    await h.goto("/");
  },
  steps: [
    { caption: "Move your songs from EasyWorship to Vifug", say: "Here is how to bring your whole EasyWorship song library into Vifug, in one go.",
      run: async (h) => { await h.glide(640, 300, 800); }, minHold: 4 },
    { caption: "It works with EasyWorship 6 and 7.", say: "This works with EasyWorship 6 and 7. Every song comes across with its title, authors, copyright and sections, all at once. Your EasyWorship library is not changed.",
      run: async (h) => { await showCard(h, { kicker: "Before you start", title: "What comes across", lines: [
        "Works with EasyWorship 6 and EasyWorship 7.",
        "Every song, with its title, authors, copyright and sections (Verse 1, Chorus...).",
        "The whole library in one go. There is no song-by-song step.",
        "Your EasyWorship library is not changed or deleted."] }); }, minHold: 10 },
    { caption: "1. On the Lyrics tab, click Import.", say: "In Vifug, on the Lyrics tab, click Import, under the song list.",
      run: async (h) => { await hideCard(h); await h.sleep(0.3); await h.click(btn(h, /^Import$/).first(), { after: 0.8 }); } },
    { caption: "2. Click \"From EasyWorship\".", say: "Click From EasyWorship. Vifug looks for EasyWorship on this computer by itself.",
      run: async (h) => { await h.click(btn(h, /From EasyWorship/).first(), { after: 0.3 }); }, minHold: 5 },
    { caption: "Every song comes across at once.", say: "It finds the song library and brings every song in, all at once. Songs that are already in your library are skipped, so doing it twice never makes duplicates.",
      run: async (h) => {
        await h.page.getByText(/^Imported \d+ songs/).waitFor({ timeout: 20000 });
        const b = await h.page.getByText(/^Imported \d+ songs/).boundingBox();
        await h.glide(b.x + b.width - 20, b.y + b.height / 2, 800);
      }, minHold: 10 },
    { caption: "3. Click \"Done, show my songs\".", say: "Click Done, show my songs. They are in the Lyrics list now, ready to use.",
      run: async (h) => { await h.click(btn(h, /Done, show my songs/), { after: 0.6 }); } },
    { caption: "Open one: the sections came across.", say: "Search for one, and open it. The verses came across as sections, just as they were in EasyWorship.",
      run: async (h) => {
        await h.type('input[placeholder^="Search library"]', "crown him", 70);
        await h.sleep(0.6);
        await h.click(h.page.getByText("Crown Him with Many Crowns").first(), { after: 1.0 });
      }, minHold: 7 },
    { caption: "More than one library? Vifug asks which one.", say: "If the computer has more than one EasyWorship library, Vifug lists them, newest first, and you pick one. If it cannot find EasyWorship, or you are using Vifug in a browser, choose the EasyWorship folder once, and Vifug finds the library inside it.",
      run: async (h) => { await showCard(h, { kicker: "If Vifug needs a hand", title: "When it is not found straight away", lines: [
        "Several libraries (one per EasyWorship profile): pick one from the list. The most recently used is first.",
        "Not found, or Vifug in a browser: click \"Choose the EasyWorship folder\".",
        "Pick the EasyWorship folder, or the Softouch folder above it. Vifug finds the library inside.",
        "Vifug on another computer? Copy the whole EasyWorship folder across first."] }); }, minHold: 15 },
    { caption: "Good to know", say: "Good to know. Only songs come across, not themes or backgrounds. EasyWorship 2009 libraries and dot e w s x schedule files can't be read yet: for those, paste the lyrics in, or import them as text or Word files.",
      run: async (h) => { await showCard(h, { kicker: "Good to know", title: "Moving from EasyWorship", lines: [
        "Only songs come across. Set up your look in Settings, and add pictures and videos in the Media tab.",
        "Doing the import again is safe: songs already in Vifug are skipped.",
        "EasyWorship 2009 libraries and .ewsx schedule files can't be read yet.",
        "For those, paste the lyrics in, or use \"From files\" for text and Word files."] }); }, minHold: 14 },
  ],
};
