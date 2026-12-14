// Finds items on the wiki's Player Cards, Sprays, Buddies and Player Titles pages
// that the site doesn't list, outside the sections that are plainly in game
// (store, battle passes, Agent Mastery and so on), and posts them to the
// maintainer's Discord channel as leads to check by hand.
//
// It mainly watches the "Unobtainable" tables: the wiki adds an item there when a
// patch puts it in the game files, often before Riot says how to get it (the 2026
// Flashback cards sat there for weeks). It also catches rows in sections the build
// doesn't read, such as a new section or a renamed one.
//
// It also posts once when the wiki moves a recorded row out of an "Unobtainable"
// table: that usually means the item just became obtainable (Night Ride Card moved
// to Broadcast Drops), and once the build lists it there is no other signal.
//
// And it posts redemption codes ("CC-…") that appear anywhere on those pages but not on
// the site. The build reads codes only from code tables, so it misses one in a footnote
// (Night Ride Card's was in a reference).
//
// Leads are never published. Each one is posted once; ops/leads.json records them.
// With no ops/leads.json yet, the first run records what's there and posts nothing.
//
// Usage: node scripts/find-leads.mjs <items.js> [--dry-run]
// Env:   DISCORD_ADMIN_WEBHOOK_URL  maintainer channel; without it leads are only
//                                   printed, and not recorded, so a later run posts them
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TYPE_PAGES, wikitext, clean, findTables, parseGalleries, itemsFromTable, pageUrl } from "./build-data.mjs";

const STATE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "ops", "leads.json");
const [itemsPath] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const DRY_RUN = process.argv.includes("--dry-run");
const WEBHOOK = process.env.DISCORD_ADMIN_WEBHOOK_URL;
// More than this in one run means the wiki changed its layout, not a wave of new rewards.
const MAX_LEADS = 10;
const CODE = /\bCC(?:-[A-Z0-9]+){2,}/g;

// Sections whose items are earned in game. A section under one of these is skipped too.
const IN_GAME = new Set([
  "Collection Bundles", "Battle Passes", "Agent Mastery", "Competitive", "Premier",
  "Login Bonus", "Closed Beta", "References", "Notes & References",
]);

// Like scripts/check-data.mjs: type + name, ignoring case and punctuation. The trailing
// type word is dropped too, since one wiki page can say "Claw and Order" and another
// "Claw and Order Spray".
const norm = (s) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const key = (type, name) => type + "§" + norm(name.replace(/\s+(spray|buddy|card|title)$/i, ""));

async function loadItems(file) {
  const src = await readFile(file, "utf8");
  return JSON.parse(src.replace(/^window\.VAL_DROPS\s*=\s*/, "").replace(/;\s*$/, "")).items;
}

// Every heading with the path of headings above it and its own text (up to the next heading).
function headingTree(text) {
  const heads = [...text.matchAll(/^(=+)\s*(.*?)\s*\1\s*$/gm)];
  const stack = [];
  return heads.map((m, i) => {
    const level = m[1].length;
    while (stack.length && stack.at(-1).level >= level) stack.pop();
    stack.push({ level, title: clean(m[2]) });
    const end = heads[i + 1]?.index ?? text.length;
    return { path: stack.map((h) => h.title), body: text.slice(m.index + m[0].length, end) };
  });
}

// Rows on one type page that aren't in an in-game section.
function pageRows({ page, type, text }) {
  const rows = [];
  for (const { path, body } of headingTree(text)) {
    if (path.some((t) => IN_GAME.has(t))) continue;
    const section = path.join(" › ");
    for (const g of parseGalleries(body)) rows.push({ page, type, section, name: g.name, details: [] });
    const tables = body.replace(/<gallery[^>]*>[\s\S]*?<\/gallery>/g, "");
    for (const t of findTables(tables)) {
      for (const it of itemsFromTable(t, { type })) {
        if (it.name) rows.push({ page, type: it.type || type, section, name: it.name, details: it.details });
      }
    }
  }
  if (!rows.length) throw new Error(`No rows found on ${page}. The wiki may have changed its layout.`);
  return rows;
}

// Codes in the page's text, footnotes included, with the line each one is on.
function pageCodes({ page, text }) {
  return text.split("\n").flatMap((line) => [...new Set(line.match(CODE) || [])].map((code) => ({
    id: `${page}|code|${code}`,
    page,
    code,
    // Keep the footnote's words: clean() would drop the whole reference.
    context: clean(line.replace(/<\/?ref[^>]*>/g, " ").replace(/^[|!]\s*/, "")),
  })));
}

const describeCode = (c) => `• **${c.code}** on <${pageUrl(c.page)}>: ${c.context.length > 300 ? c.context.slice(0, 299) + "…" : c.context}`;

const leadId = (r) => `${r.page}|${norm(r.section)}|${norm(r.name)}`;
const UNOBTAINABLE = "unobtainable";
const nameKey = (page, name) => page + "|" + norm(name);

// Recorded Unobtainable rows the wiki no longer lists as Unobtainable, with where they went.
function movedOut(seen, allRows, listed) {
  const stillUnobtainable = new Set(allRows.filter((r) => norm(r.section).includes(UNOBTAINABLE)).map((r) => nameKey(r.page, r.name)));
  const out = [];
  for (const id of seen) {
    const [page, section, name] = id.split("|");
    if (!section.includes(UNOBTAINABLE) || stillUnobtainable.has(page + "|" + name)) continue;
    const now = allRows.find((r) => nameKey(r.page, r.name) === page + "|" + name);
    out.push({ id, page, name: now?.name || name, row: now, onSite: now ? listed.has(key(now.type, now.name)) : false });
  }
  return out;
}

function describeMove(m) {
  const where = m.row ? `now under ${m.row.section}` : "no longer listed in a section this script reads";
  return `• **${m.name}** on <${pageUrl(m.page)}>: ${where}${m.onSite ? " (the site lists it now: check its dates and how to get it)" : ""}`;
}

function describe(r) {
  const info = r.details.map((d) => `${d.label ? d.label + ": " : ""}${d.value}`).join("; ");
  return `• **${r.name}** (${r.type}), ${r.section} on <${pageUrl(r.page)}>${info ? `: ${info}` : ""}`;
}

async function post(content) {
  const res = await fetch(WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "VAL Drops", content, allowed_mentions: { parse: [] } }),
  });
  if (!res.ok) throw new Error(`Discord webhook failed: ${res.status} ${await res.text()}`);
}

async function main() {
  if (!itemsPath) throw new Error("Usage: find-leads.mjs <items.js> [--dry-run]");
  const items = await loadItems(itemsPath);
  const listed = new Set(items.map((i) => key(i.type, i.name)));
  const pages = await Promise.all(TYPE_PAGES.map(async (p) => ({ ...p, text: await wikitext(p.page) })));
  const allRows = pages.flatMap(pageRows);
  const rows = allRows.filter((r) => !listed.has(key(r.type, r.name)));

  const state = await readFile(STATE, "utf8").then(JSON.parse).catch(() => null);
  const seen = new Set(state?.seen || []);
  const save = (ids) => writeFile(STATE, JSON.stringify({
    note: "Wiki rows already posted as leads by scripts/find-leads.mjs. Delete a line to post it again.",
    seen: [...ids].sort(),
  }, null, 1) + "\n");

  if (!state) {
    if (!DRY_RUN) await save(rows.map(leadId));
    console.log(`First run: recorded ${rows.length} wiki rows the site doesn't list. New ones will be posted from the next run.`);
    return;
  }

  const fresh = [...new Map(rows.filter((r) => !seen.has(leadId(r))).map((r) => [leadId(r), r])).values()];
  const moved = movedOut(seen, allRows, listed);
  const onSite = new Set(JSON.stringify(items).match(CODE) || []);
  const codes = [...new Map(pages.flatMap(pageCodes).filter((c) => !onSite.has(c.code) && !seen.has(c.id)).map((c) => [c.id, c])).values()];
  console.log(`${rows.length} wiki rows not on the site, ${fresh.length} new, ${moved.length} moved out of Unobtainable, ${codes.length} new codes.`);
  for (const r of fresh) console.log("  " + describe(r));
  for (const m of moved) console.log("  " + describeMove(m));
  for (const c of codes) console.log("  " + describeCode(c));
  if (!fresh.length && !moved.length && !codes.length) return;

  // Many rows leaving Unobtainable at once means the wiki renamed or split the table.
  // Warn, and keep them recorded so the warning repeats until the script is fixed.
  const movedFlood = moved.length > MAX_LEADS;
  const parts = [];
  // First, since a code can be redeemed right away and a long message gets cut at the end.
  if (codes.length) {
    parts.push("**Code on the wiki that the site doesn't list.** Check Riot's announcement, then add it to site/data/curated.json as a Code Redemption item.\n" +
      codes.slice(0, 5).map(describeCode).join("\n") + (codes.length > 5 ? `\n…and ${codes.length - 5} more, in the run log.` : ""));
  }
  if (movedFlood) {
    parts.push(`**${moved.length} Unobtainable rows disappeared at once.** The wiki probably renamed the table: check scripts/find-leads.mjs. First few:\n` +
      moved.slice(0, 5).map(describeMove).join("\n"));
  } else if (moved.length) {
    parts.push("**Moved out of Unobtainable on the wiki.** It has probably just become obtainable: find out how and when, and add the dates to site/data/curated.json with an official source.\n" +
      moved.map(describeMove).join("\n"));
  }

  const head = "**Possible new reward on the wiki.** Check how it's obtained; if it's out of game, add it to site/data/curated.json with an official source.";
  if (fresh.length > MAX_LEADS) {
    parts.push(`**${fresh.length} wiki rows the site doesn't list appeared at once.** That usually means the wiki changed its layout: check scripts/find-leads.mjs. First few:\n` +
      fresh.slice(0, 5).map(describe).join("\n"));
  } else if (fresh.length) {
    parts.push(`${head}\n${fresh.map(describe).join("\n")}`);
  }
  const content = parts.join("\n\n");

  if (DRY_RUN) return console.log("\n" + content);
  if (!WEBHOOK) return console.log("DISCORD_ADMIN_WEBHOOK_URL not set; leads not posted or recorded.");
  // Discord caps a message at 2000 characters.
  await post(content.length > 1990 ? content.slice(0, 1985) + "\n…" : content);
  // A moved row is posted once: drop it from the record. If it goes back to
  // Unobtainable it's posted again as a new lead.
  const gone = new Set(movedFlood ? [] : moved.map((m) => m.id));
  await save([...[...seen].filter((id) => !gone.has(id)), ...fresh.map(leadId), ...codes.map((c) => c.id)]);
}

main().catch((e) => { console.error(e); process.exit(1); });
