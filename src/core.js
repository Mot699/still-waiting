// Pure matching logic. No Thunderbird APIs here, so it can be tested in Node.
const DAY = 86400000;
const PREFIX = /^\s*(?:\[[^\]]{1,40}\]\s*)?(?:re|aw|antw|antwort|sv|vs|rv|res|ref|odp|fwd?|wg|tr|enc|doorst|回复|答复|转发|回覆|轉寄)\s*(?:\[\d+\]|\(\d+\))?\s*[:：]\s*/i;
const AUTO = /^\s*(?:automatic reply|auto(?:matic)?[- ]?reply|autoreply|out of (?:the )?office|automatische antwort|abwesenheitsnotiz|abwesend|réponse automatique|absence du bureau|respuesta automática|risposta automatica|自动回复)\s*[:：-]?\s*/i;
const NOREPLY = /^(?:no[-_.]?reply|do[-_.]?not[-_.]?reply|noreply.*|nicht[-_.]?antworten|ne[-_.]?pas[-_.]?repondre|mailer-daemon|postmaster|bounces?|notifications?|newsletter|news|alerts?|updates?|marketing)(?:[-+_.].*)?$/i;
const FREEMAIL = new Set("gmail.com googlemail.com outlook.com hotmail.com live.com msn.com yahoo.com yahoo.de yahoo.fr ymail.com icloud.com me.com mac.com aol.com gmx.de gmx.net gmx.at gmx.ch web.de t-online.de freenet.de orange.fr wanadoo.fr free.fr laposte.net sfr.fr proton.me protonmail.com posteo.de mailbox.org mail.ru yandex.ru qq.com 163.com zoho.com fastmail.com hey.com tutanota.com".split(" "));

export function baseSubject(subject) {
  let s = String(subject || ""), prev;
  do { prev = s; s = s.replace(PREFIX, ""); } while (s !== prev);
  return s.replace(/\s+/g, " ").trim().toLowerCase();
}
export function isAutoReply(subject) { return AUTO.test(String(subject || "")); }
function autoBase(subject) { return baseSubject(String(subject || "").replace(AUTO, "")); }

export function parseAddress(value) {
  const v = String(value || "").trim();
  const m = v.match(/<([^<>\s]+@[^<>\s]+)>\s*$/);
  const email = (m ? m[1] : (v.match(/[^\s<>",;]+@[^\s<>",;]+/) || [""])[0]).toLowerCase();
  let name = m ? v.slice(0, m.index).trim().replace(/^"(.*)"$/, "$1").replace(/\\"/g, '"') : "";
  if (name.toLowerCase() === email) name = "";
  return { name, email };
}
export function isRobot(email) { return !email || NOREPLY.test(email.split("@")[0]); }
const domain = e => e.slice(e.lastIndexOf("@") + 1);
function samePerson(a, b) { return a === b || (domain(a) === domain(b) && !FREEMAIL.has(domain(a))); }

function normalise(list, me) {
  const seen = new Set(), out = [];
  for (const m of list) {
    const key = m.headerMessageId || "id" + m.id;
    if (seen.has(key)) continue;
    seen.add(key);
    const from = parseAddress(m.author);
    const people = arr => (arr || []).map(parseAddress).filter(p => p.email);
    out.push({ key, id: m.id, date: +new Date(m.date), subject: m.subject || "", base: baseSubject(m.subject),
      auto: isAutoReply(m.subject), autoBase: autoBase(m.subject), from, fromMe: me.has(from.email),
      to: people(m.recipients), cc: people(m.ccList) });
  }
  return out;
}

// Returns { waiting, owed }. messages: plain MessageHeader-like objects, junk/trash/drafts already removed.
export function analyse(messages, myAddresses, { now = Date.now(), minDays = 3, maxRecipients = 10 } = {}) {
  const me = new Set([...myAddresses].map(a => a.toLowerCase()));
  const all = normalise(messages, me);
  const sent = all.filter(m => m.fromMe), got = all.filter(m => !m.fromMe);
  const bySubject = new Map(), byFrom = new Map(), autos = [];
  for (const g of got) {
    if (g.auto) { autos.push(g); continue; }
    push(bySubject, g.base, g); push(byFrom, g.from.email, g);
  }

  // Mail I sent, newest message per conversation and set of people.
  const latest = new Map();
  for (const s of sent) {
    const others = [...s.to, ...s.cc].filter(p => !me.has(p.email));
    const direct = s.to.filter(p => !me.has(p.email) && !isRobot(p.email));
    if (!direct.length || others.length > maxRecipients) continue;
    s.people = direct;
    const key = s.base + "|" + direct.map(p => p.email).sort().join(",");
    const old = latest.get(key);
    if (!old || old.date < s.date) latest.set(key, Object.assign(s, { sentCount: (old ? old.sentCount : 0) + 1 }));
    else old.sentCount++;
  }
  const waiting = [];
  for (const s of latest.values()) {
    const days = Math.floor((now - s.date) / DAY);
    if (days < minDays) continue;
    const isThem = e => s.people.some(p => samePerson(p.email, e));
    const answered = (s.base ? bySubject.get(s.base) || [] : got).some(g => !g.auto && g.date > s.date && isThem(g.from.email));
    if (answered) continue;
    const later = s.people.flatMap(p => byFrom.get(p.email) || []).filter(g => g.date > s.date).sort((a, b) => b.date - a.date)[0];
    const away = autos.filter(g => g.date >= s.date && isThem(g.from.email) && (!g.autoBase || g.autoBase === s.base)).sort((a, b) => b.date - a.date)[0];
    waiting.push({ ...pick(s), days, people: s.people, sentCount: s.sentCount,
      heard: later ? { date: later.date, subject: later.subject } : null, away: away ? away.date : null });
  }

  // Mail addressed to me directly that I never answered. Newest per sender and conversation.
  const sentBySubject = new Map();
  for (const s of sent) push(sentBySubject, s.base, s);
  const latestIn = new Map();
  for (const g of got) {
    if (g.auto || isRobot(g.from.email) || !g.to.some(p => me.has(p.email))) continue;
    const key = g.base + "|" + g.from.email, old = latestIn.get(key);
    if (!old || old.date < g.date) latestIn.set(key, g);
  }
  const owed = [];
  for (const g of latestIn.values()) {
    const days = Math.floor((now - g.date) / DAY);
    if (days < minDays) continue;
    const toThem = s => [...s.to, ...s.cc].some(p => p.email === g.from.email);
    if ((sentBySubject.get(g.base) || []).some(s => s.date > g.date && toThem(s))) continue;
    // Only people I have written to before: keeps newsletters and shops out without reading any body.
    if (!sent.some(toThem)) continue;
    const wrote = sent.filter(s => s.date > g.date && toThem(s)).sort((a, b) => b.date - a.date)[0];
    owed.push({ ...pick(g), days, people: [g.from], sentCount: 1, heard: wrote ? { date: wrote.date, subject: wrote.subject } : null, away: null });
  }
  const order = (a, b) => b.date - a.date;
  return { waiting: waiting.sort(order), owed: owed.sort(order) };
}
function push(map, k, v) { const a = map.get(k); a ? a.push(v) : map.set(k, [v]); }
function pick(m) { return { key: m.key, id: m.id, date: m.date, subject: m.subject }; }

// First question in the part of a mail the sender wrote, quotes and signature removed.
export function findQuestion(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const own = [];
  for (const line of lines) {
    if (/^-- ?$/.test(line)) break;
    if (/^\s*(?:-{3,}|_{5,}).*/.test(line) || /^(?:on|am|le|el|il) .{5,120}(?:wrote|schrieb|écrit|escribió|ha scritto).{0,80}:\s*$/i.test(line)) break;
    if (/^\s*>/.test(line)) continue;
    own.push(line);
  }
  const flat = own.join(" ").replace(/https?:\/\/\S+/g, " ").replace(/\s+/g, " ");
  const m = flat.match(/[^.!?？。！]*[?？]/);
  if (!m) return "";
  const q = m[0].trim();
  return q.length < 4 ? "" : q.length > 160 ? "…" + q.slice(-159) : q;
}
export function toCsv(rows) {
  const cell = v => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  return "\ufeff" + rows.map(r => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
export async function codeMatches(code, hash) {
  // People paste the whole file, lower case or full-width letters, or leave out the SW in front.
  const clean = String(code || "").slice(0, 5000).normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const tries = new Set([clean, "SW" + clean]);
  for (let i = clean.indexOf("SW"); i >= 0; i = clean.indexOf("SW", i + 1)) tries.add(clean.slice(i, i + 17));
  for (const one of tries) {
    const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(one));
    if ([...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("") === hash) return true;
  }
  return false;
}

// Accounts that received mail but show no mail of yours: their Sent folder was probably never opened here.
export function accountsWithoutSent(messages, accounts) {
  const addr = s => (String(s || "").match(/[^\s<>"]+@[^\s<>"]+/g) || []).pop()?.toLowerCase();
  const authors = new Set(messages.map(m => addr(m.author)));
  const busy = new Set(messages.map(m => m.accountId));
  return accounts.filter(a => busy.has(a.id) && a.emails.length && !a.emails.some(e => authors.has(e.toLowerCase())));
}
