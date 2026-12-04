// Permanent-address safeguard.
//
// published-urls.txt lists every address that has ever been published.
// After each build, this checks that every one of them still works: either the
// page exists, or src/_redirects sends it somewhere. If any is missing, the
// build fails, so Cloudflare keeps the last good version live.
//
//   npm run build      build the site and run this check
//   npm run register   add any new pages to published-urls.txt (after a build)

import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const site = path.join(root, "_site");
const registryFile = path.join(root, "published-urls.txt");
const redirectsFile = path.join(root, "src", "_redirects");
const register = process.argv.includes("--register");

const readLines = (file) =>
  fs.existsSync(file)
    ? fs.readFileSync(file, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
    : [];

const registry = readLines(registryFile);
const redirected = new Set(readLines(redirectsFile).map((l) => l.split(/\s+/)[0]));

const exists = (url) => {
  const p = path.join(site, decodeURI(url));
  if (url.endsWith("/")) return fs.existsSync(path.join(p, "index.html"));
  return fs.existsSync(p) || fs.existsSync(p + ".html") || fs.existsSync(path.join(p, "index.html"));
};

// Pieces marked `status: revision` are unpublished on purpose: their addresses
// stay reserved for the revised version and are allowed to be missing for now.
const piecesDir = path.join(root, "src", "pieces");
const reserved = new Set(
  fs.readdirSync(piecesDir)
    .filter((f) => /\.(md|html|njk)$/.test(f))
    .filter((f) => /^status:\s*revision\s*$/m.test(fs.readFileSync(path.join(piecesDir, f), "utf8").split(/^---$/m)[1] || ""))
    .map((f) => "/" + f.replace(/\.(md|html|njk)$/, "") + "/")
);

const missing = registry.filter((url) => !exists(url) && !redirected.has(url) && !reserved.has(url));

// Pages in this build, read from the generated sitemap
const sitemap = fs.readFileSync(path.join(site, "sitemap.xml"), "utf8");
const built = [...sitemap.matchAll(/<loc>https?:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map((m) => m[1]);
const unregistered = built.filter((url) => !registry.includes(url));

if (missing.length) {
  console.error("\nBUILD STOPPED: these published addresses would break:");
  missing.forEach((u) => console.error("  " + u));
  console.error("Restore the page, or add a line to src/_redirects pointing it to its new address.\n");
  process.exit(1);
}

if (unregistered.length) {
  if (register) {
    const header = fs.existsSync(registryFile) ? "" : "# Every address ever published. Never remove a line.\n";
    fs.appendFileSync(registryFile, header + unregistered.join("\n") + "\n");
    console.log("Registered as permanent:");
    unregistered.forEach((u) => console.log("  " + u));
  } else {
    console.log("New pages not yet registered (run `npm run register`):");
    unregistered.forEach((u) => console.log("  " + u));
  }
} else {
  console.log(`All ${registry.length - reserved.size} published addresses are intact.`);
}
if (reserved.size) {
  console.log("Reserved while in revision:");
  [...reserved].forEach((u) => console.log("  " + u));
}
