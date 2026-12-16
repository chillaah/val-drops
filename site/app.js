(() => {
  const { items, generated, checked } = window.VAL_DROPS;

  const CATEGORIES = [
    ["Broadcast Drops", "Rewards for watching official VCT broadcasts, co-streams and partner streams with a linked Riot account (Twitch and Kick Drops, Shotcall extension)."],
    ["Pick'Ems", "Rewards from the official VCT Pick'Ems bracket predictions, by tournament: a title or spray for taking part, buddies for the top 50% and top 20%, and the 100% Title for perfect picks."],
    ["Events & Partnerships", "Challenge events on Riot's FTW website (Alpha vs. Omega, Frag or Die, Night Queue, MAHASONGKRAN), brand promos (Coinbase, ExpressVPN, Verizon, Xbox), merch codes, watch parties and Shotcall."],
    ["Code Redemption", "Items unlocked with public codes Riot announced, redeemable at the Riot redemption site."],
    ["Prime Gaming", "Monthly Prime Gaming (Amazon) drops, discontinued in March 2024."],
    ["PlayStation Plus", "Free rotating bundles for PlayStation Plus members on PS5."],
    ["Pro Play", "Pro players only: these go to players and staff on teams that compete in or win Riot-run tournaments. Viewers can't earn them."],
    ["Closed Beta", "Rewards from the 2020 Closed Beta, which players got into through Twitch drops. They stayed on accounts after launch."],
    ["China Exclusive", "Items only obtainable on the separate China version of VALORANT. Players on other servers can't get them."],
  ];
  const TYPES = ["Title", "Player Card", "Gun Buddy", "Spray", "Gun Skin"];

  const SORTS = [["group", "Group by Source"], ["newest", "Newest First"]];
  const RECENT_DAYS = 30;

  const params = new URLSearchParams(location.search);
  // Region filter: each option tests an item's region tags (stated restrictions only).
  const REGIONS = [
    ["KR", "South Korea Only", (i) => i.regions.some((r) => r.code === "KR")],
    ["JP", "Japan Only", (i) => i.regions.some((r) => r.code === "JP")],
    ["CN", "China Only", (i) => i.regions.some((r) => r.code === "CN")],
    ["TH", "Thailand Only", (i) => i.regions.some((r) => r.code === "TH")],
    ["IRL", "In Person Only", (i) => i.regions.some((r) => r.code.endsWith("-IRL"))],
    ["EXCL", "Not in Some Countries", (i) => i.regions.some((r) => r.code === "EXCL")],
    ["PRO", "Pro Players Only", (i) => i.regions.some((r) => r.code === "PRO")],
    ["NONE", "No Listed Limits", (i) => !i.regions.length],
  ];
  const regionTest = (v) => REGIONS.find((r) => r[0] === v)?.[2] || (() => true);

  // ---------- saved on this device ----------
  // No accounts: what someone ticks stays in this browser (or installed app). Storage can
  // throw (private mode, blocked site data); everything still works for this visit.
  const store = {
    get(k, fallback) { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  const saved = store.get("claimed", []);
  const claimed = new Set(Array.isArray(saved) ? saved.filter((s) => typeof s === "string") : []);
  // Opened as an installed app (Home Screen, or Install in Chrome and Edge), and on iPhone or iPad.
  const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  // Apple's browsers: every iPhone and iPad browser, and Safari on a Mac (web apps in the Dock).
  const apple = ios || (/Safari\//.test(navigator.userAgent) && !/Chrome|Chromium|Edg|OPR|Firefox/.test(navigator.userAgent));
  // Items this device had seen before this visit, or null on a first visit. Kept for the
  // session, so a reload doesn't clear the New badges the visit started with.
  const known = (() => {
    let before = null;
    try { before = sessionStorage.getItem("known"); } catch {}
    if (before === null) {
      before = JSON.stringify(store.get("known", null));
      try { sessionStorage.setItem("known", before); } catch {}
    }
    store.set("known", items.map((i) => i.slug));
    const list = JSON.parse(before);
    return Array.isArray(list) ? new Set(list) : null;
  })();

  const state = { q: "", cat: null, type: null, region: null, sort: params.get("sort") === "newest" ? "newest" : "group", hideClaimed: store.get("hideClaimed", false) === true };
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const haystack = new Map(items.map((i) => [i, [
    i.name, i.type, i.category, i.group, i.subgroup,
    ...i.details.flat().map((d) => d.value),
    ...i.alsoFrom.flatMap((a) => [a.category, a.group, a.subgroup, ...a.details.flat().map((d) => d.value)]),
    ...i.regions.map((r) => r.label),
    ...(i.codes || []).map((c) => c.code),
  ].join(" ").toLowerCase()]));

  const categoriesOf = (i) => [i.category, ...i.alsoFrom.map((a) => a.category)];

  function matches(i, ignore) {
    if (ignore !== "cat" && state.cat && !categoriesOf(i).includes(state.cat)) return false;
    if (ignore !== "type" && state.type && i.type !== state.type) return false;
    if (ignore !== "region" && state.region && !regionTest(state.region)(i)) return false;
    if (state.hideClaimed && claimed.has(i.slug)) return false;
    if (state.q && !state.q.split(/\s+/).every((w) => haystack.get(i).includes(w))) return false;
    return true;
  }

  // values: [value, label] pairs; test(v) says whether an item belongs to option v.
  function chips(el, values, key, test, prefix = "") {
    const counts = (v) => items.filter((i) => matches(i, key) && (v === null || test(v)(i))).length;
    el.innerHTML = prefix + [[null, "All"], ...values].map(([v, label]) =>
      `<button class="chip" data-v="${esc(v ?? "")}" aria-pressed="${state[key] === v}">${esc(label)}<small>${counts(v)}</small></button>`
    ).join("");
    el.onclick = (e) => {
      const b = e.target.closest(".chip");
      if (!b) return;
      state[key] = b.dataset.v || null;
      render();
    };
  }

  function thumb(i) {
    if (i.type === "Title") return `<div class="thumb"><div class="ptitle">${esc(i.title || i.name.replace(/ Title$/, ""))}</div></div>`;
    if (!i.image) return `<div class="thumb"></div>`;
    const cls = i.type === "Player Card" ? "thumb card-img" : "thumb";
    return `<div class="${cls}"><img src="${esc(i.image)}" alt="${esc(i.name)}" loading="lazy"></div>`;
  }

  // ---------- claim status ----------
  // Wiki dates are Pacific time, so compare against today's date in PT. Event Drops carry
  // the venue's time zone (period.tz) and end at midnight there instead.
  const dateIn = (tz) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  const TODAY = dateIn("America/Los_Angeles");
  const todays = new Map();
  const todayOf = (i) => {
    const tz = i.period?.tz;
    if (!tz) return TODAY;
    if (!todays.has(tz)) todays.set(tz, dateIn(tz));
    return todays.get(tz);
  };
  const dayNum = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5;
  const daysFrom = (s, today = TODAY) => dayNum(s) - dayNum(today);
  const fmtDay = (s) => new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)))
    .toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });

  // Drops that end with an event's final have an exact time (period.endsAt) instead.
  const NOW = Date.now();
  const isOpen = (p, today) => (!p.start || p.start <= today) && (p.endsAt ? NOW < Date.parse(p.endsAt) : p.end >= today);

  function status(i) {
    const p = i.period;
    const today = todayOf(i);
    if (p && isOpen(p, today)) return "active";
    if (p && p.start && p.start > today) return "upcoming";
    if (i.ongoing) return "active";
    if (i.maybeActive) return "maybe";
    return null;
  }

  // Wiki dates have no time of day, so a window opens at midnight on its start date in the
  // item's zone (Pacific unless the event gives its venue's) and closes at the next midnight
  // after its end date. Find that instant by shifting UTC midnight by the zone's offset;
  // twice, in case a DST change falls in between.
  const midnightIn = (s, tz = "America/Los_Angeles") => {
    const day = Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
    const fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
    let t = day;
    for (let k = 0; k < 2; k++) {
      const p = Object.fromEntries(fmt.formatToParts(t).map((x) => [x.type, x.value]));
      t += day - Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute);
    }
    return t;
  };
  const nextDay = (s) => new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10) + 1)).toISOString().slice(0, 10);
  const opensAt = (i) => midnightIn(i.period.start, i.period.tz);
  const closesAt = (i) => (i.period.endsAt ? Date.parse(i.period.endsAt) : midnightIn(nextDay(i.period.end), i.period.tz));

  // Labels count to those instants in the visitor's own time zone, like the Next Drop
  // countdown. Counting Pacific calendar days said "Starts Tomorrow · Dec 16" in Asia
  // while the countdown showed a few hours to go.
  const localDate = (t) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const localTime = (t) => new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const localDays = (t) => {
    const a = new Date(t), b = new Date(NOW);
    return Math.round((new Date(a.getFullYear(), a.getMonth(), a.getDate()) - new Date(b.getFullYear(), b.getMonth(), b.getDate())) / 864e5);
  };
  // The day of an opening or closing instant, with the time when it isn't midnight here:
  // a Pacific end date closes in Asia the next afternoon ("Dec 21, 1:30 PM", not "Dec 21").
  const localWhen = (t, { closing = false } = {}) => {
    const d = new Date(t);
    if (d.getHours() || d.getMinutes()) return `${localDate(t)}, ${localTime(t)}`;
    return localDate(closing ? t - 1 : t);
  };
  // Under a day away, the badge is a live countdown (see countdown() and tickCountdowns()).
  const SOON = 864e5;
  const soon = (i) => {
    const st = status(i);
    if (st === "upcoming" && opensAt(i) - NOW < SOON) return { verb: "Opens", t: opensAt(i) };
    // Event ends are estimates, so they keep "Ends About <time>".
    if (st === "active" && i.period && !i.period.endsAt && isOpen(i.period, todayOf(i)) && closesAt(i) - NOW < SOON) return { verb: "Ends", t: closesAt(i) };
    return null;
  };

  function statusLabel(i) {
    const st = status(i);
    const today = todayOf(i);
    const s = soon(i);
    if (s) return `${countdown(s.t, s.verb)} · ${localTime(s.t)}`;
    if (st === "active" && i.period && isOpen(i.period, today)) {
      // An estimate (final + game time + grace), so round to the quarter hour.
      if (i.period.endsAt && Date.parse(i.period.endsAt) - NOW < 864e5) {
        const at = new Date(Math.round(Date.parse(i.period.endsAt) / 9e5) * 9e5);
        return `Ends About ${localTime(at)}`;
      }
      // The last day it can be claimed, in the visitor's zone.
      const last = closesAt(i) - 1;
      const n = localDays(last);
      return n <= 0 ? "Ends Today" : n === 1 ? `Ends Tomorrow · ${localTime(last + 1)}` : `Ends in ${n} Days · ${localWhen(last + 1, { closing: true })}`;
    }
    if (st === "active") return "Available Now · No End Date";
    if (st === "upcoming") {
      const t = opensAt(i);
      const n = localDays(t);
      return n <= 1 ? `Starts Tomorrow · ${localTime(t)}` : `Starts in ${n} Days · ${localWhen(t)}`;
    }
    if (st === "maybe") return "Code May Still Work";
    return null;
  }

  const codeExpired = (c) => c.defunct || (c.expires && c.expires < TODAY);
  const REDEEM = `<a href="https://shop.riotgames.com/redeem/" target="_blank" rel="noopener">shop.riotgames.com/redeem</a>`;

  // One row per public code: copy button while it may still work, struck through once expired.
  function codesHtml(i) {
    if (!i.codes) return "";
    return `<div class="codes">${i.codes.map((c) => {
      const expired = codeExpired(c);
      const note = c.defunct
        ? "Expired · Old Redemption Site"
        : expired ? `Expired ${fmtDay(c.expires)}${c.expires.slice(0, 4) !== TODAY.slice(0, 4) ? ", " + c.expires.slice(0, 4) : ""}`
        : c.expires ? `Expires ${fmtDay(c.expires)}` : "No Expiry Listed";
      return `<div class="code-row${expired ? " expired" : ""}"><code>${esc(c.code)}</code>${
        expired ? "" : `<button type="button" class="copy" data-code="${esc(c.code)}" aria-label="Copy code ${esc(c.code)}">Copy</button>`
      }<span class="exp">${esc(note)}</span></div>`;
    }).join("")}</div>`;
  }

  // Only Twitch so far; its Drops page names the channels a co-streamer campaign runs on.
  const CHANNEL_URL = { twitch: (login) => `https://www.twitch.tv/${encodeURIComponent(login.toLowerCase())}` };
  const channelsHow = (c) => {
    const links = c.logins.map((l) => `<a href="${CHANNEL_URL[c.platform](l)}" target="_blank" rel="noopener">${esc(l)}</a>`).join(", ");
    return `With your Riot account linked, watch a participating live channel on Twitch${c.partial ? ", including" : ":"} ${links}.`;
  };

  function howToClaim(i) {
    if (i.category === "Code Redemption") {
      const live = (i.codes || []).filter((c) => !codeExpired(c));
      return live.length ? `Redeem ${live.length > 1 ? "one of the codes below" : "the code below"} at ${REDEEM}.` : `Redeem at ${REDEEM}.`;
    }
    if (i.category === "Broadcast Drops") {
      if (/shotcall/i.test(i.subgroup || "")) return "Make predictions with the Shotcall extension on the official VALORANT Twitch stream.";
      if (i.channels) return channelsHow(i.channels);
      if (/co-?stream/i.test(i.subgroup || "")) return "Watch eligible co-streamers on Twitch or Kick with your Riot account linked.";
      // Creator events aren't on the official broadcast; their details say what to watch.
      if (i.details.flat().some((d) => /^acquisition$/i.test(d.label))) return "Link your Riot account to the streaming platform first, then follow the steps below.";
      return "Link your Riot account to Twitch or Kick, then watch the official broadcast during the eligible dates.";
    }
    if (i.category === "PlayStation Plus") return "With PlayStation Plus, claim the VALORANT bundle in the PlayStation Store, then log in to VALORANT on PS5.";
    return i.ongoing?.note ? esc(i.ongoing.note) : "";
  }

  // Wiki bullet lists arrive flattened as "• a • b"; put each on its own line.
  const bullets = (v) => esc(v).split(/\s*• /).filter(Boolean).map((x, k, a) => (a.length > 1 ? "• " : "") + x).join("<br>");

  // The date an item belongs to: when its claim window opened, or closed if that's all we know.
  const itemDate = (i) => i.period?.start || i.period?.end || i.ongoing?.since || null;
  // New to the site and claimable now or soon, which marks its card with a New badge. There's no
  // separate "Recently added" list: these are all already in Claimable now. Old items the wiki
  // only just listed (e.g. Closed Beta rewards) aren't news, so they skip the badge.
  // Items dated only by leaks or estimates aren't announced, so they skip it too.
  // Someone who's been here before sees New only on what's been added since their last visit;
  // a first visit marks the last RECENT_DAYS of additions.
  const newsworthy = (i) => i.firstSeen && !i.unconfirmed && ["active", "upcoming"].includes(status(i));
  const isRecent = (i) => newsworthy(i) && (known ? !known.has(i.slug) : daysFrom(i.firstSeen) > -RECENT_DAYS);

  // The wiki fills cells that don't apply with a dash ("1st place team(s): —"); skip those.
  const shown = (row) => row.filter((d) => !/^[—–-]$/.test(String(d.value).trim()));
  const detailsHtml = (i) => i.details
    .map((row) => shown(i.codes ? row.filter((d) => !/^code$|expir/i.test(d.label)) : row))
    .filter((row) => row.length)
    .map((row) => `<div>${row.map((d) => (d.label ? `<b>${esc(capital(d.label))}:</b> ` : "") + bullets(d.value)).join("<br>")}</div>`)
    .join("");
  // Region tags come from the data in sentence case ("Not in some countries"); show them in
  // capital case like the rest of the labels, leaving short joining words lowercase.
  const SMALL = new Set(["a", "an", "the", "and", "or", "of", "in", "on", "at", "to", "by", "for", "as"]);
  // Words may start with a digit ("1st"), and a plural "(s)" stays lowercase.
  const capital = (s) => s.replace(/[\p{L}\p{N}][\p{L}\p{N}']*/gu, (w, k) =>
    (k && SMALL.has(w.toLowerCase())) || (w === "s" && s[k - 1] === "(") ? w : w[0].toUpperCase() + w.slice(1));
  const regionsHtml = (i) => i.regions.length
    ? `<div class="regions">${i.regions.map((r) => `<span class="region" title="${r.partial ? "Applies to one of the ways to get this item" : "Stated restriction"}">${esc(capital(r.label))}${r.partial ? " (One Way)" : ""}</span>`).join("")}</div>`
    : "";
  // Cards list only where else an item came from once there are several (the 100% Title
  // has one per Pick'Ems tournament); the item view always shows the details.
  const alsoHtml = (i, { card = false } = {}) => i.alsoFrom.map((a) => {
    const where = [a.category, a.group !== a.category ? capital(a.group) : null, a.subgroup].filter(Boolean).join(" · ");
    const info = card && i.alsoFrom.length > 2 ? "" : a.details.map((row) => shown(row).map((d) => (d.label ? `<b>${esc(capital(d.label))}:</b> ` : "") + bullets(d.value)).join("<br>")).join("<br>");
    const src = !card && a.sources?.length ? `<div class="src">${linksHtml(a.sources)}</div>` : "";
    return `<div><span class="where">${esc(where)}</span>${info ? `<br>${info}` : ""}${src}</div>`;
  }).join("");
  // Riot-owned sources get a verified badge, the scalloped check Instagram and X use.
  const VERIFIED = `<svg class="off" viewBox="0 0 24 24" role="img" aria-label="Riot-owned source"><title>Riot-owned source</title><path d="M12.0 0.5L12.7 0.6L13.4 1.0L14.1 1.6L14.6 2.2L15.2 2.7L15.7 3.0L16.3 3.2L17.1 3.2L17.9 3.2L18.7 3.2L19.5 3.4L20.1 3.9L20.6 4.5L20.8 5.3L20.8 6.1L20.8 6.9L20.8 7.7L21.0 8.3L21.3 8.8L21.8 9.4L22.4 9.9L23.0 10.6L23.4 11.3L23.5 12.0L23.4 12.7L23.0 13.4L22.4 14.1L21.8 14.6L21.3 15.2L21.0 15.7L20.8 16.3L20.8 17.1L20.8 17.9L20.8 18.7L20.6 19.5L20.1 20.1L19.5 20.6L18.7 20.8L17.9 20.8L17.1 20.8L16.3 20.8L15.7 21.0L15.2 21.3L14.6 21.8L14.1 22.4L13.4 23.0L12.7 23.4L12.0 23.5L11.3 23.4L10.6 23.0L9.9 22.4L9.4 21.8L8.8 21.3L8.3 21.0L7.7 20.8L6.9 20.8L6.1 20.8L5.3 20.8L4.5 20.6L3.9 20.1L3.4 19.5L3.2 18.7L3.2 17.9L3.2 17.1L3.2 16.3L3.0 15.7L2.7 15.2L2.2 14.6L1.6 14.1L1.0 13.4L0.6 12.7L0.5 12.0L0.6 11.3L1.0 10.6L1.6 9.9L2.2 9.4L2.7 8.8L3.0 8.3L3.2 7.7L3.2 6.9L3.2 6.1L3.2 5.3L3.4 4.5L3.9 3.9L4.5 3.4L5.3 3.2L6.1 3.2L6.9 3.2L7.7 3.2L8.3 3.0L8.8 2.7L9.4 2.2L9.9 1.6L10.6 1.0L11.3 0.6Z"/><path class="chk" d="m7.6 12.3 3 3 5.8-6.2"/></svg>`;
  const linksHtml = (list) => list.map((s) =>
    `<a href="${esc(s.url)}" target="_blank" rel="noopener">${s.official ? `${VERIFIED} ` : ""}${esc(s.label)}</a>`
  ).join("");
  // An item's sources cover every way to get it. Each "also from" entry lists its own, so the
  // main listing shows only the rest (the ExpressVPN card shouldn't cite a 2024 watch party).
  const ownSources = (i) => {
    const elsewhere = new Set(i.alsoFrom.flatMap((a) => (a.sources || []).map((s) => s.url)));
    const own = i.sources.filter((s) => !elsewhere.has(s.url));
    return own.length ? own : i.sources;
  };
  const sourcesHtml = (i) => linksHtml(ownSources(i));
  const contextOf = (i) => [i.category, i.group !== i.category ? capital(i.group) : null, i.subgroup].filter(Boolean).join(" · ");
  // The part after " · " is detail that phone cards drop, so the badge stays on one line.
  const badgeText = (s) => {
    const [main, ...more] = s.split(" · ");
    return `<span>${esc(main)}${more.length ? `<span class="more"> · ${esc(more.join(" · "))}</span>` : ""}</span>`;
  };
  const badges = (i) => {
    const st = status(i);
    const label = statusLabel(i);
    const allExpired = i.codes && i.codes.every(codeExpired);
    // A countdown's text is ticked in place; the rest of the label stays as rendered.
    const s = soon(i);
    if (s) startTicking();
    const text = !label ? "" : s ? badgeText(label).replace(esc(countdown(s.t, s.verb)), `<b data-until="${s.t}" data-verb="${s.verb}">$&</b>`) : badgeText(label);
    return (label ? `<span class="status ${st}">${text}</span>` : "") +
      (allExpired ? `<span class="status expired">Expired</span>` : "") +
      (i.unconfirmed ? `<span class="status unconfirmed" title="${esc(i.unconfirmed)}">Unconfirmed Date</span>` : "") +
      (isRecent(i) ? `<span class="added">${badgeText(`${known ? "New Since Last Visit" : "New"} · Added ${fmtDay(i.firstSeen)}`)}</span>` : "");
  };

  function card(i, { claim = false, context = false } = {}) {
    const details = detailsHtml(i);
    const also = alsoHtml(i, { card: true });
    const st = status(i);
    const how = claim ? howToClaim(i) : "";
    return `<article class="card${st ? " is-" + st : ""}${claimed.has(i.slug) ? " is-claimed" : ""}" data-slug="${esc(i.slug)}" data-type="${esc(i.type)}">${claimButton(i)}${thumb(i)}<div class="body">
      ${badges(i)}
      <button class="name" type="button" aria-haspopup="dialog">${esc(i.name)}</button><span class="type">${esc(i.type)}</span>
      ${context ? `<p class="ctx">${esc(contextOf(i))}</p>` : ""}
      ${regionsHtml(i)}
      ${how ? `<p class="how"><b>How to Claim:</b> ${how}</p>` : ""}
      ${codesHtml(i)}
      ${details ? `<div class="details">${details}</div>` : ""}
      ${also ? `<div class="also"><p class="also-h">Also From</p>${also}</div>` : ""}
      <div class="src">${sourcesHtml(i)}</div></div></article>`;
  }

  // ---------- add to calendar ----------
  // The same events as each item's calendar.ics, which the deploy writes (calendarEvents in
  // scripts/share-pages.mjs): keep the two in step. All-day, from the wiki's dates.
  function calendarEvents(i) {
    const p = i.period || {};
    const list = [];
    if (p.start && p.end) list.push({ title: `Claimable: ${i.name}`, start: p.start, last: p.end });
    else if (p.end) list.push({ title: `Last Day to Claim: ${i.name}`, start: p.end, last: p.end });
    else if (p.start) list.push({ title: `Opens: ${i.name}`, start: p.start, last: p.start });
    // A code that expires the day its window ends goes in that event rather than its own.
    for (const c of i.codes || []) {
      if (c.expires && !c.defunct && c.expires === list[0]?.last) list[0].code ??= c.code;
      else if (c.expires && !c.defunct) list.push({ title: `Code Expires: ${i.name}`, start: c.expires, last: c.expires, code: c.code });
    }
    return list;
  }
  // The first event that hasn't finished yet; none means no Add to Calendar.
  const nextEvent = (i) => calendarEvents(i).find((e) => e.last >= (e.code ? TODAY : todayOf(i)));
  const ymd = (s) => s.replaceAll("-", "");
  const dayAfter = (s) => new Date(Date.parse(`${s}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
  // Google Calendar takes one event in a link. Apple Calendar, Outlook and the rest open the .ics.
  function googleCalendarUrl(i, e, link) {
    const u = new URL("https://calendar.google.com/calendar/render");
    u.searchParams.set("action", "TEMPLATE");
    u.searchParams.set("text", e.title);
    u.searchParams.set("dates", `${ymd(e.start)}/${ymd(dayAfter(e.last))}`);
    u.searchParams.set("details", [e.code ? `Code: ${e.code}` : null, `${i.type} · ${contextOf(i)}`,
      `Dates follow the VALORANT Wiki, in ${i.period?.tz ? "the event's local time" : "Pacific time"}.`, link].filter(Boolean).join("\n\n"));
    return u.href;
  }
  const CAL = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>`;

  // ---------- claimed ----------
  const CHECK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`;
  const claimButton = (i) => {
    const on = claimed.has(i.slug);
    return `<button type="button" class="claim" aria-pressed="${on}" aria-label="Claimed: ${esc(i.name)}" title="${on ? "Claimed (Tap to Undo)" : "Mark as Claimed"}">${CHECK}</button>`;
  };
  // Ticking a card updates it where it is, so the page doesn't jump; with Hide Claimed on it
  // leaves the list instead.
  function setClaimed(slug, on) {
    if (on) claimed.add(slug); else claimed.delete(slug);
    store.set("claimed", [...claimed]);
    if (state.hideClaimed) render();
    else {
      for (const c of document.querySelectorAll(`#list .card[data-slug="${CSS.escape(slug)}"]`)) {
        c.classList.toggle("is-claimed", on);
        const b = c.querySelector(".claim");
        b.setAttribute("aria-pressed", on);
        b.title = on ? "Claimed (Tap to Undo)" : "Mark as Claimed";
      }
      mineChips();
    }
    const d = $("#d-claim");
    if (d && dlg.open && d.dataset.slug === slug) claimChip(d, on);
    updateAppBadge();
  }
  const claimChip = (b, on) => {
    b.setAttribute("aria-pressed", on);
    b.innerHTML = `${CHECK}${on ? "Claimed" : "Mark as Claimed"}`;
  };
  $("#list").addEventListener("click", (e) => {
    const b = e.target.closest(".claim");
    if (!b) return;
    e.stopPropagation(); // not an open-the-item click
    const slug = b.closest(".card").dataset.slug;
    setClaimed(slug, !claimed.has(slug));
  }, true);

  // ---------- item detail dialog (?item=<slug>) ----------
  const bySlug = new Map(items.map((i) => [i.slug, i]));
  const dlg = $("#item");

  // An open item's address is its share page, i/<slug>/: deploys generate one per item
  // (scripts/share-pages.mjs) carrying that item's link preview, and it redirects back
  // here as ?item=<slug>. Other query params (sort, search) are kept as they are.
  const ROOT = new URL(".", location.href);
  // Relative paths (img/…, data/…) must keep resolving from the site root while the
  // address bar shows i/<slug>/, or images that load after an item opens break.
  if (!document.querySelector("base")) document.head.prepend(Object.assign(document.createElement("base"), { href: ROOT.href }));
  function itemUrl(slug) {
    const u = new URL(slug ? `i/${encodeURIComponent(slug)}/` : "", ROOT);
    const q = new URLSearchParams(location.search);
    q.delete("item");
    u.search = q.toString();
    return u;
  }
  // The item in the address bar: i/<slug>/, or ?item=<slug> from a share page or an old link.
  const currentSlug = () => {
    const m = location.pathname.match(/\/i\/([^/]+)\/?$/);
    return m ? decodeURIComponent(m[1]) : new URLSearchParams(location.search).get("item");
  };

  function bigImage(i) {
    if (i.type === "Title") return `<div class="d-media"><div class="ptitle big">${esc(i.title || i.name.replace(/ Title$/, ""))}</div></div>`;
    if (!i.image) return "";
    // Error handlers are attached in openItem (no inline handlers, for the CSP).
    const img = `<img class="d-main${i.type === "Player Card" ? " tall" : ""}" src="${esc(i.imageLarge || i.image)}" alt="${esc(i.name)}">`;
    const wideImg = i.imageWide ? `<img class="d-wide" src="${esc(i.imageWide)}" alt="${esc(i.name)} (wide banner)">` : "";
    return `<div class="d-media">${img}${wideImg}</div>`;
  }

  function openItem(slug, { push = true } = {}) {
    const i = bySlug.get(slug);
    if (!i) return;
    const how = status(i) ? howToClaim(i) : "";
    const also = alsoHtml(i);
    const event = nextEvent(i);
    $("#item-body").dataset.type = i.type;
    $("#item-body").innerHTML = `${bigImage(i)}<div class="d-info">
      <div class="d-badges">${badges(i)}</div>
      <h2 id="item-title">${esc(i.name)}</h2>
      <span class="type">${esc(i.type)}</span>
      <p class="ctx">${esc(contextOf(i))}</p>
      ${regionsHtml(i)}
      ${i.groupNote ? noteHtml(i.groupNote) : ""}
      ${how ? `<p class="how"><b>How to Claim:</b> ${how}</p>` : ""}
      ${codesHtml(i)}
      ${detailsHtml(i) ? `<div class="details">${detailsHtml(i)}</div>` : ""}
      ${i.unconfirmed ? `<p class="note"><b>Unconfirmed Date:</b> ${esc(i.unconfirmed)}</p>` : ""}
      ${also ? `<div class="also"><p class="also-h">Also From</p>${also}</div>` : ""}
      <div class="src"><span class="lbl">Sources:</span> ${sourcesHtml(i)}</div>
      <div class="d-actions">
        <button type="button" class="chip claim-chip" id="d-claim" data-slug="${esc(i.slug)}"></button>
        ${event ? `<button type="button" class="chip cal-chip" id="cal" aria-expanded="false" aria-controls="cal-menu">${CAL}Add to Calendar</button>` : ""}
        ${navigator.share ? `<button type="button" class="chip" id="share">Share</button>` : ""}
        <button type="button" class="chip" id="copy-link">Copy Link</button>
      </div>
      ${event ? `<div class="cal-menu" id="cal-menu" hidden>
        <a class="chip" href="i/${encodeURIComponent(i.slug)}/calendar.ics" target="_blank" rel="noopener">Apple, Outlook &amp; Others</a>
        <a class="chip" href="${esc(googleCalendarUrl(i, event, new URL(`i/${encodeURIComponent(i.slug)}/`, ROOT).href))}" target="_blank" rel="noopener">Google Calendar</a>
      </div>` : ""}
    </div>`;
    // If the large copy fails, fall back to the thumbnail; drop a missing banner.
    const main = $("#item-body .d-main");
    if (main && i.image && main.getAttribute("src") !== i.image) {
      main.addEventListener("error", () => { main.src = i.image; }, { once: true });
    }
    $("#item-body .d-wide")?.addEventListener("error", (e) => e.target.remove());
    claimChip($("#d-claim"), claimed.has(slug));
    if ($("#cal")) $("#cal").onclick = (e) => {
      const open = e.currentTarget.getAttribute("aria-expanded") !== "true";
      e.currentTarget.setAttribute("aria-expanded", open);
      $("#cal-menu").hidden = !open;
    };
    $("#d-claim").onclick = () => setClaimed(slug, !claimed.has(slug));
    // The phone's own share sheet (Messages, Discord, WhatsApp…). Closing it without
    // picking anything rejects the promise; that's not an error.
    // Shared links are the bare share page: no search or sort from this visit.
    const link = new URL(`i/${encodeURIComponent(slug)}/`, ROOT).href;
    if ($("#share")) $("#share").onclick = () => navigator.share({ title: `${i.name} · VAL DROPS`, url: link }).catch(() => {});
    $("#copy-link").onclick = async (e) => {
      e.target.textContent = (await copyText(link)) ? "Link Copied" : "Copy Failed";
    };
    if (push) history.pushState({ item: slug }, "", itemUrl(slug));
    // Arrived as ?item=<slug> (from a share page or an old link): show the share address instead.
    else if (new URLSearchParams(location.search).get("item") === slug) history.replaceState(null, "", itemUrl(slug));
    trackItem(slug, i.name);
    document.title = `${i.name} · VAL DROPS`;
    // Focus the dialog, not ×: a deep link would otherwise open with a focus ring on it.
    if (!dlg.open) { dlg.showModal(); dlg.focus(); }
    $("#item-body").scrollTop = 0;
  }

  // GoatCounter counts page loads as the home page (the canonical URL), so opened items are
  // counted here, by their i/<slug>/ address. The script loads async: wait for it if needed.
  function trackItem(slug, name) {
    const u = itemUrl(slug);
    const send = () => window.goatcounter?.count?.({ path: u.pathname + u.search, title: name, event: false });
    if (window.goatcounter?.count) send();
    else $("#gc")?.addEventListener("load", send, { once: true });
  }

  // A caveat about a whole event or source: a rounded callout with an info icon.
  const noteHtml = (text) => `<div class="group-note"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8"/><path d="M10 9v5M10 6.2v.1"/></svg><p><b>Note</b> ${bullets(text)}</p></div>`;

  const BASE_TITLE = document.title;
  function closed() {
    document.title = BASE_TITLE;
    if (currentSlug()) {
      // Opened from the page: go back so Back doesn't reopen it. Opened from a shared link: just clear it.
      if (history.state?.item) history.back();
      else history.replaceState(null, "", itemUrl(null));
    }
  }
  dlg.addEventListener("close", closed);
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); }); // backdrop
  $("#item-close").onclick = () => dlg.close();
  window.addEventListener("popstate", () => {
    const slug = currentSlug();
    if (slug) openItem(slug, { push: false });
    else if (dlg.open) { dlg.removeEventListener("close", closed); dlg.close(); dlg.addEventListener("close", closed); document.title = BASE_TITLE; }
  });
  $("#list").addEventListener("click", (e) => {
    if (e.target.closest("a, code, .copy")) return;
    const c = e.target.closest(".card");
    if (c) openItem(c.dataset.slug);
  });

  // Clipboard API first; fall back to execCommand where it's blocked (older browsers, some webviews).
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Plain http and some in-app browsers have no Clipboard API: copy from a hidden text box.
      // It goes inside the open item view, if any (a modal makes the rest of the page inert, so
      // a box there can't be selected). iOS needs contentEditable and setSelectionRange to select
      // it, readOnly keeps the keyboard away, and 16px text stops it zooming in.
      const host = document.querySelector("dialog[open]") || document.body;
      const back = document.activeElement;
      const ta = Object.assign(document.createElement("textarea"), { value: text, readOnly: true, contentEditable: "true" });
      ta.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px";
      host.append(ta);
      ta.focus({ preventScroll: true });
      ta.select();
      ta.setSelectionRange(0, text.length);
      let ok = false;
      try { ok = document.execCommand("copy"); } catch {}
      ta.remove();
      back?.focus({ preventScroll: true });
      return ok;
    }
  }

  // Copy buttons work in cards and in the dialog.
  document.addEventListener("click", async (e) => {
    const b = e.target.closest(".copy");
    if (!b) return;
    b.textContent = (await copyText(b.dataset.code)) ? "Copied" : "Copy Failed";
    setTimeout(() => (b.textContent = "Copy"), 1500);
  });

  // Rewards that cost money to claim, with what they need. Judged by the item's main source:
  // an expired free way to get it (alsoFrom, e.g. an old watch party code) doesn't make it free now.
  const PAID = [
    [(i) => i.category === "PlayStation Plus", "PlayStation Plus on PS5"],
    [(i) => i.category === "Prime Gaming", "Amazon Prime (Prime Gaming)"],
    [(i) => /ExpressVPN/.test(i.group), "a paid ExpressVPN plan"],
    [(i) => i.group === "Merch & collectibles", "buying the merch item"],
  ];
  const paidNeed = (i) => PAID.find(([test]) => test(i))?.[1] || null;
  const isPaid = (i) => !!paidNeed(i);

  function nowSection(visible) {
    const endOf = (i) => (i.period && i.period.end >= todayOf(i) ? i.period.end : "9999");
    const active = visible.filter((i) => status(i) === "active").sort((a, b) => endOf(a).localeCompare(endOf(b)));
    const free = active.filter((i) => !isPaid(i));
    const paid = active.filter(isPaid);
    const upcoming = visible.filter((i) => status(i) === "upcoming")
      .sort((a, b) => a.period.start.localeCompare(b.period.start));
    const maybe = visible.filter((i) => status(i) === "maybe");
    if (!active.length && !upcoming.length && !maybe.length) return "";
    const grid = (list) => `<div class="grid">${list.map((i) => card(i, { claim: true })).join("")}</div>`;
    const head = (title, n) => `<h3>${title}${n ? `<span class="count">${n}</span>` : ""}</h3>`;
    let html = `<section class="cat now" id="now"><h2><span class="live" aria-hidden="true"></span>Claimable Now<span class="count">${active.length}</span></h2>
      <p>Rewards you can still get, free ones first, then soonest-ending. Dates are in Pacific time and follow the wiki, so check the linked source before relying on them.</p>`;
    // Free first: a few paid bundles shouldn't bury the one free reward.
    html += `<div class="group">${head("Free", free.length)}${free.length ? grid(free) : `<p class="note">Nothing free to claim right now.</p>`}</div>`;
    // Public codes cost nothing to redeem, so they sit with the free rewards.
    if (maybe.length) html += `<div class="group">${head("Free Codes That May Still Work", maybe.length)}
      <p class="note">Public codes the wiki lists without an expiry date. They might still redeem.</p>${grid(maybe)}</div>`;
    if (paid.length) html += `<div class="group">${head("Needs a Subscription or Purchase", paid.length)}
      <p class="note">These cost money: ${esc([...new Set(paid.map(paidNeed))].join(", "))}.</p>${grid(paid)}</div>`;
    if (upcoming.length) html += `<div class="group">${head("Coming Soon", upcoming.length)}${grid(upcoming)}</div>`;
    return html + `</section>`;
  }

  // ---------- countdowns ----------
  function countdown(t, verb = "Opens") {
    const m = Math.ceil((t - Date.now()) / 6e4);
    if (m <= 0) return verb === "Opens" ? "Opening Now" : "Ending Now";
    const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
    return `${verb} in ${d ? `${d}d ${h}h` : h ? `${h}h ${m % 60}m` : `${m}m`}`;
  }

  // Ticks only the countdown text (Next Drop and badges under a day away); stops once none
  // are left on the page or all have hit zero.
  let ndTimer = null;
  const ndTick = () => {
    const els = [...document.querySelectorAll("[data-until]")].filter((el) => +el.dataset.until > Date.now() - 6e4);
    for (const el of els) el.textContent = countdown(+el.dataset.until, el.dataset.verb);
    if (!els.length) { clearInterval(ndTimer); ndTimer = null; }
  };
  const startTicking = () => { if (!ndTimer) ndTimer = setInterval(ndTick, 30e3); };

  // The soonest upcoming reward window, with everything from the same event opening that day.
  function nextDropBlock(visible) {
    const upcoming = visible.filter((i) => status(i) === "upcoming")
      .sort((a, b) => opensAt(a) - opensAt(b));
    if (!upcoming.length) return "";
    const first = upcoming[0];
    const batch = upcoming.filter((i) => i.group === first.group && i.period.start === first.period.start);
    const names = batch.map((i) => i.name);
    const what = names.length > 3 ? `${names.length} rewards`
      : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
    const t = opensAt(first);
    const local = new Date(t).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    startTicking();
    return `<button type="button" class="next-drop" data-slug="${esc(first.slug)}">
      <span class="nd-label"><span class="nd-dot" aria-hidden="true"></span>Next Drop</span>
      <span class="nd-main"><span class="nd-event">${esc(first.group)}</span><span class="nd-what">${esc(what)}</span></span>
      <span class="nd-when"><b data-until="${t}" data-verb="Opens">${countdown(t)}</b><time datetime="${esc(first.period.start)}" title="${esc(local)} your time">${localDate(t)}${first.unconfirmed ? " · unconfirmed" : ""}</time></span>
    </button>`;
  }

  // Jump to the item's card on the page, or open the item view if it isn't shown.
  $("#list").addEventListener("click", (e) => {
    const nd = e.target.closest(".next-drop");
    if (!nd) return;
    const c = [...document.querySelectorAll("#list .card")].find((x) => x.dataset.slug === nd.dataset.slug);
    if (!c) return openItem(nd.dataset.slug);
    c.scrollIntoView({ block: "center" });
    c.querySelector("button.name")?.focus({ preventScroll: true });
    c.classList.remove("nd-flash");
    void c.offsetWidth; // restart the highlight if clicked twice
    c.classList.add("nd-flash");
  });

  // Timeline view: items grouped by the month of their own date, newest first.
  function timeline(visible) {
    const months = new Map();
    for (const i of [...visible].sort((a, b) => (itemDate(b) || "").localeCompare(itemDate(a) || ""))) {
      const d = itemDate(i);
      const k = d ? d.slice(0, 7) : "undated";
      if (!months.has(k)) months.set(k, []);
      months.get(k).push(i);
    }
    let html = "";
    for (const [k, list] of months) {
      const title = k === "undated"
        ? "Date Not Listed"
        : new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, 1)).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
      html += `<section class="cat month"><h2>${esc(title)}<span class="count">${list.length}</span></h2>`;
      if (k === "undated") html += `<p>The wiki doesn't give a date for these (most pro play and some promos).</p>`;
      html += `<div class="grid">${list.map((i) => card(i, { context: true })).join("")}</div></section>`;
    }
    return html;
  }

  function sortChips() {
    const el = $("#sort");
    el.innerHTML = `<span class="lbl">Sort</span>` + SORTS.map(([v, label]) =>
      `<button class="chip" data-v="${v}" aria-pressed="${state.sort === v}">${esc(label)}</button>`).join("");
    el.onclick = (e) => {
      const b = e.target.closest(".chip");
      if (!b) return;
      state.sort = b.dataset.v;
      const u = new URL(location.href);
      if (state.sort === "newest") u.searchParams.set("sort", "newest"); else u.searchParams.delete("sort");
      history.replaceState(null, "", u);
      render();
    };
  }

  // Yours: Hide Claimed, and on an installed iPhone app the opt-in for the icon count.
  function mineChips() {
    const el = $("#mine");
    const askBadge = canAskBadge();
    el.innerHTML = `<span class="lbl">Yours</span>` +
      `<button class="chip" data-v="hide" aria-pressed="${state.hideClaimed}">Hide Claimed<small>${items.filter((i) => claimed.has(i.slug)).length}</small></button>` +
      (askBadge ? `<button class="chip" data-v="badge">Count on App Icon</button>` : "");
    el.onclick = async (e) => {
      const b = e.target.closest(".chip");
      if (!b) return;
      if (b.dataset.v === "badge") {
        await Notification.requestPermission();
        updateAppBadge();
        return mineChips();
      }
      state.hideClaimed = !state.hideClaimed;
      store.set("hideClaimed", state.hideClaimed);
      render();
    };
  }

  // Phones hide the chip rows behind a Filters button; its badge shows how many are on.
  function filterCount() {
    const n = [state.cat, state.type, state.region, state.hideClaimed].filter(Boolean).length;
    const badge = $("#filters-toggle .n");
    badge.textContent = n;
    badge.hidden = !n;
    $("#filters-toggle").setAttribute("aria-label", n ? `Filters, ${n} active` : "Filters");
  }
  $("#filters-toggle").addEventListener("click", (e) => {
    const open = e.currentTarget.getAttribute("aria-expanded") !== "true";
    e.currentTarget.setAttribute("aria-expanded", open);
    $(".controls").classList.toggle("filters-open", open);
  });

  function render() {
    chips($("#cats"), CATEGORIES.map((c) => [c[0], c[0]]), "cat", (v) => (i) => categoriesOf(i).includes(v), `<span class="lbl">Source</span>`);
    chips($("#types"), TYPES.filter((t) => items.some((i) => i.type === t)).map((t) => [t, t]), "type", (v) => (i) => i.type === v, `<span class="lbl">Type</span>`);
    chips($("#regions"), REGIONS.map(([v, label]) => [v, label]), "region", regionTest, `<span class="lbl">Region</span>`);
    const visible = items.filter((i) => matches(i));
    sortChips();
    mineChips();
    filterCount();
    let html = nextDropBlock(visible) + nowSection(visible);
    if (state.sort === "newest") {
      $("#list").innerHTML = html + (timeline(visible) || `<p class="empty">No items match your filters.</p>`);
      return;
    }
    // With a source filter on, show items under the way that matches it.
    const placed = visible.map((i) => {
      if (!state.cat || i.category === state.cat) return i;
      const a = i.alsoFrom.find((x) => x.category === state.cat);
      return { ...i, category: a.category, group: a.group, subgroup: a.subgroup, groupNote: null };
    });
    for (const [cat, blurb] of CATEGORIES) {
      const inCat = placed.filter((i) => i.category === cat);
      if (!inCat.length) continue;
      html += `<section class="cat"><h2>${esc(cat)}<span class="count">${inCat.length}</span></h2><p>${esc(blurb)}</p>`;
      const groups = [...new Set(inCat.map((i) => i.group))];
      for (const g of groups) {
        const gi = inCat.filter((i) => i.group === g);
        const showHead = g !== cat;
        html += `<div class="group">${showHead ? `<h3>${esc(capital(g))}</h3>` : ""}`;
        if (gi[0].groupNote) html += noteHtml(gi[0].groupNote);
        const subs = [...new Set(gi.map((i) => i.subgroup))];
        for (const s of subs) {
          if (s) html += `<div class="sub">${esc(s)}</div>`;
          html += `<div class="grid">${gi.filter((i) => i.subgroup === s).map(card).join("")}</div>`;
        }
        html += `</div>`;
      }
      html += `</section>`;
    }
    $("#list").innerHTML = html || `<p class="empty">No items match your filters.</p>`;
  }

  // ?q= pre-fills the search (used by links posted to Discord).
  const initial = params.get("q");
  if (initial) { $("#q").value = initial; state.q = initial.trim().toLowerCase(); }
  // Each render rebuilds every card, so wait for a pause in typing.
  let typing;
  $("#q").addEventListener("input", (e) => {
    clearTimeout(typing);
    typing = setTimeout(() => { state.q = e.target.value.trim().toLowerCase(); render(); }, 150);
  });
  const live = items.filter((i) => status(i) === "active").length;
  const stat = (n, label, href) => `<${href ? `a href="${href}"` : "div"} class="stat"><b>${n}</b><span>${label}</span></${href ? "a" : "div"}>`;
  // One freshness stat: "last updated Nov 12" next to a later check date read as stale,
  // so show how long ago the wiki was checked, plus when the newest item was found.
  // Only deploys from the data refresh stamp "checked"; elsewhere the build time is the check time.
  const lastCheck = checked || generated;
  const mins = Math.max(0, Math.round((Date.now() - new Date(lastCheck)) / 60000));
  const ago = mins < 60 ? (mins < 2 ? "just now" : `${mins}m ago`)
    : mins < 48 * 60 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`;
  const exact = new Date(lastCheck).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const newest = items.map((i) => i.firstSeen).filter(Boolean).sort().pop();
  $("#meta").innerHTML =
    stat(items.length, "Items Tracked") +
    stat(live, "Claimable Now", live ? "#now" : null) +
    stat(new Set(items.map((i) => i.group)).size, "Events & Sources") +
    stat(`<time datetime="${esc(lastCheck)}" title="Checked ${esc(exact)}">${ago}</time>`,
      `Last Checked${newest ? `<span class="newest"> · Newest Item ${esc(fmtDay(newest))}</span>` : ""}`);
  render();
  if (params.get("item")) openItem(params.get("item"), { push: false });

  // The whole filter bar would cover a quarter of the screen, so pin only the search
  // box (last in the bar): offset the sticky bar by everything above it.
  const controls = $(".controls");
  const pin = () => {
    const above = $(".search").getBoundingClientRect().top - controls.getBoundingClientRect().top - 10;
    controls.style.setProperty("--controls-top", `${-Math.round(above)}px`);
  };
  new ResizeObserver(pin).observe(controls);

  // Back to Top: appears once the hero has scrolled out of view.
  const toTop = $("#to-top");
  new IntersectionObserver(([e]) => toTop.classList.toggle("show", !e.isIntersecting)).observe($(".hero"));
  toTop.addEventListener("click", () => {
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: smooth ? "smooth" : "auto" });
  });

  // ---------- installable app (manifest.webmanifest, sw.js) ----------
  if ("serviceWorker" in navigator) navigator.serviceWorker.register(new URL("sw.js", ROOT).href).catch(() => {});
  const installBtn = $("#install");
  const help = $("#install-help");
  // Chrome, Edge and Android offer their own install prompt; keep it for the button.
  let installPrompt = null;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); if (installed) return; installPrompt = e; installBtn.hidden = false; });
  addEventListener("appinstalled", () => { installPrompt = null; installBtn.hidden = true; });
  // iPhone and iPad have no prompt: the button shows the Add to Home Screen steps instead.
  if (ios && !installed) installBtn.hidden = false;
  installBtn.addEventListener("click", async () => {
    if (!installPrompt) return help.showModal();
    installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    installPrompt = null; // a prompt can be shown once; the browser offers a new one later
    if (outcome === "accepted") installBtn.hidden = true;
  });
  $("#install-ok").addEventListener("click", () => help.close());
  // A click on the backdrop (outside the box) closes it too.
  help.addEventListener("click", (e) => {
    const r = help.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) help.close();
  });

  // ---------- app icon badge ----------
  // An installed app shows how many free rewards are claimable now that you haven't ticked,
  // like an unread count. It's set whenever the app is open (there's no server to update it
  // in the background), so it's current as of the last time you opened it.
  // Apple shows it only with notification permission (no notifications are sent), so an
  // installed app on iPhone, iPad or a Mac's Safari gets a Count on App Icon chip to turn it on.
  // Chrome and Edge show it without asking. Android shows icon badges only for notifications.
  function canAskBadge() {
    return installed && apple && "setAppBadge" in navigator && "Notification" in window && Notification.permission === "default";
  }
  function updateAppBadge() {
    if (!installed || !("setAppBadge" in navigator)) return;
    const n = items.filter((i) => status(i) === "active" && !isPaid(i) && !claimed.has(i.slug)).length;
    (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
  }
  updateAppBadge();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) updateAppBadge(); });
  mineChips(); // the badge chip depends on install state, known only now

  // Offline, the list is the one the app last saved.
  const offline = $("#offline");
  const net = () => { offline.hidden = navigator.onLine; };
  addEventListener("online", net);
  addEventListener("offline", net);
  net();

  // An installed app can sit in the background for days (iOS has no pull to refresh there),
  // so reload for the latest list when it comes back after an hour away.
  if (installed) {
    let away = 0;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) away = Date.now();
      else if (away && Date.now() - away > 36e5 && navigator.onLine) location.reload();
    });
  }
})();
