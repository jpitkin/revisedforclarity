// Runs after the site is built. Writes _site/email/pieces.json: the Part 1 of
// every live piece (everything above the line), ready to go in an email.
// The Sunday email job (worker/index.js) reads it. Newest pieces come first.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { parse } from "node-html-parser";

const site = JSON.parse(readFileSync("src/_data/site.json", "utf8"));
const SERIF = "Georgia,'Times New Roman',serif";

function part1(article, url) {
  const hr = article.childNodes.findIndex((n) => n.rawTagName === "hr");
  if (hr === -1) return null;
  const root = parse(article.childNodes.slice(0, hr).join(""));
  root.querySelectorAll("sup.fnref, .blank, .gutter").forEach((n) => n.remove());
  // Side-by-side quotes become one column: email programs don't lay out columns reliably.
  root.querySelectorAll(".doc-table").forEach((t) => {
    const col = (c) => Number((c.getAttribute("style") || "").match(/--col:\s*(\d+)/)?.[1] ?? 0);
    const cells = t.querySelectorAll(".cell").map((c, i) => ({ c, i }))
      .sort((a, b) => col(a.c) - col(b.c) || a.i - b.i);
    t.replaceWith(cells.map(({ c }) => `<div style="margin-bottom:1.2em">${c.innerHTML}</div>`).join(""));
  });
  root.querySelectorAll("img").forEach((i) => i.setAttribute("src", new URL(i.getAttribute("src"), url).href));
  root.querySelectorAll("a").forEach((a) => a.setAttribute("href", new URL(a.getAttribute("href") || "", url).href));
  root.querySelectorAll("[class]").forEach((n) => n.removeAttribute("class"));
  return root.toString().trim();
}

const pieces = [];
for (const file of readdirSync("src/pieces")) {
  const slug = file.replace(/\.(html|md|njk)$/, "");
  if (slug === file) continue;
  let page;
  try { page = readFileSync(`_site/${slug}/index.html`, "utf8"); } catch { continue; } // unpublished
  const url = `${site.url}/${slug}/`;
  const doc = parse(page);
  const article = doc.querySelector("article.doc");
  const body = article && part1(article, url);
  if (!body) { console.warn(`Email: ${slug} has no Part 1 line, left out.`); continue; }
  const title = doc.querySelector("main h1").text.trim();
  const subtitle = doc.querySelector("main .subtitle")?.text.trim() || "";
  const esc = (s) => s.replace(/&(?!#?\w+;)/g, "&amp;").replace(/</g, "&lt;");
  const date = readFileSync(`src/pieces/${file}`, "utf8").match(/^date:\s*(\S+)/m)?.[1] || "";
  const html = `<div style="max-width:36em;margin:0 auto;font-family:${SERIF};font-size:18px;line-height:1.45;color:#111">
<h1 style="margin:0 0 .2em;font-size:1.6em;line-height:1.15;text-align:center">${esc(title)}</h1>
${subtitle ? `<p style="margin:0 0 1.4em;text-align:center;font-style:italic">${esc(subtitle)}</p>` : ""}
${body}
<p style="margin:1.6em 0 0;padding-top:1em;border-top:1px solid #c8c8c8"><a href="${url}" style="color:#111">Read the rest: ${esc(title)}</a></p>
</div>`;
  pieces.push({ slug, date, title: decode(title), subtitle: decode(subtitle), url, html });
}

function decode(s) { return parse(`<p>${s}</p>`).text; }

pieces.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title, "en"));
mkdirSync("_site/email", { recursive: true });
writeFileSync("_site/email/pieces.json", JSON.stringify(pieces));
console.log(`Email: ${pieces.length} pieces ready for the Sunday email.`);
