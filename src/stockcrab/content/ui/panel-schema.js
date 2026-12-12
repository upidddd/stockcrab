// Immutable control and engine metadata; derived display values do not touch the DOM.

function freezePanelSchema(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezePanelSchema(child);
    Object.freeze(value);
  }
  return value;
}

const MOBILE_MODELS = ["stockcrab-v1", "sf19-lite", "sf19-quick", "sf19-asm"]; // the light build ships only these
const MODEL_OPTIONS = freezePanelSchema([
  ["stockcrab-v1", "StockCrab v1"],
  ["sf19-full", "Stockfish 19 · Full"],
  ["sf19-lite", "Stockfish 19 · Lite"],
  ["sf19-quick", "Stockfish 19 · Quick"],
  ["sf11", "Stockfish 11 · Classic"],
  ["sf19-asm", "Stockfish 19 · JavaScript"],
  ["fairy", "Fairy-Stockfish"],
  ["maia3", "Maia 3 · human-like"],
].filter(([id]) => !MOBILE || MOBILE_MODELS.includes(id)));

// What each model can do; the panel shows only the settings that apply.
const MODEL_INFO = freezePanelSchema({
  "stockcrab-v1": { elo: [200, 3000], noWdl: true, crab: true },
  "sf19-full": { elo: [1320, 3190] },
  "sf19-lite": { elo: [1320, 3190] },
  "sf19-quick": { elo: [1320, 3190], quick: true },
  "sf11": { elo: [1320, 3190], noWdl: true, maxHash: 64 },
  "sf19-asm": { elo: [1320, 3190], maxHash: 32 },
  "fairy": { elo: [500, 2850], nnue: true },
  "maia3": { maia: true },
});
const modelInfo = (s = settings) => Object.hasOwn(MODEL_INFO, s.model) ? MODEL_INFO[s.model] : {};

// StockCrab v1's characters, as its engine names them
const CHARACTERS = {
  "Balanced": "Plays the position: no favourite plan, no fear.",
  "Angry Crab": "Goes for your king, hates draws, keeps its knights.",
  "Coward": "King safety first, happy with a draw, trades into safety.",
  "Kamikaze": "Everything at the king; material is a detail.",
  "Hoarder": "Grabs material and holds on to it.",
  "Positional": "Slow squeeze: pawn structure and active pieces over adventures.",
};
const searching = (s) => !modelInfo(s).maia;
const timed = (s) => searching(s) && !modelInfo(s).quick;

// each engine's own Elo range: the slider stops where the engine does, and its top is full strength
const eloRange = (s = settings) => modelInfo(s).elo || [1320, 3190];
const eloText = (v, state) => (v >= eloRange(state)[1] ? `${v} · full` : `${v}`);

const nodesText = (v) => (!v ? "off" : v < 1000 ? v + "k" : (v / 1000).toFixed(v % 1000 ? 2 : 0) + "M");
const secText = (v) => (v / 1000).toFixed(1) + " s";
const CORNERS = [["tl", "Top left"], ["tr", "Top right"], ["bl", "Bottom left"], ["br", "Bottom right"]];

const SECTIONS = freezePanelSchema([
  ["configs", "Configs", [{ key: "_configs", type: "configs" }]],
  ["engine", "Engine", [
    { key: "model", type: "modelpick", label: "Model", opts: MODEL_OPTIONS, fx: "engine" },
    { key: "_crabNote", type: "note", text: "StockCrab's own engine, 280 KB. Search and evaluation settings (aggression, caution, greed, contempt…) are under Engine options.", when: (s) => !!modelInfo(s).crab },
    { key: "character", type: "select", label: "Play style", opts: Object.keys(CHARACTERS).map((k) => [k, k]), fx: "query", when: (s) => !!modelInfo(s).crab },
    { key: "_characterNote", type: "note", text: (s) => CHARACTERS[s.character] || "", when: (s) => !!modelInfo(s).crab },
    { key: "crabTalk", type: "check", label: "Engine comments in the status line", fx: "panel", when: (s) => !!modelInfo(s).crab },
    { key: "_maiaNote", type: "note", text: "Maia suggests the moves players of this rating play most.", when: (s) => !searching(s) },
    { key: "maiaRating", type: "range", label: "Players' rating", min: 600, max: 2600, step: 50, fmt: (v) => v, fx: "query", when: (s) => !searching(s) },
    { key: "maiaOppo", type: "range", label: "Opponent's rating", min: 500, max: 2600, step: 50, fmt: (v) => (v <= 500 ? "same" : v), fx: "query", when: (s) => !searching(s) },
    { key: "maiaShow", type: "select", label: "Card shows", opts: [["score", "Score"], ["share", "Share of players"]], fx: "render", when: (s) => !searching(s) },
    { key: "quickDepth", type: "range", label: "Depth", min: 1, max: 20, step: 1, fmt: (v) => v, fx: "query", when: (s) => !!modelInfo(s).quick },
    { key: "strengthBy", type: "select", label: "Strength by", opts: [["elo", "Elo"], ["skill", "Skill level"]], fx: "query", when: (s) => searching(s) && !modelInfo(s).crab },
    { key: "elo", type: "range", label: "Strength (Elo)", min: 200, max: 3800, bounds: eloRange, step: 10, fmt: eloText, fx: "query", when: (s) => searching(s) && (s.strengthBy !== "skill" || !!modelInfo(s).crab) },
    { key: "skill", type: "range", label: "Skill level", min: 0, max: 20, step: 1, fmt: (v) => (v >= 20 ? "20 (max)" : v), fx: "query", when: (s) => searching(s) && s.strengthBy === "skill" && !modelInfo(s).crab },
    { key: "movetime", type: "range", label: "Think time", min: 500, max: 30000, step: 500, fmt: secText, fx: "query", when: timed },
    { key: "depth", type: "range", label: "Max depth", min: 0, max: 40, step: 1, fmt: (v) => (v ? v : "off"), fx: "query", when: timed },
    { key: "nodes", type: "range", label: "Max nodes", min: 0, max: 5000, step: 50, fmt: nodesText, fx: "query", when: timed },
    { key: "aggression", type: "range", label: "Aggression", min: 0, max: 100, step: 10, fmt: (v) => v + "%", fx: "query", when: (s) => searching(s) && !modelInfo(s).crab },
    { key: "hash", type: "range", label: "Hash memory", min: 16, max: 256, step: 16, fmt: (v, state) => Math.min(v, modelInfo(state).maxHash || 256) + " MB", fx: "query", when: searching },
    { key: "useNnue", type: "check", label: "NNUE evaluation", fx: "query", when: (s) => !!modelInfo(s).nnue },
    { key: "showWdl", type: "check", label: "Show win / draw / loss", fx: "query", when: (s) => !modelInfo(s).noWdl },
  ]],
  ["uci", "Engine options", [{ key: "_uci", type: "uci" }]],
  ["moves", "Moves", [
    { key: "others", type: "range", label: (s) => (searching(s) ? "Other good moves" : "Other popular moves"), min: 0, max: 3, step: 1, fmt: (v) => (v ? v : "none"), fx: "query" },
    { key: "goodWithin", type: "range", label: "Other moves: at most behind by", min: 10, max: 150, step: 10, fmt: (v) => v + " cp", fx: "render", when: searching },
    { key: "maiaMinShare", type: "range", label: "Played by at least", min: 1, max: 30, step: 1, fmt: (v) => v + "%", fx: "render", when: (s) => !searching(s) },
    { key: "scoreUnits", type: "select", label: "Scores as", opts: [["pawns", "Pawns (+0.35)"], ["cp", "Centipawns (+35)"], ["win", "Win chance (62%)"]], fx: "render" },
    { key: "scoresFor", type: "select", label: "Scores for", opts: [["mover", "Side to move"], ["white", "White"]], fx: "render" },
    { key: "showList", type: "check", label: "Move list in the panel", fx: "panel" },
  ]],
  ["analysis", "Analysis", [
    { key: "evalBar", type: "check", label: "Evaluation bar", fx: "panel" },
    { key: "lineLength", type: "range", label: "Best line in the list", min: 0, max: 10, step: 1, fmt: (v) => (v ? v + " moves" : "off"), fx: "render" },
    { key: "threat", type: "check", label: "Show the opponent's threat", fx: "query", when: searching },
    { key: "colourThreat", type: "color", label: "Threat colour", fx: "render", when: (s) => searching(s) && s.threat },
  ]],
  ["opening", "Opening", [
    { key: "openingWhite", type: "opening", label: "As White", fx: "query" },
    { key: "openingBlack", type: "opening", label: "As Black", fx: "query" },
    { key: "bookMaxLoss", type: "range", label: "Leave the book when worse by", min: 20, max: 500, step: 10, fmt: (v) => (v >= 500 ? "never" : v + " cp"), fx: "query", when: (s) => !!(s.openingWhite || s.openingBlack) },
  ]],
  ["premove", "Premove", [
    { key: "_premoveNote", type: "note", text: "Premoves need Stockfish or Fairy-Stockfish.", when: (s) => !searching(s) },
    { key: "premove", type: "check", label: "Show a premove", fx: "query", when: searching },
    { key: "premoveMode", type: "select", label: "Style", opts: [["smart", "When it's worth it"], ["likely", "Always, just in case"], ["safe", "Only if it's safe"]], fx: "query", when: (s) => searching(s) && s.premove },
    { key: "obviousLead", type: "range", label: "Their best move leads by", min: 20, max: 400, step: 20, fmt: (v) => v + " cp", fx: "query", when: (s) => searching(s) && s.premove && s.premoveMode === "smart" },
    { key: "replyGap", type: "range", label: "Your reply leads by", min: 5, max: 100, step: 5, fmt: (v) => v + " cp", fx: "query", when: (s) => searching(s) && s.premove && s.premoveMode === "smart" },
    { key: "likelyCount", type: "range", label: "Likely opponent moves checked", min: 1, max: 8, step: 1, fmt: (v) => v, fx: "query", when: (s) => searching(s) && s.premove && s.premoveMode !== "safe" },
    { key: "likelyWithin", type: "range", label: "Likely moves: within", min: 20, max: 300, step: 20, fmt: (v) => v + " cp", fx: "query", when: (s) => searching(s) && s.premove && s.premoveMode !== "safe" },
    { key: "safeGap", type: "range", label: "Your reply leads by", min: 5, max: 100, step: 5, fmt: (v) => v + " cp", fx: "query", when: (s) => searching(s) && s.premove && s.premoveMode === "safe" },
    { key: "premovePer", type: "range", label: "Check time per opponent move", min: 80, max: 600, step: 20, fmt: (v) => v + " ms", fx: "query", when: (s) => searching(s) && s.premove },
    { key: "pawnTrade", type: "check", label: "Premove pawn retakes", fx: "query", when: (s) => searching(s) && s.premove },
    { key: "tradeTolerance", type: "range", label: "Skip the retake when worse by", min: 20, max: 300, step: 20, fmt: (v) => v + " cp", fx: "query", when: (s) => searching(s) && s.premove && s.pawnTrade },
  ]],
  ["look", "Look", [
    { key: "theme", type: "select", label: "Panel theme", opts: [["auto", "Like the system"], ["light", "Light"], ["dark", "Dark"]], fx: "panel" },
    { key: "accent", type: "color", label: "Accent colour", fx: "panel" },
    { key: "colourBest", type: "color", label: "Best move colour", fx: "render" },
    { key: "colourAlt", type: "color", label: "Other moves colour", fx: "render" },
    { key: "colourPremove", type: "color", label: "Premove colour", fx: "render" },
    { key: "colourOutline", type: "color", label: "Square outline colour", fx: "render" },
    { key: "lineWidth", type: "range", label: "Line width", min: 50, max: 200, step: 10, fmt: (v) => v + "%", fx: "render" },
    { key: "opacity", type: "range", label: "Opacity", min: 30, max: 100, step: 5, fmt: (v) => v + "%", fx: "render" },
    { key: "hintStyle", type: "select", label: "Hint style", opts: [["flat", "Flat"], ["glossy", "Glossy"]], fx: "render" },
    { key: "gloss", type: "range", label: "Gloss", min: 10, max: 100, step: 5, fx: "render", when: (s) => s.hintStyle !== "flat" },
    { key: "blur", type: "range", label: "Blur under the hints", min: 0, max: 12, step: 1, fmt: (v) => (v ? v + " px" : "off"), fx: "render", desktop: true },
    { key: "showOutline", type: "check", label: "Outline the squares", fx: "render" },
    { key: "showHead", type: "check", label: "Arrow head", fx: "render" },
    { key: "showLabels", type: "check", label: "Score on the board", fx: "render" },
    { key: "animate", type: "check", label: "Animations", fx: "panel" },
    { key: "cursorTrail", type: "check", label: "Cursor trail", fx: "panel", desktop: true },
    { key: "crabCursor", type: "check", label: "Crab cursor with StockCrab v1", fx: "panel", desktop: true, when: (s) => !!modelInfo(s).crab },
  ]],
  ["panel", "Panel", [
    { key: "corner", type: "select", label: "Position", opts: CORNERS, fx: "panel", desktop: true },
    { key: "side", type: "select", label: "I play", opts: [["auto", "Auto-detect"], ["w", "White"], ["b", "Black"], ["turn", "Whoever is to move"]], fx: "query" },
    { key: "hotkey", type: "check", label: "Alt+X turns it on and off", fx: "panel", desktop: true },
    { key: "showHud", type: "check", label: "HUD", fx: "panel", desktop: true },
    { key: "hudCorner", type: "select", label: "HUD position", opts: CORNERS, fx: "panel", when: (s) => s.showHud, desktop: true },
    { key: "checkUpdates", type: "check", label: "Check for updates", fx: "panel" },
    { key: "panelIcon", type: "icon", label: "Panel icon" },
    { key: "_update", type: "update" },
  ]],
].map(([id, title, controls]) => [id, title, MOBILE ? controls.filter((c) => !c.desktop) : controls]));
const CONTROLS = Object.freeze(SECTIONS.flatMap(([, , list]) => list));
const QUERY_KEYS = Object.freeze(CONTROLS.filter((c) => c.fx === "query" || c.fx === "engine").map((c) => c.key));

const CONTROL_BY_KEY = Object.freeze(Object.fromEntries(CONTROLS.map((c) => [c.key, c])));
const panelControlRange = (control, state) => control.bounds ? control.bounds(state) : [control.min, control.max];
const panelRangeText = (control, state) => control.fmt ? control.fmt(state[control.key], state) : String(state[control.key]);
const panelControlVisible = (control, state) => !control.when || Boolean(control.when(state));

// HUD rows: every feature that is switched on, as [name, value].
function hudRows(s) {
  const optText = (key) => {
    const c = CONTROL_BY_KEY[key];
    return (c.opts.find(([v]) => v === s[key]) || [, s[key]])[1];
  };
  const [model, build] = optText("model").split(" · ");
  const rows = [[model.replace(/\s+/g, ""), build ? build.replace(/^\w/, (c) => c.toUpperCase()) : ""]];
  if (modelInfo(s).crab) rows.push(["Character", s.character]);
  if (searching(s)) {
    rows.push(["Strength", s.strengthBy === "skill" && !modelInfo(s).crab ? `Skill ${s.skill}` : s.elo >= eloRange(s)[1] ? "Full" : `${s.elo} Elo`]);
    if (modelInfo(s).quick) rows.push(["Depth", String(s.quickDepth)]);
    else {
      rows.push(["ThinkTime", (s.movetime / 1000).toFixed(1) + "s"]);
      if (s.depth) rows.push(["MaxDepth", String(s.depth)]);
      if (s.nodes) rows.push(["MaxNodes", nodesText(s.nodes)]);
    }
    if (s.aggression && !modelInfo(s).crab) rows.push(["Aggression", s.aggression + "%"]);
    if (s.premove) rows.push(["Premove", { smart: "Smart", likely: "Likely", safe: "Safe" }[s.premoveMode] || s.premoveMode]);
    if (s.useNnue === false && modelInfo(s).nnue) rows.push(["ClassicalEval", ""]);
  } else rows.push(["Players", String(s.maiaRating)]);
  const own = Object.keys((s.uci || {})[s.model] || {}).length;
  if (own) rows.push(["EngineOptions", String(own)]);
  if (s.others) rows.push(["OtherMoves", String(s.others)]);
  if (s.showWdl) rows.push(["WinDrawLoss", ""]);
  if (s.openingWhite) rows.push(["WhiteOpening", s.openingWhite]);
  if (s.openingBlack) rows.push(["BlackOpening", s.openingBlack]);
  if (s.evalBar) rows.push(["EvalBar", ""]);
  if (s.threat && searching(s)) rows.push(["Threat", ""]);
  if (s.blur) rows.push(["Blur", s.blur + "px"]);
  if (s.cursorTrail) rows.push(["CursorTrail", ""]);
  if (s.hotkey) rows.push(["Hotkey", "Alt+X"]);
  return rows;
}
