/*
 * "Give now" on the support page: Flutterwave card, bank transfer, USSD and
 * mobile-money checkout.
 *
 * Keys: the PUBLIC key is read from /payments-config.json (the only place to
 * paste it). The SECRET key is never here - it lives in the FLW_SECRET_KEY
 * environment variable on Vercel and is used by /api/verify-payment. See
 * PAYMENTS_SETUP.md at the repository root.
 *
 * Until a public key is set, the form still shows but the Pay button is
 * replaced by a quiet "coming soon" note, and Flutterwave's script is never
 * requested.
 *
 * Card details are typed into Flutterwave's own window; this page never sees
 * them and logs nothing about the payment.
 */
(function () {
  "use strict";

  var root = document.getElementById("give");
  if (!root) return;

  var CONFIG_URL = "payments-config.json";
  var CHECKOUT_SRC = "https://checkout.flutterwave.com/v3.js";
  var VERIFY_URL = "https://www.vifug.com/api/verify-payment";

  /* Presets per currency, and which Flutterwave methods each one offers. */
  var CURRENCIES = {
    NGN: { symbol: "₦", presets: [2000, 5000, 10000, 25000], min: 100, max: 10000000, options: "card, banktransfer, ussd" },
    USD: { symbol: "$", presets: [5, 10, 25, 50], min: 1, max: 10000, options: "card" },
    GHS: { symbol: "GH₵", presets: [50, 100, 250, 500], min: 1, max: 100000, options: "card, mobilemoneyghana" },
    KES: { symbol: "KSh", presets: [500, 1000, 2500, 5000], min: 10, max: 1000000, options: "card, mpesa" },
    ZAR: { symbol: "R", presets: [100, 250, 500, 1000], min: 10, max: 200000, options: "card" },
    GBP: { symbol: "£", presets: [5, 10, 25, 50], min: 1, max: 10000, options: "card" },
    EUR: { symbol: "€", presets: [5, 10, 25, 50], min: 1, max: 10000, options: "card" },
  };
  var METHOD_NOTE = {
    NGN: "Card, bank transfer or USSD.",
    GHS: "Card or mobile money.",
    KES: "Card or M-Pesa.",
  };

  var form = root.querySelector("#give-form");
  var currencySel = root.querySelector("#give-currency");
  var presetsBox = root.querySelector("#give-presets");
  var customInput = root.querySelector("#give-custom");
  var customSymbol = root.querySelector("#give-custom-symbol");
  var nameInput = root.querySelector("#give-name");
  var emailInput = root.querySelector("#give-email");
  var payBtn = root.querySelector("#give-pay");
  var soon = root.querySelector("#give-soon");
  var methods = root.querySelector("#give-methods");
  var msg = root.querySelector("#give-msg");

  var publicKey = "";
  var amount = 0;
  var busy = false;

  function fmt(n, code) {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: code, currencyDisplay: "narrowSymbol", maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
    } catch {
      return code + " " + n;
    }
  }
  function say(text, kind) {
    msg.textContent = text;
    msg.className = "cform-msg" + (kind ? " " + kind : "");
  }
  function cur() { return CURRENCIES[currencySel.value] || CURRENCIES.NGN; }

  function renderPresets() {
    var c = cur();
    presetsBox.innerHTML = "";
    c.presets.forEach(function (p, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "give-chip";
      b.setAttribute("aria-pressed", "false");
      b.dataset.amount = String(p);
      b.textContent = fmt(p, currencySel.value);
      presetsBox.appendChild(b);
      if (i === 1) select(p);
    });
    customSymbol.textContent = c.symbol;
    customInput.min = String(c.min);
    customInput.max = String(c.max);
    methods.textContent = (METHOD_NOTE[currencySel.value] || "Card.") + " Processed securely by Flutterwave.";
    updatePay();
  }

  function select(value) {
    amount = value;
    Array.prototype.forEach.call(presetsBox.children, function (b) {
      b.setAttribute("aria-pressed", String(Number(b.dataset.amount) === value));
    });
    updatePay();
  }

  function updatePay() {
    payBtn.textContent = amount > 0 ? "Give " + fmt(amount, currencySel.value) : "Give";
  }

  presetsBox.addEventListener("click", function (e) {
    var b = e.target.closest(".give-chip");
    if (!b) return;
    customInput.value = "";
    select(Number(b.dataset.amount));
  });
  customInput.addEventListener("input", function () {
    var v = Number(customInput.value);
    if (customInput.value && v > 0) {
      select(Math.round(v * 100) / 100);
    } else if (!customInput.value) {
      var first = presetsBox.querySelector('[aria-pressed="true"]') || presetsBox.children[1];
      select(first ? Number(first.dataset.amount) : 0);
    }
  });
  currencySel.addEventListener("change", function () {
    customInput.value = "";
    renderPresets();
  });

  /* Prefill from the link the app opens: support.html?give=1&amount=5000&currency=NGN#give
     Name and email are deliberately not carried in the URL - page URLs end up
     in analytics and browser history, and an email address does not belong there. */
  (function prefill() {
    var q = new URLSearchParams(location.search);
    var c = (q.get("currency") || "").toUpperCase();
    if (CURRENCIES[c]) currencySel.value = c;
    renderPresets();
    var a = Number(q.get("amount"));
    if (a > 0) {
      var preset = cur().presets.indexOf(a) !== -1;
      if (!preset) customInput.value = String(a);
      select(a);
    }
  })();

  function setEnabled(on) {
    payBtn.hidden = !on;
    soon.hidden = on;
  }

  function txRef() {
    var bytes = new Uint8Array(8);
    (window.crypto || window.msCrypto).getRandomValues(bytes);
    var rand = Array.prototype.map.call(bytes, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    return "vifug-" + Date.now().toString(36) + "-" + rand;
  }

  var scriptPromise = null;
  function loadCheckout() {
    if (window.FlutterwaveCheckout) return Promise.resolve();
    if (scriptPromise) return scriptPromise;
    scriptPromise = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = CHECKOUT_SRC;
      s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { scriptPromise = null; reject(new Error("checkout script")); };
      document.head.appendChild(s);
    });
    return scriptPromise;
  }

  async function verify(data, asked) {
    say("Confirming your gift with Flutterwave…", "");
    try {
      var res = await fetch(VERIFY_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transaction_id: data.transaction_id,
          tx_ref: asked.tx_ref,
          amount: asked.amount,
          currency: asked.currency,
        }),
      });
      var out = await res.json().catch(function () { return {}; });
      if (res.ok && out.ok) {
        root.classList.add("give-done");
        say("Thank you - your gift of " + fmt(out.amount, out.currency) + " came through. It genuinely helps keep Vifug free. A receipt is on its way from Flutterwave.", "ok");
      } else {
        say(out.error || "We could not confirm that payment. If you were charged, please email contact@vifug.com with reference " + asked.tx_ref + ".", "bad");
      }
    } catch {
      say("We could not confirm your gift because the connection dropped. If you were charged it will still arrive - please email contact@vifug.com with reference " + asked.tx_ref + ".", "bad");
    }
  }

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!publicKey || busy) return;
    var c = cur();
    var code = currencySel.value;
    var email = emailInput.value.trim();
    var name = nameInput.value.trim();
    if (!(amount >= c.min)) { say("Please choose an amount of at least " + fmt(c.min, code) + ".", "bad"); customInput.focus(); return; }
    if (amount > c.max) { say("For a gift above " + fmt(c.max, code) + ", please email contact@vifug.com and we will arrange it with you.", "bad"); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { say("Please add your email - Flutterwave sends your receipt there.", "bad"); emailInput.focus(); return; }

    busy = true;
    payBtn.disabled = true;
    say("", "");
    try {
      await loadCheckout();
    } catch {
      busy = false;
      payBtn.disabled = false;
      say("The secure payment window did not load. Please check your connection and try again.", "bad");
      return;
    }

    var asked = { tx_ref: txRef(), amount: amount, currency: code };
    var settled = false;
    var modal = window.FlutterwaveCheckout({
      public_key: publicKey,
      tx_ref: asked.tx_ref,
      amount: asked.amount,
      currency: asked.currency,
      payment_options: c.options,
      customer: { email: email, name: name || undefined },
      customizations: {
        title: "Support Vifug",
        description: "A gift to keep Vifug free for every church",
        logo: "https://www.vifug.com/og-image.png",
      },
      meta: { source: "vifug.com/support" },
      callback: function (data) {
        settled = true;
        if (modal && typeof modal.close === "function") modal.close();
        busy = false;
        payBtn.disabled = false;
        if (data && (data.status === "successful" || data.status === "completed") && data.transaction_id) {
          verify(data, asked);
        } else {
          say("The payment did not go through, so nothing was taken. You are welcome to try again.", "bad");
        }
      },
      onclose: function () {
        busy = false;
        payBtn.disabled = false;
        if (!settled) say("Payment window closed - nothing was charged.", "");
      },
    });
  });

  /* Read the public key. No key (or no config) = coming soon, no script load. */
  setEnabled(false);
  if (location.protocol === "http:" || location.protocol === "https:") {
    fetch(CONFIG_URL, { cache: "no-cache" })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .catch(function () { return {}; })
      .then(function (cfg) {
        var key = String((cfg && cfg.flutterwavePublicKey) || "").trim();
        if (!/^FLWPUBK(_TEST)?-/.test(key)) return;
        publicKey = key;
        setEnabled(true);
        // Fetch the checkout script now so the window opens at once on click.
        loadCheckout().catch(function () {});
        if (new URLSearchParams(location.search).get("give")) emailInput.focus();
      });
  }
})();
