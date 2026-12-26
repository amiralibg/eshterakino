import { Owl } from './Owl'
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { X, Shapes } from 'lucide-react'
import { getService, guessService, initialOf } from '../lib/services'
import { CATEGORY_COLORS, type Subscription } from '../lib/types'
import { isSubscriptionIcon, subscriptionIcons } from '../lib/subscriptionIcons'

const SIZES = {
  sm: 'size-8 text-xs rounded-[10px]',
  md: 'size-11 text-sm rounded-[var(--radius-control)]',
  lg: 'size-14 text-lg rounded-[16px]',
}

/** Explicit icons take precedence over the catalog and name fallback. */
export function ServiceAvatar({
  sub,
  size = 'md',
  dim = false,
}: {
  sub: Pick<Subscription, 'name' | 'service' | 'category' | 'icon'>
  size?: keyof typeof SIZES
  dim?: boolean
}) {
  const svc = getService(sub.service) ?? guessService(sub.name)
  const tint = svc?.tint ?? CATEGORY_COLORS[sub.category]
  const key = isSubscriptionIcon(sub.icon) ? sub.icon : svc?.defaultIcon
  const Icon = key ? subscriptionIcons[key][0] : sub.name.trim() ? null : Shapes
  return (
    <span
      aria-hidden
      className={`service-avatar grid shrink-0 select-none place-items-center font-extrabold leading-none ${SIZES[size]} ${dim ? 'opacity-45 grayscale' : ''}`}
      style={{
        color: `color-mix(in srgb, ${tint} 70%, white)`,
        backgroundColor: `color-mix(in oklab, ${tint} 10%, transparent)`,
      }}
    >
      {Icon ? (
        <Icon size={size === 'sm' ? 16 : size === 'lg' ? 27 : 21} strokeWidth={1.8} />
      ) : (
        <span dir="ltr">{initialOf(sub.name)}</span>
      )}
    </span>
  )
}

/* ---------- sheet (native modal dialog) ---------- */

/** Bottom sheet on phones, centred card from `sm` up. Native <dialog> gives us
    the inert background, Escape-to-close and focus return for free. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  icon,
  compact = false,
  wide = false,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  icon?: ReactNode
  compact?: boolean
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const dragStart = useRef<number | null>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
    return () => {
      if (d.open) d.close()
      dragStart.current = null
      d.style.removeProperty('--drag')
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        // a click on the ::backdrop lands on the dialog element itself
        if (e.target === e.currentTarget) onClose()
      }}
      className={`sheet m-0 mt-auto w-full max-w-none overscroll-contain bg-transparent p-0 text-ink sm:m-auto ${wide ? 'sm:max-w-xl' : compact ? 'sm:max-w-[410px]' : 'sm:max-w-lg'}`}
    >
      {open && (
        <div className="sheet-up relative flex max-h-[92dvh] flex-col rounded-t-[var(--radius-card)] border border-b-0 border-line bg-surface sm:max-h-[86dvh] sm:rounded-[var(--radius-card)] sm:border-b">
          <div
            className="sheet-grip sm:hidden"
            aria-hidden
            onPointerDown={event => {
              if (!event.isPrimary) return
              dragStart.current = event.clientY
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerMove={event => {
              if (dragStart.current === null || !event.isPrimary) return
              ref.current?.style.setProperty('--drag', Math.max(0, event.clientY - dragStart.current) + 'px')
            }}
            onLostPointerCapture={() => {
              dragStart.current = null
              ref.current?.style.removeProperty('--drag')
            }}
            onPointerUp={event => {
              if (event.isPrimary && dragStart.current !== null && event.clientY - dragStart.current > 88) onClose()
            }}
          />
          <header className={compact ? 'absolute end-3 top-3 z-10' : 'flex items-center justify-between gap-3 px-5 pb-2 pt-3 sm:px-6 sm:pt-5'}>
            {!compact && icon && <span className="sheet-icon" aria-hidden>{icon}</span>}
            <h2 className={compact ? 'sr-only' : 'flex-1 text-lg font-extrabold'}>{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن"
              className="sheet-close grid size-10 cursor-pointer place-items-center rounded-full text-ink-60 transition-colors hover:bg-raised hover:text-ink"
            >
              <X className="size-5" />
            </button>
          </header>
          <div className="sheet-content flex-1 overflow-y-auto px-5 pb-5 sm:px-6">{children}</div>
          {footer && (
            <footer className="border-t border-line px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-5">
              {footer}
            </footer>
          )}
        </div>
      )}
    </dialog>
  )
}

/* ---------- segmented control ---------- */

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = 'md',
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  label: string
  size?: 'sm' | 'md'
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="relative isolate grid auto-cols-fr grid-flow-col rounded-[var(--radius-control)] border border-line bg-canvas p-1"
    >
      <span aria-hidden className="pointer-events-none absolute inset-1 -z-10">
        <span
          className="segment-track block h-full rounded-[8px] bg-raised border border-line"
          style={{
            width: 100 / options.length + '%',
            transform: 'translateX(' + -100 * options.findIndex((o) => o.value === value) + '%)',
          }}
        />
      </span>
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`flex-1 cursor-pointer whitespace-nowrap rounded-[8px] px-2 font-medium transition-colors ${
              size === 'sm' ? 'py-1.5 text-xs' : 'py-2 text-sm'
            } ${on ? 'text-ink' : 'text-ink-60 hover:text-ink'}`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/* ---------- toasts ---------- */

interface Toast {
  id: number
  text: string
  celebrate: boolean
  action?: { label: string; run: () => void }
}

let toasts: Toast[] = []
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
let seq = 0

export function toast(text: string, action?: Toast['action'], celebrate = false) {
  const id = ++seq
  toasts = [...toasts.slice(-2), { id, text, action, celebrate }]
  emit()
  setTimeout(() => dismissToast(id), action ? 6000 : 3200)
}

function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id)
  emit()
}

export function Toaster() {
  const list = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => toasts,
  )
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-28 z-[60] flex flex-col items-center gap-2 px-4"
    >
      {list.map((t) => (
        <div
          key={t.id}
          className="toast-in pointer-events-auto flex max-w-full items-center gap-3 rounded-3xl border border-line-strong bg-overlay py-2 ps-4 pe-2 text-sm shadow-[var(--overlay-shadow)]"
        >
          {t.celebrate && (
            <span className="w-9 shrink-0">
              <Owl pose="cheer" />
            </span>
          )}
          <span className="min-w-0 wrap-anywhere">{t.text}</span>
          {t.action ? (
            <button
              type="button"
              onClick={() => {
                t.action?.run()
                dismissToast(t.id)
              }}
              className="shrink-0 cursor-pointer rounded-full px-3 py-1.5 text-sm font-bold text-accent hover:bg-accent-dim"
            >
              {t.action.label}
            </button>
          ) : (
            <span className="w-2" />
          )}
        </div>
      ))}
    </div>
  )
}

/* ---------- small pieces ---------- */

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <h2 className="text-sm font-bold text-ink-80">{children}</h2>
      {aside}
    </div>
  )
}

export const card = 'rounded-[var(--radius-card)] border border-line bg-surface'

export const inputCls =
  'w-full rounded-[var(--radius-control)] border border-line-strong bg-canvas px-3.5 py-3 text-base text-ink placeholder:text-ink-38 outline-none transition-[border-color,box-shadow] focus-visible:border-accent/60 focus-visible:shadow-[0_0_0_3px_var(--color-accent-line)] sm:text-sm aria-[invalid=true]:border-danger/70'

export const primaryBtn =
  'flex cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] bg-accent px-5 py-3 text-sm font-bold text-on-accent transition-[background-color,transform] hover:bg-accent-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50'

export const ghostBtn =
  'flex cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] border border-line-strong px-4 py-3 text-sm font-medium text-ink-80 transition-colors hover:border-ink-38 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50'

export const chipBtn =
  'flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-line-strong px-3 py-1.5 text-xs font-medium text-ink-60 transition-colors hover:border-accent/50 hover:text-accent disabled:cursor-not-allowed disabled:opacity-50'
