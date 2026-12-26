import { useEffect, useRef, useState } from 'react'
import { moonFullness, moonPath, type Festival } from '../lib/sky'
import { burst, reducedMotion } from '../lib/motion'
import { toast } from './ui'
import './sky.css'

/** Small seeded generator: the same sky on every render and every visit. */
function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

export function Stars({ count = 40, seed = 7 }: { count?: number; seed?: number }) {
  const next = seeded(seed)
  return (
    <svg className="stars" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const x = next() * 100 + '%'
        const y = Math.pow(next(), 1.4) * 100 + '%'
        const r = 0.6 + next() * 1.1
        const delay = -next() * 6 + 's'
        return <circle key={i} cx={x} cy={y} r={r} className={i % 3 ? undefined : 'twinkle'} style={{ animationDelay: delay }} />
      })}
    </svg>
  )
}

/** The countdown moon. It fills up as the renewal gets closer. */
export function Moon({
  daysLeft,
  fullness = moonFullness(daysLeft ?? 0),
  festival,
  className = '',
}: {
  daysLeft?: number
  fullness?: number
  festival?: Festival | null
  className?: string
}) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className={'moon ' + className}>
      {festival === 'yalda' ? (
        <g>
          <path fill="#c8344f" d="M50 14l5-11 5 9 9-5-2 11C88 24 96 40 94 58 91 82 72 96 50 96S9 82 6 58C4 40 12 24 33 18L31 7l9 5 5-9Z" />
          <path fill="#ffe2c4" d="M50 31c21 0 32 11 31 28S66 86 50 86 20 76 19 59s10-28 31-28Z" />
          <g fill="#e0425d">
            {[[36, 46], [50, 42], [64, 46], [30, 59], [43, 57], [57, 57], [70, 59], [37, 71], [50, 73], [63, 71]].map(([x, y]) => (
              <ellipse key={x + '-' + y} cx={x} cy={y} rx="5" ry="6.4" />
            ))}
          </g>
        </g>
      ) : (
        <>
          <circle cx="50" cy="50" r="46" className="moon-dark" />
          <path d={moonPath(fullness, 50, 46)} className="moon-lit" />
          {fullness > 0.55 && (
            <g className="moon-craters">
              <circle cx="66" cy="34" r="6" />
              <circle cx="74" cy="60" r="4" />
              <circle cx="57" cy="72" r="7.5" />
            </g>
          )}
        </>
      )}
    </svg>
  )
}

/** [x, width, height] of the rooftops, on a 1200 × 200 board. */
const BLOCKS = [
  [0, 46, 58], [50, 34, 82], [88, 52, 46], [144, 30, 96], [178, 48, 66], [230, 40, 50], [274, 32, 78], [310, 46, 54],
  [516, 44, 60], [564, 30, 92], [598, 52, 48], [654, 36, 74], [694, 40, 56], [800, 34, 64], [838, 50, 88],
  [892, 38, 52], [934, 44, 76], [982, 30, 104], [1016, 50, 60], [1070, 36, 84], [1110, 48, 50], [1162, 38, 70],
]

/** Tehran from above the rooftops: Damavand, the Alborz, Azadi and Milad. */
export function Skyline({ className = '' }: { className?: string }) {
  const next = seeded(23)
  return (
    <svg viewBox="0 0 1200 230" className={'skyline ' + className} aria-hidden="true">
      <path className="ridge-far" d="M0 150 90 118l70 22 96-54 62 34 88-26 70 34 96-30 80 26 90-40 66 30 84-104 26 6 18-4 90 100 74-20 100 16V230H0Z" />
      <path className="ridge-snow" d="m932 12-42 52 18-6 14 12 20-14 16 12 14-12 20 8-32-58-10 2Z" />
      <path className="ridge-near" d="M0 176l110-30 92 26 110-38 98 34 108-26 120 30 104-36 116 34 118-32 104 30 120-26v88H0Z" />
      <g transform="translate(436 230)">
        <path className="city" d="M-66 0C-40-22-31-58-29-116h58C31-58 40-22 66 0H34C28-38 15-58 0-64-15-58-28-38-34 0Z" />
        <path className="city" d="M-31-124h62v9h-62Z" />
        <path className="lamp-line" d="M-21-104h42M-17-92h34" />
      </g>
      <g transform="translate(748 230)">
        <path className="city" d="M-13 0-4-132h8L13 0ZM-7-150h14l6 8-5 14H-8l-5-14Z" />
        <path className="lamp-line" d="M-9-141H9" />
        <path className="mast" d="M0-150v-46" />
        <circle className="beacon" cx="0" cy="-196" r="2.6" />
      </g>
      {BLOCKS.map(([x, w, h], i) => {
        const windows = []
        for (let wy = 230 - h + 12; wy < 222; wy += 14)
          for (let wx = x + 8; wx < x + w - 6; wx += 11) {
            const roll = next()
            if (roll < 0.34)
              windows.push(
                <rect key={wx + '-' + wy} x={wx} y={wy} width="4" height="6" className={roll < 0.08 ? 'window blink' : 'window'} style={{ animationDelay: -roll * 200 + 's' }} />,
              )
          }
        return (
          <g key={x}>
            <rect className="city" x={x} y={230 - h} width={w} height={h} />
            {i % 3 === 0 && <path className="mast" d={`M${x + w - 9} ${230 - h}v-14m-5 3h10`} />}
            {i % 3 === 1 && <path className="city" d={`M${x + 6} ${230 - h}v-9h13v9Z`} />}
            {windows}
          </g>
        )
      })}
      <rect className="city" x="0" y="214" width="1200" height="16" />
    </svg>
  )
}

/** Every so often something crosses the sky. Catching it is a secret, not a control. */
export function ShootingStar({ festival, first = 3500 }: { festival?: Festival | null; first?: number }) {
  const [flight, setFlight] = useState<{ id: number; top: number; start: number }>()
  const caught = useRef(false)
  useEffect(() => {
    if (reducedMotion()) return
    let timer = setTimeout(launch, first)
    function launch() {
      caught.current = false
      if (!document.hidden)
        setFlight({ id: Date.now(), top: 2 + Math.random() * 18, start: 38 + Math.random() * 22 })
      timer = setTimeout(launch, 11_000 + Math.random() * 9000)
    }
    return () => clearTimeout(timer)
  }, [first])
  if (!flight) return null
  return (
    <span
      key={flight.id}
      aria-hidden
      className="shooting-star"
      style={{ top: flight.top + '%', insetInlineStart: flight.start + '%' }}
      onAnimationEnd={() => setFlight(undefined)}
      onPointerDown={(e) => {
        if (caught.current) return
        caught.current = true
        burst(e.clientX, e.clientY, 18)
        setFlight(undefined)
        toast(festival === 'nowruz' ? 'ماهی رو گرفتی! عیدت مبارک.' : 'گرفتیش! یه آرزو کن.', undefined, true)
      }}
    >
      {festival === 'nowruz' ? (
        <svg viewBox="0 0 44 24" width="44">
          <path fill="#ff7d4d" d="M2 12C10 2 24 2 32 10l9-7-3 9 3 9-9-7C24 22 10 22 2 12Z" />
          <circle cx="11" cy="10" r="2" fill="#23121a" />
        </svg>
      ) : (
        <i />
      )}
    </span>
  )
}
