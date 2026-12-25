import { useEffect, useRef, useState } from "react";
import { Sparkles, Gauge, Palette, Monitor } from "lucide-react";
import type { AppSettings } from "../hooks/use-settings";
import { useCreateTheme, useThemes, useUpdateTheme, type Theme as ThemeRow } from "../hooks/use-songs";
import { freeName } from "../lib/design-file";
import { themeToLive, type LiveState } from "../lib/live-bus";
import { MAIN_SCREEN } from "../lib/screens";
import { DEFAULT_VLOOK, VMOTIONS, VPACKS, parseVLook, piecesOf, tempoStepMs, vsettingsOf, type VLook, type VMotion, type VSettings } from "../lib/vlyrics";
import { SlideRender } from "./slide-render";
import { openStudio } from "../lib/studio";
import { openLyricLooks } from "../lib/addons";

const SAMPLE = ["I want to see You high and lifted up", "Shining in the light of Your glory"];

/**
 * Settings › VLyrics.
 *
 * VLyrics plays a song a few words at a time, the way a lyric video does. It
 * is two separate choices: whether it is on and how its pieces move on (here,
 * once for the app), and how it looks (a theme's VLyrics look), so one screen
 * can play VLyrics while another shows the whole slide.
 */
export function VLyricsSettings({
  settings: maybeSettings,
  patchSettings,
}: {
  /** Undefined until the settings have loaded. */
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
}) {
  const settings: Partial<AppSettings> = maybeSettings ?? {};
  const vs = vsettingsOf(settings.vlyrics);
  const setVs = (p: Partial<VSettings>) => patchSettings({ vlyrics: { ...vs, ...p } });
  const themes = useThemes().data ?? [];
  const looks = themes.filter((t) => parseVLook(t.vlyrics));

  // Where VLyrics shows: the main screen's lyric theme and each extra screen's.
  const screens = settings.screens ?? [];
  const lyricThemeOf = (id: string) =>
    id === MAIN_SCREEN ? settings.activeThemeId ?? null : (() => {
      const sc = screens.find((s) => s.id === id);
      return sc?.themeIds?.lyric ?? sc?.themeId ?? null;
    })();
  const showsVl = (id: string) => looks.some((t) => t.id === lyricThemeOf(id));
  // Picking a style is asking for VLyrics: it is switched on with it, or the
  // screens would go on showing whole lines in plain text.
  const putOn = (screenId: string, themeId: string) => {
    const on = { ...vs, enabled: true };
    if (screenId === MAIN_SCREEN) patchSettings({ activeThemeId: themeId, vlyrics: on });
    else
      patchSettings({
        vlyrics: on,
        screens: screens.map((s) => (s.id === screenId ? { ...s, follow: true, themeIds: { ...s.themeIds, lyric: themeId } } : s)),
      });
  };

  return (
    <div>
      <p className="mb-4 text-sm text-[var(--v-text-dim)]">
        VLyrics plays a song a few words at a time, like a lyric video: the main word big, the small words that lead
        into it beside it, and the whole line small at the top. Every song works, with nothing to prepare. Pick a
        VLyrics look for a screen, switch it on here, and press <b>Next</b> to move through the words.
      </p>

      <Card title="Play songs with VLyrics" icon={Sparkles}>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={vs.enabled} onChange={(e) => setVs({ enabled: e.target.checked })} className="h-4 w-4" />
          <span>
            <b>On</b>
            <span className="block text-[12px] text-[var(--v-text-faint)]">
              Screens with a VLyrics look play songs piece by piece. Other screens, Scripture and presentations are not changed.
            </span>
          </span>
        </label>
        {vs.enabled && !["main", ...screens.map((s) => s.id)].some(showsVl) && (
          <p className="mt-2 rounded-md border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-[12px] text-amber-200">
            No screen has a VLyrics look yet, so nothing changes on screen. Put one on a screen below.
          </p>
        )}
      </Card>

      <Card title="Moving through the words" icon={Gauge}>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="How VLyrics moves on">
          {([
            { v: "tap", l: "Tap", d: "Next, the arrow keys, a clicker or the phone remote move to the next piece; at the last one, to the next slide." },
            { v: "tempo", l: "Tempo", d: "The pieces step on by themselves at the song's speed and wait on the last one. Next still works." },
          ] as const).map((o) => (
            <button
              key={o.v}
              type="button"
              role="radio"
              aria-checked={vs.advance === o.v}
              onClick={() => setVs({ advance: o.v })}
              className={`rounded-lg border p-3 text-left ${vs.advance === o.v ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)]" : "border-[var(--v-border)] bg-[var(--v-surface-3)]"}`}
            >
              <span className="block text-sm font-semibold">{o.l}</span>
              <span className="mt-1 block text-[12px] text-[var(--v-text-faint)]">{o.d}</span>
            </button>
          ))}
        </div>
        {vs.advance === "tempo" && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-[12px] text-[var(--v-text-faint)]">
              Song speed · <b className="text-[var(--v-text)]">{vs.bpm} beats a minute</b>
              <input type="range" min={30} max={200} value={vs.bpm} onChange={(e) => setVs({ bpm: Number(e.target.value) })} className="w-full" aria-label="Beats per minute" />
            </label>
            <label className="text-[12px] text-[var(--v-text-faint)]">
              Beats for each piece · <b className="text-[var(--v-text)]">{vs.beatsPerPiece}</b> ({(tempoStepMs(vs) / 1000).toFixed(1)}s)
              <input type="range" min={1} max={8} value={vs.beatsPerPiece} onChange={(e) => setVs({ beatsPerPiece: Number(e.target.value) })} className="w-full" aria-label="Beats for each piece" />
            </label>
            <TapTempo onBpm={(bpm) => setVs({ bpm })} />
          </div>
        )}
      </Card>

      <Card title="Screens" icon={Monitor}>
        <p className="mb-2 text-[12px] text-[var(--v-text-faint)]">Pick a style for the main screen. Each one is playing below.</p>
        <div className="mb-3">
          <LookGallery looks={looks} value={lyricThemeOf(MAIN_SCREEN) ?? null} onPick={(id) => putOn(MAIN_SCREEN, id)} label="VLyrics look for the main screen" onMakeOwn={openLyricLooks} />
        </div>
        <ul className="space-y-2">
          {[{ id: MAIN_SCREEN, name: "Main screen" }, ...screens.filter((s) => s.id !== MAIN_SCREEN)].map((sc) => {
            const current = lyricThemeOf(sc.id);
            const look = looks.find((t) => t.id === current);
            return (
              <li key={sc.id} className="flex flex-wrap items-center gap-2 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm">
                <span className="font-medium">{sc.name}</span>
                <span className="text-[12px] text-[var(--v-text-faint)]">{look ? `Plays ${look.name}` : "Shows the whole slide"}</span>
                <select
                  value={look?.id ?? ""}
                  onChange={(e) => e.target.value && putOn(sc.id, e.target.value)}
                  aria-label={`VLyrics look for ${sc.name}`}
                  className="ml-auto rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2 py-1 text-xs"
                >
                  {!look && <option value="">Choose a look…</option>}
                  {looks.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
          A screen added under <b>Streaming &amp; output</b> is set to follow the live output when it is given a look here. To stop VLyrics
          on a screen, give it another lyric theme there, or switch VLyrics off above.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--v-border)] pt-3">
          <button
            type="button"
            onClick={openStudio}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--v-border)] px-3 text-xs hover:border-[var(--v-accent)]"
          >
            <Palette className="h-3.5 w-3.5" /> Design looks in Vifug Studio
          </button>
          <span className="text-[12px] text-[var(--v-text-faint)]">Style, colours and new looks are made in Studio; they show up here as soon as they are saved.</span>
        </div>
      </Card>
    </div>
  );
}

/**
 * Every VLyrics look side by side, each one playing the sample, so the styles
 * can be seen and not just read as names. Picking one puts it on the screen
 * the caller chooses.
 */
export function LookGallery({
  looks,
  value,
  onPick,
  label = "VLyrics looks",
  onMakeOwn,
}: {
  looks: ThemeRow[];
  value: string | null;
  onPick: (id: string) => void;
  label?: string;
  /** Shows a last card that opens the place where looks are made. */
  onMakeOwn?: () => void;
}) {
  const [piece, setPiece] = useState(0);
  const pieces = piecesOf(SAMPLE).length;
  useEffect(() => {
    const id = setInterval(() => setPiece((p) => (p + 1) % pieces), 1400);
    return () => clearInterval(id);
  }, [pieces]);
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-[repeat(auto-fill,minmax(128px,1fr))] gap-2">
      {looks.map((theme) => {
        const look = parseVLook(theme.vlyrics) ?? DEFAULT_VLOOK;
        const pack = VPACKS.find((p) => p.id === look.pack);
        const state: LiveState = {
          status: "live",
          sourceLines: SAMPLE,
          translationLines: [],
          sectionLabel: "Chorus",
          songTitle: "",
          slideId: `vl-gallery-${theme.id}`,
          slideIndex: 0,
          slideCount: 1,
          kind: "lyric",
          theme: { ...themeToLive(theme as unknown as Record<string, unknown>), background: null, vlyrics: look },
          rev: 0,
          vlPiece: piece,
        };
        const on = value === theme.id;
        return (
          <button
            key={theme.id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`${theme.name}: ${pack?.hint ?? ""}`}
            title={pack?.hint}
            onClick={() => onPick(theme.id)}
            className={`overflow-hidden rounded-md border text-left transition-colors ${on ? "border-[var(--v-accent)] ring-1 ring-[var(--v-accent)]" : "border-[var(--v-border)] hover:border-[var(--v-text-faint)]"}`}
          >
            <span className="relative block aspect-video bg-black">
              <SlideRender state={state} scale />
            </span>
            <span className="block px-2 py-1.5">
              <span className="block truncate text-xs font-semibold">{theme.name}</span>
              <span className="block text-[10px] text-[var(--v-text-faint)]">{pack?.label ?? "Bold"}{on ? " · on the screen" : ""}</span>
            </span>
          </button>
        );
      })}
      {onMakeOwn && (
        <button
          type="button"
          onClick={onMakeOwn}
          className="flex min-h-24 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-[var(--v-border)] p-2 text-center text-xs hover:border-[var(--v-accent)] hover:text-[var(--v-accent)]"
        >
          <span className="text-lg leading-none">+</span>
          <span className="font-semibold">Make your own style</span>
          <span className="text-[10px] text-[var(--v-text-faint)]">Motion, size, colours and more, in VTheme</span>
        </button>
      )}
    </div>
  );
}

/**
 * Vifug Studio's Lyric looks tab: every theme with a VLyrics look, the chosen
 * one playing a sample, and its choices. Saved as you go.
 */
export function VLyricsLooks({ toolbar }: { toolbar?: (theme: ThemeRow) => React.ReactNode }) {
  const themes = useThemes().data ?? [];
  const update = useUpdateTheme();
  const create = useCreateTheme();
  const looks = themes.filter((t) => parseVLook(t.vlyrics));
  const [picked, setPicked] = useState<string | null>(null);
  const editing = looks.find((t) => t.id === picked) ?? looks[0] ?? null;
  // A new look starts as a copy of the one being looked at (its font, colours,
  // background and style), so making your own begins from something you like.
  const newLook = () => {
    const from = editing;
    const base = from
      ? {
          fontId: from.fontId,
          fontSize: from.fontSize,
          fontWeight: from.fontWeight,
          fontFamily: from.fontFamily,
          textColor: from.textColor,
          textAlign: from.textAlign,
          textOutline: from.textOutline,
          textShadow: from.textShadow,
          backgroundId: from.backgroundId,
          bgColor: from.bgColor,
          overlayScrim: from.overlayScrim,
          layers: from.layers,
          vlyrics: from.vlyrics,
        }
      : { fontWeight: 900, textColor: "#FFFFFF", textAlign: "center", bgColor: "#0b0d1a", vlyrics: JSON.stringify(DEFAULT_VLOOK) };
    create.mutate(
      { ...base, name: freeName("My VLyrics style", themes.map((t) => t.name)), purpose: "lyrics", displayMode: "fullscreen" },
      { onSuccess: (r) => setPicked(r.id) },
    );
  };
  return (
    <div>
      <p className="mb-4 text-sm text-[var(--v-text-dim)]">
        A VLyrics look plays a song a few words at a time, like a lyric video. Pick a look to change it, or make a new one. Its
        font, colours and background come from its theme, so the <b>Themes</b> tab changes those. Vifug plays a look on a screen
        once VLyrics is on there (Settings › VLyrics).
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {looks.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={editing?.id === t.id}
            onClick={() => setPicked(t.id)}
            className={`rounded-md border px-3 py-1.5 text-xs ${editing?.id === t.id ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)]"}`}
          >
            {t.name}
          </button>
        ))}
        <button type="button" onClick={newLook} className="rounded-md border border-dashed border-[var(--v-border)] px-3 py-1.5 text-xs hover:border-[var(--v-accent)]">
          + Make your own{editing ? ` (from ${editing.name})` : ""}
        </button>
        {editing && <span className="ml-auto flex flex-wrap gap-1.5">{toolbar?.(editing)}</span>}
      </div>
      {editing ? (
        <LookEditor theme={editing} onLook={(l) => update.mutate({ id: editing.id, patch: { vlyrics: JSON.stringify(l) } })} />
      ) : (
        <p className="text-sm text-[var(--v-text-faint)]">Loading the VLyrics looks…</p>
      )}
    </div>
  );
}

function Card({ title, icon: Icon, children }: { title: string; icon: typeof Sparkles; children: React.ReactNode }) {
  return (
    <section className="settings-group mb-5 overflow-hidden rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-2)] shadow-sm">
      <div className="flex items-center gap-2 border-b border-[var(--v-border)] bg-[var(--v-surface-3)] px-4 py-2.5">
        <Icon className="h-4 w-4 text-[var(--v-accent)]" />
        <h3 className="text-sm font-semibold tracking-tight text-[var(--v-accent)]">{title}</h3>
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

/** Tap along with the song four or more times to set its speed. */
function TapTempo({ onBpm }: { onBpm: (bpm: number) => void }) {
  const taps = useRef<number[]>([]);
  const [shown, setShown] = useState<number | null>(null);
  const tap = () => {
    const now = performance.now();
    taps.current = [...taps.current.filter((t) => now - t < 4000), now].slice(-8);
    const t = taps.current;
    if (t.length >= 4) {
      const avg = (t[t.length - 1]! - t[0]!) / (t.length - 1);
      const bpm = Math.round(Math.min(200, Math.max(30, 60_000 / avg)));
      setShown(bpm);
      onBpm(bpm);
    }
  };
  return (
    <div className="sm:col-span-2">
      <button type="button" onClick={tap} className="min-h-11 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-4 text-sm hover:border-[var(--v-accent)]">
        Tap along with the beat
      </button>
      <span className="ml-3 text-[12px] text-[var(--v-text-faint)]">{shown ? `${shown} beats a minute` : "Tap four times or more."}</span>
    </div>
  );
}

/** A look's choices, with the sample playing in it. */
function LookEditor({ theme, onLook }: { theme: ThemeRow; onLook: (l: VLook) => void }) {
  const look = parseVLook(theme.vlyrics) ?? DEFAULT_VLOOK;
  const pieces = piecesOf(SAMPLE).length;
  const [piece, setPiece] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setPiece((p) => (p + 1) % pieces), 1400);
    return () => clearInterval(id);
  }, [pieces]);
  const liveTheme = { ...themeToLive(theme as unknown as Record<string, unknown>), background: null, vlyrics: look };
  const state: LiveState = {
    status: "live",
    sourceLines: SAMPLE,
    translationLines: [],
    sectionLabel: "",
    songTitle: "",
    slideId: `vl-sample-${theme.id}`,
    slideIndex: 0,
    slideCount: 1,
    kind: "lyric",
    theme: liveTheme,
    rev: 0,
    vlPiece: piece,
  };
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_260px]">
      <div className="relative aspect-video overflow-hidden rounded-lg border border-[var(--v-border)] bg-black">
        <SlideRender state={state} scale />
      </div>
      <div className="space-y-3">
        <div role="radiogroup" aria-label="VLyrics style">
          {VPACKS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={look.pack === p.id}
              onClick={() => onLook({ ...look, pack: p.id })}
              className={`mb-1.5 block w-full rounded-md border p-2 text-left ${look.pack === p.id ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)]" : "border-[var(--v-border)]"}`}
            >
              <span className="block text-xs font-semibold">{p.label}</span>
              <span className="block text-[11px] text-[var(--v-text-faint)]">{p.hint}</span>
            </button>
          ))}
        </div>
        <label className="flex min-h-8 items-center gap-2 text-xs">
          <input type="checkbox" checked={look.showLine} onChange={(e) => onLook({ ...look, showLine: e.target.checked })} />
          Show the whole line at the top
        </label>
        <div className="flex items-center gap-2 text-xs">
          <span>Small words colour</span>
          <button
            type="button"
            onClick={() => onLook({ ...look, accent: null })}
            className={`rounded-md border px-2 py-1 text-[11px] ${look.accent ? "border-[var(--v-border)]" : "border-[var(--v-accent)] text-[var(--v-accent)]"}`}
          >
            Same
          </button>
          <input
            type="color"
            value={look.accent ?? "#f4c025"}
            onChange={(e) => onLook({ ...look, accent: e.target.value })}
            className="h-7 w-9 cursor-pointer rounded-md border border-[var(--v-border)]"
            aria-label="Colour of the small words"
          />
        </div>
        <div className="space-y-2 border-t border-[var(--v-border)] pt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--v-text-faint)]">Make it your own</p>
          <label className="block text-xs">
            How the main word comes in
            <select
              value={look.motion ?? "mix"}
              onChange={(e) => onLook({ ...look, motion: e.target.value as VMotion })}
              className="mt-1 w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-xs"
            >
              {VMOTIONS.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
          </label>
          <label className="block text-xs">
            Main word size · <b>{Math.round((look.size ?? 1) * 100)}%</b>
            <input
              type="range"
              min={60}
              max={140}
              step={5}
              value={Math.round((look.size ?? 1) * 100)}
              onChange={(e) => onLook({ ...look, size: Number(e.target.value) / 100 })}
              className="w-full"
              aria-label="Main word size"
            />
          </label>
          <div className="flex items-center gap-2 text-xs">
            <span>Main word colour</span>
            <button
              type="button"
              onClick={() => onLook({ ...look, heroColor: null })}
              className={`rounded-md border px-2 py-1 text-[11px] ${look.heroColor ? "border-[var(--v-border)]" : "border-[var(--v-accent)] text-[var(--v-accent)]"}`}
            >
              Same
            </button>
            <input
              type="color"
              value={look.heroColor ?? "#ffffff"}
              onChange={(e) => onLook({ ...look, heroColor: e.target.value })}
              className="h-7 w-9 cursor-pointer rounded-md border border-[var(--v-border)]"
              aria-label="Colour of the main word"
            />
          </div>
          <label className="flex min-h-7 items-center gap-2 text-xs">
            <input type="checkbox" checked={!!look.asWritten} onChange={(e) => onLook({ ...look, asWritten: e.target.checked })} />
            Words as written, not in capitals
          </label>
          <label className="flex min-h-7 items-center gap-2 text-xs">
            <input type="checkbox" checked={!look.hideLead} onChange={(e) => onLook({ ...look, hideLead: !e.target.checked })} />
            Show the small words
          </label>
          <label className="flex min-h-7 items-center gap-2 text-xs">
            <input type="checkbox" checked={look.ghost ?? look.pack === "layers"} onChange={(e) => onLook({ ...look, ghost: e.target.checked })} />
            Giant outline of the word behind
          </label>
          <p className="text-[11px] text-[var(--v-text-faint)]">Font, text colour and background come from the look's theme (Themes tab).</p>
        </div>
      </div>
    </div>
  );
}
