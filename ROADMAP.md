# ماهول product roadmap

Updated 24 December 2026 · Proposed work, in priority order

**Before anything here,** finish the [launch checklist](LAUNCH.md) for `mahowl.ir`.

**Start here next time.** Pick the first unchecked item in the next sprint. Check it off when its acceptance criteria pass and link the change. Keep [README.md](README.md) focused on what ships today.

## Product direction

Help Persian-speaking users answer three questions before money leaves their account. What renews next? How much will I need in toman? Is it worth keeping?

Start with subscriptions such as streaming, VPNs, AI tools, hosting, domains and gyms. Expand to internet, mobile, utilities, insurance and installments. Support variable bills and a final installment date before treating those as ordinary recurring charges.

- Keep the first session account-free. Guests get unlimited local tracking, the Jalali calendar, spending estimates and personal preferences.
- Keep the website responsible for editing, payment history, reports and sharing. Telegram delivers timely alerts, previews the next seven days and controls notification delivery. Alerts should link back to the relevant web view.
- Preserve Persian RTL, natural date input, original currencies and toman estimates. Keep the near-black interface, selectable accents, custom icons and reduced-motion support.
- Give users control over what leaves their device. An account is useful for recovery, sync and collaboration. It should never block adding a first subscription.

## Next sprint — trust and recovery

**First task** — Write a regression test for marking a renewal paid and undoing it. Today this moves the next date without recording a payment. Start in [DashboardView](src/components/DashboardView.tsx), [renewal calculations](src/lib/renewal.ts) and [local storage](src/lib/db.ts).

- [x] **1. Record payment history.** Store a unique payment ID, subscription ID, scheduled date, paid date, original amount and currency, and the conversion rate used when available. Save the payment and date advance together. Undo reverses both. A repeated tap or sync retry must never double-count a charge. Distinguish automatic date rollover from confirmed payment. Do not invent past payments. Test weekly, monthly, yearly and custom cycles, including Jalali month boundaries.
- [x] **2. Add optional accounts.** Offer passwordless email and Google sign-in. Consider Telegram sign-in later, independently of bot linking. Allow a guest to attach an existing local list or synced space after proving access. Preview conflicts before merging. Signing out, cancelling sign-in or retrying a merge must not lose local records or duplicate subscriptions. Keep existing space-key users working during migration.
- [x] **3. Make cloud recovery dependable.** Sync payments and undo operations alongside subscriptions. Add automatic versioned backups, a last-successful-backup indicator, device management and a restore preview. Keep sync and backup distinct so a synced deletion is recoverable. Test restoring on a fresh device, offline edits, concurrent changes and interrupted restores. Exclude credentials and Telegram link codes from exports.
- [x] **4. Improve onboarding.** Let people choose a preset or enter a custom service, verify the price and date, and see their first renewal. Then offer backup or reminders with a clear skip option. Explain local storage and the consequences of clearing browser data. Verify the complete flow on a narrow phone, with keyboard navigation and reduced motion.

**Sprint acceptance test** — A guest adds a subscription offline, marks it paid, opts into an account, and restores it on another device. Both devices show one payment and the same next date. Undo syncs correctly. A guest who declines signup can still manage their list.

## Phase 1 follow-up — reliability

- [x] Add versioned JSON export and import for local and synced users, with validation, duplicate detection and an import preview. Offer CSV for spreadsheet analysis.
- [x] Add account recovery, device revocation and account deletion. Document what happens to local records, backups and linked chats.
- [ ] Test live Telegram delivery with a dedicated test chat. Cover expired links, paused alerts, duplicate prevention, downtime, retries and Tehran time boundaries. Show the last delivery result and offer a test reminder.
- [ ] Offer opt-in email reminders and channel preferences. Avoid duplicate alerts unless the user chooses both channels.

## Phase 2 — help people decide

- [x] Forecast the next 30 days, counting every scheduled charge and excluding paused or cancelled subscriptions. Show actual upcoming bills separately from monthly averages.
- [x] Add monthly budgets in toman with optional threshold alerts. Let users choose the start of their budget period.
- [ ] Track price changes and historical exchange rates. Show how much of a cost increase came from a provider versus currency movement. Label missing rates and estimates.
- [x] Track free trials, first paid amounts and cancellation deadlines. Remind users while there is still time to act.
- [ ] Build Jalali monthly reports using confirmed payments. Suggest reviewing expensive or overlapping services. Never infer usage solely from a payment.
- [ ] Support variable recurring bills, installment schedules and remaining balances.

### The owl as a guide

Use short, dismissible observations calculated from real records. Each one opens the relevant report or renewal. Suppress comparisons when history is incomplete. Simple rules are sufficient for the first version.

> این ماه ۳ اشتراک داری که مجموعاً ۲٬۴۰۰٬۰۰۰ تومان تمدید می‌شن.

> هزینهٔ اشتراک‌هات نسبت به ماه قبل ۱۸٪ بیشتر شده.

> دورهٔ رایگان اشتراکت فردا تموم می‌شه.

## Phase 3 — shared expenses

- [ ] Separate personal, family and business spaces. Add invitations, roles and revocable access. Keep existing read-only links separate from membership.
- [ ] Split a charge equally or by custom shares, assign a payer and track each member's responsibility. Ensure rounded shares sum to the original charge.
- [ ] Send shared renewal reminders only to opted-in members. Test that private notes and unrelated spaces remain private.

## Business model to validate

Keep existing capabilities available while evaluating demand. Review first-subscription completion, successful restores, reminder delivery and whether users return across renewal cycles. Use aggregate measurements and voluntary feedback. Do not collect subscription names, notes or amounts for analytics.

| Proposed free tier | Possible Pro additions |
| --- | --- |
| Unlimited personal tracking and basic reports | Advanced analytics and historical exchange-rate comparisons |
| Personal sync, recovery and standard data export | Family spaces, cost splitting and advanced exports |
| Telegram alerts and existing reminder times | Additional scheduling rules, forecasts and configurable reports |

Revisit pricing after users have experienced multiple renewal cycles. Validate willingness to pay before building billing or gating features.
