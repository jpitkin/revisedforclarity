# Revised for Clarity

Source for [revisedforclarity.com](https://revisedforclarity.com). Built with Eleventy, hosted on Cloudflare Pages. Every change saved to GitHub is published automatically in about a minute.

## Add a piece

Create a file in `src/pieces/`. The file name becomes the permanent address:
`src/pieces/each-day-is-different.md` → `revisedforclarity.com/each-day-is-different/`

```
---
title: Each Day Is Different
date: 2027-01-15
opening: The question at the top of the page.
quote: The quote itself, without quotation marks.
author: Paulo Coelho
about: One line about the author (optional)
theme: soil
---

Body paragraphs in plain text, separated by a blank line.

A paragraph can take a named style by ending it with a label on the next line:
{.turn}
```

Named styles: `{.turn}` (centered italic with a short rule above), `{.closing}` (centered final question).

## Publish a piece from its Google Doc (the usual way)

The Google Doc is the master copy. Export it from Drive as HTML (File → Download → Web page, or the Drive API's `text/html` export), then:

```
node scripts/doc-to-piece.js export.html <slug> --doc <googleDocId>
```

This writes `src/pieces/<slug>.html` with the Doc's own formatting: alignment (left, centered, right, justified), left and first-line indents, spacing before and after paragraphs, blank lines, bold / italic / underline, relative type sizes, side-by-side tables (stacked on phones) and images. The site keeps its own typeface, colours and line height. The Doc's first line is the title and the second the subtitle; the piece's date and any extra settings already on the site are kept.

## Audio player

Each piece with a recording in the podcast feed shows a play bar at its end, after the footnotes and just above the line over the citation. Once a new or re-recorded episode is in the feed, run `npm run audio` and commit `src/_data/audio.json`. A piece without a recording shows no player.

## Edit a piece

Change the file and save it to GitHub. The address stays the same. Optionally add `revised: 2027-03-01` at the top to show a "Revised" line.

## Design a page your own way

- `css:` at the top of a piece adds styles for that page only.
- `theme: name` uses `src/styles/name.css` (copy `book.css`, the default, to start a new one).
- A fully hand-built page: put an `.html` file in `src/pieces/` with `layout: false` at the top.

## Unpublish (In revision)

Add `status: revision` at the top of a piece. It leaves the site, the home page and the sitemap, but its file and its address stay: the address is reserved, and removing the line brings the piece back at the same address.

## Permanent addresses

`published-urls.txt` lists every address ever published. The build fails if any of them would stop working, so a mistake never reaches the live site. After adding pages, run `npm run build` then `npm run register`.

**Never rename a piece's file.** If you must, add a line to `src/_redirects`:
`/old-name/   /new-name/   301`

## Run it on your computer

```
npm install
npm start        # preview at http://localhost:8080
npm run build    # build and check addresses
```
