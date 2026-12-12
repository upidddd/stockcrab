// UCI option parsing, worker configuration and browser cache.

// Options the panel's own controls set, or that make no sense in a browser: not offered as engine options.
const MANAGED_OPTIONS = new Set([
  "MultiPV", "UCI_Elo", "UCI_LimitStrength", "Skill Level", "Hash", "Threads", "UCI_ShowWDL", "Use NNUE", "Opponent Elo",
  "Personality", "Talk", "Clear Hash",
  "EvalFile", "EvalFileSmall", "Debug Log File", "SyzygyPath", "NumaPolicy", "UCI_Variant", "VariantPath", "Protocol",
]);

// UCI options each model reports, kept between sessions: { model: [{ name, type, def, min, max, vars }] }
const engineOptions = Object.create(null);
const optionStorage = browser.storage?.local ?? globalThis.chrome?.storage?.local;
const readEngineOptions = Promise.resolve().then(() => optionStorage?.get("stockcrabOptions")).then((result) => {
  const saved = result?.stockcrabOptions || {};
  for (const id of Object.keys(MODELS)) {
    if (!Object.hasOwn(engineOptions, id) && Array.isArray(saved[id])) engineOptions[id] = saved[id];
  }
}).catch(() => {});
let writingEngineOptions = readEngineOptions;
function noteOption(line, list) {
  const at = line.indexOf(" type ");
  if (at < 0) return;
  const name = line.slice("option name ".length, at).trim();
  const words = line.slice(at + 6).split(" ");
  const o = { name, type: words[0], def: "", vars: [] };
  for (let i = 1; i < words.length; i++) {
    const w = words[i];
    if (w === "default") {
      const vals = [];
      while (i + 1 < words.length && !["min", "max", "var"].includes(words[i + 1])) vals.push(words[++i]);
      o.def = vals.join(" ").replace(/^<empty>$/, "");
    } else if (w === "min") o.min = Number(words[++i]);
    else if (w === "max") o.max = Number(words[++i]);
    else if (w === "var") {
      const vals = [];
      while (i + 1 < words.length && words[i + 1] !== "var") vals.push(words[++i]);
      o.vars.push(vals.join(" "));
    }
  }
  if (o.type === "button" || MANAGED_OPTIONS.has(name)) return;
  const i = list.findIndex((x) => x.name === name);
  if (i >= 0) list[i] = o;
  else list.push(o);
}

function saveEngineOptions(id, list) {
  engineOptions[id] = list;
  writingEngineOptions = writingEngineOptions.then(() => optionStorage?.set({ stockcrabOptions: { ...engineOptions } })).catch(() => {});
}

function applyOptions() {
  sentOptions = new Map();
  userOptions = new Set();
  option("Hash", Math.min(128, MODELS[modelId].maxHash));
  option("Threads", 1);
  option("Skill Level", 20);
  option("Move Overhead", 30);
}
// The user's own engine options; ones dropped since the last search go back to their default.
let userOptions = new Set();
function applyUserOptions(values) {
  const known = new Map((engineOptions[modelId] || []).map((o) => [o.name, o]));
  for (const name of userOptions) if (!(values && name in values) && known.has(name)) option(name, known.get(name).def);
  userOptions = new Set();
  for (const [name, v] of Object.entries(values || {})) {
    if (!known.has(name) || v === undefined || v === null) continue;
    option(name, v);
    userOptions.add(name);
  }
}

// setoption, only when the value changes
let sentOptions = new Map();
function option(name, value) {
  if (sentOptions.get(name) === String(value)) return;
  sentOptions.set(name, String(value));
  send(`setoption name ${name} value ${value}`);
}
