// Present a current analysis answer; search lifecycle lives in AnalysisSession.
let lastView = null; // answer for redraws

function show(board, marks, animate = false) {
  drawMarks(board, marks, animate);
  listMoves(marks, animate);
}

function clearAnalysisDisplay() {
  if (!current && !lastView) return;
  clearMarks();
  const previousBoard = lastView?.ticket.board;
  if (previousBoard && !previousBoard.isConnected) clearMarks(false, previousBoard);
  clearEval();
  listMoves([]);
  setSay("");
  current = null;
  lastView = null;
}

function refreshAnalysisDisplay(board) {
  placeEval(board);
  if (!current) return;
  const r = board.getBoundingClientRect();
  if (current.size !== Math.round(r.width) + "x" + Math.round(r.height) ||
      current.bottom !== bottomColour(board)) drawMarks(board, current.marks);
}

function renderAnalysisAnswer(ticket, plan, res) {
  const { board } = ticket;
  const { mine, fen } = plan;
  if (!mine) {
    const marks = marksForPremove(res, fen);
    const mode = plan.primary.mode;
    if (!marks.length) {
      const why = ["they have several good moves", "your reply needs thought"].includes(res.reason) ? res.reason : null;
      setStatus(mode === "smart" && why ? "No premove: " + why :
        mode === "safe" ? "Opponent's turn: no safe premove" : "Opponent's turn: no premove");
      return false;
    }
    lastView = { ticket, mine, res, fen };
    show(board, marks, true);
    setStatus(premoveStatus(res), "ok");
    return false;
  }
  if (!res.move || res.move === "(none)") {
    setStatus("No legal moves (game over?)", "err");
    return false;
  }
  lastView = { ticket, mine, res, fen };
  const marks = marksForMyTurn(res, settings.others, fen);
  setEval((res.lines || [])[0] || res.chosen, fen);
  placeEval(board);
  show(board, marks, true);
  setStatus(bestStatus(marks, res), "ok");
  if (res.say && settings.crabTalk && modelInfo().crab) setSay(res.say);
  return true;
}

function renderThreatAnswer(ticket, res) {
  if (lastView?.ticket !== ticket || !settings.threat) return;
  const { fen } = lastView;
  const mark = threatMark(res, fen);
  if (!mark) return;
  lastView.threat = mark;
  show(ticket.board, [...marksForMyTurn(lastView.res, settings.others, fen), mark]);
}

// Redraws the last answer after a look setting changes.
function rerender() {
  const view = lastView;
  if (!view || !analysisIsCurrent(view.ticket, false)) return;
  const marks = view.mine
    ? marksForMyTurn(view.res, settings.others, view.fen)
    : marksForPremove(view.res, view.fen);
  if (view.mine && view.threat && settings.threat) marks.push(view.threat);
  if (!marks.length) return;
  show(view.ticket.board, marks);
  if (view.mine) setStatus(bestStatus(marks, view.res), "ok");
}
