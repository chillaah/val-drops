// Writes a small page per item at i/<slug>/index.html, so a shared link previews that
// item (name, details, image) in Discord and other apps, which read a page's meta tags
// without running JavaScript. Each page sends visitors straight on to ?item=<slug>.
// Items with dates also get i/<slug>/calendar.ics for the item view's Add to Calendar.
// The deploy runs this on the assembled site; nothing it writes is committed.
//
// Usage: node scripts/share-pages.mjs [site folder, default site/]
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import * as zlib from "node:zlib";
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

// One line: what and where it's from, where it stands, then how to get it. Calendar
// events skip "where it stands": it's as of this deploy and would go stale there.
function summary(i, { now = true } = {}) {
  const where = [i.category, i.group !== i.category ? i.group : null].filter(Boolean).join(" · ");
  const facts = i.details.flat()
    .filter((d) => d.label && !/^code$|expir|^note$/i.test(d.label) && !/^[—–-]$/.test(d.value.trim()))
    .map((d) => `${d.label}: ${d.value.replace(/\s*•\s*/g, "; ")}`);
  return clip([`${i.type} · ${where}.`, now ? standing(i) : "", facts.join(" · ")].filter(Boolean).join(" "), 200);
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

// ---------- X preview for player cards ----------
// A player card's wide banner (452×128) is below X's minimum for a large preview (300×157),
// so X gets its own image: the banner scaled to 1200px wide on a 1200×630 brand-dark canvas.
// It goes in twitter:image, after og:image, which the other apps keep using.
const BG = [0x0e, 0x0b, 0x16];
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
// zlib.crc32 is in Node 22.2 and later; older Node uses the table.
const crc32 = zlib.crc32 || ((buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; });
function pngChunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function encodePng(w, h, rgb) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  // Each row stored as the difference from the row above (PNG filter "Up"); compresses well.
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    const o = y * (1 + w * 3), row = y * w * 3;
    raw[o] = y ? 2 : 0;
    for (let x = 0; x < w * 3; x++) raw[o + 1 + x] = (rgb[row + x] - (y ? rgb[row - w * 3 + x] : 0)) & 255;
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk("IHDR", ihdr), pngChunk("IDAT", zlib.deflateSync(raw)), pngChunk("IEND", Buffer.alloc(0))]);
}
async function xImage(webp, png) {
  if (!tools || !webp.endsWith(".webp")) return false;
  const W = 1200, H = 630;
  const pam = `${png}.pam`;
  try { execFileSync("dwebp", ["-quiet", "-resize", String(W), "0", webp, "-pam", "-o", pam], { stdio: "ignore" }); } catch { return false; }
  const data = await readFile(pam);
  await rm(pam, { force: true });
  const end = data.indexOf("ENDHDR\n");
  const head = data.subarray(0, end).toString("latin1");
  const w = +head.match(/WIDTH (\d+)/)[1], h = +head.match(/HEIGHT (\d+)/)[1];
  const px = data.subarray(end + 7);
  const out = Buffer.alloc(W * H * 3);
  for (let k = 0; k < W * H; k++) out.set(BG, k * 3);
  const top = Math.round((H - Math.min(h, H)) / 2);
  for (let y = 0; y < Math.min(h, H); y++) {
    for (let x = 0; x < Math.min(w, W); x++) {
      const s = (y * w + x) * 4, d = ((top + y) * W + x) * 3, a = px[s + 3] / 255;
      for (let c = 0; c < 3; c++) out[d + c] = Math.round(px[s + c] * a + BG[c] * (1 - a));
    }
  }
  await writeFile(png, encodePng(W, H, out));
  return true;
}

// ---------- calendar ----------
// All-day events from the wiki's dates (Pacific time, or the event's venue): the claim window,
// or just its first or last day, and each code's expiry. Alarms at 9 AM on the first and last
// day. The item view (app.js, calendarEvents) shows Add to Calendar while one is still ahead.
const ymd = (s) => s.replaceAll("-", "");
const nextDay = (s) => new Date(Date.parse(`${s}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
function calendarEvents(i) {
  const p = i.period || {};
  const list = [];
  if (p.start && p.end) list.push({ id: "window", title: `Claimable: ${i.name}`, start: p.start, last: p.end });
  else if (p.end) list.push({ id: "last", title: `Last Day to Claim: ${i.name}`, start: p.end, last: p.end });
  else if (p.start) list.push({ id: "opens", title: `Opens: ${i.name}`, start: p.start, last: p.start });
  // A code that expires the day its window ends goes in that event rather than its own.
  for (const c of i.codes || []) {
    if (c.expires && !c.defunct && c.expires === list[0]?.last) list[0].code ??= c.code;
    else if (c.expires && !c.defunct) list.push({ id: `code-${c.code}`, title: `Code Expires: ${i.name}`, start: c.expires, last: c.expires, code: c.code });
  }
  return list;
}
// iCalendar text: escaped, and lines folded at 75 bytes (RFC 5545).
const icsText = (s) => String(s).replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
function fold(line) {
  const parts = [];
  let cur = "";
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > (parts.length ? 74 : 75)) { parts.push(cur); cur = ""; }
    cur += ch;
  }
  return [...parts, cur].join("\r\n ");
}
function calendarFile(i, url, desc) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const tz = i.period?.tz ? `the event's local time (${i.period.tz.replace(/_/g, " ")})` : "Pacific time";
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//VAL DROPS//Calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const e of calendarEvents(i)) {
    const about = [
      e.code ? `Code: ${e.code}` : null,
      desc,
      i.unconfirmed ? `Unconfirmed date: ${i.unconfirmed}` : null,
      `Dates follow the VALORANT Wiki, in ${tz}. Check the source before relying on them.`,
      url,
    ].filter(Boolean).join("\n\n");
    lines.push("BEGIN:VEVENT", `UID:${i.slug}-${e.id}@val-drops`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(e.start)}`, `DTEND;VALUE=DATE:${ymd(nextDay(e.last))}`,
      `SUMMARY:${icsText(e.title)}`, `DESCRIPTION:${icsText(about)}`, `URL:${url}`, "TRANSP:TRANSPARENT",
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsText(e.title)}`, "TRIGGER;RELATED=START:PT9H", "END:VALARM");
    if (e.last !== e.start) {
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsText(`Last day: ${i.name}`)}`, "TRIGGER;RELATED=END:-PT15H", "END:VALARM");
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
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
  let pngs = 0, xs = 0, cals = 0;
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
    const x = i.imageWide && !/^https?:/.test(i.imageWide) && await xImage(path.join(DIR, i.imageWide), path.join(out, i.slug, "x.png"));
    if (x) xs++;
    const xTags = x
      ? `\n  <meta name="twitter:image" content="${esc(new URL(`i/${encodeURIComponent(i.slug)}/x.png`, site).href)}">\n  <meta name="twitter:image:alt" content="${esc(i.name)}">`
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
  <meta name="twitter:card" content="${card}">${xTags}
  <meta name="theme-color" content="#7c3aed">
  <meta http-equiv="refresh" content="0; url=../../?item=${encodeURIComponent(i.slug)}">
</head>
<body>
  <p><a href="../../?item=${encodeURIComponent(i.slug)}">${esc(i.name)} on VAL DROPS</a></p>
</body>
</html>
`;
    await writeFile(path.join(out, i.slug, "index.html"), page);
    if (calendarEvents(i).length) {
      await writeFile(path.join(out, i.slug, "calendar.ics"), calendarFile(i, url, summary(i, { now: false })));
      cals++;
    }
  }
  console.log(`Wrote ${items.length} share pages to ${path.relative(process.cwd(), out) || out}: ${pngs} PNG previews, ${xs} X previews, ${cals} calendar files`);
}

main().catch((e) => { console.error(e); process.exit(1); });
