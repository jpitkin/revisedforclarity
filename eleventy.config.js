import markdownItAttrs from "markdown-it-attrs";

export default function (eleventyConfig) {
  // Lets a Markdown paragraph take a named style: end it with {.turn}
  eleventyConfig.amendLibrary("md", (md) => md.use(markdownItAttrs));

  // Files copied to the site as-is
  eleventyConfig.addPassthroughCopy("src/styles");
  eleventyConfig.addPassthroughCopy("src/images");
  eleventyConfig.addPassthroughCopy({ "src/_redirects": "_redirects" });
  eleventyConfig.addPassthroughCopy({ "src/robots.txt": "robots.txt" });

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
