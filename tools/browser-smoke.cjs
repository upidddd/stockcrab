// Optional integration smoke: only a temporary Chromium profile and loopback board.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { chromium } = require(process.env.SC_PLAYWRIGHT || "playwright");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const AFTER_D4_D5 = "rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq d6 0 2";
const TIMEOUT = 60000;
const root = path.resolve(__dirname, "..");

function boardPage(fen) {
  const pieces = fen.split(" ")[0].split("/").map((row, y) => {
    let x = 0;
    return [...row].map((piece) => {
      if (+piece) {
        x += +piece;
        return "";
      }
      const side = piece === piece.toUpperCase() ? "w" : "b";
      const cls = `${side}${piece.toLowerCase()} square-${x + 1}${8 - y}`;
      return `<div class="piece ${cls}" style="left:${x++ * 52}px;top:${y * 52}px"></div>`;
    }).join("");
  }).join("");
  return `<!doctype html><title>StockCrab local analysis fixture</title>
    <style>wc-chess-board{display:block;width:416px;height:416px;position:relative}
    .piece{position:absolute;width:52px;height:52px}</style>
    <wc-chess-board>${pieces}</wc-chess-board>
    <script>document.querySelector("wc-chess-board").game={getFEN:()=>${JSON.stringify(fen)}};</script>`;
}

function pack(args) {
  const result = spawnSync(process.env.PYTHON || "python", ["-B", ...args], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || String(result.error));
}

async function panelOn(page) {
  await page.waitForFunction(
    () => document.querySelector("#stockcrab-panel")?.shadowRoot?.querySelector("input.on")?.disabled === false,
  );
  return page.locator("#stockcrab-panel");
}

async function waitForHint(page) {
  const panel = page.locator("#stockcrab-panel");
  try {
    await page.waitForFunction(() => document.querySelector(".stockcrab-mark"), {}, { timeout: TIMEOUT });
  } catch (error) {
    console.error("Panel:", await panel.locator(".status").textContent(),
      "Engine:", await panel.locator(".einfo").textContent());
    throw error;
  }
}

async function setControl(panel, key, value) {
  await panel.locator(`[data-key=${key}]`).evaluate((el, next) => {
    el.value = next;
    el.dispatchEvent(new Event(el.type === "range" ? "input" : "change", { bubbles: true }));
  }, value);
}

async function main() {
  const lite = process.argv.includes("--lite");
  const temp = fs.realpathSync(os.tmpdir());
  const scratch = fs.mkdtempSync(path.join(temp, "stockcrab-browser-"));
  const server = http.createServer((req, res) => {
    res.setHeader("content-type", "text/html");
    res.end(boardPage(req.url.startsWith("/second") ? AFTER_D4_D5 : START));
  });
  let context;
  try {
    await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${server.address().port}/`;
    const extension = path.join(scratch, "unpacked");
    const source = lite ? ["--src", path.join(scratch, "mobile")] : [];
    if (lite) pack(["packaging/build_mobile.py", "--dist", scratch]);
    pack(["packaging/build_chrome.py", "--no-zip", "--test-origin", url + "*", "--dist", scratch, "--out", extension, ...source]);
    context = await chromium.launchPersistentContext(path.join(scratch, "profile"), {
      executablePath: process.env.SC_CHROMIUM,
      channel: "chromium",
      headless: true,
      ignoreDefaultArgs: ["--disable-extensions"],
      args: [
        "--disable-extensions-except=" + extension,
        "--load-extension=" + extension,
        "--disable-background-networking",
        "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
      ],
    });
    const first = context.pages()[0] || await context.newPage();
    const second = await context.newPage();
    const errors = [];
    for (const page of [first, second]) page.on("pageerror", (error) => errors.push(error.message));
    await Promise.all([first.goto(url), second.goto(url + "second")]);
    const [firstPanel, secondPanel] = await Promise.all([panelOn(first), panelOn(second)]);
    assert.equal(await firstPanel.locator("[data-key=gloss]").count(), 1);
    assert.equal(await firstPanel.locator(".state").textContent(), "Off");
    await first.waitForFunction(() => document.querySelector("wc-chess-board")?.getAttribute("data-sp-fen"));
    const toggle = (page, panel) => lite ? panel.locator("input.on").click() : page.keyboard.press("Alt+x");
    await Promise.all([toggle(first, firstPanel), toggle(second, secondPanel)]);
    await Promise.all([waitForHint(first), waitForHint(second)]);
    assert.equal(await firstPanel.locator(".state").textContent(), "On");
    await toggle(first, firstPanel);
    await first.waitForFunction(() => !document.querySelector(".stockcrab-mark"));

    await Promise.all([setControl(firstPanel, "theme", "dark"), setControl(secondPanel, "opacity", "55")]);
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker");
    const deadline = Date.now() + 8000;
    let saved;
    do {
      saved = await worker.evaluate(async () => (await chrome.storage.local.get("stockcrab")).stockcrab);
      if (saved?.theme === "dark" && saved.opacity === 55) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    } while (Date.now() < deadline);
    assert.equal(saved?.theme, "dark");
    assert.equal(saved?.opacity, 55);
    assert.equal(saved?.enabled, undefined);
    assert.equal(await firstPanel.locator(".state").textContent(), "Off");
    assert.equal(await secondPanel.locator(".state").textContent(), "On");
    for (const page of [first, second]) {
      await page.waitForFunction(() => {
        const panel = document.querySelector("#stockcrab-panel")?.shadowRoot;
        return panel?.querySelector("[data-key=theme]")?.value === "dark" &&
          panel.querySelector("[data-key=opacity]").value === "55";
      });
    }
    await second.reload();
    await second.waitForFunction(() => {
      const panel = document.querySelector("#stockcrab-panel")?.shadowRoot;
      return panel?.querySelector("[data-key=theme]")?.value === "dark" &&
        panel.querySelector("[data-key=opacity]").value === "55";
    });
    assert.deepEqual(errors, []);
    console.log(`Chromium ${lite ? "Lite" : "full"}: real Stockfish output in two tabs, overlay cleanup and settings reload passed.`);
  } finally {
    try {
      if (context) await context.close();
    } finally {
      if (server.listening) await new Promise((resolve) => server.close(resolve));
      const resolved = fs.realpathSync(scratch);
      if (resolved !== scratch || path.dirname(resolved) !== temp || !path.basename(resolved).startsWith("stockcrab-browser-")) {
        throw new Error("Refusing to remove an unexpected scratch directory");
      }
      fs.rmSync(resolved, { recursive: true, maxRetries: 3, retryDelay: 150 });
    }
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
