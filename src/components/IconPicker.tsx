import { useRef, useState } from 'react'
import { Pencil } from 'lucide-react'
import { subscriptionIcons, type SubscriptionIcon } from '../lib/subscriptionIcons'
import type { Subscription } from '../lib/types'
import { ServiceAvatar } from './ui'

export default function IconPicker({
  sub,
  onChange,
}: {
  sub: Subscription
  onChange: (icon?: SubscriptionIcon) => void
}) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  function close() {
    setOpen(false)
    trigger.current?.focus()
  }
  function choose(icon?: SubscriptionIcon) {
    onChange(icon)
    close()
  }

  return (
    <div
      className="contents"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          close()
        }
      }}
    >
      <button
        type="button"
        ref={trigger}
        aria-label="انتخاب آیکون"
        aria-expanded={open}
        aria-controls={open ? 'subscription-icons' : undefined}
        className="relative cursor-pointer rounded-xl"
        onClick={() => setOpen(!open)}
      >
        <ServiceAvatar sub={sub} />
        <span className="absolute -bottom-1 -end-1 grid size-5 place-items-center rounded-full border border-line-strong bg-raised text-ink">
          <Pencil size={11} />
        </span>
      </button>
      {open && (
        <div
          id="subscription-icons"
          role="group"
          aria-label="آیکون اشتراک"
          className="col-span-full rounded-xl border border-line bg-canvas p-3"
        >
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-bold text-ink-80">آیکون اشتراک</span>
            <button
              type="button"
              aria-pressed={!sub.icon}
              className="cursor-pointer rounded-lg px-2 py-2 text-accent hover:bg-raised aria-pressed:bg-accent-dim"
              onClick={() => choose()}
            >
              انتخاب خودکار
            </button>
          </div>
          <div className="grid grid-cols-6 gap-1 min-[440px]:grid-cols-10">
            {(Object.keys(subscriptionIcons) as SubscriptionIcon[]).map((key) => {
              const [Icon, label] = subscriptionIcons[key]
              return (
                <button
                  key={key}
                  type="button"
                  title={label}
                  aria-label={label}
                  aria-pressed={key === sub.icon}
                  onClick={() => choose(key)}
                  className="grid min-h-10 cursor-pointer place-items-center rounded-lg text-ink-80 hover:bg-raised aria-pressed:bg-accent-dim aria-pressed:text-accent"
                >
                  <Icon size={20} strokeWidth={1.7} />
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
