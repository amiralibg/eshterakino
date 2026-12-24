import { DoranDate } from '@doranjs/core'
import type { Subscription } from './types'

const DAY_MS = 86_400_000

export interface Rates {
  usdRate: number
  eurRate: number
}

export function parseISO(iso: string): DoranDate {
  return DoranDate.fromEpochMs(Date.parse(iso))
}

function advance(d: DoranDate, sub: Subscription, by = 1): DoranDate {
  switch (sub.billingCycle) {
    case 'weekly':
      return d.addWeeks(by)
    case 'yearly':
      return d.addYears(by)
    case 'custom':
      return d.addDays(by * (sub.customDays || 30))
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
    d = advance(d, sub)
  }
  return d
}

/** «پرداخت شد»: the renewal after the upcoming one, as the ISO the record stores. */
export function nextAfterPayment(sub: Subscription, now = DoranDate.now()): string {
  return new Date(advance(upcomingRenewal(sub, now), sub).epochMs).toISOString()
}

export function daysUntil(target: DoranDate, now = DoranDate.now()): number {
  return Math.round((target.startOf('day').epochMs - now.startOf('day').epochMs) / DAY_MS)
}

/** One charge of this subscription, converted to toman. */
export function chargeInToman(sub: Subscription, rates: Rates): number {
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
    case 'custom':
      return (amount * 30) / (sub.customDays || 30)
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
  while (d.isAfter(start) && guard++ < 400) d = advance(d, sub, -1)
  while (d.isBefore(start) && guard++ < 1400) d = advance(d, sub)
  while (!d.isAfter(end) && guard++ < 1800) {
    out.push(d)
    d = advance(d, sub)
  }
  return out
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
    for (const d of chargesBetween(s, start, end)) {
      const t = chargeInToman(s, rates)
      total += t
      if (!d.isBefore(today)) {
        remaining += t
        remainingCount++
      }
    }
  }
  return { total, remaining, remainingCount, daysLeft: daysUntil(end, now) + 1 }
}

export function countdownText(days: number, persianDigits = true): string {
  if (days <= 0) return 'امروز'
  if (days === 1) return 'فردا'
  const n = persianDigits ? new Intl.NumberFormat('fa-IR').format(days) : String(days)
  return `${n} روز دیگه`
}
