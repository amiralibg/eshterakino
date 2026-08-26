/**
 * Chart primitives for the admin panel.
 *
 * Hand-rolled on purpose: the app ships no charting library, and every shape
 * here is a polyline, a `<rect>` or a flexbox row. Rules the whole file follows,
 * from the dataviz method:
 *   - categorical hues come from `--color-chart-1..4` in fixed order, never
 *     cycled; anything past the fourth folds into `--color-chart-other`
 *   - one y-axis, ever; two measures of different scale get two charts
 *   - >= 2 series always carry a legend, so identity is never colour alone
 *   - grid and axes stay recessive; the marks are the only saturated thing
 */
import { useState, type ReactNode } from 'react'
import { jalaliShort, num } from './format'

// ---------- shell ----------

export function Panel({
  title,
  hint,
  right,
  children,
}: {
  title: string
  hint?: string
  right?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold">{title}</h2>
          {hint && <p className="mt-1 text-[11px] leading-relaxed text-ink-38">{hint}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  )
}

export function Empty({ label = 'هنوز داده‌ای نیست' }: { label?: string }) {
  return (
    <p className="rounded-[var(--radius-control)] border border-dashed border-line-strong px-4 py-8 text-center text-xs text-ink-38">
      {label}
    </p>
  )
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-1.5 text-[11px] text-ink-60">
          <span
            aria-hidden
            className="size-2.5 rounded-[3px]"
            style={{ backgroundColor: it.color }}
          />
          {it.label}
        </li>
      ))}
    </ul>
  )
}

// ---------- stat tile ----------

/** A number that needs no plot. The trend line is context, not the message. */
export function Stat({
  label,
  value,
  sub,
  tone = 'ink',
}: {
  label: string
  value: string
  sub?: string
  tone?: 'ink' | 'accent'
}) {
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
      <p className="text-[11px] text-ink-38">{label}</p>
      <p
        className={`mt-2 text-2xl font-extrabold leading-none tracking-[-0.03em] ${
          tone === 'accent' ? 'text-accent' : 'text-ink'
        }`}
      >
        {value}
      </p>
      {sub && <p className="mt-1.5 truncate text-[11px] text-ink-60">{sub}</p>}
    </div>
  )
}

// ---------- time series ----------

interface SeriesDef {
  key: string
  label: string
  color: string
}

/**
 * Multi-series line over a shared day axis, with a crosshair that snaps to the
 * nearest day. Time reads left → right even in RTL: a reversed time axis is the
 * kind of clever nobody thanks you for.
 */
export function TimeSeries({
  rows,
  series,
  height = 190,
}: {
  rows: Record<string, number | string>[]
  series: SeriesDef[]
  height?: number
}) {
  const [hover, setHover] = useState<number | null>(null)
  if (rows.length < 2) return <Empty />

  const W = 720
  const H = height
  const pad = { top: 12, right: 12, bottom: 26, left: 34 }
  const innerW = W - pad.left - pad.right
  const innerH = H - pad.top - pad.bottom

  const max = Math.max(1, ...rows.flatMap((r) => series.map((s) => Number(r[s.key]) || 0)))
  const ticks = niceTicks(max)
  const top = ticks[ticks.length - 1]
  const x = (i: number) => pad.left + (i / (rows.length - 1)) * innerW
  const y = (v: number) => pad.top + innerH - (v / top) * innerH

  const active = hover ?? rows.length - 1

  return (
    <div>
      {/* direction:ltr — text-anchor start/end resolve against the inherited
          direction, so under the page's RTL they invert and the last axis label
          overflows the plot box */}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ direction: 'ltr' }}
        className="w-full touch-none"
        role="img"
        aria-label={`روند ${series.map((s) => s.label).join(' و ')}`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const px = ((e.clientX - box.left) / box.width) * W
          const i = Math.round(((px - pad.left) / innerW) * (rows.length - 1))
          setHover(Math.max(0, Math.min(rows.length - 1, i)))
        }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={pad.left}
              x2={W - pad.right}
              y1={y(t)}
              y2={y(t)}
              stroke="var(--color-line)"
              strokeWidth="1"
            />
            <text
              x={pad.left - 6}
              y={y(t) + 3.5}
              textAnchor="end"
              className="fill-[var(--color-ink-38)] text-[9px]"
            >
              {num(t)}
            </text>
          </g>
        ))}

        {hover !== null && (
          <line
            x1={x(active)}
            x2={x(active)}
            y1={pad.top}
            y2={pad.top + innerH}
            stroke="var(--color-line-strong)"
            strokeWidth="1"
          />
        )}

        {series.map((s) => {
          const pts = rows.map((r, i) => `${x(i)},${y(Number(r[s.key]) || 0)}`).join(' ')
          return (
            <g key={s.key}>
              <polyline
                points={pts}
                fill="none"
                stroke={s.color}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {/* a 2px surface ring keeps the dot readable where two series cross */}
              <circle
                cx={x(active)}
                cy={y(Number(rows[active][s.key]) || 0)}
                r="4"
                fill={s.color}
                stroke="var(--color-surface)"
                strokeWidth="2"
              />
            </g>
          )
        })}

        {[0, Math.floor((rows.length - 1) / 2), rows.length - 1].map((i) => (
          <text
            key={i}
            x={x(i)}
            y={H - 8}
            textAnchor={i === 0 ? 'start' : i === rows.length - 1 ? 'end' : 'middle'}
            className="fill-[var(--color-ink-38)] text-[9px]"
          >
            {jalaliShort(String(rows[i].day))}
          </text>
        ))}
      </svg>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <Legend items={series.map((s) => ({ label: s.label, color: s.color }))} />
        <p className="text-[11px] text-ink-60">
          <span className="text-ink-38">{jalaliShort(String(rows[active].day))}</span>
          {series.map((s) => (
            <span key={s.key} className="mr-3">
              {s.label} <b className="font-bold text-ink">{num(Number(rows[active][s.key]) || 0)}</b>
            </span>
          ))}
        </p>
      </div>
    </div>
  )
}

/** round axis ticks — 0, then 3–4 steps up to a friendly ceiling */
function niceTicks(max: number): number[] {
  const raw = max / 4
  const mag = 10 ** Math.floor(Math.log10(Math.max(1, raw)))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? mag * 10
  const out: number[] = []
  for (let v = 0; v <= max + step * 0.001; v += step) out.push(Math.round(v))
  if (out.length < 2) out.push(step)
  return out
}

// ---------- horizontal bars ----------

export interface BarRow {
  label: string
  value: number
  color?: string
  note?: string
}

/**
 * Ranked bars. Every row is directly labelled with its value, so this needs no
 * axis and no legend — the label *is* the identity. Bars grow from the right,
 * following the reading direction.
 */
export function Bars({ rows, max: forced }: { rows: BarRow[]; max?: number }) {
  if (rows.length === 0) return <Empty />
  const max = forced ?? Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
            <span className="truncate text-ink-60">{r.label}</span>
            <span className="shrink-0 tabular-nums font-bold">
              {num(r.value)}
              {r.note && (
                <span className="font-normal text-ink-38"> · {r.note}</span>
              )}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-raised">
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{
                width: `${Math.max(2, (r.value / max) * 100)}%`,
                backgroundColor: r.color ?? 'var(--color-accent)',
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}

// ---------- funnel ----------

export function Funnel({ steps }: { steps: { step: string; visitors: number }[] }) {
  const top = Math.max(1, steps[0]?.visitors ?? 1)
  if (top <= 1 && steps.every((s) => s.visitors === 0)) return <Empty />
  return (
    <ol className="space-y-3">
      {steps.map((s, i) => {
        const share = (s.visitors / top) * 100
        const prev = i === 0 ? null : steps[i - 1].visitors
        return (
          <li key={s.step}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
              <span className="text-ink-60">{s.step}</span>
              <span className="shrink-0 tabular-nums">
                <b className="font-bold">{num(s.visitors)}</b>
                {i > 0 && (
                  <span className="text-ink-38">
                    {' · '}
                    {num(prev ? (s.visitors / prev) * 100 : 0)}٪ از مرحله قبل
                  </span>
                )}
              </span>
            </div>
            <div className="h-7 overflow-hidden rounded-[var(--radius-control)] bg-raised">
              <div
                className="h-full rounded-[var(--radius-control)] bg-accent/70 transition-[width] duration-500"
                style={{ width: `${Math.max(1.5, share)}%` }}
              />
            </div>
          </li>
        )
      })}
    </ol>
  )
}

// ---------- heatmap ----------

const DOW_LABELS = ['شنبه', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'جمعه']

/**
 * When people actually open the app, day-of-week × hour. Sequential encoding:
 * one hue, five steps, light → dark reversed for a dark surface — more activity
 * means more saffron, never a different hue.
 */
export function Heatmap({ cells }: { cells: { dow: number; hour: number; count: number }[] }) {
  const grid = new Map(cells.map((c) => [`${c.dow}:${c.hour}`, c.count]))
  const max = Math.max(1, ...cells.map((c) => c.count))
  if (cells.length === 0) return <Empty />

  const step = (v: number) => {
    if (v === 0) return 'var(--color-raised)'
    const t = v / max
    const alpha = t > 0.75 ? 1 : t > 0.5 ? 0.72 : t > 0.25 ? 0.46 : 0.24
    return `rgb(232 163 61 / ${alpha})`
  }

  return (
    <div className="overflow-x-auto">
      {/* ltr so hours run left → right, the same direction as the trend chart */}
      <div className="min-w-[520px]" dir="ltr">
        <div className="flex gap-1">
          <span className="w-10 shrink-0" />
          <div className="grid flex-1 grid-cols-[repeat(24,minmax(0,1fr))] gap-[2px]">
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className="text-center text-[8px] text-ink-38">
                {h % 6 === 0 ? num(h) : ''}
              </span>
            ))}
          </div>
        </div>
        {DOW_LABELS.map((label, dow) => (
          <div key={label} className="mt-[2px] flex items-center gap-1">
            <span className="w-10 shrink-0 text-right text-[10px] text-ink-38">{label}</span>
            <div className="grid flex-1 grid-cols-[repeat(24,minmax(0,1fr))] gap-[2px]">
              {Array.from({ length: 24 }, (_, hour) => {
                const v = grid.get(`${dow}:${hour}`) ?? 0
                return (
                  <span
                    key={hour}
                    title={`${label} ساعت ${num(hour)} — ${num(v)} رویداد`}
                    className="aspect-square rounded-[2px]"
                    style={{ backgroundColor: step(v) }}
                  />
                )
              })}
            </div>
          </div>
        ))}
        <div className="mt-3 flex items-center justify-end gap-1.5 text-[10px] text-ink-38">
          <span>کم</span>
          {[0, 0.24, 0.46, 0.72, 1].map((a) => (
            <span
              key={a}
              className="size-3 rounded-[2px]"
              style={{
                backgroundColor: a === 0 ? 'var(--color-raised)' : `rgb(232 163 61 / ${a})`,
              }}
            />
          ))}
          <span>زیاد</span>
        </div>
      </div>
    </div>
  )
}
