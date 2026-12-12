// Tracks the board and pointer that initiated a drag.

let heldPointer = null;
let releasedPointer = null;
document.addEventListener("pointerdown", (e) => {
  const board = getBoard();
  if (heldPointer?.board === board && Date.now() - heldPointer.at < 20000) return;
  if (board && e.button === 0 && e.composedPath().includes(board)) {
    heldPointer = { board, id: e.pointerId, at: Date.now() };
  }
}, true);
const release = (e) => {
  if (!heldPointer || (e.pointerId !== undefined && e.pointerId !== heldPointer.id)) return;
  releasedPointer = { board: heldPointer.board, at: Date.now() };
  heldPointer = null;
};
for (const ev of ["pointerup", "pointercancel", "dragend"]) document.addEventListener(ev, release, true);
window.addEventListener("blur", release);
const isHolding = (board) =>
  (heldPointer?.board === board && Date.now() - heldPointer.at < 20000) ||
  (releasedPointer?.board === board && Date.now() - releasedPointer.at < 200) ||
  !!board.querySelector(".dragging");
