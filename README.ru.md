StockCrab
=========

StockCrab это расширение браузера, которое показывает анализ шахматного движка
прямо на доске на chess.com и lichess.org: лучший ход, другие хорошие ходы с
оценками, шкалу оценки и подсказки премува. Все движки работают локально.

English version: README.md

Движки
------

StockCrab v1 это собственный движок проекта, написанный с нуля на C++ и
собранный в WebAssembly-файл на 280 КБ. Битборды с magic-таблицами атак, поиск
PVS с таблицей транспозиций, null move, futility и late move pruning, форсированный
поиск взятий. Оценка построена на таблицах PeSTO с учётом безопасности короля,
подвижности и пешечной структуры. В 40 партиях с контролем 10+0.1 сыграл
примерно на равных со Stockfish 17, ограниченным до 2800 Эло (-9, +/-100).
Исходный код: https://github.com/upidddd/stockcrab-engine

Также в комплекте:

  Stockfish 19          Full (по умолчанию), Lite, Quick, JavaScript
  Stockfish 11          классическая оценка
  Fairy-Stockfish       NNUE или классическая
  Maia 3                сеть, предсказывающая человеческие ходы, 600-2600

Ползунок силы охватывает диапазон выбранного движка: StockCrab v1 200-3000,
Stockfish 1320-3190, Fairy-Stockfish 500-2850, Maia 600-2600.

Установка
---------

Скачайте сборку: https://github.com/upidddd/stockcrab/releases

Firefox: откройте stockcrab-<версия>.xpi. Файл подписан Mozilla и обновляется
сам из следующих релизов.

Chrome, Edge, Brave (116 и новее): распакуйте stockcrab-chrome-<версия>.zip,
откройте chrome://extensions, включите режим разработчика, нажмите «Загрузить
распакованное расширение» и выберите папку.

Android: в сборках stockcrab-lite только маленькие движки.

Откройте партию и включите панель или нажмите Alt+X.

Сборка
------

  python3 tools/check.py                    проверка манифеста и скриптов
  python3 packaging/build_xpi.py            Firefox
  python3 packaging/build_chrome.py         Chrome
  python3 packaging/build_mobile.py --chrome    лёгкая сборка

Структура
---------

  src/stockcrab/content/       чтение доски, отрисовка, панель
  src/stockcrab/background/    запуск движков, очередь поиска, премувы
  src/stockcrab/engine/        сборки движков и их лицензии
  platforms/chrome/            service worker и прослойки для Chrome
  packaging/, tools/           скрипты сборки и проверки
  docs/architecture.md         как устроены части

Приватность
-----------

Единственный сетевой запрос это проверка обновлений через api.github.com, её
можно выключить в панели. Разрешения: storage и clipboardWrite, только на
chess.com и lichess.org. Без аккаунтов и слежки.

Честная игра
------------

Помощь движка в партиях против людей запрещена на chess.com и lichess.org,
аккаунты за это закрывают. Используйте StockCrab для анализа, учёбы и игр с
ботами.

Лицензия
--------

GNU GPL v3, см. LICENSE.

  stockfish.js (c) Chess.com, LLC и Stockfish (c) его разработчики, GPLv3
  Fairy-Stockfish, GPLv3
  Maia 3, CSSLab, University of Toronto, GPLv3
  ONNX Runtime Web, MIT; chess.js, BSD-2-Clause
  Дебютная книга: lichess-org/chess-openings, CC0
  Логотипы движков принадлежат их проектам: stockfish-web (MIT),
  fairy-stockfish.github.io, maia-platform-frontend (GPLv3)

StockCrab не связан с chess.com и lichess.org.
