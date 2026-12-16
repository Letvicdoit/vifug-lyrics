import { useEffect, useRef, useState } from "react";
import {
  AppWindow,
  ChevronLeft,
  ChevronRight,
  Globe,
  Link2,
  Monitor,
  MonitorPlay,
  MoreHorizontal,
  Pencil,
  Plus,
  Radio,
  Smartphone,
  Square,
  Trash2,
  Video,
  X,
  Film,
  ImageIcon,
} from "lucide-react";
import { captureList, useCaptureList, youtubeThumb, type CaptureItem } from "../lib/capture-list";
import { liveBus, type LiveCapture } from "../lib/live-bus";
import { getDesktopAPI } from "../lib/desktop";
import { isWebSource, parseWebSource } from "../lib/web-embed";
import { isUrlSource } from "../lib/url-stream";
import { isMediaSource, parseMediaSource } from "../lib/media-source";
import { isCastSource } from "../lib/cast";
import { SendToMultiview } from "./send-to-multiview";

/*
 * "My captures": every source the operator has added, as a row of tiles.
 * Click a tile to cue it to Preview (GO LIVE sends it, like everything else
 * in this panel); its "Go live" button skips Preview when there is no time.
 * The tile on air has a red frame and the one in Preview a green one, so the
 * state reads at a glance from across the room, with words as well as colour.
 */

const LAYOUT_LABEL = { full: "Full screen", overlay: "Words over video", pip: "Side by side" } as const;

function kindOf(c: NonNullable<LiveCapture>): { label: string; Icon: typeof Video } {
  if (isWebSource(c.sourceId)) return { label: "Web link", Icon: Globe };
  if (isUrlSource(c.sourceId)) return { label: "Camera link", Icon: Link2 };
  if (isMediaSource(c.sourceId)) return parseMediaSource(c.sourceId).kind === "image" ? { label: "Picture", Icon: ImageIcon } : { label: "Video", Icon: Film };
  if (isCastSource(c.sourceId)) return { label: "Phone", Icon: Smartphone };
  if (c.kind === "screen") return { label: "Screen", Icon: Monitor };
  if (c.kind === "window") return { label: "Window", Icon: AppWindow };
  return { label: "Camera", Icon: Video };
}

export function MyCaptures({
  live,
  pending,
  onCue,
  onAdd,
}: {
  live: LiveCapture | undefined;
  pending: LiveCapture;
  onCue: (capture: LiveCapture) => void;
  onAdd: () => void;
}) {
  const items = useCaptureList();
  const [removed, setRemoved] = useState<{ item: CaptureItem; index: number } | null>(null);
  const missing = useMissingSources(items);

  // Undo stays offered long enough to notice, then goes.
  useEffect(() => {
    if (!removed) return;
    const t = setTimeout(() => setRemoved(null), 8000);
    return () => clearTimeout(t);
  }, [removed]);

  const goLive = (c: NonNullable<LiveCapture>) => {
    liveBus().setCapture(c);
    if (pending?.sourceId === c.sourceId) onCue(null);
  };
  const remove = (it: CaptureItem) => {
    const index = items.findIndex((i) => i.id === it.id);
    captureList.remove(it.id);
    setRemoved({ item: it, index });
  };

  // On air or in Preview but not in the list (a scene, the Media Library).
  const loose = [live, pending].filter(
    (c): c is NonNullable<LiveCapture> => !!c && !items.some((i) => i.capture.sourceId === c.sourceId),
  );

  return (
    <div className="flex flex-col gap-4">
      <StatusBar live={live} pending={pending} onCue={onCue} loose={loose} />

      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
          My captures{items.length ? ` (${items.length})` : ""}
        </h3>
        {items.length > 0 && (
          <button
            type="button"
            onClick={onAdd}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-[var(--v-accent)] px-3 text-xs font-semibold text-black hover:opacity-90"
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Add capture
          </button>
        )}
      </div>

      {removed && (
        <output className="flex items-center gap-3 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-3 py-2 text-[13px]">
          <span className="min-w-0 flex-1 truncate">Removed &ldquo;{removed.item.capture.name}&rdquo;.</span>
          <button
            type="button"
            onClick={() => {
              captureList.restore(removed.item, removed.index);
              setRemoved(null);
            }}
            className="min-h-8 rounded-md border border-[var(--v-border)] px-3 text-xs font-medium hover:bg-[var(--v-surface-3)]"
          >
            Undo
          </button>
        </output>
      )}

      {items.length === 0 ? (
        <EmptyState onAdd={onAdd} />
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-3" aria-label="My captures">
          {items.map((it, i) => (
            <CaptureTile
              key={it.id}
              item={it}
              first={i === 0}
              last={i === items.length - 1}
              onAir={live?.sourceId === it.capture.sourceId}
              inPreview={pending?.sourceId === it.capture.sourceId}
              missing={missing.has(it.capture.sourceId)}
              onCue={() => onCue(it.capture)}
              onGoLive={() => goLive(it.capture)}
              onRepick={onAdd}
              onRemove={() => remove(it)}
            />
          ))}
          <li>
            <button
              type="button"
              onClick={onAdd}
              className="flex aspect-video w-full flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed border-[var(--v-border)] text-[13px] text-[var(--v-text-muted)] transition-colors hover:border-[var(--v-accent)] hover:text-[var(--v-text)]"
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
              Add capture
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-[var(--v-border)] px-6 py-10 text-center">
      <div className="grid h-14 w-14 place-items-center rounded-2xl bg-[var(--v-surface-2)]">
        <MonitorPlay className="h-7 w-7 text-[var(--v-text-faint)]" aria-hidden="true" />
      </div>
      <div className="max-w-sm">
        <p className="font-display text-lg font-semibold">Add your cameras and screens</p>
        <p className="mt-1 text-sm text-[var(--v-text-faint)]">
          Add every camera, capture card, screen, window, phone or YouTube link you use. They stay here, so on Sunday
          you switch between them with one click.
        </p>
      </div>
      <button
        type="button"
        onClick={onAdd}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-[var(--v-accent)] px-4 text-sm font-semibold text-black hover:opacity-90"
      >
        <Plus className="h-4 w-4" aria-hidden="true" /> Add capture
      </button>
    </div>
  );
}

/** What is on air and in Preview right now, with the way to take each off. */
function StatusBar({
  live,
  pending,
  onCue,
  loose,
}: {
  live: LiveCapture | undefined;
  pending: LiveCapture;
  onCue: (c: LiveCapture) => void;
  loose: NonNullable<LiveCapture>[];
}) {
  if (!live && !pending) return null;
  const save = (c: NonNullable<LiveCapture>) =>
    loose.some((l) => l.sourceId === c.sourceId) ? (
      <button
        type="button"
        onClick={() => captureList.add(c)}
        className="min-h-8 rounded-md border border-[var(--v-border)] px-2.5 text-xs hover:bg-[var(--v-surface-3)]"
      >
        Keep in my captures
      </button>
    ) : null;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {live && (
        <div className="flex items-center gap-2 rounded-md border border-[var(--v-live)] bg-[var(--v-live-soft)] px-3 py-2">
          <span className="rounded bg-[var(--v-live)] px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-white">LIVE</span>
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium" title={live.name}>{live.name}</span>
          {save(live)}
          <button
            type="button"
            onClick={() => liveBus().setCapture(null)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-[var(--v-live)] px-2.5 text-xs font-medium text-[var(--v-live)] hover:bg-[var(--v-surface)]"
          >
            <Square className="h-3.5 w-3.5" aria-hidden="true" /> Stop
          </button>
        </div>
      )}
      {pending && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-600/60 bg-emerald-600/10 px-3 py-2">
          <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-white">PREVIEW</span>
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium" title={pending.name}>{pending.name}</span>
          {save(pending)}
          <button
            type="button"
            onClick={() => onCue(null)}
            aria-label={`Remove ${pending.name} from Preview`}
            title="Remove from Preview"
            className="grid h-8 w-8 place-items-center rounded-md border border-[var(--v-border)] text-[var(--v-text-faint)] hover:bg-[var(--v-surface)] hover:text-[var(--v-text)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

function CaptureTile({
  item,
  first,
  last,
  onAir,
  inPreview,
  missing,
  onCue,
  onGoLive,
  onRepick,
  onRemove,
}: {
  item: CaptureItem;
  first: boolean;
  last: boolean;
  onAir: boolean;
  inPreview: boolean;
  missing: boolean;
  onCue: () => void;
  onGoLive: () => void;
  onRepick: () => void;
  onRemove: () => void;
}) {
  const c = item.capture;
  const { label, Icon } = kindOf(c);
  // Offline, a YouTube still cannot load: fall back to the icon.
  const [thumbFailed, setThumbFailed] = useState(false);
  const thumb = thumbFailed ? null : item.thumb ?? (isWebSource(c.sourceId) ? youtubeThumb(parseWebSource(c.sourceId).url) : null);
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(c.name);
  const menuRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  // Rename was asked for: put the cursor in the name, ready to type.
  useEffect(() => {
    if (renaming) nameRef.current?.select();
  }, [renaming]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  const frame = onAir
    ? "border-[var(--v-live)]"
    : inPreview
      ? "border-emerald-500"
      : "border-[var(--v-border)] hover:border-[var(--v-text-faint)]";

  const finishRename = () => {
    captureList.rename(item.id, name);
    setRenaming(false);
  };

  return (
    <li className={`relative flex flex-col rounded-lg border-2 bg-[var(--v-surface-2)] transition-colors ${frame}`}>
      <button
        type="button"
        onClick={missing ? onRepick : onCue}
        onDoubleClick={missing ? undefined : onGoLive}
        aria-label={missing ? `${c.name} is not open now. Add it again` : `Cue ${c.name} to Preview`}
        title={missing ? "Not found on this computer now. Open it, then add it again." : "Click to cue to Preview. Double-click to go live."}
        className="relative block aspect-video w-full overflow-hidden rounded-t-[6px] bg-black"
      >
        {thumb ? (
          <img src={thumb} alt="" onError={() => setThumbFailed(true)} className={`h-full w-full object-cover ${missing ? "opacity-40" : ""}`} />
        ) : (
          <span className="grid h-full w-full place-items-center text-[var(--v-text-faint)]">
            <Icon className="h-8 w-8" aria-hidden="true" />
          </span>
        )}
        {(onAir || inPreview) && (
          <span
            className={`absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-white ${onAir ? "bg-[var(--v-live)]" : "bg-emerald-600"}`}
          >
            {onAir ? "LIVE" : "PREVIEW"}
          </span>
        )}
        {missing && (
          <span className="absolute inset-x-0 bottom-0 bg-black/75 px-2 py-1 text-[12px] text-amber-300">
            Not found. Click to add it again
          </span>
        )}
      </button>

      <div className="flex items-start gap-1 p-2">
        <div className="min-w-0 flex-1">
          {renaming ? (
            <input
              ref={nameRef}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={finishRename}
              onKeyDown={(e) => {
                if (e.key === "Enter") finishRename();
                if (e.key === "Escape") {
                  setName(c.name);
                  setRenaming(false);
                }
              }}
              aria-label="Capture name"
              className="w-full rounded border border-[var(--v-accent)] bg-[var(--v-surface-3)] px-1.5 py-0.5 text-[13px] outline-none"
            />
          ) : (
            <p className="truncate text-[13px] font-medium" title={c.name}>{c.name}</p>
          )}
          <p className="mt-0.5 flex items-center gap-1 truncate text-[12px] text-[var(--v-text-faint)]">
            <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
            {label} · {LAYOUT_LABEL[c.layout ?? "full"]}
          </p>
        </div>

        {!onAir && !missing && (
          <button
            type="button"
            onClick={onGoLive}
            aria-label={`Put ${c.name} live now`}
            title="Go live now, skipping Preview"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-[var(--v-live)] hover:bg-[var(--v-live-soft)]"
          >
            <Radio className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenu((m) => !m)}
            aria-haspopup="menu"
            aria-expanded={menu}
            aria-label={`More for ${c.name}`}
            className="grid h-8 w-8 place-items-center rounded-md text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]"
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>
          {menu && (
            <div
              role="menu"
              aria-label={`${c.name} options`}
              className="absolute right-0 top-[calc(100%+4px)] z-40 w-52 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface)] p-1.5 shadow-xl"
            >
              <MenuItem icon={Pencil} onClick={() => { setMenu(false); setName(c.name); setRenaming(true); }}>
                Rename
              </MenuItem>
              <MenuItem icon={ChevronLeft} disabled={first} onClick={() => captureList.move(item.id, -1)}>
                Move earlier
              </MenuItem>
              <MenuItem icon={ChevronRight} disabled={last} onClick={() => captureList.move(item.id, 1)}>
                Move later
              </MenuItem>
              <div className="my-1 px-1">
                <SendToMultiview align="right" item={() => ({ kind: "capture", label: c.name, sourceId: c.sourceId })} />
              </div>
              <div className="my-1 border-t border-[var(--v-border)]" />
              <MenuItem
                icon={Trash2}
                danger
                disabled={onAir}
                title={onAir ? "Stop it first: it is on the screen" : undefined}
                onClick={() => { setMenu(false); onRemove(); }}
              >
                Remove from my captures
              </MenuItem>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

function MenuItem({
  icon: Icon,
  children,
  onClick,
  disabled,
  danger,
  title,
}: {
  icon: typeof Video;
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 text-left text-[13px] hover:bg-[var(--v-surface-3)] disabled:cursor-not-allowed disabled:opacity-40 ${danger ? "text-[var(--v-live)]" : "text-[var(--v-text)]"}`}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {children}
    </button>
  );
}

/**
 * Screens and windows are named by an id that only lasts while that window is
 * open (and, for windows, only until the app restarts). Ask the desktop app
 * which are open now, so a tile can say "add it again" instead of failing
 * silently on GO LIVE.
 */
function useMissingSources(items: CaptureItem[]): Set<string> {
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const desktop = getDesktopAPI();
  const desktopIds = items
    .filter((i) => i.capture.kind !== "camera" && !isWebSource(i.capture.sourceId) && !isUrlSource(i.capture.sourceId) && !isMediaSource(i.capture.sourceId) && !isCastSource(i.capture.sourceId))
    .map((i) => i.capture.sourceId);
  const key = desktopIds.join("|");
  useEffect(() => {
    if (!desktop?.listCaptureSources || !desktopIds.length) {
      setMissing(new Set());
      return;
    }
    let cancelled = false;
    const check = async () => {
      try {
        const open = new Set((await desktop.listCaptureSources!()).map((s) => s.id));
        if (!cancelled) setMissing(new Set(desktopIds.filter((id) => !open.has(id))));
      } catch {
        /* keep the last answer */
      }
    };
    void check();
    const t = setInterval(() => void check(), 10000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktop, key]);
  return missing;
}
