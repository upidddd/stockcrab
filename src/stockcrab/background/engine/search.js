// Runs one search.

let lastFen = null;
function pieces(fen) {
  return (fen.split(" ")[0].match(/[a-z]/gi) || []).length;
}
const START_PLACEMENT = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
// Same game: keep the hash.
function sameGame(fen) {
  if (lastFen === null || fen.split(" ")[0] === START_PLACEMENT) return false;
  return pieces(fen) <= pieces(lastFen);
}

function startSearch(req) {
  req.hist = new Map();
  if (!sameGame(req.fen)) send("ucinewgame");
  lastFen = req.fen;
  const model = MODELS[modelId];
  const clampElo = (v) => Math.max(model.elo[0], Math.min(model.elo[1], v));
  req.weak = 0;
  req.eloNodes = 0;
  if (model.maia) {
    option("UCI_LimitStrength", true);
    option("UCI_Elo", clampElo(req.maiaRating ?? 1500));
    option("Opponent Elo", clampElo(req.maiaOppo > 500 ? req.maiaOppo : req.maiaRating ?? 1500));
  } else if (req.strengthBy === "skill") {
    if (!model.noElo) option("UCI_LimitStrength", false);
    option("Skill Level", Math.max(0, Math.min(20, req.skill ?? 20)));
  } else setStrength(req, model);
  option("MultiPV", Math.min(256, Math.max(req.multipv ?? 1, req.aggression > 0 ? 2 : 1, req.weak > 0 ? WEAK_LINES : 1)));
  if (!model.noElo && !model.crab) option("UCI_ShowWDL", !!req.wdl);
  // StockCrab's own engine: its character, and whether the crab talks
  if (model.crab) {
    option("Personality", req.character || "Balanced");
    option("Talk", !!req.talk);
  }
  if (model.nnue) option("Use NNUE", req.nnue !== false);
  option("Hash", Math.min(req.hash || 128, model.maxHash));
  applyUserOptions(req.uci);
  send(`position fen ${req.fen}${req.moves && req.moves.length ? " moves " + req.moves.join(" ") : ""}`);
  const go = ["go"];
  const nodes = [req.nodes, req.eloNodes].filter((n) => n > 0);
  if (model.quick) go.push(`depth ${Math.max(1, Math.min(30, req.quickDepth || 8))}`);
  else if (req.depth > 0) go.push(`depth ${req.depth}`);
  if (nodes.length) go.push(`nodes ${Math.min(...nodes)}`);
  go.push(`movetime ${req.movetime}`);
  send(req.goCmd ?? go.join(" "));
}

function searchResult(done, line) {
  let move = line.split(/\s+/)[1];
  const { lines, depth } = finalLines(done);
  try {
    if (done.weak > 0 && lines.length > 1) move = pickWeak(done, lines) || move;
    else if (done.aggression > 0 && lines.length > 1) move = pickAggressive(done, lines) || move;
  } catch (e) {
    console.error("[stockcrab] move pick failed", e);
  }
  const chosen = lines.find((l) => l.move === move) || deepestFor(done, move);
  const readable = ({ move, pv, score, mate, depth, wdl, share }) => ({ move, pv, score, mate, depth, wdl, share });
  return {
    id: done.id, move, depth, maia: !!MODELS[modelId].maia, say: done.say || null,
    chosen: chosen ? readable(chosen) : null, lines: lines.map(readable),
  };
}
