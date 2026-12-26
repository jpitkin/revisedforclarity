import markdownItAttrs from "markdown-it-attrs";

export default function (eleventyConfig) {
  // Lets a Markdown paragraph take a named style: end it with {.turn}
  eleventyConfig.amendLibrary("md", (md) => md.use(markdownItAttrs));

  // Files copied to the site as-is
  eleventyConfig.addPassthroughCopy("src/styles");
  eleventyConfig.addPassthroughCopy("src/images");
  eleventyConfig.addPassthroughCopy({ "src/_redirects": "_redirects" });
  eleventyConfig.addPassthroughCopy({ "src/robots.txt": "robots.txt" });

  // Site-wide rule (John, 2026-12-08): the attribution line ("— Author") sits
  // close under its quote, whatever spacing the Doc has. Any paragraph that
  // starts with an em dash and follows another paragraph gets the class
  // "attribution", and the gap between the two is capped at ATTRIBUTION_GAP.
  const ATTRIBUTION_GAP = 0.2; // em
  const P = /<p\b([^>]*)>([\s\S]*?)<\/p>/g;
  const startsWithDash = (inner) => /^(?:\s|<[^>]+>)*(?:&mdash;|\u2014|-\s)/.test(inner); // "- Author" too
  const marginOf = (attrs, side) => {
    const m = attrs.match(new RegExp(`margin-${side}:\\s*([\\d.]+)em`));
    return m ? parseFloat(m[1]) : null;
  };
  const setMargin = (attrs, side, value) => {
    const decl = `margin-${side}:${value}em`;
    if (new RegExp(`margin-${side}:`).test(attrs))
      return attrs.replace(new RegExp(`margin-${side}:[^;"]*`), decl);
    if (/style="/.test(attrs)) return attrs.replace(/style="/, `style="${decl};`);
    return `${attrs} style="${decl}"`;
  };
  eleventyConfig.addTransform("attribution-spacing", function (content) {
    if (!(this.page.outputPath || "").endsWith(".html") || !content.includes('class="doc"')) return content;
    const paras = [...content.matchAll(P)];
    const edits = [];
    for (let i = 1; i < paras.length; i++) {
      const prev = paras[i - 1], cur = paras[i];
      const between = content.slice(prev.index + prev[0].length, cur.index);
      if (between.trim() !== "" || !startsWithDash(cur[2]) || startsWithDash(prev[2])) continue;
      if (cur[2].replace(/<[^>]+>/g, "").length > 200) continue; // a sentence, not a byline
      const prevBottom = marginOf(prev[1], "bottom") ?? 0;
      let prevAttrs = setMargin(prev[1], "bottom", Math.min(prevBottom, ATTRIBUTION_GAP));
      let curAttrs = setMargin(cur[1], "top", 0);
      curAttrs = /class="/.test(curAttrs)
        ? curAttrs.replace(/class="/, 'class="attribution ')
        : ` class="attribution"${curAttrs}`;
      edits.push([prev, `<p${prevAttrs}>${prev[2]}</p>`], [cur, `<p${curAttrs}>${cur[2]}</p>`]);
    }
    // Apply from the end so earlier offsets stay valid. A paragraph is never
    // edited twice: an attribution can't also be the line before one.
    let out = content;
    for (const [m, html] of edits.sort((x, y) => y[0].index - x[0].index)) {
      out = out.slice(0, m.index) + html + out.slice(m.index + m[0].length);
    }
    return out;
  });

  // Site-wide rule (John, 2026-12-08): the restatement (the quote rewritten,
  // set in italics) is indented on both sides, narrower than the body text,
  // whatever margins the Doc has. It is found as the last all-italic paragraph
  // of Part 1 (before the first <hr>), not counting the opening quote, its
  // attribution, or anything inside a table.
  const RESTATEMENT_INDENT = 2.08; // em, each side (what John set in the Healing Doc)
  eleventyConfig.addTransform("restatement-indent", function (content) {
    if (!(this.page.outputPath || "").endsWith(".html") || !content.includes('<article class="doc">')) return content;
    const start = content.indexOf('<article class="doc">');
    const end = content.indexOf("</article>", start);
    let part1End = content.indexOf("<hr", start);
    if (part1End === -1 || part1End > end) part1End = end;
    const table = content.indexOf('<div class="doc-table"', start);
    if (table !== -1 && table < part1End) part1End = table;
    const region = content.slice(start, part1End);
    const paras = [...region.matchAll(P)];
    const allItalic = (inner) => /^\s*<em>(?:(?!<\/em>)[\s\S])*<\/em>\s*$/.test(inner);
    const quoteLike = (inner) => /^(?:\s|<[^>]+>)*(?:&ldquo;|\u201c|"|&mdash;|\u2014|-\s)/.test(inner);
    const ok = (m, i) => i >= 2 && allItalic(m[2]) && !quoteLike(m[2]) && !/class="attribution/.test(m[1]);
    let last = -1;
    paras.forEach((m, i) => { if (ok(m, i)) last = i; });
    if (last === -1) return content;
    // A restatement can run over several italic lines in a row: indent them all
    let first = last;
    while (first > 0 && ok(paras[first - 1], first - 1) &&
      region.slice(paras[first - 1].index + paras[first - 1][0].length, paras[first].index).trim() === "") first--;
    let out = content;
    for (let i = last; i >= first; i--) out = indent(out, start + paras[i].index, paras[i]);
    return out;
  });
  function indent(content, at, pick) {
    let attrs = pick[1].replace(/margin-(left|right):[^;"]*;?/g, "").replace(/text-indent:[^;"]*;?/g, "");
    const decl = `margin-left:${RESTATEMENT_INDENT}em;margin-right:${RESTATEMENT_INDENT}em`;
    attrs = /style="/.test(attrs) ? attrs.replace(/style="/, `style="${decl};`) : `${attrs} style="${decl}"`;
    attrs = /class="/.test(attrs) ? attrs.replace(/class="/, 'class="restatement ') : ` class="restatement"${attrs}`;
    return content.slice(0, at) + `<p${attrs}>${pick[2]}</p>` + content.slice(at + pick[0].length);
  }

  // Site-wide rule (John, 2026-12-17): the line under a quote gives the name only,
  // with a footnote number ("— Ram Dass¹"); the notes on the author and the work sit
  // at the very end of the piece. In the Doc they are the last paragraphs, each
  // starting with its number in superscript. Here they are gathered into
  // <div class="footnotes"> (smaller type, a short rule above), and each number
  // under a quote links down to its note.
  const FN_START = /^(?:\s|<(?!sup)[^>]+>)*<sup>\s*(\d+)\s*<\/sup>/;
  eleventyConfig.addTransform("footnotes", function (content) {
    if (!(this.page.outputPath || "").endsWith(".html") || !content.includes('<article class="doc">')) return content;
    const start = content.indexOf('<article class="doc">');
    const end = content.indexOf("</article>", start);
    let body = content.slice(start, end);
    // Walk back from the end over trailing blank lines and footnote paragraphs.
    const paras = [...body.matchAll(P)];
    let cut = body.length, notes = [], i = paras.length - 1;
    const tail = (m) => body.slice(m.index + m[0].length, cut).replace(/<\/?(?:div)[^>]*>/g, "").trim();
    for (; i >= 0; i--) {
      const m = paras[i];
      if (tail(m) !== "") break; // something other than a paragraph sits after it
      const blank = /class="blank/.test(m[1]) && m[2].trim() === "";
      const fn = m[2].match(FN_START);
      if (!blank && !fn) break;
      if (fn) notes.unshift({ m, n: fn[1] });
      cut = m.index;
    }
    if (!notes.length) return content;
    const first = notes[0].m.index;
    const lead = body.slice(0, first).replace(/(?:<p class="blank"[^>]*><\/p>\s*)+$/, "");
    const html = notes.map(({ m, n }) => {
      const inner = m[2].replace(FN_START, (s) => s.replace(/<sup>\s*\d+\s*<\/sup>/, `<sup><a href="#fnref${n}">${n}</a></sup>`));
      const attrs = m[1].replace(/\s*id="[^"]*"/, "");
      return `<p id="fn${n}"${attrs}>${inner}</p>`;
    }).join("\n");
    // The numbers under the quotes link to their notes
    // (the first <sup>N</sup> above the notes for each note number)
    const seen = new Set(notes.map((x) => x.n));
    const linked = lead.replace(/<sup>\s*(\d+)\s*<\/sup>/g, (s, n) => {
      if (!seen.has(n)) return s;
      seen.delete(n);
      return `<sup class="fnref"><a id="fnref${n}" href="#fn${n}">${n}</a></sup>`;
    });
    body = `${linked}\n<div class="footnotes">\n${html}\n</div>\n`;
    return content.slice(0, start) + body + content.slice(end);
  });

  // Where a reader who clicks "Read more of ..." in the Sunday email picks the piece up again: /<slug>/#read-on.
  // It is the last thing they read in the email (John, 2026-12-25), so the page opens a few
  // lines above the line between Part 1 and Part 2: at the last paragraph of Part 1, or, when
  // that is a closing question, at the paragraph before it (usually the restatement).
  eleventyConfig.addTransform("read-on-anchor", function (content) {
    if (!(this.page.outputPath || "").endsWith(".html")) return content;
    const start = content.indexOf('<article class="doc">');
    if (start === -1) return content;
    const hr = content.indexOf("<hr", start);
    if (hr === -1 || hr > content.indexOf("</article>", start)) return content;
    const paras = [...content.slice(start, hr).matchAll(P)].filter((m) => !/class="blank/.test(m[1]) && m[2].trim() !== "");
    if (!paras.length) return content;
    const isRestatement = (m) => /class="restatement/.test(m[1]);
    let i = paras.length - 1;
    if (i > 0 && /\?$/.test(paras[i][2].replace(/<[^>]+>/g, "").trim())) i--;
    while (i > 0 && isRestatement(paras[i]) && isRestatement(paras[i - 1])) i--;
    const at = start + paras[i].index + 2; // just after "<p"
    return content.slice(0, at) + ' id="read-on"' + content.slice(at);
  });

  // Site-wide rule (John, 2026-12-25): the play bar (src/_includes/player.njk) sits just
  // above the line over the footnotes. A piece without footnotes keeps it at the very end.
  // This runs after the footnotes are gathered.
  eleventyConfig.addTransform("player-place", function (content) {
    if (!(this.page.outputPath || "").endsWith(".html")) return content;
    const player = content.match(/<div class="player">[\s\S]*?<\/script>\n?/);
    const notes = content.indexOf('<div class="footnotes">');
    if (!player || notes === -1 || player.index < notes) return content;
    const rest = content.slice(0, player.index) + content.slice(player.index + player[0].length);
    return rest.slice(0, notes) + player[0] + rest.slice(notes);
  });

  // All pieces, alphabetical by title (home page list)
  eleventyConfig.addCollection("pieces", (api) =>
    api.getFilteredByGlob("src/pieces/*.{md,html,njk}").sort((a, b) =>
      String(a.data.title).localeCompare(String(b.data.title), "en", { sensitivity: "base" }))
  );

  eleventyConfig.addFilter("monthYear", (d) =>
    new Date(d).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })
  );
  eleventyConfig.addFilter("isoDate", (d) => new Date(d).toISOString().slice(0, 10));
  // Home page blurb: a blank line starts a new paragraph, a single line break stays a line break,
  // and a web address becomes a link.
  eleventyConfig.addFilter("blurbParas", (t) =>
    String(t || "").replace(/\r\n?/g, "\n").split(/\n[ \t]*\n+/).map((p) => p.trim()).filter(Boolean)
      .map((p) => '<p class="blurb">' + p.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/\bhttps?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]”’]/g, (u) => `<a href="${u}">${u}</a>`)
        .split(/[ \t]*\n[ \t]*/).join("<br>\n") + "</p>")
      .join("\n  "));
  eleventyConfig.addFilter("year", (d) => new Date(d).getUTCFullYear());

  return {
    dir: { input: "src", output: "_site", includes: "_includes", data: "_data" },
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
  };
}
