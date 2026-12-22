import { useEffect, useRef } from "react";
import { Palette, Blocks, Check } from "lucide-react";
import type { AppSettings } from "../hooks/use-settings";
import { useSettings, useUpdateSettings } from "../hooks/use-settings";
import { ADDONS, addonOn, openAddon, openLyricLooks, type AddonId } from "../lib/addons";
import { getDesktopAPI } from "../lib/desktop";
import { VButton } from "./bits";

type AddonChoice = Partial<Record<AddonId, boolean>>;

function Card({ title, icon: Icon, children }: { title: string; icon: typeof Palette; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-2)] shadow-sm">
      <div className="flex items-center gap-2 border-b border-[var(--v-border)] bg-[var(--v-surface-3)] px-4 py-2.5">
        <Icon className="h-4 w-4 text-[var(--v-accent)]" />
        <h3 className="text-sm font-semibold tracking-tight text-[var(--v-accent)]">{title}</h3>
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

/**
 * The three add-ons as ticks: in Settings › Add-ons and in the welcome dialog,
 * so the choice made on first run (or in the Windows installer) can be changed.
 */
export function AddonChecklist({
  value,
  onChange,
  compact = false,
}: {
  value: AddonChoice | null | undefined;
  onChange: (next: AddonChoice) => void;
  compact?: boolean;
}) {
  return (
    <ul className={compact ? "space-y-1.5" : "space-y-2"}>
      {ADDONS.map((a) => {
        const on = value?.[a.id] !== false;
        return (
          <li key={a.id}>
            <label
              className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 ${compact ? "py-2" : "py-2.5"} transition-colors ${
                on ? "border-[var(--v-border)] bg-[var(--v-surface-3)]" : "border-[var(--v-border)] bg-transparent opacity-70"
              }`}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={on}
                onChange={(e) => onChange({ ...(value ?? {}), [a.id]: e.target.checked })}
              />
              <span
                aria-hidden
                className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border ${on ? "border-transparent text-black" : "border-[var(--v-border)]"}`}
                style={on ? { background: a.color } : undefined}
              >
                {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>
              <img src={a.icon} alt="" className="h-8 w-8 shrink-0 rounded-lg" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[var(--v-text)]">{a.name}</span>
                <span className="block text-xs text-[var(--v-text-dim)]">{a.tagline}</span>
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

/** Settings › Add-ons: which of VLyrics, VTheme and Vlume this Vifug has. */
export function AddonsSettings({
  settings,
  patchSettings,
}: {
  settings: AppSettings | undefined;
  patchSettings: (p: Partial<AppSettings>) => void;
}) {
  return (
    <div className="space-y-4">
      <Card title="Include in my Vifug" icon={Blocks}>
        <p className="mb-3 text-sm text-[var(--v-text-dim)]">
          Vifug comes with three add-ons. Tick the ones you want: each one ticked has its place in the menus, its own window
          and its own icon. One left out is hidden, and you can tick it again here at any time. Nothing is deleted.
        </p>
        <AddonChecklist value={settings?.addons} onChange={(addons) => patchSettings({ addons })} />
        <p className="mt-3 text-[12px] text-[var(--v-text-faint)]">
          Each add-on can also be installed as an app of its own from the Add-ons page.
        </p>
      </Card>
    </div>
  );
}

/** Settings › VTheme: where the theme designer (Vifug Studio) opens from. */
export function VThemeSettings() {
  return (
    <div className="space-y-4">
      <Card title="VTheme: the theme designer" icon={Palette}>
        <p className="text-sm text-[var(--v-text-dim)]">
          VTheme is Vifug Studio: design themes, lyric looks and songs with a look of their own, and save them as .vtheme and
          .vsong files to carry to another computer. It opens in a window of its own; what you make there shows up here to pick.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <VButton variant="primary" onClick={() => openAddon("vtheme")}>
            <Palette className="h-4 w-4" /> Open VTheme
          </VButton>
          <VButton onClick={openLyricLooks}>Open on Lyric looks</VButton>
        </div>
      </Card>
    </div>
  );
}

const sameChoice = (a: AddonChoice, b: AddonChoice) => ADDONS.every((x) => (a[x.id] !== false) === (b[x.id] !== false));

/**
 * Keeps the desktop app's Window menu and taskbar / Dock menu to the add-ons
 * this Vifug has, and, the first time, takes the choice made in the Windows
 * installer into the settings.
 */
export function AddonsSync() {
  const { data: settings } = useSettings();
  const update = useUpdateSettings();
  const seeded = useRef(false);
  const desktop = getDesktopAPI();

  useEffect(() => {
    if (!settings || seeded.current || !desktop?.addonsInstallChoice) return;
    seeded.current = true;
    void Promise.all([desktop.addonsInstallChoice(), desktop.addonsInstallChoiceId?.() ?? null]).then(([choice, id]) => {
      if (!choice) return;
      if (id) {
        // A new answer from the installer wins over what the app had: the
        // person just unticked Vlume, so Vlume goes, even on a PC where Vifug
        // was set up before. Taken once; after that Settings › Add-ons rules.
        if (settings.addonsInstallId === id) return;
        update.mutate({ ...settings, addons: { ...(settings.addons ?? {}), ...choice }, addonsInstallId: id });
        return;
      }
      // An older installer, which gave no id: only on a first setup.
      if (settings.addons) return;
      update.mutate({ ...settings, addons: choice });
    });
  }, [settings, desktop, update]);

  const choice: AddonChoice = {};
  for (const a of ADDONS) choice[a.id] = addonOn(settings, a.id);
  const key = JSON.stringify(choice);
  const sent = useRef<AddonChoice | null>(null);
  useEffect(() => {
    if (!settings || !desktop?.setAddons) return;
    const next = JSON.parse(key) as AddonChoice;
    if (sent.current && sameChoice(sent.current, next)) return;
    sent.current = next;
    void desktop.setAddons(next);
  }, [key, settings, desktop]);
  return null;
}
