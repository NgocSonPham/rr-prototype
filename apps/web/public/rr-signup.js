/*
 * Revenues Rocket â€” embeddable sign-up capture.
 *
 * Drop this one tag on the sandbox page (or any landing page):
 *
 *   <script src="https://<app-host>/rr-signup.js" defer></script>
 *
 * â€¦and mark the form:
 *
 *   <form data-rr-signup>
 *     <input name="email" type="email" required>
 *     <input name="name" type="text">                       <!-- optional -->
 *     <input name="consent" type="checkbox" required>       <!-- required -->
 *     <button type="submit">Get the free chapter</button>
 *     <p data-rr-error></p>
 *   </form>
 *   <div data-rr-thanks hidden>Thanks â€” check your inbox.</div>
 *
 * The script reads utm_source / utm_medium / utm_campaign / utm_content /
 * utm_term from the page URL, posts JSON to `<app-host>/api/leads` and swaps
 * the form for the [data-rr-thanks] panel on success (a duplicate email also
 * succeeds: the lead already exists).
 *
 * Optional attributes: data-endpoint on the form or the script (defaults to
 * the script's own origin + /api/leads), data-campaign on the form or script.
 * Sends a `rr:signup` CustomEvent on window with { ok, duplicate }.
 */
(function () {
  "use strict";

  var script =
    document.currentScript ||
    document.querySelector('script[src*="rr-signup.js"]') ||
    null;
  var scriptOrigin = "";
  try {
    scriptOrigin = script && script.src ? new URL(script.src).origin : "";
  } catch {
    scriptOrigin = "";
  }
  var defaultEndpoint = (scriptOrigin || window.location.origin) + "/api/leads";
  var config = script && script.dataset ? script.dataset : {};

  var UTM_KEYS = ["source", "medium", "campaign", "content", "term"];

  function utmFromUrl() {
    var utm = {};
    try {
      var params = new URLSearchParams(window.location.search);
      for (var i = 0; i < UTM_KEYS.length; i++) {
        var key = UTM_KEYS[i];
        var value = params.get("utm_" + key);
        if (value) utm[key] = value.slice(0, 200);
      }
    } catch {
      /* very old browsers: send without UTM */
    }
    return utm;
  }

  function field(form, name) {
    return form.querySelector('[name="' + name + '"]');
  }

  function errorBox(form) {
    var box = form.querySelector("[data-rr-error]");
    if (!box) {
      box = document.createElement("p");
      box.setAttribute("data-rr-error", "");
      box.setAttribute("role", "alert");
      form.appendChild(box);
    }
    return box;
  }

  function showError(form, message) {
    var box = errorBox(form);
    box.textContent = message;
    box.style.color = "#c23030";
    box.style.marginTop = "8px";
    box.style.fontSize = "13px";
  }

  function clearError(form) {
    var box = form.querySelector("[data-rr-error]");
    if (box) box.textContent = "";
  }

  function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
  }

  function thanksFor(form) {
    var selector = form.getAttribute("data-rr-thanks") || "[data-rr-thanks]";
    var panel = null;
    try {
      panel = form.parentNode ? form.parentNode.querySelector(selector) : null;
    } catch {
      panel = null;
    }
    if (!panel) panel = document.querySelector(selector);
    return panel;
  }

  function succeed(form) {
    var panel = thanksFor(form);
    // Hide the whole form block when the page marks it, so the thank-you
    // panel replaces the heading and intro too; otherwise just the form.
    var body = form.closest ? form.closest("[data-rr-signup-body]") : null;
    var target = body || form;
    target.hidden = true;
    target.style.display = "none";
    if (!panel) {
      // No thank-you panel on the page: leave a plain confirmation next to it.
      panel = document.createElement("div");
      panel.setAttribute("data-rr-thanks", "");
      panel.setAttribute("role", "status");
      panel.textContent = "Thanks â€” check your inbox for the first chapter.";
      if (form.parentNode) form.parentNode.insertBefore(panel, form.nextSibling);
    }
    panel.hidden = false;
    panel.removeAttribute("hidden");
    panel.style.display = "";
    var focusable = panel.querySelector("[tabindex], button, a, input");
    if (focusable && focusable.focus) focusable.focus();
    try {
      window.dispatchEvent(
        new CustomEvent("rr:signup", { detail: { ok: true } }),
      );
    } catch {
      /* CustomEvent is not available in very old browsers */
    }
  }

  function submit(form) {
    if (form.getAttribute("data-rr-busy") === "1") return;
    clearError(form);

    var emailInput = field(form, "email");
    var nameInput = field(form, "name");
    var consentInput = field(form, "consent");
    var email = emailInput ? String(emailInput.value || "").trim() : "";
    var name = nameInput ? String(nameInput.value || "").trim() : "";

    if (!validEmail(email)) {
      showError(form, "Enter a valid email address.");
      if (emailInput && emailInput.focus) emailInput.focus();
      return;
    }
    if (!consentInput || !consentInput.checked) {
      showError(form, "Please tick the box so we can email you the chapter.");
      if (consentInput && consentInput.focus) consentInput.focus();
      return;
    }

    var endpoint =
      form.getAttribute("data-endpoint") || config.endpoint || defaultEndpoint;
    var campaign = form.getAttribute("data-campaign") || config.campaign || "";
    var button = form.querySelector('button[type="submit"], button:not([type])');
    var label = button ? button.textContent : "";

    form.setAttribute("data-rr-busy", "1");
    if (button) {
      button.disabled = true;
      button.textContent = "Sendingâ€¦";
    }

    fetch(endpoint, {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: email,
        name: name || undefined,
        consent: true,
        campaign: campaign || undefined,
        utm: utmFromUrl(),
      }),
    })
      .then(function (response) {
        return response
          .json()
          .catch(function () {
            return {};
          })
          .then(function (data) {
            return { status: response.status, data: data || {} };
          });
      })
      .then(function (result) {
        var data = result.data;
        if (result.status >= 200 && result.status < 300 && data.ok) {
          succeed(form);
          return;
        }
        if (data.error === "consent_required") {
          showError(form, "Please tick the box so we can email you the chapter.");
        } else if (data.error === "email_required") {
          showError(form, "Enter a valid email address.");
        } else if (data.error === "signup_not_configured" || data.error === "signup_failed") {
          showError(form, "The form is not connected yet. Please try again later.");
        } else {
          showError(form, "Something went wrong. Please try again.");
        }
      })
      .catch(function () {
        showError(form, "Network error. Please try again.");
      })
      .then(function () {
        form.removeAttribute("data-rr-busy");
        if (button) {
          button.disabled = false;
          button.textContent = label;
        }
      });
  }

  function wire(form) {
    // A property, not a data attribute: the script runs before React hydrates
    // and an extra attribute would make React report a hydration mismatch.
    if (form.__rrSignupWired) return;
    form.__rrSignupWired = true;
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      submit(form);
    });
  }

  function init() {
    var forms = document.querySelectorAll("form[data-rr-signup]");
    for (var i = 0; i < forms.length; i++) wire(forms[i]);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  // Exposed so a page can wire a form it adds later (or submit it itself).
  window.RevenuesRocketSignup = { init: init, submit: submit };
})();
