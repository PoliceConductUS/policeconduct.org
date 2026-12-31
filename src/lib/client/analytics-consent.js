const CHOICE_KEY = "ipc-analytics-consent-v1";

const readChoices = () => {
  try {
    const saved = window.localStorage.getItem(CHOICE_KEY);
    const choice = JSON.parse(saved);
    if (
      !choice ||
      !["granted", "denied"].includes(choice.analytics) ||
      !["granted", "denied"].includes(choice.advertising)
    )
      return null;
    return choice;
  } catch {
    return null;
  }
};

/** True when the browser sends a Global Privacy Control signal. */
export const globalPrivacyControl = () =>
  window.navigator?.globalPrivacyControl === true;

export const readAnalyticsChoice = () => readChoices()?.analytics ?? null;
// A Global Privacy Control signal is an opt-out of advertising use, so it
// overrides any saved advertising choice.
export const readAdvertisingChoice = () =>
  globalPrivacyControl() ? "denied" : (readChoices()?.advertising ?? "denied");

export const advertisingSettings = (choice) => ({
  allow_ad_personalization_signals: choice === "granted",
  allow_google_signals: choice === "granted",
});

export const consentState = (choice, advertising = "denied") => ({
  analytics_storage: choice === "granted" ? "granted" : "denied",
  ad_storage: advertising === "granted" ? "granted" : "denied",
  ad_user_data: advertising === "granted" ? "granted" : "denied",
  ad_personalization: advertising === "granted" ? "granted" : "denied",
});

const clearCookies = (analytics, advertising) => {
  const host = window.location.hostname.split(".");
  const domains = ["", ...host.map((_, index) => host.slice(index).join("."))];
  for (const cookie of document.cookie.split(";")) {
    const name = cookie.trim().split("=")[0];
    const analyticsCookie = name === "_ga" || name.startsWith("_ga_");
    const advertisingCookie =
      name.startsWith("_gcl_") || name === "_gac" || name.startsWith("_gac_");
    if (!(analytics && analyticsCookie) && !(advertising && advertisingCookie))
      continue;
    for (const domain of domains) {
      document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax${domain ? `; Domain=${domain}` : ""}`;
    }
  }
};

export const initializeConsentControls = () => {
  const panel = document.querySelector("[data-analytics-consent]");
  const settings = document.querySelector("[data-privacy-settings]");
  if (!panel || !settings) return;
  const status = panel.querySelector("[data-consent-status]");
  const analytics = panel.querySelector("[data-analytics-enabled]");
  const advertising = panel.querySelector("[data-advertising-enabled]");
  const gpcNote = panel.querySelector("[data-gpc-note]");
  // Browsers older than Safari 15.4 and Firefox 98 have no dialog element:
  // there the panel opens in place, pinned to the bottom of the window.
  const modal = typeof panel.showModal === "function";
  const show = () => {
    panel.hidden = false;
    if (panel.hasAttribute("open")) return;
    if (modal) panel.showModal();
    else panel.setAttribute("open", "");
  };
  const hide = () => {
    if (modal) panel.close();
    else panel.removeAttribute("open");
    panel.hidden = true;
  };
  if (!modal) panel.setAttribute("data-no-modal", "");
  const render = () => {
    const choice = readAnalyticsChoice();
    analytics.checked = choice === "granted";
    advertising.checked = readAdvertisingChoice() === "granted";
    advertising.disabled = globalPrivacyControl();
    gpcNote.hidden = !globalPrivacyControl();
    status.textContent = "";
  };
  const apply = (choice, ads) => {
    if (typeof window.gtag === "function") {
      window.gtag("set", advertisingSettings(ads));
      window.gtag("consent", "update", consentState(choice, ads));
    }
    clearCookies(choice !== "granted", ads !== "granted");
  };
  settings.hidden = false;
  render();
  if (readAnalyticsChoice() === null) show();
  panel.addEventListener("cancel", () => {
    panel.hidden = true;
  });
  settings.addEventListener("click", () => {
    render();
    show();
  });
  const save = (choice, requestedAds) => {
    const ads = globalPrivacyControl() ? "denied" : requestedAds;
    apply(choice, ads);
    advertising.checked = ads === "granted";
    analytics.checked = choice === "granted";
    try {
      window.localStorage.setItem(
        CHOICE_KEY,
        JSON.stringify({ analytics: choice, advertising: ads }),
      );
      hide();
    } catch {
      // The new choice was not saved, so the earlier one must not come back
      // on the next visit.
      try {
        window.localStorage.removeItem(CHOICE_KEY);
      } catch {
        // Storage is unavailable, so there is no earlier choice to remove.
      }
      status.textContent =
        "Your choice applies to this page. Your browser could not save it for your next visit.";
    }
  };
  panel.querySelectorAll("[data-analytics-choice]").forEach((button) => {
    button.addEventListener("click", () =>
      save(button.dataset.analyticsChoice, button.dataset.analyticsChoice),
    );
  });
  panel.querySelector("[data-analytics-save]").addEventListener("click", () => {
    save(
      analytics.checked ? "granted" : "denied",
      advertising.checked ? "granted" : "denied",
    );
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== CHOICE_KEY && event.key !== null) return;
    apply(readAnalyticsChoice(), readAdvertisingChoice());
    if (readAnalyticsChoice() === null) show();
    else hide();
    render();
  });
  clearCookies(
    readAnalyticsChoice() !== "granted",
    readAdvertisingChoice() !== "granted",
  );
};
