// Serialization and validation of panel presets. No UI or browser API dependencies.

const CONFIG_KEYS = Object.freeze(CONTROLS.filter((c) => !c.key.startsWith("_")).map((c) => c.key));

function configSnapshot(state) {
  const out = {};
  for (const key of CONFIG_KEYS) out[key] = state[key];
  out.uci = cleanConfig({ uci: state.uci }).uci || {};
  return out;
}

const currentConfig = () => configSnapshot(settings);

const validPanelIcon = (v) => typeof v === "string" && (v === "" || (v.length < 300000 && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v)));

function cleanConfig(values) {
  const out = {};
  if (!values || typeof values !== "object" || Array.isArray(values)) return out;
  for (const c of CONTROLS) {
    if (!Object.hasOwn(values, c.key)) continue;
    const v = values[c.key];
    if (c.type === "range" && Number.isFinite(v)) out[c.key] = Math.min(c.max, Math.max(c.min, v));
    else if (c.type === "check" && typeof v === "boolean") out[c.key] = v;
    else if ((c.type === "select" || c.type === "modelpick") && c.opts.some(([o]) => o === v)) out[c.key] = v;
    else if (c.type === "color" && typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)) out[c.key] = v;
    else if (c.type === "opening" && typeof v === "string" && v.length <= 120) out[c.key] = v;
    else if (c.type === "icon" && validPanelIcon(v)) out[c.key] = v;
  }
  if (Object.hasOwn(values, "uci") && values.uci && typeof values.uci === "object" && !Array.isArray(values.uci)) {
    out.uci = {};
    for (const [model, opts] of Object.entries(values.uci)) {
      if (!MODEL_OPTIONS.some(([id]) => id === model) || !opts || typeof opts !== "object" || Array.isArray(opts)) continue;
      const ok = Object.entries(opts).filter(([n, v]) => n.length > 0 && n.length < 60 && (typeof v === "string" || typeof v === "boolean" || Number.isFinite(v)));
      if (ok.length) out.uci[model] = Object.fromEntries(ok);
    }
  }
  return out;
}

function parseConfigDocument(text, filename = "") {
  const data = JSON.parse(text);
  const values = cleanConfig(data?.settings ?? data);
  if (!Object.keys(values).length) throw new Error("no settings");
  const name = (typeof data?.name === "string" && data.name) || filename.replace(/\.json$/i, "").replace(/^stockcrab-/, "");
  return { name, values };
}

function uniqueConfigName(name, existing) {
  const base = String(name || "Config").trim().slice(0, 40) || "Config";
  let candidate = base;
  for (let i = 2; Object.hasOwn(existing, candidate); i++) {
    const suffix = " (" + i + ")";
    candidate = base.slice(0, 40 - suffix.length) + suffix;
  }
  return candidate;
}

const fileName = (name) => "stockcrab-" + (name || "config").replace(/[^\w.-]+/g, "-").replace(/^-|-$/g, "").toLowerCase() + ".json";

// Compute and retain the strength configured for each model without mutating input.
function panelStrength(state, previousModel) {
  const map = (value) => value && typeof value === "object" && !Array.isArray(value) ? { ...value } : {};
  const eloByModel = map(state.eloByModel);
  const skillByModel = map(state.skillByModel);
  const [lo, hi] = eloRange(state);
  let { elo, skill } = state;
  if (previousModel && previousModel !== state.model) {
    eloByModel[previousModel] = elo;
    skillByModel[previousModel] = skill;
    elo = eloByModel[state.model] ?? hi;
    skill = skillByModel[state.model] ?? 20;
  }
  elo = Math.min(hi, Math.max(lo, Number(elo) || hi));
  skill = Number.isFinite(skill) ? Math.min(20, Math.max(0, Math.round(skill))) : 20;
  eloByModel[state.model] = elo;
  skillByModel[state.model] = skill;
  return { elo, skill, eloByModel, skillByModel };
}

function normalizeStrength(previousModel) {
  Object.assign(settings, panelStrength(settings, previousModel));
}
