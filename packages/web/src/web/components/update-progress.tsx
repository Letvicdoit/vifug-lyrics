import type { useUpdateCheck } from "../hooks/use-update-check";

type Install = ReturnType<typeof useUpdateCheck>["install"];

function mb(n: number): string {
  return `${Math.round(n / 1_000_000)} MB`;
}

/** 0-100 while downloading, else null. */
export function downloadPercent(install: Install): number | null {
  if (install.phase !== "downloading") return null;
  if (!install.total) return null;
  return Math.min(100, Math.round((install.received / install.total) * 100));
}

/** One line saying where an in-app update has got to. */
export function installText(install: Install): string {
  switch (install.phase) {
    case "downloading": {
      const pct = downloadPercent(install);
      return pct === null
        ? `Downloading the update… ${install.received ? mb(install.received) : ""}`.trim()
        : `Downloading the update… ${pct}% (${mb(install.received)} of ${mb(install.total!)})`;
    }
    case "ready":
      return "The update is ready. Vifug will close, install it and open again by itself, in about a minute.";
    case "installing":
      return "Closing Vifug to install the update. It opens again by itself.";
    case "error":
      return install.message;
    default:
      return "";
  }
}

export function DownloadBar({ install, className = "" }: { install: Install; className?: string }) {
  if (install.phase !== "downloading") return null;
  const pct = downloadPercent(install);
  return (
    <div
      role="progressbar"
      aria-label="Downloading the update"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct ?? undefined}
      className={`h-1.5 w-full overflow-hidden rounded-full bg-[var(--v-surface-3)] ${className}`}
    >
      <div
        className={`h-full rounded-full bg-[var(--v-accent)] transition-[width] duration-300 ${pct === null ? "w-1/3 animate-pulse" : ""}`}
        style={pct === null ? undefined : { width: `${pct}%` }}
      />
    </div>
  );
}
