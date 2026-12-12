// Schedules complete analyses from independent clients on one engine. Primary work is FIFO
// across clients and replaces older work only for the same tab/frame. Threat lookups are optional.

const MAX_WAITING_CLIENTS = 8; // each priority lane holds at most one request per client
const MAX_COMPOSITE_MS = 180000; // includes cold engine startup; never let a stalled book hold the lane forever
const primary = new Map();
const secondary = new Map();
let analysis = null;

function analysisClient(sender) {
  return sender?.tab?.id == null ? "internal" : sender.tab.id + ":" + (sender.frameId ?? 0);
}

function cancelledAnalysis(msg) {
  return { ...cancelledSearch(msg.id), ...(msg.type === "premove" ? { premove: null, reason: "cancelled" } : {}) };
}

function cancelAnalysis(request) {
  if (request.cancelled) return;
  request.cancelled = true;
  request.interrupt(cancelledAnalysis(request.msg));
  cancelSearchOwner(request);
}

function analysisFailure(msg, message) {
  return { id: msg.id, move: null, ...(msg.type === "premove" ? { premove: null } : {}), error: message };
}

async function runAnalysis(request) {
  const { msg } = request;
  if (msg.model && typeof msg.model === "string") setEngine(msg.model);
  const deadline = setTimeout(() => {
    request.interrupt(analysisFailure(msg, "analysis exceeded its time budget"));
    cancelAnalysis(request);
  }, MAX_COMPOSITE_MS);
  try {
    const job = msg.type === "premove"
      ? runPremove(msg, request)
      : msg.opening ? hintWithBook(msg, request) : submit(msg, request);
    const result = await Promise.race([job, request.interrupted]);
    return result?.cancelled ? cancelledAnalysis(msg) : result;
  } catch (e) {
    return request.cancelled ? cancelledAnalysis(msg) : analysisFailure(msg, e.message || "analysis failed");
  } finally {
    clearTimeout(deadline);
  }
}

function drainAnalyses() {
  if (analysis) return;
  const queue = primary.size ? primary : secondary;
  const request = queue.values().next().value;
  if (!request) return;
  queue.delete(request.client);
  analysis = request;
  runAnalysis(request).then(request.resolve).finally(() => {
    analysis = null;
    drainAnalyses();
  });
}

function scheduleAnalysis(msg, sender) {
  const client = analysisClient(sender);
  const low = msg.type === "hint" && msg.purpose === "threat";
  const queue = low ? secondary : primary;
  return new Promise((resolve) => {
    let interrupt;
    const interrupted = new Promise((done) => { interrupt = done; });
    const request = { msg, client, low, resolve, interrupted, interrupt, cancelled: false };
    const replaced = queue.get(client);
    if (!replaced && queue.size >= MAX_WAITING_CLIENTS) {
      resolve(analysisFailure(msg, "too many pending analyses"));
      return;
    }
    if (replaced) replaced.resolve(cancelledAnalysis(replaced.msg));
    queue.set(client, request);
    if (!low) {
      // Incoming primary may discard a speculative result, but never interrupts
      // a primary from an unrelated tab. Clear any older threat for this client.
      const oldThreat = secondary.get(client);
      if (oldThreat) {
        secondary.delete(client);
        oldThreat.resolve(cancelledAnalysis(oldThreat.msg));
      }
      if (analysis && (analysis.low || analysis.client === client)) cancelAnalysis(analysis);
    } else if (analysis?.low && analysis.client === client) {
      cancelAnalysis(analysis);
    }
    drainAnalyses();
  });
}

browser.runtime.onMessage.addListener((msg, sender) => {
  if (!msg) return;
  if (msg.type === "engine") {
    if (!analysis) setEngine(msg.which, true);
    // A tab's next hint specifies its model; do not kill other tabs' analyses.
    return Promise.resolve({ ok: true });
  }
  if (msg.type === "status") {
    return Promise.resolve({
      ready: engineReady(), engineError, lastLine, engine: MODELS[modelId].file, requested, model: modelId, modelName: MODELS[modelId].name, notice,
    });
  }
  if (msg.type === "hint" || msg.type === "premove") return scheduleAnalysis(msg, sender);
  if (msg.type === "openings") return openingNames();
  if (msg.type === "options") return Promise.resolve(engineOptions[msg.model] || null);
  if (msg.type === "update") return checkUpdates(!!msg.force, msg.version).then(updateState);
  if (msg.type === "install-update") return installUpdate();
});

// All dependencies (including the queue) have now loaded.
spawn();
browser.runtime.onConnect.addListener(() => {});
setInterval(() => browser.runtime.getPlatformInfo(), 15000);
