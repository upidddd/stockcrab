const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const load = (file) => fs.readFileSync(path.join(__dirname, "../src/stockcrab/content", file), "utf8");
const A = "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1";
const B = "4k3/8/8/8/4P3/8/8/4K3 b - - 0 1";
const board = (fen, bottom = "w") => ({
  fen, bottom, isConnected: true,
  getBoundingClientRect: () => ({ width: 320, height: 320 }),
});

function harness() {
  const asks = [], shown = [], statuses = [], clears = [], redraws = [];
  let active = board(A), holding = false, resets = 0;
  const context = vm.createContext({
    SITE: "chesscom", location: { href: "https://www.chess.com/analysis" },
    Date: { now: () => 10000 },
    settings: { enabled: true, side: "turn", model: "sf19-full", openingWhite: "", openingBlack: "", others: 1, nodes: 0 },
    settingsLoaded: true, current: null,
    fenSource: "game", lastRead: "", readAnalysisPosition: (b) => b.fen === "bad" ? { error: "invalid ranks" } : { fen: b.fen, source: "game" },
    mountPanel() {}, updateCrabCursor() {}, placeEval() {}, listMoves() {}, setSay() {},
    getBoard: () => active, resetFenMemory: () => resets++,
    isHolding: () => holding,
    clearMarks: (...args) => clears.push(["marks", ...args]), clearEval: () => clears.push(["eval"]),
    setStatus: (...args) => statuses.push(args), bottomColour: (b) => b.bottom,
    myColour: (b) => b.bottom, marksForMyTurn: (res) => [{ move: res.move }], setEval() {},
    searching: () => true, modelInfo: () => ({}),
    bestStatus: (_marks, res) => res.move, threatFen: () => B, threatMark: (res) => ({ move: res.move, kind: "threat" }),
    drawMarks: (b) => redraws.push(b),
    browser: { runtime: { sendMessage: (message) => new Promise((resolve, reject) => asks.push({ message, resolve, reject })) } },
  });
  for (const file of ["core/analysis-session.js", "core/analysis-query.js", "hints/show.js", "core/tick.js"]) {
    vm.runInContext(load(file), context);
  }
  context.show = (b, marks) => {
    context.current = { marks, size: "320x320", bottom: b.bottom };
    shown.push({ board: b, moves: marks.map((m) => m.move).join(",") });
  };
  const start = async () => {
    await context.tick();
    return { done: context.tick(), req: asks.at(-1) };
  };
  const respond = (req, move = "e2e4") => req.resolve({ id: req.message.id, move });
  return {
    context, start, respond, asks, shown, statuses, clears, redraws,
    get active() { return active; }, set active(b) { active = b; },
    set holding(on) { holding = on; }, get resets() { return resets; },
  };
}

test("unloaded settings do not start a search or mount the UI", async () => {
  const h = harness();
  h.context.settingsLoaded = false;
  h.context.mountPanel = () => assert.fail("panel attached before its settings were ready");
  await h.context.tick();
  await h.context.tick();
  assert.equal(h.asks.length, 0);
});

test("position changed before the next poll: the old reply cannot paint", async () => {
  const h = harness();
  const { done, req } = await h.start();
  h.active.fen = B;
  h.respond(req);
  await done;
  assert.equal(h.shown.length, 0);
  const next = await h.start();
  assert.equal(next.req.message.fen, B);
  assert.equal(next.req.message.model, "sf19-full");
  h.respond(next.req, "e8e7");
  await next.done;
  assert.equal(h.shown[0].moves, "e8e7");
});

test("stale rejection cannot replace status after disabling or re-enabling", async () => {
  const h = harness();
  const { done, req } = await h.start();
  h.context.settings.enabled = false;
  h.context.invalidateAnalysis();
  h.context.settings.enabled = true;
  h.context.invalidateAnalysis();
  req.reject(new Error("old request"));
  await done;
  assert.equal(h.statuses.some(([text]) => text.includes("old request")), false);
  const next = await h.start();
  h.respond(next.req);
  await next.done;
  assert.equal(h.shown.length, 1);
});

test("board replacement clears overlays and fetches again for an identical FEN", async () => {
  const h = harness();
  const { done, req } = await h.start();
  h.respond(req);
  await done;
  const old = h.active;
  old.isConnected = false;
  h.active = board(A);
  h.context.rerender();
  assert.equal(h.shown.length, 1);
  const next = await h.start();
  assert.notEqual(next.req.message.id, req.message.id);
  assert.equal(h.resets, 2);
  assert.equal(h.clears.some(([type, fade, root]) => type === "marks" && fade === false && root === old), true);
  assert.equal(h.clears.some(([type]) => type === "eval"), true);
  h.respond(next.req);
  await next.done;
  assert.equal(h.shown[1].board, h.active);
});

test("an old threat cannot paint after same-board navigation", async () => {
  const h = harness();
  h.context.settings.threat = true;
  const { done, req } = await h.start();
  h.respond(req);
  await done;
  const threat = h.asks.at(-1);
  assert.notEqual(threat, req);
  h.context.location.href += "?new";
  h.respond(threat, "e8e7");
  await Promise.resolve();
  assert.equal(h.shown.length, 1);
});

test("position changes clear the evaluation and old arrows on the first poll", async () => {
  const h = harness();
  const { done, req } = await h.start();
  h.respond(req);
  await done;
  h.active.fen = B;
  await h.context.tick();
  assert.equal(h.context.current, null);
  assert.equal(vm.runInContext("lastView", h.context), null);
  assert.equal(h.asks.length, 1);
  assert.equal(h.clears.some(([type]) => type === "eval"), true);
});

test("orientation change redraws at the same board size without another search", async () => {
  const h = harness();
  const { done, req } = await h.start();
  h.respond(req);
  await done;
  h.active.bottom = "b";
  await h.context.tick();
  assert.deepEqual(h.redraws, [h.active]);
  assert.equal(h.asks.length, 1);
});

test("failed search backoff does not block a different position", async () => {
  const h = harness();
  const { done, req } = await h.start();
  req.resolve({ id: req.message.id, error: "test timeout" });
  await done;
  await h.context.tick();
  await h.context.tick();
  assert.equal(h.asks.length, 1);
  h.active.fen = B;
  const next = await h.start();
  assert.equal(next.req.message.fen, B);
  h.respond(next.req, "e8e7");
  await next.done;
});

test("FEN validation rejects malformed ranks, duplicate kings and invalid fields", () => {
  const c = vm.createContext({ SITE: "lichess" });
  vm.runInContext(load("board/reader.js"), c);
  assert.equal(c.fenImpossible(A), null);
  assert.equal(c.fenImpossible(A.split(" ").slice(0, 4).join(" ")), null);
  assert.equal(c.fenImpossible(A.replace("/8/", "/9/")), "invalid ranks");
  assert.equal(c.fenImpossible(A.replace("4P3", "4P4")), "invalid ranks");
  assert.equal(c.fenImpossible(A.replace("4k3", "4K3")), "needs one king of each colour");
  assert.equal(c.fenImpossible(A.replace(" w ", " z ")), "invalid turn");
  assert.equal(c.fenImpossible(A.replace("- 0 1", "e5 0 1")), "invalid en passant");
});

test("DOM reader ignores an out-of-range piece square and malformed page FEN", () => {
  const c = vm.createContext({ SITE: "lichess", FILES: "abcdefgh", bottomColour: () => "w", Date: { now: () => 10000 } });
  vm.runInContext(load("board/reader.js"), c);
  c.SITE = "chesscom";
  const pieces = [["piece", "wk", "square-51"], ["piece", "bk", "square-58"],
    ["piece", "wp", "square-52"], ["piece", "bp", "square-00"]].map((classList) => ({ classList }));
  const b = {
    querySelectorAll: (selector) => selector === ".piece" ? pieces : [],
    getAttribute: (attr) => attr === "data-sp-fen" ? A.replace("4P3", "4P4") : "10000",
  };
  assert.equal(c.readFen(b), A);
  assert.equal(vm.runInContext("fenSource", c), "dom");
});

test("drag and release belong only to the original pointer and board", () => {
  const events = {};
  let active = { querySelector: () => null };
  const first = active;
  let now = 10000;
  const c = vm.createContext({
    Date: { now: () => now }, getBoard: () => active,
    document: { addEventListener: (ev, fn) => { events[ev] = fn; } }, window: { addEventListener() {} },
  });
  vm.runInContext(load("core/hold.js"), c);
  const isHolding = vm.runInContext("isHolding", c);
  events.pointerdown({ button: 0, pointerId: 5, composedPath: () => [first] });
  active = { querySelector: () => null };
  assert.equal(isHolding(active), false);
  events.pointerup({ pointerId: 6 });
  now += 500;
  assert.equal(isHolding(first), true);
  events.pointercancel({ pointerId: 5 });
  assert.equal(isHolding(first), true);
  now += 201;
  assert.equal(isHolding(first), false);
});



function pure() {
  const context = vm.createContext({ threatFen: () => B });
  for (const file of ["core/analysis-session.js", "core/analysis-query.js"]) vm.runInContext(load(file), context);
  return { context, session: vm.runInContext("new AnalysisSession()", context) };
}

test("analysis session owns an exact ticket across pause and navigation", () => {
  const { session } = pure();
  const b = {};
  session.setLocation(b, "url1");
  assert.equal(session.observe("pos", 1).phase, "debounce");
  session.pause();
  assert.equal(session.observe("pos", 2).phase, "debounce");
  const first = session.observe("pos", 3).ticket;
  assert.equal(session.owns(first), true);
  assert.equal(session.sameLocation(b, "url1"), true);
  assert.equal(session.sameLocation(b, "url2"), false);
  session.setLocation(b, "url2");
  assert.equal(session.owns(first), false);
  assert.equal(session.observe("pos", 4).phase, "debounce");
  const second = session.observe("pos", 5).ticket;
  assert.equal(second.url, "url2");
  assert.ok(second.id > first.id);
  session.failed(first, 6);
  assert.equal(session.owns(second), true);
  assert.equal(session.observe("pos", 7).phase, "steady");
});

test("session backoff grows for the same key and resets for a new key", () => {
  const { session } = pure();
  session.observe("A", 0);
  const first = session.observe("A", 1).ticket;
  session.failed(first, 1);
  assert.equal(session.observe("A", 2000).phase, "backoff");
  assert.equal(session.observe("A", 2001).phase, "debounce");
  const retry = session.observe("A", 2002).ticket;
  session.failed(retry, 2002);
  assert.equal(session.observe("A", 6001).phase, "backoff");
  assert.equal(session.observe("B", 6001).phase, "debounce");
  const next = session.observe("B", 6002).ticket;
  session.failed(next, 6002);
  assert.equal(session.observe("B", 8002).phase, "debounce");
});

test("analysis query key is derived from wire data, not visual controls", () => {
  const { context } = pure();
  const opts = { model: "m", movetime: 3000, others: 1, nodes: 0, openingWhite: "", threat: true, uci: { m: { Hash: 32 } } };
  const make = () => context.planAnalysis({ fen: A }, opts, {}, true, true);
  const original = make();
  opts.opacity = 10;
  assert.equal(make().key, original.key);
  opts.uci.m.Hash = 64;
  assert.notEqual(make().key, original.key);
  assert.equal(original.primary.uci.Hash, 32);
  assert.equal(original.threat.uci.Hash, 32);
  assert.equal(original.threat.fen, B);
  assert.equal(original.threat.model, "m");
  assert.equal(original.threat.purpose, "threat");
  opts.premove = true;
  assert.equal(context.planAnalysis({ fen: A }, opts, {}, true, false).primary.type, "premove");
});

test("transport captures failures and rejects unrelated replies", async () => {
  const { context } = pure();
  const run = (send) => context.runAnalysisQuery(send, { id: 9 }, { type: "hint", fen: A });
  const okay = await run(async (msg) => ({ id: msg.id, move: "e2e4" }));
  assert.equal(okay.result.move, "e2e4");
  assert.match((await run(async () => ({ id: 8, move: "e2e4" }))).error, /No reply/);
  assert.equal((await run(async () => ({ id: 9, cancelled: true }))).cancelled, true);
  assert.match((await run(async () => { throw new Error("disconnected"); })).error, /disconnected/);
});
