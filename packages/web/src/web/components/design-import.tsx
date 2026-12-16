import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Music4, Palette, X } from "lucide-react";
import { api } from "../lib/api";
import { getDesktopAPI } from "../lib/desktop";
import { isDesignFileName, openDesign, type OpenResult } from "../lib/design-io";
import { announceChange, openStudio } from "../lib/studio";
import type { AppSettings } from "../hooks/use-settings";

/**
 * Opening .vtheme and .vsong files on the operator screen: dropped anywhere on
 * the window, chosen with a button (useDesignOpener), or opened with Vifug from
 * the system. The design joins the library, then a card offers what to do with
 * it, so a look made in Studio is one click from the screen.
 */
export function DesignImport({
  currentSongId,
  currentSongTitle,
  patchSettings,
  onOpenSong,
}: {
  currentSongId: string | null;
  currentSongTitle?: string | null;
  patchSettings: (p: Partial<AppSettings>) => void;
  onOpenSong: (id: string) => void;
}) {
  const { result, error, busy, open, clear } = useDesignOpener();
  const qc = useQueryClient();
  const [applied, setApplied] = useState<string | null>(null);

  useEffect(() => setApplied(null), [result]);

  // Dropped anywhere on the window. Only design files are taken; anything
  // else carries on to whichever drop zone it was meant for.
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (!e.defaultPrevented && e.dataTransfer?.types.includes("Files")) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      const files = [...(e.dataTransfer?.files ?? [])].filter((f) => isDesignFileName(f.name));
      if (!files.length) return;
      e.preventDefault();
      void (async () => {
        for (const f of files) await open(f.name, await f.text());
      })();
    };
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [open]);

  // Opened with Vifug from Explorer, Finder or a file manager.
  useEffect(() => getDesktopAPI()?.onOpenDesignFile?.((f) => void open(f.name, f.text)), [open]);

  if (!result && !error && !busy) return null;

  const useForSong = async () => {
    if (!result?.themeId || !currentSongId) return;
    await api.songs[":id"].look.$patch({ param: { id: currentSongId }, json: { themeId: result.themeId } });
    await qc.invalidateQueries({ queryKey: ["song", currentSongId] });
    announceChange();
    setApplied(`Now on ${currentSongTitle || "this song"}.`);
  };

  return (
    <div
      role="status"
      className="fixed bottom-14 right-4 z-[60] w-[min(420px,calc(100vw-2rem))] rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-2)] p-4 shadow-2xl"
    >
      <button type="button" aria-label="Close" onClick={clear} className="absolute right-2 top-2 rounded p-1 text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)]">
        <X className="h-4 w-4" />
      </button>
      {busy ? (
        <p className="text-sm">Opening the design…</p>
      ) : error ? (
        <p className="pr-6 text-sm text-red-300">{error}</p>
      ) : result ? (
        <>
          <p className="pr-6 text-sm font-semibold">
            {result.kind === "song" ? <Music4 className="mr-1.5 inline h-4 w-4" /> : <Palette className="mr-1.5 inline h-4 w-4" />}
            Added {result.name}
          </p>
          <p className="mt-0.5 text-[12px] text-[var(--v-text-faint)]">
            {result.kind === "song" ? "The song is in your library with its own look." : "The theme is in your library."}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {result.kind === "song" && result.songId && (
              <Action onClick={() => { onOpenSong(result.songId!); clear(); }}>
                <Music4 className="h-3.5 w-3.5" /> Open the song
              </Action>
            )}
            {result.kind === "theme" && result.themeId && (
              <>
                <Action onClick={() => { patchSettings({ activeThemeId: result.themeId! }); setApplied("Now the look for all lyrics."); }}>
                  <Check className="h-3.5 w-3.5" /> Use for all lyrics
                </Action>
                {currentSongId && (
                  <Action onClick={() => void useForSong()}>
                    <Check className="h-3.5 w-3.5" /> Use for {currentSongTitle ? `"${currentSongTitle}"` : "this song"}
                  </Action>
                )}
              </>
            )}
            <Action onClick={openStudio}>
              <Palette className="h-3.5 w-3.5" /> Change it in Studio
            </Action>
          </div>
          {applied && <p className="mt-2 text-[12px] text-[var(--v-accent)]">{applied}</p>}
        </>
      ) : null}
    </div>
  );
}

function Action({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 text-xs hover:border-[var(--v-accent)]"
    >
      {children}
    </button>
  );
}

/** Shared state for opening design files, so the button in Settings and the drop target agree. */
type OpenerState = { result: OpenResult | null; error: string | null; busy: boolean };
let state: OpenerState = { result: null, error: null, busy: false };
const listeners = new Set<() => void>();
const set = (p: Partial<OpenerState>) => {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
};

async function openText(_name: string, text: string) {
  set({ busy: true, error: null, result: null });
  try {
    const r = await openDesign(text);
    announceChange();
    set({ busy: false, result: r });
  } catch (e) {
    set({ busy: false, error: (e as Error).message });
  }
}

export function useDesignOpener() {
  const qc = useQueryClient();
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  const open = async (name: string, text: string) => {
    await openText(name, text);
    for (const k of ["themes", "songs", "media"]) void qc.invalidateQueries({ queryKey: [k] });
  };
  return { ...state, open, clear: () => set({ result: null, error: null, busy: false }) };
}

/** Let the person choose .vtheme/.vsong files. */
export function pickDesignFiles(open: (name: string, text: string) => Promise<void>) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".vtheme,.vsong";
  input.multiple = true;
  input.onchange = async () => {
    for (const f of [...(input.files ?? [])]) await open(f.name, await f.text());
  };
  input.click();
}
