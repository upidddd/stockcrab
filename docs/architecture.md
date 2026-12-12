# How StockCrab is put together

The extension lives in [`src/stockcrab/`](../src/stockcrab). That folder is what Firefox loads (`manifest.json` is at its top).
There is no bundler and no build step: every file is a plain script, and `manifest.json` lists them in the order they load.
All the content scripts share **one global scope** (so do all the background scripts), which is why a function in one file
can call a function in another. Load order matters only for code that runs the moment a file loads; everything else runs later.

```
src/stockcrab/
├── manifest.json
├── build.js                which build this is: the full one or StockCrab Lite (loaded first, on the page and in the background)
├── assets/                 the extension's own icon (logo) in the sizes Firefox wants
├── content/                runs on chess.com and lichess pages
│   ├── core/               constants, hold tracker, settings, main loop, entry point
│   ├── board/              finding the board and reading the position
│   ├── hints/              turning engine answers into marks, and drawing them
│   └── ui/                 the panel and its status line
├── background/             hosts the engine (an event page)
│   ├── engine/             the registry, the search, the queue, boot and recovery
│   └── premove/            premove analysis and the pawn-trade rule
└── engine/                 the engines: stockcrab/ (StockCrab v1, our own, github.com/upidddd/stockcrab-engine), Stockfish builds, fairy/ (Fairy-Stockfish), maia/ (Maia 3 as a UCI worker), licences
```

## Components

Names used in the README, in the code headers (the one-line comment at the top of every file) and here.

### Content scripts, in load order

The manifest defines the exact script order. These are the stable boundaries:

| Component | Files | Responsibility |
|---|---|---|
| Board readers | `content/board/` | Find and read the board, validate FEN, infer orientation and side to move. |
| Analysis session | `content/core/analysis-session.js` | Track a board and navigation, debounce an observed position, issue request tickets, and keep retry backoff local to the position. Independent of the DOM. |
| Query construction | `content/core/analysis-query.js` | Take a settings snapshot and build the matching request and cache key. |
| Controller | `content/core/tick.js` | Poll the board, send work to the background, accept results only for the current ticket, and pass them to the view. |
| View | `content/hints/`, `content/ui/status.js` | Turn engine replies into marks, evaluation and text; clear stale output on invalidation. |
| Panel | `content/ui/panel{,-schema,-config,-style}.js` | Keep control definitions, config parsing, and CSS separate from DOM and event handlers. |
| Settings client | `content/core/{settings,main}.js` | Load and migrate saved preferences, send changed keys, retry failed writes. Enabled state belongs to the current tab. |

### Background scripts

| Component | Files | Responsibility |
|---|---|---|
| Settings writer | `background/settings.js` | Serialize storage patches across all tabs, including individual entries in nested maps. Firefox runs it in the background page; Chromium runs it in the service worker. |
| Engine and queue | `background/engine/` | Own the UCI worker lifecycle, searches, fallback models, request settlement, and parsing. |
| Composite analysis | `background/{main,book}.js`, `background/premove/` | Route messages, opening lines, and premove work. |
| Release information | `background/updates.js` | Look up the latest published release. |

## How a hint happens

The controller polls every 250 ms. With a stable board and no piece in the hand, it builds a position and settings
snapshot. The engine queue runs the request. Before painting its reply, the controller checks that the ticket,
board, position and settings are still current. A flip or resize can redraw the accepted result without another search.

## Adding or moving a file

1. Put the script in the right folder and give it a one-line comment at the top saying what it is for.
2. Add it to `manifest.json` (`content_scripts[0].js` or `background.scripts`) at the right place in the load order.
3. Run `python3 tools/check.py` to verify manifests, scripts and engine resources; run `node --test` for the behavioral suite.

Top-level code that runs at load time belongs in the entry points (`content/core/main.js`, `background/main.js`, and
`engine/boot.js` for the engine start), because they load last, when everything else exists.

## Chrome

The Chrome version is built from the same files by `packaging/build_chrome.py` into `dist/chrome/`. Only the glue in
[`platforms/chrome/`](../platforms/chrome) is Chrome's own:

| Component | File | What it does |
|---|---|---|
| Chrome shim (content scripts) | `platforms/chrome/browser-shim.js` | `browser` = `chrome` (MV3 `chrome.*` calls return promises) |
| Chrome service worker | `platforms/chrome/service-worker.js` | the background; only makes sure the engine host exists |
| Engine host | `chrome/offscreen.html` (generated) | an offscreen document that loads every file of `background/`, in the manifest's order |
| Chrome shim (engine host) | `platforms/chrome/offscreen-shim.js` | `browser.runtime` for the background scripts; turns their returned promises into `sendResponse` |
| chess.com position bridge | `platforms/chrome/page-fen.js` | a MAIN-world script that publishes the game's FEN (Chrome has no `wrappedJSObject`) |

Why: a Chrome MV3 background is a service worker, and a service worker cannot start the Web Worker the engine runs in.
An offscreen document can. Messages from the page reach both; the service worker never answers, the engine host does.
If a message arrives before the engine host exists, it fails and the main loop asks again a moment later.

The blur under the hints uses plain boxes (four bars for an outline, a turned bar for the shaft, slices for the head,
rounded boxes for cards), never `clip-path`: Chromium ignores `clip-path` on a `backdrop-filter` as soon as an
ancestor clips with rounded corners, and chess.com's board does.

## StockCrab Lite

`packaging/build_mobile.py` copies the extension to `dist/mobile/` with only the engine files of the models marked
`mobile: true` in `background/engine/models.js`, rewrites `build.js` to `const BUILD = "mobile";` and gives the add-on
its own id (`stockcrab-lite@local`), so it installs next to the full version and updates from the same `updates.json`.
The Lite packer uses Node.js to read that registry.
With `BUILD === "mobile"` the registry drops the other models, the defaults are lighter (Stockfish 19 Lite, 3 s, 32 MB,
no blur), the panel is a sheet along the bottom of the screen that starts folded, and the controls marked `desktop: true`
(cursor trail, HUD, hotkey, corner, blur) are left out. `--chrome` also builds it for Chromium.

## Packing

`python3 packaging/build_xpi.py` writes `dist/stockcrab-<version>.xpi`, `python3 packaging/build_chrome.py` writes `dist/chrome/`
and `dist/stockcrab-chrome-<version>.zip`, `python3 packaging/build_mobile.py --chrome` writes `dist/stockcrab-lite-<version>.xpi`
and `dist/stockcrab-lite-chrome-<version>.zip`. The GitHub workflow in `.github/workflows/build.yml` runs the check and every
packing on every push, and attaches the files to the release when a `v*` tag is pushed. Pass `--dist <scratch-directory>` to build all variants without touching the local unpacked installation. Run `python3 tests/packaging_tests.py --dist <scratch-directory>` against those artifacts.


## Browser smoke test

With Playwright and Chromium available locally, run `node tools/browser-smoke.cjs`. It builds an unpacked test
extension in a temporary folder, starts a separate browser profile, and uses a localhost analysis board. It
checks real Stockfish output, overlay cleanup, and settings persistence across two tabs. Pass `--lite` for Chromium Lite. It does not install
the extension into your regular browser, use a chess account, or test Firefox.
Use `SC_PLAYWRIGHT` for an existing Playwright module path or `SC_CHROMIUM` for a specific Chromium executable.

See [the refactor plan](refactor-plan.md) for sequencing and remaining work.
