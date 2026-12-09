// The crab cursor: while StockCrab v1 gives the hints, the mouse pointer on the page is the crab.

const CRAB_CURSOR_1X = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAb0lEQVR42mNgGAWjYBRAwTUNjf/XNDT+09sepoH2OAuxvoap07pxg5Ga6gY8BEYdwIgr7qidI9DNhfEHXwjgcjkhdaSqHzQhMOoARkIlFbVzwWgUDDoHEKyvyW0nEGvOwLcHSK3Hh11dMApGwSgAAP58TAdueaj8AAAAAElFTkSuQmCC";
const CRAB_CURSOR_2X = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAqElEQVR42u3aQQqAIBRFUQ0XE+1/LdFuahpCmKVQeO6sBqIXn/1fhQAAAABgRGJ+Y53n/Xy9bFv88wJL65lG3wEEjC4g5RnpnbmvjScCBBBAAAEE6AXuP3db1w2tKc1XLyACBNSdAbWZezte7/GdASJAAAEEEEDAdR1Q4m+9gB1AAAEEEEAAAc/rgNp3hL3/J2g9HxEgYHBSbca+ju8CIkAAAAAAABQ5AFKUSnWTGkYvAAAAAElFTkSuQmCC";
// the tip of the left claw is the point that clicks
const CRAB_CURSOR_CSS = `
  html.stockcrab-crab-cursor, html.stockcrab-crab-cursor *:not(input):not(textarea):not(select):not([contenteditable="true"]) {
    cursor: url("${CRAB_CURSOR_1X}") 3 7, auto !important;
    cursor: image-set(url("${CRAB_CURSOR_1X}") 1x, url("${CRAB_CURSOR_2X}") 2x) 3 7, auto !important;
  }`;

function updateCrabCursor() {
  const on = !MOBILE && settings.enabled && settings.crabCursor && !!modelInfo().crab && extensionAlive();
  const html = document.documentElement;
  if (on && !document.getElementById("stockcrab-crab-cursor-style")) {
    const style = document.createElement("style");
    style.id = "stockcrab-crab-cursor-style";
    style.textContent = CRAB_CURSOR_CSS;
    (document.head || html).appendChild(style);
  }
  html.classList.toggle("stockcrab-crab-cursor", on);
}
