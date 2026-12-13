// Move an EasyWorship 6/7 song library into Vifug (Lyrics > Import > EasyWorship library).
// The two databases picked here are a small sample library built for the video
// (EW_DIR holds Songs.db and SongWords.db); the import itself is the real one.
const path = require("path");
const { installDesktopStub } = require("./_desktop-stub.cjs");
const { showCard, hideCard } = require("./_cards-bullets.cjs");
const EW_DIR = process.env.EW_DIR;
if (!EW_DIR) throw new Error("set EW_DIR to the folder with Songs.db and SongWords.db");
const btn = (h, re) => h.page.getByRole("button", { name: re });
let chooser = null;
module.exports = {
  name: "easyworship-import",
  async setup(h) { await installDesktopStub(h, "1.51.1"); await h.goto("/"); },
  steps: [
    { caption: "Move your songs from EasyWorship to Vifug", say: "Here is how to bring your whole EasyWorship song library into Vifug, in one go.",
      run: async (h) => { await h.glide(640, 300, 800); }, minHold: 4 },
    { caption: "It works with EasyWorship 6 and 7.", say: "This works with EasyWorship 6 and 7. Every song comes across with its title, authors, copyright and sections. Your EasyWorship library is not changed.",
      run: async (h) => { await showCard(h, { kicker: "Before you start", title: "What comes across", lines: [
        "Works with EasyWorship 6 and EasyWorship 7.",
        "Every song, with its title, authors, copyright and sections (Verse 1, Chorus...).",
        "The files are read on your computer. Nothing is uploaded.",
        "Your EasyWorship library is not changed or deleted."] }); }, minHold: 10 },
    { caption: "1. Find the two song files: Songs.db and SongWords.db.", say: "First, find the two files where EasyWorship keeps your songs: Songs dot d b, and Song Words dot d b. They are in EasyWorship's Databases, then Data, folder. If you can't find them, search your computer for Song Words dot d b.",
      run: async (h) => { await showCard(h, { kicker: "Step 1, on the EasyWorship computer", title: "Find Songs.db and SongWords.db", lines: [
        "EasyWorship keeps your songs in two files: Songs.db and SongWords.db.",
        "They are in EasyWorship's  Databases \\ Data  folder.",
        "Can't find it? Search the computer for SongWords.db, then open its folder.",
        "Close EasyWorship before you copy the files."] }); }, minHold: 14 },
    { caption: "2. Vifug on another computer? Copy both files across.", say: "If Vifug is on a different computer, copy both files across, on a USB stick for example, and keep them together in one folder.",
      run: async (h) => { await showCard(h, { kicker: "Step 2, only if Vifug is on another computer", title: "Copy both files across", lines: [
        "Copy Songs.db and SongWords.db to a USB stick, or send them to yourself.",
        "Put both in the same folder on the Vifug computer, for example on the Desktop.",
        "You need both files. One on its own is not enough."] }); }, minHold: 8 },
    { caption: "3. In Vifug, open the Lyrics tab and click Import.", say: "Now in Vifug, on the Lyrics tab, click Import, under the song list.",
      run: async (h) => { await hideCard(h); await h.sleep(0.3); await h.click(btn(h, /^Import$/).first(), { after: 0.8 }); } },
    { caption: "4. Click \"EasyWorship library\".", say: "Click EasyWorship library.",
      run: async (h) => {
        const wait = h.page.waitForEvent("filechooser");
        await h.click(btn(h, /EasyWorship library/).first());
        chooser = await wait;
      } },
    { caption: "5. Select both files together, then click Open.", say: "Go to the folder with the two files, and select both of them together. Click Songs dot d b, hold the Control key, or Command on a Mac, click Song Words dot d b, and then click Open.",
      run: async (h) => { await showCard(h, { kicker: "Step 5, in the window that opens", title: "Select both files at once", lines: [
        "Go to the folder with the two files.",
        "Click Songs.db.",
        "Hold Ctrl (Cmd on a Mac) and click SongWords.db.",
        "Click Open."] }); }, minHold: 11 },
    { caption: "Vifug brings the songs in and tells you how many.", say: "Vifug brings the songs in, and tells you how many came across. Songs that are already in your library are skipped, so running it twice never makes duplicates.",
      run: async (h) => {
        await hideCard(h);
        await chooser.setFiles([path.join(EW_DIR, "Songs.db"), path.join(EW_DIR, "SongWords.db")]);
        await h.page.getByText(/^Imported \d+ songs/).waitFor({ timeout: 20000 });
        const b = await h.page.getByText(/^Imported \d+ songs/).boundingBox();
        await h.glide(b.x + b.width - 20, b.y + b.height / 2, 800);
      }, minHold: 10 },
    { caption: "6. Close the window. Your songs are in the library.", say: "Close the window. Your songs are now in the library, ready to use.",
      run: async (h) => { await h.click(btn(h, "Cancel"), { after: 0.6 }); } },
    { caption: "Search for one and open it: the sections came across.", say: "Search for one, and open it. The verses came across as sections, just as they were in EasyWorship.",
      run: async (h) => {
        await h.type('input[placeholder^="Search library"]', "crown him", 70);
        await h.sleep(0.6);
        await h.click(h.page.getByText("Crown Him with Many Crowns").first(), { after: 1.0 });
      }, minHold: 7 },
    { caption: "7. Check the songs you use most.", say: "No import between programs is perfect, so read through the songs you use most, and fix anything odd in the song editor.",
      run: async (h) => { await h.glide(520, 300, 900); await h.sleep(0.5); await h.glide(520, 520, 1200); }, minHold: 7 },
    { caption: "Good to know", say: "Good to know. Only songs come across, not themes or backgrounds. EasyWorship 2009 libraries and dot e w s x schedule files can't be read yet: for those, paste the lyrics in, or import them as text or Word files.",
      run: async (h) => { await showCard(h, { kicker: "Good to know", title: "Moving from EasyWorship", lines: [
        "Only songs come across. Set up your look in Settings, and add pictures and videos in the Media tab.",
        "Running the import again is safe: songs already in Vifug are skipped.",
        "EasyWorship 2009 libraries and .ewsx schedule files can't be read yet.",
        "For those, paste the lyrics in, or use \"Choose files\" for .txt and Word files."] }); }, minHold: 14 },
  ],
};
