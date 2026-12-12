// Settings panel rendering and DOM event handlers.

let configPick = "";

function applyConfig(values) {
  const model = settings.model;
  Object.assign(settings, cleanConfig(values));
  normalizeStrength();
  if (settings.model !== model && settings.enabled) sendEngineChoice();
  invalidateAnalysis();
  syncPanel();
  loadUciOptions();
  save();
}

function configMessage(text) {
  const el = root()?.querySelector(".pre-msg");
  if (!el) return;
  el.textContent = text;
  clearTimeout(configMessage.timer);
  configMessage.timer = setTimeout(() => (el.textContent = ""), 3000);
}

function downloadText(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

function addConfig(name, values) {
  const n = uniqueConfigName(name, settings.presets);
  settings.presets = { ...settings.presets, [n]: values };
  configPick = n;
  return n;
}

function onConfigAction(act, shadow) {
  const nameEl = shadow.querySelector(".pre-name");
  const picked = settings.presets[configPick];
  if (act === "apply") {
    if (!picked) return configMessage("Save or load a config first");
    applyConfig(picked);
    configMessage(`Applied “${configPick}”`);
  } else if (act === "save") {
    const n = nameEl.value.trim().slice(0, 40);
    if (!n) return configMessage("Type a name first");
    settings.presets = { ...settings.presets, [n]: currentConfig() };
    configPick = n;
    nameEl.value = "";
    syncPanel();
    save();
    configMessage(`Saved “${n}”`);
  } else if (act === "delete") {
    if (!picked) return;
    const { [configPick]: gone, ...rest } = settings.presets;
    settings.presets = rest;
    configMessage(`Deleted “${configPick}”`);
    configPick = "";
    syncPanel();
    save();
  } else if (act === "export") {
    const name = picked ? configPick : "current";
    downloadText(fileName(name), JSON.stringify({ stockcrab: 2, name, settings: picked || currentConfig() }, null, 2));
    configMessage(`Saved ${fileName(name)}`);
  } else if (act === "import") {
    shadow.querySelector(".pre-file").click();
  }
}

let configImportRevision = 0;
async function onConfigFile(input) {
  const file = input.files && input.files[0];
  input.value = "";
  if (!file) return;
  const revision = ++configImportRevision;
  const panel = root();
  try {
    if (file.size > 1024 * 1024) throw new Error("too big");
    const contents = await file.text();
    if (revision !== configImportRevision || root() !== panel) return;
    const { name, values } = parseConfigDocument(contents, file.name);
    const n = addConfig(name, values);
    applyConfig(values);
    configMessage(`Loaded and applied “${n}”`);
  } catch (e) {
    if (revision === configImportRevision && root() === panel) configMessage("That file is not a StockCrab config");
  }
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      ta.remove();
    }
  }
}

const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

function controlHtml(c) {
  return `<div class="ctl" data-ctl="${c.key}">${controlInner(c)}</div>`;
}

function controlInner(c) {
  if (c.type === "range") {
    const [min, max] = panelControlRange(c, settings);
    return `<div class="lab"><span data-l="${c.key}">${typeof c.label === "function" ? c.label(settings) : c.label}</span><b data-v="${c.key}"></b></div>
      <input type="range" data-key="${c.key}" min="${min}" max="${max}" step="${c.step}">`;
  }
  if (c.type === "check") return `<label class="chk"><input type="checkbox" data-key="${c.key}"><span>${c.label}</span></label>`;
  if (c.type === "modelpick") {
    // a list of its own instead of <select>: an option of a native select can not show the StockCrab mark
    const items = c.opts.map(([v, t]) => `<button type="button" role="option" data-mpv="${v}">${modelIcon(v)}<span>${t}</span></button>`).join("");
    return `<div class="mp"><div class="sel"><span>${c.label}</span><button type="button" class="field mp-btn" aria-haspopup="listbox" aria-expanded="false"><i class="mp-ic"></i><b class="mp-name"></b><em aria-hidden="true">▾</em></button></div>
      <div class="mp-list" role="listbox" aria-label="${c.label}" hidden>${items}</div></div>`;
  }
  if (c.type === "select") {
    const opts = c.opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join("");
    return `<label class="sel"><span>${c.label}</span><select data-key="${c.key}">${opts}</select></label>`;
  }
  if (c.type === "note") return `<div class="note">${typeof c.text === "function" ? c.text(settings) : c.text}</div>`;
  if (c.type === "opening") {
    return `<div class="op"><label class="sel"><span>${c.label}</span><input class="field txt" data-key="${c.key}" placeholder="Engine only" spellcheck="false" autocomplete="off"></label><div class="sugg" hidden></div></div>`;
  }
  if (c.type === "configs") {
    return `<div class="pre">
      <div class="row"><select class="pre-list"></select><button class="btn x" data-act="delete" title="Delete">×</button></div>
      <div class="row"><input class="pre-name" maxlength="40" placeholder="Name"><button class="btn main" data-act="save">Save</button></div>
      <div class="row small"><button class="btn" data-act="export">Export</button><button class="btn" data-act="import">Import</button></div>
      <input type="file" class="pre-file" accept=".json,application/json" hidden>
      <div class="pre-msg"></div>
    </div>`;
  }
  if (c.type === "uci") return `<div class="uci"></div>`;
  if (c.type === "icon") {
    return `<div class="sel"><span>${c.label}</span><span class="icon-row"><i class="icon-prev"></i><button type="button" class="btn" data-icon="pick" title="Choose a picture for the panel">Change</button><button type="button" class="btn" data-icon="reset" title="Back to the crab">Reset</button></span></div>
      <input type="file" class="icon-file" accept="image/*" hidden>`;
  }
  if (c.type === "update") {
    return `<div class="upd"><span class="upd-text"></span><button class="btn main" data-up="install" hidden>Update</button></div><div class="upd-msg"></div>`;
  }
  return `<label class="sel"><span>${c.label}</span><input type="color" data-key="${c.key}"></label>`;
}

// each engine's mark (constants.js), or an empty slot of the same width
const modelIcon = (v) => `<i class="mp-icon">${MODEL_ICONS[v] || ""}</i>`;

function pickModel(v, shadow) {
  const before = settings.model;
  shadow.querySelector(".mp-list").hidden = true;
  shadow.querySelector(".mp-btn").setAttribute("aria-expanded", "false");
  if (v === before || !MODEL_OPTIONS.some(([id]) => id === v)) return;
  settings.model = v;
  normalizeStrength(before);
  invalidateAnalysis();
  if (settings.enabled) sendEngineChoice();
  loadUciOptions();
  syncPanel();
  save();
}

function mountPanel() {
  const old = document.getElementById(PANEL_ID);
  if (old && old.dataset.instance === INSTANCE) return;
  if (old) {
    old.remove();
    document.querySelectorAll(`.${MARK}, .stockcrab-trail`).forEach((el) => el.remove());
  }
  const host = document.createElement("div");
  host.id = PANEL_ID;
  host.dataset.instance = INSTANCE;
  const shadow = host.attachShadow({ mode: "open" });
  const sections = SECTIONS.map(
    ([id, title, list]) =>
      `<details data-section="${id}"><summary>${title}</summary><div class="grid">${list.map(controlHtml).join("")}${
        id === "panel" ? '<button class="reset">Reset to defaults</button>' : ""
      }</div></details>`,
  ).join("");
  shadow.innerHTML = `<style>${PANEL_CSS}</style>
    <div class="box">
      <div class="head">
        <span class="logo"></span>
        <div class="name"><div class="title">StockCrab</div><div class="sub einfo"></div></div>
        <span class="state" aria-live="polite"></span>
        <label class="sw"><input type="checkbox" class="on"><i></i></label>
        <button class="fold" title="Collapse">▾</button>
      </div>
      <div class="body">${sections}</div>
      <div class="moves"></div>
      <div class="status"></div>
      <div class="say" hidden><i class="say-ic">${CRAB_V1_SVG}</i><span></span></div>
    </div>
    <div class="hud" hidden></div>`;
  document.body.appendChild(host);

  // click copies what was read from the page
  const statusEl = shadow.querySelector(".status");
  statusEl.title = "Click: copy the position that was read";
  statusEl.addEventListener("click", async () => {
    let who = "?";
    try {
      who = myColour(getBoard());
    } catch {}
    const copied = await copyText(`${SITE} · I play ${who} · ${lastRead}`);
    if (root() !== shadow) return;
    showStatusFeedback(statusEl, copied ? "Position copied" : "Could not copy position");
  });

  shadow.querySelector(".on").addEventListener("change", (e) => setEnabled(e.target.checked));
  shadow.querySelector(".fold").addEventListener("click", () => {
    settings.collapsed = !settings.collapsed;
    syncPanel();
    save();
  });
  shadow.querySelectorAll("details").forEach((d) =>
    d.addEventListener("toggle", () => {
      if (settings.sections[d.dataset.section] === d.open) return;
      settings.sections[d.dataset.section] = d.open;
      if (d.open && d.dataset.section === "uci") loadUciOptions();
      save();
    }),
  );
  const onControl = (e) => {
    if (e.target.dataset.uci !== undefined) return onUciControl(e);
    const el = e.target.closest("[data-key]");
    if (!el) return;
    const c = Object.hasOwn(CONTROL_BY_KEY, el.dataset.key) ? CONTROL_BY_KEY[el.dataset.key] : null;
    if (!c) return;
    if ((e.type === "input") !== (c.type === "range" || c.type === "color")) return;
    const before = settings[c.key];
    settings[c.key] = c.type === "range" ? Number(el.value) : c.type === "check" ? el.checked : c.type === "opening" ? el.value.trim() : el.value;
    if (c.key === "elo" || c.key === "skill") normalizeStrength();
    if (settings[c.key] === before) return;
    if (c.fx === "query" || c.fx === "engine") invalidateAnalysis();
    if (c.fx === "engine") {
      if (settings.enabled) sendEngineChoice();
      loadUciOptions();
    }
    if (c.fx === "render") rerender();
    if (c.key === "checkUpdates") refreshUpdate(settings.checkUpdates);
    syncPanel();
    save();
  };
  shadow.addEventListener("input", onControl);
  shadow.addEventListener("change", onControl);
  // typing in the panel must not reach the site's hotkeys
  shadow.addEventListener("keydown", (e) => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== "range" && e.target.type !== "checkbox") e.stopPropagation();
  });
  // picking a config applies it
  const mpBtn = shadow.querySelector(".mp-btn"), mpList = shadow.querySelector(".mp-list");
  mpBtn.addEventListener("click", () => {
    mpList.hidden = !mpList.hidden;
    mpBtn.setAttribute("aria-expanded", String(!mpList.hidden));
    if (!mpList.hidden) (mpList.querySelector('[aria-selected="true"]') || mpList.firstElementChild)?.focus();
  });
  mpList.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mpv]");
    if (b) pickModel(b.dataset.mpv, shadow);
  });
  mpList.addEventListener("keydown", (e) => {
    const items = [...mpList.querySelectorAll("[data-mpv]")];
    const i = items.indexOf(shadow.activeElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
    } else if (e.key === "Escape") {
      mpList.hidden = true;
      mpBtn.setAttribute("aria-expanded", "false");
      mpBtn.focus();
    }
  });
  shadow.addEventListener("pointerdown", (e) => {
    if (!mpList.hidden && !e.composedPath().some((n) => n === mpList || n === mpBtn)) {
      mpList.hidden = true;
      mpBtn.setAttribute("aria-expanded", "false");
    }
  });
  shadow.querySelector(".pre-list").addEventListener("change", (e) => {
    configPick = e.target.value;
    if (settings.presets[configPick]) onConfigAction("apply", shadow);
    syncConfigs(shadow);
  });
  // the panel icon: any picture, cut to a square and shrunk to 64 px, kept with the settings
  const iconFile = shadow.querySelector(".icon-file");
  shadow.querySelector('[data-icon="pick"]').addEventListener("click", () => iconFile.click());
  let iconRevision = 0;
  shadow.querySelector('[data-icon="reset"]').addEventListener("click", () => {
    iconRevision++;
    settings.panelIcon = "";
    syncPanel();
    save();
  });
  iconFile.addEventListener("change", () => {
    const file = iconFile.files && iconFile.files[0];
    iconFile.value = "";
    if (!file || !file.type.startsWith("image/")) return;
    const revision = ++iconRevision;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        if (revision !== iconRevision || root() !== shadow) return;
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        if (side <= 0) return;
        const c = document.createElement("canvas");
        c.width = c.height = 64;
        const ctx = c.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 64, 64);
        const icon = c.toDataURL("image/png");
        if (!validPanelIcon(icon)) return;
        settings.panelIcon = icon;
        syncPanel();
        save();
      } catch {}
      finally { URL.revokeObjectURL(url); }
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  });
  shadow.querySelector(".pre-name").addEventListener("keydown", (e) => {
    if (e.key === "Enter") onConfigAction("save", shadow);
  });
  shadow.querySelector(".pre-file").addEventListener("change", (e) => onConfigFile(e.target));
  shadow.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => onConfigAction(b.dataset.act, shadow)));
  shadow.querySelectorAll("[data-up]").forEach((b) => b.addEventListener("click", () => onUpdateAction(b.dataset.up, shadow)));
  shadow.querySelectorAll(".op").forEach(setupOpeningInput);
  shadow.querySelector(".reset").addEventListener("click", () => {
    iconRevision++;
    configImportRevision++;
    const keep = { enabled: settings.enabled, presets: settings.presets };
    settings = { ...JSON.parse(JSON.stringify(DEFAULTS)), ...keep };
    normalizeStrength();
    if (settings.enabled) sendEngineChoice();
    invalidateAnalysis();
    syncPanel();
    loadUciOptions();
    save();
  });
  syncPanel();
  refreshEngineInfo();
  loadUciOptions();
  refreshUpdate(false);
}

// Opening input with its own short suggestion list.
let openingNames = null;
let openingNamesRequest = null;
async function loadOpeningNames() {
  if (openingNames) return openingNames;
  const defaults = ["Any book line", "Gambits"];
  if (!openingNamesRequest) {
    openingNamesRequest = Promise.resolve()
      .then(() => browser.runtime.sendMessage({ type: "openings" }))
      .then((names) => {
        if (Array.isArray(names)) openingNames = [...defaults, ...names.filter((n) => typeof n === "string")];
      })
      .catch(() => {})
      .finally(() => { openingNamesRequest = null; });
  }
  await openingNamesRequest;
  return openingNames || defaults;
}

function setupOpeningInput(wrap) {
  const input = wrap.querySelector("input");
  const box = wrap.querySelector(".sugg");
  let items = [];
  let at = -1;
  let revision = 0;
  let hideTimer;
  const pick = (name) => {
    input.value = name;
    box.hidden = true;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.blur();
  };
  const show = async () => {
    const current = ++revision;
    clearTimeout(hideTimer);
    const q = input.value.trim().toLowerCase();
    const names = await loadOpeningNames();
    if (current !== revision || !wrap.isConnected) return;
    const starts = names.filter((n) => n.toLowerCase().startsWith(q));
    const has = q ? names.filter((n) => !n.toLowerCase().startsWith(q) && n.toLowerCase().includes(q)) : [];
    items = [...starts, ...has].slice(0, 8);
    at = -1;
    box.innerHTML = items.map((n) => `<button type="button" tabindex="-1" title="${esc(n)}">${esc(n)}</button>`).join("");
    box.hidden = !items.length || document.activeElement !== input && wrap.getRootNode().activeElement !== input;
  };
  const mark = () => box.querySelectorAll("button").forEach((b, i) => b.classList.toggle("on", i === at));
  input.addEventListener("focus", show);
  input.addEventListener("input", show);
  input.addEventListener("blur", () => {
    revision++;
    hideTimer = setTimeout(() => (box.hidden = true), 120);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!items.length) return;
      at = (at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      mark();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (at >= 0) pick(items[at]);
      else {
        box.hidden = true;
        input.blur();
      }
    } else if (e.key === "Escape") {
      box.hidden = true;
      input.blur();
    }
  });
  box.addEventListener("mousedown", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    e.preventDefault();
    pick(b.textContent);
  });
}

// Engine options: every option the chosen engine reports, with the user's own values.
let uciOptionsRevision = 0;
async function loadUciOptions() {
  const r = root();
  const box = r?.querySelector(".uci");
  if (!box) return;
  const model = settings.model;
  const revision = ++uciOptionsRevision;
  let list = null;
  try {
    list = await browser.runtime.sendMessage({ type: "options", model });
  } catch {}
  if (revision !== uciOptionsRevision || settings.model !== model || root() !== r) return;
  const mine = (settings.uci || {})[model] || {};
  const name = (MODEL_OPTIONS.find(([v]) => v === model) || [, model])[1];
  if (!Array.isArray(list) || !list.length) {
    box.innerHTML = `<div class="note">${esc(name)}: its options appear here after it has started once (switch StockCrab on with this model).</div>`;
    box.dataset.model = model;
    box.list = [];
    return;
  }
  const rows = list.map((o) => {
    const v = o.name in mine ? mine[o.name] : o.def;
    const changed = o.name in mine ? " changed" : "";
    const attr = `data-uci="${esc(o.name)}"`;
    if (o.type === "check") {
      return `<label class="chk${changed}"><input type="checkbox" ${attr}${String(v) === "true" ? " checked" : ""}><span>${esc(o.name)}</span></label>`;
    }
    if (o.type === "spin") {
      return `<label class="sel${changed}"><span title="${esc(o.name)}">${esc(o.name)}</span><input class="field num" type="number" ${attr} min="${o.min ?? ""}" max="${o.max ?? ""}" value="${esc(v)}"></label>`;
    }
    if (o.type === "combo") {
      const opts = o.vars.map((x) => `<option${x === String(v) ? " selected" : ""}>${esc(x)}</option>`).join("");
      return `<label class="sel${changed}"><span title="${esc(o.name)}">${esc(o.name)}</span><select ${attr}>${opts}</select></label>`;
    }
    return `<label class="sel${changed}"><span title="${esc(o.name)}">${esc(o.name)}</span><input class="field txt" ${attr} value="${esc(v)}" spellcheck="false"></label>`;
  });
  box.innerHTML = `<div class="note">All options ${esc(name)} offers. Changed ones are in bold; the panel's own controls set the rest (strength, hash, lines).</div>${rows.join("")}<button class="btn" data-uci-reset>Reset these options</button>`;
  box.dataset.model = model;
  box.querySelector("[data-uci-reset]").addEventListener("click", () => {
    const { [model]: gone, ...rest } = settings.uci || {};
    settings.uci = rest;
    invalidateAnalysis();
    save();
    loadUciOptions();
  });
  box.list = list;
}

function onUciControl(e) {
  const el = e.target;
  const box = el.closest(".uci");
  if (!box || box.dataset.model !== settings.model) return;
  const o = (box.list || []).find((x) => x.name === el.dataset.uci);
  if (!o || (e.type === "input" && el.type !== "number")) return;
  let v;
  if (o.type === "check") v = el.checked;
  else if (o.type === "spin") {
    if (el.value === "" || !Number.isFinite(Number(el.value))) return;
    v = Math.round(Number(el.value));
    if (Number.isFinite(o.min)) v = Math.max(o.min, v);
    if (Number.isFinite(o.max)) v = Math.min(o.max, v);
    if (e.type === "change") el.value = v;
  } else v = el.value;
  const model = box.dataset.model;
  const mine = { ...((settings.uci || {})[model] || {}) };
  if (String(v) === String(o.def)) delete mine[o.name];
  else mine[o.name] = v;
  settings.uci = { ...(settings.uci || {}), [model]: mine };
  if (!Object.keys(mine).length) delete settings.uci[model];
  el.closest("label").classList.toggle("changed", o.name in mine);
  invalidateAnalysis();
  save();
}

// Update row: this version, the latest release, and a way to get it.
let updateInfo = null;
let updateRevision = 0;
async function refreshUpdate(force) {
  const r = root();
  if (!r) return;
  const text = r.querySelector(".upd-text");
  const install = r.querySelector("[data-up=install]");
  const version = browser.runtime.getManifest().version;
  const revision = ++updateRevision;
  if (!settingsLoaded || (!force && !settings.checkUpdates)) {
    updateInfo = null;
    text.innerHTML = `Version <b>${esc(version)}</b>`;
    install.hidden = true;
    return;
  }
  if (force) text.textContent = "Checking…";
  let result = null;
  try {
    result = await browser.runtime.sendMessage({ type: "update", force, version });
  } catch {}
  if (revision !== updateRevision || root() !== r) return;
  updateInfo = result;
  if (!updateInfo) text.innerHTML = `Version <b>${esc(version)}</b>`;
  else if (updateInfo.available) text.innerHTML = `<b>${esc(updateInfo.latest)}</b> is out (you have ${esc(version)})`;
  else if (updateInfo.error && !updateInfo.latest) text.innerHTML = `Version <b>${esc(version)}</b> · could not check`;
  else text.innerHTML = `Version <b>${esc(version)}</b>${updateInfo.latest ? " · up to date" : ""}`;
  install.hidden = !updateInfo?.available;
}

async function onUpdateAction(act, shadow) {
  const msg = shadow.querySelector(".upd-msg");
  if (act === "check") return refreshUpdate(true);
  msg.textContent = "Updating…";
  let r = null;
  try {
    r = await browser.runtime.sendMessage({ type: "install-update" });
  } catch {}
  if (r && r.ok) {
    msg.textContent = "Installing the update, StockCrab restarts in a moment";
    return;
  }
  msg.textContent = "Download the new version from the release page and install it";
  window.open((r && r.url) || updateInfo?.url || "https://github.com/upidddd/stockcrab/releases/latest", "_blank", "noopener");
}

function syncPanel() {
  const r = root();
  if (!r) return;
  r.host.inert = !settingsLoaded;
  updateCrabCursor();
  r.host.style.setProperty("--accent", /^#[0-9a-f]{6}$/i.test(settings.accent) ? settings.accent : DEFAULTS.accent);
  const box = r.querySelector(".box");
  box.className = `box c-${settings.corner} theme-${settings.theme || "auto"}` + (MOBILE ? " mobile" : "") + (settings.enabled ? "" : " off") +
    (settings.collapsed ? " collapsed" : "") + (settings.showList ? "" : " no-list") + (settings.animate ? " anim" : "");
  r.querySelector(".fold").textContent = settings.collapsed ? "▸" : "▾";
  const icon = validPanelIcon(settings.panelIcon) ? settings.panelIcon : "";
  const logo = r.querySelector(".logo");
  if (logo.dataset.icon !== icon || !logo.firstChild) {
    logo.innerHTML = icon ? `<img src="${icon}" alt="">` : LOGO_SVG;
    logo.dataset.icon = icon;
    const prev = r.querySelector(".icon-prev");
    if (prev) prev.innerHTML = icon ? `<img src="${icon}" alt="">` : LOGO_SVG;
  }
  const toggle = r.querySelector(".on");
  const toggleLabel = settings.enabled ? "Turn StockCrab off" : "Turn StockCrab on";
  toggle.checked = settings.enabled;
  toggle.setAttribute("aria-label", toggleLabel);
  r.querySelector(".state").textContent = settings.enabled ? "On" : "Off";
  r.querySelector(".sw").title = toggleLabel + (!MOBILE && settings.hotkey ? " · Alt+X" : "");
  r.querySelectorAll("details").forEach((d) => {
    const open = !!settings.sections[d.dataset.section];
    if (d.open !== open) d.open = open;
  });
  for (const c of CONTROLS) {
    const wrap = r.querySelector(`[data-ctl="${c.key}"]`);
    if (wrap) wrap.hidden = !panelControlVisible(c, settings);
    if (c.type === "modelpick" && wrap) {
      const cur = c.opts.find(([v]) => v === settings[c.key]) || c.opts[0];
      wrap.querySelector(".mp-name").textContent = cur[1];
      wrap.querySelector(".mp-ic").innerHTML = modelIcon(cur[0]);
      wrap.querySelectorAll("[data-mpv]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.mpv === cur[0])));
      continue;
    }
    if (typeof c.label === "function") r.querySelector(`[data-l="${c.key}"]`).textContent = c.label(settings);
    if (c.type === "note" && typeof c.text === "function" && wrap) wrap.querySelector(".note").textContent = c.text(settings);
    const el = r.querySelector(`[data-key="${c.key}"]`);
    if (!el) continue;
    if (c.type === "check") el.checked = !!settings[c.key];
    else if (el !== r.activeElement || c.type !== "opening") el.value = settings[c.key] ?? "";
    if (c.type === "range") {
      const [lo, hi] = panelControlRange(c, settings);
      if (c.bounds) {
        el.min = lo;
        el.max = hi;
        el.value = settings[c.key];
      }
      r.querySelector(`[data-v="${c.key}"]`).textContent = panelRangeText(c, settings);
      el.style.setProperty("--p", ((settings[c.key] - lo) / (hi - lo)) * 100 + "%");
    }
  }
  syncConfigs(r);
  syncHud(r);
}

function syncConfigs(r) {
  const list = r.querySelector(".pre-list");
  if (!list) return;
  const mine = Object.keys(settings.presets || {});
  if (!mine.includes(configPick)) configPick = mine[0] || "";
  const html = mine.length ? mine.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("") : `<option value="">No configs yet</option>`;
  if (list.dataset.html !== html) {
    list.innerHTML = html;
    list.dataset.html = html;
  }
  list.value = configPick;
  list.disabled = !mine.length;
  r.querySelector("[data-act=delete]").disabled = !mine.length;
}

function syncHud(r) {
  const hud = r.querySelector(".hud");
  if (!hud) return;
  hud.hidden = !settings.showHud || !settings.enabled;
  if (hud.hidden) return;
  const corner = settings.hudCorner || "tl";
  hud.className = `hud h-${corner}` + (corner === settings.corner && !settings.collapsed ? " beside" : "");
  const html = hudRows(settings).map(([k, v]) => `<div class="hl">${esc(k)}${v ? `<span>[${esc(v)}]</span>` : ""}</div>`).join("");
  if (hud.dataset.html === html) return;
  hud.innerHTML = html;
  hud.dataset.html = html;
  // widest line first
  [...hud.children].map((el) => [el, el.getBoundingClientRect().width]).sort((a, b) => b[1] - a[1]).forEach(([el]) => hud.appendChild(el));
}

function sendEngineChoice() {
  try {
    browser.runtime.sendMessage({ type: "engine", which: settings.model }).catch(() => {});
  } catch {}
}

function setEnabled(on) {
  if (!settingsLoaded || settings.enabled === on) return;
  settings.enabled = on;
  invalidateAnalysis();
  setStatus("");
  if (on) sendEngineChoice();
  refreshEngineInfo();
  syncPanel();
  if (on) setTimeout(loadUciOptions, 4000);
  save();
}
