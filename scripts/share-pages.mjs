// Writes a small page per item at i/<slug>/index.html, so a shared link previews that
// item (name, details, image) in Discord and other apps, which read a page's meta tags
// without running JavaScript. Each page sends visitors straight on to ?item=<slug>.
// The deploy runs this on the assembled site; nothing it writes is committed.
//
// Usage: node scripts/share-pages.mjs [site folder, default site/]
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "site"));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

const TODAY = new Date().toISOString().slice(0, 10);
const day = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

// Where the item stands today (as of this deploy; data refreshes redeploy several times a day).
function standing(i) {
  if (i.codes?.length) {
    const c = i.codes[i.codes.length - 1]; // the newest code
    if (c.defunct || (c.expires && c.expires < TODAY)) return `Code expired${c.expires ? ` ${day(c.expires)}` : ""}.`;
    return c.expires ? `Code ${c.code} · expires ${day(c.expires)}.` : `Code ${c.code} · may still work.`;
  }
  const p = i.period;
  if (i.ongoing) return "Claimable now.";
  if (p?.end && p.end >= TODAY && (!p.start || p.start <= TODAY)) return `Claimable now · ends ${day(p.end)}.`;
  if (p?.start && p.start > TODAY) return `Coming ${day(p.start)}.`;
  if (p?.end) return `Ended ${day(p.end)}.`;
  return "";
}

// One line: what and where it's from, where it stands, then how to get it.
function summary(i) {
  const where = [i.category, i.group !== i.category ? i.group : null].filter(Boolean).join(" · ");
  const facts = i.details.flat()
    .filter((d) => d.label && !/^code$|expir|^note$/i.test(d.label) && !/^[—–-]$/.test(d.value.trim()))
    .map((d) => `${d.label}: ${d.value.replace(/\s*•\s*/g, "; ")}`);
  return clip([`${i.type} · ${where}.`, standing(i), facts.join(" · ")].filter(Boolean).join(" "), 200);
}

// Link previews: Discord, iMessage, Telegram and X show WebP, but LinkedIn and some WhatsApp
// versions don't, so each page gets a PNG copy of its image (preview.png). It needs the webp
// tools (dwebp, webpmux; apt install webp). Without them, pages point at the WebP instead.
let tools = true;
try { execFileSync("dwebp", ["-version"], { stdio: "ignore" }); } catch { tools = false; }
async function toPng(webp, png) {
  if (!tools || !webp.endsWith(".webp")) return null;
  try {
    execFileSync("dwebp", ["-quiet", webp, "-o", png], { stdio: "ignore" });
  } catch {
    // Animated (some sprays): dwebp can't read those, so take the first frame.
    try {
      const frame = `${png}.frame.webp`;
      execFileSync("webpmux", ["-get", "frame", "1", webp, "-o", frame], { stdio: "ignore" });
      execFileSync("dwebp", ["-quiet", frame, "-o", png], { stdio: "ignore" });
      await rm(frame, { force: true });
    } catch { return null; }
  }
  const head = await readFile(png);
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) }; // the PNG's IHDR
}

async function main() {
  const src = await readFile(path.join(DIR, "data/items.js"), "utf8");
  const { items } = JSON.parse(src.slice(src.indexOf("{"), src.lastIndexOf("}") + 1));
  // The live address, from the home page's canonical link.
  const home = await readFile(path.join(DIR, "index.html"), "utf8");
  const site = home.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
  if (!site) throw new Error("No canonical link in index.html");

  const out = path.join(DIR, "i");
  await rm(out, { recursive: true, force: true });
  if (!tools) console.warn("No dwebp: link previews will use the WebP images.");
  let pngs = 0;
  for (const i of items) {
    await mkdir(path.join(out, i.slug), { recursive: true });
    const url = new URL(`i/${encodeURIComponent(i.slug)}/`, site).href;
    // Player cards have a wide banner that fills a large preview; other art is a thumbnail.
    // Titles have no art, so they use the site's preview image.
    const [img, card] = i.imageWide ? [i.imageWide, "summary_large_image"]
      : i.imageLarge || i.image ? [i.imageLarge || i.image, "summary"]
      : ["assets/og.png", "summary_large_image"];
    // A PNG copy where the art is a local WebP; otherwise the image as it is.
    const size = /^https?:/.test(img) ? null : await toPng(path.join(DIR, img), path.join(out, i.slug, "preview.png"));
    if (size) pngs++;
    const image = size ? new URL(`i/${encodeURIComponent(i.slug)}/preview.png`, site).href : new URL(img, site).href;
    const imageTags = size
      ? `\n  <meta property="og:image:type" content="image/png">\n  <meta property="og:image:width" content="${size.width}">\n  <meta property="og:image:height" content="${size.height}">`
      : "";
    const title = `${i.name} · VAL DROPS`;
    const desc = summary(i);
    const page = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' https://wiki.playvalorant.com; base-uri 'none'; form-action 'none'">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}">
  <meta name="robots" content="noindex">
  <link rel="canonical" href="${esc(url)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="VAL DROPS">
  <meta property="og:title" content="${esc(i.name)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:url" content="${esc(url)}">
  <meta property="og:image" content="${esc(image)}">${imageTags}
  <meta property="og:image:alt" content="${esc(i.name)}">
  <meta name="twitter:card" content="${card}">
  <meta name="theme-color" content="#7c3aed">
  <meta http-equiv="refresh" content="0; url=../../?item=${encodeURIComponent(i.slug)}">
</head>
<body>
  <p><a href="../../?item=${encodeURIComponent(i.slug)}">${esc(i.name)} on VAL DROPS</a></p>
</body>
</html>
`;
    await writeFile(path.join(out, i.slug, "index.html"), page);
  }
  console.log(`Wrote ${items.length} share pages (${pngs} with PNG previews) to ${path.relative(process.cwd(), out) || out}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
