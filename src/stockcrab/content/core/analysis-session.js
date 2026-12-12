// A DOM-independent lifecycle for one analysis board. Tickets belong to an
// exact board, navigation and query, not just a position or reply number.
class AnalysisSession {
  #board = null;
  #url = null;
  #serial = 0;
  #candidate = null;
  #active = null;
  #retry = null;

  sameLocation(board, url) {
    return this.#board === board && this.#url === url;
  }

  setLocation(board, url) {
    this.invalidate();
    this.#board = board;
    this.#url = url;
  }

  invalidate() {
    this.#active = this.#candidate = this.#retry = null;
  }

  pause() {
    this.#candidate = null;
  }

  observe(key, now) {
    if (this.#active?.key === key) return { phase: "steady" };
    const replaced = this.#active !== null;
    if (replaced || (this.#retry && this.#retry.key !== key)) this.invalidate();
    if (this.#retry && now < this.#retry.at) return { phase: "backoff" };
    if (this.#candidate !== key) {
      this.#candidate = key;
      return { phase: "debounce", replaced };
    }
    this.#candidate = null;
    const ticket = Object.freeze({ id: ++this.#serial, key, board: this.#board, url: this.#url });
    this.#active = ticket;
    return { phase: "submit", ticket };
  }

  owns(ticket) {
    return !!ticket && this.#active === ticket;
  }

  succeeded(ticket) {
    if (this.owns(ticket)) this.#retry = null;
  }

  failed(ticket, now) {
    if (!this.owns(ticket)) return;
    const attempts = this.#retry?.attempts ?? 0;
    this.#retry = { key: ticket.key, at: now + Math.min(15000, 2000 * 2 ** Math.min(attempts, 4)), attempts: attempts + 1 };
    this.#active = this.#candidate = null;
  }
}
