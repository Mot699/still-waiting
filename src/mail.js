// Everything that talks to Thunderbird. Nothing here ever sends a mail.
import { findQuestion } from "./core.js";
const SKIP = new Set(["trash", "junk", "drafts", "templates", "outbox"]);

export async function myAccounts() {
  const accounts = await messenger.accounts.list(false);
  return accounts.map(a => ({ id: a.id, name: a.name, emails: (a.identities || []).map(i => i.email).filter(Boolean) })).filter(a => a.emails.length);
}
export async function openSent(accountId) {
  const [folder] = await messenger.folders.query({ accountId, specialUse: ["sent"] });
  if (folder) await messenger.mailTabs.create({ displayedFolderId: folder.id });
}
export async function readHeaders(fromDate, onCount) {
  const out = [];
  let page = await messenger.messages.query({ fromDate });
  for (;;) {
    for (const m of page.messages) {
      const use = m.folder?.specialUse || [];
      if (m.junk || m.external || use.some(u => SKIP.has(u))) continue;
      out.push({ id: m.id, headerMessageId: m.headerMessageId, author: m.author, recipients: m.recipients, ccList: m.ccList, subject: m.subject, date: m.date, accountId: m.folder?.accountId });
    }
    onCount?.(out.length);
    if (!page.id) return out;
    page = await messenger.messages.continueList(page.id);
  }
}
export async function questionIn(id) {
  try {
    const parts = await messenger.messages.listInlineTextParts(id);
    const plain = parts.find(p => p.contentType === "text/plain") || parts[0];
    if (!plain) return "";
    let text = plain.content;
    if (plain.contentType === "text/html") {
      const doc = new DOMParser().parseFromString(text, "text/html");
      doc.querySelectorAll("blockquote, .moz-cite-prefix, .moz-signature, .gmail_quote, style, script").forEach(e => e.remove());
      doc.querySelectorAll("br, p, div, li, tr").forEach(e => e.append("\n"));
      text = doc.body.textContent;
    }
    return findQuestion(text);
  } catch { return ""; }
}
export function openMail(id) { return messenger.messageDisplay.open({ messageId: id, location: "tab", active: true }); }

const settle = ms => new Promise(r => setTimeout(r, ms));

// Opens a reply with your text above the quoted original.
export async function draftReply(item, text) {
  const header = await messenger.messages.get(item.id);
  const own = item.kind === "waiting";
  const details = own ? { to: header.recipients, cc: header.ccList } : {};
  const tab = await messenger.compose.beginReply(item.id, "replyToSender", details);
  let now;
  for (let i = 0; i < 20; i++) {
    now = await messenger.compose.getComposeDetails(tab.id);
    if (now.isPlainText ? now.plainTextBody : now.body) break;
    await settle(150);
  }
  if (now.isPlainText) await messenger.compose.setComposeDetails(tab.id, { ...details, plainTextBody: text + "\n\n" + (now.plainTextBody || "").replace(/^\n+/, "") });
  else {
    const doc = new DOMParser().parseFromString(now.body || "", "text/html");
    const top = doc.createElement("div");
    for (const line of (text + "\n").split("\n")) top.append(line, doc.createElement("br"));
    doc.body.prepend(top);
    await messenger.compose.setComposeDetails(tab.id, { ...details, body: new XMLSerializer().serializeToString(doc) });
  }
  return tab;
}
export async function saveAsDraft(item, text) {
  const tab = await draftReply(item, text);
  await messenger.compose.saveMessage(tab.id, { mode: "draft" });
  await messenger.tabs.remove(tab.id);
}
