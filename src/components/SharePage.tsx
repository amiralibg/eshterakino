import { useEffect, useState } from 'react'
import { CalendarX2 } from 'lucide-react'
import { enrich } from '../hooks/useData'
import { initAnalytics } from '../lib/analytics'
import { countdownText, monthlyInToman, yearlyInToman } from '../lib/renewal'
import { formatMoney } from '../lib/format'
import { CATEGORY_COLORS, CATEGORY_LABELS, CURRENCY_LABELS, CYCLE_LABELS, DEFAULT_SETTINGS, type Subscription } from '../lib/types'

const SYNC_SERVER = import.meta.env.VITE_SYNC_URL ?? 'http://localhost:8000'

export default function SharePage({ shareId }: { shareId: string }) {
  const [subs, setSubs] = useState<Subscription[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    // a share visitor is a separate kind of visit — no local data, arrived from a link
    initAnalytics({ kind: 'share' })
    fetch(`${SYNC_SERVER}/api/shared/${shareId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setSubs(d.subscriptions))
      .catch(() => setFailed(true))
  }, [shareId])

  const enriched = subs ? enrich(subs) : []
  const active = enriched.filter((s) => s.status === 'active')
  const monthly = active.reduce((sum, s) => sum + monthlyInToman(s, DEFAULT_SETTINGS), 0)
  const fa = new Intl.NumberFormat('fa-IR')

  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-4 pb-16 pt-8">
      <header className="mb-8 flex items-center gap-3">
        <span aria-hidden className="grid size-10 place-items-center rounded-[var(--radius-control)] bg-accent">
          <svg viewBox="0 0 64 64" className="size-7">
            <rect x="23" y="12" width="4" height="9" rx="2" fill="#241703" />
            <rect x="37" y="12" width="4" height="9" rx="2" fill="#241703" />
            <rect x="15" y="17" width="34" height="32" rx="7" fill="#241703" />
            <rect x="15" y="26" width="34" height="6" fill="#241703" />
            <rect x="20" y="24" width="24" height="3" rx="1.5" fill="#E8A33D" />
            <circle cx="32" cy="39" r="5.5" fill="#E8A33D" />
          </svg>
        </span>
        <div>
          <h1 className="text-lg font-extrabold leading-tight">اشتراکینو</h1>
          <p className="text-xs text-ink-38">فهرست اشتراک‌های به‌اشتراک‌گذاشته‌شده — فقط خواندنی</p>
        </div>
      </header>

      <main className="flex-1 space-y-6">
        <section className="rounded-[var(--radius-card)] border border-line bg-surface p-6">
          <p className="text-sm text-ink-60">سوخت ماهانهٔ این فهرست</p>
          <p className="mt-3 text-4xl font-extrabold leading-none tracking-[-0.045em] sm:text-5xl">
            {formatMoney(monthly, true)}
            <span className="mr-3 align-middle text-sm font-medium text-ink-60">تومان / ماه</span>
          </p>
          <p className="mt-4 border-t border-line pt-3 text-sm text-ink-60">
            در سال: <b className="font-bold text-accent">{formatMoney(yearlyInToman(active, DEFAULT_SETTINGS), true)}</b> تومان ·{' '}
            <span>{fa.format(active.length)} اشتراک فعال</span>
          </p>
        </section>

        {failed ? (
          <p className="rounded-[var(--radius-card)] border border-dashed border-line-strong p-8 text-center text-sm text-ink-38">
            این لینک معتبر نیست یا غیرفعال شده.
          </p>
        ) : subs === null ? (
          <div className="h-20 animate-pulse rounded-[var(--radius-card)] bg-surface" aria-busy="true" />
        ) : enriched.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-[var(--radius-card)] border border-dashed border-line-strong px-6 py-12 text-center">
            <span aria-hidden className="grid size-14 place-items-center rounded-full bg-raised text-ink-38">
              <CalendarX2 className="size-7" />
            </span>
            <p className="text-sm text-ink-60">این فهرست خالیه.</p>
          </div>
        ) : (
          <ul className="space-y-3">
            {enriched.map((s) => (
              <li
                key={s.uid}
                className="flex items-center justify-between gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-4"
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
                      {CATEGORY_LABELS[s.category]} · {CYCLE_LABELS[s.billingCycle]} ·{' '}
                      {s.renewal.format('D MMMM', { digits: 'persian' })}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-left">
                  <p className={`text-sm font-bold ${s.daysLeft <= 3 ? 'text-accent' : 'text-ink'}`}>
                    {countdownText(s.daysLeft)}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-60 tracking-tight">
                    {formatMoney(s.amount, true)} {CURRENCY_LABELS[s.currency]}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  )
}
