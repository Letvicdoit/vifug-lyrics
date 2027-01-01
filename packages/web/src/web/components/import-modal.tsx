import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { X, FileText, Link2, Loader2, Search, Database, Files, FolderOpen, CheckCircle2, ClipboardPaste } from "lucide-react";
import { getDesktopAPI } from "../lib/desktop";
import { api } from "../lib/api";
import { VButton, SectionChip } from "./bits";
import { useDialog } from "../hooks/use-dialog";

type Parsed = { type: string; label: string; number: number | null; lyrics: string };

export function ImportModal({
  onClose,
  startWith = null,
}: {
  onClose: (savedId?: string) => void;
  /** Open with one way to import already chosen: the song finder's "paste a link" opens on "From a link". */
  startWith?: "link" | null;
}) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  /** Credits found on an imported page; editable before saving. */
  const [authors, setAuthors] = useState("");
  const [preview, setPreview] = useState<Parsed[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState("");
  /** What the last import vetting did or doubted, shown above the text box. */
  const [vet, setVet] = useState<{ verdict: string; changes: string[]; warnings: string[] } | null>(null);
  const [query, setQuery] = useState("");
  /** Progress and outcome of a many-file import (a whole ProPresenter library). */
  const [bulk, setBulk] = useState<{
    total: number;
    done: number;
    ok: number;
    /** Already in the library, so left alone. */
    skipped: number;
    failed: { name: string; reason: string }[];
    running: boolean;
  } | null>(null);
  const ewRef = useRef<HTMLInputElement>(null);
  const ewFolderRef = useRef<HTMLInputElement>(null);
  const ewScheduleRef = useRef<HTMLInputElement>(null);
  /** Which way in is open at the top: nothing (just paste), or one of the tiles. */
  const [source, setSource] = useState<"easyworship" | "link" | "search" | null>(startWith);
  type EwLib = { dir: string; kind?: "6/7" | "2009"; profile: string; modified: number; size: number };
  /** Where the one-click EasyWorship import has got to. */
  const [ew, setEw] = useState<
    | { phase: "idle" | "searching" | "importing" | "done" }
    | { phase: "choose"; libs: EwLib[] }
    | { phase: "notfound"; message?: string }
  >({ phase: "idle" });

  const doFetchLink = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/import/from-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: link.trim() }),
      });
      const data = (await res.json()) as {
        text?: string;
        title?: string;
        authors?: string[];
        error?: string;
        hint?: string;
        vet?: { verdict: string; changes: string[]; warnings: string[] };
      };
      if (!res.ok) throw new Error([data.error, data.hint].filter(Boolean).join(" ") || "couldn't import that link");
      return data as { text: string; title: string; authors?: string[]; vet?: { verdict: string; changes: string[]; warnings: string[] } };
    },
    onSuccess: (d) => {
      setVet(d.vet ?? null);
      setText(d.text);
      if (!title) setTitle(d.title);
      // Only fill what the operator has not already typed.
      if (!authors && d.authors?.length) setAuthors(d.authors.join(", "));
      setPreview(null);
      setSource(null);
      setLink("");
    },
  });

  type Hit = {
    id: string;
    title: string;
    artist: string;
    album: string;
    text: string;
    verdict: string;
    changes: string[];
    warnings: string[];
  };
  const doSearch = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/import/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q: query.trim() }),
      });
      const data = (await res.json()) as { results?: Hit[]; error?: string };
      if (!res.ok) throw new Error(data.error || "search failed");
      return data.results ?? [];
    },
  });
  const applyHit = (h: Hit) => {
    setText(h.text);
    setTitle(h.title);
    if (!authors && h.artist) setAuthors(h.artist);
    setVet({ verdict: h.verdict, changes: h.changes, warnings: h.warnings });
    setPreview(null);
    setSource(null);
  };

  const doPreview = useMutation({
    mutationFn: async () => {
      const res = await api.import.preview.$post({ json: { text, title } });
      return (await res.json()) as { title: string; sections: Parsed[] };
    },
    onSuccess: (d) => {
      setPreview(d.sections);
      if (!title) setTitle(d.title);
    },
  });

  const doImportText = useMutation({
    mutationFn: async () => {
      const res = await api.import.$post({
        json: {
          text,
          title,
          authors: authors.split(",").map((a) => a.trim()).filter(Boolean),
        },
      });
      return (await res.json()) as { id: string };
    },
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ["songs"] });
      onClose(d.id);
    },
  });

  const doImportFile = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      if (title) fd.append("title", title);
      const res = await fetch("/api/import", { method: "POST", body: fd });
      return (await res.json()) as { id: string };
    },
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ["songs"] });
      onClose(d.id);
    },
  });

  /**
   * Run a list of imports in order, reporting as it goes.
   *
   * One request each, sequentially, on purpose: a bad item is named and
   * skipped instead of sinking the rest, songs are filed in the order they
   * were picked, and a few hundred requests at once is a good way to get the
   * later ones refused. Each job returns "skipped" for a song that is already
   * in the library.
   */
  const runBulk = async (jobs: { name: string; run: () => Promise<"ok" | "skipped"> }[]) => {
    const state = { total: jobs.length, done: 0, ok: 0, skipped: 0, failed: [] as { name: string; reason: string }[], running: true };
    const publish = () => setBulk({ ...state, failed: [...state.failed] });
    publish();
    for (const job of jobs) {
      try {
        const r = await job.run();
        if (r === "skipped") state.skipped += 1;
        else state.ok += 1;
      } catch (e) {
        state.failed.push({ name: job.name, reason: e instanceof Error ? e.message : "failed" });
      }
      state.done += 1;
      publish();
    }
    state.running = false;
    publish();
    qc.invalidateQueries({ queryKey: ["songs"] });
  };

  const uploadFile = async (file: File): Promise<"ok"> => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/import", { method: "POST", body: fd });
    if (!res.ok) {
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(d.error || `error ${res.status}`);
    }
    return "ok";
  };

  const importMany = (files: File[]) =>
    runBulk(files.map((f) => ({ name: f.name, run: () => uploadFile(f) })));

  /**
   * An EasyWorship library, read on this computer (nothing is uploaded but
   * the songs themselves), then filed through the same text import as a
   * pasted song: Songs.db + SongWords.db (6/7), Songs.DB + Songs.MB (2007 /
   * 2009), or the songs of schedule files (.ewsx, .ews). Songs already in the
   * library, by title and first author, are skipped - so moving the library
   * twice does not double it. Every song goes in one run: there is never a
   * song-by-song step.
   */
  type EwBytes = ArrayBuffer | Uint8Array;
  type EwSource =
    | { kind: "6/7"; songs: EwBytes; words: EwBytes }
    | { kind: "2009"; songs: EwBytes; memo: EwBytes };
  type EwRead = Awaited<ReturnType<typeof import("../lib/easyworship")["readEasyWorshipLibrary"]>>;

  /**
   * `candidates` are libraries to try in order (newest first): the first that
   * reads and holds songs is imported. A computer can keep an old or empty
   * profile beside the one in use, and that must not stop the import.
   */
  const importEasyWorshipData = (candidates: (() => Promise<EwSource>)[]) =>
    importEasyWorshipSongs(async () => {
      const [{ loadSqlJs }, { readEasyWorshipLibrary }, { readEasyWorshipLegacyLibrary }] = await Promise.all([
        import("../lib/sqljs-loader"),
        import("../lib/easyworship"),
        import("../lib/easyworship-legacy"),
      ]);
      let lib: EwRead | null = null;
      let firstError: unknown = null;
      for (const load of candidates) {
        try {
          const src = await load();
          const read =
            src.kind === "2009"
              ? readEasyWorshipLegacyLibrary(src.songs, src.memo)
              : readEasyWorshipLibrary(await loadSqlJs(), src.songs, src.words);
          if (read.songs.length > 0) { lib = read; break; }
          lib ??= read;
        } catch (e) {
          firstError ??= e;
        }
      }
      if (!lib) throw firstError ?? new Error("could not read the library");
      return lib;
    });

  /** The songs of one or more EasyWorship schedule files (.ewsx, .ews), all together. */
  const importEasyWorshipSchedules = (files: File[]) =>
    importEasyWorshipSongs(async () => {
      const [{ loadSqlJs }, { readEasyWorshipSchedule }] = await Promise.all([
        import("../lib/sqljs-loader"),
        import("../lib/easyworship-schedule"),
      ]);
      const all: EwRead & { unreadable: { name: string; reason: string }[] } = { songs: [], skipped: 0, unreadable: [] };
      for (const f of files) {
        try {
          const read = await readEasyWorshipSchedule(loadSqlJs, await f.arrayBuffer());
          all.songs.push(...read.songs);
          all.skipped += read.skipped;
        } catch (e) {
          if (files.length === 1) throw e;
          all.unreadable.push({ name: f.name, reason: e instanceof Error ? e.message : "could not be read" });
        }
      }
      if (!all.songs.length && !all.skipped && !all.unreadable.length) throw new Error("There are no songs in that schedule.");
      return all;
    });

  /** Files that could not be read are listed with the outcome, not fatal. */
  const importEasyWorshipSongs = async (read: () => Promise<EwRead & { unreadable?: { name: string; reason: string }[] }>) => {
    setEw({ phase: "importing" });
    setBulk({ total: 0, done: 0, ok: 0, skipped: 0, failed: [], running: true });
    try {
      const lib = await read();

      const key = (title: string, author: string | undefined) =>
        `${title}|${author ?? ""}`.toLowerCase().replace(/[^\p{L}\p{N}|]+/gu, "");
      const have = new Set<string>();
      const existing = await fetch("/api/songs");
      if (existing.ok) {
        const d = (await existing.json()) as { songs: { title: string; authors: string[] }[] };
        for (const s of d.songs) have.add(key(s.title, s.authors[0]));
      }

      await runBulk(
        lib.songs.map((song) => ({
          name: song.title,
          run: async () => {
            const k = key(song.title, song.authors[0]);
            if (have.has(k)) return "skipped" as const;
            const res = await fetch("/api/import", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ text: song.text, title: song.title, authors: song.authors }),
            });
            if (!res.ok) {
              const d = (await res.json().catch(() => ({}))) as { error?: string };
              throw new Error(d.error || `error ${res.status}`);
            }
            have.add(k);
            return "ok" as const;
          },
        })),
      );
      const notes = [...(lib.unreadable ?? [])];
      if (lib.skipped > 0) notes.push({ name: `${lib.skipped} songs with no words`, reason: "left out" });
      if (notes.length) setBulk((b) => (b ? { ...b, failed: [...b.failed, ...notes] } : b));
      setEw({ phase: "done" });
    } catch (e) {
      setEw({ phase: "done" });
      setBulk({
        total: 1, done: 1, ok: 0, skipped: 0, running: false,
        failed: [{ name: "EasyWorship", reason: e instanceof Error ? e.message : "could not read the library" }],
      });
    }
  };

  /**
   * Library files picked by hand, or found inside a picked folder: Songs.db
   * with SongWords.db (6/7), or Songs.DB with Songs.MB (2007/2009). Schedule
   * files in the pick are imported as schedules.
   */
  const importEasyWorship = async (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    const schedules = files.filter((f) => /\.ewsx?$/i.test(f.name));
    if (schedules.length && schedules.length === files.length) return importEasyWorshipSchedules(schedules);
    // In a picked folder the two files can be anywhere below it, and there can
    // be more than one library (one per EasyWorship profile): take the pair
    // whose words changed last, which is the library in use.
    const dirOf = (f: File) => {
      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      return rel.slice(0, Math.max(0, rel.lastIndexOf("/")));
    };
    // Songs.db (6/7) and Songs.DB (2009) share a name; the file beside it tells them apart.
    const groups = new Map<string, { songs?: File; words?: File; memo?: File }>();
    for (const f of files) {
      const n = f.name.toLowerCase();
      const slot = n === "songs.db" ? "songs" : n === "songwords.db" ? "words" : n === "songs.mb" ? "memo" : null;
      if (!slot) continue;
      const g = groups.get(dirOf(f)) ?? {};
      g[slot] = f;
      groups.set(dirOf(f), g);
    }
    const found: { other: File; load: () => Promise<EwSource> }[] = [];
    for (const g of groups.values()) {
      const { songs, words, memo } = g;
      if (!songs) continue;
      if (words) found.push({ other: words, load: async () => ({ kind: "6/7", songs: await songs.arrayBuffer(), words: await words.arrayBuffer() }) });
      else if (memo) found.push({ other: memo, load: async () => ({ kind: "2009", songs: await songs.arrayBuffer(), memo: await memo.arrayBuffer() }) });
    }
    found.sort((a, b) => b.other.lastModified - a.other.lastModified);
    if (!found.length) {
      setEw({
        phase: "notfound",
        message: "No EasyWorship song library (Songs.db and SongWords.db, or Songs.DB and Songs.MB, together) was found in what you picked.",
      });
      return;
    }
    await importEasyWorshipData(found.map((f) => f.load));
  };

  /**
   * One click: the desktop app looks for EasyWorship in its usual folders.
   * One library found is imported straight away; several are listed to choose
   * from; none (or a browser, which cannot look) falls back to picking the
   * folder once.
   */
  const startEasyWorship = async () => {
    setSource("easyworship");
    setBulk(null);
    const desktop = getDesktopAPI();
    if (!desktop?.findEasyWorship || !desktop.readEasyWorship) {
      setEw({ phase: "notfound" });
      return;
    }
    setEw({ phase: "searching" });
    try {
      // An empty SongWords.db is an unused profile, not a choice worth asking about.
      const all = await desktop.findEasyWorship();
      const libs = all.filter((l) => l.size > 0).length ? all.filter((l) => l.size > 0) : all;
      if (libs.length === 0) return setEw({ phase: "notfound", message: "EasyWorship's song library was not found in the usual folders on this computer." });
      if (libs.length > 1) return setEw({ phase: "choose", libs });
      await importFoundLibrary(libs[0].dir);
    } catch {
      setEw({ phase: "notfound", message: "Could not look for EasyWorship on this computer." });
    }
  };

  const importFoundLibrary = async (dir: string) => {
    const desktop = getDesktopAPI();
    if (!desktop?.readEasyWorship) return;
    setEw({ phase: "importing" });
    try {
      await importEasyWorshipData([
        async () => {
          const got = await desktop.readEasyWorship!(dir);
          return got.kind === "2009"
            ? { kind: "2009", songs: got.songs, memo: got.memo }
            : { kind: "6/7", songs: got.songs, words: got.words };
        },
      ]);
    } catch (e) {
      setEw({ phase: "notfound", message: e instanceof Error ? e.message : "Could not read that library." });
    }
  };

  const onFiles = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    // EasyWorship schedules are read here, for the songs in them.
    const schedules = files.filter((f) => /\.ewsx?$/i.test(f.name));
    const rest = files.filter((f) => !schedules.includes(f));
    if (schedules.length) {
      void importEasyWorshipSchedules(schedules).then(() => (rest.length ? importMany(rest) : undefined));
      return;
    }
    // One plain-text file still opens in the editor for review; everything
    // else (several files, or ProPresenter / Word documents) imports directly.
    if (files.length === 1 && files[0].name.toLowerCase().endsWith(".txt")) void onFile(files[0]);
    else void importMany(files);
  };

  const onFile = async (file: File) => {
    const name = file.name.toLowerCase();
    if (name.endsWith(".txt")) {
      const t = await file.text();
      setText(t);
      if (!title) setTitle(file.name.replace(/\.txt$/i, ""));
    } else {
      // docx: send straight to server
      doImportFile.mutate(file);
    }
  };

  const dialog = useDialog();
  // Escape closes it like the other panels, but only while nothing has been typed or is importing:
  // a stray key must not throw away a pasted song.
  const untouched = !text.trim() && !title.trim() && !authors.trim() && !link.trim() && !query.trim() && !bulk?.running;
  useEffect(() => {
    if (!untouched) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [untouched, onClose]);

  const tile = (active: boolean) =>
    `flex min-w-0 items-start gap-3 rounded-lg border p-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] ${
      active
        ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)]"
        : "border-[var(--v-border)] bg-[var(--v-surface-2)] hover:border-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)]"
    }`;
  const ewLink = "text-xs text-[var(--v-text-faint)] underline-offset-2 hover:text-[var(--v-text)] hover:underline";
  const tileIcon = "grid h-9 w-9 shrink-0 place-items-center rounded-md bg-[var(--v-surface)] text-[var(--v-accent)]";
  const pct = bulk && bulk.total ? Math.round((bulk.done / bulk.total) * 100) : 0;
  const added = bulk && !bulk.running && bulk.ok > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div ref={dialog.ref} {...dialog.dialogProps} aria-labelledby="import-song-title" className="focus:outline-none flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[var(--v-border)] bg-[var(--v-surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--v-border)] px-5 py-3">
          <div>
            <h2 id="import-song-title" className="font-display text-lg font-semibold">Import songs</h2>
            <p className="text-xs text-[var(--v-text-faint)]">Bring in a whole library at once, or paste a single song.</p>
          </div>
          <button onClick={() => onClose()} aria-label="Close import" className="rounded p-1 text-[var(--v-text-faint)] hover:text-[var(--v-text)]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="v-scroll flex-1 overflow-y-auto p-5">
          {/* The ways in, as tiles: each says what it brings in, so nothing has
              to be squeezed onto a button. */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <button type="button" onClick={() => void startEasyWorship()} className={tile(source === "easyworship")}>
              <span className={tileIcon}><Database className="h-5 w-5" /></span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">From EasyWorship</span>
                <span className="block text-xs text-[var(--v-text-faint)]">Every song in your EasyWorship 2009, 6 or 7 library, or in a schedule</span>
              </span>
            </button>
            <button type="button" onClick={() => { setSource(null); fileRef.current?.click(); }} className={tile(false)}>
              <span className={tileIcon}><Files className="h-5 w-5" /></span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">From files</span>
                <span className="block text-xs text-[var(--v-text-faint)]">ProPresenter, Word, text or EasyWorship schedule files</span>
              </span>
            </button>
            <button type="button" onClick={() => setSource((v) => (v === "link" ? null : "link"))} className={tile(source === "link")}>
              <span className={tileIcon}><Link2 className="h-5 w-5" /></span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">From a link</span>
                <span className="block text-xs text-[var(--v-text-faint)]">The address of a lyrics web page</span>
              </span>
            </button>
            <button type="button" onClick={() => setSource((v) => (v === "search" ? null : "search"))} className={tile(source === "search")}>
              <span className={tileIcon}><Search className="h-5 w-5" /></span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">Search online</span>
                <span className="block text-xs text-[var(--v-text-faint)]">Find the words by song name</span>
              </span>
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            aria-label="Song files to import"
            accept=".txt,.docx,.pro6,.pro,.ewsx,.ews"
            multiple
            className="hidden"
            onChange={(e) => {
              onFiles(e.target.files);
              // So picking the same files again still fires a change.
              e.target.value = "";
            }}
          />
          <input
            ref={ewRef}
            type="file"
            aria-label="EasyWorship library files"
            accept=".db,.mb"
            multiple
            className="hidden"
            onChange={(e) => {
              void importEasyWorship(e.target.files);
              e.target.value = "";
            }}
          />
          <input
            ref={ewScheduleRef}
            type="file"
            aria-label="EasyWorship schedule files"
            accept=".ewsx,.ews"
            multiple
            className="hidden"
            onChange={(e) => {
              void importEasyWorshipSchedules(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          <input
            ref={ewFolderRef}
            type="file"
            aria-label="EasyWorship folder"
            multiple
            className="hidden"
            {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
            onChange={(e) => {
              void importEasyWorship(e.target.files);
              e.target.value = "";
            }}
          />

          {source === "easyworship" && (ew.phase === "searching" || ew.phase === "choose" || ew.phase === "notfound") && (
            <div className="mt-3 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-4 text-sm">
              {ew.phase === "searching" && (
                <p className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Looking for EasyWorship on this computer…</p>
              )}
              {ew.phase === "choose" && (
                <>
                  <p className="mb-2 font-medium">Found {ew.libs.length} EasyWorship libraries. Which one?</p>
                  <ul className="space-y-1.5">
                    {ew.libs.map((l, i) => (
                      <li key={l.dir} className="flex items-center gap-3 rounded-md border border-[var(--v-border)] bg-[var(--v-surface)] px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{l.profile}{i === 0 && <span className="ml-2 text-xs font-normal text-[var(--v-accent)]">most recently used</span>}</p>
                          <p className="truncate text-[11px] text-[var(--v-text-faint)]" title={l.dir}>
                            {l.kind === "2009" ? "EasyWorship 2009" : "EasyWorship 6 or 7"} · {l.dir} · changed {new Date(l.modified).toLocaleDateString()}
                          </p>
                        </div>
                        <VButton variant={i === 0 ? "primary" : "subtle"} size="sm" onClick={() => void importFoundLibrary(l.dir)}>
                          Import
                        </VButton>
                      </li>
                    ))}
                  </ul>
                  <button type="button" onClick={() => ewScheduleRef.current?.click()} className={`mt-2 ${ewLink}`}>
                    or import a schedule file (.ewsx, .ews)
                  </button>
                </>
              )}
              {ew.phase === "notfound" && (
                <>
                  {ew.message && <p className="mb-2 text-amber-400">{ew.message}</p>}
                  <p className="mb-1 font-medium">Choose the EasyWorship folder</p>
                  <p className="mb-3 text-xs text-[var(--v-text-faint)]">
                    Pick the <b>EasyWorship</b> folder (or the <b>Softouch</b> folder above it) and Vifug finds the song library inside it by itself,
                    from EasyWorship 2009, 6 or 7.
                    It is usually in Documents, under Softouch. Every song comes across in one go.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <VButton variant="primary" size="sm" onClick={() => ewFolderRef.current?.click()}>
                      <FolderOpen className="h-4 w-4" /> Choose the EasyWorship folder
                    </VButton>
                    <button type="button" onClick={() => ewRef.current?.click()} className={ewLink}>
                      or pick the two library files yourself
                    </button>
                    <button type="button" onClick={() => ewScheduleRef.current?.click()} className={ewLink}>
                      or import a schedule file (.ewsx, .ews)
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {bulk && (
            <div role="status" className={`mt-3 rounded-lg border p-4 text-sm ${added ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)]" : "border-[var(--v-border)] bg-[var(--v-surface-2)]"}`}>
              {bulk.running ? (
                <>
                  <p className="mb-2 flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {bulk.total ? `Importing ${bulk.done} of ${bulk.total} songs…` : "Reading the library…"}
                  </p>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--v-surface)]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                    <div className="h-full rounded-full bg-[var(--v-accent)] transition-[width] duration-200" style={{ width: `${pct}%` }} />
                  </div>
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  {added && <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--v-accent)]" />}
                  <p className="min-w-0 flex-1">
                    {`Imported ${bulk.ok} song${bulk.ok === 1 ? "" : "s"}${bulk.skipped ? `, ${bulk.skipped} already in the library` : ""}.`}
                    {added && <span className="text-[var(--v-text-faint)]"> They are in the Lyrics list now.</span>}
                  </p>
                  {added && (
                    <VButton variant="primary" size="sm" onClick={() => onClose()}>
                      Done, show my songs
                    </VButton>
                  )}
                </div>
              )}
              {bulk.failed.length > 0 && (
                <ul className="v-scroll mt-2 max-h-28 space-y-0.5 overflow-y-auto text-xs text-red-400">
                  {bulk.failed.map((f, i) => (
                    <li key={i}>
                      {f.name} - {f.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {doImportFile.isPending && <p className="mt-3 text-xs text-[var(--v-text-faint)]">Uploading…</p>}

          <div className="mt-3">
                {source === "link" && (
                  <div className="mb-3 flex flex-col gap-1.5 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-3">
                    <div className="flex items-center gap-2">
                      <input
                        autoFocus={startWith === "link"}
                        value={link}
                        onChange={(e) => setLink(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && link.trim() && doFetchLink.mutate()}
                        placeholder="Paste a link to a lyrics page…"
                      aria-label="Lyrics page link"
                        className="flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-3 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]"
                      />
                      <VButton
                        variant="subtle"
                        size="sm"
                        onClick={() => doFetchLink.mutate()}
                        disabled={!link.trim() || doFetchLink.isPending}
                      >
                        {doFetchLink.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Fetch"}
                      </VButton>
                    </div>
                    {doFetchLink.isError && (
                      <p className="text-xs text-red-400">{(doFetchLink.error as Error).message}</p>
                    )}
                  </div>
                )}
                {source === "search" && (
                  <div className="mb-3 flex flex-col gap-1.5 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-3">
                    <div className="flex items-center gap-2">
                      <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && query.trim().length > 1 && doSearch.mutate()}
                        placeholder="Song name, and artist if you know it…"
                      aria-label="Song to search for"
                        className="flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-bg)] px-3 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]"
                      />
                      <VButton variant="subtle" size="sm" onClick={() => doSearch.mutate()} disabled={query.trim().length < 2 || doSearch.isPending}>
                        {doSearch.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Search"}
                      </VButton>
                    </div>
                    {doSearch.isError && <p className="text-xs text-red-400">{(doSearch.error as Error).message}</p>}
                    {doSearch.data && doSearch.data.length === 0 && (
                      <p className="text-xs text-[var(--v-text-faint)]">No songs with words found. Try the title alone, or paste the words.</p>
                    )}
                    {doSearch.data && doSearch.data.length > 0 && (
                      <ul className="v-scroll max-h-56 space-y-1 overflow-y-auto">
                        {doSearch.data.map((h) => (
                          <li key={h.id} className="flex items-start gap-2 rounded border border-[var(--v-border)] bg-[var(--v-bg)] p-2">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium">{h.title}</p>
                              <p className="truncate text-[11px] text-[var(--v-text-faint)]">
                                {[h.artist, h.album].filter(Boolean).join(" · ")}
                              </p>
                              <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-[11px] text-[var(--v-text-faint)]">
                                {h.text.split("\n").filter(Boolean).slice(0, 2).join("\n")}
                              </p>
                              {h.verdict !== "good" && (
                                <p className="mt-0.5 text-[11px] text-amber-400">{h.warnings[0] ?? "Check this one."}</p>
                              )}
                            </div>
                            <VButton variant="subtle" size="sm" onClick={() => applyHit(h)}>
                              Use
                            </VButton>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="text-[11px] text-[var(--v-text-faint)]">
                      Results come from the open LRCLIB database. Most current songs are copyrighted: make sure your church
                      or event holds the licence to display them (for example CCLI) before using one.
                    </p>
                  </div>
                )}
          </div>

          {/* One song by hand: the words on the left, what Vifug makes of them on the right. */}
          <div className="mt-5 mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-[var(--v-text-faint)]">
            <ClipboardPaste className="h-3.5 w-3.5" /> Or paste one song
            <span className="h-px flex-1 bg-[var(--v-border)]" />
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="flex flex-col">
              <div className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Title (auto-detected)"
                  aria-label="Song title"
                  className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
                />
                {/* Filled in from the page when a link is imported, and editable:
                    a credit read off markup is a good guess, not a fact. */}
                <input
                  value={authors}
                  onChange={(e) => setAuthors(e.target.value)}
                  placeholder="Author / artist (optional)"
                  aria-label="Author or artist"
                  className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-3 py-2 text-sm outline-none focus:border-[var(--v-accent)]"
                />
              </div>
              {vet && (vet.changes.length > 0 || vet.warnings.length > 0) && (
                <div
                  role="status"
                  className={`mb-2 rounded-md border p-2 text-xs ${
                    vet.verdict === "good" ? "border-[var(--v-border)] bg-[var(--v-surface-2)]" : "border-amber-500/50 bg-amber-500/10"
                  }`}
                >
                  {vet.warnings.map((w, i) => (
                    <p key={`w${i}`} className="text-amber-400">{w}</p>
                  ))}
                  {vet.changes.map((c, i) => (
                    <p key={`c${i}`} className="text-[var(--v-text-faint)]">{c}</p>
                  ))}
                </div>
              )}
              <textarea
              aria-label="Song lyrics"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setPreview(null);
                }}
                placeholder={"Paste lyrics here.\n\nBlank lines separate sections.\nHeaders like 'Chorus', 'Verse 2', 'Bridge' are recognized."}
                className="v-scroll min-h-[240px] flex-1 resize-none rounded-md border border-[var(--v-border)] bg-[var(--v-bg)] px-3 py-2 font-lyric text-sm leading-relaxed outline-none focus:border-[var(--v-accent)]"
              />
            </div>

            <div className="flex min-h-[240px] flex-col">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wide text-[var(--v-text-faint)]">Detected structure</span>
                <VButton variant="ghost" size="sm" onClick={() => doPreview.mutate()} disabled={!text.trim() || doPreview.isPending}>
                  {doPreview.isPending ? "Parsing…" : "Preview"}
                </VButton>
              </div>
              <div className="v-scroll max-h-[340px] flex-1 space-y-2 overflow-y-auto rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] p-3">
                {!preview && (
                  <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-[var(--v-text-faint)]">
                    <FileText className="h-6 w-6" />
                    <p className="text-xs">Paste or upload, then Preview to see detected sections.</p>
                  </div>
                )}
                {preview?.map((s, i) => (
                  <div key={i} className="rounded border border-[var(--v-border)] bg-[var(--v-surface)] p-2">
                    <SectionChip label={s.label} type={s.type} />
                    <pre className="mt-1.5 whitespace-pre-wrap font-lyric text-xs leading-snug text-[var(--v-text-dim)]">{s.lyrics}</pre>
                  </div>
                ))}
                {preview && preview.length === 0 && (
                  <p className="text-xs text-[var(--v-text-faint)]">No sections detected.</p>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--v-border)] px-5 py-3">
          <VButton variant="ghost" onClick={() => onClose()}>Cancel</VButton>
          <VButton
            variant="primary"
            onClick={() => doImportText.mutate()}
            disabled={!text.trim() || doImportText.isPending}
          >
            {doImportText.isPending ? "Importing…" : "Import to library"}
          </VButton>
        </div>
      </div>
    </div>
  );
}
