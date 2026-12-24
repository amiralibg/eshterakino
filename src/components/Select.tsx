import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'

export interface SelectOption {
  value: string
  label: string
}

interface Props {
  id?: string
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
}

export default function Select({ id, value, options, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const current = options.find((o) => o.value === value) ?? options[0]

  useEffect(() => {
    if (!open) return
    const onDocClick = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [open])

  const openList = () => {
    setActive(Math.max(0, options.findIndex((o) => o.value === value)))
    setOpen(true)
  }

  const commit = (i: number) => {
    onChange(options[i].value)
    setOpen(false)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        openList()
      }
      return
    }
    if (e.key === 'Escape') setOpen(false)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(a + 1, options.length - 1))
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      commit(active)
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-line-strong bg-canvas px-3 py-2.5 text-sm text-ink outline-none transition-shadow focus-visible:border-accent/60 focus-visible:shadow-[0_0_0_3px_var(--color-accent-line)]"
      >
        {current?.label}
        <ChevronDown
          className={`size-4 shrink-0 text-ink-38 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden
        />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={current?.label}
          className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-[var(--radius-control)] border border-line-strong bg-overlay p-1 shadow-[0_12px_32px_rgb(0_0_0/0.5)]"
        >
          {options.map((o, i) => {
            const selectedOption = o.value === value
            return (
              <li key={o.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={selectedOption}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => commit(i)}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-[calc(var(--radius-control)-4px)] px-3 py-2 text-sm transition-colors ${
                    i === active ? 'bg-raised text-ink' : 'text-ink-60'
                  }`}
                >
                  {o.label}
                  {selectedOption && <Check className="size-4 text-accent" aria-hidden />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
