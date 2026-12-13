"use strict";

/**
 * Flutterwave webhook: a server-to-server note that a payment finished.
 *
 * The support page already verifies each gift while the donor waits, but a
 * donor can close the tab before that happens (or pay by bank transfer, which
 * settles later). This endpoint catches those.
 *
 * Flutterwave signs nothing cryptographically here; it sends back the "secret
 * hash" you typed into its dashboard in the `verif-hash` header. A request
 * without the right hash is ignored. Even with it, the transaction is
 * re-verified with the secret key before anything is trusted.
 *
 * Environment variables:
 *   FLW_WEBHOOK_HASH  the secret hash set in Flutterwave > Settings > Webhooks (required)
 *   FLW_SECRET_KEY    used to re-verify the transaction (required)
 *   SMTP_* / CONTACT_TO  optional: if the contact form's mail settings are set,
 *                     each confirmed gift is also emailed to CONTACT_TO.
 */

const crypto = require("crypto");
const { verifyTransaction, summary, readJson } = require("./_flutterwave");

function sameSecret(a, b) {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });

  const expected = process.env.FLW_WEBHOOK_HASH;
  if (!expected) {
    console.error("[flutterwave-webhook] FLW_WEBHOOK_HASH is not set - see PAYMENTS_SETUP.md.");
    return res.status(503).end();
  }
  if (!sameSecret(req.headers["verif-hash"], expected)) return res.status(401).end();

  let body;
  try {
    body = await readJson(req, 128 * 1024);
  } catch {
    return res.status(400).end();
  }

  const event = body && (body.event || body["event.type"]);
  const data = (body && body.data) || {};
  if (event !== "charge.completed" || !data.id) return res.status(200).json({ ok: true, ignored: true });

  const result = await verifyTransaction(String(data.id));
  if (!result.ok) {
    if (result.tx) console.warn("[flutterwave-webhook] not confirmed:", result.reason, JSON.stringify(summary(result.tx)));
    // 200 so Flutterwave does not keep retrying a payment that failed.
    return res.status(200).json({ ok: true, confirmed: false });
  }

  const s = summary(result.tx);
  console.log("[flutterwave-webhook] confirmed gift:", JSON.stringify(s));

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, CONTACT_TO } = process.env;
  if (SMTP_HOST && SMTP_PORT && CONTACT_TO) {
    try {
      const { sendMail } = require("./_smtp");
      const customer = result.tx.customer || {};
      await sendMail(
        { host: SMTP_HOST, port: SMTP_PORT, user: SMTP_USER, pass: SMTP_PASS },
        {
          from: SMTP_FROM || SMTP_USER,
          fromName: "Vifug Lyrics site",
          to: CONTACT_TO,
          subject: `[Vifug] New gift: ${s.amount} ${s.currency}`,
          text: [
            `A gift came in through the support page.`,
            "",
            `Amount:    ${s.amount} ${s.currency}`,
            `Method:    ${s.payment_type || "-"}`,
            `Reference: ${s.tx_ref}`,
            `Flutterwave id: ${s.id}`,
            `From:      ${String(customer.name || "-").slice(0, 100)} <${String(customer.email || "-").slice(0, 254)}>`,
          ].join("\n"),
        },
      );
    } catch (err) {
      console.error("[flutterwave-webhook] notify mail failed:", err && err.message);
    }
  }

  return res.status(200).json({ ok: true, confirmed: true });
};
