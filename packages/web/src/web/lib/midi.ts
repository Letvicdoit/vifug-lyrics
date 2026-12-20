/**
 * MIDI controllers through the Web MIDI API (Chrome, Edge and the desktop app).
 *
 * Every input is listened to, and devices plugged in later are picked up as
 * they arrive, so a controller connected mid-service just starts working.
 */
import { parseMidi, type MidiMessage } from "./visuals";

type MidiHandler = (e: Event) => void;
type MidiInputLike = {
  id: string;
  name?: string | null;
  addEventListener(type: "midimessage", h: MidiHandler): void;
  removeEventListener(type: "midimessage", h: MidiHandler): void;
};
type MidiAccessLike = {
  inputs: Map<string, MidiInputLike>;
  addEventListener(type: "statechange", h: () => void): void;
  removeEventListener(type: "statechange", h: () => void): void;
};

export function midiSupported(): boolean {
  return typeof navigator !== "undefined" && "requestMIDIAccess" in navigator;
}

/**
 * Listen to every MIDI input. Calls back with each note and control change
 * and with the list of device names whenever it changes. Returns a stop
 * function; the promise inside resolves quietly if MIDI is refused.
 */
export function listenMidi(
  onMessage: (m: MidiMessage) => void,
  onDevices?: (names: string[]) => void,
): () => void {
  if (!midiSupported()) {
    onDevices?.([]);
    return () => {};
  }
  let access: MidiAccessLike | null = null;
  let stopped = false;
  // Listeners, not onmidimessage: the panel learning a control and the engine
  // acting on it can both be listening in the same window.
  const handler: MidiHandler = (e) => {
    const m = parseMidi((e as unknown as { data: Uint8Array }).data);
    if (m) onMessage(m);
  };
  const attached = new Map<string, MidiInputLike>();
  const attach = () => {
    if (!access) return;
    const names: string[] = [];
    access.inputs.forEach((input) => {
      names.push(input.name || "MIDI device");
      if (!attached.has(input.id)) {
        input.addEventListener("midimessage", handler);
        attached.set(input.id, input);
      }
    });
    onDevices?.(names);
  };
  (navigator as unknown as { requestMIDIAccess: () => Promise<MidiAccessLike> })
    .requestMIDIAccess()
    .then((a) => {
      if (stopped) return;
      access = a;
      a.addEventListener("statechange", attach);
      attach();
    })
    .catch(() => onDevices?.([]));
  return () => {
    stopped = true;
    access?.removeEventListener("statechange", attach);
    attached.forEach((input) => input.removeEventListener("midimessage", handler));
    attached.clear();
  };
}
