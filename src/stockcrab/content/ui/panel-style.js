// StockCrab panel styles for desktop and Lite.

const PANEL_CSS = `
  :host { all: initial; color-scheme: light dark; --accent: #d62828; }
  * { box-sizing: border-box; }
  .box {
    --bg: #ffffff; --fg: #22252a; --muted: #6b7280; --line: #e4e6ea; --soft: #f3f4f6;
    position: fixed; z-index: 99999; width: 262px; padding: 10px 12px 10px;
    max-height: calc(100vh - 24px); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin;
    background: var(--bg); color: var(--fg); border: 1px solid var(--line); border-radius: 0;
    box-shadow: 0 6px 22px rgba(0, 0, 0, .2); color-scheme: light;
    font: 12.5px/1.35 "Inter", "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    font-variant-numeric: tabular-nums; -webkit-font-smoothing: antialiased;
  }
  .box.theme-dark {
    --bg: #262421; --fg: #ececec; --muted: #9d9a95; --line: #3b3835; --soft: #312e2b;
    box-shadow: 0 8px 28px rgba(0, 0, 0, .5); color-scheme: dark;
  }
  @media (prefers-color-scheme: dark) {
    .box.theme-auto {
      --bg: #262421; --fg: #ececec; --muted: #9d9a95; --line: #3b3835; --soft: #312e2b;
      box-shadow: 0 8px 28px rgba(0, 0, 0, .5); color-scheme: dark;
    }
  }
  .c-br { right: 12px; bottom: 12px; } .c-bl { left: 12px; bottom: 12px; }
  .c-tr { right: 12px; top: 12px; } .c-tl { left: 12px; top: 12px; }

  .hud {
    position: fixed; z-index: 99998; display: flex; flex-direction: column; align-items: flex-start;
    pointer-events: none; font: 600 13px/1.3 "Inter", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; letter-spacing: -.005em;
  }
  .hud[hidden] { display: none; }
  .hud.h-tl { left: 0; top: 0; } .hud.h-tr { right: 0; top: 0; } .hud.h-bl { left: 0; bottom: 0; } .hud.h-br { right: 0; bottom: 0; }
  .hud.h-tr, .hud.h-br { align-items: flex-end; }
  .hud.h-bl, .hud.h-br { flex-direction: column-reverse; }
  .hud.beside.h-tl, .hud.beside.h-bl { left: 286px; }
  .hud.beside.h-tr, .hud.beside.h-br { right: 286px; }
  .hud .hl {
    padding: 1px 6px 1px 5px; background: rgba(12, 10, 10, .62); border-left: 2px solid currentColor;
    color: var(--accent); text-shadow: 1px 1px 0 rgba(0, 0, 0, .75); white-space: nowrap;
  }
  .hud.h-tr .hl, .hud.h-br .hl { border-left: 0; border-right: 2px solid currentColor; padding: 1px 5px 1px 6px; }
  .hud .hl span { margin-left: 3px; color: #c9c3bd; }

  .head { display: flex; align-items: center; gap: 8px; }
  .logo { display: flex; flex: none; } .logo svg, .logo img { width: 32px; height: 32px; }
  .logo img, .icon-prev img { border-radius: 0; object-fit: cover; display: block; }
  .icon-row { display: flex; align-items: center; gap: 6px; flex: none; }
  .icon-row .btn { padding: 0 8px; }
  .sel > span:first-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .icon-prev { display: inline-flex; width: 22px; height: 22px; } .icon-prev svg { width: 16px; height: 16px; margin: auto; } .icon-prev img { width: 22px; height: 22px; }
  .mobile .logo svg, .mobile .logo img { width: 32px; height: 32px; }
  .name { flex: 1; min-width: 0; }
  .state { min-width: 22px; text-align: right; font-size: 10px; font-weight: 700; color: var(--muted); }
  .box:not(.off) .state { color: var(--accent); }
  .title { font-size: 14px; font-weight: 700; letter-spacing: -.01em; line-height: 1.2; color: var(--fg); }
  .sub { font-size: 10.5px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sw { position: relative; width: 34px; height: 20px; flex: none; }
  .sw input { position: absolute; inset: 0; opacity: 0; margin: 0; cursor: pointer; z-index: 1; }
  .sw i { position: absolute; inset: 0; border-radius: 0; background: var(--line); transition: background .15s; }
  .sw i::after { content: ""; position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 0; background: #fff; box-shadow: 0 1px 2px rgba(0, 0, 0, .3); transition: transform .15s; }
  .sw input:checked + i { background: var(--accent); }
  .sw input:checked + i::after { transform: translateX(14px); }
  .fold { width: 22px; height: 22px; border: 0; border-radius: 0; background: transparent; color: var(--muted); font-size: 14px; line-height: 22px; cursor: pointer; padding: 0; flex: none; }
  .fold:hover { background: var(--soft); }

  .body { margin-top: 6px; }
  details { border-top: 1px solid var(--line); margin-top: 6px; padding-top: 6px; }
  summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 8px; padding: 2px 0; user-select: none;
    font-size: 10px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
  summary::-webkit-details-marker { display: none; }
  summary::marker { content: ""; }
  summary::before { content: ""; width: 6px; height: 6px; flex: none; border-right: 1.6px solid currentColor; border-bottom: 1.6px solid currentColor; transform: rotate(-45deg); transition: transform .12s; }
  details[open] > summary::before { transform: rotate(45deg); }
  summary:hover { color: var(--fg); }
  .grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; margin: 8px 0 2px; }
  .lab { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 1px; font-size: 11.5px; color: var(--muted); }
  .lab b { color: var(--fg); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }

  input[type=range] { -moz-appearance: none; appearance: none; display: block; width: 100%; height: 16px; margin: 0; background: transparent; cursor: pointer; }
  input[type=range]:focus { outline: none; }
  input[type=range]::-moz-range-track { height: 4px; border-radius: 0; background: var(--line); }
  input[type=range]::-moz-range-progress { height: 4px; border-radius: 0; background: var(--accent); }
  input[type=range]::-moz-range-thumb { width: 14px; height: 14px; border-radius: 0; background: #fff; border: 2px solid var(--accent); box-sizing: border-box; }
  input[type=range]::-webkit-slider-runnable-track { height: 4px; border-radius: 0; background: linear-gradient(90deg, var(--accent) var(--p, 50%), var(--line) var(--p, 50%)); }
  input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; margin-top: -5px; border-radius: 0; background: #fff; border: 2px solid var(--accent); box-sizing: border-box; }

  .chk { display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: 12px; }
  .chk input { width: 14px; height: 14px; margin: 0; flex: none; accent-color: var(--accent); }
  .sel { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11.5px; color: var(--muted); }
  .sel > span { flex: 1 1 auto; min-width: 0; }
  .field, .sel select, .pre select, .pre input {
    font: inherit; font-size: 11.5px; color: var(--fg); background: var(--soft); border: 1px solid var(--line); border-radius: 0;
    padding: 3px 6px; height: 24px; margin: 0; min-width: 0;
  }
  .sel select { flex: 0 1 auto; max-width: 150px; }
  .field:focus, .sel select:focus, .pre select:focus, .pre input:focus { outline: none; border-color: var(--accent); }
  .sel input.txt { flex: 0 1 150px; width: 150px; }
  .sel input.num { flex: none; width: 82px; text-align: right; }
  .sel input[type=color] { flex: none; width: 36px; height: 22px; padding: 0 2px; border: 1px solid var(--line); border-radius: 0; background: var(--soft); cursor: pointer; }
  .reset, .btn { font: inherit; font-size: 11.5px; color: var(--fg); background: var(--soft); border: 1px solid var(--line); border-radius: 0; padding: 0 10px; height: 24px; cursor: pointer; white-space: nowrap; }
  .reset { height: 28px; }
  .reset:hover, .btn:hover { border-color: var(--muted); }
  .btn { flex: none; }
  .btn.main { background: var(--accent); border-color: var(--accent); color: #fff; }
  .btn:disabled { opacity: .45; cursor: default; }
  .btn[hidden] { display: none; }
  .note { font-size: 11px; line-height: 1.4; color: var(--muted); background: var(--soft); border-radius: 0; padding: 6px 8px; }
  .pre { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .pre .row { display: flex; gap: 6px; align-items: center; }
  .pre select, .pre input { flex: 1; width: 0; }
  .pre .row.small .btn { flex: 1; }
  .btn.x { padding: 0; width: 24px; font-size: 14px; line-height: 1; color: var(--muted); }
  .pre-msg, .upd-msg { font-size: 11px; color: var(--muted); }
  .pre-msg:empty, .upd-msg:empty { display: none; }
  .ctl[hidden] { display: none; }

  /* the model list with the StockCrab mark */
  .mp-btn { display: flex; align-items: center; gap: 6px; cursor: pointer; max-width: 170px; text-align: left; }
  .mobile .mp-btn { max-width: 60%; }
  .mp-btn .mp-name { flex: 1; min-width: 0; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mp-btn em { font-style: normal; color: var(--muted); font-size: 10px; }
  .mp-ic { display: contents; }
  .mp-icon { display: inline-flex; width: 18px; height: 18px; flex: none; }
  .mp-icon svg { width: 16px; height: 16px; margin: 1px; display: block; } .mp-icon img { width: 18px; height: 18px; display: block; }
  .mp-icon img { border-radius: 0; object-fit: contain; }
  .mp-list { margin-top: 6px; border: 1px solid var(--line); border-radius: 0; background: var(--bg); padding: 4px; display: grid; gap: 1px; }
  .mp-list[hidden] { display: none; }
  .mp-list button { display: flex; align-items: center; gap: 8px; width: 100%; padding: 5px 8px; border: 0; border-radius: 0; background: none;
    font: inherit; font-size: 12px; color: var(--fg); text-align: left; cursor: pointer; }
  .mp-list button:hover, .mp-list button:focus-visible { background: var(--soft); outline: none; }
  .mp-list button[aria-selected="true"] { color: var(--accent); font-weight: 600; }

  /* what the crab says */
  .say { margin-top: 6px; display: flex; align-items: center; gap: 7px; font-size: 11.5px; color: var(--fg); font-style: italic; }
  .say[hidden], .off .say { display: none; }
  .say-ic { display: inline-flex; width: 16px; height: 16px; flex: none; }
  .say-ic svg { width: 16px; height: 16px; }

  .op { position: relative; }
  .sugg { margin-top: 4px; border: 1px solid var(--line); border-radius: 0; background: var(--bg); overflow: hidden; }
  .sugg[hidden] { display: none; }
  .sugg button { display: block; width: 100%; text-align: left; font: inherit; font-size: 11.5px; color: var(--fg); background: none; border: 0;
    padding: 4px 8px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sugg button:hover, .sugg button.on { background: var(--soft); color: var(--accent); }
  .uci { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .uci .sel > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .uci .changed > span, .uci .changed { color: var(--fg); font-weight: 600; }
  .upd { display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--muted); }
  .upd .upd-text { flex: 1; min-width: 0; }
  .upd .upd-text b { color: var(--fg); font-weight: 600; }

  .moves { margin-top: 8px; display: grid; gap: 4px; }
  .moves:empty, .no-list .moves { display: none; }
  .mv { display: flex; align-items: center; gap: 8px; padding: 4px 6px 4px 0; border-radius: 0; background: var(--soft); overflow: hidden; }
  .mv .chip { width: 3px; align-self: stretch; flex: none; }
  .mv .nm { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 6px; }
  .mv .san { font-size: 13.5px; font-weight: 700; letter-spacing: -.01em; }
  .mv .co { font-size: 10px; color: var(--muted); white-space: nowrap; }
  .mv .dt { flex-basis: 100%; font-size: 10px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mv .tag { font-size: 9px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  .mv .sc { font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 0; white-space: nowrap; flex: none; }
  .mv .sc:empty { display: none; }

  .status { margin-top: 8px; display: flex; align-items: center; gap: 7px; min-height: 16px; font-size: 11.5px; color: var(--muted); cursor: pointer; }
  .status::before { content: ""; width: 7px; height: 7px; border-radius: 0; flex: none; background: var(--line); }
  .status[data-kind=ok] { color: var(--fg); } .status[data-kind=ok]::before { background: #2ea043; }
  .status[data-kind=busy]::before { background: var(--accent); }
  .status[data-kind=err] { color: #d1242f; } .status[data-kind=err]::before { background: #d1242f; }
  .off .status, .off .moves, .collapsed .body { display: none; }
  @media (max-width: 640px) { .box { left: 8px !important; right: 8px !important; width: auto; max-height: 60vh; } }

  /* the light build: a sheet along the bottom of the screen, sized for fingers */
  .box.mobile {
    left: 0 !important; right: 0 !important; top: auto !important; bottom: 0 !important; width: auto; max-height: 58vh;
    border-radius: 0; border-width: 1px 0 0; padding: 10px 14px calc(10px + env(safe-area-inset-bottom)); font-size: 14px;
  }
  .mobile .logo svg { width: 32px; height: 32px; }
  .mobile .title { font-size: 16px; }
  .mobile .sub { font-size: 12px; }
  .mobile .sw { width: 46px; height: 28px; }
  .mobile .sw i::after { top: 4px; left: 4px; width: 20px; height: 20px; }
  .mobile .sw input:checked + i::after { transform: translateX(18px); }
  .mobile .fold { width: 36px; height: 36px; line-height: 36px; font-size: 18px; }
  .mobile summary { font-size: 11.5px; padding: 8px 0; }
  .mobile .grid { gap: 12px; }
  .mobile .lab, .mobile .sel, .mobile .chk { font-size: 13.5px; }
  .mobile input[type=range] { height: 28px; }
  .mobile input[type=range]::-moz-range-thumb { width: 22px; height: 22px; }
  .mobile input[type=range]::-webkit-slider-thumb { width: 22px; height: 22px; margin-top: -9px; }
  .mobile .chk input { width: 20px; height: 20px; }
  .mobile .field, .mobile .sel select, .mobile .pre select, .mobile .pre input, .mobile .btn { height: 34px; font-size: 13.5px; }
  .mobile .sel select { max-width: 60%; }
  .mobile .mv .san { font-size: 15px; }
  .mobile .mv .co, .mobile .mv .dt { font-size: 11.5px; }
  .mobile .status { font-size: 13px; min-height: 20px; }
  .mobile .btn.x { width: 34px; font-size: 18px; }
  .mobile .note, .mobile .say { font-size: 12.5px; }
  .mobile .mp-list button { padding: 9px 10px; font-size: 13.5px; }
  .mobile.collapsed .mv:not(:first-child) { display: none; }
  .mobile.collapsed .moves { margin-top: 6px; }
  .mobile.collapsed .status { margin-top: 6px; }
`;
