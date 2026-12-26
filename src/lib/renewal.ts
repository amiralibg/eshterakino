import { DoranDate } from '@doranjs/core'
import type { Currency, PaymentRecord, Subscription } from './types.ts'

const DAY_MS = 86_400_000

export interface Rates {
  usdRate: number
  eurRate: number
}

export function parseISO(iso: string): DoranDate {
  return DoranDate.fromEpochMs(Date.parse(iso))
}

export function advanceByCycle(d: DoranDate, sub: Pick<Subscription, 'billingCycle' | 'customDays'>, by = 1): DoranDate {
  switch (sub.billingCycle) {
    case 'weekly':
      return d.addWeeks(by)
    case 'yearly':
      return d.addYears(by)
    case 'custom': {
      const step = Number.isSafeInteger(sub.customDays) && (sub.customDays ?? 0) > 0 ? sub.customDays! : 30
      return d.addDays(by * step)
    }
    default:
      return d.addMonths(by)
  }
}

/** The next renewal on or after today — rolls a stale stored date forward by its cycle. */
export function upcomingRenewal(sub: Subscription, now = DoranDate.now()): DoranDate {
  let d = parseISO(sub.nextRenewalDate).startOf('day')
  const today = now.startOf('day')
  let guard = 0
  while (d.isBefore(today) && guard++ < 1000) {
    d = advanceByCycle(d, sub)
  }
  return d
}

/** True when the stored renewal date is in the past and was automatically rolled forward without a confirmed payment. */
export function isAutoRolledOver(sub: Subscription, now = DoranDate.now()): boolean {
  const stored = parseISO(sub.nextRenewalDate).startOf('day')
  return stored.isBefore(now.startOf('day'))
}

/** «پرداخت شد»: the renewal after the upcoming one, as the ISO the record stores. */
export function nextAfterPayment(sub: Subscription, now = DoranDate.now()): string {
  return new Date(advanceByCycle(upcomingRenewal(sub, now), sub).epochMs).toISOString()
}

/** Canonical day-level idempotency key for confirming a renewal payment. */
export function paymentIdempotencyKey(subscriptionUid: string, scheduled: DoranDate): string {
  const y = String(scheduled.year).padStart(4, '0')
  const m = String(scheduled.month).padStart(2, '0')
  const d = String(scheduled.day).padStart(2, '0')
  return `${subscriptionUid}:${y}-${m}-${d}`
}

export function conversionRateFor(currency: Currency, rates?: Rates): number | undefined {
  if (currency === 'IRT') return 1
  if (!rates) return undefined
  const rate = currency === 'USD' ? rates.usdRate : rates.eurRate
  return Number.isFinite(rate) && rate > 0 ? rate : undefined
}

export function daysUntil(target: DoranDate, now = DoranDate.now()): number {
  return Math.round((target.startOf('day').epochMs - now.startOf('day').epochMs) / DAY_MS)
}

/** One charge of this subscription, converted to toman. */
export function chargeInToman(sub: Pick<Subscription, 'amount' | 'currency'>, rates: Rates): number {
  if (sub.currency === 'IRT') return sub.amount
  return sub.amount * (sub.currency === 'USD' ? rates.usdRate : rates.eurRate)
}

/** Normalized monthly cost in toman. */
export function monthlyInToman(sub: Subscription, rates: Rates): number {
  const amount = chargeInToman(sub, rates)
  switch (sub.billingCycle) {
    case 'yearly':
      return amount / 12
    case 'weekly':
      return (amount * 52) / 12
    case 'custom': {
      const step = Number.isSafeInteger(sub.customDays) && (sub.customDays ?? 0) > 0 ? sub.customDays! : 30
      return (amount * 30) / step
    }
    default:
      return amount
  }
}

export function yearlyInToman(subs: Subscription[], rates: Rates): number {
  return subs.reduce((sum, s) => sum + monthlyInToman(s, rates) * 12, 0)
}

/** Every charge date of `sub` inside [from, to], inclusive by day. Walks back from the
    stored date too, so a charge already paid ahead earlier in the range still counts. */
export function chargesBetween(sub: Subscription, from: DoranDate, to: DoranDate): DoranDate[] {
  const out: DoranDate[] = []
  const start = from.startOf('day')
  const end = to.startOf('day')
  let d = parseISO(sub.nextRenewalDate).startOf('day')
  let guard = 0
  while (d.isAfter(start) && guard++ < 400) d = advanceByCycle(d, sub, -1)
  while (d.isBefore(start) && guard++ < 1400) d = advanceByCycle(d, sub)
  while (!d.isAfter(end) && guard++ < 1800) {
    out.push(d)
    d = advanceByCycle(d, sub)
  }
  return out
}

export interface ForecastCharge {
  sub: Subscription
  date: DoranDate
  daysLeft: number
  toman: number
}

/**
 * Forecast every scheduled charge in the next `days` days (default 30, inclusive of today
 * up to today + days - 1). Counts only active, non-deleted subscriptions and uses actual
 * scheduled renewal occurrences rather than monthly averages.
 */
export function forecastNextDays(
  subs: Subscription[],
  rates: Rates,
  days = 30,
  now = DoranDate.now(),
): { totalToman: number; count: number; items: ForecastCharge[] } {
  const start = now.startOf('day')
  const end = start.addDays(Math.max(1, days) - 1)
  const items: ForecastCharge[] = []
  let totalToman = 0

  for (const sub of subs) {
    if (sub.deleted || sub.status !== 'active') continue
    let d = upcomingRenewal(sub, now)
    let guard = 0
    while (!d.isAfter(end) && guard++ < 60) {
      const toman = chargeInToman(sub, rates)
      totalToman += toman
      items.push({
        sub,
        date: d,
        daysLeft: daysUntil(d, now),
        toman,
      })
      d = advanceByCycle(d, sub)
    }
  }

  items.sort((a, b) => a.date.epochMs - b.date.epochMs)
  return { totalToman, count: items.length, items }
}

/** What the current Jalali month costs: already-past charges and what is still to come. */
export function thisMonth(subs: Subscription[], rates: Rates, now = DoranDate.now()) {
  const start = now.startOf('month')
  const end = now.endOf('month')
  const today = now.startOf('day')
  let total = 0
  let remaining = 0
  let remainingCount = 0
  for (const s of subs) {
    if (s.deleted || s.status !== 'active') continue
    const nextDue = upcomingRenewal(s, now)
    for (const d of chargesBetween(s, start, end)) {
      const t = chargeInToman(s, rates)
      total += t
      if (!d.isBefore(today) && !d.isBefore(nextDue)) {
        remaining += t
        remainingCount++
      }
    }
  }
  return { total, remaining, remainingCount, daysLeft: daysUntil(end, now) + 1 }
}

/** Current Jalali budget cycle [start, end] anchored on `startDay` (1..29). */
export function budgetWindow(startDay = 1, now = DoranDate.now()): { start: DoranDate; end: DoranDate } {
  const clamped = Math.min(29, Math.max(1, Math.floor(startDay || 1)))
  const today = now.startOf('day')
  const thisMonthStart = today.startOf('month').addDays(clamped - 1)
  if (!today.isBefore(thisMonthStart)) {
    const nextMonthStart = today.addMonths(1).startOf('month').addDays(clamped - 1)
    return { start: thisMonthStart, end: nextMonthStart.addDays(-1) }
  }
  const prevMonthStart = today.addMonths(-1).startOf('month').addDays(clamped - 1)
  return { start: prevMonthStart, end: thisMonthStart.addDays(-1) }
}

/** Confirmed payments in a given Jalali (year, month). Never invents past payments from rollovers. */
export function confirmedPaymentsInMonth(
  payments: PaymentRecord[],
  year: number,
  month: number,
): { count: number; tomanTotal: number; hasMissingRates: boolean; items: PaymentRecord[] } {
  const items: PaymentRecord[] = []
  let tomanTotal = 0
  let hasMissingRates = false
  for (const p of payments) {
    if (p.deleted) continue
    const paid = parseISO(p.paidAt)
    if (paid.year !== year || paid.month !== month) continue
    items.push(p)
    if (typeof p.tomanAmount === 'number' && Number.isFinite(p.tomanAmount)) {
      tomanTotal += p.tomanAmount
    } else if (p.currency === 'IRT') {
      tomanTotal += p.amount
    } else if (typeof p.conversionRate === 'number' && p.conversionRate > 0) {
      tomanTotal += p.amount * p.conversionRate
    } else {
      hasMissingRates = true
    }
  }
  items.sort((a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt))
  return { count: items.length, tomanTotal, hasMissingRates, items }
}

/** Active free trial remaining days, or null if no trial / already passed. */
export function trialDaysLeft(sub: Subscription, now = DoranDate.now()): number | null {
  if (!sub.trial?.endsAt || sub.status !== 'active' || sub.deleted) return null
  const ms = Date.parse(sub.trial.endsAt)
  if (!Number.isFinite(ms)) return null
  const end = DoranDate.fromEpochMs(ms).startOf('day')
  const days = daysUntil(end, now)
  return days >= 0 ? days : null
}

export function countdownText(days: number, persianDigits = true): string {
  if (days <= 0) return 'امروز'
  if (days === 1) return 'فردا'
  const n = persianDigits ? new Intl.NumberFormat('fa-IR').format(days) : String(days)
  return `${n} روز دیگه`
}
