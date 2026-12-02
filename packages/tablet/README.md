# Vifug for tablets (Android and iOS)

A small native app for Android and iPad tablets. It opens a Vifug server full screen,
keeps the screen awake, and can use the tablet's camera and microphone. It is not a
second copy of Vifug: the songs, Bible and media stay on the Vifug that it connects to.

On first launch it asks two things:

1. **Which Vifug?** Your own computer on the same Wi-Fi (type the *Remote address* from
   Vifug's Settings, Streaming & output, for example `192.168.1.20:4200`), or Vifug online
   (`app.vifug.com`).
2. **What should this tablet be?** The operator screen, the remote, the stage display or
   the projector output.

It reopens that choice every time. Inside Vifug, **Settings, About, Change server or
screen** comes back to the start page.

## Getting the files

Run the **Build Tablet Apps** workflow (Actions tab, Run workflow). It produces:

| File | What it is |
| --- | --- |
| `Vifug-tablet-<version>-android.apk` | Installs on an Android tablet as it is (allow "install unknown apps"). Debug-signed, so it is for installing directly, not for the Play Store. |
| `Vifug-tablet-<version>-ios-unsigned.ipa` | An iPad app with no signature. It cannot be installed until it is signed, see below. |
| `Vifug-tablet-<version>-ios-simulator.zip` | A build for the Xcode iOS Simulator. |

Tick **release** to publish them as a GitHub Release named `tablet-v<version>`.

### Installing on an iPad

Apple only runs signed apps. Pick one:

- **Free:** open the unsigned `.ipa` in Sideloadly or AltStore and sign in with your own Apple ID.
  It works for 7 days, then has to be re-signed.
- **Paid ($99 a year, Apple Developer Program):** open `ios/App/App.xcodeproj` in Xcode on a Mac,
  choose your team under Signing & Capabilities, change the bundle id from `com.vifug.tablet` if
  it is taken, and archive. From there it goes to TestFlight or the App Store.

### Android release for the Play Store

The workflow builds a debug APK. For the Play Store, create a release keystore, add a
`signingConfigs.release` block to `android/app/build.gradle`, and build `bundleRelease`.

## Working on it

```sh
cd packages/tablet
bun install
node node_modules/@capacitor/cli/bin/capacitor sync   # needs Node 24 or newer
```

- `www/index.html` is the start page. Everything after it is the Vifug web app, loaded from
  the server the person chose.
- `capacitor.config.json` adds `VifugTablet/1.0` to the user agent. The web app uses that to
  show the **Change server or screen** button (`packages/web/src/web/lib/tablet-shell.ts`).
- `assets/` holds the icon and splash sources. `bun run assets` regenerates every size.
- Only Android Studio and Xcode can run it on a device or emulator; there is no desktop preview.

Plain `http` addresses are allowed on purpose: a Vifug computer on your Wi-Fi has no certificate.
