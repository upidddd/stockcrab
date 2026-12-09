StockCrab
=========

StockCrab is a browser extension that shows chess engine analysis on the board
at chess.com and lichess.org: the best move, other candidate moves with their
scores, an evaluation bar and premove suggestions. All engines run locally.

Русская версия: README.ru.md

Engines
-------

StockCrab v1 is the project's own engine, written from scratch in C++ and
compiled to a 280 KB WebAssembly file. It uses bitboards with magic attack
tables, principal variation search with a transposition table, null move,
futility and late move pruning, and a quiescence search. The evaluation is
based on the PeSTO piece-square tables with king safety, mobility and pawn
structure terms. In 40 games at 10+0.1 it scored about equal to Stockfish 17
limited to 2800 Elo (-9, +/-100).
Source: https://github.com/upidddd/stockcrab-engine

Also included:

  Stockfish 19          Full (default), Lite, Quick, JavaScript
  Stockfish 11          classical evaluation
  Fairy-Stockfish       NNUE or classical
  Maia 3                a network that predicts human moves, 600-2600

The strength slider covers the range of the selected engine: StockCrab v1
200-3000, Stockfish 1320-3190, Fairy-Stockfish 500-2850, Maia 600-2600.

Installation
------------

Download a build from https://github.com/upidddd/stockcrab/releases

Firefox: open stockcrab-<version>.xpi. It is signed by Mozilla and updates
itself from later releases.

Chrome, Edge, Brave (116 or newer): unpack stockcrab-chrome-<version>.zip,
open chrome://extensions, enable Developer mode, choose "Load unpacked" and
select the folder.

Android: stockcrab-lite builds contain the small engines only.

Open a game and turn the panel on, or press Alt+X.

Building
--------

  python3 tools/check.py                    check the manifest and scripts
  python3 packaging/build_xpi.py            Firefox
  python3 packaging/build_chrome.py         Chrome
  python3 packaging/build_mobile.py --chrome    light build

Layout
------

  src/stockcrab/content/       board reading, drawing, the panel
  src/stockcrab/background/    engine host, search queue, premoves
  src/stockcrab/engine/        engine builds and their licences
  platforms/chrome/            Chrome service worker and shims
  packaging/, tools/           build and check scripts
  docs/architecture.md         how the parts fit together

Privacy
-------

The only network request is the update check against api.github.com, which can
be turned off in the panel. Permissions: storage and clipboardWrite, on
chess.com and lichess.org only. No accounts, no tracking.

Fair play
---------

Engine assistance in games against other people is forbidden by chess.com and
lichess.org, and accounts that use it are closed. Use StockCrab for analysis,
study and games against bots.

Licence
-------

GNU GPL v3, see LICENSE.

  stockfish.js (c) Chess.com, LLC, and Stockfish (c) its developers, GPLv3
  Fairy-Stockfish, GPLv3
  Maia 3 by CSSLab, University of Toronto, GPLv3
  ONNX Runtime Web, MIT; chess.js, BSD-2-Clause
  Opening book: lichess-org/chess-openings, CC0
  Engine logos belong to their projects: stockfish-web (MIT),
  fairy-stockfish.github.io, maia-platform-frontend (GPLv3)

StockCrab is not affiliated with chess.com or lichess.org.
