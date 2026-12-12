// One settings writer for every tab (Firefox background, Chromium service worker).
(() => {
  const api = typeof browser === "undefined" ? globalThis.chrome : browser;
  // Chromium's offscreen document loads the Firefox script list but has no storage API.
  if (!api?.storage?.local) return;

  const type = "stockcrab-settings-patch";
  const unsafe = new Set(["__proto__", "prototype", "constructor"]);
  const mapDepth = new Map([
    ["eloByModel", 2], ["skillByModel", 2], ["sections", 2], ["presets", 2], ["uci", 3],
  ]);
  let writing = Promise.resolve();
  const record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
  function apply(state, op) {
    const path = op?.path;
    if (!Array.isArray(path) || path.length !== (mapDepth.get(path[0]) || 1) ||
        path.some((key) => typeof key !== "string" || unsafe.has(key)) ||
        path[0] === "enabled" || path[0] === "version" ||
        (!op.remove && !own(op, "value"))) return;
    let cursor = state;
    for (const key of path.slice(0, -1)) {
      if (!own(cursor, key) || !record(cursor[key])) {
        if (op.remove) return;
        cursor[key] = {};
      }
      cursor = cursor[key];
    }
    const key = path.at(-1);
    if (op.remove) delete cursor[key];
    else cursor[key] = op.value;
  }

  function write(msg) {
    const task = writing.then(async () => {
      const raw = (await api.storage.local.get("stockcrab"))?.stockcrab;
      const state = record(raw) ? raw : {};
      // Only the first writer loaded from this version may apply the old-value migration.
      const m = msg.migration;
      if (m && (state.version ?? null) === m.from && Number.isInteger(m.to) &&
          m.to > (Number.isInteger(m.from) ? m.from : 0) && Array.isArray(m.ops)) {
        for (const op of m.ops) apply(state, op);
        state.version = m.to;
      }
      // Enabled was historically saved but is intentionally never restored.
      delete state.enabled;
      for (const op of msg.ops) apply(state, op);
      await api.storage.local.set({ stockcrab: state });
      return { ok: true };
    });
    // Do not poison the shared queue when one write fails.
    writing = task.catch(() => {});
    return task.catch(() => ({ ok: false }));
  }

  api.runtime.onMessage.addListener((msg, _sender, respond) => {
    if (msg?.type !== type || !Array.isArray(msg.ops)) return undefined;
    const result = write(msg);
    if (typeof browser !== "undefined") return result;
    // The Chromium service worker uses the explicit asynchronous response protocol.
    result.then(respond);
    return true;
  });
})();
