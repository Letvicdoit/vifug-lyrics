import { useEffect, useRef, useState } from "react";
import { Sparkles, Gauge, Palette, Monitor } from "lucide-react";
import type { AppSettings } from "../hooks/use-settings";
import { useThemes, useUpdateTheme, type Theme as ThemeRow } from "../hooks/use-songs";
import { themeToLive, type LiveState } from "../lib/live-bus";
import { MAIN_SCREEN } from "../lib/screens";
import { DEFAULT_VLOOK, VPACKS, parseVLook, piecesOf, tempoStepMs, vsettingsOf, type VLook, type VSettings } from "../lib/vlyrics";
import { SlideRender } from "./slide-render";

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
  const update = useUpdateTheme();
  const looks = themes.filter((t) => parseVLook(t.vlyrics));
  const [picked, setPicked] = useState<string | null>(null);
  const editing = looks.find((t) => t.id === picked) ?? looks[0] ?? null;

  // Where VLyrics shows: the main screen's lyric theme and each extra screen's.
  const screens = settings.screens ?? [];
  const lyricThemeOf = (id: string) =>
    id === MAIN_SCREEN ? settings.activeThemeId ?? null : (() => {
      const sc = screens.find((s) => s.id === id);
      return sc?.themeIds?.lyric ?? sc?.themeId ?? null;
    })();
  const showsVl = (id: string) => looks.some((t) => t.id === lyricThemeOf(id));
  const putOn = (screenId: string, themeId: string) => {
    if (screenId === MAIN_SCREEN) patchSettings({ activeThemeId: themeId });
    else
      patchSettings({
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

      <Card title="Looks" icon={Palette}>
        {!looks.length ? (
          <p className="text-sm text-[var(--v-text-faint)]">Loading the VLyrics looks…</p>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap gap-1.5">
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
            </div>
            {editing && <LookEditor theme={editing} onLook={(l) => update.mutate({ id: editing.id, patch: { vlyrics: JSON.stringify(l) } })} />}
            <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
              Any theme can have a VLyrics look: open it in the <b>Theme designer</b> and choose one under <b>Motion › VLyrics</b>. Its font,
              colour and background are used.
            </p>
          </>
        )}
      </Card>

      {editing && (
        <Card title="Screens" icon={Monitor}>
          <ul className="space-y-2">
            {[{ id: MAIN_SCREEN, name: "Main screen" }, ...screens.filter((s) => s.id !== MAIN_SCREEN)].map((sc) => {
              const on = lyricThemeOf(sc.id) === editing.id;
              const other = !on && showsVl(sc.id) ? themes.find((t) => t.id === lyricThemeOf(sc.id))?.name : null;
              return (
                <li key={sc.id} className="flex flex-wrap items-center gap-2 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-2 text-sm">
                  <span className="font-medium">{sc.name}</span>
                  <span className="text-[12px] text-[var(--v-text-faint)]">
                    {on ? `Plays ${editing.name}` : other ? `Plays ${other}` : "Shows the whole slide"}
                  </span>
                  {!on && (
                    <button
                      type="button"
                      onClick={() => putOn(sc.id, editing.id)}
                      className="ml-auto rounded-md border border-[var(--v-border)] px-2.5 py-1 text-xs hover:border-[var(--v-accent)]"
                    >
                      Use {editing.name} here
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
            A screen added under <b>Streaming &amp; output</b> is set to follow the live output when it is given a look here. To stop VLyrics
            on a screen, give it another lyric theme there, or switch VLyrics off above.
          </p>
        </Card>
      )}
    </div>
  );
}

function Card({ title, icon: Icon, children }: { title: string; icon: typeof Sparkles; children: React.ReactNode }) {
  return (
    <section className="mb-5 overflow-hidden rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-2)] shadow-sm">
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
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_220px]">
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
      </div>
    </div>
  );
}
