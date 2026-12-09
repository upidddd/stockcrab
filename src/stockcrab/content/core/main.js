// Entry point: loads the saved settings, the Alt+X hotkey, starts the timers.

// saved settings, with migration of old values
try {
  browser.storage.local.get("stockcrab").then((r) => {
    storedJson = {};
    for (const k of Object.keys(r.stockcrab || {})) storedJson[k] = JSON.stringify(r.stockcrab[k]);
    try {
      if (r.stockcrab) {
        const saved = { ...r.stockcrab };
        if (saved.engine && !saved.model) saved.model = saved.engine === "lite" ? "sf19-lite" : "sf19-full"; // old saves
        delete saved.engine;
        if (saved.colourBest === "#1f9d3a") delete saved.colourBest;
        if (saved.colourAlt === "#2f6fdd") delete saved.colourAlt;
        if ((saved.version || 1) < 3 && saved.opacity === 90) delete saved.opacity;
        if ((saved.version || 1) < 2) delete saved.showSquare;
        if (saved.colourPremove === "#d62828") delete saved.colourPremove;
        if ((saved.version || 1) < 9) {
          // 0.3: the rebrand. The old orange becomes the new red; the crab cursor and comments start off
          for (const k of ["accent", "colourBest", "colourAlt", "colourOutline"]) if (saved[k] === "#e4572e") delete saved[k];
          delete saved.crabCursor;
          delete saved.crabTalk;
        }
        // 0.2: one Elo scale 200 – 3800; the old top (3190) meant full strength, below a model's range it played at its lowest
        if (saved.eloByModel && typeof saved.eloByModel !== "object") delete saved.eloByModel;
        if ((saved.version || 1) < 4 && Number.isFinite(saved.elo)) {
          if (saved.elo >= 3190) saved.elo = 3800;
          else if (saved.elo < 1320 && saved.model !== "fairy") saved.elo = 1320;
        }
        Object.assign(settings, saved, { enabled: false });
        settings.version = DEFAULTS.version;
        settings.sections = { ...DEFAULTS.sections, ...(r.stockcrab.sections || {}) };
        if (!settings.presets || typeof settings.presets !== "object") settings.presets = {};
        if (!settings.uci || typeof settings.uci !== "object") settings.uci = {};
        for (const k of Object.keys(settings)) if (!(k in DEFAULTS)) delete settings[k]; // settings that no longer exist
        try {
          for (const c of CONTROLS) {
            // keep saved values inside the slider ranges
            if (c.type === "range" && !(Number.isFinite(settings[c.key]) && settings[c.key] >= c.min && settings[c.key] <= c.max)) {
              settings[c.key] = Math.min(c.max, Math.max(c.min, Number.isFinite(Number(settings[c.key])) ? Number(settings[c.key]) : DEFAULTS[c.key]));
            }
            // a value no control offers (an old model name, a broken colour) goes back to the default
            if ((c.type === "select" || c.type === "modelpick") && !c.opts.some(([v]) => v === settings[c.key])) settings[c.key] = DEFAULTS[c.key];
            if (c.type === "color" && !/^#[0-9a-f]{6}$/i.test(settings[c.key])) settings[c.key] = DEFAULTS[c.key];
          }
        } catch {}
      }
      normalizeStrength(); // each model's own Elo, inside the range it supports
      syncPanel();
      if (root()) {
        loadUciOptions();
        refreshUpdate(false);
      }
    } finally {
      settingsLoaded = true;
    }
  });
} catch {}

// Other open chess tabs share these preferences. Keep their controls and behavior in step with storage updates.
try {
  browser.storage.onChanged.addListener((changes, area) => {
    const change = area === "local" && changes.stockcrab;
    const saved = change && change.newValue;
    if (!settingsLoaded || !saved || typeof saved !== "object") return;

    const old = change.oldValue || {};
    const enabled = settings.enabled; // the master switch remains local to this page
    const oldModel = settings.model;
    let updated = false;
    for (const k of Object.keys(DEFAULTS)) {
      if (k === "enabled") continue;
      const previous = JSON.stringify(old[k]);
      // Keep a local edit that has not reached storage yet; otherwise accept the new shared value.
      if (storedJson[k] !== undefined && storedJson[k] !== previous) continue;
      const value = Object.prototype.hasOwnProperty.call(saved, k) ? saved[k] : DEFAULTS[k];
      if (JSON.stringify(settings[k]) !== JSON.stringify(value)) updated = true;
      settings[k] = value;
      storedJson[k] = JSON.stringify(value);
    }
    settings.enabled = enabled;
    if (!updated) return;

    settings.sections = { ...DEFAULTS.sections, ...(settings.sections || {}) };
    if (!settings.presets || typeof settings.presets !== "object") settings.presets = {};
    if (!settings.uci || typeof settings.uci !== "object") settings.uci = {};
    normalizeStrength();
    lastKey = null;
    candidateKey = null;
    syncPanel();
    if (settings.enabled) {
      if (settings.model !== oldModel) sendEngineChoice();
      rerender();
      placeEval(getBoard());
    }
    loadUciOptions();
    save();
  });
} catch {}

document.addEventListener("keydown", (e) => {
  if (!extensionAlive() || !settings.hotkey || !e.altKey || e.ctrlKey || e.metaKey || e.code !== "KeyX") return;
  const t = e.target;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  e.preventDefault();
  setEnabled(!settings.enabled);
});

async function refreshEngineInfo() {
  if (root()) syncHud(root());
  const el = root()?.querySelector(".einfo");
  if (!el) return;
  if (!settings.enabled) {
    el.textContent = "Off";
    return;
  }
  try {
    const st = await browser.runtime.sendMessage({ type: "status" });
    const state = !st ? "no reply" : st.engineError ? "error" : st.ready ? "ready" : "starting…";
    el.textContent = st ? `${st.modelName || "Engine"} · ${state}` : "Engine: no reply";
    el.title = st?.notice || "";
    if (st?.notice) el.textContent = st.notice;
  } catch (e) {
    el.textContent = "Engine: no reply";
  }
}
const infoTimer = setInterval(refreshEngineInfo, 3000);

// an old copy stops when the extension is reloaded
const tickTimer = setInterval(() => {
  if (extensionAlive()) return tick();
  clearInterval(tickTimer);
  clearInterval(infoTimer);
}, 250);
