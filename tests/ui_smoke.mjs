// Browser test: node tests/ui_smoke.mjs <port> <chromium>
// Starts a headless Chromium with a temporary profile, opens every view in both languages and checks that no
// script error happens, that the CSP holds, that HTML from a job search file is not executed and that the
// new dialogs open. Exit code 1 on any failure.
import {spawn} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const [port, chromium] = process.argv.slice(2);
const base = `http://127.0.0.1:${port}`;
const profile = mkdtempSync(join(tmpdir(), "bb-chrome-"));
const debugPort = 9400 + Math.floor(Math.random() * 400);
const browser = spawn(chromium, ["--headless=new", `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, "--no-first-run",
  ...(process.env.CI ? ["--no-sandbox"] : []), "about:blank"], {stdio: "ignore"});  // CI runners (Ubuntu 24.04) block the sandbox
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, detail = "") => { if (typeof ok === "string" && ok.startsWith("EXC ")) [ok, detail] = [false, ok];  // a script error is text, not a pass
  console.log((ok ? "  ok   " : "  FAIL ") + name + (ok ? "" : ": " + detail)); if (!ok) failed++; };

try {
  let tab;
  for (let i = 0; i < 120 && !tab; i++) { await sleep(250); tab = await fetch(`http://127.0.0.1:${debugPort}/json/new?${base}/`, {method: "PUT"}).then(r => r.json()).catch(() => null); }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d.result); delete pend[d.id]; }
    if (d.method === "Page.javascriptDialogOpening") ws.send(JSON.stringify({id: ++id, method: "Page.handleJavaScriptDialog", params: {accept: true}}));
    if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    // Some Chrome versions report the inline handler of the deliberate XSS probe below while DOMPurify parses it
    // (and block it); the probe itself checks that nothing ran, so a report from inside DOMPurify is not an error.
    const fromPurify = d.params?.entry?.stackTrace?.callFrames?.[0]?.url?.endsWith("/vendor/purify.min.js");
    if (d.method === "Log.entryAdded" && /Content Security Policy|Refused/.test(d.params.entry.text) && !fromPurify) errs.push("CSP: " + d.params.entry.text.slice(0, 90) +
      ` [${d.params.entry.url || ""}:${d.params.entry.lineNumber ?? ""} ${(d.params.entry.stackTrace?.callFrames || []).slice(0, 4).map(f => `${f.functionName}@${f.url.split("/").pop()}:${f.lineNumber}`).join(" < ")}]`); };
  await new Promise(r => ws.onopen = r);
  const send = (method, params = {}) => new Promise(r => { pend[++id] = r; ws.send(JSON.stringify({id, method, params})); });
  const ev = async e => { const r = await send("Runtime.evaluate", {expression: e, awaitPromise: true, returnByValue: true}); return r.exceptionDetails ? "EXC " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) : r.result.value; };
  await send("Runtime.enable"); await send("Log.enable");
  for (const lang of ["de", "en"]) {
    await ev(`fetch("/api/settings", {method: "POST", headers: {"X-Bewerben": "1", "Content-Type": "application/json"}, body: JSON.stringify({lang: "${lang}"})})`);
    await send("Page.reload"); await sleep(500);
    for (let i = 0; i < 40 && !(await ev(`typeof items !== "undefined" && items.length > 0`)); i++) await sleep(250);
    for (const v of ["letters", "pipeline", "jobs", "profile", "knowledge", "settings"]) { await ev(`setView("${v}")`); await sleep(700); }
    await ev(`setView("jobs")`);
    for (let i = 0; i < 40 && !(await ev(`document.querySelectorAll("#jcards .card").length`)); i++) await sleep(250);  // slow CI runners
    check(`${lang}: job cards rendered`, await ev(`document.querySelectorAll("#jcards .card").length`) > 0);
    for (const p of ["details", "documents", "text", "templates"]) { await ev(`setView("profile"); profileSection("${p}")`); await sleep(500); }
    await ev(`setView("pipeline")`); await sleep(400);
    check(`${lang}: next view is the start`, await ev(`pview === "next" && !document.querySelector("#pnext").hidden && document.querySelector("#pnext").innerHTML.length > 0`));
    for (const pv of ["board", "agenda", "stats", "next"]) { await ev(`pview = "${pv}"; renderPipe()`); await sleep(200); }
    await ev(`setView("letters")`); await sleep(300);
    await ev(`openNewApp()`); check(`${lang}: new application dialog`, await ev(`document.querySelector("#newapp").classList.contains("on")`)); await ev(`document.querySelector("#newapp").classList.remove("on")`);
    await ev(`open(items[0].path).then(openVersions)`); await sleep(600);
    check(`${lang}: versions dialog`, await ev(`document.querySelector("#versions").classList.contains("on")`)); await ev(`document.querySelector("#versions").classList.remove("on")`);
    check(`${lang}: spell check on`, await ev(`ed.getInputField().getAttribute("spellcheck")`) === "true");
    check(`${lang}: rule check chips`, await ev(`document.querySelectorAll("#rules .chip").length`) > 0);
    check(`${lang}: requirement chips from the mapping`, await ev(`[...document.querySelectorAll("#reqs .chip")].some(c => c.textContent.includes("C#"))`), await ev(`document.querySelector("#reqs").textContent`));
    check(`${lang}: suggestions fold and unfold`, await ev(`(() => { const tg = () => document.querySelector("#reqs .rqtoggle"); tg().click();
      const hidden = getComputedStyle(document.querySelector("#reqs .chip")).display === "none"; tg().click();
      return hidden && getComputedStyle(document.querySelector("#reqs .chip")).display !== "none"; })()`));
  }
  const links = readFileSync(new URL("links.json", import.meta.url), "utf8"), wrong = await ev(`JSON.stringify(${links}.filter(([u, want]) => normUrl(u) !== want).map(([u]) => [u, normUrl(u)]))`);
  check("links are compared as in job_history.py", wrong === "[]", wrong);
  check("markdown is sanitized", await ev(`md('<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>ok')`) === '<p><img src="x">ok</p>\n');
  // Vim must still work with the contenteditable input (needed for the spell check)
  const key = async (k, code, text) => { await send("Input.dispatchKeyEvent", {type: "keyDown", key: k, code, text, windowsVirtualKeyCode: k.length === 1 ? k.toUpperCase().charCodeAt(0) : 27});
    await send("Input.dispatchKeyEvent", {type: "keyUp", key: k, code, windowsVirtualKeyCode: k.length === 1 ? k.toUpperCase().charCodeAt(0) : 27}); };
  await ev(`setView("letters"); S.vim = true; ed.setOption("keyMap", "vim"); ed.setOption("readOnly", false); ed.focus(); ed.setCursor(0, 0)`); await sleep(200);
  await key("i", "KeyI", "i"); await key("Z", "KeyZ", "Z"); await key("Escape", "Escape"); await sleep(200);
  check("vim insert works in the editor", await ev(`ed.getLine(0).startsWith("Z") && !ed.state.vim.insertMode`), await ev(`ed.getLine(0).slice(0, 30)`));
  await ev(`ed.undo(); dirtyEd = false`);
  // keys.js: notation, sequences, leader, which-key, rebinding (only the demo folder's settings change)
  check("key notation", await ev(`JSON.stringify([parseSeq("<leader>wm"), parseSeq("<c-K> gg"), parseSeq("<C-S-k>"), parseSeq("<nope>")])`) ===
    JSON.stringify([["<Space>", "w", "m"], ["<C-K>", "g", "g"], ["<C-K>"], null]));
  check("default keys without conflicts", await ev(`JSON.stringify(Object.keys(conflicts()))`) === "[]", await ev(`JSON.stringify(Object.fromEntries(Object.entries(conflicts()).map(([k, v]) => [k, [...v]])))`));
  const tap = async (k, code, text) => { await key(k, code, text); await sleep(80); };
  await ev(`focusList(); go(2)`); await sleep(200);
  await tap("j", "KeyJ", "j");
  check("j moves down in the list", await ev("sel") === 3, await ev("sel"));
  await tap("g", "KeyG", "g"); await tap("g", "KeyG", "g");
  check("gg goes to the first application", await ev("sel") === 0, await ev("sel"));
  await send("Input.dispatchKeyEvent", {type: "keyDown", key: " ", code: "Space", text: " ", windowsVirtualKeyCode: 32}); await sleep(80);
  await tap("u", "KeyU", "u"); await sleep(500);
  check("which-key shows the toggles after <leader>u", await ev(`!$("#whichkey").hidden`), await ev(`$("#whichkey").textContent`));
  await tap("Escape", "Escape");
  check("Esc ends a started sequence", await ev(`$("#whichkey").hidden && buf.length === 0`));
  await ev(`setSetting({keys: {"list.next": ["J"]}})`); await sleep(300);
  await ev(`focusList(); go(0)`); await tap("j", "KeyJ", "j"); const afterJ = await ev("sel");
  await tap("J", "KeyJ", "J");
  check("rebound key works, the old one is free", afterJ === 0 && await ev("sel") === 1, `${afterJ} ${await ev("sel")}`);
  await ev(`setView("settings"); showSec("keys"); renderKeySettings()`); await sleep(200);
  check("keyboard settings list the actions", await ev(`$$("#keyset .krow").length`) > 40 && await ev(`$('#keyset .krow[data-id="list.next"] .kin').value`) === "J");
  await ev(`$('#keyset .krow[data-id="list.next"] .krec').click()`);
  await tap("g", "KeyG", "g"); await tap("g", "KeyG", "g"); await sleep(1200);
  const recorded = await ev(`$('#keyset .krow[data-id="list.next"] .kin').value`);
  await ev(`$('#keyset .krow[data-id="list.prev"] .krec').click()`); await tap("Escape", "Escape");
  check("recording a binding by pressing the keys, Esc cancels", recorded === "gg" && await ev(`$('#keyset .krow[data-id="list.prev"] .kin').value`) === "k <Up> [b H"
    && await ev(`!recording`), `${recorded} ${await ev(`$('#keyset .krow[data-id="list.prev"] .kin').value`)}`);
  await ev(`setSetting({keys: {}}); setView("letters")`); await sleep(300);
  await ev(`ed.focus(); ed.setCursor(0, 0)`); await tap("?", "Slash", "?"); await sleep(150);
  check("? in the editor opens the key help", await ev(`$("#help").classList.contains("on") && $("#hkeys").textContent.length > 100`));
  await tap("Escape", "Escape");
  check("Esc closes the key help from the editor", await ev(`!$("#help").classList.contains("on")`));
  await ev(`focusList(); toggleHelp()`); await tap("Escape", "Escape");
  check("Esc closes the key help from the list", await ev(`!$("#help").classList.contains("on")`));
  await ev(`setSetting({font_mono: "Fira Code"})`); await sleep(300);
  check("chosen editor font comes first, theme font stays as fallback", await ev(`getComputedStyle(document.documentElement).getPropertyValue("--mono").trim().startsWith('"Fira Code", "JetBrains Mono"')`), await ev(`getComputedStyle(document.documentElement).getPropertyValue("--mono")`));
  check("font names with CSS are refused", await ev(`fetch("/api/settings", {method: "POST", headers: {"X-Bewerben": "1", "Content-Type": "application/json"}, body: JSON.stringify({font_ui: "x;}body{"})}).then(r => r.status)`) === 400);
  await ev(`setSetting({font_mono: ""})`); await sleep(300);
  await ev(`setView("settings"); showSec("look"); $("#sFontMono").value = "Pix"; $("#sFontMono").parentElement.querySelector(".fdrop").click()`); await sleep(100);
  check("the font arrow lists every font, not only matches", await ev(`$("#sFontMono").parentElement.querySelectorAll(".flist button").length`) === 7);
  await ev(`$("#sFontMono").parentElement.querySelector(".fdrop").click(); S.font_system = true; sysFonts = ["Zeta Sans", "Alpha Mono"]`);
  await ev(`$("#sFontMono").parentElement.querySelector(".fdrop").click()`); await sleep(100);
  check("system fonts come after a heading below the built-in ones", await ev(`[...$("#sFontMono").parentElement.querySelectorAll(".flist .fhead, .flist button")].map(b => b.dataset.v ?? "|").join(",")`) ===
    ",|,Inter,JetBrains Mono,Pacifico,Pixelify Sans,Quicksand,Source Serif 4,|,Zeta Sans,Alpha Mono", await ev(`$("#sFontMono").parentElement.querySelector(".flist").textContent`));
  await ev(`S.font_system = false; sysFonts = null`);
  // progress: rows, month sheet, dossier with phase steps, menus and the by-hand form
  check("test application with a date", await ev(`(async () => { const path = items[0].path, d = new Date(); d.setDate(d.getDate() + 3);
    const date = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-");
    await postJson("/api/letter", {path, status: "sent"}); await postJson("/api/letter", {path, phase: "interview"});
    const log = await api("/api/log?path=" + encodeURIComponent(path));
    await postJson("/api/log", {...log, path, events: [...log.events, {date, time: "14:00", type: "appointment", title: "Talk", text: ""}]});
    setView("pipeline"); await loadPipe(); pview = "agenda"; renderPipe(); return allDates().some(e => e.date === date); })()`)); await sleep(200);
  check("the month sheet marks the days with dates", await ev(`(() => { const d = document.querySelector("#agCal [data-day]"); if (!d) return false; d.click(); return document.querySelectorAll(".prow.hit").length > 0 && document.querySelector(".prow.hit").dataset.date === d.dataset.day; })()`));
  await ev(`document.querySelector('#agCal [data-step="1"]').click()`);
  check("the month sheet turns the page", await ev(`calMonth !== allDates().find(e => e.date >= todayIso()).date.slice(0, 7) && document.activeElement.dataset.step === "1"`));
  await ev(`(async () => { pview = "board"; renderPipe(); const c = document.querySelector('.bcol[data-phase="interview"] .bcard'); c.focus(); c.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true})); })()`); await sleep(500);
  check("Enter on a card opens the dossier with its phase", await ev(`dossier?.item.phase === "interview" && document.querySelector("#aPhase .on").dataset.ph === "interview" && document.querySelectorAll("#aPhase .done").length === 2`));
  await ev(`document.querySelector("#dossier .menubtn").click()`);
  check("the dossier menu opens", await ev(`getComputedStyle(document.querySelector("#dossier .menulist")).display`) === "flex");
  await tap("Escape", "Escape"); check("Escape closes the menu, not the dossier", await ev(`!document.querySelector("#pipe .menu.open") && !!dossier`));
  await ev(`document.querySelector('#aPhase [data-ph="offer"]').click()`); await sleep(900);
  check("a click on a step sets the phase", await ev(`pitems.find(i => i.path === dossier.path).phase === "offer" && document.querySelector("#aPhase .on").dataset.ph === "offer"`));
  await ev(`document.querySelector('#aPhase [data-ph="interview"]').click()`); await sleep(900);
  await ev(`importEml(new File([Uint8Array.from("From: a@b.ch\\nSubject: x\\nContent-Type: text/plain; charset=iso-8859-1\\nContent-Transfer-Encoding: 8bit\\n\\nZ\u00fcrich", c => c.charCodeAt(0))], "l1.eml"))`); await sleep(400);
  check("a mail file in ISO-8859-1 keeps its umlauts", await ev(`document.querySelector("#aForm").text.value.endsWith("Z\u00fcrich")`), await ev(`document.querySelector("#aForm").text.value`));
  await ev(`importEml(new File(["From: a@b.ch\\nTo: c@d.ch\\nSubject: Hallo\\nDate: Mon, 01 Jun 2026 10:00:00 +0200\\n\\nText"], "x.eml"))`); await sleep(400);
  check("a mail file fills the by-hand form", await ev(`(() => { const f = new FormData(document.querySelector("#aForm")); return f.get("title") === "Hallo" && f.get("type") === "mail_in" && f.get("date") === "2026-06-01"; })()`), await ev(`JSON.stringify([...new FormData(document.querySelector("#aForm"))])`));
  await ev(`(document.querySelector('#aForm [value="deadline"]').click(), document.querySelector("#aForm").requestSubmit())`); await sleep(600);
  check("the chosen type is saved and shown in the log", await ev(`dossier.d.events.some(e => e.type === "deadline" && e.title === "Hallo") && !!document.querySelector(".evs li.t-deadline")`));
  await ev(`setSource("tb"); closeDossier()`);
  // progress count without the closed ones; wage range in the search settings
  check("rejected applications do not count as in progress", await ev(`(() => { const p = pitems; setView("pipeline"); pitems = [{...p[0], phase: "rejected"}, p[0], {...p[0], phase: "rejected"}]; pview = "next"; renderPipe(); const n = document.querySelector("#pCount").textContent; pitems = p; renderPipe(); return n.startsWith("1 "); })()`));
  await ev(`setView("jobs"); setPane("config")`); await sleep(500);
  check("wage range is read and written", await ev(`(async () => { const w = document.querySelector("#jWage"); if (w.checked) return "on by default"; w.click();
    const [lo, hi] = document.querySelectorAll(".needs-wage input[type=range]"); lo.value = 90000; lo.dispatchEvent(new Event("input", {bubbles: true})); hi.value = 130000; hi.dispatchEvent(new Event("input", {bubbles: true}));
    const r = await postJson("/api/search/config", collectConfig()); jcfg = r; renderConfig(); const ok = r.wage === true && r.wage_min === 90000 && r.wage_max === 130000 && document.querySelector("#jWageMax").value === "130000";
    jcfg = await postJson("/api/search/config", {wage: false, wage_min: 80000, wage_max: 250000}); renderConfig(); return ok; })()`) === true);
  check("mail app menu lists programs and mail sites", await ev(`(() => { const o = [...document.querySelectorAll("#sMail option")].map(x => x.value); return o.length === 10 && o[0] === "auto" && document.querySelector("#sMail").value === S.mail_app; })()`));
  check("restart button only with advanced options", await ev(`(() => { const c = document.documentElement.classList, had = c.contains("adv"), shown = on => { c.toggle("adv", on); return getComputedStyle(document.querySelector("#bRestart").parentElement).display !== "none"; }; const r = shown(true) && !shown(false); c.toggle("adv", had); return r; })()`));
  // AI cards: steps and key field, and only a working AI takes over the tasks (the test call is faked)
  const before = await ev(`JSON.stringify(S.tasks)`);
  await ev(`(async () => { setView("settings"); showSec("ai"); window._fetch = fetch; window._ok = false; localStorage.removeItem("rv-ai-ok");
    window.fetch = (u, o) => String(u).endsWith("/api/providers/test") ? Promise.resolve(Response.json(_ok ? {ok: true, text: "OK", ms: 1} : {ok: false, text: "HTTP 401: bad key"})) : _fetch(u, o);
    document.querySelector('#aiCards [data-card="chatgpt"]').click(); })()`); await sleep(200);
  check("AI card shows steps with the key page", await ev(`document.querySelectorAll("#aiCards button").length === 5 && document.querySelectorAll("#aiSetup li").length === 4 && !!document.querySelector('#aiSetup a[href="https://platform.openai.com/api-keys"]') && !document.querySelector("#aiSetup").textContent.includes("{")`));
  await ev(`connectAi("chatgpt")`); check("AI card asks for the key", await ev(`document.querySelector("#aiMsg").textContent === t("ai_need_key")`));
  await ev(`(document.querySelector("#aiKey").value = "sk-test-123456", connectAi("chatgpt"))`);
  check("a refused key is explained and changes no task", await ev(`document.querySelector("#aiMsg").textContent.startsWith(t("ai_e_key")) && JSON.stringify(S.tasks)`) === before);
  await ev(`(_ok = true, connectAi("chatgpt"))`);
  check("a working AI takes over the tasks", await ev(`S.tasks.feedback === "easy-chatgpt" && S.tasks.draft === "easy-chatgpt" && S.tasks.facts === ${JSON.stringify(JSON.parse(before).facts)} && !!localStorage.getItem("rv-ai-ok") && !!document.querySelector("#aiCards em")`), await ev(`JSON.stringify(S.tasks)`));
  await ev(`(async () => { window.fetch = _fetch; await setSetting({tasks: ${before}}); S = await postJson("/api/providers", {delete: "easy-chatgpt"}); applySettings(); })()`);
  // simple mode: technical options hidden, no key hints that do not work, the search still finds and opens everything
  const shown = s => ev(`getComputedStyle(document.querySelector(${JSON.stringify(s)})).display !== "none"`);
  await ev(`setSetting({vim: false, advanced: false})`); await sleep(300);
  check("simple mode hides the technical options", !(await shown('#snav [data-sec="keys"]')) && !(await shown("#bRaw")) && !(await shown("#rVim")) && !(await shown("#mode")) && await shown("#snav [data-sec=general]"));
  check("simple mode names only keys that work", await ev(`!$("#hkeys").textContent.includes("Space") && !$("#bFinal").title && keyHint("list.final") === "" && keyHint("palette") !== ""`), await ev(`$("#hkeys").textContent.slice(0, 300)`));
  await ev(`setView("letters"); focusList()`);
  await send("Input.dispatchKeyEvent", {type: "keyDown", key: " ", code: "Space", text: " ", windowsVirtualKeyCode: 32}); await sleep(80);
  check("Space is no leader key in simple mode", await ev("buf.length") === 0);
  await ev(`ed.setOption("readOnly", false); ed.focus(); ed.setCursor(0, 0)`); await tap("j", "KeyJ", "j");
  check("typing without Vim writes text", await ev(`ed.getLine(0).startsWith("j")`), await ev(`ed.getLine(0).slice(0, 30)`));
  await ev(`ed.undo(); dirtyEd = false; openPalette(); $("#palIn").value = "vim"; $("#palIn").oninput(); runPalette(palItems.findIndex(i => i.g === t("settings") && /vim/i.test(i.label) && !/normal/i.test(i.label)))`); await sleep(700);
  check("the search finds a hidden setting and shows it", await ev(`S.advanced && view === "settings" && document.activeElement.id === "sVim"`), await ev(`[S.advanced, view, document.activeElement.id].join()`));
  await ev(`setSetting({vim: true}).then(() => setSetting({advanced: false}))`); await sleep(300);
  check("the Vim switch stays in sight while Vim is on", await shown("#rVim"));
  await ev(`setSetting({vim: true, advanced: true}).then(() => { setView("settings"); showSec("look"); })`); await sleep(300);
  await ev(`$("#sFontMono").parentElement.querySelector(".fdrop").click(); $("#sFontMono").value = ""; $("#sFontMono").focus()`);
  await tap("q", "KeyQ", "q");
  check("typing completes the best font inline", await ev(`$("#sFontMono").value === "Quicksand" && $("#sFontMono").selectionStart === 1`), await ev(`$("#sFontMono").value`));
  await ev(`$("#sFontMono").value = ""; $("#sFontMono").blur(); setView("letters")`); await sleep(300);
  await ev(`focusList()`);
  for (const [k, c] of [[" ", "Space"], ["w", "KeyW"], ["w", "KeyW"]]) await send("Input.dispatchKeyEvent", {type: "keyDown", key: k, code: c, text: k, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0)});
  await sleep(150);
  check("<leader>ww goes to the next panel", await ev("activePanel") !== "list", await ev("activePanel"));
  await ev(`focusEd(); toggleMax("editor"); toggleMax("editor")`); await sleep(150);
  check("the editor keeps the focus after maximize and restore", await ev(`ed.hasFocus() && activePanel === "editor"`));
  // without LibreOffice "Create PDF" explains the installation, and a second look finds it
  await ev(`(async () => { window._fetch = fetch; window._so = false; window._fin = 0;
    window.fetch = async (u, o) => { const p = String(u); if (p.endsWith("/api/finalize")) { _fin++; return Response.json({ok: true}); }
      const r = await _fetch(u, o); if (!p.endsWith("/api/settings")) return r; const s = await r.json(); return Response.json({...s, tools: {...s.tools, soffice: _so}}); };
    setView("letters"); await open(items[0].path); S.tools = {...S.tools, soffice: false}; await finalizeLetter(items[0]); })()`);
  const libre = `document.querySelector("#libre").classList.contains("on")`;
  check("missing LibreOffice is explained", await ev(`${libre} && _fin === 0 && document.querySelectorAll("#libre li").length === 3`));
  await ev(`document.querySelector("#bLoCheck").click()`); await sleep(300);
  check("still missing is said", await ev(`${libre} && !!document.querySelector("#loMsg").textContent`));
  await ev(`_so = true; document.querySelector("#bLoCheck").click()`); await sleep(500);
  check("goes on with the letter once LibreOffice is there", await ev(`!${libre} && _fin === 1`), await ev(`_fin`));
  check("the install button hides once LibreOffice is there", await ev(`getComputedStyle(document.querySelector("#rLo")).display`) === "none");
  await ev(`window.fetch = _fetch`);
  check("the old names still find the views", await ev(`(() => { openPalette(); const i = document.querySelector("#palette input"); i.value = "pipeline"; i.dispatchEvent(new Event("input")); const r = document.querySelector("#palette").textContent.includes(t("tab_pipe")); document.querySelector("#palette").classList.remove("on"); return r; })()`));
  // Profile: the new controls, saved through the real server
  await ev(`setView("profile"); profileSection("details")`); await sleep(900);
  check("profile form starts unchanged", await ev(`profLoaded && !formDirty() && document.querySelector("#bPrFormUndo").hidden`));
  await ev(`document.querySelector("#bRuleAdd").click()`); await send("Input.insertText", {text: "Rule one"}); await tap("Enter", "Enter", "\r"); await send("Input.insertText", {text: "Rule two"});
  await ev(`document.querySelector("#prCharsIn").focus()`); await send("Input.insertText", {text: " ; "}); await tap("Enter", "Enter", "\r"); await sleep(100);
  check("a change shows as not saved", await ev(`formDirty() && !document.querySelector("#bPrFormUndo").hidden && !!document.querySelector("#prFormState").textContent`));
  await ev(`setView("letters"); setView("profile")`); await sleep(300);
  check("unsaved details survive leaving the page", await ev(`formBody().rules.includes("Rule two")`));
  await ev(`(() => { const i = document.querySelector("#pf_dn_cv"); i.value = "CV_"; i.dispatchEvent(new Event("input", {bubbles: true})); })()`); await sleep(50);
  const noCompany = await ev(`document.querySelector("#p_dn_cv").classList.contains("err")`);
  await ev(`(() => { const i = document.querySelector("#pf_dn_cv"); i.setSelectionRange(3, 3); i.parentElement.querySelector('[data-ph="{company}"]').click(); })()`); await sleep(50);
  check("file name: missing company is shown, the button inserts it", noCompany && await ev(`document.querySelector("#pf_dn_cv").value === "CV_{company}" && !document.querySelector("#p_dn_cv").classList.contains("err")`));
  await ev(`document.querySelector("#bPrForm").click()`); await sleep(900);
  const savedProfile = JSON.parse(await ev(`api("/api/profile").then(d => JSON.stringify(d.profile))`));
  check("details are saved, forbidden characters keep their spaces", savedProfile.rules.slice(-2).join() === "Rule one,Rule two" && savedProfile.rule_check.chars.includes(" ; ") && savedProfile.file_names.cv === "CV_{company}" && !(await ev(`formDirty()`)), JSON.stringify([savedProfile.rules, savedProfile.rule_check, savedProfile.file_names]));
  await ev(`profileSection("text"); document.querySelector('#prFileSeg [data-v="style"]').click()`); await sleep(600);
  check("the text buttons switch the file", await ev(`prFile === "style" && segVal(document.querySelector("#prFileSeg")) === "style"`));
  await ev(`document.documentElement.classList.remove("noanim"); setView("letters")`); await sleep(700);
  // counts fades of the tab's own background after the glide; reading its colour here would itself prevent the blink
  const blink = await ev(`(async () => { const b = document.querySelector('#rail [data-view="jobs"]'); let glided = false, fades = 0;
    b.addEventListener("transitionrun", e => { if (e.target === b && e.propertyName === "background-color" && glided && !document.querySelector("#rail .glide")) fades++; });
    b.click(); for (const end = performance.now() + 1500; performance.now() < end;) { await new Promise(requestAnimationFrame); glided ||= !!document.querySelector("#rail .glide"); }
    return !glided ? "no glide" : fades ? fades + " fades" : "steady"; })()`);
  check("the sliding highlight ends without a blink", blink === "steady", blink);
  check("HTML from a job search file is not executed", await ev(`window.__xss === undefined`) === true);
  // Unsaved work: a slow, failing or conflicting server must not cost anything that was typed
  await send("Page.enable");
  await ev(`(() => { window._fetch = fetch; window._hold = null; window._calls = [];
    window.nap = ms => new Promise(r => setTimeout(r, ms));
    window.fetch = async (u, o) => { u = String(u); if (o?.method === "POST") _calls.push(u); const h = _hold && await _hold(u, o); return h || _fetch(u, o); };
    window.bad = (status = 500) => Response.json({error: "test"}, {status});
    window.toasts = () => [...document.querySelectorAll("#toasts .toast")].map(d => d.textContent).join(" | ");
    window.noToasts = () => { document.querySelector("#toasts").innerHTML = ""; };
    window.press = (el, k, o = {}) => el.dispatchEvent(new KeyboardEvent("keydown", {key: k, bubbles: true, cancelable: true, ...o})); })()`);
  await ev(`setView("letters"); ed.setOption("readOnly", false); open(items[0].path)`); await sleep(500);
  const typedOn = JSON.parse(await ev(`(async () => { noToasts(); const at = {line: ed.lastLine(), ch: 0};
    _hold = async (u, o) => { if (o?.method === "POST" && u.endsWith("/api/letter")) { const r = await _fetch(u, o); await nap(300); return r; } };
    ed.replaceRange("AAA ", at); const first = save(); await nap(60); ed.replaceRange("BBB ", at); const kept = save(); await first; await kept; await nap(50);
    _hold = null; const d = await api("/api/letter?path=" + encodeURIComponent(cur.path));
    return JSON.stringify([d.content.includes("BBB AAA "), dirtyEd, toasts()]); })().catch(e => JSON.stringify([false, String(e), ""]))`));
  check("text typed during a save is saved by the next one, no false conflict", typedOn[0] && !typedOn[1] && !/geändert|changed/i.test(typedOn[2]), typedOn.join());
  check("typing during a save stays unsaved", await ev(`(async () => { _hold = async (u, o) => { if (o?.method === "POST") await nap(200); };
    ed.replaceRange("CCC ", {line: ed.lastLine(), ch: 0}); const p = save(); await nap(50); ed.replaceRange("DDD ", {line: ed.lastLine(), ch: 0}); await p; _hold = null; const was = dirtyEd; await save(); return was && !dirtyEd; })()`));
  check("a late answer does not replace the letter chosen after it", await ev(`(async () => { const [a, b] = [items[1].path, items[2].path];
    _hold = async u => { if (u.includes("/api/letter?path=" + encodeURIComponent(a))) await nap(350); };
    const p = open(a).catch(() => {}); await nap(30); await open(b); await p; await nap(400); _hold = null; return cur.path === b; })()`), await ev(`cur.path`));
  check("a letter that is not in the list yet opens and can be saved", await ev(`(async () => { const path = items[1].path; await open(items[0].path); items = items.filter(i => i.path !== path);
    await open(path); ed.replaceRange(" ", {line: ed.lastLine(), ch: 0}); await save(); return cur?.path === path && !dirtyEd; })()`));
  await ev(`_hold = null; refresh().then(() => open(items[0].path))`); await sleep(300);
  const conflict = await ev(`(async () => { noToasts(); const path = cur.path, d = await api("/api/letter?path=" + encodeURIComponent(path));
    await postJson("/api/letter", {path, content: d.content + "\\nfrom outside", mtime: d.mtime}); ed.replaceRange("mine", {line: 0, ch: 0}); await save().catch(() => {});
    const n = document.querySelectorAll("#toasts .toast-act").length, kept = ed.getValue().startsWith("mine"); openPalette(); const pal = palItems[0].label === document.querySelector("#toasts .toast-act")?.textContent; closePalette();
    document.querySelector("#toasts .toast-act")?.focus(); return JSON.stringify([n, kept, pal, document.activeElement.className]); })()`);
  await tap("Enter", "Enter", "\r"); await sleep(500);
  check("conflict: the toast's button discards and loads again, by keyboard too", conflict === '[1,true,true,"toast-act"]' && await ev(`!dirtyEd && ed.getValue().endsWith("from outside") && !document.querySelector("#toasts .conflict")`), conflict);
  check("a status that cannot be saved says so", await ev(`(async () => { noToasts(); _hold = async (u, o) => o?.method === "POST" ? bad() : null; dirtyEd = dirtyFb = false; const b = document.querySelector("#bMarkFinal"); cur.status = "open"; b.click(); await nap(250); _hold = null; return /test/.test(toasts()); })()`), await ev(`toasts()`));
  await ev(`(() => { noToasts(); focusList(); window._sel = sel; window._clicks = 0; const b = document.querySelector("#bPalette"); b.addEventListener("click", () => _clicks++, {once: true}); b.focus(); })()`);
  await tap("Enter", "Enter", "\r"); await sleep(150);
  check("Enter on a button presses it instead of opening the letter", await ev(`_clicks === 1 && document.querySelector("#palette").classList.contains("on")`), await ev(`_clicks`));
  await tap("Escape", "Escape");
  check("feedback goes to the letter it was written for, even after switching during the save", await ev(`(async () => { await open(items[0].path); const a = cur.path, b = items[1].path; let sent = ""; fb.setValue("shorter"); dirtyFb = true;
    _hold = async (u, o) => { if (u.endsWith("/api/apply")) { sent = JSON.parse(o.body).path; return bad(); } if (o?.method === "POST" && u.endsWith("/api/letter")) { const r = await _fetch(u, o); await nap(300); return r; } };
    const p = applyFeedback(); await nap(50); await open(b); await p; await nap(50); _hold = null; return sent === a && cur.path === b; })()`));
  check("Ctrl+K, Enter does not cancel a running job", await ev(`(() => { noToasts(); let hit = 0; toast("running", false, {label: "Cancel", fn: () => hit++}); openPalette(); runPalette(0); noToasts(); return hit === 0; })()`));
  await ev(`setView("letters"); document.querySelector("#bPalette").focus(); openPalette(); document.querySelector("#palIn").value = items[1].company; renderPalette(); runPalette(palItems.findIndex(x => x.g === t("pal_letters")))`); await sleep(300);
  check("a letter picked in the search gives the list the focus", await ev(`document.activeElement.id`) === "list", await ev(`document.activeElement.id`));
  await ev(`_hold = null`);
  // the dossier: notes being written survive every redraw and a conflict
  await ev(`(async () => { setView("pipeline"); await loadPipe(); await openDossier(pitems[0].path); document.querySelector(".asec[data-key=notes] .edit").click(); const ta = document.querySelector(".asec[data-key=notes] textarea");
    ta.value = "my long notes"; ta.dispatchEvent(new Event("input", {bubbles: true})); })()`);
  const notes = `document.querySelector(".asec[data-key=notes] textarea")?.value`;
  await ev(`(async () => { const b = document.querySelector("#aPhase button:not(.on)"); b.click(); await nap(700); })()`);
  check("notes being written survive a change of phase", await ev(notes) === "my long notes", await ev(notes));
  await ev(`(async () => { const p = dossier.path; closeDossier(); await openDossier(p); })()`);
  check("notes being written survive closing the dossier, leaving asks", await ev(notes) === "my long notes" && await ev(`dossierDirty() && unsaved()`));
  await ev(`(async () => { const p = dossier.path, l = await api("/api/log?path=" + encodeURIComponent(p)); await postJson("/api/log", {...l, path: p, preparation: "other tab"}); document.querySelector(".asec[data-key=notes] .edit").click(); await nap(600); })()`);
  check("a conflict keeps the notes", await ev(notes) === "my long notes", await ev(notes));
  await ev(`document.querySelector(".asec[data-key=notes] textarea")?.focus()`); await ev(`press(document.activeElement, "s", {ctrlKey: true, code: "KeyS"})`); await sleep(600);
  check("Ctrl+S in the notes saves them", await ev(`api("/api/log?path=" + encodeURIComponent(dossier.path)).then(l => l.notes.trim() === "my long notes" && l.preparation.trim() === "other tab" && !dossierDirty())`));
  // text that changed elsewhere while a draft was open is shown, not replaced unseen
  const draft = (key, text) => `(() => { const s = () => document.querySelector(".asec[data-key=${key}]"); if (!s().querySelector("textarea")) s().querySelector(".edit").click(); const ta = s().querySelector("textarea"); ta.value = "${text}"; ta.dispatchEvent(new Event("input", {bubbles: true})); })()`;
  await ev(draft("notes", "my draft"));
  check("a draft that another version overtook says so and shows both", await ev(`(async () => { const p = dossier.path; closeDossier(); const l = await api("/api/log?path=" + encodeURIComponent(p)); await postJson("/api/log", {...l, path: p, notes: "newer notes"}); noToasts();
    await openDossier(p); const s = document.querySelector(".asec[data-key=notes]"); return s.querySelector("textarea").value === "my draft" && s.querySelector(".other pre").textContent.trim() === "newer notes" && toasts().includes(t("p_conflict")); })()`), await ev(`toasts()`));
  check("archiving from the letters asks for the open text first", await ev(`(async () => { const p = dossier.path; closeDossier(); setView("letters"); toggleArchiveLetter(items.find(i => i.path === p)); await nap(500); return dossier?.path === p && items.find(i => i.path === p).status !== "archived"; })()`));
  await ev(draft("preparation", "my prep"));
  check("two quick saves in the dossier do not conflict", await ev(`(async () => { noToasts(); document.querySelector(".asec[data-key=notes] .edit").click(); document.querySelector(".asec[data-key=preparation] .edit").click(); await nap(900);
    const l = await api("/api/log?path=" + encodeURIComponent(dossier.path)); return l.notes.trim() === "my draft" && l.preparation.trim() === "my prep" && !dossierDirty() && !toasts().includes(t("p_conflict")); })()`), await ev(`toasts()`));
  await ev(draft("notes", "before archive"));
  await ev(`(async () => { _hold = async (u, o) => o?.method === "POST" && u.endsWith("/api/letter") ? bad() : null; document.querySelector("#aArchive").click(); await nap(700); _hold = null; })()`);
  check("a failed archiving leaves no text area without a draft", await ev(`!!dossier && !document.querySelector(".asec[data-key=notes] textarea") && dossier.d.notes === "before archive"`));
  await ev(`closeDossier()`);
  // profile text
  await ev(`setView("profile"); profileSection("text")`); await sleep(600);
  await ev(`prEd.replaceRange("typed ", {line: 0, ch: 0}); prEd.focus(); press(prEd.getInputField(), "s", {ctrlKey: true, code: "KeyS", keyCode: 83})`); await sleep(500);
  check("Ctrl+S in the profile text saves the profile", await ev(`api("/api/profile/file?key=" + prFile).then(d => d.content.startsWith("typed ") && !prDirty)`));
  check("saving the details keeps unsaved profile text savable", await ev(`(async () => { noToasts(); prEd.replaceRange("more ", {line: 0, ch: 0}); document.querySelector("#prForm").requestSubmit(); await nap(900); const kept = prEd.getValue().startsWith("more "); return kept && await saveFile() && !prDirty; })()`), await ev(`toasts()`));
  // job search
  await ev(`setView("jobs"); setPane("config")`); await sleep(900);
  check("search settings survive a change of a setting", await ev(`(async () => { const clean = !configDirty(); addSource({name: "Unsaved source", url: "https://example.com", on: true, match: "title"}); await setSetting({theme: S.theme}); await nap(500);
    return clean && configDirty() && collectConfig().custom_sources.some(s => s.name === "Unsaved source"); })()`));
  check("a search field without a name survives a redraw", await ev(`(async () => { await loadConfig(); jcfg.fields.push({name: "", terms: ["Tester"], on: true}); renderConfig(); translate(); return collectConfig().fields.some(f => !f.name && f.terms[0] === "Tester") && configDirty(); })()`));
  check("changing the folder asks about unsaved work", await ev(`(async () => { let asked = 0; window.confirm = () => { asked++; return false; }; _calls.length = 0; await applyRoot(S.root); document.querySelector("#bQuit").click(); await nap(100);
    return asked === 2 && !_calls.some(u => /settings|quit/.test(u)) && !!document.querySelector("#main"); })()`));
  await ev(`(async () => { await loadConfig(); setPane("results"); })()`); await sleep(400);
  const filtered = await ev(`(async () => { let n = 0; const o = new MutationObserver(() => n++); o.observe(document.querySelector("#jcards"), {childList: true}); const i = document.querySelector("#jText");
    for (const v of ["x", "xy", "xyz", "xyzq"]) { i.value = v; i.dispatchEvent(new Event("input")); await nap(20); } const early = n; await nap(300); const cards = document.querySelectorAll("#jcards .card").length; i.value = ""; i.dispatchEvent(new Event("input")); await nap(300); o.disconnect(); return JSON.stringify([early, cards]); })()`);
  check("the job filter waits until typing stops", filtered === "[0,0]", filtered);
  check("the job note is escaped", await ev(`(() => { const s = jdata.jobs.find(j => jnotes.has(j.note)), old = s.note; s.note = '<b id="inj">A</b>'; jnotes.add(s.note); renderCards(); const bad = !!document.querySelector("#inj"); jnotes.delete(s.note); s.note = old; renderCards(); return !bad; })()`));
  const polls = await ev(`(async () => { let n = 0; _hold = async u => { if (!u.includes("/api/search/status")) return; n++; return n === 2 ? bad() : Response.json({state: n < 4 ? "running" : "done", log: [], next: 0, file: ""}); };
    jactive = true; pollRun(); await nap(5200); const single = n; const ended = !document.querySelector("#bJStart").disabled;
    n = 0; _hold = async u => { if (u.includes("/api/search/status")) { n++; return Response.json({state: "running", log: [], next: 0}); } }; pollRun(true); setPane("run"); setPane("run"); await nap(1900); const many = n;
    _hold = async u => u.includes("/api/search/status") ? Response.json({state: "done", log: [], next: 0, file: ""}) : null; await nap(1700); _hold = null; setPane("results"); return JSON.stringify([single, ended, many]); })()`);
  check("the run display survives a failed request and polls once", polls === "[4,true,4]", polls);
  check("the run list works with the keyboard", await ev(`(() => { const r = document.querySelector("#jrunlist > div"); r.focus(); return document.activeElement === r && r.role === "button"; })()`));
  // dialogs: named, focus inside, Tab stays inside, Esc closes only the dialog, focus goes back
  check("every overlay is a named dialog", await ev(`[...document.querySelectorAll(".overlay:not(#fbhist) .sheet")].every(s => s.role === "dialog" && s.ariaModal === "true" && document.getElementById(s.getAttribute("aria-labelledby")))`));
  await ev(`setView("letters"); document.querySelector("#bPalette").focus()`);
  for (const o of ["newapp", "versions", "help", "diff", "libre", "followup"]) {
    await ev(`document.querySelector("#bPalette").focus(); document.querySelector("#${o}").classList.add("on")`); await sleep(60);
    const inside = `document.querySelector("#${o}").contains(document.activeElement)`, start = await ev(inside);
    let all = true; for (let i = 0; i < 12; i++) { await ev(`press(document.activeElement, "Tab")`); all &&= await ev(`!!document.activeElement.closest("#${o}, #toasts")`); }
    await ev(`document.querySelector("#${o} .sheet").focus()`); await tap("Escape", "Escape");
    check(`dialog ${o}: keeps the focus, Esc closes it and gives the focus back`, start && all && await ev(`!document.querySelector("#${o}").classList.contains("on") && document.activeElement.id === "bPalette"`), `${start} ${all} ${await ev(`document.activeElement.id`)}`);
  }
  await ev(`$$(".overlay.on").forEach(o => o.classList.remove("on")); setView("letters"); setView("profile"); document.querySelector("#prnav button").focus(); document.querySelector("#fbhist .sheet").innerHTML = '<h2 id="fbhistT">x</h2>'; document.querySelector("#fbhist").classList.add("on")`); await sleep(60); await tap("Escape", "Escape");
  check("Esc in the text dialog stays in the profile", await ev(`view === "profile" && !document.querySelector("#fbhist").classList.contains("on")`), await ev("view"));
  check("the settings have named fields", await ev(`[...document.querySelectorAll("#settings input:not([type=hidden]), #settings select")].filter(i => !i.labels?.length && !i.ariaLabel && !i.getAttribute("aria-labelledby") && !i.title && !i.closest("[aria-label], [aria-labelledby]")).map(i => i.id || i.className).join()`) === "",
    await ev(`[...document.querySelectorAll("#settings input:not([type=hidden]), #settings select")].filter(i => !i.labels?.length && !i.ariaLabel && !i.getAttribute("aria-labelledby") && !i.title && !i.closest("[aria-label], [aria-labelledby]")).map(i => i.id || i.className).join()`));
  // contrast (WCAG AA, 4.5:1) in every theme, and with accents the user picks
  const low = await ev(`(() => { const root = document.documentElement, was = root.dataset.theme, bad = [], cv = document.createElement("canvas").getContext("2d", {willReadFrequently: true});
    const lum = c => { cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const [r, g, b] = [...cv.getImageData(0, 0, 1, 1).data].map(x => (x /= 255) <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
    const con = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); }, v = n => getComputedStyle(root).getPropertyValue("--" + n).trim();
    const test = (name, a, b) => { const c = con(v(a), v(b)); if (c < 4.5) bad.push(name + " " + a + "/" + b + " " + c.toFixed(2)); };
    const names = [...new Set([...document.styleSheets].flatMap(s => [...s.cssRules]).map(r => r.selectorText?.match(/^:root\\[data-theme="([\\w-]+)"\\]$/)?.[1]).filter(Boolean)), "light"];
    root.style.removeProperty("--accent"); root.style.removeProperty("--on-accent");
    for (const n of names) { root.dataset.theme = n; for (const b of ["accent"]) test(n, "on-accent", b); for (const b of ["panel", "panel2", "bg"]) test(n, "err", b); }
    for (const a of ["#ffff00", "#7c9cff", "#777777", "#3b63e0", "#000000", "#ffffff", "#e0287f", "#00aa55"]) { setAccent(a); test("picked " + a, "on-accent", "accent"); }
    if (was) root.dataset.theme = was; else delete root.dataset.theme; setAccent(S.accent); return names.length < 20 ? "only " + names.length + " themes" : bad.join(", "); })()`);
  check("text on the accent and errors have enough contrast in every theme", low === "", low);
  // the folder change loads the page again; quitting leaves no timers that fail
  await ev(`window._old = 1; window.confirm = () => true; applyRoot(S.root)`); await sleep(1500);
  for (let i = 0; i < 40 && !(await ev(`typeof items !== "undefined" && items.length > 0`)); i++) await sleep(250);
  check("a new folder starts with a fresh page", await ev(`window._old === undefined`));
  await ev(`(() => { const f = fetch; window.fetch = (u, o) => String(u).endsWith("/api/quit") ? Promise.resolve(Response.json({ok: true})) : f(u, o); nudgeSoon(); document.querySelector("#bQuit").click(); })()`); await sleep(1500);
  await ev(`window.dispatchEvent(new Event("pagehide")); document.dispatchEvent(new Event("visibilitychange"))`);
  check("quitting shows the goodbye", await ev(`!!document.querySelector(".quitted")`));
  check("no script errors or CSP violations", errs.length === 0, errs.join(" | "));
  ws.close();
} catch (e) {
  check("browser test ran", false, e.stack);
} finally {
  browser.kill();
  await sleep(300);
  rmSync(profile, {recursive: true, force: true});
}
process.exit(failed ? 1 : 0);
