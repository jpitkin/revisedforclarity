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
  const startsWithDash = (inner) => /^(?:\s|<[^>]+>)*(?:&mdash;|\u2014)/.test(inner);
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

  // All pieces, newest first
  eleventyConfig.addCollection("pieces", (api) =>
    api.getFilteredByGlob("src/pieces/*.{md,html,njk}").sort((a, b) => b.date - a.date)
  );

  eleventyConfig.addFilter("monthYear", (d) =>
    new Date(d).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })
  );
  eleventyConfig.addFilter("isoDate", (d) => new Date(d).toISOString().slice(0, 10));
  eleventyConfig.addFilter("year", (d) => new Date(d).getUTCFullYear());

  return {
    dir: { input: "src", output: "_site", includes: "_includes", data: "_data" },
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
  };
}
