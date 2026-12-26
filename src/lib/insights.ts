import { DoranDate } from '@doranjs/core'
import { formatNumber } from './format'
import {
  budgetWindow,
  chargesBetween,
  chargeInToman,
  confirmedPaymentsInMonth,
  thisMonth,
  trialDaysLeft,
  type Rates,
} from './renewal'
import type { PaymentRecord, Settings, Subscription } from './types'

export interface OwlInsight {
  id: string
  tone: 'info' | 'warn'
  text: string
  actionLabel?: string
  action?: { type: 'edit'; subUid: string } | { type: 'view'; view: 'payments' | 'list' | 'calendar' } | { type: 'settings' }
}

/**
 * Short, dismissible observations calculated strictly from real records.
 * Suppresses month-over-month comparisons whenever confirmed payment history is incomplete.
 */
export function computeOwlInsights(
  subs: Subscription[],
  payments: PaymentRecord[],
  settings: Pick<Settings, 'usdRate' | 'eurRate' | 'persianDigits' | 'monthlyBudgetToman' | 'budgetStartDay' | 'dismissedInsights'>,
  now = DoranDate.now(),
): OwlInsight[] {
  const dismissed = new Set(settings.dismissedInsights ?? [])
  const active = subs.filter((s) => !s.deleted && s.status === 'active')
  if (!active.length) return []

  const fa = settings.persianDigits
  const n = (v: number) => formatNumber(v, fa)
  const rates: Rates = { usdRate: settings.usdRate, eurRate: settings.eurRate }
  const out: OwlInsight[] = []

  // 1. Free trial ending within 5 days
  const urgentTrial = active
    .map((s) => ({ sub: s, days: trialDaysLeft(s, now) }))
    .filter((x): x is { sub: Subscription; days: number } => {
      if (x.days === null) return false
      const limit = x.sub.trial?.cancelRemindDays ?? 3
      return x.days <= Math.max(limit, 3)
    })
    .sort((a, b) => a.days - b.days)[0]

  if (urgentTrial) {
    const { sub, days } = urgentTrial
    const when = days === 0 ? 'امروز' : days === 1 ? 'فردا' : `${n(days)} روز دیگه`
    const id = `trial:${sub.uid}:${sub.trial?.endsAt}`
    if (!dismissed.has(id)) {
      out.push({
        id,
        tone: 'warn',
        text: `دوره رایگان «${sub.name}» ${when} تموم می‌شه.`,
        actionLabel: 'بررسی اشتراک',
        action: { type: 'edit', subUid: sub.uid },
      })
    }
  }

  // 2. Monthly budget threshold check (if user configured a budget)
  if (settings.monthlyBudgetToman && settings.monthlyBudgetToman > 0) {
    const win = budgetWindow(settings.budgetStartDay ?? 1, now)
    let windowTotal = 0
    for (const s of active) {
      for (const _d of chargesBetween(s, win.start, win.end)) {
        windowTotal += chargeInToman(s, rates)
      }
    }
    const pct = Math.round((windowTotal / settings.monthlyBudgetToman) * 100)
    const cycleId = `budget:${win.start.year}-${win.start.month}-${win.start.day}:${pct >= 100 ? 'over' : 'near'}`
    if (pct >= 85 && !dismissed.has(cycleId)) {
      out.push({
        id: cycleId,
        tone: 'warn',
        text:
          pct >= 100
            ? `هزینه اشتراک‌های این دوره به ${n(windowTotal)} تومان رسیده و از بودجه ${n(settings.monthlyBudgetToman)} تومانی رد شده.`
            : `تا الان ${n(pct)}٪ از بودجه ماهانه‌ت پر شده.`,
        actionLabel: 'تنظیم بودجه',
        action: { type: 'settings' },
      })
    }
  }

  // 3. Confirmed payment comparison vs previous Jalali month (only when both months have real records)
  const prev = now.addMonths(-1)
  const curPaid = confirmedPaymentsInMonth(payments, now.year, now.month)
  const prevPaid = confirmedPaymentsInMonth(payments, prev.year, prev.month)
  if (
    curPaid.count > 0 &&
    prevPaid.count > 0 &&
    !curPaid.hasMissingRates &&
    !prevPaid.hasMissingRates &&
    prevPaid.tomanTotal > 0
  ) {
    const diffPct = Math.round(((curPaid.tomanTotal - prevPaid.tomanTotal) / prevPaid.tomanTotal) * 100)
    if (Math.abs(diffPct) >= 10) {
      const id = `mom:${now.year}-${now.month}:${diffPct}`
      if (!dismissed.has(id)) {
        out.push({
          id,
          tone: diffPct > 0 ? 'warn' : 'info',
          text:
            diffPct > 0
              ? `پرداخت‌های ثبت‌شده این ماه نسبت به ماه قبل ${n(diffPct)}٪ بیشتر شده.`
              : `پرداخت‌های ثبت‌شده این ماه نسبت به ماه قبل ${n(Math.abs(diffPct))}٪ کمتر شده.`,
          actionLabel: 'سابقه پرداخت‌ها',
          action: { type: 'view', view: 'payments' },
        })
      }
    }
  }

  // 4. Current month upcoming summary
  const monthInfo = thisMonth(active, rates, now)
  if (monthInfo.remainingCount > 0) {
    const id = `month:${now.year}-${now.month}:${monthInfo.remainingCount}`
    if (!dismissed.has(id)) {
      out.push({
        id,
        tone: 'info',
        text: `تا آخر ماه، تمدید ${n(monthInfo.remainingCount)} اشتراک برات ${n(monthInfo.remaining)} تومان هزینه داره.`,
        actionLabel: 'تقویم تمدیدها',
        action: { type: 'view', view: 'calendar' },
      })
    }
  }

  return out.slice(0, 2)
}
