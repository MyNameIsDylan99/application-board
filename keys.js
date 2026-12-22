// ---------- Keys: every shortcut is an action with default keys that the person can rebind ----------
// Inspired by LazyVim: a leader key (Space by default), key sequences (gg, ]b, <leader>wm), a which-key popup that shows
// how a started sequence can go on, and the bindings in the settings. Keys are written in Vim notation: "j", "G", "gg",
// "<C-k>" (Ctrl), "<A-h>" (Alt), "<D-k>" (Cmd), "<S-Tab>", "<CR>", "<Esc>", "<Space>", "<Up>", "<leader>".
// Contexts: global (everywhere outside text fields), list (applications view), editor (Vim normal mode in an editor),
// jobs, pipeline, settings (settings, knowledge, profile) and diff. In a text field only keys with Ctrl, Alt or Cmd work;
// in an editor only the editor keys plus global keys that start with the leader or a modifier.
// Uses the helpers and state of app.js and pipeline.js (loaded before this file).

Object.assign(I18N.de, {
  k_title: "Tastatur", k_hint: "Jede Aktion lässt sich umbelegen. Mehrere Tasten mit Leerzeichen trennen. Schreibweise wie in Vim: G, gg, <C-k> (Ctrl), <A-h> (Alt), <D-k> (Cmd), <S-Tab>, <CR> (Enter), <Esc>, <Space>, <Up>, <leader>. Leer heisst: keine Taste.",
  k_record: "Aufnehmen", k_recording: "Tasten drücken …", k_record_hint: "Klicken, dann die Tasten drücken (auch eine Folge wie gg). Nach einer Sekunde Pause steht sie im Feld; Esc oder ein zweiter Klick bricht ab. Danach Speichern.", k_leader: "Leader-Taste", k_space: "Leertaste", k_save: "Speichern", k_reset: "Standard", k_reset_all: "Alle auf Standard", k_saved: "Tastatur gespeichert",
  k_json: "Als JSON bearbeiten (nur die Abweichungen vom Standard)", k_json_apply: "JSON übernehmen", k_conflict: "Gleiche Taste wie", k_bad: "Unbekannte Taste",
  k_vim_note: "Ohne Vim-Modus gelten nur Tasten mit Ctrl, Alt oder Cmd, Sondertasten (Pfeile, Enter, Esc) und ?.",
  k_ex: "Vim-Befehle im Editor", kc_global: "Überall", kc_list: "Bewerbungen (Liste)", kc_editor: "Editor (Vim, Normalmodus)", kc_jobs: "Stellensuche",
  kc_pipeline: "Fortschritt", kc_settings: "Einstellungen, Was die KI gelernt hat, Profil", kc_diff: "Änderungsansicht",
  kg_u: "Umschalten", kg_w: "Fenster", kg_b: "Bewerbung", kg_a: "KI", kg_s: "Suchen", kg_f: "Neu", kg_n: "Markierungen", kg_g: "Gehe zu", kg_more: "weitere",
  ka_palette: "Alles durchsuchen", ka_save: "Speichern", ka_help: "Tastenhilfe", ka_close: "Hilfe schliessen", ka_v1: "Bewerbungen", ka_v2: "Stellensuche", ka_v3: "Was die KI gelernt hat",
  ka_v4: "Fortschritt", ka_v5: "Profil", ka_vs: "Einstellungen", ka_vnext: "Nächster Bereich", ka_vprev: "Voriger Bereich", ka_p1: "Zur Liste", ka_p2: "Zum Brief",
  ka_p3: "Zum Feedback", ka_pn: "Nächstes Panel", ka_pl: "Panel links", ka_pd: "Panel unten", ka_pu: "Panel oben", ka_pr: "Panel rechts", ka_max: "Panel maximieren oder wiederherstellen",
  ka_hide: "Panel ausblenden", ka_reset: "Layout zurücksetzen", ka_wrap: "Zeilenumbruch umschalten", ka_numbers: "Zeilennummern umschalten",
  ka_spell: "Rechtschreibprüfung umschalten", ka_theme: "Hell oder dunkel", ka_live: "Live-Ansicht oder Rohtext", ka_new: "Neue Bewerbung", ka_next: "Nächste Bewerbung",
  ka_prev: "Vorige Bewerbung", ka_first: "Erste Bewerbung", ka_last: "Letzte Bewerbung", ka_edit: "Brief bearbeiten", ka_fb: "Feedback bearbeiten",
  ka_apply: "Feedback umsetzen", ka_diff: "Änderung von Claude", ka_final: "PDF erstellen", ka_sent: "Als abgeschickt markieren", ka_back: "Einen Status zurück",
  ka_link: "Anzeige öffnen", ka_preview: "Vorschau", ka_reload: "Neu laden", ka_search: "Liste filtern", ka_versions: "Frühere Fassungen", ka_pin: "Anpinnen oder lösen",
  ka_archive: "Archivieren", ka_nohl: "Suchmarkierungen entfernen", ka_explorer: "Zur Liste", ka_jsearch: "Stellen filtern", ka_preload: "Neu laden",
  ka_agenda: "Board oder Agenda", ka_dclose: "Akte schliessen", ka_sclose: "Zurück zur Übersicht", ka_diffclose: "Schliessen",
});
Object.assign(I18N.en, {
  k_title: "Keyboard", k_hint: "Every action can be rebound. Separate several keys with spaces. Vim notation: G, gg, <C-k> (Ctrl), <A-h> (Alt), <D-k> (Cmd), <S-Tab>, <CR> (Enter), <Esc>, <Space>, <Up>, <leader>. Empty means: no key.",
  k_record: "Record", k_recording: "Press keys …", k_record_hint: "Click, then press the keys (also a sequence like gg). After a one second pause it is in the field; Esc or a second click cancels. Then Save.", k_leader: "Leader key", k_space: "Space", k_save: "Save", k_reset: "Default", k_reset_all: "All to default", k_saved: "Keyboard saved",
  k_json: "Edit as JSON (only the differences from the default)", k_json_apply: "Apply JSON", k_conflict: "Same key as", k_bad: "Unknown key",
  k_vim_note: "Without Vim mode only keys with Ctrl, Alt or Cmd, special keys (arrows, Enter, Esc) and ? work.",
  k_ex: "Vim commands in the editor", kc_global: "Everywhere", kc_list: "Applications (list)", kc_editor: "Editor (Vim, normal mode)", kc_jobs: "Job search",
  kc_pipeline: "Progress", kc_settings: "Settings, What the AI learned, profile", kc_diff: "Change view",
  kg_u: "Toggle", kg_w: "Window", kg_b: "Application", kg_a: "AI", kg_s: "Search", kg_f: "New", kg_n: "Highlights", kg_g: "Go to", kg_more: "more",
  ka_palette: "Search everything", ka_save: "Save", ka_help: "Key help", ka_close: "Close help", ka_v1: "Applications", ka_v2: "Job search", ka_v3: "What the AI learned",
  ka_v4: "Progress", ka_v5: "Profile", ka_vs: "Settings", ka_vnext: "Next area", ka_vprev: "Previous area", ka_p1: "To the list", ka_p2: "To the letter",
  ka_p3: "To the feedback", ka_pn: "Next panel", ka_pl: "Panel left", ka_pd: "Panel below", ka_pu: "Panel above", ka_pr: "Panel right", ka_max: "Maximize or restore panel",
  ka_hide: "Hide panel", ka_reset: "Reset layout", ka_wrap: "Toggle line wrap", ka_numbers: "Toggle line numbers",
  ka_spell: "Toggle spell check", ka_theme: "Light or dark", ka_live: "Live view or raw text", ka_new: "New application", ka_next: "Next application",
  ka_prev: "Previous application", ka_first: "First application", ka_last: "Last application", ka_edit: "Edit letter", ka_fb: "Edit feedback",
  ka_apply: "Apply feedback", ka_diff: "Change by Claude", ka_final: "Create PDF", ka_sent: "Mark as sent", ka_back: "One status back",
  ka_link: "Open posting", ka_preview: "Preview", ka_reload: "Reload", ka_search: "Filter list", ka_versions: "Earlier versions", ka_pin: "Pin or unpin",
  ka_archive: "Archive", ka_nohl: "Remove search highlights", ka_explorer: "To the list", ka_jsearch: "Filter jobs", ka_preload: "Reload",
  ka_agenda: "Board or agenda", ka_dclose: "Close dossier", ka_sclose: "Back to the overview", ka_diffclose: "Close",
});

const KEY_CONTEXTS = ["global", "list", "editor", "jobs", "pipeline", "settings", "diff"];
const letters = () => view === "letters";
const MAIN_VIEWS = ["letters", "pipeline", "jobs", "profile", "knowledge"];
const cycleView = d => setView(MAIN_VIEWS[(MAIN_VIEWS.indexOf(view) + d + MAIN_VIEWS.length) % MAIN_VIEWS.length]);
const toggleHelp = () => { renderHelp(); $("#help").classList.toggle("on"); };
const toggleOpt = (opt) => { const v = !ed.getOption(opt); for (const cm of [ed, fb]) cm.setOption(opt, v); msg(`${opt}: ${v ? "on" : "off"}`); };
// [id, context, i18n description, default keys, run, options: {when, pass}]
const ACTIONS = [
  ["palette", "global", "ka_palette", ["<C-k>", "<C-p>", ":", "<leader><leader>"], () => openPalette()],
  ["save", "global", "ka_save", ["<C-s>", "<D-s>"], ({e}) => {
    const el = e.target;
    if (el.classList?.contains("memedit")) el.closest(".mem").querySelector(".save")?.click();
    else if (el.closest?.("#prEditor")) saveFile();
    else if (el.matches?.("#dossier .asec[data-key] textarea")) el.closest(".asec").querySelector(".edit").click();
    else save().catch(() => {});
  }],
  ["help", "global", "ka_help", ["?", "<leader>sk"], toggleHelp],
  ["help.close", "global", "ka_close", ["<Esc>"], () => $("#help").classList.remove("on"), {when: () => $("#help").classList.contains("on"), always: true}],
  ["view.letters", "global", "ka_v1", ["1"], () => setView("letters")],
  ["view.jobs", "global", "ka_v2", ["2"], () => setView("jobs")],
  ["view.knowledge", "global", "ka_v3", ["3"], () => setView("knowledge")],
  ["view.pipeline", "global", "ka_v4", ["4"], () => setView("pipeline")],
  ["view.profile", "global", "ka_v5", ["5"], () => setView("profile")],
  ["view.settings", "global", "ka_vs", [","], () => openSettings()],
  ["view.next", "global", "ka_vnext", ["gt"], () => cycleView(1)],
  ["view.prev", "global", "ka_vprev", ["gT"], () => cycleView(-1)],
  ["panel.list", "global", "ka_p1", ["<leader>w1", "<leader>e"], () => focusList(), {when: letters}],
  ["panel.editor", "global", "ka_p2", ["<leader>w2"], () => focusEd(), {when: letters}],
  ["panel.feedback", "global", "ka_p3", ["<leader>w3"], () => focusFb(), {when: letters}],
  ["panel.next", "global", "ka_pn", ["<leader>ww"], () => panelJump("next"), {when: letters}],
  ["panel.left", "global", "ka_pl", ["<leader>wh"], () => panelJump("left"), {when: letters}],
  ["panel.down", "global", "ka_pd", ["<leader>wj"], () => panelJump("down"), {when: letters}],
  ["panel.up", "global", "ka_pu", ["<leader>wk"], () => panelJump("up"), {when: letters}],
  ["panel.right", "global", "ka_pr", ["<leader>wl"], () => panelJump("right"), {when: letters}],
  ["win.max", "global", "ka_max", ["<leader>wm", "<leader>uz"], () => toggleMax(activePanel), {when: letters}],
  ["win.hide", "global", "ka_hide", ["<leader>wd"], () => { hidePanel(activePanel); focusList(); }, {when: letters}],
  ["win.reset", "global", "ka_reset", ["<leader>wr"], () => resetLayout()],
  ["ui.wrap", "global", "ka_wrap", ["<leader>uw"], () => toggleOpt("lineWrapping")],
  ["ui.numbers", "global", "ka_numbers", ["<leader>ul"], () => toggleOpt("lineNumbers")],
  ["ui.spell", "global", "ka_spell", ["<leader>us"], () => setSetting({spellcheck: S.spellcheck === false})],
  ["ui.theme", "global", "ka_theme", ["<leader>ub"], () => setSetting({theme: S.theme === "light" ? "dark" : "light"})],
  ["ui.live", "global", "ka_live", ["<leader>um"], () => setLive(!live)],
  ["app.new", "global", "ka_new", ["<leader>fn"], () => { setView("letters"); openNewApp(); }],
  ["app.apply", "global", "ka_apply", ["<leader>aa"], () => applyFeedback(), {when: letters}],
  ["app.diff", "global", "ka_diff", ["<leader>ad"], () => showDiff(), {when: letters}],
  ["app.pin", "global", "ka_pin", ["<leader>bp"], () => fail(togglePin()), {when: letters}],
  ["app.archive", "global", "ka_archive", ["<leader>bd"], () => toggleArchiveLetter(), {when: letters}],
  ["list.next", "list", "ka_next", ["j", "<Down>", "]b", "L"], () => step(1)],
  ["list.prev", "list", "ka_prev", ["k", "<Up>", "[b", "H"], () => step(-1)],
  ["list.first", "list", "ka_first", ["gg"], () => go(0)],
  ["list.last", "list", "ka_last", ["G"], () => go(ordered().length - 1)],
  ["list.edit", "list", "ka_edit", ["i", "l", "<CR>"], () => focusEd()],
  ["list.feedback", "list", "ka_fb", ["c"], () => focusFb()],
  ["list.apply", "list", "ka_apply", ["A"], () => applyFeedback()],
  ["list.diff", "list", "ka_diff", ["d"], () => showDiff()],
  ["list.final", "list", "ka_final", ["F"], () => cur?.status === "open" && finalizeLetter()],
  ["list.sent", "list", "ka_sent", ["S"], () => setStatus("sent")],
  ["list.back", "list", "ka_back", ["O"], () => cur && setStatus(cur.status === "sent" ? "final" : "open")],
  ["list.link", "list", "ka_link", ["o"], () => $("#bLink").click()],
  ["list.preview", "list", "ka_preview", ["p"], () => togglePanel("preview")],
  ["list.live", "list", "ka_live", ["m"], () => setLive(!live)],
  ["list.reload", "list", "ka_reload", ["r"], () => refresh().then(() => msg(t("list_reloaded")))],
  ["list.search", "list", "ka_search", ["/", "<leader>/"], () => openSearch()],
  ["list.max", "list", "ka_max", ["z", "f"], () => toggleMax(activePanel)],
  ["list.versions", "list", "ka_versions", ["v"], () => openVersions()],
  ["list.new", "list", "ka_new", ["n"], () => openNewApp()],
  ["list.pin", "list", "ka_pin", ["P"], () => fail(togglePin())],
  ["editor.help", "editor", "ka_help", ["?"], toggleHelp],
  ["editor.nohl", "editor", "ka_nohl", ["<leader>nh", "<leader>ur", "<Esc>"], ({cm}) => V.handleEx(cm, "nohlsearch"), {pass: true}],
  ["editor.next", "editor", "ka_next", ["]b"], () => step(1), {when: letters}],
  ["editor.prev", "editor", "ka_prev", ["[b"], () => step(-1), {when: letters}],
  ["jobs.search", "jobs", "ka_jsearch", ["/", "<leader>/"], () => { setPane("results"); $("#jText").focus(); $("#jText").select(); }],
  ["pipeline.reload", "pipeline", "ka_preload", ["r"], () => loadPipe()],
  ["pipeline.agenda", "pipeline", "ka_agenda", ["a"], () => { pview = pview === "board" ? "agenda" : "board"; renderPipe(); }],
  ["pipeline.close", "pipeline", "ka_dclose", ["<Esc>"], () => closeMenu() || closeDossier(), {when: () => !!dossier}],
  ["settings.close", "settings", "ka_sclose", ["q", "<Esc>"], () => closeSettings()],
  ["diff.close", "diff", "ka_diffclose", ["<Esc>", "q"], () => $("#diff").classList.remove("on")],
].map(([id, ctx, desc, keys, run, o = {}]) => ({id, ctx, desc, keys, run, ...o}));
const ACTION = Object.fromEntries(ACTIONS.map(a => [a.id, a]));
// LazyVim-like groups for the which-key popup: the key after the leader
const KEY_GROUPS = {u: "kg_u", w: "kg_w", b: "kg_b", a: "kg_a", s: "kg_s", f: "kg_f", n: "kg_n", g: "kg_g"};

// ---------- Notation ----------
const SPECIAL = {Escape: "Esc", Enter: "CR", " ": "Space", Tab: "Tab", Backspace: "BS", Delete: "Del", ArrowUp: "Up", ArrowDown: "Down",
  ArrowLeft: "Left", ArrowRight: "Right", Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown", Insert: "Insert"};
const NAMES = Object.fromEntries([...Object.values(SPECIAL), "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"].map(n => [n.toLowerCase(), n]));
Object.assign(NAMES, {enter: "CR", return: "CR", escape: "Esc", lt: "lt", bslash: "Bslash"});
const MODS = {c: "C", a: "A", m: "A", d: "D", s: "S"};

// "<c-K>" -> "<C-k>"... one canonical spelling per key; null when unknown
function canon(tok) {
  if (tok.length === 1) return tok;
  const m = tok.match(/^<(.+)>$/);
  if (!m) return null;
  if (m[1].toLowerCase() === "leader") return "<leader>";
  const parts = m[1].split("-"), last = parts.pop() || "-";
  const mods = new Set();
  for (const p of parts) { if (!MODS[p.toLowerCase()]) return null; mods.add(MODS[p.toLowerCase()]); }
  let key = last.length === 1 ? last : NAMES[last.toLowerCase()];
  if (!key) return null;
  if (mods.has("S") && key.length === 1) { mods.delete("S"); key = key.toUpperCase(); }
  else if (key.length === 1 && mods.size) key = key === key.toUpperCase() && key !== key.toLowerCase() ? key : key.toLowerCase();
  const pre = ["C", "A", "D", "S"].filter(x => mods.has(x)).map(x => x + "-").join("");
  return !pre && key.length === 1 ? key : `<${pre}${key}>`;
}
const leaderTok = () => S.leader || "<Space>";
// "<leader>wm" -> ["<Space>", "w", "m"]; null when a key is unknown
function parseSeq(str) {
  const toks = String(str).match(/<[^<>\s]+>|\S/g) || [];
  const out = [];
  for (const raw of toks) {
    const c = canon(raw);
    if (!c) return null;
    out.push(c === "<leader>" ? leaderTok() : c);
  }
  return out.length ? out : null;
}
// the key of a keydown event in the same notation, null for a lone modifier
function eventTok(e) {
  if (["Shift", "Control", "Alt", "Meta", "CapsLock", "Dead", "Unidentified", "Process", "AltGraph"].includes(e.key)) return null;
  const mods = (e.ctrlKey ? "C-" : "") + (e.altKey ? "A-" : "") + (e.metaKey ? "D-" : "");
  let key = SPECIAL[e.key] || (/^F\d{1,2}$/.test(e.key) ? e.key : "");
  if (key) return `<${mods}${e.shiftKey && key !== "Space" ? "S-" : ""}${key}>`;
  if (!mods) return e.key.length === 1 ? e.key : null;  // printable as typed: "G", "?", "/"
  // with Ctrl/Alt/Cmd the layout key, not the produced character (Alt on the Mac produces other characters)
  key = /^Key[A-Z]$/.test(e.code) ? e.code[3].toLowerCase() : /^Digit\d$/.test(e.code) ? e.code[5] : e.key.length === 1 ? e.key.toLowerCase() : null;
  if (!key) return null;
  if (e.shiftKey && /^[a-z]$/.test(key)) key = key.toUpperCase();
  return `<${mods}${key}>`;
}
function showKey(tok) {
  const m = tok.match(/^<(.+)>$/);
  if (!m) return tok;
  const parts = m[1].split("-"), key = parts.pop();
  const names = {C: "Ctrl", A: "Alt", D: "Cmd", S: "Shift"}, keys = {CR: "Enter", Space: t("k_space"), Up: "↑", Down: "↓", Left: "←", Right: "→", BS: "⌫", Bslash: "\\", lt: "<"};
  return [...parts.map(p => names[p]), keys[key] || key].join(" ");
}
const showSeq = seq => seq.map(showKey).join(" ");

// ---------- Bindings ----------
const keysOf = a => (S.keys && Array.isArray(S.keys[a.id])) ? S.keys[a.id] : a.keys;
let BINDINGS = [];
function buildBindings() {
  BINDINGS = [];
  for (const a of ACTIONS) for (const k of keysOf(a)) { const seq = parseSeq(k); if (seq) BINDINGS.push({a, seq, text: k}); }
}
const plain = tok => tok.length === 1;  // a printable key without modifier
const modded = tok => /^<[CAD]-/.test(tok);
// does a key work with the current settings? Single letters need Vim mode, the leader key the advanced options
const usable = (first, a) => (S.advanced || first !== leaderTok()) && (S.vim || !plain(first) || first === "?" || a.ctx === "settings");
const usableKeys = a => keysOf(a).filter(k => { const s = parseSeq(k); return !s || usable(s[0], a); });
// which bindings may fire for this event
function eligible(e) {
  if ($("#palette").classList.contains("on")) return {list: []};
  if (!buf.length && ["<CR>", "<Space>"].includes(eventTok(e)) && e.target.closest?.("button, a, summary, [role=button]")) return {list: []};  // these keys press it
  const inField = e.target.matches?.("input, textarea, select") || e.target.isContentEditable && !e.target.closest(".CodeMirror");
  const cmEl = e.target.closest?.(".CodeMirror"), cm = cmEl?.CodeMirror;
  const overlay = [...$$(".overlay.on")].some(o => o.id !== "help" && o.id !== "diff");
  let ctxs, cmOk = false;
  if ($("#diff").classList.contains("on")) ctxs = ["diff"];
  else if (inField || overlay) ctxs = ["global"];
  else if (cm) {
    const st = cm.state.vim, is = st?.inputState;
    cmOk = !!(S.vim && st && !st.insertMode && !st.visualMode && !is?.operator && !is?.motion && !(is?.keyBuffer?.length) && !is?.registerName && !is?.prefixRepeat?.length);
    ctxs = cmOk ? ["editor", "global"] : ["global"];
  } else ctxs = [{letters: "list", jobs: "jobs", pipeline: "pipeline"}[view] || "settings", "global"];
  const leader = leaderTok();
  const list = BINDINGS.filter(b => {
    if (b.a.always) return b.a.when();  // closes the key help from anywhere, also from the editor or a text field
    if (!ctxs.includes(b.a.ctx)) return false;
    const first = b.seq[0];
    if ((inField || overlay || (cm && !cmOk)) && !modded(first)) return false;  // typing stays typing
    if (cm && cmOk && b.a.ctx === "global" && !modded(first) && first !== leader) return false;  // Vim keeps its own keys
    if (!usable(first, b.a)) return false;
    return !b.a.when || b.a.when();
  }).sort((x, y) => !!y.a.always - !!x.a.always || ctxs.indexOf(x.a.ctx) - ctxs.indexOf(y.a.ctx));
  return {list, cm: cmOk ? cm : null};
}

let buf = [], bufCm = null, waitTimer = null, wkTimer = null;
function resetBuf() { buf = []; bufCm = null; clearTimeout(waitTimer); clearTimeout(wkTimer); $("#whichkey").hidden = true; }
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const starts = (a, p) => a.length > p.length && p.every((x, i) => x === a[i]);
function fire(b, e, cm) {
  if (!b.a.pass) { e.preventDefault(); e.stopPropagation(); }
  try { fail(b.a.run({e, cm})); } catch (err) { msg(t("error") + err.message, true); }
}
function replay(cm, toks) { if (cm) for (const k of toks) V.handleKey(cm, k, "user"); }
function onKey(e) {
  const tok = eventTok(e);
  if (!tok) return;
  const {list, cm} = eligible(e);
  if (buf.length && tok === "<Esc>") { e.preventDefault(); e.stopPropagation(); resetBuf(); return; }
  const seq = [...buf, tok];
  const exact = list.filter(b => same(b.seq, seq)), longer = list.filter(b => starts(b.seq, seq));
  if (!exact.length && !longer.length) {
    if (!buf.length) return;
    const old = buf, oldCm = bufCm;
    resetBuf(); replay(oldCm, old);  // an unknown sequence goes back to Vim, as if nothing had happened
    return onKey(e);
  }
  if (exact.length && !longer.length) { resetBuf(); return fire(exact[0], e, cm); }
  e.preventDefault(); e.stopPropagation();
  buf = seq; bufCm = cm; clearTimeout(waitTimer); clearTimeout(wkTimer);
  wkTimer = setTimeout(() => showWhichKey(longer, seq), 350);
  if (exact.length) waitTimer = setTimeout(() => { const ev = e; resetBuf(); fire(exact[0], ev, cm); }, 900);  // like timeoutlen in Vim
}
document.addEventListener("keydown", onKey, true);
document.addEventListener("mousedown", () => buf.length && resetBuf());

// ---------- which-key ----------
const wk = document.createElement("div"); wk.id = "whichkey"; wk.hidden = true; document.body.append(wk);
function showWhichKey(longer, seq) {
  const next = new Map();
  for (const b of longer) {
    const k = b.seq[seq.length], rest = b.seq.length === seq.length + 1;
    const e = next.get(k) || {n: 0, desc: ""};
    e.n++; if (rest) e.desc = t(b.a.desc);
    next.set(k, e);
  }
  const rows = [...next].sort((x, y) => x[0].localeCompare(y[0])).map(([k, v]) => {
    const group = seq.length === 1 && seq[0] === leaderTok() && KEY_GROUPS[k];
    const label = v.desc && v.n === 1 ? v.desc : group ? "+" + t(group) : `+${v.n} ${t("kg_more")}`;
    return `<div><kbd>${esc(showKey(k))}</kbd><span class="${label.startsWith("+") ? "grp" : ""}">${esc(label)}</span></div>`;
  });
  wk.innerHTML = `<b>${esc(showSeq(seq))}</b><div class="wkgrid">${rows.join("")}</div>`;
  wk.hidden = false;
}

// ---------- Help (built from the current bindings) ----------
function renderHelp() {
  const el = $("#hkeys");
  if (!el) return;
  el.innerHTML = KEY_CONTEXTS.map(c => {
    const rows = ACTIONS.filter(a => a.ctx === c && usableKeys(a).length).map(a =>
      `<div>${usableKeys(a).map(k => `<kbd>${esc(parseSeq(k) ? showSeq(parseSeq(k)) : k)}</kbd>`).join("")}<span>${esc(t(a.desc))}</span></div>`).join("");
    return rows ? `<section><h3>${esc(t("kc_" + c))}</h3>${rows}</section>` : "";
  }).join("");
}
// the first key of an action, for the command palette
function keyHint(id) { const k = ACTION[id] && usableKeys(ACTION[id])[0]; const s = k && parseSeq(k); return s ? showSeq(s) : ""; }

// ---------- Settings: Keyboard ----------
function conflicts() {
  const out = {};
  // global keys without leader or modifier do not reach the editor, so they never clash with editor keys
  const vimOwn = (g, o) => g.a.ctx === "global" && o.a.ctx === "editor" && !modded(g.seq[0]) && g.seq[0] !== leaderTok();
  const overlap = (b, o) => b.a.ctx === o.a.ctx || ((b.a.ctx === "global" || o.a.ctx === "global") && !vimOwn(b, o) && !vimOwn(o, b));
  for (const b of BINDINGS) for (const o of BINDINGS) {
    if (b === o || b.a === o.a || !overlap(b, o) || !same(b.seq, o.seq)) continue;
    if (b.a.ctx !== o.a.ctx && (b.a.when || o.a.when)) continue;  // only one of them applies at a time
    (out[b.a.id] ||= new Set()).add(t(o.a.desc));
  }
  return out;
}
function renderKeySettings() {
  const el = $("#keyset");
  if (!el) return;
  const clash = conflicts();
  stopRecording(false);
  el.innerHTML = `<div class="hint">${esc(t("k_hint"))}</div><div class="hint">${esc(t("k_vim_note"))}</div>
    <div class="row"><label>${t("k_leader")}</label><div class="seg pick" id="kLeader" role="group">${[["<Space>", t("k_space")], ["\\", "\\"], [",", ","], [";", ";"]].map(([v, n]) =>
      `<button type="button" data-v="${esc(v)}" class="${leaderTok() === v ? "on" : ""}" aria-pressed="${leaderTok() === v}">${esc(n)}</button>`).join("")}</div></div>` +
    KEY_CONTEXTS.map(c => `<h3 class="grp">${esc(t("kc_" + c))}</h3>` + ACTIONS.filter(a => a.ctx === c).map(a => {
      const val = keysOf(a).join(" "), bad = keysOf(a).filter(k => !parseSeq(k)), cl = clash[a.id];
      return `<div class="row krow" data-id="${a.id}"><label>${esc(t(a.desc))}</label><input class="kin" value="${esc(val)}" spellcheck="false" aria-label="${esc(t(a.desc))}">` +
        `<button type="button" class="krec" title="${esc(t("k_record_hint"))}">${t("k_record")}</button>` +
        `<button type="button" class="kdef" ${val === a.keys.join(" ") ? "disabled" : ""}>${t("k_reset")}</button>` +
        (bad.length ? `<span class="err">${t("k_bad")}: ${esc(bad.join(" "))}</span>` : cl ? `<span class="warn">${t("k_conflict")}: ${esc([...cl].join(", "))}</span>` : "") + `</div>`;
    }).join("")).join("") +
    `<div class="row"><button type="button" class="primary" id="kSave">${t("k_save")}</button><button type="button" id="kResetAll">${t("k_reset_all")}</button><span id="kmsg" class="hint"></span></div>
    <details><summary>${t("k_json")}</summary><textarea id="kJson" rows="8" spellcheck="false">${esc(JSON.stringify(overrides(), null, 2))}</textarea>
    <div class="row"><button type="button" id="kJsonApply">${t("k_json_apply")}</button></div></details>`;
  for (const r of el.querySelectorAll(".krow")) {
    r.querySelector(".kdef").onclick = () => { r.querySelector(".kin").value = ACTION[r.dataset.id].keys.join(" "); };
    r.querySelector(".krec").onclick = e => recording?.btn === e.currentTarget ? stopRecording(false) : startRecording(r.querySelector(".kin"), e.currentTarget);
  }
  $("#kSave").onclick = () => storeKeys(collectKeys(), segVal($("#kLeader")));
  $("#kResetAll").onclick = () => storeKeys({}, "<Space>");
  $("#kJsonApply").onclick = () => {
    try { const o = JSON.parse($("#kJson").value || "{}"); if (typeof o !== "object" || Array.isArray(o)) throw new Error("{}"); storeKeys(o, segVal($("#kLeader"))); }
    catch (err) { $("#kmsg").textContent = t("error") + err.message; }
  };
}
// ---------- Recording a binding by pressing the keys ----------
// While recording, every keydown is caught before the shortcuts (window, capture phase) and written in the notation
// above; a pause of one second ends the sequence. Esc before the first key, or a second click, cancels.
let recording = null;  // {input, btn, old, toks, timer}
function startRecording(input, btn) {
  stopRecording(false);
  recording = {input, btn, old: input.value, toks: [], timer: null};
  btn.textContent = t("k_recording"); btn.classList.add("on"); input.value = "";
}
function stopRecording(keep) {
  const r = recording;
  if (!r) return;
  recording = null; clearTimeout(r.timer);
  r.btn.textContent = t("k_record"); r.btn.classList.remove("on");
  if (!keep || !r.toks.length) r.input.value = r.old;
}
// one pressed key as it is written in a binding: the leader as <leader>, "<" as <lt> so the parser does not read a tag
const recTok = (tok, first) => first && tok === leaderTok() ? "<leader>" : tok === "<" ? "<lt>" : tok;
window.addEventListener("keydown", e => {
  if (!recording) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const tok = eventTok(e);
  if (!tok) return;  // a lone Shift, Ctrl, ...: wait for the key
  if (tok === "<Esc>" && !recording.toks.length) return stopRecording(false);
  recording.toks.push(recTok(tok, !recording.toks.length));
  recording.input.value = recording.toks.join("");
  clearTimeout(recording.timer);
  recording.timer = setTimeout(() => stopRecording(true), 1000);
}, true);
// a click elsewhere ends the recording, so the keys never stay caught
window.addEventListener("mousedown", e => recording && !recording.btn.contains(e.target) && stopRecording(true), true);

function overrides() {
  const o = {};
  for (const a of ACTIONS) if (S.keys && Array.isArray(S.keys[a.id]) && S.keys[a.id].join(" ") !== a.keys.join(" ")) o[a.id] = S.keys[a.id];
  return o;
}
function collectKeys() {
  const o = {};
  for (const r of $$("#keyset .krow")) {
    const a = ACTION[r.dataset.id], v = r.querySelector(".kin").value.trim().split(/\s+/).filter(Boolean);
    if (v.join(" ") !== a.keys.join(" ")) o[a.id] = v;
  }
  return o;
}
async function storeKeys(keys, leader) {
  const clean = Object.fromEntries(Object.entries(keys).filter(([id, v]) => ACTION[id] && Array.isArray(v)).map(([id, v]) => [id, v.map(String)]));
  if (await setSetting({keys: clean, leader})) { applyKeys(); $("#kmsg").textContent = t("k_saved"); }
}
function applyKeys() { buildBindings(); renderHelp(); renderKeySettings(); }

$("#bHelp").onclick = toggleHelp;
for (const b of $$('#snav button[data-sec="keys"]')) b.addEventListener("click", renderKeySettings);
applyKeys();
