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

  // All pieces, alphabetical by title (home page list)
  eleventyConfig.addCollection("pieces", (api) =>
    api.getFilteredByGlob("src/pieces/*.{md,html,njk}").sort((a, b) =>
      String(a.data.title).localeCompare(String(b.data.title), "en", { sensitivity: "base" }))
  );

  eleventyConfig.addFilter("monthYear", (d) =>
    new Date(d).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })
  );
  eleventyConfig.addFilter("isoDate", (d) => new Date(d).toISOString().slice(0, 10));
  // Home page blurb: a blank line starts a new paragraph, a single line break stays a line break.
  eleventyConfig.addFilter("blurbParas", (t) =>
    String(t || "").replace(/\r\n?/g, "\n").split(/\n[ \t]*\n+/).map((p) => p.trim()).filter(Boolean)
      .map((p) => '<p class="blurb">' + p.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").split(/[ \t]*\n[ \t]*/).join("<br>\n") + "</p>")
      .join("\n  "));
  eleventyConfig.addFilter("year", (d) => new Date(d).getUTCFullYear());

  return {
    dir: { input: "src", output: "_site", includes: "_includes", data: "_data" },
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
  };
}
