// Puts the shop on the page: node scripts/shop.mjs <buy link> <support email>. The add-on itself does not change.
import fs from "fs";
const [buy, email] = process.argv.slice(2);
if (!/^https:\/\/[^\s"<>]+$/.test(buy ?? "") || !/^[^\s@"<>]+@[^\s@"<>]+$/.test(email ?? "")) throw new Error("Give an https link and an email address.");
const again = new URL(buy).hostname.endsWith("creem.io") ? '<p>Go to <a href="https://www.creem.io/my-orders/login">your Creem orders</a> and enter the email address you paid with. You can download the file again there.</p>' : "<p>Use the link in your receipt to download the file again.</p>";
const mail = `<a href="mailto:${email}">${email}</a>`;
const parts = { buy: `<p><a class="button" href="${buy}">Get Pro for $9</a></p>`, lost: `${again}\n<p>If that does not work, write to ${mail}.</p>`, contact: `<p>Write to ${mail}, or open an issue on <a href="https://github.com/Mot699/still-waiting/issues">GitHub</a>. Please do not post your code there.</p>` };
let page = fs.readFileSync("docs/index.html", "utf8");
for (const [name, html] of Object.entries(parts)) {
	const mark = new RegExp(`(<!--${name}-->)[\\s\\S]*?(<!--/${name}-->)`);
	if (!mark.test(page)) throw new Error(`No place for ${name}`);
	page = page.replace(mark, (_, a, b) => `${a}\n${html}\n${b}`);
}
fs.writeFileSync("docs/index.html", page);
