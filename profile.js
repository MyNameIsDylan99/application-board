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
  $("#prRules").innerHTML = ""; for (const r of prof.rules || []) addRule(r);
  f.swiss_ss.checked = !!prof.swiss_ss;
  const rc = prof.rule_check || {}, on = !!(rc.words_min || rc.words_max);
  f.rc_on.checked = on; f.rc_min.value = on ? rc.words_min || 0 : 250; f.rc_max.value = on ? rc.words_max || NO_MAX : 400;
  syncSlide($("#prWords .slide")); setTags($("#prChars"), rc.chars);
  f.dn_cover_letter.value = prof.file_names.cover_letter; f.dn_cv.value = prof.file_names.cv;
  for (const k of FILE_KEYS) f["df_" + k].value = prof.files[k];
  for (const k of ["photo", "signature"]) imagePreview(k);
  formSaved = JSON.stringify(formBody()); formChanged();
  prFiles = d.files; showFileInfo();
  renderFolders(d.categories);
  if (!prMtime && !prDirty) loadFile(prFile);
}
function imagePreview(k) {
  const v = $("#prForm")[k].value.trim(), img = $(`#pr_${k}_img`);
  img.hidden = !v; $(`#pr_${k}_rm`).hidden = !v;
  if (v) img.src = "/doc?path=" + encodeURIComponent(v) + "&v=" + Date.now();
}
for (const k of ["photo", "signature"]) {
  const set = v => { $("#prForm")[k].value = v; imagePreview(k); formChanged(); };
  const take = async file => { const rel = file && await upload(file, "other"); if (rel) set(rel); };
  $("#prForm")[k].oninput = () => imagePreview(k);
  $(`#pr_${k}_img`).onerror = e => { e.target.hidden = true; };  // a missing file shows the empty tile
  $(`#pr_${k}_file`).onchange = e => { take(e.target.files[0]); e.target.value = ""; };
  $(`#pr_${k}_rm`).onclick = () => set("");
  dropTarget($(`#pr_${k}_file`).parentElement, files => take(files.find(x => x.type.startsWith("image/"))));
}
function dropTarget(el, fn) {
  el.ondragover = e => { e.preventDefault(); el.classList.add("over"); };
  el.ondragleave = () => el.classList.remove("over");
  el.ondrop = e => { e.preventDefault(); el.classList.remove("over"); fn([...e.dataTransfer.files]); };
}

// Writing rules: one row each. Enter opens the next one, Backspace in an empty one removes it.
function addRule(text = "", after = null) {
  const li = document.createElement("li");
  li.innerHTML = `<textarea rows="1" aria-label="${esc(t("pr_rule"))}" placeholder="${esc(t("pr_rule_ph"))}"></textarea><button type="button" class="x" aria-label="${esc(t("j_remove"))}">×</button>`;
  li.firstChild.value = text;
  after ? after.after(li) : $("#prRules").append(li);
  return li.firstChild;
}
$("#bRuleAdd").onclick = () => addRule().focus();
$("#prRules").onclick = e => { if (e.target.closest(".x")) { e.target.closest("li").remove(); $("#bRuleAdd").focus(); formChanged(); } };
$("#prRules").onkeydown = e => {
  const li = e.target.closest("li"), prev = li?.previousElementSibling;
  if (e.target.tagName !== "TEXTAREA" || e.isComposing) return;
  if (e.key === "Enter") { e.preventDefault(); if (e.target.value.trim()) addRule("", li).focus(); }
  else if (e.key === "Backspace" && !e.target.value) { e.preventDefault(); li.remove(); (prev?.firstChild || $("#bRuleAdd")).focus(); formChanged(); }
};

// File names: buttons insert the placeholders, the line below shows the result (as userprofile.file_name builds it)
for (const b of $$("#prForm [data-ph]")) b.onclick = () => {
  const i = b.parentElement.querySelector("input");
  i.setRangeText(b.dataset.ph, i.selectionStart, i.selectionEnd, "end"); i.focus(); formChanged();
};
const UMLAUTS = {ä: "ae", ö: "oe", ü: "ue", Ä: "Ae", Ö: "Oe", Ü: "Ue"};
const nameForFile = n => (n || "Application").replace(/[äöüÄÖÜ]/g, c => UMLAUTS[c]).normalize("NFKD").replace(/[^\x00-\x7f]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "Application";  // like userprofile._name_for_file
function namePreview() {
  const now = new Date(), v = {name: nameForFile($("#prForm").name.value), company: t("pr_ph_sample"), mmyy: String(now.getMonth() + 1).padStart(2, "0") + String(now.getFullYear()).slice(2)};
  for (const k of ["dn_cover_letter", "dn_cv"]) {
    const i = $("#prForm")[k], ok = i.value.includes("{company}");
    i.ariaInvalid = !ok; $("#p_" + k).className = "fnprev" + (ok ? "" : " err");
    $("#p_" + k).textContent = ok ? `→ ${i.value.replace(/\{(name|company|mmyy)\}/g, (_, x) => v[x])}.pdf` : t("pr_ph_need");
  }
}

// The form: what would be saved, compared with what is saved
const NO_MAX = 5000;  // the field's upper end stands for "no upper limit", stored as 0
let formSaved = null;
function formBody() {
  const f = $("#prForm"), on = f.rc_on.checked, max = +f.rc_max.value || 0;
  const body = {rules: $$("#prRules textarea").flatMap(x => x.value.split("\n")).map(x => x.trim()).filter(Boolean), swiss_ss: f.swiss_ss.checked,
    rule_check: {words_min: on ? +f.rc_min.value || 0 : 0, words_max: on && max < NO_MAX ? max : 0, chars: tagVals($("#prChars"))},
    file_names: {cover_letter: f.dn_cover_letter.value, cv: f.dn_cv.value},
    files: Object.fromEntries(FILE_KEYS.map(k => [k, f["df_" + k].value]))};
  for (const k of TEXT_FIELDS) body[k] = f[k].value;
  return body;
}
function formDirty() { return formSaved !== null && JSON.stringify(formBody()) !== formSaved; }
function formChanged() {
  const d = formDirty();
  $("#prWords").inert = !$("#prForm").rc_on.checked;
  $("#prFormState").textContent = d ? t("pr_unsaved") : ""; $("#bPrFormUndo").hidden = !d; $(".savebar").classList.toggle("dirty", d);
  namePreview();
}
for (const ev of ["input", "change", "click", "keydown", "focusout"]) $("#prForm").addEventListener(ev, () => setTimeout(formChanged));  // later: the tag field adds its tag first
$("#bPrFormUndo").onclick = () => loadProfile();
$("#prForm").onsubmit = async e => {
  e.preventDefault();
  getTags($("#prChars"));  // a typed, not yet added value counts
  try { await postJson("/api/profile", formBody()); msg(t("saved")); if (!prDirty) prMtime = ""; await loadProfile(); S = await api("/api/settings"); rules(); }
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
  const category = segVal($("#prCategory")); let n = 0;
  for (const f of files) if (await upload(f, category)) n++;
  if (n) { msg(`${n} ${t("pr_uploaded")}`); loadDocuments(); }
}
$("#prFiles").onchange = e => { uploadMany([...e.target.files]); e.target.value = ""; };
dropTarget($("#prDrop"), uploadMany);
setSeg($("#prCategory"), "cvs");
const catName = k => t("kat_" + k) === "kat_" + k ? k : t("kat_" + k);

// Linked folders: saved as soon as a row changes
let folderCats = [];
function renderFolders(categories) {
  folderCats = categories;
  $("#prFolders").innerHTML = "";
  for (const o of prof.document_folders || []) addFolder(o);
}
function addFolder(o = {path: "", category: ""}) {
  const d = document.createElement("div"), cats = [...new Set(["", ...folderCats, o.category || ""])];
  d.className = "frow";
  d.innerHTML = `<svg aria-hidden="true"><use href="#i-folder"/></svg><input list="prDirs" value="${esc(o.path)}" placeholder="${esc(t("pr_folder_ph"))}" aria-label="${esc(t("pr_folder"))}" spellcheck="false">` +
    `<select aria-label="${esc(t("pr_category"))}">${cats.map(k => `<option value="${esc(k)}" ${k === (o.category || "") ? "selected" : ""}>${esc(k ? catName(k) : t("pr_folder_cat"))}</option>`).join("")}</select>` +
    `<button type="button" class="x" aria-label="${esc(t("j_remove"))}">×</button>`;
  d.onchange = saveFolders;
  d.querySelector(".x").onclick = () => { d.remove(); saveFolders(); };
  $("#prFolders").append(d);
  return d;
}
async function saveFolders() {
  const list = $$("#prFolders .frow").map(d => ({path: d.querySelector("input").value.trim(), category: d.querySelector("select").value})).filter(o => o.path);
  if (JSON.stringify(list) === JSON.stringify(prof.document_folders || [])) return;
  try { await postJson("/api/profile", {document_folders: list}); prof.document_folders = list; msg(t("saved")); loadDocuments(); }
  catch (e) { msg(t("error") + e.message, true); }
}
$("#bFolderAdd").onclick = () => addFolder().querySelector("input").focus();

async function loadDocuments() {
  if (S.root) api("/api/dirs?path=" + encodeURIComponent(S.root)).then(d => { $("#prDirs").innerHTML = d.dirs.map(x => `<option value="${esc(x.name)}">`).join(""); }, () => {});
  const el = $("#prDocList");
  const docs = await api("/api/documents").catch(e => (el.textContent = t("error") + e.message, null));
  if (!docs) return;
  const groups = {};
  for (const d of docs) (groups[d.category] ||= []).push(d);
  $("#prDocCount").textContent = docs.length ? `${docs.length} ${t("pr_documents")}, ${docs.filter(d => d.text).length} ${t("pr_readable")}` : "";
  const row = d => {
    const url = "/doc?path=" + encodeURIComponent(d.rel), type = d.type.slice(1);
    return `<li class="docrow">${d.image ? `<img src="${esc(url)}" alt="" loading="lazy">` : `<span class="ftype ${/^(pdf|docx?|odt)$/.test(type) ? type.slice(0, 3) : ""}" aria-hidden="true">${esc(type.slice(0, 4) || "?")}</span>`}` +
      `<div class="docname"><a href="${esc(url)}" target="_blank" rel="noopener">${esc(d.name)}</a><small>${fmtSize(d.size)} · ${esc(d.mtime)}${d.linked ? ` · ${t("pr_linked")}: ${esc(d.folder)}` : ""}</small></div>` +
      (d.text ? `<button data-text="${esc(d.rel)}" title="${esc(t("pr_text_hint"))}">${t("pr_text")}</button>` : `<span class="muted">${t("pr_not_text")}</span>`) +
      (d.linked ? "" : `<button class="icon" data-del="${esc(d.rel)}" title="${esc(t("pa_delete"))}" aria-label="${esc(t("pa_delete"))}: ${esc(d.name)}"><svg aria-hidden="true"><use href="#i-trash"/></svg></button>`) + `</li>`;
  };
  el.innerHTML = Object.keys(groups).length ? Object.entries(groups).map(([k, rows]) => `<h3 class="grp">${esc(catName(k))} (${rows.length})</h3><ul class="doclist">${rows.map(row).join("")}</ul>`).join("")
    : `<div class="nodocs"><svg aria-hidden="true"><use href="#i-folder"/></svg><p>${t("pr_no_docs")}</p></div>`;
  for (const b of el.querySelectorAll("[data-text]")) b.onclick = () => docText(b.dataset.text);
  for (const b of el.querySelectorAll("[data-del]")) b.onclick = () => toast(`${t("pr_really")}: ${b.dataset.del.split("/").pop()}`, true, {label: t("pa_delete"), fn: async () => {
    try { await postJson("/api/document/delete", {rel: b.dataset.del}); msg(t("pa_deleted")); loadDocuments(); } catch (e) { msg(t("error") + e.message, true); }
  }});
}
async function docText(rel) {
  const d = await api("/api/document/text?path=" + encodeURIComponent(rel)).catch(e => (msg(t("error") + e.message, true), null));
  if (!d) return;
  $("#fbhist .sheet").innerHTML = `<div class="shead"><h2 id="fbhistT">${esc(rel.split("/").pop())}</h2><button class="close">${t("toast_close")}</button></div>` +
    `<p class="hint">${t("pr_text_hint")}</p><pre class="doctext">${esc(d.text) || `<i>${t("pr_no_text")}</i>`}</pre>`;
  $("#fbhist").classList.add("on");
}

// ---------- Profile text: profil.md, stil.md, suchprofil.md, bewertung.md, lebenslauf.md ----------
let prFiles = {};  // key -> {path, exists}
function showFileInfo() {
  setSeg($("#prFileSeg"), prFile);
  for (const b of $("#prFileSeg").children) { const f = prFiles[b.dataset.v]; b.classList.toggle("new", !!f && !f.exists); b.title = f && !f.exists ? t("pr_new") : ""; }
  $("#prFileDesc").textContent = t("pr_d_" + prFile); $("#prFilePath").textContent = prFiles[prFile]?.path || "";
}
function translateProfile() {  // the texts set from here, after a change of language
  showFileInfo(); formChanged(); renderFolders(folderCats);
  if (AI_BUTTON[prFile] && !$("#bPrSuggest").disabled) suggestLabel(t(AI_BUTTON[prFile]));
  for (const x of $$("#prRules textarea")) { x.ariaLabel = t("pr_rule"); x.placeholder = t("pr_rule_ph"); }
  if (view === "profile") profileSection($("#prnav button.on").dataset.psec);
}
const suggestLabel = s => { $("#bPrSuggest span").textContent = s; };
async function loadFile(key, force) {  // force: drop the unsaved text
  if (!force && prDirty && !(await saveFile())) return false;
  const d = await api("/api/profile/file?key=" + key).catch(e => (msg(t("error") + e.message, true), null));
  if (!d) return false;
  if (!force && prDirty) return loadFile(key);  // typed on while loading: save that first
  clearConflict();
  prFile = key; prMtime = d.mtime;
  prEd.__loading = true; prEd.setValue(d.content); prEd.clearHistory(); prEd.__loading = false;
  prDirty = false; $("#prDirty").hidden = true; showFileInfo();
  $("#bPrSuggest").hidden = !AI_BUTTON[key];
  if (AI_BUTTON[key]) suggestLabel(t(AI_BUTTON[key]));
  showSuggestion(null);
  const j = await jobState("suggestion", key);
  if (j.state === "running") waitForSuggestion(key);
  nudgeSoon();
  return true;
}
let prSaving = Promise.resolve();
function saveFile() { return prSaving = prSaving.then(saveFileNow); }  // one after the other: each needs the mtime of the one before
async function saveFileNow() {
  try {
    const content = prEd.getValue(), r = await postJson("/api/profile/file", {key: prFile, content, mtime: prMtime});
    prMtime = r.mtime; prDirty = prEd.getValue() !== content; $("#prDirty").hidden = !prDirty; clearConflict(); if (prFiles[prFile]) prFiles[prFile].exists = true; showFileInfo(); msg(t("saved")); return true;
  } catch (e) { e.status === 409 ? conflictToast(() => loadFile(prFile, true)) : msg(t("error") + e.message, true); return false; }
}
$("#prFileSeg").addEventListener("change", async () => { const k = segVal($("#prFileSeg")); if (k !== prFile && !(await loadFile(k))) setSeg($("#prFileSeg"), prFile); });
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
  $("#bPrSuggest").disabled = true; suggestLabel(t("pr_ai_working"));
  const done = runningToast(t("pr_ai_started"), "suggestion", kind);
  const j = await waitJob("suggestion", kind, 2500);
  done();
  $("#bPrSuggest").disabled = false; if (AI_BUTTON[prFile]) suggestLabel(t(AI_BUTTON[prFile]));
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
// small drawing of a layout, after LAYOUTS in templates.py: modern has a colour and a photo, classic neither
function layoutThumb(k) {
  const modern = k === "modern", line = (x, y, w, c = "tl") => `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="2" rx="1"/>`;
  return `<svg class="thumb" viewBox="0 0 60 84" aria-hidden="true"><rect class="tp" width="60" height="84" rx="2"/>` +
    (modern ? line(7, 9, 24, "ta") + line(7, 14, 18) + `<rect class="ta" x="42" y="7" width="11" height="14" rx="1.5"/>` + line(7, 26, 46, "ta") : line(18, 9, 24, "td") + line(21, 14, 18) + line(7, 20, 46, "td")) +
    [34, 39, 44, 52, 57, 62, 70].map((y, i) => line(7, y, i % 3 === 2 ? 30 : 46)).join("") + `</svg>`;
}
async function loadTemplates() {
  tplData = await api("/api/templates").catch(e => (msg(t("error") + e.message, true), null));
  if (!tplData) return;
  for (const card of $$(".tplcard")) {
    const kind = card.dataset.kind, chosen = tplData.chosen[kind] || "";
    const own = tplData.list.filter(v => v.kind === kind);
    card.querySelector(".tplselect").innerHTML = `<button><selectedcontent></selectedcontent></button><option value="">${t("tpl_auto")}</option>` +
      own.map(v => `<option value="${esc(v.rel)}" ${v.rel === chosen ? "selected" : ""}>${v.check.ok ? "✓" : "✗"} ${esc(v.rel)}</option>`).join("");
    card.querySelector(".tpllayouts").innerHTML = tplData.layouts.map(k => `<button data-layout="${esc(k)}">${layoutThumb(k)}<span>${esc(t("layout_" + k))}</span></button>`).join("");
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
  const bad = v ? v.check.points.filter(x => !x[0]).length : 1, badge = card.querySelector(".badge2"), empty = card.querySelector(".tplempty"), det = card.querySelector(".tpldet");
  badge.className = "badge2 " + (bad ? "err" : "ok"); badge.textContent = t(!v ? "tpl_b_none" : bad ? "tpl_b_bad" : "tpl_b_ok");
  det.open = !!bad; det.querySelector("summary").textContent = v ? `${t("tpl_check")}: ${v.check.points.length - bad}/${v.check.points.length}` : t("tpl_check");
  frame.hidden = pdf.hidden = true; empty.hidden = false; empty.textContent = t(v ? "tpl_p_load" : "tpl_p_none");
  if (!v) return;
  try {
    const r = await api("/api/templates/preview?path=" + encodeURIComponent(v.rel));
    const url = "/doc?path=" + encodeURIComponent(r.pdf) + "&v=" + Date.now();
    frame.src = url + "#toolbar=0&view=FitH"; pdf.href = url; frame.hidden = pdf.hidden = false; empty.hidden = true;
  } catch (e) { ul.insertAdjacentHTML("beforeend", `<li class="err">✗ ${esc(e.message)}</li>`); det.open = true; empty.textContent = t("tpl_p_fail"); }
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
  if (step === "ai") return view !== "settings" ? "#bSettings" : sec !== "ai" ? '#snav [data-sec="ai"]' : $("#aiGo") ? "#aiGo" : "#aiCards button";
  if (step === "search") return view !== "jobs" ? '#rail [data-view="jobs"]' : !$("#jrun").hidden ? null : $("#jconfig").hidden ? "#bJConfig" : "#bJStartTop";
  if (view !== "profile") return '#rail [data-view="profile"]';
  if (psec === "guide") return null;  // the AI guide leads by itself
  if (psec !== step) return `#prnav [data-psec="${step}"]`;
  if (step === "details") { const f = $("#prForm"); return !f.name.value.trim() ? "#prForm [name=name]" : !f.email.value.includes("@") ? "#prForm [name=email]" : "#bPrForm"; }
  if (step === "documents") return "#prDrop";
  if (step === "text") return prFile !== "profile" ? '#prFileSeg [data-v="profile"]' : !$("#prSuggestion").hidden ? "#bPrAccept" : flag("rv-ai-ok") ? "#bPrSuggest" : "#prEditor";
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
  $("#gdStart").hidden = guideLog.length > 0;
  $("#gdStart").innerHTML = ["gd_s1", "gd_s2", "gd_s3"].map(k => `<button type="button" class="chip">${esc(t(k))}</button>`).join("");
  for (const b of $("#gdStart").children) b.onclick = () => { const i = $("#gdInput"); i.value = b.textContent.replace(/…$/, ""); i.focus(); i.setSelectionRange(i.value.length, i.value.length); };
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
  } else if (a.type === "search") { if (!jcfg) await loadConfig(); setConfig(await postJson("/api/search/config", a.values)); }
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
$("#gdInput").onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); guideSend(); } };
$("#gdCancel").onclick = () => cancelJob("guide", "");
$("#gdReset").onclick = () => { if (guideWaiting) return; guideLog = []; saveGuide(); renderGuide(); };
