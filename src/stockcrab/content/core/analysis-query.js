// Translate one sampled position + settings into an engine request snapshot.
// The deduplication key is derived from the actual payload, not UI controls.
function planAnalysis(position, opts, engine, canSearch, mine) {
  const { fen } = position;
  const uci = opts.uci?.[opts.model];
  const common = { fen, model: opts.model, hash: opts.hash, nnue: opts.useNnue, uci: uci ? { ...uci } : undefined };
  let primary;
  let skipped;
  if (mine) {
    primary = {
      ...common, type: "hint", elo: opts.elo, movetime: engine.quick ? 20000 : opts.movetime, depth: opts.depth,
      aggression: engine.crab ? 0 : opts.aggression, multipv: 1 + opts.others, nodes: opts.nodes * 1000,
      strengthBy: engine.crab ? "elo" : opts.strengthBy, skill: opts.skill, wdl: opts.showWdl,
      maiaRating: opts.maiaRating, maiaOppo: opts.maiaOppo, quickDepth: opts.quickDepth,
      character: opts.character, talk: opts.crabTalk,
      opening: (fen.split(" ")[1] === "w" ? opts.openingWhite : opts.openingBlack).trim(),
      bookMaxLoss: opts.bookMaxLoss >= 500 ? 1e9 : opts.bookMaxLoss,
    };
  } else if (opts.premove && canSearch) {
    primary = {
      ...common, type: "premove", movetime: opts.movetime, gap: opts.safeGap, per: opts.premovePer,
      mode: opts.premoveMode, likelyCount: opts.likelyCount, likelyWithin: opts.likelyWithin,
      obviousLead: opts.obviousLead, replyGap: opts.replyGap, pawnTrade: opts.pawnTrade,
      tradeTolerance: opts.tradeTolerance, character: opts.character,
    };
  } else {
    skipped = opts.premove ? "Opponent's turn: premoves need a calculating model" : "Opponent's turn";
  }
  const threatPosition = mine && opts.threat && canSearch && threatFen(fen);
  const threat = threatPosition ? {
    ...common, type: "hint", purpose: "threat", fen: threatPosition, elo: 3800,
    movetime: Math.min(1500, Math.max(400, Math.round(opts.movetime / 4))), multipv: 1, aggression: 0,
  } : null;
  return { fen, mine, primary, threat, skipped, key: JSON.stringify([fen, mine, primary, threat, skipped]) };
}

async function runAnalysisQuery(send, ticket, payload) {
  try {
    const result = await send({ ...payload, id: ticket.id });
    if (!result || result.id !== ticket.id) return { error: "No reply from the engine" };
    if (result.cancelled) return { cancelled: true };
    if (result.error) return { error: result.error };
    return { result };
  } catch (cause) {
    return { error: "Error: " + cause.message, cause };
  }
}
