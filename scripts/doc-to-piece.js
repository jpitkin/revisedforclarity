#!/usr/bin/env node
// Turns John's Google Doc (exported from Drive as HTML) into a page on the site,
// keeping the Doc's own formatting: alignment and justification, left and
// first-line indents, spacing before and after paragraphs, blank lines,
// bold / italic / underline, relative type sizes, two-column tables and images.
//
// The site's typeface, colours and line height stay the site's own.
// Sizes and indents are kept in proportion to the Doc's body text size,
// so a quote indented half an inch in the Doc is indented the same amount
// (relative to the text) on the page.
//
//   node scripts/doc-to-piece.js <export.html> <slug> [--doc <googleDocId>] [--date YYYY-MM-DD]
//
// Writes src/pieces/<slug>.html (and removes an older src/pieces/<slug>.md),
// keeping the date, description and any extra settings of the existing piece.
// The first line of the Doc is the title, the second the subtitle.

import fs from "node:fs";
import path from "node:path";
import { parse } from "node-html-parser";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const docId = flag("--doc");
const dateArg = flag("--date");
const [exportPath, slug] = args;
if (!exportPath || !slug) {
  console.error("usage: node scripts/doc-to-piece.js <export.html> <slug> [--doc <id>] [--date YYYY-MM-DD]");
  process.exit(1);
}

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PIECES = path.join(ROOT, "src/pieces");
const IMAGES = path.join(ROOT, "src/images");

const root = parse(fs.readFileSync(exportPath, "utf8"), { comment: false });
const body = root.querySelector("body");

// Google Docs comments are margin notes, not text: drop their [a] markers and
// the comment boxes the export appends at the end of the body.
for (const a of body.querySelectorAll('a[id^="cmnt_ref"]')) {
  const sup = a.parentNode;
  (sup?.tagName === "SUP" && sup.childNodes.length === 1 ? sup : a).remove();
}
for (const a of body.querySelectorAll('a[id^="cmnt"]')) {
  let box = a;
  while (box.parentNode && box.parentNode !== body) box = box.parentNode;
  box.remove();
}

// ---------- style helpers ----------
const styleOf = (el) => {
  const out = {};
  for (const part of (el?.getAttribute?.("style") || "").split(";")) {
    const i = part.indexOf(":");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
};
const pt = (v) => {
  if (!v) return 0;
  const m = String(v).match(/^(-?[\d.]+)(pt|px)?$/);
  if (!m) return 0;
  return m[2] === "px" ? parseFloat(m[1]) * 0.75 : parseFloat(m[1]);
};
const round = (n) => Math.round(n * 100) / 100;
const em = (points, base) => `${round(points / base)}em`;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ---------- the Doc's body text size (most characters) ----------
const sizeCount = new Map();
for (const span of body.querySelectorAll("span")) {
  const size = pt(styleOf(span)["font-size"]);
  const n = span.text.trim().length;
  if (size && n) sizeCount.set(size, (sizeCount.get(size) || 0) + n);
}
const BASE = [...sizeCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 12;

// ---------- inline text ----------
let imageCount = 0;
const unwrapGoogleUrl = (href) => {
  try {
    const u = new URL(href);
    if (u.hostname.endsWith("google.com") && u.pathname === "/url" && u.searchParams.get("q")) return u.searchParams.get("q");
  } catch {}
  return href;
};

function inline(node, inheritedSize) {
  if (node.nodeType === 3) return esc(node.rawText.replace(/&nbsp;/g, " ")).replace(/&amp;(#?\w+;)/g, "&$1");
  const tag = node.tagName?.toLowerCase();
  if (tag === "br") return "<br>";
  if (tag === "img") {
    const src = node.getAttribute("src") || "";
    const m = src.match(/^data:image\/(png|jpe?g|gif|webp);base64,(.*)$/);
    if (!m) return "";
    fs.mkdirSync(IMAGES, { recursive: true });
    const file = `${slug}-${++imageCount}.${m[1] === "jpeg" ? "jpg" : m[1]}`;
    fs.writeFileSync(path.join(IMAGES, file), Buffer.from(m[2], "base64"));
    const wrap = styleOf(node.parentNode);
    const w = pt(wrap.width);
    const border = pt(wrap.border?.split(" ")[0]);
    const alt = node.getAttribute("alt") || "";
    const css = [w ? `width:${em(w, BASE)}` : "", border ? "border:1px solid currentColor" : ""].filter(Boolean).join(";");
    return `<img src="/images/${file}" alt="${esc(alt)}"${css ? ` style="${css}"` : ""}>`;
  }
  const inner = node.childNodes.map((c) => inline(c, inheritedSize)).join("");
  if (tag === "a") {
    const href = node.getAttribute("href");
    if (!href || href.startsWith("#")) return inner;
    return `<a href="${esc(unwrapGoogleUrl(href))}">${inner}</a>`;
  }
  if (tag === "sup" || tag === "sub") return `<${tag}>${inner}</${tag}>`;
  if (tag !== "span") return inner;

  const s = styleOf(node);
  let out = inner;
  if (!out.replace(/<br>/g, "").trim() && !out.includes("<img")) return out; // whitespace keeps no styling
  if (s["vertical-align"] === "super") out = `<sup>${out}</sup>`;
  if (s["vertical-align"] === "sub") out = `<sub>${out}</sub>`;
  if (/underline/.test(s["text-decoration"] || "") && !node.querySelector("a")) out = `<u>${out}</u>`;
  if (/line-through/.test(s["text-decoration"] || "")) out = `<s>${out}</s>`;
  if (s["font-style"] === "italic") out = `<em>${out}</em>`;
  if (parseInt(s["font-weight"] || "400", 10) >= 600) out = `<strong>${out}</strong>`;
  const size = pt(s["font-size"]);
  if (size && Math.abs(size - inheritedSize) > 0.1) out = `<span style="font-size:${round(size / inheritedSize)}em">${out}</span>`;
  return out;
}

// Merge neighbouring identical wrappers that Docs splits into separate runs.
const tidy = (html) => {
  let prev;
  do {
    prev = html;
    html = html
      .replace(/<\/(strong|em|u|s)><\1>/g, "")
      .replace(/<\/span><span style="(font-size:[\d.]+em)">/g, (m, a) => m); // sizes kept as-is
  } while (html !== prev);
  return html;
};

// ---------- paragraphs ----------
function paragraph(el, tagName = "p") {
  const s = styleOf(el);
  const css = [];
  const align = s["text-align"];
  if (align === "center" || align === "right" || align === "justify") css.push(`text-align:${align}`);
  const left = pt(s["margin-left"]) + pt(s["padding-left"]);
  const right = pt(s["margin-right"]) + pt(s["padding-right"]);
  const indent = pt(s["text-indent"]);
  // A negative first-line indent only hangs an opening quote mark; keep it when the paragraph is indented.
  if (left) css.push(`margin-left:${em(left, BASE)}`);
  if (right) css.push(`margin-right:${em(right, BASE)}`);
  if (indent && (indent > 0 || left)) css.push(`text-indent:${em(indent, BASE)}`);
  const top = pt(s["padding-top"]) + pt(s["margin-top"]);
  const bottom = pt(s["padding-bottom"]) + pt(s["margin-bottom"]);
  css.push(`margin-top:${em(top, BASE)}`, `margin-bottom:${em(bottom, BASE)}`);

  const html = tidy(el.childNodes.map((c) => inline(c, BASE)).join("")).trim();
  const empty = !html.replace(/<br>| |&nbsp;/g, "").trim() && !html.includes("<img");
  if (empty) {
    // A blank line in the Doc: keep its height (the line's own type size).
    const spanSize = pt(styleOf(el.querySelector("span"))["font-size"]) || pt(s["font-size"]) || BASE;
    return `<p class="blank" style="font-size:${round(spanSize / BASE)}em;${css.filter((c) => c.startsWith("margin-t") || c.startsWith("margin-b")).join(";")}"></p>`;
  }
  return `<${tagName} style="${css.join(";")}">${html}</${tagName}>`;
}

function blocks(container) {
  const out = [];
  for (const el of container.childNodes) {
    const tag = el.tagName?.toLowerCase();
    if (!tag) continue;
    if (tag === "p" || /^h[1-6]$/.test(tag)) out.push(paragraph(el));
    else if (tag === "table") out.push(table(el));
    else if (tag === "hr") out.push("<hr>");
    else if (tag === "ul" || tag === "ol") {
      const items = el.querySelectorAll(":scope > li").map((li) => paragraph(li, "li"));
      out.push(`<${tag} class="doc-list">${items.join("\n")}</${tag}>`);
    } else if (tag === "div") out.push(...blocks(el));
  }
  return out;
}

function table(el) {
  // One grid for the whole table, so rows line up side by side as in the Doc.
  // On phones the cells stack column by column (--col), so each column reads in order.
  const rows = el.querySelectorAll("tr");
  const widths = rows[0].querySelectorAll("td").map((td) => pt(styleOf(td).width) || 1);
  const cols = widths.map((w) => `${round(w)}fr`).join(" ");
  const cells = [];
  const started = new Set();
  for (const tr of rows) {
    tr.querySelectorAll("td").forEach((td, i) => {
      const inner = blocks(td);
      const blank = inner.every((b) => b.startsWith('<p class="blank"'));
      const first = !blank && i && !started.has(i);
      cells.push(blank
        ? `<div class="cell gutter"></div>`
        : `<div class="cell${first ? " col-start" : ""}" style="--col:${i}">\n${inner.join("\n")}\n</div>`);
      if (!blank) started.add(i);
    });
  }
  return `<div class="doc-table" style="grid-template-columns:${cols}">\n${cells.join("\n")}\n</div>`;
}

// ---------- assemble ----------
let all = blocks(body);
// Drop blank lines at the very start and end.
while (all.length && all[0].startsWith('<p class="blank"')) all.shift();
while (all.length && all.at(-1).startsWith('<p class="blank"')) all.pop();

const plain = (h) => parse(h.replace(/<br>/g, " ")).text.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
const title = plain(all.shift() || "");
let subtitle = "";
if (all.length && !all[0].startsWith("<div")) subtitle = plain(all.shift());
while (all.length && all[0].startsWith('<p class="blank"')) all.shift();

// Keep settings from the existing piece (date, description, theme, revised, image...).
const existing = ["md", "html"].map((ext) => path.join(PIECES, `${slug}.${ext}`)).find((f) => fs.existsSync(f));
const keep = {};
if (existing) {
  const fm = fs.readFileSync(existing, "utf8").match(/^---\n([\s\S]*?)\n---/);
  if (fm) {
    const lines = fm[1].split("\n");
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^([A-Za-z]+):(.*)$/);
      if (!m) continue;
      let block = [lines[i]];
      while (i + 1 < lines.length && /^\s+/.test(lines[i + 1])) block.push(lines[++i]);
      keep[m[1]] = block.join("\n");
    }
  }
}
const yamlStr = (s) => `>-\n  ${s}`;
const fm = [
  `title: ${yamlStr(title)}`,
  keep.date || `date: ${dateArg || new Date().toISOString().slice(0, 10)}`,
  subtitle ? `subtitle: ${yamlStr(subtitle)}` : "",
  ...["description", "theme", "revised", "image", "status", "css"].map((k) => keep[k] || ""),
  docId ? `doc: ${docId}` : keep.doc || "",
  "fromDoc: true",
  // The page is HTML made from the Doc; nothing in it is a template.
  "templateEngineOverride: false",
].filter(Boolean);

const out = `---\n${fm.join("\n")}\n---\n${all.join("\n")}\n`;
const target = path.join(PIECES, `${slug}.html`);
fs.writeFileSync(target, out);
const oldMd = path.join(PIECES, `${slug}.md`);
if (fs.existsSync(oldMd)) fs.unlinkSync(oldMd);
console.log(`${path.relative(ROOT, target)}: "${title}" — ${all.length} blocks, body ${BASE}pt${imageCount ? `, ${imageCount} image(s)` : ""}`);
