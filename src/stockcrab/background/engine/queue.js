// Owns exactly one UCI search and one waiting request, with independent wait/search deadlines.

const STOP_GRACE_MS = 2000;
let activeSearch = null;
let waitingSearch = null;

function cancelledSearch(id) {
  return { id, move: null, cancelled: true };
}

function finishRequest(req, result) {
  clearTimeout(req.timer);
  if (req.settled) return;
  req.settled = true;
  req.resolve(result);
}

function failActiveSearch(error) {
  const req = activeSearch;
  activeSearch = null;
  if (req) finishRequest(req, { id: req.id, move: null, error });
}

function finishSearchQueue(result) {
  const requests = [activeSearch, waitingSearch];
  activeSearch = waitingSearch = null;
  for (const req of requests) if (req) finishRequest(req, { id: req.id, move: null, ...result });
}

function drainSearchQueue() {
  if (!engineReady() || activeSearch || !waitingSearch) return;
  const req = waitingSearch;
  waitingSearch = null;
  clearTimeout(req.timer);
  if (req.owner?.cancelled) {
    finishRequest(req, cancelledSearch(req.id));
    return;
  }
  activeSearch = req;
  req.timer = setTimeout(() => {
    if (activeSearch !== req) return;
    restartEngine("engine timeout [" + (lastLine || "no output") + "]");
  }, req.movetime + 8000);
  try { startSearch(req); } catch (e) { restartEngine(e.message || "engine could not start the search"); }
}

function submit(msg, owner) {
  if (owner?.cancelled) return Promise.resolve(cancelledSearch(msg.id));
  if (!workerSession) {
    if (Date.now() >= retryAt) setEngine(requested);
    if (!workerSession) return Promise.resolve({ id: msg.id, move: null, error: engineError || "engine unavailable" });
  }
  return new Promise((resolve) => {
    const req = {
      id: msg.id, fen: msg.fen, elo: msg.elo, movetime: Number.isFinite(msg.movetime) ? Math.max(1, msg.movetime) : 2000, aggression: msg.aggression,
      multipv: msg.multipv, moves: msg.moves, goCmd: msg.goCmd, hash: msg.hash, depth: msg.depth, nodes: msg.nodes,
      strengthBy: msg.strengthBy, skill: msg.skill, wdl: msg.wdl, nnue: msg.nnue, maiaRating: msg.maiaRating, maiaOppo: msg.maiaOppo,
      uci: msg.uci, quickDepth: msg.quickDepth, character: msg.character, talk: msg.talk, owner, resolve,
    };
    if (waitingSearch) finishRequest(waitingSearch, cancelledSearch(waitingSearch.id));
    waitingSearch = req;
    req.timer = setTimeout(() => {
      if (waitingSearch !== req) return;
      waitingSearch = null;
      finishRequest(req, { id: req.id, move: null, error: "engine did not become available for analysis" });
    }, 15000 + (engineReady() ? 0 : bootMs() + FALLBACKS.filter((id) => !tried.has(id)).reduce((ms, id) => ms + MODELS[id].bootMs, 0)));
    if (!activeSearch) {
      drainSearchQueue();
      return;
    }
    stopActiveSearch();
  });
}

function stopActiveSearch() {
  const previous = activeSearch;
  if (!previous || previous.draining) return;
  previous.draining = true;
  finishRequest(previous, cancelledSearch(previous.id));
  // Keep the slot until bestmove acknowledges stop. If absent, discard the worker stream.
  previous.timer = setTimeout(() => {
    if (activeSearch === previous) restartEngine("engine did not acknowledge stop");
  }, STOP_GRACE_MS);
  try { send("stop"); } catch (e) { restartEngine(e.message || "engine could not stop the search"); }
}

function cancelSearchOwner(owner) {
  if (waitingSearch?.owner === owner) {
    finishRequest(waitingSearch, cancelledSearch(waitingSearch.id));
    waitingSearch = null;
  }
  if (activeSearch?.owner === owner) stopActiveSearch();
}

function receiveSearchLine(line) {
  const req = activeSearch;
  if (!req) return;
  if (/^bestmove(?:\s|$)/.test(line)) {
    activeSearch = null;
    if (req.draining || req.owner?.cancelled) finishRequest(req, cancelledSearch(req.id));
    else finishRequest(req, searchResult(req, line));
    drainSearchQueue();
  } else if (!req.draining && !req.owner?.cancelled) {
    if (line.startsWith("info string crab: ")) req.say = line.slice("info string crab: ".length);
    else if (line.startsWith("info ") && !line.startsWith("info string ")) parseInfo(req, line);
  }
}
