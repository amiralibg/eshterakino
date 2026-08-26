import { useMemo, useState } from 'react'
import { DoranCalendar } from '@doranjs/react'
import { dayKey } from '@doranjs/core'
import type { EnrichedSubscription } from '../hooks/useData'
import { formatMoney } from '../lib/format'
import { CATEGORY_COLORS, CATEGORY_LABELS, CURRENCY_LABELS, type Category } from '../lib/types'

interface Props {
  subs: EnrichedSubscription[]
  persianDigits: boolean
}

const LEGEND: Category[] = ['streaming', 'hosting', 'software', 'fitness', 'other']

export default function CalendarView({ subs, persianDigits }: Props) {
  const [selected, setSelected] = useState<{ key: string; label: string } | null>(null)

  const byDay = useMemo(() => {
    const map = new Map<string, EnrichedSubscription[]>()
    for (const s of subs.filter((s) => s.status === 'active')) {
      const k = dayKey({ year: s.renewal.year, month: s.renewal.month, day: s.renewal.day })
      const list = map.get(k)
      if (list) list.push(s)
      else map.set(k, [s])
    }
    return map
  }, [subs])

  const selectedItems = selected ? (byDay.get(selected.key) ?? []) : []
  const upcoming = [...subs.filter((s) => s.status === 'active')]
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .slice(0, 5)

  return (
    <div className="calendar-page space-y-6">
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
              <span aria-hidden className="flex justify-center gap-1 pt-0.5">
                {items.slice(0, 4).map((it) => (
                  <span
                    key={it.id}
                    className="size-1.5 rounded-full"
                    style={{ backgroundColor: CATEGORY_COLORS[it.category] }}
                  />
                ))}
              </span>
            )
          }}
          footerActions={[]}
          className="w-full"
        />
        <div
          aria-hidden
          className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3"
        >
          {LEGEND.map((c) => (
            <span key={c} className="flex items-center gap-1.5 text-[11px] text-ink-38">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: CATEGORY_COLORS[c] }}
              />
              {CATEGORY_LABELS[c]}
            </span>
          ))}
        </div>
      </div>

      <aside className="rise-in rounded-[var(--radius-card)] border border-line bg-surface p-5" style={{ animationDelay: '80ms' }}>
        {selected ? (
          <>
            <h2 className="mb-4 text-sm font-semibold text-ink-60">تمدیدهای {selected.label}</h2>
            {selectedItems.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-38">
                این روز چیزی تمدید نمی‌شه.
              </p>
            ) : (
              <DayList items={selectedItems} persianDigits={persianDigits} />
            )}
          </>
        ) : (
          <>
            <h2 className="mb-4 text-sm font-semibold text-ink-60">تمدیدهای پیشِ‌رو</h2>
            {upcoming.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-38">
                هنوز اشتراکی اضافه نکردی.
              </p>
            ) : (
              <DayList items={upcoming} persianDigits={persianDigits} />
            )}
            {upcoming.length > 0 && (
              <p className="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-ink-38">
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
    <ul className="space-y-3">
      {items.map((s) => (
        <li key={s.id} className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: CATEGORY_COLORS[s.category] }}
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{s.name}</p>
              <p className="text-[11px] text-ink-38">
                {s.renewal.format('D MMMM', { digits: persianDigits ? 'persian' : 'latin' })}
              </p>
            </div>
          </div>
          <p className="shrink-0 text-xs font-bold text-accent tracking-tight">
            {formatMoney(s.amount, persianDigits)} {CURRENCY_LABELS[s.currency]}
          </p>
        </li>
      ))}
    </ul>
  )
}
