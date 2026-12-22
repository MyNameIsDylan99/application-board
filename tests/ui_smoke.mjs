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
