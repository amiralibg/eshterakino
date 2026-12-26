# Mahowl launch checklist

Written 26 December 2026. Work from top to bottom and tick things off. The order matters in part 2.
This repo is public: never write a password or token here.

## Where things stand

| | State on 26 December 2026 |
| --- | --- |
| Name | ماهول / Mahowl, was اشتراکینو / Eshterakino |
| Domain | `mahowl.ir` registered, ParsPack nameservers set, **not answering yet** |
| `mahowl.com` | still free |
| Live site | `https://eshterakino.amiralibg.xyz`, running the **older** version (`72b7c91` or earlier) |
| New work | redesign, accounts, payments, rename and move-my-list are on the branch `feat/mahowl`, **not on `main`** |
| Mail and Telegram | code ready, **never tested with real credentials** |
| Moving lists | built, off until `VITE_MOVE_TO` is set |

Checked so far: 46 tests, both browser tests, both Docker builds, and upgrading a database made by the live version.

## 1. Now, while the domain is pending

- [x] Commit the work on a branch and push it (`feat/mahowl`).
- [ ] Check whether Dokploy deploys `main` automatically. If it does, do not merge before part 2.
- [ ] Ask a few friends to read the logo out loud. «ماهول» contains «هول», which can mean panic or be slang. Better to know before launch.
- [ ] Buy `mahowl.com` (optional) and take `mahowl` on Telegram, Instagram and X.
- [ ] Look the name up in Iran's trademark register. Only a web search was done.
- [ ] **Test Telegram** with a separate test bot, never the live one: two servers on one token steal each other's messages.
  - [ ] @BotFather → `/newbot`. Put `TELEGRAM_BOT_TOKEN` and `TELEGRAM_BOT_URL` in `server/.env`, then run `npm run check` in `server/`.
  - [ ] Link it from the app, add a subscription that renews tomorrow, set the reminder time two minutes ahead and wait for the message.
  - [ ] Try `/week`, `/pause`, `/resume` and `/switch`.

**The domain is ready when** this prints an answer instead of nothing: `dig +short NS mahowl.ir`

## 2. Launch day, in this order

### Deploy to the old address first

- [ ] Back up the live database. In the `server` container:

  ```
  node -e "new (require('node:sqlite').DatabaseSync)('/data/eshterakino.db').exec(\"VACUUM INTO '/data/before-mahowl.db'\")"
  ```

  Then copy it off the server: `docker cp <server-container>:/data/before-mahowl.db .`
- [ ] Merge `feat/mahowl` into `main` and deploy it **without** `VITE_MOVE_TO`. Open the old address and check that an existing list, a synced device and a share link still work.

### Connect the domain

- [ ] ParsPack DNS: `A` record for `mahowl.ir` → the Dokploy server's IP. Add `www` too if you want it.
- [ ] Dokploy: add `mahowl.ir` to the same `web` service, port 80, with HTTPS. **Keep the old domain attached.**
- [ ] Open `https://mahowl.ir` and check that the app loads.

### Mail

- [ ] [Liara console](https://console.liara.ir): **ایمیل → ایجاد سرور ایمیل** with `mahowl.ir`. Add the DNS records it shows in ParsPack, then **بررسی مجدد**. The `rp` record must not go through a CDN.
- [ ] **نشانی‌ها**: add `noreply`. **SMTP → افزودن کاربر SMTP**: save the password, it is shown once.
- [ ] Add a DMARC record ([Liara's guide](https://docs.liara.ir/email-server/details/dmarc-record/)).
- [ ] **تنظیمات**: turn off **حالت توسعه‌دهنده**. While it is on, mail is accepted but never delivered.
- [ ] Set these in Dokploy:

  ```
  SMTP_HOST=smtp.c1.liara.email
  SMTP_PORT=465
  SMTP_USER=…
  SMTP_PASS=…
  EMAIL_FROM=ماهول <noreply@mahowl.ir>
  ```

  Use 465. Port 587 accepted connections but never answered when tested.
- [ ] After redeploying, run `node check.ts you@gmail.com` in the `server` container. Check the inbox and spam.

### Switch the address

- [ ] If Google sign-in is used, first add `https://mahowl.ir/api/auth/google/callback` in Google Cloud.
- [ ] Set `BASE_URL=https://mahowl.ir` and `VITE_MOVE_TO=https://mahowl.ir`, then **rebuild**. A restart is not enough. If `ALLOWED_ORIGIN` is not `*`, add `https://mahowl.ir`.
- [ ] Open the old address with a test list and move it. Repeat with a synced list.
- [ ] Open the old address in a private window. It should go straight to `mahowl.ir`.
- [ ] Try it once with the app installed on a real iPhone home screen (copy the link, then paste it). This was never tested on a device.
- [ ] @BotFather → `/setname` → ماهول for the **existing** bot. A new bot would disconnect everyone.
- [ ] Sign in by email and receive one real reminder on `mahowl.ir`.

**If something breaks:** empty `VITE_MOVE_TO`, set `BASE_URL` back and rebuild. Moving never deletes the list at the old address.

## 3. First weeks after

- [ ] Keep the old domain and its deployment running. A list nobody has moved exists only there.
- [ ] Watch `/admin`: `move_out` and `move_in` show how many people moved.
- [ ] Make the share image address absolute in `index.html` (`https://mahowl.ir/og-image.png`). Some sites ignore relative ones. Add a canonical link, `robots.txt` and a sitemap.
- [ ] Rename the GitHub repo to `mahowl`, then update the remote here and in Dokploy.
- [ ] Set up a regular copy of `/data` to somewhere off the server.
- [ ] Post the launch. The tour video needs a new recording with the new name.

## 4. Later

Product ideas and their acceptance rules live in [ROADMAP.md](ROADMAP.md). The closest ones:

- [ ] A "send me a test reminder" button that also shows the last delivery result
- [ ] Email reminders, off by default
- [ ] Price changes and past exchange rates
- [ ] Monthly Jalali reports from confirmed payments
- [ ] Variable bills and installments
- [ ] Family and business spaces, splitting costs

How moving lists works, and which internal ids keep the old name on purpose: see [README.md](README.md).
