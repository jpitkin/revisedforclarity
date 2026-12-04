// Settings for every piece in this folder.
// A piece with `status: revision` is unpublished: it is not built, not listed,
// and its address stays reserved (see scripts/check-urls.js) until it comes back.
export default {
  layout: "piece.njk",
  eleventyComputed: {
    permalink: (d) => (d.status === "revision" ? false : `/${d.page.fileSlug}/`),
    eleventyExcludeFromCollections: (d) => d.status === "revision",
  },
};
