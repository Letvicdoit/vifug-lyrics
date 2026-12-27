import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Link2, Loader2, Music, X } from "lucide-react";
import { openExternalUrl } from "../lib/tablet-shell";
import type { OnlineSong } from "../hooks/use-song-finder";
import { useT } from "../lib/i18n";

/**
 * "Heard Way Maker - not in your library. Import it and show it?"
 *
 * Shown on the operator screen only, never on the projector, when the song
 * being sung was found in the online lyrics database. Nothing is saved until
 * the operator says yes; then the song is imported like any other and goes
 * on the screen at the line being sung.
 */
export function SongFoundPrompt({
  song,
  onImported,
  onDismiss,
}: {
  song: OnlineSong;
  onImported: (id: string) => void;
  onDismiss: () => void;
}) {
  const tr = useT();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [link, setLink] = useState("");
  const named = !song.text;

  const save = async (text: string, title: string, authors: string[]) => {
    const res = await fetch("/api/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, title, authors }),
    });
    const d = (await res.json()) as { id?: string; error?: string };
    if (!res.ok || !d.id) throw new Error(d.error ?? "import failed");
    await qc.invalidateQueries({ queryKey: ["songs"] });
    onImported(d.id);
  };

  /**
   * A song Genius named but no free database has: the operator finds a page
   * with the words and pastes its link. The page is read by the same link
   * import as Import song, with its checks (bot walls, empty pages).
   */
  const importLink = async () => {
    if (!link.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/import/from-url", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: link.trim() }),
      });
      const d = (await res.json()) as { text?: string; title?: string; authors?: string[]; error?: string };
      if (!res.ok || !d.text) {
        setError(d.error ?? tr("Could not read the words on that page."));
        setBusy(false);
        return;
      }
      await save(d.text, song.title || d.title || "", d.authors?.length ? d.authors : song.artist ? [song.artist] : []);
    } catch {
      setError(tr("Could not read the words on that page."));
      setBusy(false);
    }
  };

  const importIt = async () => {
    setBusy(true);
    setError(null);
    try {
      await save(song.text, song.title, song.artist ? [song.artist] : []);
    } catch {
      setError(tr("Could not import it. Try Import song in the Lyrics tab."));
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label={tr("Song found")}
      className="fixed right-4 bottom-16 z-50 w-[22rem] max-w-[calc(100vw-2rem)] rounded-xl border border-[var(--v-accent)] bg-[var(--v-surface)] p-4 shadow-2xl"
    >
      <div className="flex items-start gap-3">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--v-accent-soft)] text-[var(--v-accent)]">
          <Music className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--v-text-faint)]">
            {named ? tr("Heard a song with no free lyrics online") : tr("Heard a song that is not in your library")}
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold text-[var(--v-text)]">{song.title}</p>
          {song.artist && <p className="truncate text-xs text-[var(--v-text-dim)]">{song.artist}</p>}
          {song.line && <p className="mt-2 line-clamp-2 text-xs italic text-[var(--v-text-dim)]">“{song.line}”</p>}
        </div>
        <button
          onClick={onDismiss}
          aria-label={tr("Not now")}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-[var(--v-live)]">{error}</p>}
      {named ? (
        <div className="mt-3 space-y-2">
          {song.search && (
            <button
              onClick={() => openExternalUrl(song.search!)}
              className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[var(--v-border)] px-3 py-2 text-[13px] text-[var(--v-text)] hover:bg-[var(--v-surface-3)]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {tr("Find the lyrics on the web")}
            </button>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void importLink();
            }}
            className="flex gap-2"
          >
            <label className="sr-only" htmlFor="song-found-link">{tr("Paste the link to the lyrics")}</label>
            <input
              id="song-found-link"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder={tr("Paste the link to the lyrics")}
              className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2.5 py-2 text-[13px] outline-none focus:border-[var(--v-accent)]"
            />
            <button
              type="submit"
              disabled={busy || !link.trim()}
              aria-label={tr("Import and show")}
              className="flex items-center gap-1.5 rounded-md bg-[var(--v-accent)] px-3 py-2 text-[13px] font-semibold text-black hover:opacity-90 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
              {tr("Import")}
            </button>
          </form>
          <p className="text-[10px] text-[var(--v-text-faint)]">{tr("Named by {0}. Use lyrics only where your church has the right to show them.", { 0: song.source })}</p>
        </div>
      ) : (
      <>
      <div className="mt-3 flex gap-2">
        <button
          onClick={() => void importIt()}
          disabled={busy}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[var(--v-accent)] px-3 py-2 text-[13px] font-semibold text-black hover:opacity-90 disabled:opacity-60"
        >
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {tr("Import and show")}
        </button>
        <button
          onClick={onDismiss}
          className="rounded-md border border-[var(--v-border)] px-3 py-2 text-[13px] text-[var(--v-text-dim)] hover:bg-[var(--v-surface-3)]"
        >
          {tr("Not now")}
        </button>
      </div>
      <p className="mt-2 text-[10px] text-[var(--v-text-faint)]">{tr("Lyrics from")} {song.source}</p>
      </>
      )}
    </div>
  );
}
