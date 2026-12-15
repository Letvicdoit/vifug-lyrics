import { useEffect, useMemo, useState } from "react";
import { CreditCard, ExternalLink, Clock } from "lucide-react";

/**
 * "Give now" inside the app's Support Vifug group.
 *
 * The donor picks a currency and amount here, then finishes on vifug.com's
 * support page in their own browser, where Flutterwave's checkout runs and the
 * gift is verified by the site's /api/verify-payment function.
 *
 * Why hand off instead of opening Flutterwave in the app:
 * - The desktop app serves this UI from a local embedded server on every
 *   user's machine. The Flutterwave SECRET key needed to verify a payment can
 *   never ship in that bundle, so verification has to happen on vifug.com
 *   anyway - one checkout, one verifier, one place for each key.
 * - Paying in the system browser gives the donor the real address bar and
 *   padlock, saved cards/autofill, and bank 3-D Secure and USSD/bank-transfer
 *   pages that do not fight Electron's window handling.
 * - Target="_blank" links already open in the system browser in the desktop
 *   app (setWindowOpenHandler) and the tablet shell.
 *
 * Whether online giving is switched on: VITE_FLUTTERWAVE_PUBLIC_KEY at build
 * time if set, otherwise the public key in the website's payments-config.json
 * (the same file the website reads - see PAYMENTS_SETUP.md). No key = a quiet
 * "coming soon" note in place of the button. Only the public key is ever read
 * here; the app holds no secret.
 */

const SUPPORT_PAGE = "https://vifug.com/support.html";
const CONFIG_URL = "https://www.vifug.com/payments-config.json";
const KEY_RE = /^FLWPUBK(_TEST)?-/;

const CURRENCIES: Record<string, { presets: number[]; min: number; max: number; methods: string }> = {
  NGN: { presets: [2000, 5000, 10000, 25000], min: 100, max: 10000000, methods: "Card, bank transfer or USSD" },
  USD: { presets: [5, 10, 25, 50], min: 1, max: 10000, methods: "Card" },
  GHS: { presets: [50, 100, 250, 500], min: 1, max: 100000, methods: "Card or mobile money" },
  KES: { presets: [500, 1000, 2500, 5000], min: 10, max: 1000000, methods: "Card or M-Pesa" },
  ZAR: { presets: [100, 250, 500, 1000], min: 10, max: 200000, methods: "Card" },
  GBP: { presets: [5, 10, 25, 50], min: 1, max: 10000, methods: "Card" },
  EUR: { presets: [5, 10, 25, 50], min: 1, max: 10000, methods: "Card" },
};

function fmt(n: number, code: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
      maximumFractionDigits: n % 1 ? 2 : 0,
    }).format(n);
  } catch {
    return `${code} ${n}`;
  }
}

/** "on" = a key is set; "off" = the website says no key yet; "unknown" = could not ask (offline). */
type GiveState = "checking" | "on" | "off" | "unknown";

function useGivingEnabled(): GiveState {
  const buildKey = String(import.meta.env.VITE_FLUTTERWAVE_PUBLIC_KEY ?? "").trim();
  const [state, setState] = useState<GiveState>(KEY_RE.test(buildKey) ? "on" : "checking");
  useEffect(() => {
    if (state !== "checking") return;
    let alive = true;
    fetch(CONFIG_URL, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((cfg: { flutterwavePublicKey?: unknown }) => {
        if (alive) setState(KEY_RE.test(String(cfg?.flutterwavePublicKey ?? "").trim()) ? "on" : "off");
      })
      .catch(() => {
        if (alive) setState("unknown");
      });
    return () => {
      alive = false;
    };
  }, [state]);
  return state;
}

export function SupportGive() {
  const state = useGivingEnabled();
  const [currency, setCurrency] = useState("NGN");
  const [amount, setAmount] = useState(CURRENCIES.NGN.presets[1]);
  const [custom, setCustom] = useState("");
  const c = CURRENCIES[currency];

  const valid = amount >= c.min && amount <= c.max;
  const href = useMemo(() => {
    const q = new URLSearchParams({ give: "1", currency });
    if (valid) q.set("amount", String(amount));
    return `${SUPPORT_PAGE}?${q.toString()}#give`;
  }, [amount, currency, valid]);

  return (
    <div className="mt-4 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-3)] p-3.5">
      <div className="flex items-center gap-2">
        <CreditCard className="h-4 w-4 text-[var(--v-accent)]" aria-hidden="true" />
        <p className="text-[13px] font-semibold">Give now</p>
      </div>
      <p className="mt-0.5 text-[12px] text-[var(--v-text-faint)]">
        Card, bank transfer, USSD or mobile money, in your own currency.
      </p>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-[11px] font-medium uppercase tracking-wide text-[var(--v-text-faint)]">
          Currency
          <select
            value={currency}
            onChange={(e) => {
              const next = e.target.value;
              setCurrency(next);
              setCustom("");
              setAmount(CURRENCIES[next].presets[1]);
            }}
            className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2.5 py-2 text-sm normal-case tracking-normal text-[var(--v-text)] outline-none focus:border-[var(--v-accent)]"
          >
            {Object.keys(CURRENCIES).map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="flex flex-wrap gap-1.5">
          <legend className="sr-only">Amount</legend>
          {c.presets.map((p) => {
            const on = !custom && amount === p;
            return (
              <button
                key={p}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setCustom("");
                  setAmount(p);
                }}
                className={`h-9 rounded-md border px-3 text-sm font-medium transition-colors ${
                  on
                    ? "border-[var(--v-accent)] bg-[var(--v-accent)]/15 text-[var(--v-text)]"
                    : "border-[var(--v-border)] hover:border-[var(--v-text-faint)]"
                }`}
              >
                {fmt(p, currency)}
              </button>
            );
          })}
          <input
            type="number"
            inputMode="decimal"
            min={c.min}
            max={c.max}
            step="any"
            value={custom}
            placeholder="Other"
            aria-label={`Other amount in ${currency}`}
            onChange={(e) => {
              setCustom(e.target.value);
              const v = Number(e.target.value);
              setAmount(e.target.value && v > 0 ? Math.round(v * 100) / 100 : c.presets[1]);
            }}
            className="h-9 w-28 rounded-md border border-[var(--v-border)] bg-transparent px-2.5 text-sm outline-none focus:border-[var(--v-accent)]"
          />
        </fieldset>
      </div>
      <p className="mt-2 text-[11.5px] text-[var(--v-text-faint)]">{c.methods}, processed securely by Flutterwave.</p>
      {custom && !valid ? (
        <output className="mt-1 block text-[12px] text-amber-400">
          Choose between {fmt(c.min, currency)} and {fmt(c.max, currency)}.
        </output>
      ) : null}

      <div className="mt-3" aria-live="polite">
        {state === "off" ? (
          <p className="flex items-center gap-2 rounded-md border border-dashed border-[var(--v-border)] px-3 py-2 text-[12.5px] text-[var(--v-text-dim)]">
            <Clock className="h-4 w-4 shrink-0 text-[var(--v-text-faint)]" aria-hidden="true" />
            Card and mobile-money payments are coming soon. Until then, the options above all still help.
          </p>
        ) : state === "checking" ? (
          <p className="h-9 text-[12px] leading-9 text-[var(--v-text-faint)]">Checking…</p>
        ) : (
          <>
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              aria-disabled={!valid}
              onClick={(e) => {
                if (!valid) e.preventDefault();
              }}
              className={`inline-flex h-9 items-center gap-2 rounded-lg bg-gradient-to-b from-[var(--v-accent)] to-[var(--v-accent-2)] px-3.5 text-sm font-semibold text-black ${
                valid ? "hover:brightness-110" : "cursor-not-allowed opacity-60"
              }`}
            >
              Give {valid ? fmt(amount, currency) : ""} on vifug.com <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <p className="mt-1.5 text-[12px] text-[var(--v-text-faint)]">
              Opens the secure checkout in your browser, where you add your email for the receipt. Card details go
              straight to Flutterwave; Vifug never sees them.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
