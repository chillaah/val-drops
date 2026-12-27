<div align="center">

# val drops

**Every VALORANT title, card, buddy and spray you can't buy in the store, and which ones you can still claim right now.**

[![Deploy](https://github.com/chillaah/val-drops/actions/workflows/deploy.yml/badge.svg?branch=production)](https://github.com/chillaah/val-drops/actions/workflows/deploy.yml)
[![Update data](https://github.com/chillaah/val-drops/actions/workflows/update-data.yml/badge.svg)](https://github.com/chillaah/val-drops/actions/workflows/update-data.yml)
[![License: MIT](https://img.shields.io/badge/code-MIT-blue.svg)](LICENSE)

### [chillaah.github.io/val-drops](https://chillaah.github.io/val-drops/)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshot-dark.webp">
  <img src="docs/images/screenshot-light.webp" alt="val drops home page: freshness stats, filters and the Claimable Now section split into free and paid rewards" width="800">
</picture>

</div>

## What it does

- **Claimable Now:** free rewards first, then ones that need PS Plus, Prime or a partner offer, each with a countdown and how to claim it.
- **Everything else, searchable:** nearly 300 items from broadcast drops, Pick'Ems, challenge events, partner promos, codes, Prime Gaming, PS Plus, pro play and Closed Beta.
- **One-click codes**, region tags, and a link to the original source for every item.
- **Your own checklist:** tick what you've claimed and hide it, see what's new since your last visit, and share any item to Messages, Discord or WhatsApp. Saved on your device, no account.
- **Add to Calendar:** put a Drops window or a code's expiry date in Apple Calendar, Google Calendar or Outlook, with a reminder.
- **Installs like an app**, free: Add to Home Screen on iPhone, or Install in Chrome, Edge and Android. It opens full screen and still shows the last list it loaded when you're offline. The app icon shows how many free rewards you haven't claimed yet.
- **Free JSON API** and **Discord alerts** for your own server.

<div align="center">
<img src="docs/images/demo.gif" alt="val drops in use: scrolling to Claimable Now, opening a reward, copying its code, adding it to a calendar, marking it as claimed, hiding claimed rewards, and searching" width="800">
</div>

## Use the data

Everything is published as JSON, with no key needed:

**https://chillaah.github.io/val-drops/data/items.json**

Please credit the VALORANT Wiki and link back to the site. The schema is in [docs/data.md](docs/data.md#public-json).

## Get alerts in your Discord server

A small workflow in a private GitHub repo of yours checks for new rewards every 3 hours and posts them to your channel. It's free and takes about 5 minutes to set up: [docs/discord-alerts.md](docs/discord-alerts.md).

## How it works

Several times a day a GitHub Actions job scrapes the community-run [VALORANT Wiki](https://wiki.playvalorant.com/en-us/), checks the result and redeploys the static site. If a scrape looks broken, or an edit looks like vandalism (a changed code, a new link domain), the site keeps its last good data until it's reviewed. No framework, no dependencies, no cookies: visits are counted anonymously with [GoatCounter](https://www.goatcounter.com/).

More: [features, data and sources](docs/data.md) · [development, pipeline and workflows](docs/development.md)

## Contributing

Missing an item? [Open an issue](https://github.com/chillaah/val-drops/issues/new/choose) with its name and a link. Code changes go in pull requests to `production`; see [docs/development.md](docs/development.md).

## License

Code is [MIT](LICENSE) ([NOTICE](NOTICE) says what that covers). Item data comes from the VALORANT Wiki under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Fonts are Geist and Geist Mono under the [SIL Open Font License](site/assets/fonts/OFL.txt).

val drops was created under Riot Games' ["Legal Jibber Jabber"](https://www.riotgames.com/en/legal) policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.
