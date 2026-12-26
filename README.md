<div align="center">

<img src="public/favicon.svg" width="88" alt="ماهول" />

# ماهول · Mahowl

**هیچ تمدیدی دیگه غافلگیرت نمی‌کنه.**

A local-first subscription tracker for the Iranian market — Jalali calendar, Persian UI,
and a reminder before every charge, not after.

[![React](https://img.shields.io/badge/React_19-20232a?logo=react&logoColor=61dafb)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-646cff?logo=vite&logoColor=white)](https://vite.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)](https://typescriptlang.org)
[![Dexie](https://img.shields.io/badge/Dexie.js-local--first-f8b100)](https://dexie.org)
[![Doran](https://img.shields.io/badge/@doranjs-Jalali_dates-bba4ff)](https://github.com/amiralibg/Doran)

<img src="public/og-image.png" alt="ماهول — پیش‌نمایش" width="720" />

</div>

[Launch checklist](LAUNCH.md) · [Product roadmap and next sprint](ROADMAP.md) · [Desktop screenshot](screenshots/dashboard.png) · [Mobile screenshot](screenshots/mobile.png)

## Why

ماهول helps people track recurring charges in Persian, estimate their cost in toman and see what renews next. Start locally without an account. Enable sync when you want to use another device or receive Telegram reminders.

## Features

- **Dashboard** — the next 30 days as a night sky (each star is a charge, higher means dearer), a moon that fills as a renewal gets closer, monthly and yearly estimates, category breakdowns and upcoming renewals. Marking a charge paid advances its renewal date and offers undo.
- **Subscriptions** — service presets, 30 selectable icons, natural-language Jalali dates, custom billing cycles, search and status filters.
- **Jalali calendar** — tap a day to see upcoming renewals with category markers.
- **Reminders** — each subscription has a reminder window. Telegram can send scheduled alerts with amounts and time remaining.
- **Currency rates** — USD and EUR prices from [nerkh.io](https://live.nerkh.io) with manual overrides for toman estimates.
- **Persian-first interface** — RTL layout, Persian or Latin digits, four accents, an animated owl and reduced-motion support.
- **Optional sync** — connect devices with a space key and create a revocable read-only sharing link.
- **Optional analytics** — first-party usage counts and a token-protected admin panel.

## Stack

| Layer      | Choice                                                        |
| ---------- | ------------------------------------------------------------- |
| Framework  | React 19 + Vite + TypeScript                                  |
| Styling    | Tailwind CSS v4, violet by default on near-black        |
| Dates      | [`@doranjs/core`](https://github.com/amiralibg/Doran) — Solar Hijri engine |
| Date input | `@doranjs/react` NLP input + calendar components               |
| Storage    | Dexie.js (IndexedDB) — local-first, zero backend required       |
| Sync server | Express + `node:sqlite` + node-cron (in `server/`)            |
| Analytics  | first-party, same SQLite file, no third-party script            |
| Font       | [Estedad](https://github.com/aminabedi68/Estedad) variable, bundled |

## Run it

```bash
npm install
npm run dev
```

Production build:

```bash
npm run build   # outputs to dist/
```

Deploys as a static site to Vercel or Netlify in one command. The `vercel.json` rewrites
(and `public/_redirects` for Netlify) proxy `/api/nerkh/*` to nerkh.io, because that API
sends no CORS header. Without the proxy the app still works — live rates just fall back
to the manual values in settings.

## Sync server

The app is local-first; the server only adds sync, Telegram reminders, and share links.
It stores one JSON blob per *space* (SQLite) — no accounts, no per-user tables.

```bash
cd server
cp .env.example .env    # set ALLOWED_ORIGIN, TELEGRAM_BOT_TOKEN, …
npm install
npm run dev             # http://localhost:8000
```

Check real mail and Telegram settings before a release with `npm run check` in `server/`,
or `npm run check -- you@example.com` to also send one test email.

Point the app at it via «آدرس سرور همگام‌سازی» in settings (or `VITE_SYNC_URL` at build time),
then:

1. **ساخت فضای تازه** on your main device — you get an 8-char key
2. Enter the key under **کلید فضای موجود** on every other device
3. Open Telegram reminders from the welcome page, onboarding or Settings. Guests can skip steps 1–2 and enable sync here without signing up. For an existing space, join it first. Scan the locally generated QR code on desktop or choose «باز کردن تلگرام», then press Start in the private bot chat. The app checks for confirmation automatically. This connects reminders only. The link expires in 10 minutes and can be used once. Keep it private. Use «قطع اتصال» to disconnect. Existing linked chats stay linked. Deploy the web and server updates together.
4. Telegram sends compact reminders with the amount and time left. Set `BASE_URL` to the public web address for the «مدیریت اشتراک‌ها» button. Bot messages disable link previews. The website keeps its social preview for ordinary shares. Use `/week` for the next seven days, `/settings` to check alert times, and `/pause` or `/resume` to mute or restore alerts for all spaces linked to the chat. The website handles edits and spending reports. Failed sends retry on the next two minute ticks while the server is running.

### Lost access to a space?

Send `/switch` or `/unlink` in your private bot chat, or choose «تغییر یا قطع اتصال». If several spaces are linked, identify the old one by its subscriptions and reminder times. Confirm «تأیید قطع اتصال» within five minutes. This stops reminders for that space only. The subscriptions and device access remain unchanged. You can cancel with «انصراف».

To switch, open the new space in website settings, choose «اتصال به تلگرام», then open its private link and press Start. If the new space is already linked, no further action is needed. Never send the bot a sync key or device token. Disconnecting does not recover the old space.

Run the offline bot tests with `node --test server/bot.test.ts` from the project root.

Sync is full-state push + last-write-wins merge by `uid`; deletes are tombstones. An empty
push from a freshly-joined device can never wipe a space. Share links (`/s/:id`) are
read-only and revocable from settings. Reminder times are per-space — set one or
several per day in the app's settings (default 09:00 Tehran).

Docker: `server/Dockerfile` (healthcheck on `/health`).

## Ship it with Docker

One compose file ships everything — the site and the sync server behind a single
origin (nginx proxies `/api/*` to the server, so there is no CORS and only one
domain to configure):

```bash
docker compose up --build -d        # → http://localhost:8080
```

For the real deployment (Dokploy or any Swarm/Compose host), set env vars in the
host's Environment tab — never in the file:

| Var                  | Example                          | Purpose                              |
| -------------------- | -------------------------------- | ------------------------------------ |
| `BASE_URL`           | `https://mahowl.ir` | public web URL, used in share links |
| `TELEGRAM_BOT_TOKEN` | from @BotFather                  | enables daily reminders              |
| `VITE_BOT_URL`       | `https://t.me/eshterakino_bot`   | bot link shown in settings           |
| `ALLOWED_ORIGIN`     | `*` or your domain               | CORS, only needed for cross-origin setups |
| `VITE_MOVE_TO`       | `https://mahowl.ir`              | turns on moving lists to the new address |
| `ADMIN_TOKEN`        | `openssl rand -base64 32`        | password for `/admin`; unset disables it |
| `ANALYTICS_RETENTION_DAYS` | `180`                      | how long raw events are kept              |

In Dokploy: create a **Compose** service from this repo, attach a domain to the
`web` service on port 80, and remove the `8080:80` port mapping. SQLite persists
in the `eshterakino-data` volume.

## Analytics and the admin panel

The app counts usage anonymously so there is something to look at after a launch. It is
first-party — no Google, no script from anyone else's domain — and it lives in the same
SQLite file as the sync data.

**What a visitor sends:** an event name (`app_open`, `sub_add`, `view_change`, …), a few
bucketed properties (category, currency, billing cycle — never a name, amount, date or
note), and two random ids the browser generated for itself. **What it never sends:**
subscription contents, sync keys, chat ids, or anything typed into a field. The server
adds device / OS / browser buckets from the `User-Agent` and then throws the header away;
IP addresses are used for rate limiting and never stored.

Turning it off: **«آمار ناشناس استفاده»** in settings, or a browser with Do-Not-Track on —
that is honoured without asking. Raw events are pruned after `ANALYTICS_RETENTION_DAYS`
(180 by default); the daily rollups survive.

The panel lives at **`/admin`** and asks for `ADMIN_TOKEN`. Set one on the server —
`openssl rand -base64 32` — and leave it unset to switch the whole admin API off (it
answers `503`). It shows live visitors, a daily trend, traffic sources, an
open → add → sync → Telegram funnel, device/browser/OS splits, what people actually
track (read from the synced spaces, not from events), an hour-of-day heatmap, top
events, a live event feed, and server health.

```bash
ADMIN_TOKEN=$(openssl rand -base64 32)   # set this in the host's Environment tab
```

## Moving to a new address

Browsers keep a list per address, so a new domain starts empty for everyone. The same build runs at both
addresses and hands each list over. It is off until `VITE_MOVE_TO` is set.

1. Point the new domain at the server and attach it to the `web` service **next to** the old one. Keep both.
   Both must reach the same `server` container, or synced spaces cannot reconnect.
2. Open the new address over HTTPS and check that the app loads.
3. Set `VITE_MOVE_TO=https://mahowl.ir` and `BASE_URL=https://mahowl.ir`, then **rebuild** (it is a build argument).
   `VITE_MOVE_FROM` defaults to the old address. For Google sign-in, first add the new callback URL.
4. Open the old address with a test list and move it. Then keep the old domain attached for as long as people may return:
   a list that was never moved exists only there.

What happens: visitors without a list are redirected, share links included. People with one see a button that
packs the list into the part of the link after `#`, which is never sent to a server. Synced users also get a
one-time code (10 minutes) that gives the new address its own device token. The new address imports in one tap
when the browser confirms the visit came from the old one, and asks first in every other case.
Nothing is deleted at the old address. Signed-in people sign in again, because cookies cannot travel.

Test it end to end with `CHROME_CHANNEL=chrome node tests/move.mjs`.

## Old name in the code

Mahowl was called Eshterakino until December 2026. These internal ids keep the old name on purpose:
the IndexedDB database, `localStorage` keys, session cookies, the `app` field in backup files, the
SQLite file and the Docker volume. Renaming any of them loses lists, sessions or old backups.
The Telegram bot also keeps its username until every linked chat has moved.

## Data

Everything lives in your browser (IndexedDB, database `eshterakino`). Clearing site data wipes it.
No accounts. With no sync server configured, subscription data never leaves the device — the
anonymous usage counts above are the only thing that does, and the switch in settings stops them.

## License

MIT
