// Entry point: loads the saved settings, the Alt+X hotkey, starts the timers.

// Saved settings, with migration of old values.
function applySavedSettings(raw, enabled = false) {
  const saved = isSettingsMap(raw) ? { ...raw } : {};
  const migrationKeys = [];
  function migrate(key, value = DEFAULTS[key]) {
    saved[key] = value;
    migrationKeys.push(key);
  }
  const oldVersion = Number.isInteger(saved.version) ? saved.version : 1;
  if (oldVersion < DEFAULTS.version && saved.engine && !saved.model) migrate("model", saved.engine === "lite" ? "sf19-lite" : "sf19-full");
  if (oldVersion < DEFAULTS.version && saved.colourBest === "#1f9d3a") migrate("colourBest");
  if (oldVersion < DEFAULTS.version && saved.colourAlt === "#2f6fdd") migrate("colourAlt");
  if (oldVersion < 3 && saved.opacity === 90) migrate("opacity");
  if (oldVersion < DEFAULTS.version && saved.colourPremove === "#d62828") migrate("colourPremove");
  if (oldVersion < 9) {
    for (const key of ["accent", "colourBest", "colourAlt", "colourOutline"]) {
      if (saved[key] === "#e4572e") migrate(key);
    }
    if (Object.hasOwn(saved, "crabCursor")) migrate("crabCursor");
    if (Object.hasOwn(saved, "crabTalk")) migrate("crabTalk");
  }
  // Old Elo scale: the top (3190) meant full strength.
  if (oldVersion < 4 && Number.isFinite(saved.elo)) {
    if (saved.elo >= 3190) migrate("elo", 3800);
    else if (saved.elo < 1320 && saved.model !== "fairy") migrate("elo", 1320);
  }
  Object.assign(settings, JSON.parse(JSON.stringify(DEFAULTS)));
  for (const key of Object.keys(DEFAULTS)) {
    if (Object.prototype.hasOwnProperty.call(saved, key)) settings[key] = saved[key];
  }
  settings.enabled = enabled;
  settings.version = DEFAULTS.version;
  for (const [key] of settingsMapDepth) {
    const map = isSettingsMap(settings[key]) ? settings[key] : {};
    settings[key] = Object.fromEntries(Object.entries(map).filter(([name]) => safeSettingsKey(name)));
  }
  settings.sections = { ...DEFAULTS.sections, ...settings.sections };
  for (const [key, value] of Object.entries(DEFAULTS)) {
    if (typeof value === "boolean" && typeof settings[key] !== "boolean") settings[key] = value;
    if (typeof value === "string" && typeof settings[key] !== "string") settings[key] = value;
    if (typeof value === "number" && !Number.isFinite(settings[key])) {
      settings[key] = settings[key] !== null && Number.isFinite(Number(settings[key])) ? Number(settings[key]) : value;
    }
  }
  for (const c of CONTROLS) {
    if (c.type === "range") settings[c.key] = Math.min(c.max, Math.max(c.min, settings[c.key]));
    if ((c.type === "select" || c.type === "modelpick") && !c.opts.some(([v]) => v === settings[c.key])) settings[c.key] = DEFAULTS[c.key];
    if (c.type === "color" && !/^#[0-9a-f]{6}$/i.test(settings[c.key])) settings[c.key] = DEFAULTS[c.key];
  }
  normalizeStrength();
  observedSettings = snapshotSettings();
  settingsMigration = undefined;
  if (!Number.isInteger(saved.version) || saved.version < DEFAULTS.version) {
    settingsMigration = {
      from: saved.version ?? null,
      to: DEFAULTS.version,
      ops: migrationKeys.map((key) => ({ path: [key], value: observedSettings[key] })),
    };
  }
  settingsLoaded = true;
}

async function loadSettings() {
  let raw;
  try {
    raw = (await browser.storage.local.get("stockcrab"))?.stockcrab;
  } catch {
    if (extensionAlive()) setTimeout(loadSettings, 1000);
    return;
  }
  applySavedSettings(raw);
  syncPanel();
  if (root()) {
    loadUciOptions();
    refreshUpdate(false);
  }
}
// Read the newest committed snapshot once local writes settle, not a stale event
// payload. Do not write anything back or overwrite a tab's own master switch.
let settingsSyncNeeded = false;
let settingsSyncRunning = false;
async function syncStoredSettings() {
  if (!settingsLoaded || settingsSyncRunning || savingSettings || pendingSettings.size) return;
  settingsSyncRunning = true;
  const revision = settingsWriteRevision;
  settingsSyncNeeded = false;
  try {
    const raw = (await browser.storage.local.get("stockcrab"))?.stockcrab;
    if (revision !== settingsWriteRevision || savingSettings || pendingSettings.size) {
      settingsSyncNeeded = true;
      return;
    }
    if (settingsSyncNeeded) return; // another storage event arrived during the read
    const old = JSON.stringify(observedSettings);
    const oldModel = settings.model;
    applySavedSettings(raw, settings.enabled);
    if (JSON.stringify(observedSettings) === old) return;
    syncPanel();
    if (settings.enabled && root()) {
      rerender();
      const board = getBoard();
      if (board) placeEval(board);
    }
    if (oldModel !== settings.model && root()) loadUciOptions();
  } catch {
    // A later write, storage event or navigation will reconcile the state.
  } finally {
    settingsSyncRunning = false;
    if (settingsSyncNeeded) void syncStoredSettings();
  }
}
try {
  browser.storage.onChanged?.addListener((changes, area) => {
    if (area === "local" && Object.hasOwn(changes, "stockcrab")) {
      settingsSyncNeeded = true;
      void syncStoredSettings();
    }
  });
} catch {}
void loadSettings().then(() => {
  if (settingsSyncNeeded) void syncStoredSettings();
});

document.addEventListener("keydown", (e) => {
  if (!settingsLoaded || MOBILE || !extensionAlive() || !settings.hotkey || !e.altKey || e.ctrlKey || e.metaKey || e.code !== "KeyX") return;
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
