// Default settings, loop state, saving.

const MOBILE = BUILD === "mobile";
const DEFAULTS = {
  enabled: false,
  collapsed: MOBILE, // on a phone the panel starts as a strip under the board
  // engine
  elo: 3800, // within the model's own range (MODEL_INFO), its top = full strength; kept per model in eloByModel
  eloByModel: {}, // model -> Elo, so each engine keeps its own strength
  skillByModel: {}, // model -> Skill level
  movetime: MOBILE ? 3000 : 6000,
  depth: 0, // 0 = no limit
  aggression: 0,
  hash: MOBILE ? 32 : 128,
  side: "auto", // "auto", "w", "b" or "turn" (whoever is to move)
  model: MOBILE ? "sf19-lite" : "sf19-full",
  strengthBy: "elo", // "elo" or "skill"
  skill: 20, // Skill Level 0..20
  nodes: 0, // thousands of nodes, 0 = no limit
  showWdl: false,
  useNnue: true, // Fairy-Stockfish: NNUE or classical evaluation
  character: "Balanced", // StockCrab v1's personality
  crabTalk: false, // StockCrab v1 comments on the game in the status line
  maiaRating: 1500,
  maiaOppo: 500, // 500 = same as maiaRating
  maiaShow: "score", // card shows "share" of players or "score"
  maiaMinShare: 5, // % of players
  openingWhite: "", // opening name, "Any book line" or "Gambits"; empty = engine only
  openingBlack: "",
  quickDepth: 8, // the Quick model's fixed depth
  uci: {}, // the user's own engine options: model -> { option: value }
  bookMaxLoss: 150, // cp behind the engine's move; 500 = never leave the book
  // moves
  others: MOBILE ? 1 : 2, // extra moves next to the best one
  goodWithin: 50, // cp behind the best
  scoreUnits: "pawns",
  showList: true,
  lineLength: 4, // moves of the best line in the list, 0 = off
  scoresFor: "mover", // "mover" (the side to move) or "white"
  evalBar: true,
  threat: false, // the opponent's threat: their best move if it were their turn
  colourThreat: "#3b82f6",
  // premove
  premove: true,
  premoveMode: "smart", // "smart", "likely" or "safe"
  obviousLead: 80, // cp
  replyGap: 20, // cp
  pawnTrade: true,
  tradeTolerance: 100, // cp
  likelyCount: 4,
  likelyWithin: 100, // cp
  safeGap: 25, // cp
  premovePer: 240, // ms per opponent reply
  // look
  colourBest: "#d62828",
  colourAlt: "#d62828",
  colourPremove: "#00b8d4",
  colourOutline: "#d62828",
  lineWidth: 100,
  opacity: 70,
  blur: MOBILE ? 0 : 4, // px, 0 = off
  hintStyle: "flat", // "flat" or "glossy"
  gloss: 60, // how strong the glossy lighting is, 0 - 100
  panelIcon: "", // the user's own picture for the panel's header (a data: PNG), empty = the crab
  showOutline: true,
  showHead: true,
  showLabels: true,
  version: 9, // for migrations
  animate: true,
  // panel
  theme: "auto", // "auto", "light" or "dark"
  accent: "#d62828", // panel, HUD and cursor trail
  cursorTrail: false,
  crabCursor: false, // the purple crab as the mouse pointer while StockCrab v1 gives the hints
  corner: "br",
  hotkey: true,
  showHud: false,
  hudCorner: "tl",
  checkUpdates: true,
  sections: { configs: false, engine: !MOBILE, uci: false, moves: false, analysis: false, opening: false, premove: false, look: false, panel: false },
  presets: {}, // saved configs: name -> settings
};
let settings = JSON.parse(JSON.stringify(DEFAULTS));

// Stage changes against the effective (normalized) starting values, not just raw saved keys.
let settingsLoaded = false;
let observedSettings;
let settingsMigration;
let pendingSettings = new Map();
let savingSettings = false;
let settingsWriteRevision = 0;
let settingsRetry = null;
let settingsRetryDelay = 250;
const settingsMapDepth = new Map([
  ["eloByModel", 1], ["skillByModel", 1], ["sections", 1], ["presets", 1], ["uci", 2],
]);
const safeSettingsKey = (key) => !["__proto__", "prototype", "constructor"].includes(key);
const isSettingsMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function snapshotSettings() {
  const keys = Object.keys(DEFAULTS).filter((k) => k !== "enabled" && k !== "version");
  return Object.fromEntries(keys.map((k) => [k, JSON.parse(JSON.stringify(settings[k] ?? DEFAULTS[k]))]));
}

function settingsDiff(path, before, after, depth, out) {
  if (depth) {
    const oldMap = isSettingsMap(before) ? before : {};
    const newMap = isSettingsMap(after) ? after : {};
    for (const key of new Set([...Object.keys(oldMap), ...Object.keys(newMap)])) {
      if (safeSettingsKey(key)) settingsDiff([...path, key], oldMap[key], newMap[key], depth - 1, out);
    }
  } else if (JSON.stringify(before) !== JSON.stringify(after)) {
    out.set(JSON.stringify(path), after === undefined ? { path, remove: true } : { path, value: after });
  }
}

async function flushSettings() {
  if (savingSettings || settingsRetry !== null || !pendingSettings.size) return;
  savingSettings = true;
  const batch = pendingSettings;
  pendingSettings = new Map();
  try {
    const result = await browser.runtime.sendMessage({
      type: "stockcrab-settings-patch", ops: [...batch.values()], migration: settingsMigration,
    });
    if (!result?.ok) throw new Error("Settings write failed");
    settingsMigration = undefined;
    settingsRetryDelay = 250;
  } catch {
    // Newer changes to the same key beat failed older changes.
    pendingSettings = new Map([...batch, ...pendingSettings]);
    settingsRetry = setTimeout(() => {
      settingsRetry = null;
      void flushSettings();
    }, settingsRetryDelay);
    settingsRetryDelay = Math.min(4000, settingsRetryDelay * 2);
  } finally {
    savingSettings = false;
  }
  if (settingsRetry === null && pendingSettings.size) void flushSettings();
  else if (settingsRetry === null && settingsSyncNeeded) void syncStoredSettings();
}

function save() {
  if (!settingsLoaded) return;
  const snapshot = snapshotSettings();
  settingsWriteRevision++;
  for (const [key, next] of Object.entries(snapshot)) {
    settingsDiff([key], observedSettings[key], next, settingsMapDepth.get(key) || 0, pendingSettings);
  }
  observedSettings = snapshot;
  void flushSettings();
}
