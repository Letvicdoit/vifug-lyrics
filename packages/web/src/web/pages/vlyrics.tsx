import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Hand, Search, Square, EyeOff, Gauge, Palette } from "lucide-react";
import { AddonShell } from "../components/addon-shell";
import { CaptureStage } from "../components/capture-stage";
import { useSettings, useUpdateSettings, type AppSettings } from "../hooks/use-settings";
import { useFullSong, useSongList, useThemes } from "../hooks/use-songs";
import { useMedia } from "../hooks/use-media";
import { useLiveController } from "../hooks/use-live-controller";
import { useStage } from "../hooks/use-stage";
import { useLiveState } from "../hooks/use-live";
import { themeToLive, type LiveTheme } from "../lib/live-bus";
import { MAIN_SCREEN } from "../lib/screens";
import type { StageSlide } from "../lib/stage";
import { mediaToBackground, mergeOverride, trimLyricFont } from "../lib/theme-resolve";
import { parseVLook, piecesOf, tempoStepMs, vsettingsOf, type VSettings } from "../lib/vlyrics";
import { openAddon } from "../lib/addons";

/**
 * VLyrics: songs played a few words at a time, as an app of its own.
 *
 * It is a small operator for one job - pick a song, pick a look, then tap
 * along (or let the tempo move it on) - sending to the same screens Vifug
 * does. Songs, looks and the VLyrics settings are Vifug's own, so a change here
 * is a change in Vifug. Run it instead of the operator screen, not beside it:
 * both send to the same screens, so whichever moved last wins.
 */
export default function VLyricsPage() {
  const settingsQ = useSettings();
  const settings = settingsQ.data;
  const updateSettings = useUpdateSettings();
  const patch = (p: Partial<AppSettings>) => settings && updateSettings.mutate({ ...settings, ...p });
  const vs = vsettingsOf(settings?.vlyrics);
  const setVs = (p: Partial<VSettings>) => patch({ vlyrics: { ...vs, ...p } });

  const [q, setQ] = useState("");
  const songs = useSongList(q).data ?? [];
  const [songId, setSongId] = useState<string | null>(null);
  const full = useFullSong(songId);
  const themes = useThemes().data ?? [];
  const media = useMedia().data;
  const looks = themes.filter((t) => parseVLook(t.vlyrics));

  // The song's look, worked out as the operator screen does it.
  const theme = useMemo<LiveTheme>(() => {
    const active = themes.find((x) => x.id === settings?.activeThemeId) ?? themes[0];
    const bg = settings?.activeBackgroundId ? mediaToBackground(media?.find((x) => x.id === settings.activeBackgroundId)) : null;
    let base: LiveTheme = { ...mergeOverride(themeToLive(active as Record<string, unknown> | undefined), settings?.lyricTheme), background: bg };
    const song = full.data?.song;
    if (song?.themeId) {
      const t = themes.find((x) => x.id === song.themeId);
      if (t) base = { ...mergeOverride(themeToLive(t as Record<string, unknown>), settings?.lyricTheme), background: base.background };
    }
    if (song?.backgroundId) {
      const own = mediaToBackground(media?.find((x) => x.id === song.backgroundId));
      if (own) base = { ...base, background: own };
    }
    if (song?.textColor) base = { ...base, textColor: song.textColor };
    return trimLyricFont(base);
  }, [themes, media, settings?.activeThemeId, settings?.activeBackgroundId, settings?.lyricTheme, full.data?.song]);

  // The song in its default order.
  const order = useMemo(() => {
    if (!full.data) return [];
    const def = full.data.arrangements.find((a) => a.arrangement.isDefault) ?? full.data.arrangements[0];
    return def ? def.items.map((i) => i.sectionId) : full.data.sections.map((s) => s.id);
  }, [full.data]);
  const ctrl = useLiveController({
    song: full.data ?? null,
    orderedSectionIds: order,
    linesPerSlide: settings?.linesPerSlide ?? 2,
    mode: "fixed",
    dualLanguage: false,
    theme,
  });
  const title = full.data?.song.title ?? "";
  const slides = useMemo<StageSlide[]>(
    () =>
      ctrl.slides.map((s, i) => ({
        kind: "lyric",
        sourceLines: s.sourceLines,
        translationLines: s.translationLines,
        caption: s.sectionLabel,
        title,
        slideId: s.id,
        slideIndex: i,
        slideCount: ctrl.slides.length,
        sourceRuns: s.sourceRuns,
        textAlign: s.textAlign,
      })),
    [ctrl.slides, title],
  );
  const followScreens = useMemo(() => (settings?.screens ?? []).filter((s) => s.follow), [settings?.screens]);
  const stage = useStage({
    slides,
    theme,
    followScreens,
    vlyrics: { enabled: vs.enabled, tempoMs: vs.advance === "tempo" ? tempoStepMs(vs) : null },
  });
  const stageRef = useRef(stage);
  stageRef.current = stage;

  const next = () => {
    const s = stageRef.current;
    if (s.stepPiece(1)) return;
    s.next();
  };
  const prev = () => {
    const s = stageRef.current;
    if (s.stepPiece(-1)) return;
    s.prev();
  };

  // Space, Enter and the arrow keys, like a clicker.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if (e.key === " " || e.key === "ArrowRight" || e.key === "PageDown" || e.key === "Enter") { e.preventDefault(); next(); }
      else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); prev(); }
      else if (e.key === "Escape") stageRef.current.clear();
      else if (e.key === "b" || e.key === "B") stageRef.current.blank();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const live = useLiveState(MAIN_SCREEN);
  const liveSlide = stage.liveIndex >= 0 ? slides[stage.liveIndex] : null;
  const pieceCount = liveSlide && vs.enabled ? piecesOf(liveSlide.sourceLines).length : 0;
  const mainLookOn = looks.some((t) => t.id === settings?.activeThemeId);

  return (
    <AddonShell id="vlyrics">
      <div className="grid h-full min-h-0 grid-cols-1 gap-0 lg:grid-cols-[280px_minmax(0,1fr)_340px]">
        {/* Songs */}
        <aside className="flex min-h-0 flex-col border-r border-[var(--v-border)] bg-[var(--v-surface)]">
          <label className="relative m-3">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--v-text-faint)]" aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Find a song"
              aria-label="Find a song"
              className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] py-2 pl-8 pr-2 text-sm outline-none focus:border-[var(--addon)]"
            />
          </label>
          <ul className="v-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            {songs.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setSongId(s.id)}
                  aria-current={s.id === songId}
                  className={`w-full truncate rounded-md px-3 py-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--addon)] ${
                    s.id === songId ? "bg-[var(--v-surface-3)] font-semibold text-[var(--v-text)]" : "text-[var(--v-text-dim)] hover:bg-[var(--v-surface-2)]"
                  }`}
                >
                  {s.title}
                </button>
              </li>
            ))}
            {!songs.length && <li className="px-3 py-6 text-center text-xs text-[var(--v-text-faint)]">No songs found.</li>}
          </ul>
        </aside>

        {/* The song */}
        <section className="v-scroll flex min-h-0 flex-col gap-3 overflow-y-auto p-4">
          {!full.data ? (
            <div className="grid flex-1 place-items-center text-center text-sm text-[var(--v-text-faint)]">
              <div>
                <p className="text-base font-semibold text-[var(--v-text-dim)]">Pick a song</p>
                <p className="mt-1">Click a line to put it on the screens, then tap along with Next or the space bar.</p>
              </div>
            </div>
          ) : (
            <>
              <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
              <ol className="grid gap-2 sm:grid-cols-2">
                {slides.map((s, i) => {
                  const isLive = i === stage.liveIndex && stage.status === "live";
                  return (
                    <li key={s.slideId ?? i}>
                      <button
                        type="button"
                        onClick={() => stage.goLive(i, s.slideId)}
                        className={`w-full rounded-lg border p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--addon)] ${
                          isLive ? "border-[var(--addon)] bg-[var(--v-surface-3)]" : "border-[var(--v-border)] bg-[var(--v-surface-2)] hover:border-[var(--v-text-faint)]"
                        }`}
                      >
                        <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--v-text-faint)]">
                          {s.caption}
                          {isLive && <span className="ml-2" style={{ color: "var(--addon)" }}>● Live</span>}
                        </span>
                        {s.sourceLines.map((l, k) => (
                          <span key={k} className="block text-sm leading-snug">{l}</span>
                        ))}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </>
          )}
        </section>

        {/* Screen and controls */}
        <aside className="v-scroll flex min-h-0 flex-col gap-3 overflow-y-auto border-l border-[var(--v-border)] bg-[var(--v-surface)] p-3">
          <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-[var(--v-border)] bg-black">
            <CaptureStage state={live} scale playAudio={false} />
            <span className="absolute left-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
              Main screen
            </span>
          </div>
          {pieceCount > 0 && (
            <p className="text-center text-[11px] tabular-nums text-[var(--v-text-faint)]">
              Piece {Math.min(stage.piece + 1, pieceCount)} of {pieceCount} · line {stage.liveIndex + 1} of {slides.length}
            </p>
          )}

          <div className="grid grid-cols-[1fr_2fr] gap-2">
            <button type="button" onClick={prev} className="flex min-h-14 items-center justify-center gap-1 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] text-sm hover:bg-[var(--v-surface-3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--addon)]">
              <ChevronLeft className="h-4 w-4" /> Back
            </button>
            <button type="button" onClick={next} className="flex min-h-14 items-center justify-center gap-2 rounded-lg text-base font-bold text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" style={{ background: "var(--addon)" }}>
              <Hand className="h-5 w-5" /> {vs.advance === "tempo" ? "Next" : "Tap / Next"} <ChevronRight className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => stage.blank()} className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--v-border)] text-sm text-[var(--v-text-dim)] hover:bg-[var(--v-surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--addon)]">
              <EyeOff className="h-4 w-4" /> Blank
            </button>
            <button type="button" onClick={() => stage.clear()} className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-red-500/40 text-sm text-red-300 hover:bg-red-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400">
              <Square className="h-4 w-4" /> Clear
            </button>
          </div>
          <p className="text-center text-[11px] text-[var(--v-text-faint)]">Space or → next · ← back · B blank · Esc clear</p>

          <Card title="VLyrics" icon={Gauge}>
            <label className="flex items-center justify-between gap-3 text-sm">
              Play songs a few words at a time
              <input type="checkbox" checked={vs.enabled} onChange={(e) => setVs({ enabled: e.target.checked })} className="h-5 w-5 accent-[var(--addon)]" />
            </label>
            {!vs.enabled && <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">Off: whole lines go to the screens, as in Vifug.</p>}
            <div className="mt-3 flex gap-1" role="radiogroup" aria-label="How the words move on">
              {(["tap", "tempo"] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  role="radio"
                  aria-checked={vs.advance === a}
                  onClick={() => setVs({ advance: a })}
                  className={`min-h-8 flex-1 rounded-md text-[12px] ${vs.advance === a ? "bg-[var(--v-surface-3)] font-semibold text-[var(--v-text)]" : "text-[var(--v-text-dim)] hover:bg-[var(--v-surface-2)]"}`}
                >
                  {a === "tap" ? "I tap" : "Tempo"}
                </button>
              ))}
            </div>
            {vs.advance === "tempo" && (
              <div className="mt-2 grid grid-cols-2 gap-2 text-[12px]">
                <label className="flex flex-col gap-1 text-[var(--v-text-dim)]">
                  Beats a minute
                  <input type="number" min={30} max={220} value={vs.bpm} onChange={(e) => setVs({ bpm: Math.max(30, Math.min(220, Number(e.target.value) || 72)) })} className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2 py-1 tabular-nums text-[var(--v-text)]" />
                </label>
                <label className="flex flex-col gap-1 text-[var(--v-text-dim)]">
                  Beats a piece
                  <input type="number" min={1} max={8} value={vs.beatsPerPiece} onChange={(e) => setVs({ beatsPerPiece: Math.max(1, Math.min(8, Number(e.target.value) || 2)) })} className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2 py-1 tabular-nums text-[var(--v-text)]" />
                </label>
              </div>
            )}
          </Card>

          <Card title="Look on the main screen" icon={Palette}>
            <select
              value={mainLookOn ? settings?.activeThemeId ?? "" : ""}
              onChange={(e) => e.target.value && patch({ activeThemeId: e.target.value })}
              aria-label="VLyrics look on the main screen"
              className="w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2 py-1.5 text-sm"
            >
              {!mainLookOn && <option value="">No VLyrics look (whole lines)</option>}
              {looks.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] text-[var(--v-text-faint)]">
              Screens without a VLyrics look show whole lines.{" "}
              <button type="button" onClick={() => openAddon("vtheme")} className="underline hover:text-[var(--v-text)]">Design a look in VTheme</button>
            </p>
          </Card>
        </aside>
      </div>
    </AddonShell>
  );
}

function Card({ title, icon: Icon, children }: { title: string; icon: typeof Palette; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-3">
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--v-text-faint)]">
        <Icon className="h-3.5 w-3.5" aria-hidden /> {title}
      </p>
      {children}
    </div>
  );
}
