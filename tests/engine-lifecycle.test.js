"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const extension = path.join(__dirname, "../src/stockcrab");
const scripts = JSON.parse(fs.readFileSync(path.join(extension, "manifest.json"), "utf8")).background.scripts;
const fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const flush = () => new Promise(setImmediate);
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
};

function background({ fetch = async () => { throw Error("unexpected URL"); }, storage = {} } = {}) {
  let time = 0;
  let id = 0;
  const timers = new Map();
  const workers = [];
  const writes = [];
  const listen = [];
  const setTimer = (fn, delay, repeat = false) => {
    timers.set(++id, { fn, at: time + delay, delay, repeat });
    return id;
  };
  const clearTimer = (key) => { timers.delete(key); };
  class Worker {
    constructor(url) { this.url = url; this.commands = []; workers.push(this); }
    postMessage(command) { this.commands.push(command); }
    emit(data) { this.onmessage?.({ data }); }
    terminate() { this.terminated = true; }
    searched() { return this.commands.filter((command) => command.startsWith("go")).length; }
    handshake() { this.emit("uciok"); this.emit("readyok"); return this; }
    result(move = "e2e4", score = 20) {
      this.emit("info depth 6 score cp " + score + " pv " + move);
      this.emit("bestmove " + move);
    }
  }
  const sandbox = vm.createContext({
    Worker, Date: { now: () => time }, __BOOT_MS: 100,
    setTimeout: setTimer, setInterval: (fn, delay) => setTimer(fn, delay, true),
    clearTimeout: clearTimer, clearInterval: clearTimer, fetch, console: { error() {}, warn() {} },
    browser: {
      runtime: {
        getURL: (url) => url, getPlatformInfo: () => {},
        onMessage: { addListener: (callback) => listen.push(callback) }, onConnect: { addListener: () => {} },
      },
      storage: { local: { get: async () => ({}), set: async (value) => { writes.push(value); }, ...storage }, onChanged: { addListener() {} } },
    },
  });
  for (const script of scripts) vm.runInContext(fs.readFileSync(path.join(extension, script), "utf8"), sandbox, { filename: script });
  return {
    workers, writes,
    send(message, sender) {
      for (const run of listen) {
        const value = run(message, sender);
        if (value !== undefined) return value;
      }
    },
    hint(id, extra = {}, sender) { return this.send({ type: "hint", id, fen, movetime: 250, ...extra }, sender); },
    advance(ms) {
      const until = time + ms;
      for (;;) {
        const next = [...timers].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        const [key, timer] = next;
        time = timer.at;
        if (timer.repeat) timer.at += timer.delay;
        else timers.delete(key);
        timer.fn();
      }
      time = until;
    },
  };
}

test("boot handshake is one-shot, starts one request, and ignores duplicate replies while stopping", async () => {
  const app = background();
  const worker = app.workers[0];
  const first = app.hint(1);
  worker.emit("readyok"); // unsolicited
  assert.equal(worker.searched(), 0);
  worker.emit("uciok");
  worker.emit("uciok");
  assert.equal(worker.commands.filter((c) => c === "isready").length, 1);
  worker.emit("readyok");
  assert.equal(worker.searched(), 1);
  const next = app.hint(2);
  assert.equal((await first).cancelled, true);
  worker.emit("readyok");
  assert.equal(worker.searched(), 1, "no new go before stop acknowledgement");
  worker.result("d2d4");
  assert.equal(worker.searched(), 2);
  worker.result();
  const result = await next;
  assert.equal(result.id, 2);
  assert.equal(result.move, "e2e4");
});

test("timeout retires the stream and late callbacks cannot settle the next request", async () => {
  const app = background();
  const firstWorker = app.workers[0].handshake();
  const late = firstWorker.onmessage;
  const first = app.hint(1);
  app.advance(8250);
  assert.match((await first).error, /timeout/);
  assert.equal(firstWorker.terminated, true);
  const next = app.hint(2);
  const worker = app.workers[1].handshake();
  late({ data: "bestmove a2a3" });
  worker.result();
  assert.equal((await next).move, "e2e4");
});

test("missing stop acknowledgement preserves the waiting request on a fresh worker", async () => {
  const app = background();
  const worker = app.workers[0].handshake();
  const first = app.hint(1);
  const discarded = app.hint(2);
  const latest = app.hint(3);
  assert.equal((await first).cancelled, true);
  assert.equal((await discarded).cancelled, true);
  assert.equal(worker.commands.filter((c) => c === "stop").length, 1);
  app.advance(2000);
  assert.equal(worker.terminated, true);
  app.workers[1].handshake().result();
  assert.equal((await latest).id, 3);
});

test("a requested model starts even when nowhere previously sent an engine choice", async () => {
  const app = background();
  const old = app.workers[0];
  const late = old.onmessage;
  const request = app.hint(1, { model: "stockcrab-v1" });
  assert.equal(old.terminated, true);
  assert.match(app.workers[1].url, /stockcrab\/stockcrab\.js/);
  app.workers[1].handshake();
  late({ data: "bestmove a2a3" });
  app.workers[1].result();
  assert.equal((await request).move, "e2e4");
});

test("fallback exhaustion reports the failure, settles queued analysis, and bounds retries", async () => {
  const app = background();
  const waiting = app.hint(1);
  app.advance(200);
  assert.equal(app.workers.length, 2);
  assert.match((await waiting).error, /handshake timed out/);
  const status = await app.send({ type: "status" });
  assert.equal(status.ready, false);
  assert.match(status.engineError, /Stockfish 19 Lite/);
  assert.match((await app.hint(2)).error, /handshake timed out/);
  assert.equal(app.workers.length, 2);
  await app.send({ type: "engine", which: "sf19-full" });
  assert.equal(app.workers.length, 3);
});

test("fresh options do not overwrite cached options for other engines when startup read is delayed", async () => {
  const reading = deferred();
  const app = background({ storage: { get: () => reading.promise } });
  const worker = app.workers[0];
  worker.emit("option name Custom Option type spin default 7 min 1 max 20");
  worker.handshake();
  reading.resolve({ stockcrabOptions: {
    "sf19-full": [{ name: "Old" }], "sf19-lite": [{ name: "Cached" }],
  } });
  await new Promise(setImmediate);
  assert.equal(app.writes[0].stockcrabOptions["sf19-full"][0].name, "Custom Option");
  assert.equal(app.writes[0].stockcrabOptions["sf19-lite"][0].name, "Cached");
});

test("opening-book download without a usable evaluation cannot replace the engine result or supersede a newer request", async () => {
  const asset = deferred();
  const app = background({ fetch: () => asset.promise });
  const worker = app.workers[0].handshake();
  const older = app.hint(1, { opening: "Any" });
  worker.result();
  const newer = app.hint(2);
  await flush();
  worker.result("d2d4");
  assert.equal((await newer).move, "d2d4");
  asset.resolve({ ok: true, json: async () => ({ names: [["A00", "First"]], pos: { [fen.split(" ").slice(0, 2).join(" ")]: { e2e4: [[0], 0] } } }) });
  assert.equal((await older).cancelled, true);
  assert.equal(worker.searched(), 2, "stale composite request did not enqueue another search");
});

test("missing candidate evaluation leaves a plain engine result", async () => {
  const app = background({ fetch: async () => ({ ok: true, json: async () => ({
    names: [["A00", "First"]], pos: { [fen.split(" ").slice(0, 2).join(" ")]: { d2d4: [[0], 0] } },
  }) }) });
  const worker = app.workers[0].handshake();
  const req = app.hint(1, { opening: "Any" });
  worker.result();
  await new Promise(setImmediate);
  assert.ok(worker.commands.some((cmd) => cmd.endsWith(" searchmoves d2d4")));
  worker.emit("bestmove (none)");
  assert.equal((await req).book, undefined);
});

test("superseded premove cannot submit stages after a normal hint", async () => {
  const app = background();
  const worker = app.workers[0].handshake();
  const old = app.send({ type: "premove", id: 1, fen, mode: "likely" });
  worker.result();
  const next = app.hint(2);
  await flush();
  worker.result("d2d4");
  assert.equal((await old).cancelled, true);
  assert.equal((await next).move, "d2d4");
  assert.equal(worker.searched(), 2);
});

test("unrelated tabs get independent primary results; only newest queued request per tab is kept", async () => {
  const app = background();
  const worker = app.workers[0].handshake();
  const tab1 = { tab: { id: 1 }, frameId: 0 };
  const tab2 = { tab: { id: 2 }, frameId: 0 };
  const first = app.hint(1, {}, tab1);
  const oldSecond = app.hint(2, {}, tab2);
  const second = app.hint(3, {}, tab2);
  assert.equal((await oldSecond).cancelled, true);
  assert.equal(worker.searched(), 1);
  assert.equal(worker.commands.includes("stop"), false);
  worker.result();
  assert.equal((await first).move, "e2e4");
  await flush();
  assert.equal(worker.searched(), 2);
  worker.result("d2d4");
  assert.equal((await second).move, "d2d4");
});

test("queued threats cannot stop primary work; primaries run before queued threats", async () => {
  const app = background();
  const worker = app.workers[0].handshake();
  const first = app.hint(1, {}, { tab: { id: 1 } });
  const threat = app.hint(3, { purpose: "threat" }, { tab: { id: 3 } });
  const second = app.hint(2, {}, { tab: { id: 2 } });
  assert.equal(worker.commands.includes("stop"), false);
  worker.result("e2e4");
  assert.equal((await first).move, "e2e4");
  await flush();
  worker.result("d2d4");
  assert.equal((await second).move, "d2d4");
  await flush();
  worker.result("c2c4");
  assert.equal((await threat).move, "c2c4");
});

test("a new primary can cancel a speculative threat without attributing its result to the primary", async () => {
  const app = background();
  const worker = app.workers[0].handshake();
  const threat = app.hint(1, { purpose: "threat" }, { tab: { id: 1 } });
  const primary = app.hint(2, {}, { tab: { id: 2 } });
  assert.equal((await threat).cancelled, true);
  assert.equal(worker.commands.filter((c) => c === "stop").length, 1);
  worker.result("d2d4");
  worker.result("e2e4");
  assert.equal((await primary).move, "e2e4");
});
