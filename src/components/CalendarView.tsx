import { ServiceAvatar } from './ui'
import { useMemo, useState } from 'react'
import { DoranCalendar } from '@doranjs/react'
import { dayKey } from '@doranjs/core'
import type { EnrichedSubscription } from '../hooks/useData'
import { formatMoney } from '../lib/format'
import { forecastNextDays } from '../lib/renewal'
import { CATEGORY_COLORS, CATEGORY_LABELS, CURRENCY_LABELS, type Category } from '../lib/types'

interface Props {
  subs: EnrichedSubscription[]
  persianDigits: boolean
}

const LEGEND: Category[] = ['streaming', 'hosting', 'software', 'fitness', 'other']

export default function CalendarView({ subs, persianDigits }: Props) {
  const [selected, setSelected] = useState<{ key: string; label: string } | null>(null)

  const byDay = useMemo(() => {
    // Every charge of the coming year, so the next months are not empty.
    const map = new Map<string, EnrichedSubscription[]>()
    const { items } = forecastNextDays(subs, { usdRate: 0, eurRate: 0 }, 365)
    for (const { sub, date, daysLeft } of items) {
      const k = dayKey({ year: date.year, month: date.month, day: date.day })
      const charge = { ...(sub as EnrichedSubscription), renewal: date, daysLeft }
      const list = map.get(k)
      if (list) list.push(charge)
      else map.set(k, [charge])
    }
    return map
  }, [subs])

  const selectedItems = selected ? (byDay.get(selected.key) ?? []) : []
  const upcoming = [...subs.filter((s) => s.status === 'active')]
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .slice(0, 5)

  return (
    <div className="calendar-page grid items-start gap-6 md:grid-cols-[1.3fr_1fr]">
      <div className="rise-in rounded-[var(--radius-card)] border border-line bg-surface p-3 sm:p-5">
        <DoranCalendar
          onChange={(date) =>
            setSelected(
              date
                ? {
                    key: dayKey(date),
                    label: date.format('D MMMM YYYY', {
                      digits: persianDigits ? 'persian' : 'latin',
                    }),
                  }
                : null,
            )
          }
          dayContent={(day) => {
            const items = byDay.get(dayKey(day))
            if (!items?.length) return null
            return (
              <span aria-hidden className="day-marks">
                {items.slice(0, 3).map((it) => (
                  <span key={it.uid} style={{ backgroundColor: CATEGORY_COLORS[it.category] }}>
                    <ServiceAvatar sub={it} size="sm" />
                  </span>
                ))}
              </span>
            )
          }}
          footerActions={[]}
          className="w-full"
        />
        <div
          aria-hidden
          className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3.5 sm:hidden"
        >
          {LEGEND.map((c) => (
            <span key={c} className="flex items-center gap-1.5 text-xs text-ink-60">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: CATEGORY_COLORS[c] }}
              />
              {CATEGORY_LABELS[c]}
            </span>
          ))}
        </div>
      </div>

      <aside key={selected?.key} className="swap-in rounded-[var(--radius-card)] border border-line bg-surface p-5 sm:p-6">
        {selected ? (
          <>
            <h3 className="mb-4 text-sm font-bold text-ink">تمدیدهای {selected.label}</h3>
            {selectedItems.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-60">
                این روز چیزی تمدید نمی‌شه.
              </p>
            ) : (
              <DayList items={selectedItems} persianDigits={persianDigits} />
            )}
          </>
        ) : (
          <>
            <h3 className="mb-4 text-sm font-bold text-ink">تمدیدهای پیش‌رو</h3>
            {upcoming.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-60">
                هنوز اشتراکی اضافه نکردی.
              </p>
            ) : (
              <DayList items={upcoming} persianDigits={persianDigits} />
            )}
            {upcoming.length > 0 && (
              <p className="mt-4 border-t border-line pt-3.5 text-xs leading-relaxed text-ink-60">
                برای دیدن تمدیدهای یک روز خاص، روی همون روز در تقویم بزن.
              </p>
            )}
          </>
        )}
      </aside>
    </div>
  )
}

function DayList({
  items,
  persianDigits,
}: {
  items: EnrichedSubscription[]
  persianDigits: boolean
}) {
  return (
    <ul className="divide-y divide-line">
      {items.map((s) => (
        <li key={s.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
          <div className="flex min-w-0 items-center gap-3">
            <ServiceAvatar sub={s} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold"><bdi>{s.name}</bdi></p>
              <p className="text-xs text-ink-60">
                {s.renewal.format('D MMMM', { digits: persianDigits ? 'persian' : 'latin' })}
              </p>
            </div>
          </div>
          <p className="num shrink-0 text-xs font-bold text-accent">
            {formatMoney(s.amount, persianDigits)} {CURRENCY_LABELS[s.currency]}
          </p>
        </li>
      ))}
    </ul>
  )
}
