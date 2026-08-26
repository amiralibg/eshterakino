import { CalendarClock } from 'lucide-react'
import type { EnrichedSubscription } from '../hooks/useData'
import { countdownText, monthlyInToman, yearlyInToman } from '../lib/renewal'
import { formatMoney } from '../lib/format'
import { CATEGORY_COLORS, CATEGORY_LABELS, CURRENCY_LABELS, CYCLE_LABELS } from '../lib/types'

interface Props {
  subs: EnrichedSubscription[]
  rates: { usdRate: number; eurRate: number }
  persianDigits: boolean
}

export default function DashboardView({ subs, rates, persianDigits }: Props) {
  const active = subs.filter((s) => s.status === 'active')
  const monthly = active.reduce((sum, s) => sum + monthlyInToman(s, rates), 0)
  const yearly = yearlyInToman(active, rates)
  const upcoming = [...active].sort((a, b) => a.daysLeft - b.daysLeft).slice(0, 3)
  const nextUp = upcoming[0]
  const fa = new Intl.NumberFormat('fa-IR')

  return (
    <div className="space-y-8">
      <section className="rise-in relative overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface p-6 sm:p-8">
        <p className="text-sm text-ink-60">سوخت ماهانهٔ شما</p>
        <p className="mt-3 text-[2.75rem] font-extrabold leading-none tracking-[-0.045em] sm:text-6xl">
          {formatMoney(monthly, persianDigits)}
          <span className="mr-3 align-middle text-sm font-medium text-ink-60">تومان / ماه</span>
        </p>
        <dl className="mt-7 grid grid-cols-3 border-t border-line pt-4 text-center">
          <div className="border-l border-line px-1">
            <dt className="text-[11px] text-ink-38">در سال</dt>
            <dd className="mt-1 truncate text-sm font-bold tracking-tight">
              {formatMoney(yearly, persianDigits)}
            </dd>
          </div>
          <div className="border-l border-line px-1">
            <dt className="text-[11px] text-ink-38">اشتراک فعال</dt>
            <dd className="mt-1 text-sm font-bold">{fa.format(active.length)}</dd>
          </div>
          <div className="px-1">
            <dt className="text-[11px] text-ink-38">نزدیک‌ترین تمدید</dt>
            <dd className="mt-1 truncate text-sm font-bold tracking-tight">
              {nextUp ? countdownText(nextUp.daysLeft) : '—'}
            </dd>
          </div>
        </dl>
      </section>

      <section>
        <h2 className="mb-4 flex items-center gap-2.5 text-sm font-semibold text-ink-60">
          تمدیدهای پیشِ‌رو
          <span aria-hidden className="h-px flex-1 bg-line" />
        </h2>
        {upcoming.length === 0 ? (
          <EmptyHint />
        ) : (
          <ul className="space-y-3">
            {upcoming.map((s, i) => (
              <li
                key={s.id}
                style={{ animationDelay: `${i * 60}ms` }}
                className={`rise-in flex items-center justify-between gap-3 rounded-[var(--radius-card)] border bg-surface p-4 transition-colors hover:border-line-strong ${
                  s.daysLeft <= s.reminderDaysBefore
                    ? 'animate-pulse-glow border-accent/40'
                    : 'border-line'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: CATEGORY_COLORS[s.category] }}
                  />
                  <div className="min-w-0">
                    <p className="truncate font-bold">{s.name}</p>
                    <p className="mt-0.5 text-xs text-ink-60">
                      {CATEGORY_LABELS[s.category]} ·{' '}
                      {s.renewal.format('D MMMM', { digits: persianDigits ? 'persian' : 'latin' })}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-left">
                  <p
                    className={`text-sm font-bold ${
                      s.daysLeft <= 3 ? 'text-accent' : 'text-ink'
                    }`}
                  >
                    {countdownText(s.daysLeft)}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-60 tracking-tight">
                    {formatMoney(s.amount, persianDigits)} {CURRENCY_LABELS[s.currency]} ·{' '}
                    {CYCLE_LABELS[s.billingCycle]}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

export function EmptyHint() {
  return (
    <div className="flex flex-col items-center gap-4 rounded-[var(--radius-card)] border border-dashed border-line-strong px-6 py-12 text-center">
      <span
        aria-hidden
        className="grid size-14 place-items-center rounded-full bg-raised text-ink-38"
      >
        <CalendarClock className="size-7" />
      </span>
      <div className="space-y-1">
        <p className="font-bold">هنوز چیزی اضافه نکردی</p>
        <p className="text-sm leading-relaxed text-ink-60">
          اولین اشتراکت رو اضافه کن تا از این به بعد
          <br />
          هیچ تمدیدی غافلگیرت نکنه.
        </p>
      </div>
    </div>
  )
}
