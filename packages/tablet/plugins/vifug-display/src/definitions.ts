import type { PluginListenerHandle } from '@capacitor/core';

export interface DisplayInfo {
  /** True when an external display (HDMI, USB-C, Cast, AirPlay) is attached. */
  external: boolean;
  /** Width of the external display in pixels (0 when there is none). */
  width: number;
  /** Height of the external display in pixels (0 when there is none). */
  height: number;
}

export interface VifugDisplayPlugin {
  /** Is an external display attached, and how big is it. */
  getDisplays(): Promise<DisplayInfo>;

  /**
   * Open a full-screen, black, non-interactive web view on the external display and load
   * the bundled app at the given hash route, e.g. "#/projector". If the display is not
   * there yet the route is remembered and shown as soon as one appears.
   * Resolves `{ shown: false }` when there is no external display right now.
   */
  show(options: { route: string }): Promise<{ shown: boolean }>;

  /** Close the external web view and forget the route. */
  hide(): Promise<void>;

  /** Deliver a string to the external web view by calling window.__vifugBus(message) there. */
  send(options: { message: string }): Promise<void>;

  /** Strings the external web view sent up with window.__vifugNative.post(message). */
  addListener(
    eventName: 'message',
    listenerFunc: (event: { message: string }) => void,
  ): Promise<PluginListenerHandle>;

  /** An external display was attached, detached or changed size. */
  addListener(
    eventName: 'displayChanged',
    listenerFunc: (event: DisplayInfo) => void,
  ): Promise<PluginListenerHandle>;

  removeAllListeners(): Promise<void>;
}
