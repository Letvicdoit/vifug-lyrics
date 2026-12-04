import { useEffect, useMemo, useState } from "react";
import { Cast, Check, Copy, Loader2, MonitorSmartphone, RefreshCw, Tv, X } from "lucide-react";
import QRCode from "qrcode";
import { VButton } from "./bits";
import { useDialog } from "../hooks/use-dialog";
import type { useDesktop } from "../hooks/use-desktop";
import { useNetworkOrigin } from "../hooks/use-network-origin";
import { isEmbeddedApp, networkOrigin, networkProblem } from "../lib/tablet-shell";
import { TV_QUALITIES, useTvCaster, type TvCastQuality } from "../hooks/use-tv-caster";

/**
 * "Cast" - show the live screen on another device.
 *
 *  1. A smart TV on the same Wi-Fi, found by scanning (DLNA, the way the OBS
 *     plugin Vcast does it). Pick the TV and the live picture is sent to it as
 *     a video stream. Desktop app only: it needs ffmpeg and the local network.
 *
 *  2. A tablet, a phone, or a TV's browser. These open the projector (or stage)
 *     page from this computer's address and draw the live slide themselves, so
 *     the picture is sharp at any size and costs almost nothing on the Wi-Fi.
 *     It is the same page a projector uses; only the way to it (a QR code and
 *     a link) is new.
 *
 *  3. A TV that does neither. The computer's own wireless display (Windows
 *     "Cast", Mac AirPlay) makes the TV another screen, which Vifug already
 *     sends the live output to, and Chrome's "Cast tab" does the same for a
 *     Chromecast. Those are the operating system's and Chrome's features, so
 *     the dialog explains the steps rather than pretending to be them.
 */
type Target = "live" | "stage";

const TARGETS: { id: Target; label: string; hash: string; hint: string }[] = [
  { id: "live", label: "Live output", hash: "#/projector", hint: "The words and pictures on the main screen." },
  { id: "stage", label: "Stage display", hint: "Current and next slide, for someone on the platform.", hash: "#/stage" },
];

export function CastDialog({
  desktop,
  onClose,
}: {
  desktop: ReturnType<typeof useDesktop>;
  onClose: () => void;
}) {
  const dialog = useDialog();
  const { lanIps, lanDetails, port, localOrigin } = useNetworkOrigin(desktop);
  const [target, setTarget] = useState<Target>("live");
  const [ip, setIp] = useState<string | null>(null);
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const tv = useTvCaster();
  const [tvQuality, setTvQuality] = useState<TvCastQuality>(TV_QUALITIES[0]!);
  const [pickedTv, setPickedTv] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  /**
   * The address another device can reach. In the desktop app this computer's
   * Wi-Fi address (127.0.0.1 is only reachable from itself); anywhere else the
   * page's own address already is the public one.
   */
  const chosenIp = ip ?? lanIps[0] ?? null;
  const embeddedApp = isEmbeddedApp();
  // The tablet app serves other devices from its own network address.
  const [tabletOrigin, setTabletOrigin] = useState<string | null>(null);
  const [tabletChecked, setTabletChecked] = useState(false);
  useEffect(() => {
    if (!embeddedApp) return;
    void networkOrigin().then((o) => {
      setTabletOrigin(o);
      setTabletChecked(true);
    });
  }, [embeddedApp]);
  const origin = desktop
    ? chosenIp
      ? `http://${chosenIp}:${port}`
      : ""
    : embeddedApp
      ? (tabletOrigin ?? "")
      : localOrigin;
  const hash = TARGETS.find((t) => t.id === target)!.hash;
  const url = origin ? `${origin}/${hash}` : "";
  /**
   * Where this copy of Vifug is running decides what Cast can offer.
   *  - the tablet app on its own: nothing else on the network can reach it, so
   *    there is no address to give, and no TVs to scan from here;
   *  - the website (app.vifug.com): the link works from any network, because
   *    the live screen travels through the internet, not the local Wi-Fi;
   *  - the desktop app: everything below.
   */
  const embedded = isEmbeddedApp();
  const online = !desktop && !embedded && /^https:\/\//.test(origin) && !/\/\/(localhost|127\.)/.test(origin);
  const label = (addr: string) => lanDetails.find((d) => d.address === addr)?.adapter ?? "";

  useEffect(() => {
    if (!url) {
      setQr("");
      return;
    }
    let off = false;
    void QRCode.toDataURL(url, { margin: 1, width: 240, color: { dark: "#0a0a0c", light: "#ffffff" } }).then(
      (d) => !off && setQr(d),
    );
    return () => {
      off = true;
    };
  }, [url]);

  const copy = () => {
    if (!url) return;
    void navigator.clipboard?.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  const typed = useMemo(() => (url ? url.replace(/^https?:\/\//, "").replace("/#", "/#") : ""), [url]);

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/70 p-4" onClick={onClose}>
      <div
        ref={dialog.ref}
        {...dialog.dialogProps}
        aria-labelledby="cast-dialog-title"
        onClick={(e) => e.stopPropagation()}
        className="focus:outline-none flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--v-border)] bg-[var(--v-surface)] shadow-2xl"
      >
        <div className="flex items-start gap-3 border-b border-[var(--v-border)] px-5 py-4">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[var(--v-accent)] to-[var(--v-accent-2)] text-black">
            <Cast className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="cast-dialog-title" className="font-display text-base font-semibold">
              Cast the live screen
            </h2>
            <p className="text-[12px] text-[var(--v-text-faint)]">
              Show what is live on a tablet, a phone or a TV. They follow every slide as it changes.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 rounded-md p-1 text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="v-scroll min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {embedded ? (
            <section>
              <h3 className="mb-1 flex items-center gap-2 text-[13px] font-semibold">
                <Tv className="h-4 w-4 text-[var(--v-accent)]" /> Show this on a projector or TV
              </h3>
              <p className="text-[12.5px] leading-relaxed text-[var(--v-text-dim)]">
                Plug the tablet into the projector or TV with an HDMI or USB-C cable: the live screen opens there by
                itself and the tablet stays your control screen. The controls are in Settings, About, Vifug tablet app.
              </p>
              <p className="mt-3 text-[12.5px] leading-relaxed text-[var(--v-text-dim)]">
                Without a cable: install <b>Vifug TV</b> on an Android TV and it finds this tablet by itself, or open
                the link below on any phone, tablet or TV browser on the same Wi-Fi. Keep Vifug open on this tablet.
              </p>
            </section>
          ) : (
            <>
          {/* 1. A smart TV, found by scanning */}
          {tv.supported ? (
            <section>
              <h3 className="mb-1 flex items-center gap-2 text-[13px] font-semibold">
                <Tv className="h-4 w-4 text-[var(--v-accent)]" /> Smart TV
              </h3>
              <p className="mb-3 text-[12.5px] leading-relaxed text-[var(--v-text-dim)]">
                Scan for TVs on this Wi-Fi, pick one, and the live screen is sent to it. Turn the TV on first. It needs
                to support DLNA, which many smart TVs call screen share or media sharing.
              </p>

              <div className="mb-3 flex flex-wrap items-center gap-2">
                <VButton variant="subtle" size="sm" onClick={() => void tv.scan()} disabled={tv.scanning || tv.status === "live"}>
                  {tv.scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  {tv.scanning ? "Scanning…" : tv.scanned ? "Scan again" : "Scan for TVs"}
                </VButton>
                <select
                  value={tvQuality.id}
                  onChange={(e) => setTvQuality(TV_QUALITIES.find((q) => q.id === e.target.value) ?? TV_QUALITIES[0]!)}
                  disabled={tv.status === "live" || tv.status === "starting"}
                  aria-label="Picture quality"
                  className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2 py-1.5 text-xs outline-none"
                >
                  {TV_QUALITIES.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.label}
                    </option>
                  ))}
                </select>
              </div>

              {tv.scanned && tv.devices.length === 0 && !tv.scanning ? (
                <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12.5px] text-amber-200/90">
                  No TV answered. Check that the TV is on and on the same Wi-Fi as this computer, then scan again. Not
                  every TV can be cast to this way; the options further down work with any TV.
                </p>
              ) : null}

              {tv.devices.length > 0 ? (
                <ul className="space-y-1.5">
                  {tv.devices.map((d) => {
                    const here = tv.status === "live" && tv.castingTo === d.name;
                    const picked = (pickedTv ?? (tv.devices.length === 1 ? d.udn : null)) === d.udn;
                    return (
                      <li
                        key={d.udn}
                        className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${
                          here
                            ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)]"
                            : "border-[var(--v-border)] bg-[var(--v-surface-3)]"
                        }`}
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                          <input
                            type="radio"
                            name="tv"
                            checked={picked}
                            onChange={() => setPickedTv(d.udn)}
                            disabled={tv.status === "live" || tv.status === "starting"}
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-[13px] font-medium">{d.name}</span>
                            <span className="block truncate text-[11.5px] text-[var(--v-text-faint)]">
                              {[d.manufacturer, d.model, d.ip].filter(Boolean).join(" · ")}
                            </span>
                          </span>
                        </label>
                        {here ? (
                          <span className="shrink-0 text-[12px] font-semibold text-[var(--v-accent)]">
                            {tv.viewers > 0 ? "Live" : "Starting…"}
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : null}

              {tv.devices.length > 0 ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {tv.status === "live" || tv.status === "starting" ? (
                    <VButton variant="primary" size="sm" onClick={tv.stop}>
                      Stop casting
                    </VButton>
                  ) : (
                    <VButton
                      variant="primary"
                      size="sm"
                      disabled={!(pickedTv ?? (tv.devices.length === 1 ? tv.devices[0]!.udn : null))}
                      onClick={() => {
                        const udn = pickedTv ?? (tv.devices.length === 1 ? tv.devices[0]!.udn : null);
                        if (udn) void tv.start(udn, tvQuality);
                      }}
                    >
                      <Cast className="h-4 w-4" /> Cast the live screen
                    </VButton>
                  )}
                  {tv.status === "starting" ? (
                    <span className="flex items-center gap-1.5 text-[12px] text-[var(--v-text-dim)]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Asking the TV…
                    </span>
                  ) : null}
                </div>
              ) : null}

              {tv.status === "live" ? (
                <p className="mt-2 text-[12px] leading-relaxed text-[var(--v-text-faint)]">
                  Casting to {tv.castingTo ?? "the TV"}. Many TVs take 2 to 5 seconds before the picture appears, and
                  it runs a few seconds behind. Only the picture is sent, so keep using the room's speakers for sound.
                </p>
              ) : null}
              {tv.error ? (
                <p className="mt-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12.5px] text-red-200">
                  {tv.error}
                </p>
              ) : null}
            </section>
          ) : null}
            </>
          )}

          {/* 2. Tablet, phone, TV browser */}
          <section>
            <h3 className="mb-1 flex items-center gap-2 text-[13px] font-semibold">
              <MonitorSmartphone className="h-4 w-4 text-[var(--v-accent)]" /> Tablet, phone or a TV with a browser
            </h3>
            <p className="mb-3 text-[12.5px] leading-relaxed text-[var(--v-text-dim)]">
              Open this address on the other device, or scan the code with its camera.{" "}
              {online
                ? "It works from any network that has internet."
                : "It must be on the same Wi-Fi as this computer."}
            </p>

            <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="What to cast">
              {TARGETS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTarget(t.id)}
                  aria-pressed={target === t.id}
                  title={t.hint}
                  className={`rounded-lg border px-3 py-1.5 text-[13px] font-medium ${
                    target === t.id
                      ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                      : "border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text-dim)] hover:text-[var(--v-text)]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {embedded && tabletChecked && !tabletOrigin ? (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12.5px] text-amber-200/90">
                This tablet is not on a Wi-Fi network, or this version of the app cannot be reached from other devices
                (the iPad app can't yet). Connect to Wi-Fi, or use a cable.{networkProblem ? ` Detail: ${networkProblem}.` : ""}
              </p>
            ) : desktop && lanIps.length === 0 ? (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12.5px] text-amber-200/90">
                This computer does not seem to be on a Wi-Fi or wired network, so nothing else can reach it. Connect it
                to the same network as the device you want to cast to.
              </p>
            ) : (
              <div className="flex flex-wrap items-start gap-4">
                <div className="grid h-[120px] w-[120px] shrink-0 place-items-center rounded-lg bg-white p-1">
                  {qr ? (
                    <img src={qr} alt={`QR code for ${url}`} className="h-full w-full" />
                  ) : (
                    <span className="text-[11px] text-neutral-500">…</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <code className="block break-all rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2.5 py-2 text-[12.5px] text-[var(--v-text)]">
                    {url || "…"}
                  </code>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <VButton variant="subtle" size="sm" onClick={copy} disabled={!url}>
                      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                      {copied ? "Copied" : "Copy link"}
                    </VButton>
                    {desktop && lanIps.length > 1 ? (
                      <select
                        value={chosenIp ?? ""}
                        onChange={(e) => setIp(e.target.value)}
                        aria-label="Which of this computer's networks"
                        className="min-w-0 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2 py-1.5 text-xs outline-none"
                      >
                        {lanIps.map((a) => (
                          <option key={a} value={a}>
                            {a}
                            {label(a) ? ` (${label(a)})` : ""}
                          </option>
                        ))}
                      </select>
                    ) : null}
                  </div>
                  {desktop ? (
                    <p className="mt-2 text-[12px] leading-relaxed text-[var(--v-text-faint)]">
                      In the Vifug tablet app choose <b>Use a Vifug on a computer</b> and type{" "}
                      <code className="text-[var(--v-text-dim)]">{typed.split("/")[0]}</code>
                      {target === "stage" ? ", then pick Stage display" : ", then pick Projector output"}.
                    </p>
                  ) : null}
                </div>
              </div>
            )}
            <p className="mt-3 text-[12px] leading-relaxed text-[var(--v-text-faint)]">
              The page stays black until something is live.
              {desktop
                ? " If it never opens, your computer's firewall is probably blocking it: Settings, Streaming & output has a button that allows Vifug through."
                : ""}
            </p>
          </section>

          {/* 3. A TV with no browser */}
          {!embedded && (
          <section>
            <h3 className="mb-1 flex items-center gap-2 text-[13px] font-semibold">
              <Tv className="h-4 w-4 text-[var(--v-accent)]" /> A TV that cannot be scanned
            </h3>
            <p className="mb-2 text-[12.5px] leading-relaxed text-[var(--v-text-dim)]">
              If the scan finds nothing, use the TV as one more screen. These steps are done in Windows, macOS or Chrome, not in Vifug.
            </p>
            <ol className="space-y-2 text-[12.5px] leading-relaxed text-[var(--v-text-dim)]">
              <li>
                <b className="text-[var(--v-text)]">Miracast or AirPlay (the TV becomes a screen).</b> On Windows press{" "}
                <kbd className="rounded border border-[var(--v-border)] px-1">Win</kbd>+
                <kbd className="rounded border border-[var(--v-border)] px-1">K</kbd> and pick the TV, then choose{" "}
                <i>Extend</i>. On a Mac use Control Centre, Screen Mirroring, and choose the TV as a separate display.
                Then in Vifug, Settings, Streaming &amp; output, send the main output to that screen.
              </li>
              <li>
                <b className="text-[var(--v-text)]">Chromecast.</b> Open the link above in Google Chrome on this
                computer, press F11 for full screen, then use Chrome's menu, <i>Cast, save and share</i>,{" "}
                <i>Cast…</i>, and choose <i>Cast tab</i> to your Chromecast. The picture follows the live screen.
              </li>
            </ol>
            <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
              There is a short delay on a wireless link, so use a cable for the main room and keep casting for
              overflow rooms and foyers.
            </p>
          </section>
          )}
        </div>

        <div className="flex items-center justify-end border-t border-[var(--v-border)] px-5 py-3">
          <VButton variant="primary" onClick={onClose}>
            Done
          </VButton>
        </div>
      </div>
    </div>
  );
}
