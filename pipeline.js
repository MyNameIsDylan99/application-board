// ---------- Pipeline: everything after sending (phase board, dossier per application, agenda) ----------
// Uses the helpers from app.js ($, $$, t, api, postJson, msg, esc, md, setView, open, items).
// Phase ids and event types ("sent", "mail_in", "appointment", ...) are English ids in the API; the server writes them in the format of the data folder.
const PHASES = ["sent", "no_reply", "replied", "interview", "offer", "rejected"];  // order = progress, as in pipeline.py
const TYPES = ["mail_in", "mail_out", "appointment", "deadline", "note", "status"];
const STALE_DAYS = 14;  // this long without activity, then a hint to follow up
let pitems = [], dossier = null, pview = "next", nextLetters = [], latestRun = null, mailRetry = 0;
const prepRunning = new Set();

const todayIso = () => new Date().toLocaleDateString("sv-SE");  // YYYY-MM-DD in local time
const daysSince = iso => iso ? Math.floor((new Date(todayIso()) - new Date(iso)) / 864e5) : 0;
const fmtDate = (iso, time) => { const [y, m, d] = iso.split("-"); return (S.lang === "en" ? `${y}-${m}-${d}` : `${+d}.${+m}.${y}`) + (time ? " " + time : ""); };
const shortDate = iso => { const [y, m, d] = iso.split("-"); const year = y === todayIso().slice(0, 4) ? "" : y; return S.lang === "en" ? `${m}-${d}` + (year && " " + year) : `${+d}.${+m}.` + year; };
// how long ago the last mail was (any direction), or the sending when there is none yet: green under a week, orange up to STALE_DAYS, red after
function mailAge(it) {
  const iso = it.last_mail || it.since;
  if (!iso) return "";
  const n = daysSince(iso), cls = n < 7 ? "ok" : n < STALE_DAYS ? "warn" : "err";
  const when = n === 0 ? t("p_today") : n === 1 ? t("p_yesterday") : t("p_days_ago").replace("{n}", n);
  return `<span class="mailage ${cls}" title="${fmtDate(iso)}">${it.last_mail ? t("p_last_mail") : t("p_no_mail_yet")} ${when}</span>`;
}
// one application (letters menu or dossier): the result is kept on the letter and the pipeline item and shown as a toast
async function checkPosting(path) {
  if (!path) return;
  msg(t("pc_running"));
  let r;
  try { r = await postJson("/api/posting/check", {path}); } catch (e) { msg(t("error") + e.message, true); r = null; }
  if (r) {
    for (const i of [...pitems, ...(typeof items !== "undefined" ? items : [])]) if (i.path === path) i.check = r;
    if (r.status === "unknown") msg(t("pc_unknown") + (r.reason ? ` (${r.reason})` : ""), true);
    else msg(t(r.status === "gone" ? "pc_gone" : "pc_open") + (r.reason ? ` (${r.reason})` : ""), r.status === "gone");
  }
  if (dossier?.path === path) renderDossier();
  if (typeof cur !== "undefined" && cur?.path === path) header();
}
const TYPE_ICON = {mail_in: "mail", mail_out: "send", appointment: "cal", deadline: "flag", note: "note", status: "pipe"};
const icon = id => `<svg aria-hidden="true"><use href="#i-${id}"/></svg>`;
const relDay = iso => new Intl.RelativeTimeFormat(S.lang, {numeric: "auto"}).format(-daysSince(iso), "day");  // "today", "in 5 days"
const dayText = (iso, o) => new Date(iso + "T00:00").toLocaleDateString(S.lang, o);
const dateTile = iso => `<span class="dtile${iso === todayIso() ? " today" : ""}"><b>${+iso.slice(8)}</b><small>${esc(dayText(iso, {month: "short"}))}</small></span>`;
const typePill = type => `<span class="type t-${type}">${icon(TYPE_ICON[type])}${t(typeKey(type))}</span>`;
// a row of "Next" and the agenda: the whole row can be clicked, the company is the button for the keyboard
const listRow = (attr, lead, company, text, side = "", btn = "") => `<div class="prow" ${attr}>${lead}<div class="pbody"><button type="button" class="rowlink">${esc(company)}</button>` +
  `<span>${esc(text || "")}</span></div>${side ? `<div class="pside">${side}</div>` : ""}${btn}</div>`;
const dateRow = e => listRow(`data-path="${esc(e.path)}" data-date="${e.date}"`, dateTile(e.date), e.company, e.title,
  typePill(e.type) + `<small>${esc(dayText(e.date, {weekday: "short"}))}${e.time ? " " + e.time : ""} · ${esc(relDay(e.date))}</small>`);
const blank = (ic, text, btn = "") => `<div class="blank">${icon(ic)}<p>${text}</p>${btn}</div>`;
const typeKey = type => "pt_" + type.toLowerCase().replace(" ", "_");

async function loadPipe() {
  // the letters and the newest job search run are fetched fresh too, so "Next" does not show an old state
  const [p, l, runs] = await Promise.all([api("/api/pipeline"), api("/api/letters").catch(() => nextLetters), api("/api/search/runs").catch(() => [])]);
  pitems = p; nextLetters = l;
  latestRun = runs[0] && daysSince(runs[0].date.slice(0, 10)) <= 1 ? await api("/api/search/run?name=" + encodeURIComponent(runs[0].name)).catch(() => null) : null;
  renderPipe();
  // the mail index is still being built the first time: ask again shortly
  if (pitems.some(i => i.mails === null) && mailRetry++ < 10) setTimeout(() => { if (view === "pipeline") loadPipe().catch(() => {}); }, 4000);
  if (dossier) { const it = pitems.find(i => i.path === dossier.path); if (it) dossier.item = it; else closeDossier(); }
}

function renderPipe() {
  const live = pitems.filter(i => i.phase !== "rejected").length;
  $("#pCount").textContent = `${live} ${t(live === 1 ? "p_count_1" : "p_count")}`;
  $("#pempty").hidden = pitems.length > 0 || pview === "next";
  $("#pboard").hidden = pview !== "board" || !pitems.length; $("#pagenda").hidden = pview !== "agenda" || !pitems.length;
  $("#pstats").hidden = pview !== "stats" || !pitems.length; $("#pnext").hidden = pview !== "next";
  for (const b of $$("#pseg button")) { b.classList.toggle("on", b.dataset.pv === pview); b.ariaPressed = b.dataset.pv === pview; }
  ({next: renderNext, board: renderPBoard, agenda: renderAgenda, stats: renderStats}[pview] || renderNext)();
}

function pChips(it) {
  const stale = daysSince(it.last);
  return (it.score ? `<i class="score ${esc(it.note || "")}">${it.score}/10</i>` : "") +
    (it.mails?.length ? `<i class="run" title="${t("mm_chip")}">✉ ${it.mails.length}${mailPhase(it) ? " · " + t("ph_" + mailPhase(it)) + "?" : ""}</i>` : "") +
    (it.next ? `<i class="run" title="${esc(it.next.title)}">${t(typeKey(it.next.type))} ${shortDate(it.next.date)}${it.next.time ? " " + it.next.time : ""}</i>` : "") +
    (stale >= STALE_DAYS && ["sent", "replied"].includes(it.phase) ? `<i class="fb" title="${t("p_stale_hint")}">${stale} ${t("p_stale")}</i>` : it.last ? `<small class="ago">${esc(relDay(it.last))}</small>` : "");
}

// the furthest phase the new mails of an application suggest, when it is further than the current one
const mailPhase = it => (it.mails || []).map(m => m.phase).filter(ph => PHASES.indexOf(ph) > PHASES.indexOf(it.phase))
  .sort((a, b) => PHASES.indexOf(b) - PHASES.indexOf(a))[0] || "";

function renderPBoard() {
  const bd = $("#pboard"); bd.innerHTML = "";
  for (const ph of PHASES) {
    const g = pitems.filter(i => i.phase === ph).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    const col = document.createElement("div");
    col.className = "bcol"; col.dataset.phase = ph;
    col.innerHTML = `<h2>${t("ph_" + ph)}<span>${g.length}</span></h2>` + (g.length ? "" : `<p class="coldrop">${t("p_drop_here")}</p>`);
    for (const it of g) {
      const d = document.createElement("div");
      d.className = "bcard" + (dossier?.path === it.path ? " sel" : "");
      d.innerHTML = `<b>${esc(it.company)}</b><small>${esc(it.title || "")}</small><div class="chips">${pChips(it)}</div>`;
      clickable(d, () => openDossier(it.path));
      d.draggable = true;
      d.ondragstart = e => { e.dataTransfer.setData("text/plain", it.path); d.classList.add("dragging"); };
      d.ondragend = () => d.classList.remove("dragging");
      col.append(d);
    }
    col.ondragover = e => { e.preventDefault(); col.classList.add("over"); };
    col.ondragleave = () => col.classList.remove("over");
    col.ondrop = e => { e.preventDefault(); col.classList.remove("over"); setPhase(e.dataTransfer.getData("text/plain"), ph); };
    bd.append(col);
  }
  bd.querySelector(".bcard.sel")?.scrollIntoView({block: "nearest", inline: "nearest"});
}

function allDates() {
  return pitems.flatMap(it => it.dates.map(e => ({...e, company: it.company, path: it.path})))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

let calMonth = "", calTurned = false;  // "YYYY-MM" shown in the month sheet of the agenda; turned: chosen by the user
function renderAgenda() {
  const el = $("#pagenda"), today = todayIso(), all = allDates();
  const upcoming = all.filter(e => e.date >= today), past = all.filter(e => e.date < today).reverse();
  const months = Object.entries(Object.groupBy(upcoming, e => e.date.slice(0, 7)));
  el.innerHTML = `<div class="aglist">` +
    (months.map(([m, l]) => `<section class="pcard"><h3>${esc(dayText(m + "-01", {month: "long", year: "numeric"}))}<span>${l.length}</span></h3>${l.map(dateRow).join("")}</section>`).join("") ||
      `<section class="pcard">${blank("cal", t("p_no_dates") + " " + t("p_dates_hint"))}</section>`) +
    (past.length ? `<details class="pcard past"><summary>${t("p_past")} (${past.length})</summary>${past.map(dateRow).join("")}</details>` : "") + `</div>` +
    `<section class="pcard cal" id="agCal"></section>`;
  for (const r of el.querySelectorAll(".prow")) r.onclick = () => openDossier(r.dataset.path);
  if (!calTurned) calMonth = (upcoming[0]?.date || today).slice(0, 7);
  renderMonth(all);
}
function renderMonth(all) {
  const box = $("#agCal"), [y, m] = calMonth.split("-").map(Number), pad = n => String(n).padStart(2, "0");
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7, days = new Date(y, m, 0).getDate();  // weeks start on Monday
  const names = Array.from({length: 7}, (_, i) => dayText(`2024-01-0${i + 1}`, {weekday: "narrow"}));  // 1 January 2024 was a Monday
  const cells = Array.from({length: days}, (_, i) => {
    const iso = `${calMonth}-${pad(i + 1)}`, on = all.filter(e => e.date === iso), cls = iso === todayIso() ? " today" : "";
    return on.length ? `<button type="button" class="day${cls}${on.some(e => e.type === "deadline") ? " dl" : ""}" data-day="${iso}" title="${esc(on.map(e => `${t(typeKey(e.type))}: ${e.company}`).join("\n"))}">${i + 1}</button>` : `<span class="day${cls}">${i + 1}</span>`;
  });
  box.innerHTML = `<div class="calhead"><button type="button" class="icon" data-step="-1" title="${t("p_month_prev")}">${icon("chev")}</button><b>${esc(dayText(calMonth + "-01", {month: "long", year: "numeric"}))}</b>` +
    `<button type="button" class="icon" data-step="1" title="${t("p_month_next")}">${icon("chev")}</button></div>` +
    `<div class="calgrid">${names.map(n => `<small>${esc(n)}</small>`).join("")}${"<i></i>".repeat(lead)}${cells.join("")}</div>` +
    `<div class="legend"><span class="t-appointment">${t("pt_appointment")}</span><span class="t-deadline">${t("pt_deadline")}</span></div>`;
  for (const b of box.querySelectorAll("[data-step]")) b.onclick = () => {
    const d = new Date(y, m - 1 + +b.dataset.step, 1); calTurned = true; calMonth = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    renderMonth(all); box.querySelector(`[data-step="${b.dataset.step}"]`).focus();
  };
  for (const b of box.querySelectorAll("[data-day]")) b.onclick = () => {
    const rows = [...$$(`#pagenda .prow[data-date="${b.dataset.day}"]`)];
    const past = rows[0].closest("details"); if (past) past.open = true;
    for (const r of $$("#pagenda .prow.hit")) r.classList.remove("hit");
    for (const r of rows) r.classList.add("hit");
    rows[0].scrollIntoView({block: "nearest"});
  };
}

// ---------- Next: what needs doing, from the pipeline and the letters ----------
function renderNext() {
  const el = $("#pnext"), today = todayIso(), week = new Date(Date.now() + 7 * 864e5).toLocaleDateString("sv-SE");
  const letters = nextLetters.length ? nextLetters : typeof items !== "undefined" ? items : [];
  const dp = p => `data-path="${esc(p)}"`, dl = p => `data-letter="${esc(p)}"`;
  const follow = pitems.filter(i => ["sent", "replied"].includes(i.phase) && !i.next && daysSince(i.last) >= STALE_DAYS);
  const lead = (ic, n = "") => `<span class="lead">${icon(ic)}${n ? `<i>${n}</i>` : ""}</span>`;
  const act = (cls, label, busy) => `<button type="button" class="${cls}" ${busy ? "disabled" : ""}>${icon("spark")}${t(label)}</button>`;
  const groups = [
    ["mail", t("nx_mails"), pitems.filter(i => i.mails?.length).map(i => listRow(dp(i.path), lead("mail", i.mails.length), i.company, i.mails[0].subject,
      mailPhase(i) ? `<span class="type">${t("ph_" + mailPhase(i))}?</span>` : ""))],
    ["cal", t("nx_dates"), allDates().filter(e => e.date >= today && e.date <= week).map(dateRow)],
    ["send", t("nx_final"), letters.filter(i => i.status === "final").map(i => listRow(dl(i.path), lead("letters"), i.company, i.title,
      i.since ? `<small>${esc(relDay(i.since))}</small>` : "", act("nxam", "am_btn", appMailRunning.has(i.path))))],
    ["bell", t("nx_follow"), follow.map(i => listRow(dp(i.path), lead("bell"), i.company, i.title,
      `<span class="type warn">${daysSince(i.last)} ${t("p_stale")}</span>`, act("nxfu", "fu_btn", followRunning.has(i.path))))],
    ["sign", t("nx_feedback"), letters.filter(i => i.status === "open" && (i.feedback || "").trim()).map(i => listRow(dl(i.path), lead("sign"), i.company, i.feedback.trim().split("\n")[0].slice(0, 120)))],
    ["jobs", t("nx_jobs"), latestRun ? [listRow(`data-run="${esc(latestRun.name)}"`, lead("jobs"), `${latestRun.jobs.filter(j => j.new).length} ${t("nx_jobs_new")}`,
      `${latestRun.jobs.length} ${t("nx_jobs_all")}`, `<small>${esc(relDay(latestRun.name.match(/\d{4}-\d\d-\d\d/)?.[0] || today))}</small>`)] : []],
  ].filter(([, , rows]) => rows.length);
  el.innerHTML = groups.map(([ic, h, rows]) => `<section class="pcard"><h3>${icon(ic)}${h}<span>${rows.length}</span></h3>${rows.join("")}</section>`).join("") ||
    `<section class="pcard">${blank("spark", t("nx_none"), `<button type="button" class="primary" id="nxJobs">${t("nx_go_jobs")}</button>`)}</section>`;
  if ($("#nxJobs")) $("#nxJobs").onclick = () => setView("jobs");
  for (const r of el.querySelectorAll(".prow")) r.onclick = () => {
    if (r.dataset.run) { setView("jobs"); openRun(r.dataset.run).catch(() => {}); }
    else if (r.dataset.path) openDossier(r.dataset.path); else { setView("letters"); open(r.dataset.letter).catch(() => {}); }
  };
  for (const b of el.querySelectorAll(".nxam")) b.onclick = e => { e.stopPropagation(); b.disabled = true; startAppMail(b.closest(".prow").dataset.letter); };
  for (const b of el.querySelectorAll(".nxfu")) b.onclick = e => { e.stopPropagation(); b.disabled = true; startFollowUp(b.closest(".prow").dataset.path); };
}

// A mail can move the application on: offer the phase it suggests when that is further than the current one
function suggestPhase(path, phase) {
  const it = pitems.find(i => i.path === path);
  if (!it || !phase || PHASES.indexOf(phase) <= PHASES.indexOf(it.phase)) return;
  toast(t("mm_phase_q").replace("{c}", it.company).replace("{p}", t("ph_" + phase)), false, {label: t("mm_phase_set"), fn: () => setPhase(path, phase)});
}

async function setPhase(path, phase) {
  const it = pitems.find(i => i.path === path);
  if (!it || it.phase === phase) return;
  try { await postJson("/api/letter", {path, phase}); } catch (e) { msg(t("error") + e.message, true); return; }
  msg(`${it.company}: ${t("ph_" + phase)}`);
  await loadPipe();
  if (dossier?.path === path) await openDossier(path);
}

// ---------- Dossier ----------
// Open text areas: path -> {notes: {text, base}, preparation: ...}. They outlive every redraw, reload and closing of the dossier.
const drafts = {};
const draftDirty = path => Object.values(drafts[path] || {}).some(x => x.text !== x.base);
const dossierDirty = () => Object.keys(drafts).some(draftDirty);
async function openDossier(path, told) {  // told: the conflict was reported already
  const item = pitems.find(i => i.path === path);
  if (!item) return;
  const d = await api("/api/log?path=" + encodeURIComponent(path)).catch(e => (msg(t("error") + e.message, true), null));
  if (!d) return;
  const same = dossier?.path === path;
  const tb = same ? dossier.tb : {q: "", state: "loading", hits: [], total: 0};
  const edit = drafts[path] ||= {};
  for (const k of Object.keys(edit)) if (edit[k].text === edit[k].base) { if (same) edit[k] = {text: d[k] || "", base: d[k] || ""}; else delete edit[k]; }
    else if (edit[k].base !== (d[k] || "")) {  // changed elsewhere (another tab, the AI) while the draft was open: show both
      edit[k].base = edit[k].other = d[k] || "";
      if (!told) msg(t("p_conflict") + t("p_conflict_draft"), true);
    }
  dossier = {path, item, d, edit, tb};
  $("#pipe").classList.add("dossier-open"); $("#dossier").hidden = false;
  renderDossier(); renderPipe();
  if (!same) tbSearch();
}
function closeDossier() {
  dossier = null; $("#dossier").hidden = true; $("#pipe").classList.remove("dossier-open");
  if (view === "pipeline") renderPipe();
}

let dossierSave = Promise.resolve();  // one after the other: each needs the mtime of the one before
function saveDossier(quiet, patch) {
  const a = dossier;  // it can be closed or another one can be open when the answer comes
  return dossierSave = dossierSave.catch(() => {}).then(() => saveDossierNow(a, quiet, patch));
}
async function saveDossierNow(a, quiet, patch = {}) {
  try {
    const r = await postJson("/api/log", {path: a.path, mtime: a.d.mtime, events: a.d.events, preparation: a.d.preparation, notes: a.d.notes, ...patch});
    Object.assign(a.d, patch, {mtime: r.mtime});
    if (!quiet) msg(t("saved"));
    loadPipe().catch(() => {});
    return true;
  } catch (e) {
    msg(e.status === 409 ? t("p_conflict") + (Object.keys(a.edit).length ? t("p_conflict_draft") : "") : t("error") + e.message, true);
    if (e.status === 409 && dossier?.path === a.path) await openDossier(a.path, true);
    return false;
  }
}
async function saveDraft(key) {
  const {edit} = dossier, {text} = edit[key];
  if (!await saveDossier(true, {[key]: text})) return false;
  if (edit[key]?.text === text) delete edit[key]; else if (edit[key]) edit[key].base = text;  // typed on during the save
  return true;
}

// a mail is in the log when an event has its date, time and subject (like pipeline.new_mails on the server);
// titles as the log stores them (pipeline.clean_title): no "·", whitespace collapsed
const cleanTitle = s => String(s ?? "").replaceAll("·", "-").split(/\s+/).filter(Boolean).join(" ");
const inLog = (d, r) => d.events.some(e => e.date === r.date && e.time === r.time && cleanTitle(e.title) === cleanTitle(r.subject ?? r.title));
const sortEvents = evs => evs.sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));  // like the server: newest first, stable

const STEPS = ["sent", "replied", "interview", "offer"], ENDS = ["no_reply", "rejected"];
function phaseSteps(phase) {
  const at = STEPS.indexOf(phase), b = (p, cls) => `<button type="button" data-ph="${p}" class="${cls}${p === phase ? " on" : ""}" aria-pressed="${p === phase}">${t("ph_" + p)}</button>`;
  return `<div id="aPhase" role="group" aria-label="${t("p_phase")}"><div class="steps">${STEPS.map((p, i) => b(p, "step" + (i < at ? " done" : ""))).join("")}</div>` +
    `<div class="ends">${ENDS.map(p => b(p, "end")).join("")}</div></div>`;
}

function renderDossier() {
  if (!dossier) return;
  dossier.lang = S.lang;
  // what is typed in the entry form and the place of the cursor survive the redraw of the same dossier
  const A = $("#dossier"), old = A.dataset.path === dossier.path && $("#aForm"), typed = old && Object.fromEntries(new FormData(old));
  const at = old && A.contains(document.activeElement) && document.activeElement.matches("textarea, input:not([type=radio])") ? document.activeElement : null;
  const atSel = at && (at.id ? "#" + at.id : at.form ? `#aForm [name=${at.name}]` : `.asec[data-key=${at.closest(".asec").dataset.key}] textarea`), pos = at && [at.selectionStart, at.selectionEnd, at.scrollTop];
  A.dataset.path = dossier.path;
  const {item: it, d} = dossier, f = it.files || {};
  const mails = (it.mails || []).filter(r => !inLog(d, r));  // the list can be older than the log (delete, then undo)
  const link = /^https?:\/\//.test(it.link || "") ? it.link : "";
  const ev = d.events.map((e, i) => {
    const del = `<button class="del" data-i="${i}" title="${t("pa_delete")}">${icon("close")}</button>`;
    const head = `<b>${esc(e.title || t(typeKey(e.type)))}</b><span class="when" title="${esc(relDay(e.date))}">${t(typeKey(e.type))} · ${fmtDate(e.date, e.time)}</span>`;
    // mails: only the header line, the text opens with a click on it
    const body = e.text && e.type.startsWith("mail") ? `<details class="ev"><summary class="evh"><span class="evt">${head}</span>${del}</summary><pre>${esc(e.text)}</pre></details>`
      : `<div class="ev"><div class="evh"><span class="evt">${head}</span>${del}</div>` +
        (e.text ? (e.text.length > 400 ? `<details><summary>${esc(e.text.slice(0, 160))} …</summary><pre>${esc(e.text)}</pre></details>` : `<pre>${esc(e.text)}</pre>`) : "") + `</div>`;
    return `<li class="t-${e.type}${e.date > todayIso() ? " ahead-of" : ""}"><span class="evic">${icon(TYPE_ICON[e.type] || "note")}</span>${body}</li>`;
  }).join("");
  const sec = (key, label, extra = "") => `<section class="asec${fold(key)}" data-key="${key}" data-fold="${key}"><div class="asech"><h3>${label}</h3>${extra}<button class="edit${dossier.edit[key] ? " primary" : ""}">${dossier.edit[key] ? t("p_done") : t("pa_edit")}</button></div>` +
    (dossier.edit[key] ? `<textarea rows="14" aria-label="${label}">${esc(dossier.edit[key].text)}</textarea>${dossier.edit[key].other ? `<details class="other"><summary>${t("p_other")}</summary><pre>${esc(dossier.edit[key].other)}</pre></details>` : ""}` : `<div class="md">${d[key] ? md(d[key]) : `<p class="muted">${t("p_empty_" + key)}</p>`}</div>`) + `</section>`;
  $("#dossier").innerHTML =
    `<div class="ahead"><div><h2>${esc(it.company)}</h2><small>${esc(it.title || "")}</small></div>${it.score ? `<i class="score ${esc(it.note || "")}">${it.score}/10</i>` : ""}<button class="x" title="${t("toast_close")}">${icon("close")}</button></div>` +
    `<div class="pills">${mailAge(it)}${it.next ? `<span class="mailage next">${t(typeKey(it.next.type))} ${esc(relDay(it.next.date))}${it.next.time ? ", " + it.next.time : ""}</span>` : ""}` +
    (link ? `<button id="aCheck" class="${checkClass(it.check)}" title="${esc(checkTitle(it.check))}">${checkLabel(it.check)}</button>` : "") + `</div>` + phaseSteps(it.phase) +
    `<div class="abar"><button id="aLetter">${icon("letters")}${t("p_open_letter")}</button>` +
    (link ? `<a class="btn" href="${esc(link)}" target="_blank" rel="noopener">${icon("link")}${t("link")}</a>` : "") +
    `<button id="aFollow" ${followRunning.has(dossier.path) ? "disabled" : ""}>${icon("spark")}${followRunning.has(dossier.path) ? t("fu_running") : t("fu_btn")}</button>` +
    `<div class="menu"><button type="button" class="menubtn icon" aria-expanded="false" title="${t("more")}">${icon("more")}</button><div class="menulist">` +
    (f.cl_pdf ? `<a class="btn" href="/file?path=${encodeURIComponent(f.cl_pdf)}" target="_blank" rel="noopener"><span>${t("cl")} (PDF)</span>${icon("letters")}</a>` : "") +
    `<button id="aIcs" ${it.dates.length ? "" : "disabled"}><span>${t("p_ics")}</span>${icon("cal")}</button><button id="aArchive"><span>${t("archive")}</span>${icon("archive")}</button></div></div></div>` +
    (mails.length ? `<section class="asec${fold("mails")}" data-fold="mails"><div class="asech"><h3>${t("mm_title")}</h3><span class="muted">${mails.length}</span></div>` +
      mails.map((r, i) => `<div class="tbrow"><span class="when">${fmtDate(r.date, r.time)}</span><div><b>${esc(r.subject || "")}</b>` +
        `<small>${esc(r.from)} · ${esc(r.folder)}${r.phase && r.phase !== "replied" ? " · " + t("ph_" + r.phase) : ""}</small></div><button data-mm="${i}">${t("pa_add")}</button></div>`).join("") + `</section>` : "") +
    `<section class="asec${fold("new")}" data-fold="new"><div class="asech"><h3>${t("p_new")}</h3><div class="seg pick mini" id="aSource" role="group">${SOURCES.map(q => `<button type="button" data-v="${q}" class="${q === source ? "on" : ""}" aria-pressed="${q === source}">${t("q_" + q)}</button>`).join("")}</div></div>` +
    `<div id="qTb" ${source !== "tb" ? "hidden" : ""}><div class="tbbar"><input id="tbQ" type="search" value="${esc(dossier.tb.q)}" placeholder="${t("tb_ph")}" autocomplete="off">` +
    `<button id="tbCompany" type="button" title="${t("tb_company")}">${esc(shortCompany(it.company))}</button></div><div class="muted tbstate" id="tbState"></div><div id="tbList"></div></div>` +
    `<label id="qEml" class="dropzone" ${source !== "eml" ? "hidden" : ""}>${t("q_eml_drop")}<input type="file" accept=".eml,message/rfc822" hidden></label>` +
    `<form id="aForm" class="aform" ${source !== "manual" ? "hidden" : ""}>` +
    `<div class="types" role="radiogroup" aria-label="${t("p_evtype")}">${TYPES.filter(x => x !== "status").map((x, i) => `<label class="chip"><input type="radio" class="vh" name="type" value="${x}" ${i ? "" : "checked"}>${icon(TYPE_ICON[x])}${t(typeKey(x))}</label>`).join("")}</div>` +
    `<input type="date" name="date" aria-label="${t("p_date")}" value="${todayIso()}" required><input type="time" name="time" aria-label="${t("p_time")}"><input name="title" placeholder="${t("p_title_ph")}">` +
    `<textarea name="text" rows="4" placeholder="${t("p_text_ph")}"></textarea>` +
    `<div class="arow2"><button class="primary">${t("pa_add")}</button></div></form></section>` +
    `<section class="asec${fold("timeline")}" data-fold="timeline"><div class="asech"><h3>${t("p_timeline")}</h3><span class="muted">${d.events.length}</span></div>${ev ? `<ol class="evs">${ev}</ol>` : `<p class="muted">${t("p_no_events")}</p>`}</section>` +
    sec("preparation", t("p_prep"), `<button id="aPrep" ${prepRunning.has(dossier.path) ? "disabled" : ""}>${icon("spark")}${prepRunning.has(dossier.path) ? t("p_prep_running") : t("p_prep_ai")}</button>`) +
    sec("notes", t("p_notes"));

  if (typed) for (const k in typed) $("#aForm")[k].value = typed[k];
  const now = atSel && A.querySelector(atSel);
  if (now) { now.focus({preventScroll: true}); if (pos[0] != null) now.setSelectionRange(pos[0], pos[1]); now.scrollTop = pos[2]; }
  A.querySelector(".x").onclick = closeDossier;
  for (const b of A.querySelectorAll("#aPhase button")) b.onclick = () => setPhase(dossier.path, b.dataset.ph);
  $("#aLetter").onclick = () => { const p = dossier.path; setView("letters"); open(p).catch(() => {}); };
  $("#aFollow").onclick = () => startFollowUp(dossier.path);
  $("#aArchive").onclick = async () => {
    const {path, edit} = dossier;
    for (const k of Object.keys(edit)) if (edit[k].text !== edit[k].base && !await saveDraft(k)) return;
    if (dossier?.path === path) renderDossier();  // closes the saved text areas: typing in one without a draft would be lost
    try { await postJson("/api/letter", {path, status: "archived"}); } catch (e) { msg(t("error") + e.message, true); return; }
    msg(`${it.company}: ${t("st_archived")}`); closeDossier(); await loadPipe(); refresh().catch(() => {});
  };
  $("#aIcs").onclick = () => icsDownload(dossier.path);
  if ($("#aCheck")) $("#aCheck").onclick = () => { $("#aCheck").disabled = true; $("#aCheck").textContent = t("pc_running"); checkPosting(dossier.path); };
  $("#aForm").onsubmit = async e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    if (!fd.title.trim() && !fd.text.trim()) { msg(t("p_need_text"), true); return; }
    dossier.d.events.unshift({date: fd.date, time: fd.time, type: fd.type, title: fd.title.trim(), text: fd.text.trim()});
    sortEvents(dossier.d.events);
    if (await saveDossier(true)) { msg(t("p_added")); e.target.reset(); renderDossier(); }
  };
  A.querySelector("#qEml input[type=file]").onchange = e => { const f = e.target.files[0]; if (f) importEml(f); e.target.value = ""; };
  $("#aSource").onchange = () => setSource(segVal($("#aSource")));
  $("#tbQ").oninput = e => { dossier.tb.q = e.target.value; clearTimeout(tbTimer); tbTimer = setTimeout(tbSearch, 180); };
  $("#tbQ").onkeydown = e => { if (e.key === "Escape" && e.target.value) { e.preventDefault(); e.stopPropagation(); e.target.value = ""; e.target.oninput(e); } };
  $("#tbCompany").onclick = () => { $("#tbQ").value = shortCompany(dossier.item.company); $("#tbQ").oninput({target: $("#tbQ")}); $("#tbQ").focus(); };
  for (const b of A.querySelectorAll(".ev .del")) b.onclick = async ev => {
    ev.preventDefault();  // inside a mail header (summary): delete, do not open
    const [x] = dossier.d.events.splice(+b.dataset.i, 1);
    if (await saveDossier(true)) { renderDossier(); toast(t("pa_deleted"), false, {label: t("p_undo"), fn: async () => { dossier.d.events.push(x); await saveDossier(true); renderDossier(); }}); }
  };
  for (const s of A.querySelectorAll(".asec[data-key]")) {
    const key = s.dataset.key;
    s.querySelector(".edit").onclick = async e => {
      const b = e.currentTarget, {edit} = dossier;
      if (edit[key]) { b.disabled = true; const ok = await saveDraft(key); b.disabled = false; if (ok) renderDossier(); return; }
      edit[key] = {text: dossier.d[key] || "", base: dossier.d[key] || ""}; renderDossier();
      A.querySelector(`.asec[data-key=${key}] textarea`).focus();
    };
    const ta = s.querySelector("textarea");
    if (ta) ta.oninput = () => { dossier.edit[key].text = ta.value; };
    if (ta) ta.onkeydown = e => { if (e.key === "Escape" || ((e.ctrlKey || e.metaKey) && e.key === "s")) { e.preventDefault(); s.querySelector(".edit").click(); } };
  }
  for (const s of A.querySelectorAll(".asec[data-fold]")) {  // a click on the heading folds the section (remembered for all dossiers)
    const h = s.querySelector("h3");
    h.tabIndex = 0; h.title = t("p_fold");
    h.onclick = () => { const k = s.dataset.fold; folded.has(k) ? folded.delete(k) : folded.add(k); s.classList.toggle("folded", folded.has(k));
      try { localStorage.setItem("rv-folded", JSON.stringify([...folded])); } catch {} };
    h.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); h.onclick(); } };
  }
  for (const b of A.querySelectorAll("button[data-mm]")) b.onclick = () => addMail(mails[+b.dataset.mm].token, b);
  const prep = $("#aPrep");
  if (prep) prep.onclick = () => startPrep(dossier.path);
  renderTb();
}

let folded = new Set();
try { folded = new Set(JSON.parse(localStorage.getItem("rv-folded") || "[]")); } catch {}
const fold = k => folded.has(k) ? " folded" : "";

// ---------- New entry: choose the source (Thunderbird, .eml, manual) ----------
const SOURCES = ["tb", "eml", "manual"];
let source = "tb", tbTimer = 0, tbSeq = 0;
try { const s = localStorage.getItem("rv-source"); source = SOURCES.includes(s) ? s : "tb"; } catch {}
function setSource(q) {
  source = q;
  try { localStorage.setItem("rv-source", q); } catch {}
  if (!dossier) return;
  setSeg($("#aSource"), q); $("#qTb").hidden = q !== "tb"; $("#qEml").hidden = q !== "eml"; $("#aForm").hidden = q !== "manual";
  if (q === "tb") $("#tbQ").focus();
}

// Mails straight from the mail program: the server keeps an index in memory, so it searches on every key press
const shortCompany = f => f.replace(/&\s*(?:Cie|Co)\b\.?|\((.*?)\)|\b(AG|GmbH|gmbh|SA|Sagl|Ltd|Inc|LLC|KG|Schweiz)\b\.?/g, " ").replace(/\s+/g, " ").trim();
async function tbSearch() {
  const a = dossier, n = ++tbSeq;
  if (!a) return;
  a.tb.state = "loading"; renderTbState();
  let r;
  try { r = await api("/api/thunderbird?q=" + encodeURIComponent(a.tb.q.trim())); }
  catch (e) { r = {hits: [], missing: e.message}; }
  if (n !== tbSeq || dossier !== a) return;  // typed on meanwhile or another dossier
  Object.assign(a.tb, {state: r.missing ? "missing" : "ok", hits: r.hits, total: r.total ?? r.hits.length, error: r.missing ? t({access: "tb_access", closed: "tb_closed"}[r.missing] || "tb_missing") : ""});
  renderTb();
}
function renderTbState() {
  const el = $("#tbState");
  if (!el || !dossier) return;
  const {tb} = dossier;
  el.textContent = tb.state === "loading" ? t("tb_loading") : tb.state === "missing" ? tb.error
    : tb.q.trim() ? `${tb.total} ${t("tb_hits")}` + (tb.total > tb.hits.length ? `, ${t("tb_shown")} ${tb.hits.length}` : "") : t("tb_newest");
}
function renderTb() {
  const box = $("#tbList");
  if (!box || !dossier) return;
  renderTbState();
  const {tb, d} = dossier;
  const added = r => inLog(d, r);
  box.innerHTML = (tb.state === "ok" && !tb.hits.length ? `<p class="muted">${t("tb_none")}</p>` : "") +
    tb.hits.map((r, i) => `<div class="tbrow${added(r) ? " in" : ""}"><span class="when">${fmtDate(r.date, r.time)}</span><div><b>${esc(r.subject || "")}</b><small>${esc(r.from)} · ${esc(r.folder)}</small></div>` +
      (added(r) ? `<span class="muted">${t("tb_in")}</span>` : `<button data-i="${i}">${t("pa_add")}</button>`) + `</div>`).join("");
  for (const b of box.querySelectorAll("button[data-i]")) b.onclick = () => addMail(tb.hits[+b.dataset.i].token, b);
}

// Add a mail from the Thunderbird index to the log of the open dossier
async function addMail(token, b) {
  b.disabled = true;
  try {
    const {phase, ...m} = await postJson("/api/eml", {token});
    if (!inLog(dossier.d, m)) {  // never twice, even from a stale list
      dossier.d.events.push(m);
      sortEvents(dossier.d.events);
      if (!await saveDossier(true)) { b.disabled = false; return; }
    }
    msg(t("p_added"));
    dossier.item.mails = (dossier.item.mails || []).filter(x => x.token !== token);
    renderDossier(); suggestPhase(dossier.path, phase);
  } catch (e) { msg(t("error") + e.message, true); b.disabled = false; }
}

async function importEml(file) {
  if (!dossier) return;
  try {
    const m = await postJson("/api/eml", {data: await readBase64(file.slice(0, 2e6))});
    setSource("manual");
    const form = $("#aForm");
    for (const k of ["type", "date", "time", "title", "text"]) form[k].value = m[k];
    msg(t("p_eml_loaded")); suggestPhase(dossier.path, m.phase);
  } catch (e) { msg(t("error") + e.message, true); }
}

async function startPrep(path) {
  if (dossier?.path === path && dossier.edit.preparation) {
    if (!await saveDraft("preparation")) return;
    if (dossier?.path === path) renderDossier();
  }
  try { await postJson("/api/prepare", {path}); } catch (e) { msg(t("error") + e.message, true); return; }
  prepRunning.add(path); if (dossier?.path === path) renderDossier();
  const done = runningToast(t("p_prep_started"), "prepare", path);
  const j = await waitJob("prepare", path, 2500);
  done(); prepRunning.delete(path);
  const company = pitems.find(i => i.path === path)?.company || "";
  if (j.state === "done") msg(`${company}: ${t("p_prep_done")}`); else if (j.state !== "cancelled") msg(`${company}: ${j.text || t("unknown")}`, true);
  if (dossier?.path === path) await openDossier(path);
}

// ---------- Follow-up mail ----------
const followRunning = new Set();
async function startFollowUp(path) {
  try { await postJson("/api/followup", {path}); } catch (e) { msg(t("error") + e.message, true); return; }
  followRunning.add(path); if (dossier?.path === path) renderDossier();
  const done = runningToast(t("fu_running"), "followup", path);
  const j = await waitJob("followup", path, 2000);
  done(); followRunning.delete(path); if (dossier?.path === path) renderDossier(); if (view === "pipeline" && pview === "next") renderPipe();
  if (j.state === "done") showFollowUp(path, j); else if (j.state !== "cancelled") msg(t("error") + (j.text || t("unknown")), true);
}
// Application mail: the e-mail to send a final application with, in the same sheet
const appMailRunning = new Set();
async function startAppMail(path) {
  try { await postJson("/api/appmail", {path}); } catch (e) { msg(t("error") + e.message, true); return; }
  appMailRunning.add(path);
  const done = runningToast(t("am_running"), "appmail", path);
  const j = await waitJob("appmail", path, 2000);
  done(); appMailRunning.delete(path); if (view === "pipeline" && pview === "next") renderPipe();
  if (j.state === "done") showFollowUp(path, j, true); else if (j.state !== "cancelled") msg(t("error") + (j.text || t("unknown")), true);
}
function showFollowUp(path, j, application = false) {
  $("#fuTitle").textContent = t(application ? "am_title" : "fu_title");
  $("#fuNote").hidden = application;  // a letter that is not sent yet has no log to note it in
  $("#fuFiles").hidden = !application;
  $("#fuFiles").textContent = application ? (j.attachments?.length ? `${t("am_attach")}: ${j.attachments.join(", ")}` : t("am_no_files")) : "";
  $("#fuTo").value = j.to || ""; $("#fuSubject").value = j.subject || ""; $("#fuBody").value = j.body || "";
  const mailto = () => `mailto:${encodeURIComponent($("#fuTo").value.trim())}?subject=${encodeURIComponent($("#fuSubject").value)}&body=${encodeURIComponent($("#fuBody").value)}`;
  $("#fuMail").href = mailto();
  for (const id of ["#fuTo", "#fuSubject", "#fuBody"]) $(id).oninput = () => { $("#fuMail").href = mailto(); };
  $("#fuTb").hidden = !S.mailopen;
  const app = k => t(k).replace("{app}", S.mailapp || "Thunderbird");
  $("#fuTb").textContent = app(application && j.attachments?.length && S.mailattach ? "fu_tb_files" : "fu_tb");
  $("#fuTb").onclick = async () => {
    try {
      const r = await postJson("/api/compose", {path, to: $("#fuTo").value.trim(), subject: $("#fuSubject").value, body: $("#fuBody").value, attach: application});
      msg(app("fu_tb_done") + (r.attached.length ? ` (${r.attached.join(", ")})` : "") + (r.unattached?.length ? `. ${t("fu_tb_attach")}: ${r.unattached.join(", ")}` : ""));
    } catch (e) { msg(t("error") + e.message, true); }
  };
  $("#fuFolder").hidden = !(application && j.attachments?.length);
  $("#fuFolder").onclick = () => postJson("/api/folder", {path}).catch(e => msg(t("error") + e.message, true));
  $("#fuCopy").onclick = () => navigator.clipboard.writeText(`${$("#fuSubject").value}\n\n${$("#fuBody").value}`).then(() => msg(t("copied")), e => msg(t("error") + e.message, true));
  $("#fuNote").onclick = async () => {
    if (dossier?.path !== path) await openDossier(path);
    dossier.d.events.unshift({date: todayIso(), time: "", type: "note", title: $("#fuSubject").value || t("fu_title"), text: $("#fuBody").value});
    sortEvents(dossier.d.events);
    if (await saveDossier(true)) { msg(t("fu_saved")); renderDossier(); $("#followup").classList.remove("on"); }
  };
  $("#followup").classList.add("on"); $("#fuBody").focus();
}

// ---------- Statistics ----------
function renderStats() {
  const el = $("#pstats"), all = pitems, n = all.length;
  if (!n) { el.innerHTML = `<p class="muted">${t("st_none")}</p>`; return; }
  const replied = all.filter(i => !["sent", "no_reply"].includes(i.phase) || i.first_reply), interview = all.filter(i => ["interview", "offer"].includes(i.phase));
  const offer = all.filter(i => i.phase === "offer"), rejected = all.filter(i => i.phase === "rejected");
  const days = all.filter(i => i.first_reply && i.since).map(i => daysSince(i.since) - daysSince(i.first_reply)).filter(d => d >= 0).sort((a, b) => a - b);
  const median = days.length ? days[Math.floor(days.length / 2)] : null;
  const pct = (k, of = n) => (of ? Math.round(k / of * 100) : 0) + " %";
  const tile = (v, label, sub = "") => `<div class="pcard stat"><span>${label}</span><b>${v}</b><small>${sub}</small></div>`;
  const of = k => t("st_of").replace("{k}", k).replace("{n}", n);
  const bar = (k, all) => `<span class="track"><i style="width:${all ? k / all * 100 : 0}%"></i></span>`;
  const step = (label, k) => `<span>${label}</span>${bar(k, n)}<b>${k}</b><small>${pct(k)}</small>`;
  const phases = PHASES.map(p => [p, all.filter(i => i.phase === p).length]).filter(([, k]) => k);
  const notes = ["A", "B", "C", ""].map(g => [g, all.filter(i => (i.note || "") === g)]).filter(([, l]) => l.length);
  const cell = (l, set) => { const k = l.filter(i => set.includes(i)).length; return `<td><div class="cellbar">${bar(k, l.length)}<span>${k}</span></div></td>`; };
  el.innerHTML = `<div class="stgrid">${tile(n, t("st_sent"))}${tile(pct(replied.length), t("st_replied"), of(replied.length))}${tile(pct(interview.length), t("st_interview"), of(interview.length))}` +
    `${tile(offer.length, t("st_offer"))}${tile(rejected.length, t("st_rejected"))}${tile(median ?? "–", t("st_reply_days"))}</div>` +
    `<section class="pcard pad"><h3>${t("st_now")}</h3><div class="stack">${phases.map(([p, k]) => `<i data-phase="${p}" style="flex-grow:${k}" title="${t("ph_" + p)}: ${k}"></i>`).join("")}</div>` +
    `<div class="legend">${phases.map(([p, k]) => `<span data-phase="${p}">${t("ph_" + p)} <b>${k}</b></span>`).join("")}</div></section>` +
    `<div class="stcols"><section class="pcard pad"><h3>${t("st_funnel")}</h3><div class="funnel">${step(t("st_sent"), n)}${step(t("st_replied"), replied.length)}${step(t("st_interview"), interview.length)}${step(t("st_offer"), offer.length)}</div></section>` +
    `<section class="pcard pad"><h3>${t("st_by_note")}</h3><table class="sttab"><thead><tr><th>${t("st_note")}</th><th>${t("st_sent")}</th><th>${t("st_replied")}</th><th>${t("st_interview")}</th></tr></thead><tbody>` +
    notes.map(([g, l]) => `<tr><td>${g ? `<i class="score ${g}">${g}</i>` : t("st_no_note")}</td><td>${l.length}</td>${cell(l, replied)}${cell(l, interview)}</tr>`).join("") + `</tbody></table></section></div>`;
}

// ---------- Reminders: browser notifications for today's and tomorrow's dates while the board is open ----------
const NOTIFIED = "rv-notified";
async function checkReminders() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  if (!pitems.length) pitems = await api("/api/pipeline").catch(() => []);
  const today = todayIso(), tomorrow = new Date(Date.now() + 864e5).toLocaleDateString("sv-SE");
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem(NOTIFIED)) || []; } catch {}
  for (const e of allDates().filter(e => e.date === today || e.date === tomorrow)) {
    const id = `${e.path}|${e.date}|${e.time}|${e.title}|${e.date === today}`;
    if (seen.includes(id)) continue;
    new Notification(`${t(e.date === today ? "notify_today" : "notify_tomorrow")}${e.time ? " " + e.time : ""}: ${t(typeKey(e.type))}`, {body: `${e.company}${e.title ? ", " + e.title : ""}`, tag: id});
    seen.push(id);
  }
  try { localStorage.setItem(NOTIFIED, JSON.stringify(seen.slice(-200))); } catch {}
}
$("#pNotify").onclick = async () => {
  if (!("Notification" in window)) { msg(t("notify_denied"), true); return; }
  const p = await Notification.requestPermission();
  if (p === "granted") { msg(t("notify_on")); checkReminders(); } else msg(t("notify_denied"), true);
};
setInterval(checkReminders, 10 * 60 * 1000);
setTimeout(checkReminders, 5000);

// ---------- Calendar export (.ics) ----------
function icsDownload(path, upcoming) {
  location.href = "/calendar.ics?download=1" + (path ? "&path=" + encodeURIComponent(path) : "") + (upcoming ? "&upcoming=1" : "");
}
// ---------- Wiring ----------
// the menus of this view (calendar, dossier); true when one was open
function closeMenu() {
  const m = $("#pipe .menu.open");
  if (!m) return false;
  m.classList.remove("open"); m.firstElementChild.ariaExpanded = "false";
  if (m.contains(document.activeElement)) m.firstElementChild.focus();
  return true;
}
document.addEventListener("click", e => {
  const b = e.target.closest("#pipe .menubtn"), was = b?.parentElement.classList.contains("open");
  closeMenu();
  if (b && !was) { b.parentElement.classList.add("open"); b.ariaExpanded = "true"; }
});
$("#pipe").addEventListener("keydown", e => { if (e.key === "Escape" && closeMenu()) e.stopPropagation(); });
for (const b of $$("#pseg button")) b.onclick = () => { pview = b.dataset.pv; renderPipe(); };
$("#pIcsAll").onclick = () => icsDownload("", true);
// a calendar app on this computer can subscribe to the board's calendar and stays up to date while the board runs
$("#pSub").onclick = () => { const url = location.origin + "/calendar.ics"; navigator.clipboard.writeText(url).then(() => msg(t("p_subscribe_done").replace("{url}", url)), () => msg(url)); };
$("#pReload").onclick = () => fail(loadPipe().then(() => msg(t("list_reloaded"))));
$("#pempty button").onclick = () => setView("letters");
// drop an .eml anywhere on the dossier
$("#dossier").ondragover = e => { if (dossier && [...e.dataTransfer.items].some(i => i.kind === "file")) { e.preventDefault(); $("#dossier").classList.add("over"); } };
$("#dossier").ondragleave = e => { if (!$("#dossier").contains(e.relatedTarget)) $("#dossier").classList.remove("over"); };
$("#dossier").ondrop = e => { const f = e.dataTransfer.files[0]; $("#dossier").classList.remove("over"); if (f) { e.preventDefault(); importEml(f); } };
