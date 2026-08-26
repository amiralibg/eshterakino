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

function advance(d: DoranDate, sub: Subscription): DoranDate {
  switch (sub.billingCycle) {
    case 'weekly':
      return d.addWeeks(1)
    case 'yearly':
      return d.addYears(1)
    case 'custom':
      return d.addDays(sub.customDays ?? 30)
    default:
      return d.addMonths(1)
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

export function daysUntil(target: DoranDate, now = DoranDate.now()): number {
  return Math.round((target.startOf('day').epochMs - now.startOf('day').epochMs) / DAY_MS)
}

/** Normalized monthly cost in toman. */
export function monthlyInToman(sub: Subscription, rates: Rates): number {
  const amount =
    sub.currency === 'IRT'
      ? sub.amount
      : sub.amount * (sub.currency === 'USD' ? rates.usdRate : rates.eurRate)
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

export function countdownText(days: number): string {
  if (days <= 0) return 'امروز'
  if (days === 1) return 'فردا'
  return `${new Intl.NumberFormat('fa-IR').format(days)} روز دیگر`
}
