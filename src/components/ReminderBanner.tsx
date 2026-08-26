import { useEffect, useMemo, useState } from 'react'
import { Bell } from 'lucide-react'
import type { EnrichedSubscription } from '../hooks/useData'
import { CATEGORY_COLORS } from '../lib/types'
import { track } from '../lib/analytics'

const DISMISS_KEY = 'eshterakino:dismissed-reminders'

function readDismissed(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(DISMISS_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}

export default function ReminderBanner({ subs }: { subs: EnrichedSubscription[] }) {
  const [dismissed, setDismissed] = useState<string[]>(readDismissed)

  const imminent = useMemo(
    () =>
      subs
        .filter((s) => s.status === 'active')
        .filter((s) => s.daysLeft <= s.reminderDaysBefore && !dismissed.includes(s.uid)),
    [subs, dismissed],
  )

  // fires once per distinct banner, not on every re-render
  const shownCount = imminent.length
  useEffect(() => {
    if (shownCount > 0) track('reminder_shown', { count: shownCount })
  }, [shownCount])

  if (imminent.length === 0) return null

  const dismissAll = () => {
    const next = [...dismissed, ...imminent.map((s) => s.uid)]
    setDismissed(next)
    sessionStorage.setItem(DISMISS_KEY, JSON.stringify(next))
    track('reminder_dismiss', { count: imminent.length })
  }

  return (
    <div
      role="alert"
      className="rise-in mb-6 rounded-[var(--radius-card)] border border-accent/30 bg-accent-dim p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-accent">
          <Bell className="size-4" aria-hidden />
          {imminent.length === 1
            ? 'یک تمدید نزدیک است'
            : `${new Intl.NumberFormat('fa-IR').format(imminent.length)} تمدید نزدیک است`}
        </p>
        <button
          onClick={dismissAll}
          className="rounded-full px-3 py-1 text-xs text-ink-60 transition-colors hover:bg-raised hover:text-ink"
        >
          باشه، دیدم
        </button>
      </div>
      <ul className="space-y-2">
        {imminent.map((s) => (
          <li key={s.uid} className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2">
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ backgroundColor: CATEGORY_COLORS[s.category] }}
              />
              {s.name}
            </span>
            <span className="font-medium text-accent">
              {s.daysLeft <= 0 ? 'امروز باید پرداخت بشه' : `${new Intl.NumberFormat('fa-IR').format(s.daysLeft)} روز دیگه تمدید می‌شه`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
