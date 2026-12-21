// The website itself is plain static files. This Worker adds one job: every
// Saturday at 6 AM Arizona time it schedules the next Sunday email in Kit,
// for 6 AM Sunday. John has that day to look at it, change it or cancel it in Kit.
//
// It needs one secret in Cloudflare, KIT_API_KEY. Without it, nothing is sent.

const API = "https://api.kit.com/v4";
const DAY = 24 * 60 * 60 * 1000;
const PREFIX = "weekly-email:"; // the note on each broadcast that says which piece it carries

export default {
  // Requests that match no file on the site (the 404 page)
  fetch: (request, env) => env.ASSETS.fetch(request),

  async scheduled(event, env) {
    if (!env.KIT_API_KEY) return console.log("KIT_API_KEY is not set, so no email was scheduled.");
    console.log(await scheduleNext(env, nextSunday(event.scheduledTime)));
  },
};

// The first Sunday 13:00 UTC (6 AM in Arizona) after the given time
export function nextSunday(from) {
  const d = new Date(from);
  d.setUTCHours(13, 0, 0, 0);
  while (d.getUTCDay() !== 0 || d.getTime() <= from) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

export async function scheduleNext(env, sendAt) {
  const res = await env.ASSETS.fetch(new Request("https://assets.local/email/pieces.json"));
  if (!res.ok) throw new Error(`Could not read the pieces: ${res.status}`);
  const pieces = await res.json();

  // Kit's own list of broadcasts is the record of what has gone out.
  const used = new Set();
  let after = "";
  do {
    const page = await kit(env, `/broadcasts?per_page=1000&slim=true${after && `&after=${encodeURIComponent(after)}`}`);
    for (const b of page.broadcasts) {
      if (!b.description?.startsWith(PREFIX)) continue;
      if (b.send_at && Math.abs(new Date(b.send_at) - sendAt) < DAY) return `Already scheduled: ${b.subject}`;
      used.add(b.description.slice(PREFIX.length));
    }
    after = page.pagination?.has_next_page ? page.pagination.end_cursor : "";
  } while (after);

  const piece = pieces.find((p) => !used.has(p.slug));
  if (!piece) return "Every piece has been sent. Nothing to schedule until there is a new one.";

  await kit(env, "/broadcasts", {
    subject: piece.title,
    preview_text: piece.subtitle,
    content: piece.html,
    description: PREFIX + piece.slug,
    public: false,
    published_at: sendAt.toISOString(),
    send_at: sendAt.toISOString(),
    subscriber_filter: [],
  });
  return `Scheduled "${piece.title}" for ${sendAt.toISOString()}`;
}

async function kit(env, path, body) {
  const res = await fetch(API + path, {
    method: body ? "POST" : "GET",
    headers: { "X-Kit-Api-Key": env.KIT_API_KEY, "Content-Type": "application/json", Accept: "application/json" },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Kit answered ${res.status}: ${await res.text()}`);
  return res.json();
}
