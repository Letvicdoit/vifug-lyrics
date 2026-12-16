import { useState } from "react";
import { Monitor } from "lucide-react";
import { AddonShell } from "../components/addon-shell";
import { VisualsPanel } from "../components/visuals-panel";
import { VisualsSettings } from "../components/visuals-settings";
import { VisualsEngine } from "../components/visuals-engine";
import { useSettings } from "../hooks/use-settings";

/**
 * Vlume: the Visuals mixer as an app of its own. The same deck as the Visuals
 * tab in Vifug - change a clip here and it changes there and on every screen.
 * The engine (autopilot, Follow the music, MIDI) runs here too, and only one
 * window on the computer ever runs it at a time.
 */
export default function VlumePage() {
  const settings = useSettings().data;
  const [mapping, setMapping] = useState(false);
  return (
    <AddonShell
      id="vlume"
      actions={
        <button
          type="button"
          onClick={() => setMapping((m) => !m)}
          aria-pressed={mapping}
          className={`inline-flex min-h-8 items-center gap-1.5 rounded-md border px-3 text-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] ${
            mapping ? "border-[var(--addon)] text-[var(--v-text)]" : "border-[var(--v-border)] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
          }`}
        >
          <Monitor className="h-3.5 w-3.5" /> {mapping ? "Back to the mixer" : "Screens and mapping"}
        </button>
      }
    >
      <VisualsEngine micDeviceId={settings?.audio?.inputDeviceId} />
      {mapping ? (
        <div className="mx-auto max-w-3xl p-5">
          <VisualsSettings settings={settings} />
        </div>
      ) : (
        <div className="flex h-full flex-col">
          <VisualsPanel standalone onOpenSettings={() => setMapping(true)} />
        </div>
      )}
    </AddonShell>
  );
}
