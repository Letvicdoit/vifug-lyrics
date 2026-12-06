// One picture for the stage screen, the words for the congregation: every screen has its own picture.
const L = require("./_s4211.cjs");
const PICTURE = process.env.STAGE_PICTURE || "/tmp/stage-picture.png";
const AUDIENCE = { label: "THE AUDIENCE SCREEN (main)", src: "/#/projector" };
const STAGE = { label: "THE STAGE SCREEN (extra)", src: "/#/projector?screen=screen-2" };
const pair = (h, wait) => L.showPair(h, [AUDIENCE, STAGE], wait);
module.exports = {
  name: "different-screens",
  async setup(h) { await h.goto("/"); },
  steps: [
    { caption: "Different things on different screens",
      say: "Sometimes the people on the platform and the people in the seats need to see different things. The preacher needs a time reminder. The congregation needs the words. Vifug can do both at once, because every screen has its own picture. Here is how.",
      run: async (h) => { await h.sleep(1); }, minHold: 9 },
    { caption: "1. The main screen is the audience. Every other screen is an extra screen.",
      say: "One. The main screen is the one the congregation sees. Go live always means the main screen. Any other screen is an extra screen, and it only shows what you send to it.",
      run: async (h) => { await h.sleep(1); }, minHold: 8 },
    { caption: "2. Settings, Streaming & output, Extra screens: Add a screen.",
      say: "Two. Open Settings, then Streaming and output, and scroll to Extra screens. Press Add a screen.",
      run: async (h) => {
        await h.click(h.page.getByText("Settings", { exact: true }).first());
        await h.click(h.page.getByText("Streaming & output", { exact: true }).first());
        await h.sleep(1.0);
        await L.scrollTo(h, h.page.getByRole("button", { name: /Add a screen/ }), 380);
        await L.clickStable(h, h.page.getByRole("button", { name: /Add a screen/ }));
        await h.sleep(0.8);
      }, minHold: 7 },
    { caption: "3. Give it a name you will recognise: Stage screen.",
      say: "Three. Give it a name you will recognise. I will call it Stage screen. Renaming does not change its address.",
      run: async (h) => {
        const box = h.page.locator('input[value="Screen 2"]').first();
        await h.click(box);
        await h.page.keyboard.press("Control+A");
        await h.page.keyboard.type("Stage screen", { delay: 70 });
        await h.sleep(0.5);
      }, minHold: 6 },
    { caption: "4. Put it on a screen: Open window on a monitor, or Copy link for any other device.",
      say: "Four. Now put it on a real screen. On this computer, pick the monitor and press Open window. For a smart TV, a tablet or a phone, press Copy link and open that address on the device. A TV with the Vifug TV app shows the screen in its list. The picture on that device is the stage screen.",
      run: async (h) => { await h.sleep(1.5); }, minHold: 12 },
    { caption: "Here they are side by side. Both wait, black, until something is sent.",
      say: "Here are both screens side by side. The audience screen on the left, the stage screen on the right. Both stay black until something is sent to them.",
      run: async (h) => {
        await h.click(h.page.getByRole("button", { name: "Done", exact: true }));
        await pair(h, "");
      }, minHold: 8 },
    { caption: "5. Media tab: add the picture for the stage screen.",
      say: "Five. Open the Media tab and add the picture for the stage. Press Add media and choose your file. A reminder that says five minutes left is a good one.",
      run: async (h) => {
        await L.hideLive(h);
        await h.click(h.page.getByText("Media", { exact: true }).first());
        await h.sleep(0.8);
        h.page.once("filechooser", (fc) => fc.setFiles(PICTURE));
        await h.click(h.page.getByRole("button", { name: /Add media/ }));
        await h.sleep(2.0);
      }, minHold: 8 },
    { caption: "6. Click the picture. Under Send to a screen, press Send beside Stage screen.",
      say: "Six. Click the picture. In the panel beside it, under Send to a screen, press Send next to Stage screen.",
      run: async (h) => {
        await h.click(h.page.getByText("stage-picture.png").first());
        await h.sleep(1.0);
        await h.click(h.page.getByRole("button", { name: /Send .* to Stage screen/ }));
        await h.sleep(1.0);
      }, minHold: 8 },
    { caption: "Only the stage screen changed. The audience screen is untouched.",
      say: "Only the stage screen changed. The audience screen has not been touched.",
      run: async (h) => { await pair(h, ""); }, minHold: 7 },
    { caption: "7. Now put the song live. Go live is the audience screen.",
      say: "Seven. Now put a song live for the congregation. Search for it, open it, pick the verse, and press Go live. Go live only ever means the main screen.",
      run: async (h) => {
        await L.hideLive(h);
        await h.click(h.page.getByText("Lyrics", { exact: true }).first());
        await L.openSongLive(h, "amazing", "Amazing Grace!", "Amazing grace! how sweet the sound!");
      }, minHold: 9 },
    { caption: "The congregation has the words. The stage screen keeps its picture.",
      say: "The congregation has the words, and the stage screen keeps its picture. They no longer follow each other.",
      run: async (h) => { await pair(h, "Amazing grace"); }, minHold: 8 },
    { caption: "8. Press Next. The audience moves on. The stage screen stays put.",
      say: "Eight. Press Next. The words move on for the audience, and the stage screen stays exactly as it is.",
      run: async (h) => {
        await h.sleep(0.5);
        await h.page.keyboard.press("ArrowRight"); await h.sleep(1.8);
        await h.page.keyboard.press("ArrowRight"); await h.sleep(1.8);
      }, minHold: 8 },
    { caption: "9. Done with it? Media, the picture, press Clear beside Stage screen.",
      say: "Nine. When the preacher is finished with it, open the Media tab, click the picture again, and press Clear next to Stage screen. Only that screen empties. The words stay up for the congregation.",
      run: async (h) => {
        await L.hideLive(h);
        await h.click(h.page.getByText("Media", { exact: true }).first());
        await h.sleep(0.8);
        await h.click(h.page.getByText("stage-picture.png").first());
        await h.sleep(0.8);
        await h.click(h.page.getByRole("button", { name: /Clear Stage screen/ }));
        await h.sleep(1.0);
        await pair(h, "Amazing grace");
      }, minHold: 10 },
    { caption: "The same works for a video or a slide from the Presentations tab.",
      say: "The same works for a video, and for a slide from the Presentations tab. Each has a Send to a screen row. You can add as many extra screens as you need, one for the foyer, one for the overflow room, one for the stage.",
      run: async (h) => { await h.sleep(1); }, minHold: 9 },
    { caption: "Tip: the built-in Stage display is different. It follows the words, and shows the next slide, the clock and your notes.",
      say: "One last tip. Vifug also has a built-in Stage display. That one follows the song and shows the next slide, the clock and notes for the band. Use it when the stage should follow the words. Use an extra screen when the stage needs its own picture.",
      run: async (h) => { await h.sleep(1); }, minHold: 12 },
    { caption: "Every screen has its own picture.",
      say: "That is it. Every screen has its own picture, and you decide what each one shows.",
      run: async (h) => { await L.hideLive(h); await h.sleep(1); }, minHold: 5 },
  ],
};
