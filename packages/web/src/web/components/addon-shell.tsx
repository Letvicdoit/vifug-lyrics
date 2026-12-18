import { useEffect, useState, type ReactNode } from "react";
import { Download, ExternalLink } from "lucide-react";
import { addonById, type AddonId } from "../lib/addons";
import { canInstall, isInstalled, nativeAppLink, promptInstall, subscribeInstall, wantsNativeApp } from "../lib/pwa";
import { isDesktop } from "../lib/desktop";
import { LanguagePick } from "./language-pick";

/**
 * The frame every add-on app shares: its icon and name, a way to install it
 * where the browser offers one, and a way back to the whole of Vifug.
 */
export function AddonShell({ id, children, actions }: { id: AddonId; children: ReactNode; actions?: ReactNode }) {
  const a = addonById(id);
  const [installable, setInstallable] = useState(canInstall());
  useEffect(() => subscribeInstall(() => setInstallable(canInstall())), []);
  useEffect(() => {
    document.title = a.name;
  }, [a.name]);
  const standalone = isInstalled() || isDesktop();

  return (
    <div className="flex h-screen flex-col bg-[var(--v-bg)] text-[var(--v-text)]" style={{ ["--addon" as string]: a.color }}>
      <header className="flex flex-wrap items-center gap-3 border-b border-[var(--v-border)] bg-[var(--v-surface)] px-4 py-2.5">
        <img src={a.icon} alt="" className="h-8 w-8 rounded-lg" />
        <div className="min-w-0">
          <h1 className="text-[15px] font-semibold leading-tight tracking-tight">{a.name}</h1>
          <p className="truncate text-[11px] text-[var(--v-text-faint)]">{a.tagline} · part of Vifug</p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {actions}
          <LanguagePick />
          {!standalone && installable && (
            <button
              type="button"
              onClick={() => void promptInstall()}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-3 text-[12px] font-semibold text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              style={{ background: a.color }}
            >
              <Download className="h-3.5 w-3.5" /> Install {a.name}
            </button>
          )}
          {!standalone && !installable && wantsNativeApp() && (
            <a
              href={nativeAppLink().href}
              target="_blank"
              rel="noreferrer"
              title="Full screen with its own icon. Choose My Vifug computer, then this add-on."
              className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-3 text-[12px] font-semibold text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              style={{ background: a.color }}
            >
              <Download className="h-3.5 w-3.5" /> Get the app
            </a>
          )}
          {!isDesktop() && (
            <a
              href="#/"
              className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-[var(--v-border)] px-3 text-[12px] text-[var(--v-text-dim)] hover:text-[var(--v-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Open Vifug
            </a>
          )}
        </div>
      </header>
      <main className="min-h-0 flex-1 overflow-auto">{children}</main>
    </div>
  );
}
