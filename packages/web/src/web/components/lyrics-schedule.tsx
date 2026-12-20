import { useMemo, useRef } from "react";
import { ArrowDown, ArrowUp, BookOpen, CalendarCheck, CalendarDays, CalendarPlus, ListChecks, Plus, X } from "lucide-react";
import { dayFromIso, isoDay, useSchedule } from "../hooks/use-schedule";
import { useSongList } from "../hooks/use-songs";
import { Spinner } from "./bits";

/**
 * The Schedule tab beside the song library: the songs planned for a service
 * day, in the order they will be sung.
 *
 * A strip of the next two weeks picks the day (a dot marks the days that
 * already have something planned); the running order is underneath, with
 * the song open in the editor and the one on the screen marked. Click a song
 * to open it. It is the same plan the Plans tab shows, so scripture and
 * section headers planned there appear here too, quietly, in their place.
 */
export function LyricsSchedule({
  openSongId,
  liveSongId,
  onOpenSong,
  onOpenPlans,
}: {
  openSongId: string | null;
  liveSongId: string | null;
  onOpenSong: (songId: string) => void;
  onOpenPlans: () => void;
}) {
  const s = useSchedule();
  const songs = useSongList("");
  const byId = useMemo(() => new Map((songs.data ?? []).map((x) => [x.id, x])), [songs.data]);
  const dateInput = useRef<HTMLInputElement>(null);

  const days = useMemo(() => {
    const start = dayFromIso(s.today);
    return Array.from({ length: 14 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [s.today]);
  const inStrip = days.some((d) => isoDay(d) === s.day);
  const chosen = dayFromIso(s.day);
  const longDay = chosen.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  const songCount = s.items.filter((i) => i.itemType === "song").length;
  const openSong = openSongId ? byId.get(openSongId) : null;
  let n = 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Day picker */}
      <div className="border-b border-[var(--v-border)] px-2 pb-2.5 pt-2">
        <div className="v-scroll flex gap-1 overflow-x-auto pb-0.5" role="listbox" aria-label="Service day">
          {days.map((d, i) => {
            const iso = isoDay(d);
            const on = iso === s.day;
            const planned = s.plannedDays.has(iso);
            const sunday = d.getDay() === 0;
            return (
              <button
                key={iso}
                type="button"
                role="option"
                aria-selected={on}
                aria-label={`${d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}${planned ? ", has a plan" : ""}`}
                onClick={() => s.setDay(iso)}
                className={`flex w-11 shrink-0 flex-col items-center rounded-md border py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] ${
                  on
                    ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                    : "border-transparent text-[var(--v-text-dim)] hover:bg-[var(--v-surface-3)]"
                }`}
              >
                <span className={`text-[10px] font-semibold uppercase tracking-wide ${on ? "" : sunday ? "text-[var(--v-text)]" : "text-[var(--v-text-faint)]"}`}>
                  {i === 0 ? "Today" : d.toLocaleDateString(undefined, { weekday: "short" })}
                </span>
                <span className="font-display text-base font-semibold leading-tight tabular-nums">{d.getDate()}</span>
                <span className={`mt-0.5 h-1 w-1 rounded-full ${planned ? (on ? "bg-[var(--v-accent)]" : "bg-[var(--v-text-faint)]") : "bg-transparent"}`} aria-hidden="true" />
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => dateInput.current?.showPicker?.() ?? dateInput.current?.click()}
            aria-label="Pick another day"
            title="Pick another day"
            className={`relative grid w-11 shrink-0 place-items-center rounded-md border transition-colors hover:bg-[var(--v-surface-3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] ${
              inStrip ? "border-transparent text-[var(--v-text-faint)]" : "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
            }`}
          >
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            <input
              ref={dateInput}
              type="date"
              tabIndex={-1}
              aria-hidden="true"
              value={s.day}
              onChange={(e) => e.target.value && s.setDay(e.target.value)}
              className="pointer-events-none absolute inset-0 opacity-0"
            />
          </button>
        </div>
      </div>

      {/* Heading */}
      <div className="flex items-baseline gap-2 px-3 pb-1 pt-3">
        <h3 className="min-w-0 flex-1 truncate font-display text-[15px] font-semibold">{longDay}</h3>
        <span className="shrink-0 text-[12px] tabular-nums text-[var(--v-text-faint)]">
          {s.busy ? <Spinner /> : songCount === 1 ? "1 song" : `${songCount} songs`}
        </span>
      </div>
      {s.plan && <p className="truncate px-3 pb-2 text-[12px] text-[var(--v-text-faint)]">{s.plan.name}</p>}

      {/* Running order */}
      <div className="v-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {s.error ? (
          <p role="alert" className="m-1 rounded-md border border-[var(--v-live)]/40 bg-[var(--v-live-soft)] px-3 py-2.5 text-[12px] text-[var(--v-live)]">
            The schedule could not be loaded. It needs the server, like the library.
          </p>
        ) : s.loading ? (
          <div className="space-y-1.5 p-1" aria-busy="true" aria-label="Loading the schedule">
            {[0, 1, 2].map((i) => <div key={i} className="h-11 animate-pulse rounded-md bg-[var(--v-surface-2)]" />)}
          </div>
        ) : !s.items.length ? (
          <div role="status" className="flex flex-col items-center px-4 py-8 text-center">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--v-surface-2)]">
              <CalendarPlus className="h-5 w-5 text-[var(--v-text-faint)]" aria-hidden="true" />
            </div>
            <p className="mt-3 text-sm font-medium text-[var(--v-text-dim)]">Nothing scheduled yet</p>
            <p className="mt-1 text-[12px] leading-relaxed text-[var(--v-text-faint)]">
              Add the song that is open, or press <CalendarPlus className="inline h-3 w-3 align-[-1px]" aria-label="the calendar button" /> beside any song in the Library.
            </p>
          </div>
        ) : (
          <ol className="space-y-0.5">
            {s.items.map((it, i) => {
              if (it.itemType === "header") {
                return (
                  <li key={it.id} className="px-2 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
                    {it.label || "Section"}
                  </li>
                );
              }
              if (it.itemType !== "song") {
                return (
                  <li key={it.id} className="flex items-center gap-2.5 px-2 py-1.5 text-[12px] text-[var(--v-text-faint)]">
                    <span className="grid w-6 shrink-0 place-items-center">
                      {it.itemType === "scripture" ? <BookOpen className="h-3.5 w-3.5" aria-hidden="true" /> : <span className="h-px w-3 bg-current" />}
                    </span>
                    <span className="truncate">{it.itemType === "scripture" ? it.scriptureRef : it.label || "Blank"}</span>
                  </li>
                );
              }
              n += 1;
              const song = it.songId ? byId.get(it.songId) : null;
              const open = !!it.songId && it.songId === openSongId;
              const live = !!it.songId && it.songId === liveSongId;
              const title = song?.title ?? "Song not in the library";
              return (
                <li key={it.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => it.songId && onOpenSong(it.songId)}
                    aria-current={open ? "true" : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-md border-l-2 py-2 pl-2 pr-20 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] ${
                      open ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)]" : "border-transparent hover:bg-[var(--v-surface-3)]"
                    }`}
                  >
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold tabular-nums ${
                        live ? "bg-[var(--v-live)] text-white" : open ? "bg-[var(--v-accent)] text-black" : "bg-[var(--v-surface-3)] text-[var(--v-text-dim)]"
                      }`}
                    >
                      {n}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className={`truncate text-sm font-medium ${song ? "" : "italic text-[var(--v-text-faint)]"}`}>{title}</span>
                        {live && <span className="shrink-0 rounded bg-[var(--v-live)] px-1 py-px text-[9px] font-bold uppercase tracking-wide text-white">Live</span>}
                      </span>
                      <span className="block truncate text-[12px] text-[var(--v-text-faint)]">
                        {song ? (song.authors.length ? song.authors.join(", ") : song.tags.slice(0, 2).join(" · ") || "\u00a0") : "Removed from the library"}
                      </span>
                    </span>
                  </button>
                  <span className="v-row-action absolute right-1 top-1/2 flex -translate-y-1/2 items-center">
                    <IconBtn label={`Move ${title} up`} disabled={i === 0} onClick={() => s.move(i, -1)}><ArrowUp className="h-3.5 w-3.5" /></IconBtn>
                    <IconBtn label={`Move ${title} down`} disabled={i === s.items.length - 1} onClick={() => s.move(i, 1)}><ArrowDown className="h-3.5 w-3.5" /></IconBtn>
                    <IconBtn label={`Take ${title} off the schedule`} danger onClick={() => s.remove(i)}><X className="h-3.5 w-3.5" /></IconBtn>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {/* Add / open in Plans */}
      <div className="space-y-1.5 border-t border-[var(--v-border)] p-2">
        {openSong && !s.has(openSong.id) && (
          <button
            type="button"
            onClick={() => s.add(openSong.id)}
            disabled={s.busy}
            className="flex w-full items-center gap-2 rounded-md border border-dashed border-[var(--v-border)] px-2.5 py-2 text-left text-[13px] transition-colors hover:border-[var(--v-accent)] hover:text-[var(--v-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] disabled:opacity-50"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 truncate">Add <b className="font-semibold">{openSong.title}</b></span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenPlans}
          className="flex w-full items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[12px] text-[var(--v-text-faint)] transition-colors hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]"
        >
          <ListChecks className="h-3.5 w-3.5" aria-hidden="true" /> Add scripture and more in Plans
        </button>
      </div>
    </div>
  );
}

function IconBtn({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`grid h-7 w-7 place-items-center rounded text-[var(--v-text-faint)] hover:bg-[var(--v-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] disabled:opacity-30 ${
        danger ? "hover:text-[var(--v-live)]" : "hover:text-[var(--v-text)]"
      }`}
    >
      {children}
    </button>
  );
}

/** The library row's "add to schedule" button: adds to the day the Schedule shows. */
export function ScheduleSongButton({ songId, title }: { songId: string; title: string }) {
  const s = useSchedule();
  const on = s.has(songId);
  const day = dayFromIso(s.day).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        if (!on) s.add(songId);
      }}
      aria-label={on ? `${title} is scheduled for ${day}` : `Schedule ${title} for ${day}`}
      title={on ? `Scheduled for ${day}` : `Schedule for ${day}`}
      aria-pressed={on}
      className={`grid h-8 w-8 shrink-0 place-items-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] ${
        on ? "text-[var(--v-accent)]" : "v-row-action text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-accent)]"
      }`}
    >
      {on ? <CalendarCheck className="h-3.5 w-3.5" /> : <CalendarPlus className="h-3.5 w-3.5" />}
    </button>
  );
}
