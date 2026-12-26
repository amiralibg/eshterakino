import { useMemo } from 'react'
import { Download, History, RotateCcw } from 'lucide-react'
import { undoPayment } from '../lib/db'
import { buildPaymentsCsv, downloadTextFile, todayStamp } from '../lib/export'
import { formatMoney, formatNumber } from '../lib/format'
import { DoranDate } from '@doranjs/core'
import { parseISO } from '../lib/renewal'
import { CURRENCY_LABELS, type PaymentRecord } from '../lib/types'
import { guessService } from '../lib/services'
import { card, chipBtn, ServiceAvatar, toast } from './ui'

interface Props {
  payments: PaymentRecord[]
  persianDigits: boolean
  onGoDashboard: () => void
}

/** The last six Jalali months, oldest first. A month without payments keeps its empty slot. */
function PaidMonths({ groups, persianDigits: fa }: { groups: MonthGroup[]; persianDigits: boolean }) {
  const now = DoranDate.now().startOf('month')
  const months = [5, 4, 3, 2, 1, 0].map((back) => {
    const m = now.addMonths(-back)
    const key = `${m.year}-${String(m.month).padStart(2, '0')}`
    return { key, name: m.format('MMMM'), group: groups.find((g) => g.key === key), current: back === 0 }
  })
  const max = Math.max(...months.map((m) => m.group?.tomanTotal ?? 0))
  if (months.filter((m) => m.group?.tomanTotal).length < 2) return null
  const short = new Intl.NumberFormat(fa ? 'fa-IR' : 'fa-IR-u-nu-latn', { notation: 'compact', maximumFractionDigits: 1 })
  return (
    <div className="mt-5 border-t border-line pt-4">
      <h3 className="text-xs text-ink-60">شش ماه اخیر، به تومان</h3>
      <div className="paid-bars mt-2">
        {months.map(({ key, name, group, current }, i) => {
          const total = group?.tomanTotal ?? 0
          return (
            <button
              key={key}
              type="button"
              disabled={!total}
              className={(current ? 'is-now ' : '') + (total && (current || total === max) ? 'is-labelled' : '')}
              aria-label={`${name}، ${formatNumber(total, fa)} تومان`}
              onClick={() =>
                document.getElementById('paid-' + key)?.scrollIntoView({
                  behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
                  block: 'start',
                })
              }
            >
              {total > 0 && <span className="bar-value num">{short.format(total)}</span>}
              <i style={{ height: total ? Math.max(3, (total / max) * 108) : 0, animationDelay: i * 55 + 'ms' }} />
            </button>
          )
        })}
      </div>
      <div className="paid-months" aria-hidden>
        {months.map((m) => <span key={m.key}>{m.name}</span>)}
      </div>
    </div>
  )
}

interface MonthGroup {
  key: string
  label: string
  tomanTotal: number
  hasMissingRates: boolean
  items: PaymentRecord[]
}

export default function PaymentsView({ payments, persianDigits: fa, onGoDashboard }: Props) {
  const digits = fa ? 'persian' : 'latin'
  const n = (v: number) => formatNumber(v, fa)

  const groups = useMemo<MonthGroup[]>(() => {
    const map = new Map<string, MonthGroup>()
    for (const p of payments) {
      const paid = parseISO(p.paidAt)
      const key = `${paid.year}-${String(paid.month).padStart(2, '0')}`
      let g = map.get(key)
      if (!g) {
        g = {
          key,
          label: paid.format('MMMM YYYY', { digits }),
          tomanTotal: 0,
          hasMissingRates: false,
          items: [],
        }
        map.set(key, g)
      }
      g.items.push(p)
      if (typeof p.tomanAmount === 'number') g.tomanTotal += p.tomanAmount
      else if (p.currency === 'IRT') g.tomanTotal += p.amount
      else if (typeof p.conversionRate === 'number' && p.conversionRate > 0)
        g.tomanTotal += Math.round(p.amount * p.conversionRate)
      else g.hasMissingRates = true
    }
    return [...map.values()].sort((a, b) => b.key.localeCompare(a.key))
  }, [payments, digits])

  const totalConfirmedToman = groups.reduce((sum, g) => sum + g.tomanTotal, 0)

  const handleUndo = async (p: PaymentRecord) => {
    const res = await undoPayment(p.uid)
    if (!res) return toast('این پرداخت قبلا حذف یا برگردانده شده.')
    toast(
      res.subscriptionRestored
        ? `پرداخت «${p.subscriptionName}» حذف و تاریخ تمدید برگردانده شد.`
        : `پرداخت «${p.subscriptionName}» از سابقه حذف شد.`,
    )
  }

  if (!payments.length) {
    return (
      <section className={card + ' fade-in p-8 text-center sm:p-12'}>
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-accent-dim text-accent">
          <History size={22} aria-hidden />
        </span>
        <h3 className="mt-4 text-lg font-extrabold">هنوز پرداختی ثبت نکردی</h3>
        <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-ink-60">
          توی داشبورد روی «پرداخت کردم» بزن تا مبلغ و نرخ ارز همون روز اینجا ثبت بشه.
        </p>
        <button
          type="button"
          onClick={onGoDashboard}
          className="mt-6 cursor-pointer rounded-[var(--radius-control)] border border-line-strong px-4 py-2.5 text-xs font-bold text-ink-80 hover:border-accent/60 hover:text-accent"
        >
          رفتن به داشبورد
        </button>
      </section>
    )
  }

  return (
    <div className="fade-in space-y-5">
      <div className={card + ' p-5 sm:px-6'}>
       <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-ink-60">جمع پرداخت‌ها</p>
          <p className="num mt-1 text-2xl font-black">
            {n(totalConfirmedToman)}{' '}
            <span className="text-xs font-medium text-ink-60">تومان</span>
          </p>
          <p className="mt-1 text-xs text-ink-38">
            {n(payments.length)} پرداخت ثبت‌شده در {n(groups.length)} ماه شمسی
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            downloadTextFile(
              `mahowl-payments-${todayStamp()}.csv`,
              buildPaymentsCsv(payments),
              'text/csv;charset=utf-8',
            )
            toast('فایل CSV پرداخت‌ها دانلود شد')
          }}
          className={chipBtn}
        >
          <Download size={14} aria-hidden />
          خروجی CSV
        </button>
       </div>
       <PaidMonths groups={groups} persianDigits={fa} />
      </div>

      {groups.map((group) => (
        <section key={group.key} id={'paid-' + group.key} className={card + ' scroll-mt-4 overflow-hidden'}>
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
            <h3 className="text-sm font-extrabold">{group.label}</h3>
            <div className="flex items-center gap-2 text-xs text-ink-60">
              <span>{n(group.items.length)} پرداخت</span>
              <span>·</span>
              <b className="num text-ink">{n(group.tomanTotal)} تومان</b>
              {group.hasMissingRates && <span className="text-ink-38">(برخی بدون نرخ تبدیل)</span>}
            </div>
          </header>

          <ul className="divide-y divide-line">
            {group.items.map((p) => {
              const paidDate = parseISO(p.paidAt).format('D MMMM', { digits })
              const schedDate = parseISO(p.scheduledDate).format('D MMMM YYYY', { digits })
              const guessed = guessService(p.subscriptionName)
              return (
                <li
                  key={p.uid}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm transition-colors hover:bg-raised/45 sm:px-6"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <ServiceAvatar
                      size="sm"
                      sub={{
                        name: p.subscriptionName,
                        service: guessed?.id,
                        category: guessed?.category ?? 'other',
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold"><bdi>{p.subscriptionName}</bdi></p>
                      <p className="mt-0.5 text-xs text-ink-60">
                        ثبت‌شده در {paidDate} · سررسید {schedDate}
                        {p.currency !== 'IRT' && p.conversionRate ? (
                          <> · نرخ {n(p.conversionRate)} تومان</>
                        ) : null}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-end">
                      <p className="num font-bold">
                        {formatMoney(p.amount, fa)}{' '}
                        <span className="text-xs font-normal text-ink-60">
                          {CURRENCY_LABELS[p.currency]}
                        </span>
                      </p>
                      {p.currency !== 'IRT' && p.tomanAmount != null && (
                        <p className="num text-xs text-ink-60">{n(p.tomanAmount)} تومان</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleUndo(p)}
                      aria-label={'برگرداندن پرداخت ' + p.subscriptionName}
                      title="برگرداندن پرداخت"
                      className="grid size-9 cursor-pointer place-items-center rounded-lg text-ink-60 transition-colors hover:bg-danger-dim hover:text-danger"
                    >
                      <RotateCcw size={15} aria-hidden />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
