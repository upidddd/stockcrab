// Panel status line and move list.

function root() {
  return document.getElementById(PANEL_ID)?.shadowRoot;
}

function setStatus(text, kind = "") {
  const el = root()?.querySelector(".status");
  if (!el) return;
  el.textContent = text;
  el.dataset.kind = kind;
  el.title = "Click: copy the position that was read\n" + lastRead;
}

// Keep temporary clipboard feedback separate from the changing analysis status.
const statusFeedbackTimers = new WeakMap();
function showStatusFeedback(status, text) {
  clearTimeout(statusFeedbackTimers.get(status));
  status.dataset.feedback = text;
  statusFeedbackTimers.set(status, setTimeout(() => {
    delete status.dataset.feedback;
    statusFeedbackTimers.delete(status);
  }, 1200));
}
// what StockCrab v1 says about the game, under the status line
function setSay(text) {
  const el = root()?.querySelector(".say");
  if (!el) return;
  el.hidden = !text;
  el.querySelector("span").textContent = text || "";
}

const pretty = (m) => `${m.slice(0, 2)} → ${m.slice(2, 4)}${m.length > 4 ? "=" + m[4].toUpperCase() : ""}`;

function listMoves(marks, animate = false) {
  const box = root()?.querySelector(".moves");
  if (!box) return;
  box.textContent = "";
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  for (const m of marks) {
    const col = colourOf(m.kind);
    const row = el("div", "mv");
    const chip = el("span", "chip");
    chip.style.background = col;
    const name = el("span", "nm");
    if (m.kind === "premove" || m.kind === "threat") name.append(el("span", "tag", m.kind));
    name.append(el("b", "san", m.san || m.move), el("span", "co", pretty(m.move)));
    const det = m.detail || "";
    if (det) name.append(el("span", "dt", det));
    const sc = el("span", "sc", m.label || "");
    sc.style.background = col;
    sc.style.color = textOn(col);
    row.append(chip, name, sc);
    box.appendChild(row);
    if (animate && settings.animate) {
      animateIn(row, [{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "translateY(0)" }], (box.children.length - 1) * 45, 160);
    }
  }
}

// Status line with the best move.
function bestStatus(marks, res) {
  const m = marks[0];
  const exact = fenSource === "game" || fenSource === "page";
  const parts = [`Best: ${m.san}  ${m.label}`.trim()];
  if (res.book && res.book.ok) parts[0] = `Book: ${m.san}  ${m.label === "book" ? "" : m.label}`.trim() + (res.book.name ? ` · ${res.book.name}` : "");
  else if (res.book) parts.push(`left the book: ${res.book.loss >= 5000 ? "its move loses" : `its move is worse by ${(res.book.loss / 100).toFixed(1)}`}`);
  if (res.maia) parts.push(`players ${settings.maiaRating}`);
  else if (res.depth) parts.push(`depth ${res.depth}`);
  if (!exact && /^O-O/.test(m.san)) parts.push("check that you can still castle");
  return parts.join(" · ");
}
