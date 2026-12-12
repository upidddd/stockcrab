"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const repo = path.resolve(__dirname, "..");
const source = (file) => fs.readFileSync(path.join(repo, file), "utf8");
const bg = source("src/stockcrab/background/settings.js");
const cj = source("src/stockcrab/content/core/settings.js");
const main = source("src/stockcrab/content/core/main.js");
const clone = (v) => JSON.parse(JSON.stringify(v));
const idle = () => new Promise((resolve) => setImmediate(resolve));

function harness(initial = {}, { chromium = false } = {}) {
  let disk = clone(initial);
  let failWrites = 0;
  const listeners = [], storageListeners = [];
  const runtime = { onMessage: { addListener: (fn) => listeners.push(fn) } };
  const storage = { onChanged: { addListener: (fn) => storageListeners.push(fn) }, local: {
    async get() { return { stockcrab: clone(disk) }; },
    async set(d) {
      if (failWrites > 0) { failWrites--; throw new Error("temporary write failure"); }
      const oldValue = clone(disk);
      disk = clone(d.stockcrab);
      for (const fn of storageListeners) fn({ stockcrab: { oldValue, newValue: clone(disk) } }, "local");
    },
  } };
  const api = { storage, runtime };
  if (chromium) {
    // Run the real worker and offscreen shim to catch registration on the wrong host.
    const stubEvent = { addListener() {} };
    const chrome = {
      ...api,
      runtime: { ...runtime, onInstalled: stubEvent, onStartup: stubEvent, onConnect: stubEvent },
      offscreen: { hasDocument: async () => true },
    };
    const worker = vm.createContext({ chrome, importScripts: (file) => {
      assert.equal(file, "../background/settings.js");
      vm.runInContext(bg, worker);
    } });
    vm.runInContext(source("platforms/chrome/service-worker.js"), worker);
    vm.runInNewContext(source("platforms/chrome/offscreen-shim.js") + "\n" + bg, { chrome });
    assert.equal(listeners.length, 2, "one writer plus engine-host readiness listener");
  } else {
    vm.runInNewContext(bg, { browser: api });
    assert.equal(listeners.length, 1);
  }
  return {
    disk: () => disk,
    fail: () => { failWrites++; },
    async tab() {
      const timers = [], updates = [];
      const browser = {
        storage,
        runtime: { sendMessage: async (msg) => {
          for (const fn of listeners) {
            if (!chromium) return fn(clone(msg), {});
            const reply = Promise.withResolvers();
            if (fn(clone(msg), {}, reply.resolve) === true) return reply.promise;
          }
          return undefined;
        } },
      };
      const c = vm.createContext({
        BUILD: "desktop", browser,
        CONTROLS: [{ key: "opacity", type: "range", min: 0, max: 100 }],
        normalizeStrength() {}, syncPanel() {}, root: () => ({}), loadUciOptions() {},
        rerender() {}, getBoard: () => null, placeEval() {},
        refreshUpdate: () => { updates.push(vm.runInContext("settingsLoaded && settings.checkUpdates", c)); },
        extensionAlive: () => true, document: { addEventListener() {} }, setInterval() {},
        setTimeout: (fn) => timers.push(fn),
      });
      vm.runInContext(cj + "\n" + main, c);
      await idle();
      const run = (expr) => vm.runInContext(expr, c);
      assert.equal(run("settingsLoaded"), true);
      return { run, timers, updates };
    },
  };
}

for (const chromium of [false, true]) {
  test(`two ${chromium ? "Chromium" : "Firefox"} tabs retain simultaneous independent changes`, async () => {
    const h = harness({}, { chromium });
    const [a, b] = await Promise.all([h.tab(), h.tab()]);
    a.run('settings.theme = "dark"; settings.eloByModel.maia = 1200; save()');
    b.run("settings.opacity = 55; settings.eloByModel.fairy = 1500; settings.enabled = true; save()");
    await idle();
    assert.equal(a.run("settings.opacity"), 55);
    assert.equal(b.run("settings.theme"), "dark");
    assert.equal(a.run("settings.enabled"), false);
    assert.equal(b.run("settings.enabled"), true);
    assert.deepEqual(h.disk(), { version: 9, theme: "dark", eloByModel: { maia: 1200, fairy: 1500 }, opacity: 55 });
  });
}

test("a failed write retries and never rolls back a newer value", async () => {
  const h = harness({ version: 9 });
  const [a, b] = await Promise.all([h.tab(), h.tab()]);
  h.fail();
  a.run('settings.theme = "dark"; settings.opacity = 33; save()');
  await idle();
  assert.equal(a.timers.length, 1);
  assert.equal(h.disk().theme, undefined);
  a.run('settings.theme = "light"; save()');
  b.run("settings.blur = 2; save()");
  await idle();
  a.timers.shift()();
  await idle();
  assert.deepEqual(h.disk(), { version: 9, blur: 2, theme: "light", opacity: 33 });
});

test("deleting one preset and editing one UCI option preserve unrelated changes", async () => {
  const h = harness({ version: 9, presets: { a: { theme: "dark" }, keep: { opacity: 44 } }, uci: { sf: { Hash: 64, Threads: 1 } } });
  const [a, b] = await Promise.all([h.tab(), h.tab()]);
  a.run("delete settings.presets.a; settings.uci.sf.Hash = 128; save()");
  b.run('settings.presets.new = { theme: "light" }; settings.uci.sf.Threads = 2; save()');
  await idle();
  assert.deepEqual(h.disk().presets, { keep: { opacity: 44 }, new: { theme: "light" } });
  assert.deepEqual(h.disk().uci.sf, { Hash: 128, Threads: 2 });
});

test("legacy settings migrate once without undoing a choice from another tab", async () => {
  const h = harness({ version: 1, engine: "lite", opacity: 90, checkUpdates: false, enabled: true });
  const [a, b] = await Promise.all([h.tab(), h.tab()]);
  assert.equal(a.run("settings.enabled"), false);
  assert.deepEqual(a.updates, [false]);
  a.run("settings.opacity = 44; save()");
  b.run('settings.theme = "light"; save()');
  await idle();
  assert.equal(h.disk().version, 9);
  assert.equal(h.disk().opacity, 44);
  assert.equal(h.disk().theme, "light");
  assert.equal(h.disk().model, "sf19-lite");
  assert.equal(h.disk().enabled, undefined);
});

test("live sync defers while a failed edit is pending and keeps both tabs aligned after retry", async () => {
  const h = harness({ version: 9, theme: "auto" });
  const [a, b] = await Promise.all([h.tab(), h.tab()]);
  h.fail();
  a.run('settings.theme = "dark"; save()');
  await idle();
  b.run('settings.theme = "light"; settings.opacity = 45; save()');
  await idle();
  assert.equal(a.run("settings.theme"), "dark");
  a.timers.shift()();
  await idle();
  assert.equal(a.run("settings.opacity"), 45);
  assert.equal(b.run("settings.theme"), "dark");
  assert.deepEqual(h.disk(), { version: 9, theme: "dark", opacity: 45 });
});

test("0.3 migrates old colors and crab defaults but preserves customized colors", async () => {
  const h = harness({ version: 8, accent: "#e4572e", colourAlt: "#123456", crabTalk: true, crabCursor: true });
  const tab = await h.tab();
  assert.equal(tab.run("settings.accent"), "#d62828");
  assert.equal(tab.run("settings.colourAlt"), "#123456");
  assert.equal(tab.run("settings.crabTalk"), false);
  assert.equal(tab.run("settings.crabCursor"), false);
  tab.run("settings.opacity = 50; save()");
  await idle();
  assert.deepEqual(h.disk(), {
    version: 9, accent: "#d62828", colourAlt: "#123456", crabTalk: false, crabCursor: false, opacity: 50,
  });
});
