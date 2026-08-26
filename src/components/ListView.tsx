import { useState } from 'react'
import { ListX, Pencil, Trash2 } from 'lucide-react'
import type { EnrichedSubscription } from '../hooks/useData'
import { deleteSubscription } from '../lib/db'
import { track } from '../lib/analytics'
import { countdownText } from '../lib/renewal'
import { formatMoney } from '../lib/format'
import { CATEGORY_COLORS, CATEGORY_LABELS, CURRENCY_LABELS, type Status } from '../lib/types'

interface Props {
  subs: EnrichedSubscription[]
  persianDigits: boolean
  onEdit: (sub: EnrichedSubscription) => void
}

const statusTone: Record<Status, string> = {
  active: 'text-ink-60',
  paused: 'text-ink-38',
  cancelled: 'line-through text-ink-38',
}

export default function ListView({ subs, persianDigits, onEdit }: Props) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null)

  if (subs.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-[var(--radius-card)] border border-dashed border-line-strong px-6 py-12 text-center">
        <span
          aria-hidden
          className="grid size-14 place-items-center rounded-full bg-raised text-ink-38"
        >
          <ListX className="size-7" />
        </span>
        <div className="space-y-1">
          <p className="font-bold">هنوز چیزی در فهرست نیست</p>
          <p className="text-sm leading-relaxed text-ink-60">
            اشتراک‌هایی که اضافه کنی اینجا مرتب می‌شن؛
            <br />
            نزدیک‌ترین تمدید همیشه بالای فهرست.
          </p>
        </div>
      </div>
    )
  }

  return (
    <ul className="space-y-3">
      {subs.map((s, i) => (
        <li
          key={s.uid}
          style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}
          className={`rise-in group rounded-[var(--radius-card)] border border-line bg-surface p-4 transition-colors hover:border-line-strong ${
            s.status === 'active' && s.daysLeft <= s.reminderDaysBefore
              ? 'animate-pulse-glow border-accent/40'
              : ''
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: CATEGORY_COLORS[s.category] }}
                title={CATEGORY_LABELS[s.category]}
              />
              <div className="min-w-0">
                <p className={`truncate font-bold ${statusTone[s.status]}`}>{s.name}</p>
                <p className="mt-0.5 truncate text-xs text-ink-60 tracking-tight">
                  {s.renewal.format('D MMMM YYYY', {
                    digits: persianDigits ? 'persian' : 'latin',
                  })}
                  {' · '}
                  {formatMoney(s.amount, persianDigits)} {CURRENCY_LABELS[s.currency]}
                </p>
              </div>
            </div>
            {s.status === 'active' && (
              <span
                className={`shrink-0 rounded-full border px-3 py-1 text-xs font-bold ${
                  s.daysLeft <= 3
                    ? 'border-accent/50 bg-accent-dim text-accent'
                    : 'border-line-strong text-ink-60'
                }`}
              >
                {countdownText(s.daysLeft)}
              </span>
            )}
          </div>

          {(s.notes || confirmingId === s.uid) && (
            <p className="mt-2 border-t border-line pt-2 text-xs text-ink-60">{s.notes}</p>
          )}

          {confirmingId === s.uid ? (
            <div className="mt-3 flex items-center gap-2 text-xs">
              <span className="text-danger">حذف بشه؟</span>
              <button
                onClick={() => {
                  void deleteSubscription(s)
                  track('sub_delete', { category: s.category, status: s.status })
                  setConfirmingId(null)
                }}
                className="cursor-pointer rounded-full bg-danger/15 px-3 py-1 font-bold text-danger"
              >
                بله، حذف کن
              </button>
              <button
                onClick={() => setConfirmingId(null)}
                className="cursor-pointer rounded-full px-3 py-1 text-ink-60 hover:text-ink"
              >
                نه
              </button>
            </div>
          ) : (
            <div className="mt-3 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 max-sm:opacity-100">
              <button
                onClick={() => onEdit(s)}
                aria-label={`ویرایش ${s.name}`}
                className="cursor-pointer rounded-full p-1.5 text-ink-60 transition-colors hover:bg-raised hover:text-ink"
              >
                <Pencil className="size-4" />
              </button>
              <button
                onClick={() => setConfirmingId(s.uid)}
                aria-label={`حذف ${s.name}`}
                className="cursor-pointer rounded-full p-1.5 text-ink-60 transition-colors hover:bg-raised hover:text-danger"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}
