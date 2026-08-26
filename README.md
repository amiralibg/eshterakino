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
the money leaves your account. Everything is stored on-device, so there is no server, no account,
and nothing to leak.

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

## Stack

| Layer      | Choice                                                        |
| ---------- | ------------------------------------------------------------- |
| Framework  | React 19 + Vite + TypeScript                                  |
| Styling    | Tailwind CSS v4, single saffron accent on warm charcoal        |
| Dates      | [`@doranjs/core`](https://github.com/amiralibg/Doran) — Solar Hijri engine |
| Date input | `@doranjs/react` NLP input + calendar components               |
| Storage    | Dexie.js (IndexedDB) — zero backend                            |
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

## Data

Everything lives in your browser (IndexedDB, database `eshterakino`). Clearing site data wipes it.
No analytics, no accounts, no server.

## License

MIT
