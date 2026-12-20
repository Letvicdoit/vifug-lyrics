"use strict";

/**
 * Confirm a Flutterwave gift made on the support page.
 *
 * POST { transaction_id, tx_ref, amount, currency }
 *   200 { ok: true, amount, currency }        paid, and matches what was asked
 *   402 { ok: false, error }                  Flutterwave says it did not go through
 *   400 { ok: false, error }                  unknown id, or ref/amount/currency mismatch
 *   503 { ok: false, error }                  FLW_SECRET_KEY is not set yet
 *
 * Required environment variable (hosting dashboard, never the repo):
 *   FLW_SECRET_KEY   Flutterwave secret key (FLWSECK-...). See PAYMENTS_SETUP.md.
 */

const { CURRENCIES, TX_REF_RE, verifyTransaction, summary, readJson } = require("./_flutterwave");

/** Same origins the contact form accepts. */
const ALLOWED_ORIGINS = [
  "https://vifug.com",
  "https://www.vifug.com",
  "https://abahvictor360-sketch.github.io",
];

const MESSAGES = {
  "not-configured": "Online giving is not switched on yet. Nothing was lost - please contact us at contact@vifug.com.",
  unreachable: "We could not reach Flutterwave to confirm your gift. If you were charged, it will still arrive - please email contact@vifug.com with your reference.",
  "not-found": "We could not find that payment. If you were charged, please email contact@vifug.com with your reference.",
  "not-successful": "The payment did not go through, so nothing was taken. You are welcome to try again.",
  "ref-mismatch": "That payment does not match this gift. Please email contact@vifug.com with your reference.",
  "currency-mismatch": "That payment does not match this gift. Please email contact@vifug.com with your reference.",
  "amount-mismatch": "The amount paid does not match the gift you chose. Please email contact@vifug.com with your reference.",
};

module.exports = async function handler(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Use POST." });

  let body;
  try {
    body = await readJson(req);
  } catch {
    return res.status(400).json({ ok: false, error: "Could not read the request." });
  }

  const id = String(body.transaction_id || "").trim();
  const txRef = String(body.tx_ref || "").trim();
  const currency = String(body.currency || "").trim().toUpperCase();
  const amount = Number(body.amount);

  // Cheap checks before spending a Flutterwave call on it.
  if (!/^\d{1,20}$/.test(id)) return res.status(400).json({ ok: false, error: "Missing payment id." });
  if (!TX_REF_RE.test(txRef)) return res.status(400).json({ ok: false, error: "Missing payment reference." });
  if (!CURRENCIES.includes(currency)) return res.status(400).json({ ok: false, error: "Unsupported currency." });
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ ok: false, error: "Missing amount." });

  const result = await verifyTransaction(id, { txRef, currency, amount });
  if (!result.ok) {
    if (result.reason === "not-configured") {
      console.error("[verify-payment] FLW_SECRET_KEY is not set - see PAYMENTS_SETUP.md.");
    } else if (result.tx) {
      console.warn("[verify-payment] rejected:", result.reason, JSON.stringify(summary(result.tx)));
    }
    return res.status(result.status).json({ ok: false, error: MESSAGES[result.reason] || MESSAGES["not-found"] });
  }

  const s = summary(result.tx);
  console.log("[verify-payment] confirmed:", JSON.stringify(s));
  return res.status(200).json({ ok: true, amount: s.amount, currency: s.currency, tx_ref: s.tx_ref });
};
