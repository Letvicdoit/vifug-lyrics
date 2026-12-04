# Vifug TV (Android TV)

An app for an Android TV (and Google TV, Fire TV with sideloading, Chromecast with Google TV, Android TV boxes) that shows the **live screen of the Vifug on your laptop, full screen**. The laptop keeps running the service; the TV is one more screen for it.

## Using it

1. On the laptop open Vifug. On the TV open **Vifug TV**.
2. The TV lists the Vifugs it finds on the network. Pick one with the remote: **Live screen** (what the room sees) or **Stage display** (current and next slide).
3. It remembers the choice and opens it straight away next time. **Back** or **Menu** returns to the list.

If the TV finds nothing, choose **Type an address** and enter what Vifug shows under Settings, Streaming & output (for example `192.168.1.20:7373`).

## From the TV's Input button

Version 1.1 also registers Vifug TV as a **TV input** (`VifugInputService`, with `SetupActivity` adding one channel, "Vifug live screen"). On a TV that lists app inputs, pressing Input or Source then offers **Vifug TV** beside HDMI 1 and HDMI 2, and choosing it fills the screen with the same list and player as the app. The picture is a web page, not video, so it is drawn in the input's overlay view. Whether a TV lists app inputs is up to the TV: many only list their physical ports, and some show it only under Live Channels. Typing an address needs a keyboard, so it is offered from the apps list only.

## No internet needed

The TV and the laptop only have to be on the **same network**. There is no cloud in between: the TV finds the laptop by a small broadcast the laptop sends on the network, and then opens the laptop's own live page. A router that is not connected to the internet is fine. With no router at all, turn on the laptop's mobile hotspot (Windows: Settings, Network, Mobile hotspot) and join the TV to it.

When there is internet, the app also checks quietly for a newer version and says so on the list screen. With none, it says nothing.

The laptop's firewall must allow Vifug (Vifug, Settings, Streaming & output has a button for it), or the TV cannot reach it.

## Installing it

An Android TV app does not come from a store here; install the file:

1. Download `Vifug-TV-<version>.apk` from the **tv-v...** release on GitHub (Releases page).
2. Put it on the TV: copy it to a USB stick and open it with a file manager app on the TV, or use the free **Downloader** app on the TV and type the file's web address.
3. Allow "Install unknown apps" for that app when the TV asks.

Later versions install over the old one and keep the choice.

### The signing key

Android installs an update over an installed app only when both files are signed with the same key, so every build is signed with `vifug-tv.keystore`. The key and its password are committed to this public repository **on purpose**: the app is installed from a file, not a store. The cost is that anyone could build a file that installs over Vifug TV on a TV whose owner chooses to install it. Do not reuse this key for anything else.

`versionCode` and `versionName` come from `version.txt` (1.2.3 becomes 10203): raise it for every release.

## How it works

- `TvController` is the whole screen (list and player) as one View; `MainActivity` and `VifugInputService` both host it.
- `Discovery` listens on UDP port 47890 for the packet the desktop app broadcasts every two seconds (`packages/desktop/electron/beacon.ts`), the same one the Vifug Receiver for computers uses.
- The player is a WebView on `http://<laptop>:<port>/#/projector` (or `#/stage`). That page draws the slides itself from the laptop, so it is sharp at the TV's resolution and sound from video backgrounds plays.
- Android TV may be an old version of Android with an old web view; it needs a reasonably current Android System WebView.

## Build

```
cd packages/tv
./gradlew testDebugUnitTest assembleRelease
```

Needs a JDK 17 or newer and the Android SDK. The `Build Vifug TV` workflow does this on GitHub and, with **release** ticked, publishes the `tv-v<version>` release.

## What has and has not been tested

Tested: the broadcast parsing (against what the real desktop app sends), typed-address handling and the update check's version logic, as unit tests. **Not tested:** the app on a TV or an emulator (the screens, the remote control, the WebView and the live page on a real network). The build in CI proves it compiles.
