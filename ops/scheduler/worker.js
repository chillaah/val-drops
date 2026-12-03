// Backup scheduler for the Update data workflow, run hourly by Cloudflare Workers.
//
// GitHub starts scheduled workflows late or skips them when it's busy, so the site's
// "Last Checked" time can go a day or more without moving. Each hour this Worker reads
// the live site's last check time and:
//   - starts Update data if the check is overdue and no run started recently, and
//   - posts to the maintainer Discord channel when the site has been stale for 12 hours,
//     then every 12 hours after that until it recovers.
// GitHub's own schedule stays on, so a run is only started here when it missed.
//
// Secrets: GITHUB_TOKEN        fine-grained token, this repo only, Actions: read and write
//          DISCORD_WEBHOOK_URL (optional) maintainer channel for stale alerts
// Vars (wrangler.toml): REPO, WORKFLOW, REF, SITE_DATA_URL

const HOUR = 3600e3;
const OVERDUE = 7 * HOUR; // runs are due every 6 hours; allow one hour's slack
const RECENT_RUN = 2 * HOUR; // a run this recent may still be deploying (Pages caches 10 minutes)
const STALE_ALERT = 12 * HOUR;

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(check(env, event.scheduledTime).then((r) => console.log(JSON.stringify(r))));
  },
};

export async function check(env, now = Date.now()) {
  const result = { checked: null, ageHours: null, dispatched: false, alerted: false, notes: [] };

  let checked = null;
  try {
    checked = await lastChecked(env.SITE_DATA_URL);
  } catch (err) {
    result.notes.push(`Couldn't read the live check time: ${err.message}`);
  }
  // An unreadable site counts as overdue: starting a run (which redeploys) is the fix either way.
  const age = checked ? now - checked.getTime() : Infinity;
  result.checked = checked?.toISOString() ?? null;
  result.ageHours = Number.isFinite(age) ? Math.round((age / HOUR) * 10) / 10 : null;

  let lastRun = null;
  if (age > OVERDUE) {
    try {
      lastRun = await latestRun(env);
      const since = lastRun ? now - Date.parse(lastRun.created_at) : Infinity;
      if (since < RECENT_RUN) {
        result.notes.push(`Run started ${Math.round(since / 60e3)} min ago (${lastRun.status}); not starting another.`);
      } else {
        await dispatch(env);
        result.dispatched = true;
      }
    } catch (err) {
      result.notes.push(`Couldn't start Update data: ${err.message}`);
    }
  }

  // Alert once when the site crosses 12 hours stale, then every 12 hours: the Worker runs
  // hourly, so exactly one run per 12-hour step lands in its first hour. If the site can't
  // be read at all, alert at 00 and 12 UTC.
  const alertDue = Number.isFinite(age)
    ? age > STALE_ALERT && Math.floor(age / HOUR) % 12 === 0
    : new Date(now).getUTCHours() % 12 === 0;
  if (alertDue && env.DISCORD_WEBHOOK_URL) {
    try {
      await alert(env, result, lastRun);
      result.alerted = true;
    } catch (err) {
      result.notes.push(`Couldn't post the stale alert: ${err.message}`);
    }
  }
  return result;
}

async function lastChecked(url) {
  // The query string skips any cached copy at the Pages CDN.
  const res = await fetch(`${url}?t=${Date.now()}`, { headers: { "User-Agent": "val-drops-scheduler" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const head = (await res.text()).slice(0, 600);
  const m = head.match(/"checked": "(\d{4}-\d{2}-\d{2}T[\d:.]+Z)"/) || head.match(/"generated": "(\d{4}-\d{2}-\d{2}T[\d:.]+Z)"/);
  if (!m) throw new Error("no check time in the data file");
  return new Date(m[1]);
}

function github(env, path, init = {}) {
  return fetch(`https://api.github.com/repos/${env.REPO}/actions/workflows/${env.WORKFLOW}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "val-drops-scheduler",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
  });
}

async function latestRun(env) {
  const res = await github(env, "/runs?per_page=1");
  if (!res.ok) throw new Error(`listing runs: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  return (await res.json()).workflow_runs?.[0] ?? null;
}

async function dispatch(env) {
  const res = await github(env, "/dispatches", { method: "POST", body: JSON.stringify({ ref: env.REF }) });
  // 204 No Content on success. A disabled workflow answers 422 or 403.
  if (res.status !== 204) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
}

async function alert(env, result, lastRun) {
  const runs = `https://github.com/${env.REPO}/actions/workflows/${env.WORKFLOW}`;
  const lines = [
    result.ageHours === null
      ? "**VAL DROPS:** couldn't read the live site's last check time."
      : `**VAL DROPS:** the site hasn't checked the wiki in ${Math.floor(result.ageHours)} hours (last check ${result.checked}).`,
    lastRun && `Latest Update data run: ${lastRun.status}${lastRun.conclusion ? ` / ${lastRun.conclusion}` : ""}, started ${lastRun.created_at} (<${lastRun.html_url}>)`,
    result.dispatched && "Started a new run just now.",
    ...result.notes,
    `Runs: <${runs}>`,
  ].filter(Boolean);
  const res = await fetch(env.DISCORD_WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: lines.join("\n").slice(0, 2000), allowed_mentions: { parse: [] } }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}
