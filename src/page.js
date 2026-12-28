import { analyse, toCsv, codeMatches, accountsWithoutSent } from "./core.js";
import { myAccounts, openSent, readHeaders, questionIn, openMail, draftReply, saveAsDraft } from "./mail.js";
const HASH = "8ae6da844c65fbb5a25a875d185d383db469c192230f6f992ca59965fc532e49";
const SHOP = "https://mot699.github.io/still-waiting/#pro";
const DAY = 86400000, FREE_DAYS = 30, MAX_DRAFTS = 25;
const $ = id => document.getElementById(id);
const t = (k, ...a) => messenger.i18n.getMessage(k, a.map(String)) || k;
const store = messenger.storage.local;
const lang = messenger.i18n.getUILanguage();
const fmt = d => new Date(d).toLocaleDateString(lang, { day: "numeric", month: "short", year: "numeric" });

const state = { tab: "waiting", days: 3, range: 30, pro: false, hidden: {}, text: "", data: { waiting: [], owed: [] }, noSent: [], picked: new Set(), onlyQ: { waiting: false, owed: true }, questions: new Map(), busy: false };
let view = [];

document.querySelectorAll("[data-t]").forEach(e => e.textContent = t(e.dataset.t));
document.querySelectorAll("[data-p]").forEach(e => { e.placeholder = t(e.dataset.p); e.ariaLabel = t(e.dataset.p); });
document.documentElement.lang = lang;
document.title = t("name");

const saved = await store.get({ days: 3, range: 30, unlocked: false, hidden: {}, text: "" });
Object.assign(state, { days: saved.days, pro: saved.unlocked, hidden: saved.hidden, text: saved.text || t("nudgeText") });
state.range = state.pro ? saved.range : FREE_DAYS;
for (const d of [1, 2, 3, 5, 7, 14]) $("days").add(new Option(d === 1 ? t("oneDay") : t("nDays", d), d));
$("days").value = state.days;
fillRange();

function fillRange() {
  $("range").replaceChildren(...[[30, "d30"], [90, "d90"], [365, "d365"]].map(([v, k]) => new Option(t(k) + (v > FREE_DAYS && !state.pro ? " · Pro" : ""), v)));
  $("range").value = state.range;
}

async function load() {
  if (state.busy) return;
  state.busy = true; $("refresh").disabled = true; $("more").hidden = true; $("bar").hidden = true; $("nosent").hidden = true;
  $("list").replaceChildren(node("p", "empty", t("reading", 0)));
  try {
    const accounts = await myAccounts(), me = accounts.flatMap(a => a.emails);
    if (!me.length) { state.data = { waiting: [], owed: [] }; $("list").replaceChildren(node("p", "empty", t("noAccount"))); return; }
    // Free reads a year of headers too, only to say how many older mails are open.
    const from = new Date(Date.now() - 365 * DAY);
    const headers = await readHeaders(from, n => { const p = $("list").firstChild; if (p) p.textContent = t("reading", n.toLocaleString(lang)); });
    const all = analyse(headers, me, { minDays: 1 });
    for (const k of ["waiting", "owed"]) all[k].forEach(i => i.kind = k);
    state.data = all; state.picked.clear(); state.noSent = accountsWithoutSent(headers, accounts);
    draw();
  } catch (e) { console.error(e); $("list").replaceChildren(node("p", "empty", t("failed", e.message))); }
  finally { state.busy = false; $("refresh").disabled = false; }
}
const open = k => state.data[k].filter(i => i.days >= state.days && !(state.hidden[i.key] > Date.now()));
const inRange = l => l.filter(i => i.days < state.range);
// A mail whose text has not been read yet stays in the list.
const shown = k => inRange(open(k)).filter(i => !state.onlyQ[k] || state.questions.get(i.key) !== "");

function draw() {
  for (const k of ["waiting", "owed"]) { $("n-" + k).textContent = shown(k).length; $("tab-" + k).ariaSelected = String(k === state.tab); }
  const all = open(state.tab), q = $("search").value.trim().toLowerCase();
  $("onlyq").checked = state.onlyQ[state.tab];
  view = shown(state.tab).filter(i => !q || (i.subject + " " + i.people.map(p => p.name + p.email).join(" ")).toLowerCase().includes(q));
  $("hint").textContent = t(state.tab === "waiting" ? "hintWaiting" : "hintOwed");
  $("list").replaceChildren(...(view.length ? view.map(row) : state.noSent.length && !q ? [] : [node("p", "empty", t(q ? "noMatch" : "allClear"))]));
  $("nosent").hidden = !state.noSent.length;
  $("nosent").replaceChildren(...state.noSent.map(a => {
    const b = node("button", "", t("openSent")); b.onclick = () => openSent(a.id).catch(gone);
    const p = node("p", "", t("noSent", a.name) + " "); p.append(b); return p;
  }));
  const older = state.pro ? 0 : all.length - inRange(all).length;
  $("more").hidden = !older;
  if (older) {
    const p = node("p", "", t(older === 1 ? "olderOne" : "olderMany", older));
    const b = node("button", "primary", t("getPro")); b.onclick = () => messenger.windows.openDefaultBrowser(SHOP);
    $("more").replaceChildren(p, b);
  }
  const hiddenCount = Object.values(state.hidden).filter(v => v > Date.now()).length;
  $("unhide").hidden = !hiddenCount; $("unhide").textContent = t("showHidden", hiddenCount);
  $("unlock").hidden = state.pro;
  drawBar(); questions();
}
function drawBar() {
  const n = view.filter(i => state.picked.has(i.key)).length;
  $("bar").hidden = !view.length;
  $("picked").textContent = n ? t("nPicked", n) : t("selectAll");
  $("all").checked = n > 0 && n === view.length; $("all").indeterminate = n > 0 && n < view.length;
  $("drafts").disabled = !n;
}
function node(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function row(i) {
  const r = node("div", "row" + (i.days >= 14 ? " old" : "")); r.dataset.key = i.key;
  const box = node("input"); box.type = "checkbox"; box.checked = state.picked.has(i.key); box.ariaLabel = i.subject || t("noSubject");
  box.onchange = () => { box.checked ? state.picked.add(i.key) : state.picked.delete(i.key); drawBar(); };
  const days = node("div", "days"); days.append(node("b", "", i.days), i.days === 1 ? t("day") : t("days"));
  const mid = node("div"), who = node("div", "who", i.people.slice(0, 3).map(p => p.name || p.email).join(", ") + (i.people.length > 3 ? " +" + (i.people.length - 3) : ""));
  if (i.people.length === 1 && i.people[0].name) who.append(" ", node("small", "", i.people[0].email));
  const subj = node("button", "subj", i.subject || t("noSubject")); subj.onclick = () => openMail(i.id).catch(gone);
  const q = node("p", "q"); q.hidden = true;
  mid.append(who, subj, q, node("p", "note", [t("sentOn", fmt(i.date)), i.sentCount > 1 && t("nTimes", i.sentCount),
    i.away && t("away", fmt(i.away)), i.heard && t(i.kind === "waiting" ? "heard" : "wrote", fmt(i.heard.date), i.heard.subject || t("noSubject"))].filter(Boolean).join(" · ")));
  const acts = node("div", "acts");
  const a = node("button", "", t(i.kind === "waiting" ? "nudge" : "reply")); a.onclick = () => draftReply(i, i.kind === "waiting" ? fillText(i) : "").catch(gone);
  const s = node("button", "", t("later")); s.title = t("laterTip"); s.onclick = () => hide(i, 7);
  const d = node("button", "", t("done")); d.title = t("doneTip"); d.onclick = () => hide(i, 3650);
  acts.append(a, s, d); r.append(box, days, mid, acts); return r;
}
function gone(e) { console.error(e); toast(t("gone")); }
function fillText(i) {
  const p = i.people.length === 1 ? i.people[0].name : "";
  const first = p.includes(",") ? p.split(",")[1].trim().split(" ")[0] : p.split(" ")[0];
  return state.text.replace(/ ?\{name\}/g, first ? " " + first : "").replace(/\{subject\}/g, i.subject).replace(/\{date\}/g, fmt(i.date)).replace(/^ /, "");
}
async function hide(i, days) {
  state.hidden[i.key] = Date.now() + days * DAY; state.picked.delete(i.key);
  for (const k in state.hidden) if (state.hidden[k] < Date.now()) delete state.hidden[k];
  await store.set({ hidden: state.hidden }); draw(); toast(t(days > 7 ? "doneToast" : "laterToast"));
}
let qRun = 0;
async function questions() {
  const run = ++qRun, other = state.tab === "waiting" ? "owed" : "waiting";
  let dropped = false;
  for (const i of [...view, ...inRange(open(other))].slice(0, 400)) {
    const fresh = !state.questions.has(i.key);
    if (fresh) state.questions.set(i.key, await questionIn(i.id));
    if (run !== qRun) return;
    const text = state.questions.get(i.key);
    if (!text) { dropped ||= fresh && state.onlyQ[i.kind]; continue; }
    const el = $("list").querySelector(`[data-key="${CSS.escape(i.key)}"] .q`);
    if (el) { el.textContent = "“" + text + "”"; el.hidden = false; }
  }
  if (dropped) draw();
}
function toast(text) { const e = $("toast"); e.textContent = text; e.className = "on"; clearTimeout(toast.t); toast.t = setTimeout(() => e.className = "", 3500); }
function ask(title, text, ok, body) {
  const d = $("dlg"); d.querySelector("h2").textContent = title; d.querySelector("p").textContent = text;
  d.querySelector("[value=ok]").textContent = ok; d.querySelector(".body").replaceChildren(...(body ? [body] : []));
  d.returnValue = "cancel"; d.showModal(); body?.focus();
  return new Promise(r => d.addEventListener("close", () => r(d.returnValue === "ok"), { once: true }));
}
async function needPro() {
  if (state.pro) return true;
  if (await ask(t("proTitle"), t("proText"), t("getPro"))) messenger.windows.openDefaultBrowser(SHOP);
  return false;
}
// Enter in a text field must confirm, not cancel.
$("dlg").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); $("dlg").close("ok"); } });

for (const k of ["waiting", "owed"]) $("tab-" + k).onclick = () => { state.tab = k; state.picked.clear(); draw(); };
$("days").onchange = e => { state.days = +e.target.value; store.set({ days: state.days }); draw(); };
$("range").onchange = async e => {
  if (+e.target.value > FREE_DAYS && !await needPro()) { e.target.value = state.range; return; }
  state.range = +e.target.value; store.set({ range: state.range }); draw();
};
$("search").oninput = draw;
$("onlyq").onchange = e => { state.onlyQ[state.tab] = e.target.checked; draw(); };
$("refresh").onclick = load;
$("all").onchange = e => { state.picked = new Set(e.target.checked ? view.map(i => i.key) : []); draw(); };
$("unhide").onclick = async () => { state.hidden = {}; await store.set({ hidden: {} }); draw(); };
$("edit").onclick = async () => {
  if (!await needPro()) return;
  const area = node("textarea"); area.value = state.text;
  if (await ask(t("editTitle"), t("editHelp"), t("save"), area)) { state.text = area.value.trim() ? area.value : t("nudgeText"); store.set({ text: state.text }); }
};
$("csv").onclick = async () => {
  if (!await needPro()) return;
  const rows = [[t("cDays"), t("cDate"), t("cPeople"), t("cSubject"), t("cQuestion")], ...view.map(i => [i.days, new Date(i.date).toISOString().slice(0, 10), i.people.map(p => p.name ? `${p.name} <${p.email}>` : p.email).join("; "), i.subject, state.questions.get(i.key) || ""])];
  const a = node("a"); a.href = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv" })); a.download = `still-waiting-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
$("drafts").onclick = async () => {
  if (!await needPro()) return;
  const list = view.filter(i => state.picked.has(i.key)).slice(0, MAX_DRAFTS);
  if (!await ask(t("draftsTitle", list.length), t("draftsText"), t("makeDrafts"))) return;
  $("drafts").disabled = true; let ok = 0;
  for (const i of list) { toast(t("drafting", ok + 1, list.length)); try { await saveAsDraft(i, i.kind === "waiting" ? fillText(i) : ""); ok++; state.picked.delete(i.key); } catch (e) { console.error(e); } }
  draw(); toast(ok === list.length ? t("draftsDone", ok) : t("draftsSome", ok, list.length));
};
$("unlock").onclick = async () => {
  const input = node("input"); input.placeholder = "SW-XXXXX-XXXXX-XXXXX"; input.spellcheck = false;
  if (!await ask(t("codeTitle"), t("codeText"), t("unlock"), input)) return;
  if (!await codeMatches(input.value, HASH)) return toast(t("codeWrong"));
  state.pro = true; await store.set({ unlocked: true }); fillRange(); draw(); toast(t("codeOk"));
};
load();
