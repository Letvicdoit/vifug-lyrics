# Switching on online giving (Flutterwave)

Setup notes for whoever runs the site. Not published: `vercel.json` serves
`docs/` as the website, and this file sits outside it on purpose.

The "Give now" box on `support.html` (and in the app under Settings > About >
Support Vifug) takes card, bank transfer, USSD and mobile-money gifts through
Flutterwave. Until the keys below are set it shows "Card and mobile-money
payments are coming soon", and the rest of the support page works as before.

## Where each key goes

Get the keys from the Flutterwave dashboard: Settings > API Keys. Use the test
keys first (`FLWPUBK_TEST-...` / `FLWSECK_TEST-...`), then swap in the live ones.

| Key | Where it goes | Public? |
| --- | --- | --- |
| Public key `FLWPUBK-...` | `docs/payments-config.json`, the `flutterwavePublicKey` value. Commit and deploy. | Yes. It only opens a checkout. |
| Secret key `FLWSECK-...` | Vercel > the vifug.com project > Settings > Environment Variables, as `FLW_SECRET_KEY` (Production). Redeploy afterwards. | **No.** Never in the repo or under `docs/`. |
| Webhook secret hash (optional) | A long random string you make up. Paste it in Flutterwave > Settings > Webhooks > Secret hash, and in Vercel as `FLW_WEBHOOK_HASH`. | **No.** |

`docs/payments-config.json` after the change:

```json
{
  "flutterwavePublicKey": "FLWPUBK-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx-X"
}
```

The app needs nothing extra. It reads the same file from
`https://www.vifug.com/payments-config.json` to decide whether to show the
"Give" button, and sends donors to vifug.com to pay. If you build the app with
`VITE_FLUTTERWAVE_PUBLIC_KEY` set, the app uses that value instead and skips
the check. You don't need to.

> If a secret key is ever committed or pasted anywhere public, roll it in the
> Flutterwave dashboard straight away. Deleting the commit does not un-publish it.

## How a gift is checked

1. The donor picks a currency and amount, adds an email for the receipt, and
   clicks Give. Flutterwave's own checkout window opens (`checkout.flutterwave.com/v3.js`).
   Card details go into that window only. Vifug never sees them.
2. Each gift gets a unique reference, `vifug-<time>-<random>`.
3. When Flutterwave reports success in the browser, the page asks
   `/api/verify-payment` to confirm it. That function calls
   `GET https://api.flutterwave.com/v3/transactions/{id}/verify` with
   `FLW_SECRET_KEY` and accepts the gift only if the status is `successful`,
   the reference matches, the currency matches, and the amount paid is at
   least the amount chosen. Only then does the donor see the thank-you.
4. Optional webhook: `/api/flutterwave-webhook` catches gifts where the donor
   closed the tab early, or a bank transfer that settled later. It ignores any
   request without the right `verif-hash`, re-verifies the transaction with
   the secret key, writes one log line (reference, amount, currency, method),
   and, if the contact form's SMTP settings are set, emails `CONTACT_TO`.

Currencies offered: NGN (card, bank transfer, USSD), GHS (card, mobile money),
KES (card, M-Pesa), USD, GBP, EUR, ZAR (card). Your Flutterwave account must
have each currency and method enabled. Remove any you can't take from the
`CURRENCIES` table in `docs/js/flutterwave-give.js`, the `<select>` in
`docs/support.html`, `packages/web/src/web/components/support-give.tsx` and
`api/_flutterwave.js`.

## Still to do in the Flutterwave dashboard

- Finish business verification (KYC) so live payments can settle.
- Settings > Webhooks: URL `https://www.vifug.com/api/flutterwave-webhook`,
  your secret hash, and tick "charge.completed" if asked.
- Check that payouts go to the right bank account.

## Testing

With the test keys set, use Flutterwave's test cards (listed in their docs
under "Testing helpers"). A test gift should end with the green thank-you on
the support page and a `[verify-payment] confirmed` line in the Vercel
function logs.
