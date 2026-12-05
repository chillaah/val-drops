# Backup scheduler

[← Back to Development](development.md)

GitHub starts scheduled workflows late or skips them when it's busy, so **Update data** can go a day or more without running and the site's "Last Checked" time stops moving. A small Cloudflare Worker ([`ops/scheduler/worker.js`](../ops/scheduler/worker.js)) runs every hour and covers for it:

- **It starts a missed run.** If the live site's last check is more than 7 hours old and no run started in the last 2 hours, it starts **Update data**. GitHub's own schedule stays on, so the Worker only steps in when GitHub misses.
- **It alerts when the site goes stale.** If the last check is 12 hours old, it posts to the maintainer Discord channel with the latest run's status, then again every 12 hours until the site recovers. This also catches failures a new run can't fix: a wiki change the data check stops, a broken deploy, or GitHub turning the workflow off.

A run it starts is an ordinary **Update data** run: it publishes only data that passes the check, and never changes held for review (those still need **approve**).

## Setup

You need Node 18 or newer and the val-drops Cloudflare account (free). Its ID is set in `wrangler.toml`, so wrangler refuses to deploy to any other account.

1. **Create a GitHub token.** In GitHub, open **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
   - **Repository access:** Only select repositories → `val-drops`
   - **Permissions:** Actions → **Read and write**. Leave everything else at No access.
   - Set an expiry (a year is fine) and note the date: the Worker can't start runs after it expires, and the stale alert will say so.
2. **Create a Cloudflare API token.** In the val-drops Cloudflare account, open **My Profile → API Tokens → Create Token** and use the **Edit Cloudflare Workers** template, with **Account Resources** set to the val-drops account only. Using a token instead of `wrangler login` leaves any other Cloudflare login on your machine as it is.
3. **Deploy the Worker.** From `ops/scheduler/`:

   ```sh
   export CLOUDFLARE_API_TOKEN=...               # the token from step 2
   npx wrangler deploy
   npx wrangler secret put GITHUB_TOKEN          # paste the token from step 1
   npx wrangler secret put DISCORD_WEBHOOK_URL   # optional: the maintainer channel's webhook
   ```

   Use the same webhook as the repo's `DISCORD_ADMIN_WEBHOOK_URL`. Without it the Worker still starts missed runs, but doesn't alert.
4. **Check it.** In the Cloudflare dashboard, open **Workers & Pages → val-drops-scheduler → Settings → Trigger events** and confirm the hourly schedule. **Logs** shows each run's result as one line, for example `{"checked":"…","ageHours":3.1,"dispatched":false,…}`.

The Worker has no public URL (`workers_dev = false`); it only runs on its schedule. Hourly runs are well inside the Workers free plan.

## Changing it

The repo, workflow, branch and site address are in [`wrangler.toml`](../ops/scheduler/wrangler.toml); the timings are constants at the top of `worker.js`. Run `node ops/scheduler/test.mjs` (CI runs it too), then `npx wrangler deploy` from `ops/scheduler/` again. Deploying from the repo doesn't update the Worker by itself.

When you renew the token, run `npx wrangler secret put GITHUB_TOKEN` again.
