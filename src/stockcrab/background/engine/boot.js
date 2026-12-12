// Owns the worker, its handshake, and recovery. Only the current session may drive the queue.

let engineError = null;
let lastLine = "";
let workerSession = null;
let crashes = [];
let retryAt = 0;
const CRASH_WINDOW_MS = 60000;
const RETRY_COOLDOWN_MS = 30000;

function retireWorker() {
  const old = workerSession;
  workerSession = null; // invalidate queued callbacks before terminating
  if (!old) return;
  clearInterval(old.hello);
  clearTimeout(old.deadline);
  old.worker.onmessage = null;
  old.worker.onerror = null;
  try { old.worker.terminate(); } catch {}
}

function engineReady() {
  return workerSession?.phase === "ready";
}

function send(cmd) {
  workerSession.worker.postMessage(cmd);
}

function receiveWorkerMessage(session, data) {
  if (typeof data !== "string") return;
  for (const token of data.split(/\r?\n/)) {
    if (workerSession !== session) return;
    const line = token.trim();
    if (!line) continue;
    lastLine = line.slice(0, 80);
    if (session.phase === "uci") {
      if (line.startsWith("option name ")) noteOption(line, session.options);
      if (line !== "uciok") continue;
      session.phase = "isready";
      clearInterval(session.hello); // never send uci again while preparing, ready or searching
      saveEngineOptions(session.model, session.options);
      try { session.worker.postMessage("isready"); }
      catch (e) { fallback(e.message); }
    } else if (session.phase === "isready") {
      if (line !== "readyok") continue;
      try { applyOptions(); } catch (e) { fallback(e.message); continue; }
      session.phase = "ready";
      clearTimeout(session.deadline);
      if (session.model === requested) notice = null;
      drainSearchQueue();
    } else {
      receiveSearchLine(line);
    }
  }
}

function spawn() {
  retireWorker();
  engineError = null;
  lastLine = "";
  lastFen = null; // history, options, and hash belong to this worker
  try {
    const worker = new Worker(browser.runtime.getURL(MODELS[modelId].file));
    const session = { worker, model: modelId, phase: "uci", options: [], hello: null, deadline: null };
    workerSession = session;
    worker.onmessage = (e) => {
      if (workerSession === session) receiveWorkerMessage(session, e.data);
    };
    worker.onerror = (e) => {
      if (workerSession !== session) return;
      const message = e.message || "engine worker failed";
      if (engineReady()) restartEngine(message);
      else fallback(message);
    };
    // Some engines load WASM before they can answer. Stop probing once they accept UCI.
    session.hello = setInterval(() => {
      if (workerSession !== session || session.phase !== "uci") return;
      try { worker.postMessage("uci"); } catch (e) { fallback(e.message); }
    }, 500);
    session.deadline = setTimeout(() => {
      if (workerSession === session && !engineReady()) fallback("engine handshake timed out");
    }, bootMs());
    worker.postMessage("uci");
  } catch (e) {
    fallback(e.message);
  }
}

function engineUnavailable(message) {
  engineError = message;
  retryAt = Date.now() + RETRY_COOLDOWN_MS;
  finishSearchQueue({ error: message });
}

function restartEngine(message) {
  retireWorker(); // never allow another request on this stream after a timeout or crash
  failActiveSearch(message);
  const now = Date.now();
  crashes = crashes.filter((t) => now - t < CRASH_WINDOW_MS);
  crashes.push(now);
  if (crashes.length <= 3) spawn();
  else engineUnavailable("engine stopped repeatedly: " + message);
}

function fallback(reason) {
  retireWorker();
  const next = FALLBACKS.find((id) => !tried.has(id));
  if (!next) {
    engineUnavailable(MODELS[modelId].name + ": " + (reason || "engine failed to start"));
    return;
  }
  notice = MODELS[modelId].name + " did not start, using " + MODELS[next].name;
  tried.add(next);
  modelId = next;
  spawn();
}

function setEngine(which, force = false) {
  const id = resolveModel(which);
  if (id === requested && (workerSession || (!force && Date.now() < retryAt))) return;
  retireWorker();
  finishSearchQueue({ cancelled: true });
  requested = id;
  modelId = id;
  tried = new Set([id]);
  notice = null;
  retryAt = 0;
  crashes = [];
  spawn();
}
