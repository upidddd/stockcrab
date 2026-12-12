// Premove analysis.

// Premove styles: "safe", "likely", "smart".
const SAFE_GAP_CP = 25;
const PREMOVE_BUDGET_MS = 25000;

const isWhitePiece = (p) => p === p.toUpperCase();

async function analysePremove(msg, mine, ctx) {
  const started = Date.now();
  const none = (reason, extra = {}) => ({ id: msg.id, premove: null, reason, ...extra });
  const base = { id: msg.id, fen: msg.fen, elo: ELO_MAX, aggression: 0, hash: msg.hash, nnue: msg.nnue, uci: msg.uci };
  const per = msg.per || Math.max(120, Math.min(300, Math.round((msg.movetime || 4000) / 25)));
  const gap = msg.gap ?? SAFE_GAP_CP;

  // opponent's legal moves
  const listDepth = msg.mode === "smart" || msg.mode === "likely" ? 8 : 4;
  const all = await submit({ ...base, multipv: 256, movetime: 2500, goCmd: `go depth ${listDepth}` }, mine);
  if (mine.cancelled || all.error || !all.lines) return none(all.error ? "error" : "cancelled", { error: all.error });
  ctx.all = all;
  const theirMoves = all.lines.map((l) => l.move);
  if (!theirMoves.length) return none("no moves");

  const playable = (move) => {
    const piece = pieceAt(msg.fen, move.slice(0, 2));
    const ourColourWhite = msg.fen.split(" ")[1] === "b";
    return !!piece && isWhitePiece(piece) === ourColourWhite;
  };

  if (msg.mode === "likely" || msg.mode === "smart") {
    const within = msg.likelyWithin ?? 100;
    const count = Math.max(1, Math.min(8, msg.likelyCount ?? 4));
    const top = all.lines[0].score;
    const likely = all.lines.filter((l) => top - l.score <= within).slice(0, count);
    const results = [];
    for (let i = 0; i < likely.length; i++) {
      if (mine.cancelled) return none("cancelled");
      if (Date.now() - started > PREMOVE_BUDGET_MS) break;
      const t = i === 0 ? per * 2 : per;
      const mpv = msg.mode === "smart" && i === 0 ? 2 : 1;
      const r = await submit({ ...base, moves: [likely[i].move], multipv: mpv, movetime: t, goCmd: `go movetime ${t}` }, mine);
      if (mine.cancelled || r.error || !r.lines) return none(r.error ? "error" : "cancelled", { error: r.error });
      const best = r.lines[0];
      if (!best) {
        if (i === 0) return none(`${likely[i].move} ends the game`);
        continue;
      }
      results.push({ theirs: likely[i].move, best, second: r.lines[1] });
    }
    if (!results.length) return none("no reply");
    const primary = results[0];
    if (!playable(primary.best.move)) return none("piece not in place", { tested: results.length });
    const agree = results.filter((x) => x.best.move === primary.best.move).length;

    if (msg.mode === "smart") {
      const obviousLead = msg.obviousLead ?? 80;
      const replyGap = msg.replyGap ?? 20;
      const lead = all.lines.length > 1 ? all.lines[0].score - all.lines[1].score : 100000;
      const obvious = lead >= obviousLead;
      const agreed = results.length > 1 && agree === results.length;
      if (!obvious && !agreed) return none("they have several good moves", { mode: "smart", tested: results.length });
      if (primary.second && primary.best.score - primary.second.score < replyGap) {
        return none("your reply needs thought", { mode: "smart", tested: results.length });
      }
      return {
        id: msg.id, mode: "smart", why: obvious ? "obvious" : "agreed", premove: primary.best.move, expect: primary.theirs,
        score: primary.best.score, mate: primary.best.mate, agree, considered: results.length, lead,
        tested: results.length, total: all.lines.length,
      };
    }

    return {
      id: msg.id, mode: "likely", premove: primary.best.move, expect: primary.theirs,
      score: primary.best.score, mate: primary.best.mate, agree, considered: results.length,
      tested: results.length, total: all.lines.length,
    };
  }

  // our reply to each
  let reply = null;
  let worst = null;
  let tested = 0;
  for (const theirs of theirMoves) {
    if (mine.cancelled) return none("cancelled");
    if (Date.now() - started > PREMOVE_BUDGET_MS) return none("too many replies to check", { tested });
    const r = await submit({ ...base, moves: [theirs], multipv: 2, movetime: per, goCmd: `go movetime ${per}` }, mine);
    if (mine.cancelled || r.error || !r.lines) return none(r.error ? "error" : "cancelled", { error: r.error });
    const [best, second] = r.lines;
    if (!best) return none(`${theirs} ends the game`, { tested });
    tested++;
    if (second && best.score - second.score < gap) return none(`unclear after ${theirs}`, { tested });
    if (reply === null) reply = best.move;
    else if (best.move !== reply) return none(`depends on ${theirs}`, { tested });
    if (worst === null || best.score < worst.score) worst = best;
  }
  if (reply === null) return none("no reply");

  if (!playable(reply)) return none("piece not in place", { tested });

  return { id: msg.id, mode: "safe", premove: reply, score: worst.score, mate: worst.mate, tested, total: theirMoves.length };
}
