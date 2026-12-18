import { useEffect, useMemo, useRef, useState } from "react";
import { LanguagePick } from "../components/language-pick";
import { FileDown, FileUp, Music4, Palette, Plus, Search, Sparkles, Send, X } from "lucide-react";
import { useSettings, useUpdateSettings, type AppSettings } from "../hooks/use-settings";
import { useFullSong, useSongList, useThemes, type Theme as ThemeRow } from "../hooks/use-songs";
import { useMedia } from "../hooks/use-media";
import { themeToLive, type LiveTheme } from "../lib/live-bus";
import { resolveFit } from "../lib/media-fit";
import { DesignerSection } from "../components/settings-page";
import { VLyricsLooks } from "../components/vlyrics-settings";
import { SongEditor } from "../components/song-editor";
import { downloadDesign, isDesignFileName, openDesign, songToFile, themeToFile, type SaveResult } from "../lib/design-io";
import { announceChange } from "../lib/studio";
import { STUDIO_TAB_KEY } from "../lib/addons";
import { isTabletShell } from "../lib/tablet-shell";
import { api } from "../lib/api";
import { useQueryClient } from "@tanstack/react-query";

type Tab = "themes" | "looks" | "songs";

const TABS: { id: Tab; label: string; icon: typeof Palette; hint: string }[] = [
  { id: "themes", label: "Themes", icon: Palette, hint: "Text box, fonts, colours, layers, lower third" },
  { id: "looks", label: "Lyric looks", icon: Sparkles, hint: "VLyrics: a few words at a time" },
  { id: "songs", label: "Songs", icon: Music4, hint: "Write a song and give it its look" },
];

/**
 * Vifug Studio: where themes, lyric looks and styled songs are designed, in a
 * window of its own. Everything saves into the same library Vifug uses, so it
 * is there in Vifug at once; Save to file makes a .vtheme or .vsong to carry
 * to another computer, and Open file brings one in.
 */
/** Whether something asked VTheme to open on Lyric looks; the ask is used up. */
function takeAskedTab(): boolean {
  try {
    if (localStorage.getItem(STUDIO_TAB_KEY) !== "looks") return false;
    localStorage.removeItem(STUDIO_TAB_KEY);
    return true;
  } catch {
    return false;
  }
}

export default function StudioPage() {
  // Opened as the VTheme app (#/vtheme) it carries that name and icon; #/studio
  // is the same page under the name it had inside Vifug.
  const asVTheme = location.hash.startsWith("#/vtheme");
  const settingsQ = useSettings();
  const settings = settingsQ.data;
  const updateSettings = useUpdateSettings();
  const patchSettings = (p: Partial<AppSettings>) => {
    if (settings) updateSettings.mutate({ ...settings, ...p });
  };
  const themes = (useThemes().data ?? []) as ThemeRow[];
  const media = useMedia().data;
  const [tab, setTab] = useState<Tab>(() => {
    if (location.hash.includes("tab=songs")) return "songs";
    if (location.hash.includes("tab=looks") || takeAskedTab()) return "looks";
    return "themes";
  });
  // "Make your own style" in VLyrics asks for the Lyric looks tab; a VTheme
  // window that is already open switches to it.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STUDIO_TAB_KEY && takeAskedTab()) setTab("looks");
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = asVTheme ? "VTheme" : "Vifug Studio";
  }, [asVTheme]);

  useEffect(() => {
    if (!note || note.bad) return;
    const t = setTimeout(() => setNote(null), 6000);
    return () => clearTimeout(t);
  }, [note]);

  // The lyric theme's picture, so the designer's canvas looks like the screen.
  const previewTheme = useMemo<LiveTheme>(() => {
    const t = themes.find((x) => x.id === settings?.activeThemeId) ?? themes[0];
    const m = media?.find((x) => x.id === settings?.activeBackgroundId);
    const background: LiveTheme["background"] =
      m && (m.type === "image" || m.type === "video" || m.type === "color")
        ? { type: m.type, url: m.url, fit: resolveFit(m.fit, "background"), loop: !!m.loop, muted: m.muted !== 0, colorFilter: m.colorFilter }
        : null;
    return { ...themeToLive(t as Record<string, unknown> | undefined), background };
  }, [themes, media, settings?.activeThemeId, settings?.activeBackgroundId]);

  const save = async (make: () => Promise<SaveResult>) => {
    setBusy(true);
    try {
      const r = await make();
      downloadDesign(r);
      setNote({
        text: r.left.length
          ? `Saved ${r.name}. Left out (too big or could not be read): ${r.left.join(", ")}.`
          : `Saved ${r.name}. Open it in Vifug on any computer.`,
      });
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };

  const openFiles = async (files: FileList | File[]) => {
    const list = [...files].filter((f) => isDesignFileName(f.name) || f.type === "application/json");
    if (!list.length) {
      setNote({ text: "Drop a .vtheme or .vsong file here.", bad: true });
      return;
    }
    setBusy(true);
    try {
      const names: string[] = [];
      let last: Awaited<ReturnType<typeof openDesign>> | null = null;
      for (const f of list) {
        last = await openDesign(await f.text());
        names.push(last.name);
      }
      announceChange();
      setNote({ text: `Added ${names.join(", ")} to the library.` });
      if (last?.kind === "song") setTab("songs");
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };

  const themeButtons = (t: ThemeRow) => (
    <>
      <StudioButton onClick={() => save(() => themeToFile(t.id))} disabled={busy} title="Save this theme as a .vtheme file, pictures included">
        <FileDown className="h-4 w-4" /> Save to file
      </StudioButton>
    </>
  );

  return (
    <div
      className="flex h-screen flex-col bg-[var(--v-bg)] text-[var(--v-text)]"
      onDragOver={(e) => {
        if ([...e.dataTransfer.items].some((i) => i.kind === "file")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void openFiles(e.dataTransfer.files);
      }}
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-[var(--v-border)] bg-[var(--v-surface)] px-5 py-3">
        {asVTheme && <img src="/addon-vtheme.svg" alt="" className="h-8 w-8 rounded-lg" />}
        <div className="mr-2">
          <h1 className="text-base font-semibold tracking-tight">{asVTheme ? "VTheme" : "Vifug Studio"}</h1>
          <p className="text-[11px] text-[var(--v-text-faint)]">Designs save into your Vifug library as you go</p>
        </div>
        <nav className="flex gap-1" role="tablist" aria-label="What to design">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              title={t.hint}
              onClick={() => setTab(t.id)}
              className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm ${tab === t.id ? "bg-[var(--v-accent-soft)] font-semibold text-[var(--v-accent)]" : "text-[var(--v-text-dim)] hover:bg-[var(--v-surface-3)]"}`}
            >
              <t.icon className="h-4 w-4" /> {t.label}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".vtheme,.vsong,application/json"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) void openFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <StudioButton onClick={() => fileRef.current?.click()} disabled={busy} title="Open .vtheme or .vsong files into the library">
            <FileUp className="h-4 w-4" /> Open file
          </StudioButton>
          <LanguagePick />
          {isTabletShell() && (
            <a
              href="#/"
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--v-border)] px-3 text-sm text-[var(--v-text-dim)] hover:text-[var(--v-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]"
            >
              Open Vifug
            </a>
          )}
        </div>
      </header>

      {note && (
        <div
          role="status"
          className={`flex items-center gap-2 border-b px-5 py-2 text-[13px] ${note.bad ? "border-red-400/40 bg-red-500/10 text-red-200" : "border-[var(--v-border)] bg-[var(--v-accent-soft)] text-[var(--v-text)]"}`}
        >
          <span className="flex-1">{note.text}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setNote(null)} className="rounded p-1 hover:bg-black/20">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <main className="v-scroll min-h-0 flex-1 overflow-y-auto p-5">
        {!settingsQ.isSuccess ? (
          <p className="text-sm text-[var(--v-text-faint)]">Opening your library…</p>
        ) : tab === "themes" ? (
          <DesignerSection settings={settings} patchSettings={patchSettings} themes={themes} previewTheme={previewTheme} toolbar={themeButtons} />
        ) : tab === "looks" ? (
          <VLyricsLooks toolbar={themeButtons} />
        ) : (
          <SongsTab themes={themes} busy={busy} onSave={(id) => save(() => songToFile(id))} />
        )}
      </main>

      {dragging && (
        <div className="pointer-events-none fixed inset-3 z-50 flex items-center justify-center rounded-2xl border-2 border-dashed border-[var(--v-accent)] bg-black/60 text-lg font-semibold">
          Drop .vtheme or .vsong files to add them to the library
        </div>
      )}
    </div>
  );
}

function StudioButton({ children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...rest}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 text-sm hover:border-[var(--v-accent)] disabled:opacity-50"
    >
      {children}
    </button>
  );
}

/**
 * Songs with their look: pick one to see it, write or change it in the song
 * editor (which also gives it its theme), and save it as a .vsong.
 */
function SongsTab({ themes, busy, onSave }: { themes: ThemeRow[]; busy: boolean; onSave: (id: string) => void }) {
  const [q, setQ] = useState("");
  const list = useSongList(q).data ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  const full = useFullSong(selected);
  const [editing, setEditing] = useState<"new" | "song" | null>(null);
  const song = full.data?.song;
  const look = song?.themeId ? themes.find((t) => t.id === song.themeId) : null;
  const qc = useQueryClient();

  return (
    <div className="grid min-h-[60vh] gap-4 md:grid-cols-[300px_minmax(0,1fr)]">
      <aside className="flex min-h-0 flex-col rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-2)]">
        <div className="flex gap-2 border-b border-[var(--v-border)] p-3">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--v-text-faint)]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search songs"
              aria-label="Search songs"
              className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] py-1.5 pl-8 pr-2 text-sm"
            />
          </label>
          <StudioButton onClick={() => setEditing("new")} title="Write a new song">
            <Plus className="h-4 w-4" /> New
          </StudioButton>
        </div>
        <ul className="v-scroll max-h-[70vh] flex-1 overflow-y-auto p-1.5">
          {list.slice(0, 300).map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => setSelected(s.id)}
                className={`w-full rounded-md px-2.5 py-2 text-left text-sm ${selected === s.id ? "bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "hover:bg-[var(--v-surface-3)]"}`}
              >
                {s.title}
              </button>
            </li>
          ))}
          {!list.length && <li className="p-3 text-sm text-[var(--v-text-faint)]">No songs match.</li>}
        </ul>
      </aside>

      <section className="rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-2)] p-5">
        {!song ? (
          <p className="text-sm text-[var(--v-text-faint)]">
            Pick a song to give it its own look and save it as a file, or press <b>New</b> to write one. A song with its own look
            shows in that look whenever it goes live in Vifug.
          </p>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <h2 className="mr-auto text-lg font-semibold">{song.title}</h2>
              <StudioButton onClick={() => setEditing("song")} title="Change the words, sections and look">
                <Palette className="h-4 w-4" /> Edit song and look
              </StudioButton>
              <StudioButton onClick={() => onSave(song.id)} disabled={busy} title="Save as a .vsong file, with its look and pictures">
                <FileDown className="h-4 w-4" /> Save to file
              </StudioButton>
            </div>
            <label className="mb-4 flex flex-wrap items-center gap-2 text-[13px] text-[var(--v-text-dim)]">
              <Send className="h-3.5 w-3.5" /> Look
              <select
                value={song.themeId ?? ""}
                onChange={async (e) => {
                  await api.songs[":id"].look.$patch({ param: { id: song.id }, json: { themeId: e.target.value || null } });
                  await qc.invalidateQueries({ queryKey: ["song", song.id] });
                  announceChange();
                }}
                aria-label="This song's look"
                className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-sm"
              >
                <option value="">The lyric theme in use</option>
                {themes.filter((t) => !t.purpose || t.purpose === "lyrics").map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <span className="text-[12px] text-[var(--v-text-faint)]">{look ? "Vifug shows this song in it whenever it goes live." : "Follows whatever look Vifug is using for lyrics."}</span>
            </label>
            <div className="space-y-3">
              {full.data!.sections
                .filter((x) => x.lang === song.defaultLang || !x.lang)
                .sort((a, b) => a.orderIndex - b.orderIndex)
                .map((x) => (
                  <div key={x.id}>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">{x.label}</p>
                    <p className="whitespace-pre-line text-sm leading-relaxed">{x.lyrics}</p>
                  </div>
                ))}
            </div>
          </>
        )}
      </section>

      {editing && (
        <SongEditor
          song={editing === "song" ? full.data ?? null : null}
          onClose={(savedId) => {
            setEditing(null);
            if (savedId) setSelected(savedId);
          }}
        />
      )}
    </div>
  );
}
