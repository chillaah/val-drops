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
async function pageRows({ page, type }) {
  const text = await wikitext(page);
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

const leadId = (r) => `${r.page}|${norm(r.section)}|${norm(r.name)}`;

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
  const listed = new Set((await loadItems(itemsPath)).map((i) => key(i.type, i.name)));
  const rows = (await Promise.all(TYPE_PAGES.map(pageRows))).flat()
    .filter((r) => !listed.has(key(r.type, r.name)));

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
  console.log(`${rows.length} wiki rows not on the site, ${fresh.length} new.`);
  for (const r of fresh) console.log("  " + describe(r));
  if (!fresh.length) return;

  const head = "**Possible new reward on the wiki.** Check how it's obtained; if it's out of game, add it to site/data/curated.json with an official source.";
  const content = fresh.length > MAX_LEADS
    ? `**${fresh.length} wiki rows the site doesn't list appeared at once.** That usually means the wiki changed its layout: check scripts/find-leads.mjs. First few:\n` +
      fresh.slice(0, 5).map(describe).join("\n")
    : `${head}\n${fresh.map(describe).join("\n")}`;

  if (DRY_RUN) return console.log("\n" + content);
  if (!WEBHOOK) return console.log("DISCORD_ADMIN_WEBHOOK_URL not set; leads not posted or recorded.");
  // Discord caps a message at 2000 characters.
  await post(content.length > 1990 ? content.slice(0, 1985) + "\n…" : content);
  await save([...seen, ...fresh.map(leadId)]);
}

main().catch((e) => { console.error(e); process.exit(1); });
