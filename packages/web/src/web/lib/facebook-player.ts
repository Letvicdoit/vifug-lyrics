/**
 * Facebook's own embeddable video player, driven through Facebook's SDK.
 *
 * A Facebook video or live link shown from a plain plugin frame waits for a
 * click on Play and starts muted, which no one can give a projector. Facebook's
 * SDK player can be told to play, unmute and set its volume, so a live service
 * starts by itself with its sound, and follows the mixer's Media slider and
 * mute like YouTube does. The sound still plays straight from Facebook's
 * player to the speakers: nothing here touches it.
 */

export type FacebookPlayer = {
  play(): void;
  pause(): void;
  mute(): void;
  unmute(): void;
  setVolume(v: number): void;
};

type FBGlobal = {
  init(o: { xfbml: boolean; version: string }): void;
  XFBML: { parse(el?: Element): void };
  Event: {
    subscribe(name: string, cb: (msg: { type: string; id: string; instance: FacebookPlayer }) => void): void;
    unsubscribe(name: string, cb: (msg: { type: string; id: string; instance: FacebookPlayer }) => void): void;
  };
};

declare global {
  interface Window {
    FB?: FBGlobal;
    fbAsyncInit?: () => void;
  }
}

let loading: Promise<FBGlobal> | null = null;

/** Loads Facebook's SDK once; rejects if it does not arrive (offline, blocked). */
export function loadFacebookSdk(timeoutMs = 12000): Promise<FBGlobal> {
  if (window.FB) return Promise.resolve(window.FB);
  if (loading) return loading;
  loading = new Promise<FBGlobal>((resolve, reject) => {
    const timer = setTimeout(() => {
      loading = null;
      reject(new Error("Facebook's player did not load"));
    }, timeoutMs);
    window.fbAsyncInit = () => {
      clearTimeout(timer);
      const FB = window.FB!;
      FB.init({ xfbml: false, version: "v19.0" });
      resolve(FB);
    };
    if (!document.getElementById("fb-root")) {
      const root = document.createElement("div");
      root.id = "fb-root";
      document.body.appendChild(root);
    }
    const s = document.createElement("script");
    s.async = true;
    s.defer = true;
    s.crossOrigin = "anonymous";
    s.src = "https://connect.facebook.net/en_US/sdk.js";
    s.onerror = () => {
      clearTimeout(timer);
      loading = null;
      s.remove();
      reject(new Error("Facebook's player did not load"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** What the player should do with its sound: heard at a level (0-100), or silent. */
export function applyFacebookSound(p: FacebookPlayer, heard: boolean, volume: number | undefined) {
  try {
    if (!heard || volume === 0) {
      p.mute();
      return;
    }
    p.unmute();
    p.setVolume(Math.max(0, Math.min(100, volume ?? 100)) / 100);
  } catch {
    /* the player refused a command: leave its sound as it is */
  }
}
