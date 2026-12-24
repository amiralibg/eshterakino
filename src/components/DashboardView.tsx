import { OwlButton } from './Owl'
import { useState } from 'react'
import { ArrowLeft, ChevronLeft, Plus, Check, Pencil } from 'lucide-react'
import type { EnrichedSubscription } from '../hooks/useData'
import {
  countdownText,
  monthlyInToman,
  nextAfterPayment,
  parseISO,
  type Rates,
} from '../lib/renewal'
import { formatMoney, formatNumber } from '../lib/format'
import {
  CATEGORIES,
  CATEGORY_COLORS,
  CATEGORY_LABELS,
  CURRENCY_LABELS,
  CYCLE_LABELS,
} from '../lib/types'
import { getService, POPULAR, type Service } from '../lib/services'
import { changeRenewalDate } from '../lib/db'
import { card, ServiceAvatar, Segmented, toast, primaryBtn, ghostBtn } from './ui'

interface Props {
  subs: EnrichedSubscription[]
  rates: Rates
  persianDigits: boolean
  onEdit: (sub: EnrichedSubscription) => void
  onAdd: (service?: Service) => void
  onList: () => void
}

export default function DashboardView({
  subs,
  rates,
  persianDigits: fa,
  onEdit,
  onAdd,
  onList,
}: Props) {
  const [period, setPeriod] = useState<'month' | 'year'>('month')
  const active = subs.filter((s) => s.status === 'active')
  const n = (v: number) => formatNumber(v, fa)
  if (!active.length)
    return (
      <section className={card + ' p-6 text-center sm:p-12'}>
        <OwlButton welcome />
        <h3 className="text-xl font-bold">
          {subs.length ? 'اشتراک فعالی نداری' : 'اولین اشتراکت رو انتخاب کن'}
        </h3>
        <p className="mb-8 mt-2 text-sm text-ink-60">
          {subs.length ? (
            <button className="cursor-pointer text-accent" onClick={onList}>
              مدیریت اشتراک‌ها
            </button>
          ) : (
            'قیمت و تاریخ تمدید رو وارد کن تا هزینه‌هات رو یک‌جا ببینی.'
          )}
        </p>
        <div className="mx-auto grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-4">
          {POPULAR.map((id) => {
            const service = getService(id)!
            return (
              <button
                key={id}
                className="flex cursor-pointer flex-col items-center gap-3 rounded-2xl border border-line bg-canvas/50 py-5 text-sm font-semibold hover:bg-raised"
                onClick={() => onAdd(service)}
              >
                <ServiceAvatar sub={service} />
                {service.name}
              </button>
            )
          })}
        </div>
        <button
          className="mx-auto mt-6 flex cursor-pointer items-center gap-2 text-sm font-bold text-ink-80"
          onClick={() => onAdd()}
        >
          <Plus size={18} />
          اشتراک دلخواه
        </button>
      </section>
    )
  const groups = CATEGORIES.map((category) => ({
    category,
    value: active
      .filter((s) => s.category === category)
      .reduce((sum, s) => sum + monthlyInToman(s, rates), 0),
  }))
    .filter((g) => g.value > 0)
    .sort((a, b) => b.value - a.value)
  const total = groups.reduce((sum, g) => sum + g.value, 0)
  const factor = period === 'month' ? 1 : 12
  const [next, ...later] = active
  const digits = fa ? 'persian' : 'latin'
  const markPaid = async () => {
    const date = nextAfterPayment(next)
    const updated = await changeRenewalDate(next, date)
    if (!updated) return toast('اشتراک تغییر کرده. تاریخ را دوباره بررسی کن.')
    toast(
      'تمدید بعدی ' + next.name + ' · ' + parseISO(date).format('D MMMM YYYY', { digits }),
      {
        label: 'برگردان',
        run: async () => {
          const restored = await changeRenewalDate(updated, next.nextRenewalDate)
          toast(restored ? 'تاریخ قبلی برگشت' : 'اشتراک تغییر کرده. تاریخ را بررسی کن.')
        },
      },
      true,
    )
  }
  return (
    <div className="rise-in grid gap-4 lg:grid-cols-[1.55fr_1fr] lg:gap-5">
      <section className={card + ' flex min-w-0 flex-col justify-between gap-5 p-5 sm:p-6'}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink-80">
            نزدیک‌ترین تمدید
          </h3>
          <span className="text-xs text-ink-80">
            {next.renewal.format('dddd، D MMMM', { digits })}
          </span>
        </div>
        <div key={next.uid + next.nextRenewalDate} className="swap-in flex items-center gap-3">
          <ServiceAvatar sub={next} size="lg" />
          <div className="min-w-0 flex-1">
            <b className="block truncate text-lg sm:text-xl">{next.name}</b>
            <p className="mt-1 text-xs text-ink-60">
              {CYCLE_LABELS[next.billingCycle]} · {CATEGORY_LABELS[next.category]}
            </p>
          </div>
          <div className="text-end">
            <b className="text-xl sm:text-2xl">
              {formatMoney(next.amount, fa)}{' '}
              <span className="text-sm font-medium">{CURRENCY_LABELS[next.currency]}</span>
            </b>
            <p className="mt-1 text-xs font-bold text-accent">{countdownText(next.daysLeft, fa)}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => void markPaid()}
            className={primaryBtn + ' max-sm:grow max-sm:px-2 sm:px-7'}
          >
            <Check size={18} />
            پرداخت کردم
          </button>
          <button
            onClick={() => onEdit(next)}
            aria-label={'ویرایش ' + next.name}
            className={ghostBtn}
          >
            <Pencil size={15} />
            ویرایش
          </button>
        </div>
      </section>
      <section className={card + ' flex flex-col justify-between gap-4 p-5 sm:p-6'}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold">برآورد هزینه</h3>
          <Segmented
            size="sm"
            label="دوره هزینه"
            value={period}
            onChange={setPeriod}
            options={[
              { value: 'month', label: 'ماهانه' },
              { value: 'year', label: 'سالانه' },
            ]}
          />
        </div>
        <p className="text-[clamp(1.9rem,3.4vw,2.8rem)] font-black leading-tight [overflow-wrap:anywhere]">
          <span className="swap-in inline-block" key={period}>
            {n(total * factor)}
          </span>{' '}
          <span className="text-sm font-medium text-ink-60">تومان</span>
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs text-ink-60">
          <button
            className="flex cursor-pointer items-center gap-1.5 hover:text-accent"
            onClick={onList}
          >
            {n(active.length)} اشتراک فعال
          </button>
          <span>
            {factor === 1 ? 'سالانه' : 'ماهانه'} {n(total * (factor === 1 ? 12 : 1))} تومان
          </span>
        </div>
      </section>
      <section className={card + ' min-w-0 overflow-hidden'}>
        <div className="flex items-center justify-between px-5 py-5 sm:px-6">
          <h3 className="font-extrabold">تمدیدهای پیش رو</h3>
          <button
            onClick={onList}
            className="flex cursor-pointer items-center gap-2 text-xs font-bold text-accent hover:underline"
          >
            همه اشتراک‌ها
            <ArrowLeft size={15} />
          </button>
        </div>
        {!later.length && (
          <button
            onClick={() => onAdd()}
            className="flex w-full cursor-pointer items-center justify-center gap-2 border-t border-line p-6 text-sm text-ink-60 hover:text-accent"
          >
            <Plus size={16} />
            افزودن اشتراک بعدی
          </button>
        )}
        {later
          .filter((s, i) => i < 5 || s.daysLeft <= s.reminderDaysBefore)
          .map((s) => (
            <button
              key={s.uid}
              onClick={() => onEdit(s)}
              className="flex w-full cursor-pointer items-center gap-3 border-t border-line px-4 py-3.5 text-start text-sm hover:bg-raised sm:px-6"
            >
              <ServiceAvatar sub={s} />
              <span className="min-w-0 flex-1">
                <b className="block truncate">{s.name}</b>
                <span className="text-xs text-ink-60">
                  {s.renewal.format('D MMMM', { digits })} · {CYCLE_LABELS[s.billingCycle]}
                </span>
              </span>
              <span className="flex flex-col items-end gap-1 sm:w-[45%] sm:flex-row sm:items-center sm:justify-between">
                <span className="font-bold">
                  {formatMoney(s.amount, fa)}{' '}
                  <span className="text-xs font-normal text-ink-60">
                    {CURRENCY_LABELS[s.currency]}
                  </span>
                </span>
                <span
                  className={
                    s.daysLeft <= s.reminderDaysBefore
                      ? 'text-xs font-bold text-accent'
                      : 'text-xs text-ink-60'
                  }
                >
                  {countdownText(s.daysLeft, fa)}
                </span>
              </span>
              <ChevronLeft size={16} className="text-ink-38" />
            </button>
          ))}
      </section>
      <section className={card + ' p-5 sm:p-6'}>
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold">سهم دسته‌ها</h3>
          <span className="text-xs text-ink-60">
            {period === 'month' ? 'ماهانه' : 'سالانه'} · تومان
          </span>
        </div>
        <div
          aria-hidden
          className="category-bar my-6 flex h-1.5 gap-1 overflow-hidden rounded-full"
        >
          {groups.map((g) => (
            <div
              key={g.category}
              style={{ flex: g.value, background: CATEGORY_COLORS[g.category] }}
            />
          ))}
        </div>
        <ul className="divide-y divide-line text-sm">
          {groups.map(({ category, value }) => (
            <li key={category} className="flex flex-wrap items-center gap-2 py-4">
              <span
                className="size-2.5 rounded-full"
                style={{ background: CATEGORY_COLORS[category] }}
              />
              <span className="text-ink-80">{CATEGORY_LABELS[category]}</span>
              <span className="text-xs text-ink-60">{n((value / total) * 100)}٪</span>
              <b className="ms-auto swap-in" key={period}>
                {n(value * factor)}
              </b>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
