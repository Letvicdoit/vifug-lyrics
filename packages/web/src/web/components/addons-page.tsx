import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Apple, Download, ExternalLink, Monitor, Smartphone, X } from "lucide-react";
import { ADDONS, addonDownload, addonOn, openAddon, type Addon } from "../lib/addons";
import { useSettings, useUpdateSettings } from "../hooks/use-settings";
import { useDesktop } from "../hooks/use-desktop";
import { useNetworkOrigin } from "../hooks/use-network-origin";
import { isTabletShell } from "../lib/tablet-shell";
import { ANDROID_APP_URL, IOS_APP_HELP } from "../lib/pwa";

/**
 * Add-ons: VLyrics, VTheme and Vlume, each opened from here, installed on this
 * device, or downloaded as a desktop app of its own. Shown as a dialog on the
 * operator screen and as the page at #/addons.
 */
export function AddonsContent() {
  const desktop = useDesktop();
  const { networkOrigin } = useNetworkOrigin(desktop);
  // The tablet and phone app has all three inside it: no installers to offer.
  const inApp = isTabletShell();
  if (inApp) {
    return (
      <div className="space-y-4">
        <p className="max-w-2xl text-sm text-[var(--v-text-dim)]">
          All three are inside this app. Each opens in place; <b>Open Vifug</b> at the top brings you back. They use
          the same songs, themes, media and screens as the rest of Vifug, and the screen plugged into this device shows
          what they put up.
        </p>
        <div className="grid gap-3 lg:grid-cols-3">
          {ADDONS.map((a) => (
            <AddonCard key={a.id} addon={a} phoneUrl="" inApp />
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <p className="max-w-2xl text-sm text-[var(--v-text-dim)]">
        Three parts of Vifug that also work as apps of their own. Each opens from its own icon, but it is still
        Vifug underneath: the same songs, themes, media and screens, so whatever you do in one is in the others at
        once.
      </p>
      <div className="grid gap-3 lg:grid-cols-3">
        {ADDONS.map((a) => (
          <AddonCard key={a.id} addon={a} phoneUrl={`${networkOrigin}/#${a.route}`} />
        ))}
      </div>
      <details className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-3 text-[12px] text-[var(--v-text-dim)]">
        <summary className="cursor-pointer font-semibold text-[var(--v-text)]">How the desktop add-ons work with Vifug</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Install Vifug first, then any add-on. The add-on uses Vifug's own library on this computer.</li>
          <li>With Vifug open, starting an add-on opens its window inside the running Vifug.</li>
          <li>With Vifug closed, the add-on starts Vifug's server by itself and shows only its own window. Screens, phones and the remote connect exactly as they do to Vifug.</li>
          <li>Vifug already has all three: the add-on installers only give each one its own icon in the Start menu, Dock or app list.</li>
        </ul>
      </details>
    </div>
  );
}

function AddonCard({ addon: a, phoneUrl, inApp = false }: { addon: Addon; phoneUrl: string; inApp?: boolean }) {
  const dl = (os: "windows" | "mac" | "linux", label: string, Icon: typeof Monitor) => (
    <a
      href={addonDownload(a.id, os)}
      target="_blank"
      rel="noreferrer"
      className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-[var(--v-border)] px-2.5 text-[12px] text-[var(--v-text-dim)] hover:border-[var(--v-text-faint)] hover:text-[var(--v-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]"
    >
      <Icon className="h-3.5 w-3.5" aria-hidden /> {label}
    </a>
  );
  // Whether this add-on is part of this Vifug (Settings › Add-ons): one left
  // out is hidden from the menus but can still be opened from here.
  const { data: settings } = useSettings();
  const update = useUpdateSettings();
  const on = addonOn(settings, a.id);
  return (
    <article className={`flex flex-col rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-2)] p-4 ${on ? "" : "opacity-75"}`}>
      <div className="flex items-center gap-3">
        <img src={a.icon} alt="" className={`h-11 w-11 rounded-xl ${on ? "" : "grayscale"}`} />
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold tracking-tight">{a.name}</h3>
          <p className="text-[12px]" style={{ color: a.color }}>{a.tagline}</p>
        </div>
      </div>
      {settings && (
        <label className="mt-3 flex min-h-9 cursor-pointer items-center gap-2 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 text-[13px]">
          <input
            type="checkbox"
            checked={on}
            onChange={(e) => update.mutate({ ...settings, addons: { ...(settings.addons ?? {}), [a.id]: e.target.checked } })}
            style={{ accentColor: a.color }}
          />
          <span className="font-medium">Include in my Vifug</span>
          <span className="ml-auto text-[11px] text-[var(--v-text-faint)]">{on ? "In the menus" : "Hidden"}</span>
        </label>
      )}
      <p className="mt-3 flex-1 text-[13px] leading-relaxed text-[var(--v-text-dim)]">{a.blurb}</p>
      <button
        type="button"
        onClick={() => openAddon(a.id)}
        className="mt-4 inline-flex min-h-10 items-center justify-center gap-2 rounded-lg text-sm font-semibold text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        style={{ background: a.color }}
      >
        <ExternalLink className="h-4 w-4" /> Open {a.name}
      </button>
      {!inApp && (
        <>
      <p className="mb-1.5 mt-4 text-[10px] font-semibold uppercase tracking-wider text-[var(--v-text-faint)]">Download for your computer</p>
      <div className="flex flex-wrap gap-1.5">
        {dl("windows", "Windows", Monitor)}
        {dl("mac", "Mac", Apple)}
        {dl("linux", "Linux", Download)}
      </div>
      <p className="mb-1 mt-4 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--v-text-faint)]">
        <Smartphone className="h-3 w-3" aria-hidden /> On a phone or tablet
      </p>
      <p className="text-[12px] text-[var(--v-text-dim)]">
        Install the Vifug app (
        <a href={ANDROID_APP_URL} target="_blank" rel="noreferrer" className="underline hover:text-[var(--v-text)]">Android</a>,{" "}
        <a href={IOS_APP_HELP} target="_blank" rel="noreferrer" className="underline hover:text-[var(--v-text)]">iPhone and iPad</a>
        ), choose <b>My Vifug computer</b>, type <span className="select-all break-all font-mono text-[var(--v-text)]">{phoneUrl.replace(/^https?:\/\//, "").replace(/\/#.*$/, "")}</span>{" "}
        and pick <b>{a.name}</b>. Or open <span className="select-all break-all font-mono text-[var(--v-text)]">{phoneUrl}</span> in the browser and add it to the home screen.
      </p>
        </>
      )}
    </article>
  );
}

/** Add-ons in a dialog over the operator screen. */
export function AddonsDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // A portal: the operator's top bar is a containing block for fixed children.
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center overscroll-contain bg-black/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add-ons"
        onClick={(e) => e.stopPropagation()}
        className="v-scroll max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-[var(--v-border)] bg-[var(--v-surface)] p-5 text-[var(--v-text)]"
      >
        <div className="mb-3 flex items-center">
          <h2 className="text-lg font-semibold tracking-tight">Add-ons</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="ml-auto grid h-8 w-8 place-items-center rounded-md text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <AddonsContent />
      </div>
    </div>,
    document.body,
  );
}

/** #/addons: the same, as a page. */
export default function AddonsPage() {
  useEffect(() => {
    document.title = "Vifug add-ons";
  }, []);
  return (
    <div className="min-h-screen bg-[var(--v-bg)] p-6 text-[var(--v-text)]">
      <div className="mx-auto max-w-5xl">
        <div className="mb-4 flex items-center gap-3">
          <h1 className="text-xl font-semibold tracking-tight">Add-ons</h1>
          <a href="#/" className="ml-auto text-[12px] text-[var(--v-text-dim)] underline hover:text-[var(--v-text)]">Back to Vifug</a>
        </div>
        <AddonsContent />
      </div>
    </div>
  );
}
