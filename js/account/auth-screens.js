/**
 * Kinnest: the screens shown before the app opens when family accounts are on.
 *
 *   sign in · create account · forgot password · check your email ·
 *   choose a new password · start or join a family · join by invite
 *
 * Each screen is a plain form drawn into #auth-root. Functions here only
 * draw and validate; account.js decides which screen comes next.
 */

import { html, render as paint, raw, cx } from "../core/utils.js";
import { icon } from "../core/icons.js";

const ic = (name, className = "") => raw(icon(name, { className }));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const MIN_PASSWORD = 8;

let root = null;

function getRoot() {
  root ||= document.getElementById("auth-root");
  return root;
}

/** Show the auth area (and hide the app shell). */
function open(content, { wide = false, title = "Kinnest" } = {}) {
  const el = getRoot();
  document.body.classList.add("is-auth");
  document.body.classList.remove("is-booting");
  el.hidden = false;
  document.title = `${title} · Kinnest`;
  paint(el, html`
    <div class="${cx("auth", wide && "auth--wide")}">
      <aside class="auth__brand" aria-hidden="true">
        <img src="assets/brand/kinnest-logo.svg" alt="" class="auth__logo logo-on-light" width="150" height="40">
        <img src="assets/brand/kinnest-logo-dark.svg" alt="" class="auth__logo logo-on-dark" width="150" height="40">
        <p class="auth__tagline">Where your family comes together.</p>
        <ul class="auth__points">
          <li>${ic("calendar")}<span>One shared calendar, chore list and shopping list</span></li>
          <li>${ic("members")}<span>Everyone in the family sees changes as they happen</span></li>
          <li>${ic("documents")}<span>Documents and health records kept private to your family</span></li>
        </ul>
      </aside>
      <main class="auth__main" id="auth-main" tabindex="-1">
        <div class="auth__mobile-logo">
          <img src="assets/brand/kinnest-logo.svg" alt="Kinnest" class="logo-on-light" width="130" height="35">
          <img src="assets/brand/kinnest-logo-dark.svg" alt="Kinnest" class="logo-on-dark" width="130" height="35">
        </div>
        ${content}
      </main>
    </div>`);
  const focusTarget = el.querySelector("[autofocus]") || el.querySelector("#auth-main");
  requestAnimationFrame(() => focusTarget?.focus({ preventScroll: true }));
  return el;
}

export function closeAuth() {
  const el = getRoot();
  if (!el) return;
  el.hidden = true;
  el.innerHTML = "";
  document.body.classList.remove("is-auth");
}

/* ------------------------------------------------------------- Pieces --- */

const field = ({ name, label, type = "text", autocomplete = "", value = "", hint = "", autofocus = false, maxLength = 120, extra = "" }) => html`
  <div class="field" data-field="${name}">
    <label class="field__label" for="auth-${name}">${label}</label>
    <div class="${cx(type === "password" && "password-field")}">
      <input class="input" id="auth-${name}" name="${name}" type="${type}" value="${value}" maxlength="${maxLength}"
        ${raw(autocomplete ? `autocomplete="${autocomplete}"` : "")} ${raw(autofocus ? "autofocus" : "")}
        ${raw(hint ? `aria-describedby="auth-${name}-hint"` : "")} ${raw(extra)}>
      ${type === "password" ? html`<button type="button" class="btn btn--ghost btn--icon btn--sm password-field__toggle" data-toggle-password aria-label="Show password" aria-pressed="false">${ic("eye")}</button>` : ""}
    </div>
    ${hint ? html`<span class="field__hint" id="auth-${name}-hint">${hint}</span>` : ""}
    <span class="field__error" id="auth-${name}-error" role="alert"></span>
  </div>`;

const notice = (text, tone = "info") =>
  text ? html`<div class="${cx("auth-notice", `auth-notice--${tone}`)}" role="${tone === "danger" ? "alert" : "status"}">${ic(tone === "danger" ? "alert" : tone === "success" ? "check" : "info")}<span>${text}</span></div>` : "";

function setError(form, name, message) {
  const f = form.querySelector(`[data-field="${name}"]`);
  if (!f) return;
  f.classList.toggle("has-error", Boolean(message));
  f.querySelector(".field__error").textContent = message || "";
  const input = f.querySelector("input");
  if (message) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
}

function showFormError(form, message) {
  const slot = form.querySelector("[data-form-error]");
  if (slot) paint(slot, notice(message, "danger"));
}

/** Validate, run `action`, and show its error on the form. */
function bindForm(form, { validate, action }) {
  form.addEventListener("input", (e) => {
    const name = e.target.name;
    if (name && form.querySelector(`[data-field="${name}"]`)?.classList.contains("has-error")) setError(form, name, "");
  });
  form.addEventListener("click", (e) => {
    const t = e.target.closest("[data-toggle-password]");
    if (!t) return;
    const input = t.parentElement.querySelector("input");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    t.setAttribute("aria-pressed", String(show));
    t.setAttribute("aria-label", show ? "Hide password" : "Show password");
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(form).entries());
    for (const k of Object.keys(values)) if (typeof values[k] === "string" && !/password/i.test(k)) values[k] = values[k].trim();
    showFormError(form, "");
    const errors = validate?.(values) ?? {};
    form.querySelectorAll("[data-field]").forEach((f) => setError(form, f.dataset.field, errors[f.dataset.field]));
    const first = Object.keys(errors).find((k) => errors[k]);
    if (first) {
      form.querySelector(`[name="${first}"]`)?.focus();
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    button.classList.add("is-loading");
    button.disabled = true;
    try {
      await action(values);
    } catch (err) {
      showFormError(form, err?.message || "Something went wrong. Please try again.");
    } finally {
      if (document.contains(button)) {
        button.classList.remove("is-loading");
        button.disabled = false;
      }
    }
  });
}

const checkEmail = (v) => (!v ? "Enter your email address." : EMAIL.test(v) ? "" : "Enter a valid email address, like name@example.com.");
const checkNewPassword = (v) => (!v ? "Choose a password." : v.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : /^(?:[a-z]+|[0-9]+)$/i.test(v) ? "Mix letters with numbers or symbols." : "");

/* ------------------------------------------------------------- Screens --- */

/**
 * Sign in / create account.
 * @param {object} o
 * @param {"signin"|"signup"} o.tab
 * @param {string} [o.message]   shown above the form (e.g. "Your password was changed")
 * @param {string} [o.invite]    name of the family the visitor was invited to, if known
 */
export function showWelcome({ tab = "signin", email = "", message = "", messageTone = "info", invite = false, onSignIn, onSignUp, onForgot, onDemo }) {
  const signup = tab === "signup";
  const el = open(html`
    <div class="auth-card">
      <h1 class="auth-card__title">${signup ? "Create your family account" : "Welcome back"}</h1>
      <p class="auth-card__lead">${signup ? "Free, and takes a minute. Then invite the rest of your family." : "Sign in to see what's happening at home."}</p>
      ${invite ? notice("You've been invited to join a family on Kinnest. Sign in or create an account to accept.", "info") : ""}
      ${notice(message, messageTone)}
      <div class="auth-switch" role="tablist" aria-label="Account">
        <button type="button" role="tab" class="${cx("auth-switch__tab", !signup && "is-active")}" aria-selected="${String(!signup)}" data-tab="signin">Sign in</button>
        <button type="button" role="tab" class="${cx("auth-switch__tab", signup && "is-active")}" aria-selected="${String(signup)}" data-tab="signup">Create account</button>
      </div>
      <form class="auth-form" novalidate>
        <div data-form-error></div>
        ${signup ? field({ name: "name", label: "Your name", autocomplete: "name", autofocus: true, maxLength: 60 }) : ""}
        ${field({ name: "email", label: "Email", type: "email", autocomplete: "email", value: email, autofocus: !signup && !email, maxLength: 120 })}
        ${field({ name: "password", label: "Password", type: "password", autocomplete: signup ? "new-password" : "current-password", autofocus: !signup && Boolean(email), hint: signup ? `At least ${MIN_PASSWORD} characters, mixing letters and numbers.` : "", maxLength: 72 })}
        ${signup ? "" : html`<button type="button" class="auth-link auth-form__forgot" data-forgot>Forgot your password?</button>`}
        <button type="submit" class="btn btn--primary btn--lg btn--block">${signup ? "Create account" : "Sign in"}</button>
        ${signup ? html`<p class="auth-fineprint">By creating an account you agree to how Kinnest handles your data, explained in the <a href="privacy.html" target="_blank" rel="noopener">privacy notice</a>.</p>` : ""}
      </form>
      ${onDemo ? html`
        <div class="auth-divider"><span>or</span></div>
        <button type="button" class="btn btn--secondary btn--block" data-demo>${ic("sparkle")}Explore the demo family</button>
        <p class="auth-fineprint auth-fineprint--center">No account needed. The demo is saved in this browser only.</p>` : ""}
    </div>`, { title: signup ? "Create account" : "Sign in" });

  el.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => {
    const current = el.querySelector('[name="email"]')?.value.trim() ?? "";
    showWelcome({ tab: b.dataset.tab, email: current, invite, onSignIn, onSignUp, onForgot, onDemo });
  }));
  el.querySelector("[data-forgot]")?.addEventListener("click", () => onForgot(el.querySelector('[name="email"]').value.trim()));
  el.querySelector("[data-demo]")?.addEventListener("click", onDemo);

  bindForm(el.querySelector("form"), {
    validate: (v) => ({
      name: signup && !v.name ? "Enter your name." : "",
      email: checkEmail(v.email),
      password: signup ? checkNewPassword(v.password) : v.password ? "" : "Enter your password.",
    }),
    action: (v) => (signup ? onSignUp(v) : onSignIn(v)),
  });
}

export function showForgot({ email = "", onSend, onBack }) {
  const el = open(html`
    <div class="auth-card">
      <button type="button" class="auth-back" data-back>${ic("chevron-left")}Back to sign in</button>
      <h1 class="auth-card__title">Reset your password</h1>
      <p class="auth-card__lead">Enter the email you signed up with and we'll send you a link to choose a new password.</p>
      <form class="auth-form" novalidate>
        <div data-form-error></div>
        ${field({ name: "email", label: "Email", type: "email", autocomplete: "email", value: email, autofocus: true })}
        <button type="submit" class="btn btn--primary btn--lg btn--block">Send reset link</button>
      </form>
    </div>`, { title: "Reset password" });
  el.querySelector("[data-back]").addEventListener("click", () => onBack(el.querySelector('[name="email"]').value.trim()));
  bindForm(el.querySelector("form"), { validate: (v) => ({ email: checkEmail(v.email) }), action: (v) => onSend(v.email) });
}

/** "Check your inbox" after sign-up (email confirmation) or a reset request. */
export function showCheckEmail({ email, reason = "confirm", onBack, onResend }) {
  const confirm = reason === "confirm";
  const el = open(html`
    <div class="auth-card auth-card--center">
      <span class="auth-card__icon">${ic("mail")}</span>
      <h1 class="auth-card__title">Check your email</h1>
      <p class="auth-card__lead">We sent a link to <strong>${email}</strong>. ${confirm ? "Open it to confirm your address, and you'll be signed in." : "Open it to choose a new password."}</p>
      <p class="auth-fineprint auth-fineprint--center">Nothing after a few minutes? Check your spam folder${onResend ? ", or send it again" : ""}.</p>
      <div data-form-error></div>
      ${onResend ? html`<button type="button" class="btn btn--secondary btn--block" data-resend>Send the link again</button>` : ""}
      <button type="button" class="btn btn--ghost btn--block" data-back>${ic("chevron-left")}Back to sign in</button>
    </div>`, { title: "Check your email" });
  el.querySelector("[data-back]").addEventListener("click", onBack);
  el.querySelector("[data-resend]")?.addEventListener("click", async (e) => {
    const b = e.currentTarget;
    b.classList.add("is-loading");
    b.disabled = true;
    try {
      await onResend();
      paint(el.querySelector("[data-form-error]"), notice("Sent. It can take a minute to arrive.", "success"));
    } catch (err) {
      paint(el.querySelector("[data-form-error]"), notice(err.message, "danger"));
    } finally {
      b.classList.remove("is-loading");
      b.disabled = false;
    }
  });
}

export function showNewPassword({ email = "", onSave, onCancel }) {
  const el = open(html`
    <div class="auth-card">
      <h1 class="auth-card__title">Choose a new password</h1>
      <p class="auth-card__lead">${email ? html`For <strong>${email}</strong>. ` : ""}You'll stay signed in on this device.</p>
      <form class="auth-form" novalidate>
        <div data-form-error></div>
        <input type="email" name="username" value="${email}" autocomplete="username" hidden>
        ${field({ name: "password", label: "New password", type: "password", autocomplete: "new-password", autofocus: true, hint: `At least ${MIN_PASSWORD} characters, mixing letters and numbers.`, maxLength: 72 })}
        ${field({ name: "confirm", label: "Type it again", type: "password", autocomplete: "new-password", maxLength: 72 })}
        <button type="submit" class="btn btn--primary btn--lg btn--block">Save new password</button>
        ${onCancel ? html`<button type="button" class="btn btn--ghost btn--block" data-cancel>Not now</button>` : ""}
      </form>
    </div>`, { title: "New password" });
  el.querySelector("[data-cancel]")?.addEventListener("click", onCancel);
  bindForm(el.querySelector("form"), {
    validate: (v) => ({ password: checkNewPassword(v.password), confirm: v.confirm !== v.password ? "The passwords don't match." : "" }),
    action: (v) => onSave(v.password),
  });
}

/**
 * Start a new family or join one.
 * @param {object} o
 * @param {{records:number, familyName:string}|null} o.localData  data saved in this browser that could be brought along
 * @param {{code, familyName, role, expired}|null} o.invite       a pending invite to accept
 */
export function showFamilySetup({ user, localData = null, invite = null, families = [], message = "", onCreate, onJoin, onBack, onSignOut }) {
  const first = (user.name || "").split(/\s+/)[0];
  const el = open(html`
    <div class="auth-card auth-card--wide">
      ${onBack ? html`<button type="button" class="auth-back" data-back>${ic("chevron-left")}Back to ${families[0]?.name ?? "your family"}</button>` : ""}
      <h1 class="auth-card__title">${families.length ? "Add another family" : first ? `Welcome, ${first}` : "Welcome to Kinnest"}</h1>
      <p class="auth-card__lead">${families.length ? "Start a new family space, or join one you've been invited to." : "Set up your family's space, or join the one your family already uses."}</p>
      ${notice(message, "danger")}
      ${invite ? html`
        <section class="auth-option auth-option--invite">
          <span class="auth-option__icon">${ic("members")}</span>
          <div class="auth-option__body">
            <h2 class="auth-option__title">${invite.expired ? "This invite has expired" : `Join ${invite.familyName}`}</h2>
            <p class="auth-option__text">${invite.expired ? `Ask someone in ${invite.familyName} to send you a new invite.` : `You've been invited as ${invite.role === "admin" ? "an admin" : "a member"}. You'll see the family's calendar, lists and records straight away.`}</p>
            <div data-form-error></div>
            ${invite.expired ? "" : html`<button type="button" class="btn btn--primary" data-accept>Join ${invite.familyName}</button>`}
          </div>
        </section>
        <div class="auth-divider"><span>or</span></div>` : ""}
      <div class="auth-options">
        <form class="auth-option" data-form="create" novalidate>
          <span class="auth-option__icon">${ic("sparkle")}</span>
          <div class="auth-option__body">
            <h2 class="auth-option__title">Start a family space</h2>
            <p class="auth-option__text">You'll be its owner and can invite others.</p>
            <div data-form-error></div>
            ${field({ name: "familyName", label: "Family name", value: localData?.familyName ?? "", autofocus: !invite, maxLength: 60, extra: 'placeholder="e.g. The Rahman Family"' })}
            ${localData ? html`
              <label class="auth-check">
                <input type="checkbox" name="bring" value="yes" checked>
                <span>Bring the ${localData.records} ${localData.records === 1 ? "record" : "records"} saved in this browser into the new family</span>
              </label>` : ""}
            <button type="submit" class="btn btn--primary">Create family</button>
          </div>
        </form>
        <form class="auth-option" data-form="join" novalidate>
          <span class="auth-option__icon">${ic("mail")}</span>
          <div class="auth-option__body">
            <h2 class="auth-option__title">Join with an invite code</h2>
            <p class="auth-option__text">Ask someone in your family for the code or link from Settings → Family & account.</p>
            <div data-form-error></div>
            ${field({ name: "code", label: "Invite code", maxLength: 20, extra: 'autocapitalize="characters" spellcheck="false" placeholder="e.g. 7F3K9QX2LM"' })}
            <button type="submit" class="btn btn--secondary">Join family</button>
          </div>
        </form>
      </div>
      <p class="auth-signed-in">Signed in as <strong>${user.email}</strong> · <button type="button" class="auth-link" data-signout>Sign out</button></p>
    </div>`, { wide: true, title: "Your family" });

  el.querySelector("[data-back]")?.addEventListener("click", onBack);
  el.querySelector("[data-signout]").addEventListener("click", onSignOut);
  el.querySelector("[data-accept]")?.addEventListener("click", async (e) => {
    const b = e.currentTarget;
    b.classList.add("is-loading");
    b.disabled = true;
    try {
      await onJoin(invite.code);
    } catch (err) {
      paint(el.querySelector(".auth-option--invite [data-form-error]"), notice(err.message, "danger"));
      b.classList.remove("is-loading");
      b.disabled = false;
    }
  });
  bindForm(el.querySelector('[data-form="create"]'), {
    validate: (v) => ({ familyName: v.familyName ? "" : "Give your family a name." }),
    action: (v) => onCreate({ name: v.familyName, bring: v.bring === "yes" }),
  });
  bindForm(el.querySelector('[data-form="join"]'), {
    validate: (v) => ({ code: v.code ? (/^[A-Za-z0-9]{6,20}$/.test(v.code.replace(/[\s-]/g, "")) ? "" : "Invite codes are letters and numbers, like 7F3K9QX2LM.") : "Enter the invite code you were sent." }),
    action: (v) => onJoin(v.code.replace(/[\s-]/g, "").toUpperCase()),
  });
}

/** Shown while account details load, and when the account service can't be reached. */
export function showLoading(text = "Opening your family…") {
  open(html`<div class="auth-card auth-card--center"><span class="spinner" aria-hidden="true"></span><p class="auth-card__lead" role="status">${text}</p></div>`);
}

export function showProblem({ title, message, onRetry, onDemo }) {
  const el = open(html`
    <div class="auth-card auth-card--center">
      <span class="auth-card__icon auth-card__icon--warning">${ic("alert")}</span>
      <h1 class="auth-card__title">${title}</h1>
      <p class="auth-card__lead">${message}</p>
      <button type="button" class="btn btn--primary btn--block" data-retry>Try again</button>
      ${onDemo ? html`<button type="button" class="btn btn--ghost btn--block" data-demo>Explore the demo instead</button>` : ""}
    </div>`, { title });
  el.querySelector("[data-retry]").addEventListener("click", onRetry);
  el.querySelector("[data-demo]")?.addEventListener("click", onDemo);
}
