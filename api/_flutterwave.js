"use strict";

/**
 * Shared Flutterwave helpers for the payment functions.
 *
 * The underscore keeps Vercel from deploying this file as an endpoint of its
 * own (same convention as _smtp.js).
 *
 * The secret key lives only in the FLW_SECRET_KEY environment variable in the
 * hosting dashboard. It is never sent to the browser, never logged, and never
 * written into the repository. See PAYMENTS_SETUP.md.
 *
 * Card details never reach these functions: the donor types them into
 * Flutterwave's own checkout, and all we ever see is a transaction id.
 */

const FLW_API = "https://api.flutterwave.com/v3";

/** Currencies the support page offers. Anything else is refused. */
const CURRENCIES = ["NGN", "USD", "GHS", "KES", "ZAR", "GBP", "EUR"];

/** tx_ref shape the support page generates: vifug-<time>-<random>. */
const TX_REF_RE = /^vifug-[a-z0-9]{4,20}-[a-z0-9]{4,32}$/;

/**
 * Ask Flutterwave what really happened to a transaction.
 *
 * The browser's callback says "successful", but anyone can type that into the
 * console. Only the answer to this server-to-server call, made with the secret
 * key, counts.
 *
 * Resolves with { ok: true, tx } or { ok: false, status, reason }.
 */
async function verifyTransaction(id, expected) {
  const secret = process.env.FLW_SECRET_KEY;
  if (!secret) return { ok: false, status: 503, reason: "not-configured" };

  let res;
  try {
    res = await fetch(`${FLW_API}/transactions/${encodeURIComponent(id)}/verify`, {
      headers: { Authorization: `Bearer ${secret}`, Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    console.error("[flutterwave] verify request failed:", err && err.message);
    return { ok: false, status: 502, reason: "unreachable" };
  }

  const body = await res.json().catch(() => null);
  const tx = body && body.data;
  if (!res.ok || !body || body.status !== "success" || !tx) {
    // 4xx from Flutterwave for an unknown id is the donor's problem (or a
    // forged id), not ours; anything else is worth a log line.
    if (res.status >= 500 || res.status === 401) {
      console.error("[flutterwave] verify answered", res.status, body && body.message);
    }
    return { ok: false, status: res.status === 401 ? 503 : 400, reason: "not-found" };
  }

  if (tx.status !== "successful") return { ok: false, status: 402, reason: "not-successful", tx };
  if (expected) {
    if (expected.txRef && tx.tx_ref !== expected.txRef) return { ok: false, status: 400, reason: "ref-mismatch", tx };
    if (expected.currency && String(tx.currency).toUpperCase() !== expected.currency) {
      return { ok: false, status: 400, reason: "currency-mismatch", tx };
    }
    // Flutterwave reports what was charged. Paying less than was asked for
    // (a tampered page) fails; a rounding cent in the donor's favour does not.
    if (typeof expected.amount === "number" && !(Number(tx.amount) >= expected.amount - 0.005)) {
      return { ok: false, status: 400, reason: "amount-mismatch", tx };
    }
  }
  return { ok: true, tx };
}

/** A few safe fields for logs and replies. Never the card, never the full customer. */
function summary(tx) {
  return {
    id: tx.id,
    tx_ref: tx.tx_ref,
    amount: Number(tx.amount),
    currency: String(tx.currency || "").toUpperCase(),
    status: tx.status,
    payment_type: tx.payment_type,
  };
}

async function readJson(req, limit = 32 * 1024) {
  if (req.body && typeof req.body === "object") return req.body;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error("too large");
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};
  return JSON.parse(raw);
}

module.exports = { CURRENCIES, TX_REF_RE, verifyTransaction, summary, readJson };
