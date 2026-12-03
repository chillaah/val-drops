// Tests the scheduler's decisions with a fake fetch. Run: node ops/scheduler/test.mjs
import assert from "node:assert/strict";
import { check } from "./worker.js";

const HOUR = 3600e3;
const NOW = Date.parse("2026-12-03T04:23:00Z");
const env = {
  REPO: "owner/repo",
  WORKFLOW: "update-data.yml",
  REF: "development",
  SITE_DATA_URL: "https://example.test/data/items.js",
  GITHUB_TOKEN: "t",
  DISCORD_WEBHOOK_URL: "https://discord.test/hook",
};

// site: hours since the last check (null = site down); run: hours since the latest run started.
function fake({ site, run = 10, dispatchStatus = 204 }) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body });
    if (String(url).startsWith(env.SITE_DATA_URL)) {
      if (site === null) return new Response("", { status: 503 });
      const checked = new Date(NOW - site * HOUR).toISOString().replace(/\.\d+Z$/, "Z");
      return new Response(`window.VAL_DROPS = {\n "checked": "${checked}",\n "generated": "2026-11-29T06:00:11.767Z",\n`);
    }
    if (String(url).endsWith("/runs?per_page=1")) {
      const created_at = new Date(NOW - run * HOUR).toISOString();
      return Response.json({ workflow_runs: [{ created_at, status: "completed", conclusion: "success", html_url: "https://github.test/run" }] });
    }
    if (String(url).endsWith("/dispatches")) return new Response(dispatchStatus === 204 ? null : "disabled", { status: dispatchStatus });
    if (String(url) === env.DISCORD_WEBHOOK_URL) return new Response(null, { status: 204 });
    throw new Error(`unexpected fetch ${url}`);
  };
  return calls;
}
const hit = (calls, end) => calls.some((c) => c.url.endsWith(end) || c.url === end);

const cases = [
  ["fresh site: nothing", { site: 2 }, (r, c) => {
    assert.equal(r.dispatched, false);
    assert.equal(hit(c, "/runs?per_page=1"), false);
    assert.equal(r.alerted, false);
  }],
  ["one run missed (7.5h): dispatch, no alert", { site: 7.5 }, (r, c) => {
    assert.equal(r.dispatched, true);
    assert.deepEqual(JSON.parse(c.find((x) => x.url.endsWith("/dispatches")).body), { ref: "development" });
    assert.equal(r.alerted, false);
  }],
  ["overdue but a run started 30 min ago: wait", { site: 8, run: 0.5 }, (r) => {
    assert.equal(r.dispatched, false);
    assert.match(r.notes[0], /not starting another/);
  }],
  ["27h stale: dispatch, no alert (not on a 12h step)", { site: 27.2 }, (r) => {
    assert.equal(r.dispatched, true);
    assert.equal(r.alerted, false);
  }],
  ["12.4h stale: dispatch and alert", { site: 12.4 }, (r, c) => {
    assert.equal(r.dispatched, true);
    assert.equal(r.alerted, true);
    const msg = JSON.parse(c.find((x) => x.url === env.DISCORD_WEBHOOK_URL).body).content;
    assert.match(msg, /hasn't checked the wiki in 12 hours/);
    assert.match(msg, /Started a new run/);
  }],
  ["workflow disabled: error noted in alert", { site: 24.5, dispatchStatus: 422 }, (r, c) => {
    assert.equal(r.dispatched, false);
    assert.match(r.notes[0], /Couldn't start Update data: HTTP 422/);
    assert.match(JSON.parse(c.find((x) => x.url === env.DISCORD_WEBHOOK_URL).body).content, /HTTP 422/);
  }],
  ["site down: dispatch, alert only at 00/12 UTC", { site: null }, (r) => {
    assert.equal(r.checked, null);
    assert.equal(r.dispatched, true);
    assert.equal(r.alerted, false); // NOW is 04:23 UTC
  }],
];

for (const [name, opts, verify] of cases) {
  const calls = fake(opts);
  verify(await check(env, NOW), calls);
  console.log(`ok - ${name}`);
}

{
  fake({ site: null });
  const r = await check(env, Date.parse("2026-12-03T12:23:00Z"));
  assert.equal(r.alerted, true);
  console.log("ok - site down at 12 UTC: alert");
}
{
  const calls = fake({ site: 12.4 });
  const r = await check({ ...env, DISCORD_WEBHOOK_URL: undefined }, NOW);
  assert.equal(r.alerted, false);
  assert.equal(hit(calls, "https://discord.test/hook"), false);
  console.log("ok - no webhook set: no alert");
}
