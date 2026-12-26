import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DoranDate } from '@doranjs/core'
import { festivalOn, layoutSky } from '../lib/sky'
import { countdownText } from '../lib/renewal'
import type { Subscription } from '../lib/types'
import { Moon, ShootingStar, Skyline, Stars } from './Sky'
import { ServiceAvatar } from './ui'

export interface SkyCharge {
  key: string
  sub: Pick<Subscription, 'name' | 'service' | 'category' | 'icon'>
  daysLeft: number
  toman: number
  /** the original amount with its currency, already formatted */
  price: string
  /** switched off: its star goes out and the line skips it */
  off?: boolean
}

const SPAN = 30

/**
 * The next 30 days as a night sky. Every charge is a star: across is the date, up is the price.
 * The line joins charges in date order. The list below it on the page holds the same data as text.
 */
export default function RenewalSky({
  charges,
  persianDigits,
  heading,
  onPick,
  pickLabel,
  children,
}: {
  charges: SkyCharge[]
  persianDigits: boolean
  heading: ReactNode
  onPick: (key: string) => void
  /** verb for screen readers, e.g. «ویرایش» */
  pickLabel: string
  children?: ReactNode
}) {
  const plot = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ width: 0, height: 0 })
  const [hovered, setHovered] = useState<string>()
  const tipId = useId()
  const today = useMemo(() => DoranDate.now(), [])
  const festival = festivalOn(today)

  useLayoutEffect(() => {
    const el = plot.current
    if (!el) return
    const measure = () => setBox({ width: el.clientWidth, height: el.clientHeight })
    measure()
    const watcher = new ResizeObserver(measure)
    watcher.observe(el)
    return () => watcher.disconnect()
  }, [])

  const size = box.width > 620 ? 38 : charges.length > 12 ? 26 : 32
  const points = useMemo(() => layoutSky(charges, { ...box, size, span: SPAN }), [charges, box, size])
  const lit = charges.flatMap((c, i) => (c.off ? [] : [{ ...c, ...points[i] }]))
  const active = lit.find((c) => c.key === hovered) ?? lit[0]
  const line = lit.map((c, i) => `${i ? 'L' : 'M'}${(box.width - c.x).toFixed(1)} ${c.y.toFixed(1)}`).join('')
  const digits = persianDigits ? 'persian' : 'latin'
  const above = active && active.y > box.height * 0.45
  // At rest the nearest charge is labelled, but only while its label hides nobody else.
  const tipY = active ? active.y + (above ? -1 : 1) * (size / 2 + 36) : 0
  const tipX = active ? Math.min(box.width - 84, Math.max(84, active.x)) : 0
  const crowded = lit.some((c) => c.key !== active?.key && Math.abs(c.x - tipX) < 84 + size / 2 && Math.abs(c.y - tipY) < 27 + size / 2)
  const labelled = hovered !== undefined || !crowded

  return (
    <section className="sky">
      <div className="sky-view">
      <div className="sky-scene" aria-hidden>
        <Stars count={46} />
        <Moon daysLeft={lit[0]?.daysLeft ?? SPAN} festival={festival} className="sky-moon" />
        <Skyline />
      </div>
      <ShootingStar festival={festival} />
      <div className="sky-heading">{heading}</div>
      <div ref={plot} className="sky-plot">
        {box.width > 0 && (
          <>
            <svg className="sky-lines" width={box.width} height={box.height} aria-hidden>
              <path key={line} d={line} pathLength={1} />
              {active && <path className="sky-stem" d={`M${box.width - active.x} ${active.y + size / 2 + 3}V${box.height}`} />}
            </svg>
            {charges.map((c, i) => (
              <button
                key={c.key}
                type="button"
                className={'sky-star' + (c.off ? ' is-off' : '') + (!c.off && c.daysLeft <= 3 ? ' is-near' : '')}
                style={{ insetInlineStart: points[i].x, top: points[i].y, width: size, height: size, animationDelay: 120 + i * 55 + 'ms' }}
                aria-label={`${pickLabel} ${c.sub.name}، ${c.price}، ${countdownText(c.daysLeft, persianDigits)}`}
                aria-describedby={active?.key === c.key ? tipId : undefined}
                onPointerEnter={() => setHovered(c.key)}
                onPointerLeave={() => setHovered(undefined)}
                onFocus={() => setHovered(c.key)}
                onBlur={() => setHovered(undefined)}
                onClick={() => onPick(c.key)}
              >
                <ServiceAvatar sub={c.sub} size={size > 32 ? 'md' : 'sm'} />
              </button>
            ))}
            {active && labelled && (
              <div
                id={tipId}
                className={'sky-tip' + (above ? ' is-above' : '')}
                style={{
                  insetInlineStart: tipX,
                  top: active.y + (above ? -1 : 1) * (size / 2 + 9),
                }}
              >
                <b className="num">{active.price}</b>
                <span>
                  <bdi>{active.sub.name}</bdi> · {countdownText(active.daysLeft, persianDigits)}
                </span>
              </div>
            )}
          </>
        )}
      </div>
      <ol className="sky-axis" aria-hidden>
        {[0, 7, 14, 21, 28].map((d) => (
          <li key={d} style={{ insetInlineStart: `calc(${size / 2 + 2}px + (100% - ${size + 4}px) * ${d / (SPAN - 1)})` }}>
            {d ? today.addDays(d).format('D MMMM', { digits }) : 'امروز'}
          </li>
        ))}
      </ol>
      </div>
      {children && <div className="sky-ledge">{children}</div>}
    </section>
  )
}
