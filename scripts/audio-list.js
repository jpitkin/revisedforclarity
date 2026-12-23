// Matches each piece to its recording in the podcast feed, by title, and writes
// src/_data/audio.json (address and length), which the player on each piece reads.
// Run it after a new recording is in the feed: npm run audio
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const FEED = "https://jpitkin.github.io/Test/revised-for-clarity.xml";
const decode = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const key = (t) => decode(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

const res = await fetch(FEED);
if (!res.ok) throw new Error(`Could not read the podcast feed: ${res.status}`);
const episodes = new Map();
for (const [, item] of (await res.text()).matchAll(/<item>([\s\S]*?)<\/item>/g)) {
  const pick = (re) => item.match(re)?.[1] ?? "";
  const seconds = pick(/<itunes:duration>([^<]+)</).split(":").reduce((t, n) => t * 60 + Number(n), 0);
  episodes.set(key(pick(/<title>([\s\S]*?)<\/title>/)), { url: decode(pick(/<enclosure url="([^"]+)"/)), seconds });
}

const audio = {};
for (const file of readdirSync("src/pieces").filter((f) => /\.(html|md|njk)$/.test(f)).sort()) {
  const slug = file.replace(/\.\w+$/, "");
  const front = readFileSync(`src/pieces/${file}`, "utf8").split(/^---$/m)[1] || "";
  const title = (front.match(/^title:\s*(?:>-\s*\n\s+)?(.+)$/m)?.[1] || "").replace(/^"(.*)"$/, "$1");
  const episode = episodes.get(key(title));
  if (episode) audio[slug] = episode;
  else console.warn(`No recording found for ${slug}`);
}
writeFileSync("src/_data/audio.json", JSON.stringify(audio, null, 2) + "\n");
console.log(`${Object.keys(audio).length} pieces have a recording.`);
