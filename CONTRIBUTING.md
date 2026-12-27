# Contributing to val drops

Thanks for helping. Fixes, features, better data and clearer docs are all welcome, and you don't have to write code.

## Report something

Use the [issue forms](https://github.com/chillaah/val-drops/issues/new/choose) for a missing item, wrong info or an idea. For missing items and corrections, add a link that shows the right information, if you have one.

For a bug in the site, open a blank issue. Say what you did, what you expected and what happened, and name your browser and device.

## Pick an issue

- Issues labelled [`help wanted`](https://github.com/chillaah/val-drops/issues?q=is%3Aissue%20state%3Aopen%20label%3A%22help%20wanted%22) are open to anyone. [`good first issue`](https://github.com/chillaah/val-drops/issues?q=is%3Aissue%20state%3Aopen%20label%3A%22good%20first%20issue%22) marks the smaller ones.
- Comment before you start, so two people don't fix the same thing. If someone has already claimed it but it's gone quiet, ask if they're still working on it.
- For a small fix, such as a typo or a broken link, you can open a pull request without an issue.
- For a new feature or a bigger change, open an issue first so we can agree on the approach.

## Set up

You need [Node.js](https://nodejs.org) 18 or newer, and Python 3 for the local server. There's nothing to install with npm.

Fork the repo, then:

```sh
git clone https://github.com/<your-username>/val-drops.git
cd val-drops
git switch -c fix/short-name
npm run serve    # http://localhost:8080
```

The item data is already in the repo, so you can work on the site without running the scraper. The site has no build step: edit a file in `site/` and reload. If a change doesn't show, use a private window, because the service worker may have an older copy.

If port 8080 is already in use, pick another one: `python3 -m http.server 8090 --directory site`.

| To change | Look in |
|---|---|
| The site | `site/app.js`, `site/styles.css`, `site/index.html` |
| Items the wiki doesn't have, or extra dates and sources | `site/data/curated.json` |
| How the wiki is read and checked | `scripts/build-data.mjs`, `scripts/check-data.mjs` |
| Discord alerts | `scripts/notify-discord.mjs` |

[docs/development.md](docs/development.md) has the full layout and explains how the data pipeline works.

## Add or fix an item

Most items come from the [VALORANT Wiki](https://wiki.playvalorant.com/en-us/). If the wiki is wrong, fix it there and the site will pick it up.

If the wiki doesn't have the item, add it to `site/data/curated.json` with a link to an official source. See [Adding a missing item](docs/development.md#adding-a-missing-item).

## Files to leave out

The update job generates these, so please don't edit or commit them:

- `site/data/items.js` and `site/data/items.json`
- the item list in `site/index.html`, between the `prerender` markers (the rest of the file is fine to edit)
- images in `site/img/`

If you ran `npm run build` to test something, undo its changes to these files before you commit.

## Open a pull request

- Open it into `production`, and keep it to one change.
- Say what it does and how you checked it. Start with `Fixes #123` if it closes an issue.
- For a visible change, add screenshots, and check it on a phone-sized screen, in light and dark mode, and with the keyboard.
- The site is plain HTML, CSS and JavaScript on purpose. Please open an issue before adding a framework, a dependency, cookies or a third-party request.
- You can use AI tools, but read and test the result yourself. You should be able to explain the change.

If it's your first pull request here, the checks start once a maintainer approves them. They also read the live wiki, so they can fail because of a wiki change that has nothing to do with yours. If that seems to be the case, say so in the pull request.

Merging publishes to the live site, so every pull request is reviewed first.

## License

By contributing, you agree that your code is released under the [MIT License](LICENSE). Only add images, fonts or text that you have the right to share.
