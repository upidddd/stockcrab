// Wires the board reader, analysis session and display together.
const analysisSession = new AnalysisSession();
let analysisPort = null;

function invalidateAnalysis() {
  analysisSession.invalidate();
  clearAnalysisDisplay();
}

function boardIsUsable(board) {
  return board?.isConnected && (SITE !== "lichess" || lichessAllowed());
}

function readAnalysisPlan(board) {
  const position = readAnalysisPosition(board);
  if (position.error) return position;
  const mine = settings.side === "turn" || position.fen.split(" ")[1] === myColour(board);
  return { position, plan: planAnalysis(position, settings, modelInfo(), searching(settings), mine) };
}

function publishPosition({ source, fen }) {
  fenSource = source;
  lastRead = source + ": " + fen;
}

// Check the DOM as well as the ticket after an async search; the board can
// change between polls. Never invalidate a newer search for an old reply.
function analysisIsCurrent(ticket, invalidate = true) {
  if (!analysisSession.owns(ticket)) return false;
  const { board, key, url } = ticket;
  if (settings.enabled && boardIsUsable(board) && getBoard() === board &&
      location.href === url && !isHolding(board)) {
    const result = readAnalysisPlan(board);
    if (result.plan?.key === key) {
      publishPosition(result.position);
      return true;
    }
  }
  if (invalidate) invalidateAnalysis();
  return false;
}

function sendAnalysis(message) {
  if (!analysisPort) {
    try {
      const port = browser.runtime.connect();
      analysisPort = port;
      port.onDisconnect.addListener(() => {
        if (analysisPort === port) analysisPort = null;
      });
    } catch {}
  }
  return browser.runtime.sendMessage(message);
}

async function tick() {
  if (!settingsLoaded) return;
  mountPanel();
  updateCrabCursor();

  if (!settings.enabled) {
    invalidateAnalysis();
    return;
  }

  const board = getBoard();
  if (!analysisSession.sameLocation(board, location.href)) {
    analysisSession.setLocation(board, location.href);
    clearAnalysisDisplay();
    resetFenMemory();
  }
  if (!board?.isConnected) {
    invalidateAnalysis();
    setStatus("Board not found");
    return;
  }
  if (!boardIsUsable(board)) {
    invalidateAnalysis();
    setStatus("lichess: works vs the computer and in analysis");
    return;
  }
  if (isHolding(board)) {
    analysisSession.pause();
    return;
  }

  const read = readAnalysisPlan(board);
  if (read.error) {
    invalidateAnalysis();
    lastRead = "";
    setStatus("Can't read the board: " + read.error, "err");
    return;
  }
  const { plan, position } = read;
  publishPosition(position);
  const step = analysisSession.observe(plan.key, Date.now());
  if (step.replaced) clearAnalysisDisplay();
  if (step.phase === "steady") {
    refreshAnalysisDisplay(board);
    return;
  }
  if (step.phase === "debounce") setStatus("Reading position.");
  if (step.phase !== "submit") return;

  const { ticket } = step;
  if (plan.skipped) {
    setStatus(plan.skipped);
    return;
  }
  const safe = plan.primary.mode === "safe";
  setStatus(plan.mine ? "Thinking." : "Opponent's turn, checking for a " + (safe ? "safe " : "") + "premove.", "busy");
  const reply = await runAnalysisQuery(sendAnalysis, ticket, plan.primary);
  if (!analysisIsCurrent(ticket)) return;
  if (reply.cancelled) {
    setStatus("Analysis queued.");
    analysisSession.failed(ticket, Date.now());
    return;
  }
  if (reply.error) {
    setStatus(reply.error, "err");
    if (reply.cause) console.error("[stockcrab]", reply.cause);
    analysisSession.failed(ticket, Date.now());
    return;
  }
  analysisSession.succeeded(ticket);
  if (renderAnalysisAnswer(ticket, plan, reply.result) && plan.threat) void submitThreat(ticket, plan.threat);
}

async function submitThreat(ticket, payload) {
  const reply = await runAnalysisQuery(sendAnalysis, ticket, payload);
  if (reply.result && analysisIsCurrent(ticket)) renderThreatAnswer(ticket, reply.result);
}
