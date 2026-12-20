import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  useCreatePlaylist, usePlaylist, usePlaylists, useSavePlaylistItems,
  type DraftItem, type Playlist, type PlaylistItem,
} from "./use-playlists";

/**
 * The lyrics schedule: the songs planned for one service day.
 *
 * It is the service plan for that date - the same one the Plans tab edits -
 * so a song scheduled here is in the plan there and the other way round.
 * Scheduling onto a day that has no plan yet makes one for it.
 */

/** "2026-12-20" in this computer's own time zone (not UTC). */
export const isoDay = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
export const dayFromIso = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
};

/* The chosen day is shared by the Schedule tab and the library's
   "add to schedule" buttons, so both act on the same service. */
let chosen: string | null = null;
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
export const setScheduleDay = (iso: string) => {
  chosen = iso;
  listeners.forEach((l) => l());
};

/** The plan for a day: the one dated that day, the newest if there are several. */
export function planForDay(plans: Playlist[] | undefined, iso: string): Playlist | null {
  const on = (plans ?? []).filter((p) => p.serviceDate === iso);
  on.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return on[0] ?? null;
}

/** The first day from today that has a plan, else today: where the schedule opens. */
export function nextPlannedDay(plans: Playlist[] | undefined, today: string): string {
  const upcoming = (plans ?? []).map((p) => p.serviceDate).filter((d): d is string => !!d && d >= today).sort();
  return upcoming[0] ?? today;
}

const toDraft = (it: PlaylistItem): DraftItem => ({
  itemType: it.itemType,
  songId: it.songId,
  scriptureRef: it.scriptureRef,
  scriptureVersion: it.scriptureVersion,
  label: it.label,
});

export function useSchedule() {
  const plans = usePlaylists();
  const today = isoDay(new Date());
  const picked = useSyncExternalStore(subscribe, () => chosen, () => null);
  const day = picked ?? nextPlannedDay(plans.data, today);
  const plan = planForDay(plans.data, day);
  const detail = usePlaylist(plan?.id ?? null);
  const create = useCreatePlaylist();
  const save = useSavePlaylistItems();

  const items = useMemo(() => (plan ? detail.data?.items ?? [] : []), [plan, detail.data]);
  const plannedDays = useMemo(() => new Set((plans.data ?? []).map((p) => p.serviceDate).filter(Boolean) as string[]), [plans.data]);

  const write = useCallback(
    (next: DraftItem[]) => {
      if (plan) {
        save.mutate({ id: plan.id, items: next });
        return;
      }
      const date = dayFromIso(day);
      const name = `${date.toLocaleDateString(undefined, { weekday: "long" })} service`;
      create.mutate({ name, serviceDate: day }, { onSuccess: (d) => save.mutate({ id: d.id, items: next }) });
    },
    [plan, day, save, create],
  );

  const drafts = items.map(toDraft);
  return {
    day,
    today,
    setDay: setScheduleDay,
    plan,
    items,
    plannedDays,
    loading: plans.isLoading || (!!plan && detail.isLoading),
    error: plans.isError || detail.isError,
    busy: save.isPending || create.isPending,
    has: (songId: string) => items.some((i) => i.itemType === "song" && i.songId === songId),
    add: (songId: string) => write([...drafts, { itemType: "song", songId }]),
    remove: (index: number) => write(drafts.filter((_, i) => i !== index)),
    move: (index: number, dir: -1 | 1) => {
      const j = index + dir;
      if (j < 0 || j >= drafts.length) return;
      const next = [...drafts];
      [next[index], next[j]] = [next[j]!, next[index]!];
      write(next);
    },
  };
}
