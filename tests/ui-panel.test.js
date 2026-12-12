// Panel runtime regressions, using the same scripts as the extension.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const extension = path.join(__dirname, "..", "src", "stockcrab");

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

function element() {
  const nodes = new Map();
  const listeners = new Map();
  return {
    dataset: {}, style: { setProperty() {} }, events: listeners, classList: { toggle() {} },
    hidden: false, isConnected: true, value: "", textContent: "",
    getRootNode() { return this; },
    querySelector(s) {
      if (!nodes.has(s)) nodes.set(s, element());
      return nodes.get(s);
    },
    querySelectorAll(s) {
      if (s === ".op") {
        const names = this.opNames || [];
        return names.map((n) => this.querySelector(n));
      }
      return [];
    },
    addEventListener(name, fn) { listeners.set(name, fn); },
    setAttribute() {},
  };
}

function panel(build = "desktop", sendMessage = () => Promise.resolve(null)) {
  let host;
  const document = {
    body: { appendChild(node) { host = node; } },
    createElement() {
      const el = element();
      el.attachShadow = () => {
        el.shadowRoot = element();
        el.shadowRoot.host = el;
        el.shadowRoot.opNames = ["openingWhite", "openingBlack"];
        return el.shadowRoot;
      };
      return el;
    },
    getElementById: () => host,
  };
  const timers = new Map();
  let timerId = 0;
  const context = vm.createContext({
    document, BUILD: build,
    PANEL_ID: "panel", INSTANCE: "instance", LOGO_SVG: "<svg></svg>", CRAB_V1_SVG: "<svg></svg>", MODEL_ICONS: {},
    browser: { runtime: { sendMessage, getManifest: () => ({ version: "0.2.5" }) } },
    updateCrabCursor() {}, invalidateAnalysis() {}, refreshEngineInfo() {}, rerender() {},
    setTimeout(fn) { timers.set(++timerId, fn); return timerId; },
    clearTimeout(id) { timers.delete(id); },
  });
  function run(source) {
    return vm.runInContext(source, context);
  }
  for (const name of ["core/settings.js", "ui/status.js", "ui/panel-style.js", "ui/panel-schema.js", "ui/panel-config.js", "ui/panel.js"]) {
    vm.runInContext(fs.readFileSync(path.join(extension, "content", name), "utf8"), context, { filename: name });
  }
  return { run, document, timers, root: () => host.shadowRoot, context };
}

for (const build of ["desktop", "mobile"]) {
  test(build + ": actual panel mount and sync handle Gloss without a formatter", () => {
    const app = panel(build);
    app.run("mountPanel(); syncPanel();");
    assert.equal(app.root().querySelector('[data-v="gloss"]').textContent, "60");
    assert.equal(app.root().querySelector('[data-ctl="gloss"]').hidden, true);
    app.run('settings.hintStyle = "glossy"; settings.gloss = 75; syncPanel();');
    assert.equal(app.root().querySelector('[data-v="gloss"]').textContent, "75");
    assert.equal(app.root().querySelector('[data-ctl="gloss"]').hidden, false);
  });
}

test("updates are skipped until settings load; opt-out suppresses in-flight UI", async () => {
  const request = deferred();
  const updates = [];
  const app = panel("desktop", (msg) => {
    if (msg.type !== "update") return Promise.resolve(null);
    updates.push(msg);
    return request.promise;
  });
  app.run("mountPanel()");
  assert.equal(updates.length, 0);
  const pending = app.run("settingsLoaded = true; refreshUpdate(false)");
  assert.equal(updates.length, 1);
  await app.run("settings.checkUpdates = false; refreshUpdate(false)");
  request.resolve({ available: true, latest: "0.3.0" });
  await pending;
  assert.equal(app.root().querySelector("[data-up=install]").hidden, true);
  assert.doesNotMatch(app.root().querySelector(".upd-text").innerHTML, /0\.3\.0/);
});

test("late engine options for a previous request cannot replace current options", async () => {
  const requests = [];
  const app = panel("desktop", (msg) => {
    if (msg.type !== "options") return Promise.resolve(null);
    const request = deferred();
    requests.push(request);
    return request.promise;
  });
  app.run("mountPanel();");
  const second = app.run("loadUciOptions()");
  requests[1].resolve([{ name: "Current", type: "check", def: "true" }]);
  await second;
  requests[0].resolve([{ name: "Old", type: "check", def: "false" }]);
  await new Promise(setImmediate);
  assert.match(app.root().querySelector(".uci").innerHTML, /Current/);
  assert.doesNotMatch(app.root().querySelector(".uci").innerHTML, /Old/);
});

test("opening suggestions coalesce requests, then use the latest query", async () => {
  const request = deferred();
  let sent = 0;
  const app = panel("desktop", (msg) => {
    if (msg.type !== "openings") return Promise.resolve(null);
    sent++;
    return request.promise;
  });
  app.run("mountPanel()");
  const wrap = app.root().querySelector("openingWhite");
  const input = wrap.querySelector("input");
  app.document.activeElement = input;
  input.value = "gamb";
  const older = input.events.get("focus")();
  input.value = "sic";
  const latest = input.events.get("input")();
  await Promise.resolve();
  assert.equal(sent, 1);
  request.resolve(["Sicilian Defense", null]);
  await Promise.all([older, latest]);
  assert.match(wrap.querySelector(".sugg").innerHTML, /Sicilian/);
  assert.doesNotMatch(wrap.querySelector(".sugg").innerHTML, /Gambits/);
});

test("copy confirmation cannot restore an old analysis status", () => {
  const app = panel();
  app.run("mountPanel();");
  const status = app.root().querySelector(".status");
  app.run('showStatusFeedback(root().querySelector(".status"), "Position copied")');
  status.textContent = "A different position";
  assert.equal(status.dataset.feedback, "Position copied");
  [...app.timers.values()].forEach((fn) => fn());
  assert.equal(status.dataset.feedback, undefined);
  assert.equal(status.textContent, "A different position");
});

test("config import ignores inherited, non-finite and unsupported fields", () => {
  const app = panel("mobile");
  const result = app.run("JSON.stringify(cleanConfig(Object.assign(Object.create({ opacity: 30 }), { model: 'maia3', accent: ['#bb0000'], uci: { 'sf19-lite': { Hash: 32, Bad: Infinity }, maia3: { Value: 'x' } }, panelIcon: 'bad' })))");
  assert.deepEqual(JSON.parse(result), { uci: { "sf19-lite": { Hash: 32 } } });
});


function purePanelSchema(mobile = false) {
  const vmContext = vm.createContext({ MOBILE: mobile });
  for (const file of ["panel-schema.js", "panel-config.js"]) {
    vm.runInContext(fs.readFileSync(path.join(extension, "content", "ui", file), "utf8"), vmContext, { filename: file });
  }
  return (source) => vm.runInContext(source, vmContext);
}

test("schema selects mobile controls without mutating desktop lists", () => {
  const desktop = purePanelSchema();
  const mobile = purePanelSchema(true);
  assert.equal(desktop('Object.hasOwn(CONTROL_BY_KEY, "showHud")'), true);
  assert.equal(mobile('Object.hasOwn(CONTROL_BY_KEY, "showHud")'), false);
  assert.equal(desktop('Object.isFrozen(SECTIONS[0][2][0]) && Object.isFrozen(MODEL_INFO["sf19-full"].elo)'), true);
  assert.equal(desktop('panelRangeText(CONTROL_BY_KEY.hash, { model: "sf19-asm", hash: 128 })'), "32 MB");
  assert.equal(desktop('panelRangeText(CONTROL_BY_KEY.elo, { model: "stockcrab-v1", elo: 3000 })'), "3000 · full");
});

test("standalone config parsing supports versioned exports and plain legacy objects", () => {
  const run = purePanelSchema();
  assert.deepEqual(JSON.parse(run("JSON.stringify(parseConfigDocument('{\"stockcrab\":2,\"name\":\"Test\",\"settings\":{\"opacity\":101,\"unknown\":3}}'))")), {
    name: "Test", values: { opacity: 100 },
  });
  assert.deepEqual(JSON.parse(run("JSON.stringify(parseConfigDocument('{\"opacity\":77}', 'stockcrab-practice.json'))")), {
    name: "practice", values: { opacity: 77 },
  });
  assert.throws(() => run("parseConfigDocument('null')"), /no settings/);
  assert.equal(run("uniqueConfigName('Study', { Study: {}, 'Study (2)': {} })"), "Study (3)");
  assert.equal(run("uniqueConfigName('x'.repeat(40), { ['x'.repeat(40)]: {} }).length"), 40);
});

test("strength normalization remembers previous model, restores and clamps requested model, and leaves input untouched", () => {
  const run = purePanelSchema();
  const result = JSON.parse(run("const input = { model: 'sf19-lite', elo: 2400, skill: 6, eloByModel: { 'sf19-lite': 100 }, skillByModel: { 'sf19-lite': 30 } }; JSON.stringify({ input, normalized: panelStrength(input, 'stockcrab-v1') })"));
  assert.deepEqual(result.normalized, {
    elo: 1320, skill: 20,
    eloByModel: { "sf19-lite": 1320, "stockcrab-v1": 2400 },
    skillByModel: { "sf19-lite": 20, "stockcrab-v1": 6 },
  });
  assert.deepEqual(result.input.eloByModel, { "sf19-lite": 100 });
  assert.deepEqual(result.input.skillByModel, { "sf19-lite": 30 });
});

test("panel is inert before storage loads and becomes interactive on sync", () => {
  const app = panel();
  app.run("mountPanel(); setEnabled(true);");
  assert.equal(app.root().host.inert, true);
  assert.equal(app.run("settings.enabled"), false);
  app.run("settingsLoaded = true; syncPanel();");
  assert.equal(app.root().host.inert, false);
});
