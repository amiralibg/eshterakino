<div align="center">

<img src="public/favicon.svg" width="88" alt="اشتراکینو" />

# اشتراکینو

**هیچ تمدیدی دیگه غافلگیرت نمی‌کنه.**

A local-first subscription tracker for the Iranian market — Jalali calendar, Persian UI,
and a reminder before every charge, not after.

[![React](https://img.shields.io/badge/React_19-20232a?logo=react&logoColor=61dafb)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-646cff?logo=vite&logoColor=white)](https://vite.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)](https://typescriptlang.org)
[![Dexie](https://img.shields.io/badge/Dexie.js-local--first-f8b100)](https://dexie.org)
[![Doran](https://img.shields.io/badge/@doranjs-Jalali_dates-e8a33d)](https://github.com/amiralibg/Doran)

<img src="public/og-image.png" alt="اشتراکینو — پیش‌نمایش" width="720" />

</div>

## Why

Streaming, hosting, domains, gym, SaaS — recurring charges pile up quietly. اشتراکینو puts every
subscription in one place, shows what each costs you per month and per year, and warns you *before*
the money leaves your account. Everything is stored on-device first — no account, nothing to leak.
Sync is opt-in through your own server.

## Features

- **Dashboard** — monthly burn, yearly total, active count, and the next renewals at a glance
- **Add / edit / delete** — natural-language Jalali date entry (type «۲۵ شهریور» or «سه هفته دیگه»),
  category chips, custom billing cycles, pause/cancel status
- **List** — sorted by next renewal, category color-coded, with live countdowns («۳ روز دیگه»)
  and a glow on anything charging you within the reminder window
- **Jalali calendar** — month grid with per-category renewal dots; tap a day to see what's due
- **Reminders** — each subscription sets its own «days before» threshold; due items surface in a
  dismissible banner on load
- **Live currency rates** — USD/EUR prices pulled from [nerkh.io](https://live.nerkh.io) and
  normalized to toman, with manual override if you prefer your own rate
- **Persian-first** — full RTL, Vazirmatn-free (Estedad variable font, self-hosted), Persian or
  Latin digits toggle, dark warm theme
- **Cross-device sync** (optional) — an 8-character space key links all your devices; the app
  stays fully usable with sync off
- **Telegram reminders** (optional) — a daily bot message before near renewals; impossible
  client-side, which is the whole point of the server
- **Shareable lists** — an anonymous read-only link per space, for splitting a family Netflix bill
- **Analytics + admin panel** (optional) — anonymous usage counts, and a `/admin` dashboard
  behind a token showing traffic, sources, a conversion funnel, and what people actually track

## Stack

| Layer      | Choice                                                        |
| ---------- | ------------------------------------------------------------- |
| Framework  | React 19 + Vite + TypeScript                                  |
| Styling    | Tailwind CSS v4, single saffron accent on warm charcoal        |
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

Point the app at it via «آدرس سرور همگام‌سازی» in settings (or `VITE_SYNC_URL` at build time),
then:

1. **ساخت فضای تازه** on your main device — you get an 8-char key
2. Enter the key under **کلید فضای موجود** on every other device
3. For Telegram: message your bot `/start`, paste the chat id it replies with into settings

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
| `BASE_URL`           | `https://eshterakino.amiralibg.xyz` | public web URL, used in share links |
| `TELEGRAM_BOT_TOKEN` | from @BotFather                  | enables daily reminders              |
| `VITE_BOT_URL`       | `https://t.me/eshterakino_bot`   | bot link shown in settings           |
| `ALLOWED_ORIGIN`     | `*` or your domain               | CORS, only needed for cross-origin setups |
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

## Data

Everything lives in your browser (IndexedDB, database `eshterakino`). Clearing site data wipes it.
No accounts. With no sync server configured, subscription data never leaves the device — the
anonymous usage counts above are the only thing that does, and the switch in settings stops them.

## License

MIT
