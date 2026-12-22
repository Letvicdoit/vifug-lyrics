/*
 * The light/dark switch.
 *
 * The theme itself is already set before paint by the snippet in each page's
 * <head>; this only adds the button and keeps following the system setting
 * until the visitor makes a choice of their own.
 */
(function () {
  var KEY = "vifug-theme";
  var root = document.documentElement;
  var media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;

  function stored() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  function apply(theme) {
    root.classList.add("theme-switching");
    root.setAttribute("data-theme", theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#f6f8fb" : "#080a0f");
    var btn = document.querySelector(".theme-btn");
    if (btn) {
      var next = theme === "light" ? "dark" : "light";
      btn.setAttribute("aria-label", "Switch to " + next + " mode");
      btn.setAttribute("title", "Switch to " + next + " mode");
    }
    // Two frames: let the new colours land, then give transitions back.
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { root.classList.remove("theme-switching"); });
    });
  }

  function addButton() {
    var nav = document.querySelector("header .nav");
    if (!nav || nav.querySelector(".theme-btn")) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "theme-btn";
    btn.innerHTML =
      '<svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>' +
      '<svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
    btn.addEventListener("click", function () {
      var theme = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      try { localStorage.setItem(KEY, theme); } catch (e) {}
      apply(theme);
    });

    var end = nav.querySelector(".nav-end");
    var back = nav.querySelector(".back");
    if (end) {
      end.insertBefore(btn, end.firstChild);
    } else if (back) {
      // After the link, not before it: the language menu puts itself just
      // before "Back to home" and needs that link left where it is.
      btn.classList.add("after-back");
      back.parentNode.insertBefore(btn, back.nextSibling);
    } else if (nav.querySelector(".nav-links")) {
      // The blog's bar: last in the row of links, beside Download.
      nav.querySelector(".nav-links").appendChild(btn);
      btn.style.margin = "0";
    } else {
      nav.appendChild(btn);
    }
    apply(root.getAttribute("data-theme") || "dark");
  }

  if (media && media.addEventListener) {
    media.addEventListener("change", function (e) {
      if (!stored()) apply(e.matches ? "light" : "dark");
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addButton);
  else addButton();
})();
