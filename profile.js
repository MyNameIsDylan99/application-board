// ---------- Profile: details, documents, profile text, templates ----------
// Uses the helpers from app.js ($, $$, t, api, postJson, msg, toast, esc, fmtSize, diffLines, MD, S).
// The API uses the English keys of the profile (name, town, files, document_folders, templates, ...).
const AI_BUTTON = {profile: "pr_profil_ai", style: "pr_stil_ai", cv: "pr_cv_ai"};  // profile files with an AI suggestion
const TEXT_FIELDS = ["name", "town", "email", "phone", "address", "photo", "signature"];
const FILE_KEYS = ["profile", "style", "search_profile", "grading", "cv"];
let prof = null, profLoaded = false, prFile = "profile", prMtime = "", prDirty = false;
const prEd = CodeMirror($("#prEditor"), {keyMap: "vim", mode: MD, lineWrapping: true, lineNumbers: true});
prEd.on("change", () => { if (!prEd.__loading) { prDirty = true; $("#prDirty").hidden = false; } });

function profileSection(id) {
  for (const b of $$("#prnav button")) b.classList.toggle("on", b.dataset.psec === id);
  for (const s of $$("#profile section[data-psec]")) s.hidden = s.dataset.psec !== id;
  if (id === "text") setTimeout(() => prEd.refresh());
  if (id === "documents") loadDocuments();
  if (id === "templates") loadTemplates();
  if (id === "guide") openGuide();
  nudgeSoon();
}
for (const b of $$("#prnav button")) b.onclick = () => profileSection(b.dataset.psec);

async function loadProfile() {
  const d = await api("/api/profile").catch(e => (msg(t("error") + e.message, true), null));
  if (!d) return;
  prof = d.profile; profLoaded = true;
  const f = $("#prForm");
  for (const k of TEXT_FIELDS) f[k].value = prof[k] || "";
  f.rules.value = (prof.rules || []).join("\n");
  f.swiss_ss.checked = !!prof.swiss_ss;
  const rc = prof.rule_check || {};
  f.rc_min.value = rc.words_min || 0; f.rc_max.value = rc.words_max || 0; f.rc_chars.value = (rc.chars || []).join("\n");
  f.dn_cover_letter.value = prof.file_names.cover_letter; f.dn_cv.value = prof.file_names.cv;
  for (const k of FILE_KEYS) f["df_" + k].value = prof.files[k];
  setTags($("#prFolders"), (prof.document_folders || []).map(o => o.category && o.category !== o.path.split("/").pop() ? `${o.path}: ${o.category}` : o.path));
  for (const k of ["photo", "signature"]) imagePreview(k);
  for (const [k, v] of Object.entries(d.files)) {
    const opt = $(`#prFileSelect option[value="${k}"]`);
    if (opt) opt.textContent = `${t("pr_f_" + k)} · ${v.path}${v.exists ? "" : " (" + t("pr_new") + ")"}`;
  }
  $("#prCategory").innerHTML = d.categories.map(k => `<option value="${k}">${t("kat_" + k)}</option>`).join("");
  if (!prMtime && !prDirty) loadFile(prFile);
}
function imagePreview(k) {
  const v = $("#prForm")[k].value.trim(), img = $(`#pr_${k}_img`);
  img.hidden = !v; if (v) img.src = "/doc?path=" + encodeURIComponent(v) + "&v=" + Date.now();
}
$("#prForm").photo.oninput = () => imagePreview("photo");
$("#prForm").signature.oninput = () => imagePreview("signature");
for (const k of ["photo", "signature"]) $(`#pr_${k}_file`).onchange = async e => {
  const file = e.target.files[0]; e.target.value = "";
  if (!file) return;
  const rel = await upload(file, "other");
  if (rel) { $("#prForm")[k].value = rel; imagePreview(k); }
};

$("#prForm").onsubmit = async e => {
  e.preventDefault();
  const f = e.target;
  const body = {rules: f.rules.value.split("\n"), swiss_ss: f.swiss_ss.checked,
    rule_check: {words_min: +f.rc_min.value || 0, words_max: +f.rc_max.value || 0, chars: f.rc_chars.value.split("\n").filter(z => z !== "")},
    file_names: {cover_letter: f.dn_cover_letter.value, cv: f.dn_cv.value},
    files: Object.fromEntries(FILE_KEYS.map(k => [k, f["df_" + k].value])),
    document_folders: getTags($("#prFolders")).map(z => {
      const i = z.lastIndexOf(":"); return i > 0 ? {path: z.slice(0, i).trim(), category: z.slice(i + 1).trim()} : {path: z, category: ""};
    })};
  for (const k of TEXT_FIELDS) body[k] = f[k].value;
  try { await postJson("/api/profile", body); msg(t("saved")); prMtime = ""; await loadProfile(); S = await api("/api/settings"); rules(); }
  catch (err) { msg(t("error") + err.message, true); }
};

// ---------- Documents ----------
const readBase64 = file => new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result.split(",")[1]); r.onerror = fail; r.readAsDataURL(file); });
async function upload(file, category) {
  if (file.size > 30 * 1024 * 1024) { msg(t("pr_too_big"), true); return null; }
  try { const r = await postJson("/api/document", {category, name: file.name, data: await readBase64(file)}); return r.rel; }
  catch (e) { msg(t("error") + e.message, true); return null; }
}
async function uploadMany(files) {
  const category = $("#prCategory").value; let n = 0;
  for (const f of files) if (await upload(f, category)) n++;
  if (n) { msg(`${n} ${t("pr_uploaded")}`); loadDocuments(); }
}
$("#prFiles").onchange = e => { uploadMany([...e.target.files]); e.target.value = ""; };
const zone = $("#prDrop");
zone.ondragover = e => { e.preventDefault(); zone.classList.add("over"); };
zone.ondragleave = () => zone.classList.remove("over");
zone.ondrop = e => { e.preventDefault(); zone.classList.remove("over"); uploadMany([...e.dataTransfer.files]); };

async function loadDocuments() {
  const el = $("#prDocList");
  const docs = await api("/api/documents").catch(e => (el.textContent = t("error") + e.message, null));
  if (!docs) return;
  const groups = {};
  for (const d of docs) (groups[d.category] ||= []).push(d);
  $("#prDocCount").textContent = `${docs.length} ${t("pr_documents")}, ${docs.filter(d => d.text).length} ${t("pr_readable")}`;
  el.innerHTML = Object.keys(groups).length ? Object.entries(groups).map(([k, rows]) => `<h3 class="grp">${esc(t("kat_" + k) === "kat_" + k ? k : t("kat_" + k))} (${rows.length})</h3>` +
    `<table class="doctab">` + rows.map(d => `<tr><td><a href="/doc?path=${encodeURIComponent(d.rel)}" target="_blank" rel="noopener">${esc(d.name)}</a>` +
      `<small>${esc(d.folder)}${d.linked ? " · " + t("pr_linked") : ""}</small></td><td class="num">${fmtSize(d.size)}</td><td class="num">${esc(d.mtime)}</td>` +
      `<td class="acts">${d.text ? `<button data-text="${esc(d.rel)}">${t("pr_text")}</button>` : ""}${d.linked ? "" : `<button data-del="${esc(d.rel)}" title="${t("pa_delete")}">✕</button>`}</td></tr>`).join("") + `</table>`).join("")
    : `<p class="muted">${t("pr_no_docs")}</p>`;
  for (const b of el.querySelectorAll("[data-text]")) b.onclick = () => docText(b.dataset.text);
  for (const b of el.querySelectorAll("[data-del]")) b.onclick = () => toast(`${t("pr_really")}: ${b.dataset.del.split("/").pop()}`, true, {label: t("pa_delete"), fn: async () => {
    try { await postJson("/api/document/delete", {rel: b.dataset.del}); msg(t("pa_deleted")); loadDocuments(); } catch (e) { msg(t("error") + e.message, true); }
  }});
}
async function docText(rel) {
  const d = await api("/api/document/text?path=" + encodeURIComponent(rel)).catch(e => (msg(t("error") + e.message, true), null));
  if (!d) return;
  $("#fbhist .sheet").innerHTML = `<div class="shead"><h2>${esc(rel.split("/").pop())}</h2><button class="close">${t("toast_close")}</button></div>` +
    `<p class="hint">${t("pr_text_hint")}</p><pre class="doctext">${esc(d.text) || `<i>${t("pr_no_text")}</i>`}</pre>`;
  $("#fbhist").classList.add("on");
  $("#fbhist .close").onclick = () => $("#fbhist").classList.remove("on");
}

// ---------- Profile text: profil.md, stil.md, suchprofil.md, bewertung.md, lebenslauf.md ----------
async function loadFile(key) {
  if (prDirty && !(await saveFile())) return false;
  const d = await api("/api/profile/file?key=" + key).catch(e => (msg(t("error") + e.message, true), null));
  if (!d) return false;
  prFile = key; prMtime = d.mtime;
  prEd.__loading = true; prEd.setValue(d.content); prEd.clearHistory(); prEd.__loading = false;
  prDirty = false; $("#prDirty").hidden = true; $("#prFileSelect").value = key;
  $("#bPrSuggest").hidden = !AI_BUTTON[key];
  if (AI_BUTTON[key]) $("#bPrSuggest").textContent = t(AI_BUTTON[key]);
  showSuggestion(null);
  const j = await jobState("suggestion", key);
  if (j.state === "running") waitForSuggestion(key);
  nudgeSoon();
  return true;
}
async function saveFile() {
  try {
    const r = await postJson("/api/profile/file", {key: prFile, content: prEd.getValue(), mtime: prMtime});
    prMtime = r.mtime; prDirty = false; $("#prDirty").hidden = true; msg(t("saved")); return true;
  } catch (e) { msg(e.status === 409 ? t("conflict") : t("error") + e.message, true); return false; }
}
$("#prFileSelect").onchange = async e => { if (!(await loadFile(e.target.value))) e.target.value = prFile; };
$("#bPrSave").onclick = saveFile;
prEd.setOption("extraKeys", {"Ctrl-S": saveFile, "Cmd-S": saveFile});
{  // :w in the profile editor saves the profile file, otherwise the letter as before
  const saveLetter = CodeMirror.commands.save;
  CodeMirror.commands.save = cm => cm === prEd ? saveFile() : saveLetter(cm);
}

$("#bPrSuggest").onclick = async () => {
  const kind = prFile;
  if (prDirty && !(await saveFile())) return;
  try { await postJson("/api/profile/suggestion", {kind}); } catch (e) { msg(t("error") + e.message, true); return; }
  waitForSuggestion(kind);
};
async function waitForSuggestion(kind) {
  $("#bPrSuggest").disabled = true; $("#bPrSuggest").textContent = t("pr_ai_working");
  const done = runningToast(t("pr_ai_started"), "suggestion", kind);
  const j = await waitJob("suggestion", kind, 2500);
  done();
  $("#bPrSuggest").disabled = false; $("#bPrSuggest").textContent = t(AI_BUTTON[kind]);
  if (j.state === "cancelled") return;
  if (j.state === "error") { msg(t("error") + j.text, true); return; }
  if (kind === prFile) showSuggestion(j); else msg(t("pr_suggestion_ready"));
}
function showSuggestion(j) {
  const el = $("#prSuggestion");
  el.hidden = !j;
  if (!j) { el.innerHTML = ""; return; }
  el.innerHTML = `<h3>${t("pr_suggestion")}</h3>${j.summary ? `<div class="md">${md(j.summary)}</div>` : ""}` +
    `<pre class="diffbox">${diffHtml(prEd.getValue(), j.new)}</pre>` +
    `<div class="btns"><button class="primary" id="bPrAccept">${t("accept")}</button><button id="bPrDiscard">${t("lr_discard")}</button></div>`;
  $("#bPrAccept").onclick = async () => {
    prEd.setValue(j.new);  // lands as a change in the editor, Ctrl+Z undoes it
    if (await saveFile()) showSuggestion(null);
  };
  $("#bPrDiscard").onclick = () => showSuggestion(null);
  nudgeSoon();
}

// ---------- Templates: cover letter and CV ----------
let tplData = null;
async function loadTemplates() {
  tplData = await api("/api/templates").catch(e => (msg(t("error") + e.message, true), null));
  if (!tplData) return;
  for (const card of $$(".tplcard")) {
    const kind = card.dataset.kind, chosen = tplData.chosen[kind] || "";
    const own = tplData.list.filter(v => v.kind === kind);
    card.querySelector(".tplselect").innerHTML = `<button><selectedcontent></selectedcontent></button><option value="">${t("tpl_auto")}</option>` +
      own.map(v => `<option value="${esc(v.rel)}" ${v.rel === chosen ? "selected" : ""}>${v.check.ok ? "✓" : "✗"} ${esc(v.rel)}</option>`).join("");
    card.querySelector(".tpllayouts").innerHTML = tplData.layouts.map(k => `<button data-layout="${k}">${esc(t("layout_" + k))}</button>`).join(" ");
    showTemplate(card);
  }
  for (const b of $$(".tpllayouts button")) b.onclick = () => generateTemplate(b.closest(".tplcard").dataset.kind, b.dataset.layout, b);
}
function activeTemplate(kind) {
  // the chosen one, otherwise the newest earlier file (finalizing searches the same way, here without the language)
  const chosen = tplData.chosen[kind];
  return tplData.list.find(v => v.rel === chosen) || tplData.list.find(v => v.kind === kind && v.source === "application") || null;
}
async function showTemplate(card) {
  const kind = card.dataset.kind, v = activeTemplate(kind);
  const ul = card.querySelector(".tplcheck"), frame = card.querySelector(".tplpreview"), pdf = card.querySelector(".tplpdf");
  ul.innerHTML = v ? (tplData.chosen[kind] ? "" : `<li class="muted">${t("tpl_auto_is")} ${esc(v.rel)}</li>`) +
    v.check.points.map(([ok, s]) => `<li class="${ok ? "ok" : "err"}">${ok ? "✓" : "✗"} ${esc(s)}</li>`).join("")
    : `<li class="err">✗ ${t("tpl_none_" + kind)}</li>`;
  frame.hidden = pdf.hidden = true;
  if (!v) return;
  try {
    const r = await api("/api/templates/preview?path=" + encodeURIComponent(v.rel));
    const url = "/doc?path=" + encodeURIComponent(r.pdf) + "&v=" + Date.now();
    frame.src = url + "#toolbar=0&view=FitH"; pdf.href = url; frame.hidden = pdf.hidden = false;
  } catch (e) { ul.insertAdjacentHTML("beforeend", `<li class="err">✗ ${esc(e.message)}</li>`); }
}
for (const card of $$(".tplcard")) {
  const kind = card.dataset.kind;
  card.querySelector(".tplselect").onchange = async e => {
    try { await postJson("/api/profile", {templates: {...tplData.chosen, [kind]: e.target.value}}); msg(t("saved")); await loadTemplates(); }
    catch (err) { msg(t("error") + err.message, true); }
  };
  card.querySelector("input[type=file]").onchange = async e => {
    const file = e.target.files[0]; e.target.value = "";
    if (!file) return;
    try { templateAdded(kind, await postJson("/api/templates/upload", {kind, name: file.name, data: await readBase64(file)})); }
    catch (err) { msg(t("error") + err.message, true); }
  };
}
async function generateTemplate(kind, layout, button) {
  button.disabled = true;
  try { templateAdded(kind, await postJson("/api/templates/generate", {kind, layout})); }
  catch (e) { msg(t("error") + e.message, true); }
  button.disabled = false;
}
async function templateAdded(kind, r) {
  // a new template that works becomes the active one right away
  if (r.check.ok) { await postJson("/api/profile", {templates: {...tplData.chosen, [kind]: r.rel}}).catch(() => {}); msg(`${r.rel}: ${t("tpl_activated")}`); }
  else msg(`${r.rel}: ${r.check.points.filter(p => !p[0]).map(p => p[1]).join("; ")}`, true);
  await loadTemplates();
}

$("#bTplCvContent").onclick = async () => { profileSection("text"); await loadFile("cv"); };

// ---------- First setup: create or open a data folder ----------
let setupMode = "new";
function showSetup(info) {
  $("#setupPath").value = info.suggestion;
  $("#setup").classList.add("on");
  const mode = m => {
    setupMode = m;
    for (const b of $$("#setupMode button")) b.classList.toggle("on", b.dataset.m === m);
    $("#setupNewFields").hidden = m !== "new"; $("#setupDirs").hidden = m !== "open";
    $("#setupError").textContent = "";
    if (m === "open") setupBrowse($("#setupPath").value.replace(/\/Bewerbungen\/?$/, "") || info.home);
  };
  for (const b of $$("#setupMode button")) b.onclick = () => mode(b.dataset.m);
  mode("new");
  $("#setupName").focus();
}
async function setupBrowse(path) {
  // simple folder picker: click subfolders, data folders (applications/ or Bewerbungen/) are marked
  const d = await api("/api/dirs?path=" + encodeURIComponent(path)).catch(e => ($("#setupError").textContent = e.message, null));
  if (!d) return;
  $("#setupPath").value = d.path;
  $("#setupDirs").innerHTML = (d.parent ? `<button data-p="${esc(d.parent)}">↑ ..</button>` : "") +
    d.dirs.map(x => `<button data-p="${esc(d.path + "/" + x.name)}" class="${x.ok ? "ok" : ""}">${esc(x.name)}${x.ok ? " ✓" : ""}</button>`).join("") +
    (d.ok ? `<p class="ok">${t("su_fits")}</p>` : `<p class="muted">${t("su_look")}</p>`);
  for (const b of $$("#setupDirs button")) b.onclick = () => setupBrowse(b.dataset.p);
}
$("#setupPath").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); setupMode === "open" ? setupBrowse(e.target.value) : $("#setupGo").click(); } };
$("#setupGo").onclick = async () => {
  const body = {mode: setupMode, path: $("#setupPath").value, name: $("#setupName").value, email: $("#setupEmail").value, town: $("#setupTown").value};
  $("#setupGo").disabled = true; $("#setupError").textContent = "";
  try {
    await postJson("/api/setup", body);
    try { if (setupMode === "new") localStorage.setItem("rv-first-start", "1"); } catch {}
    location.reload();
  } catch (e) { $("#setupError").textContent = e.message; $("#setupGo").disabled = false; }
};

// ---------- First steps (on top of the profile until everything is done) ----------
async function firstSteps() {
  const el = $("#prSteps");
  const [docs, tpl, profileFile, runs] = await Promise.all([api("/api/documents").catch(() => []), api("/api/templates").catch(() => null),
    api("/api/profile/file?key=profile").catch(() => ({content: ""})), api("/api/search/runs").catch(() => [])]);
  const aiOk = flag("rv-ai-ok"), noAi = flag("rv-ai-skip") && !aiOk;  // rv-ai-ok: a provider test worked; rv-ai-skip: "without AI"
  const steps = [  // [place for goTo, done, text]
    ["ai", aiOk || noAi, noAi ? "fs_ai_skipped" : "fs_ai"],
    ["details", !!(prof?.name && prof?.email), "fs_details"],
    ["documents", docs.length > 0, "fs_documents"],
    // the placeholder text of the example folder (German or English) does not count as a profile
    ["text", profileFile.content.trim().length > 200 && !/Grundlage für alle Briefe\. Die KI nimmt nur Fakten von hier|Basis for all letters\. The AI only takes facts from here/.test(profileFile.content), noAi ? "fs_profile_self" : "fs_profile"],
    ["templates", !!tpl?.list.some(v => v.kind === "cover_letter" && v.check.ok), "fs_template"],
    ["search", runs.length > 0, "fs_search"],
  ];
  el.hidden = stepsOff() || steps.every(s => s[1]);
  el.innerHTML = `<h3>${t("fs_title")}</h3><ol>` + steps.map(([id, ok, k], i) => `<li class="${ok ? "ok" : ""}"><button data-step="${i}">${ok ? "✓" : "○"} ${t(k)}</button>` +
    (id === "ai" && !ok ? ` <button class="fsskip">${t("fs_skip")}</button>` : "") + `</li>`).join("") +
    `</ol>${noAi ? "" : `<button class="gdstart">✦ ${t("fs_guide")}</button>`}<p class="hint">${t("fs_tip")} <button class="fsoff">${t("fs_off")}</button></p>`;
  for (const b of el.querySelectorAll("[data-step]")) b.onclick = () => goTo(steps[b.dataset.step][0]);
  if (el.querySelector(".gdstart")) el.querySelector(".gdstart").onclick = () => profileSection("guide");
  if (el.querySelector(".fsskip")) el.querySelector(".fsskip").onclick = skipAi;
  el.querySelector(".fsoff").onclick = () => { try { localStorage.setItem("rv-steps-off", "1"); } catch {} el.hidden = true; nudge(); };
  return el.hidden ? null : steps.find(s => !s[1])?.[0];  // the first open step
}

// ---------- Onboarding: the next element to click for the first open step pulses ----------
// From wherever the person is: the side bar, then the section, then the field or button of the step.
let nudgeSeq = 0, nudgeTimer = null;
function flag(k) { try { return !!localStorage.getItem(k); } catch { return false; } }
const stepsOff = () => flag("rv-steps-off");
// "Without AI": the tasks that have a way without AI use it (unrated jobs, letter frames, fixed checks only)
async function skipAi() {
  try { localStorage.setItem("rv-ai-skip", "1"); } catch {}
  await setSetting({tasks: {rate: "", draft: "", check: "", facts: ""}});
  msg(t("fs_skipped_msg"));
}
function nudgeTarget(step) {
  const psec = $("#prnav button.on")?.dataset.psec, sec = $("#snav button.on")?.dataset.sec;
  if (step === "ai") return view !== "settings" ? "#bSettings" : sec !== "ai" ? '#snav [data-sec="ai"]' : "#plist .prov .test";
  if (step === "search") return view !== "jobs" ? '#rail [data-view="jobs"]' : !$("#jrun").hidden ? null : $("#jconfig").hidden ? "#bJConfig" : "#bJStartTop";
  if (view !== "profile") return '#rail [data-view="profile"]';
  if (psec === "guide") return null;  // the AI guide leads by itself
  if (psec !== step) return `#prnav [data-psec="${step}"]`;
  if (step === "details") { const f = $("#prForm"); return !f.name.value.trim() ? "#prForm [name=name]" : !f.email.value.includes("@") ? "#prForm [name=email]" : "#prForm .btns .primary"; }
  if (step === "documents") return "#prDrop";
  if (step === "text") return prFile !== "profile" ? "#prFileSelect" : !$("#prSuggestion").hidden ? "#bPrAccept" : flag("rv-ai-ok") ? "#bPrSuggest" : "#prEditor";
  if (step === "templates") return '.tplcard[data-kind="cover_letter"] .tpllayouts button';
}
async function nudge() {
  const seq = ++nudgeSeq;
  let step = null;
  if (!stepsOff() && !$("#setup").classList.contains("on")) {
    try { if (!profLoaded) await loadProfile(); step = await firstSteps(); } catch {}
  }
  if (seq !== nudgeSeq) return;  // a newer call is on its way
  for (const el of $$(".nudge")) el.classList.remove("nudge");
  const sel = step && nudgeTarget(step);
  if (sel) $(sel)?.classList.add("nudge");
  // once the AI works, the offer of the AI guide pulses too, until the guide was used
  if (step && flag("rv-ai-ok") && view === "profile" && $("#prnav button.on")?.dataset.psec !== "guide" && !guideLog.length) $("#prSteps .gdstart")?.classList.add("nudge");
}
function nudgeSoon() { clearTimeout(nudgeTimer); nudgeTimer = setTimeout(nudge, 250); }

function openProfile() {
  if (!profLoaded) loadProfile().then(firstSteps); else firstSteps();
  profileSection($("#prnav button.on")?.dataset.psec || "details");
}

// ---------- AI guide: a conversation that proposes changes; only "Apply" writes them (guide.py) ----------
const GO = {ai: () => { setView("settings"); showSec("ai"); }, search: () => { setView("jobs"); setPane("config"); }};
const goTo = to => (GO[to] || (() => { setView("profile"); profileSection(to); }))();
let guideLog = [], guideWaiting = false;  // [{role: "user"|"guide", text, actions: [{type, ..., old, done}]}]
try { guideLog = JSON.parse(localStorage.getItem("rv-guide") || "[]"); } catch {}
const saveGuide = () => { try { localStorage.setItem("rv-guide", JSON.stringify(guideLog)); } catch {} };
const asText = v => v && typeof v === "object" ? (Array.isArray(v) ? v.map(asText).join(", ") : Object.entries(v).map(([k, x]) => `${k}: ${asText(x)}`).join("; ")) : String(v ?? "");
const asLines = o => Object.entries(o).map(([k, v]) => k === "fields" ? v.map(f => `${f.name}: ${asText(f.terms)}`).join("\n") : `${k}: ${asText(v)}`).join("\n");

function actionHtml(a, i, k) {
  const ids = `data-i="${i}" data-k="${k}"`;
  if (a.type === "go") return `<div class="btns"><button data-act="go" ${ids}>${esc(a.label || t("gd_go"))} →</button></div>`;
  const title = a.type === "file" ? `${t("gd_a_file")}: ${t("pr_f_" + a.key)}` : t("gd_a_" + a.type);
  const body = a.type === "file" ? diffHtml(a.old, a.content) : a.type === "template" ? esc(t("gd_layout_" + a.layout)) : diffHtml(asLines(a.old), asLines(a.values));
  const foot = a.done ? `<span class="hint">${t(a.done === "applied" ? "gd_applied" : "gd_discarded")}</span>`
    : `<button class="primary" data-act="apply" ${ids}>${t("accept")}</button><button data-act="discard" ${ids}>${t("lr_discard")}</button>`;
  return `<div class="gact"><h4>${esc(title)}</h4>${a.type === "template" ? `<p>${body}</p>` : `<pre class="diffbox">${body}</pre>`}<div class="btns">${foot}</div></div>`;
}
function renderGuide() {
  const el = $("#gdLog");
  el.innerHTML = `<div class="gmsg guide"><div class="md">${md(t("gd_hello"))}</div></div>` + guideLog.map((m, i) => m.role === "user"
    ? `<div class="gmsg user">${esc(m.text)}</div>`
    : `<div class="gmsg guide"><div class="md">${md(m.text)}</div>${(m.actions || []).map((a, k) => actionHtml(a, i, k)).join("")}</div>`).join("");
  for (const b of el.querySelectorAll("[data-act]")) b.onclick = () => guideAction(+b.dataset.i, +b.dataset.k, b.dataset.act);
  el.scrollTop = el.scrollHeight;
}
async function applyAction(a) {
  if (a.type === "details") { await postJson("/api/profile", a.values); await loadProfile(); }
  else if (a.type === "file") {
    if (prFile === a.key && prDirty) throw new Error(t("gd_dirty"));
    const cur = await api("/api/profile/file?key=" + a.key);
    if (cur.content !== a.old) throw new Error(t("gd_stale"));  // changed since the proposal: the diff would lie
    await postJson("/api/profile/file", {key: a.key, content: a.content, mtime: cur.mtime});
    if (prFile === a.key) { prMtime = ""; await loadFile(a.key); }
  } else if (a.type === "search") { jcfg = await postJson("/api/search/config", a.values); renderConfig(); }
  else if (a.type === "template") {
    const r = await postJson("/api/templates/generate", {kind: "cover_letter", layout: a.layout});
    if (!r.check.ok) throw new Error(t("gd_tpl_fail"));
    const tp = await api("/api/templates");
    await postJson("/api/profile", {templates: {...tp.chosen, cover_letter: r.rel}});
  }
}
async function guideAction(i, k, act) {
  const a = guideLog[i].actions[k];
  if (act === "go") return goTo(a.to);
  if (act === "apply") try { await applyAction(a); } catch (e) { msg(t("error") + e.message, true); return; }
  a.done = act === "apply" ? "applied" : "discarded"; saveGuide(); renderGuide();
  if (act === "apply") { msg(t("saved")); firstSteps(); }
}
async function guideSend() {
  const text = $("#gdInput").value.trim();
  if (!text || guideWaiting) return;
  guideLog.push({role: "user", text}); $("#gdInput").value = ""; saveGuide(); renderGuide();
  try { await postJson("/api/guide", {messages: guideLog.map(m => ({role: m.role, text: m.text}))}); }
  catch (e) { msg(t("error") + e.message, true); return; }
  waitForGuide();
}
async function waitForGuide() {
  guideWaiting = true; $("#gdBusy").hidden = false; $("#gdSend").disabled = true;
  const j = await waitJob("guide", "", 2000);
  guideWaiting = false; $("#gdBusy").hidden = true; $("#gdSend").disabled = false;
  if (j.state === "done") { guideLog.push({role: "guide", text: j.text, actions: j.actions}); saveGuide(); renderGuide(); }
  else if (j.state === "error") msg(t("error") + j.text, true);
}
async function openGuide() {
  renderGuide(); $("#gdInput").focus();
  if (!guideWaiting && (await jobState("guide", "")).state === "running") waitForGuide();  // e.g. after a reload
}
$("#gdSend").onclick = guideSend;
$("#gdInput").onkeydown = e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); guideSend(); } };
$("#gdCancel").onclick = () => cancelJob("guide", "");
$("#gdReset").onclick = () => { if (guideWaiting) return; guideLog = []; saveGuide(); renderGuide(); };
