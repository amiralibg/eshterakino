import { useEffect, useRef, useState } from 'react'
import { reducedMotion } from '../lib/motion'
import { toast } from './ui'

const WORDS = ['جغد', 'owl', 'hoot']
const LINES = ['هوهو! رفتم یه دوری زدم.', 'از اون بالا همه تمدیدها رو دیدم.', 'بال‌هام خشک شده بود!']

/** Type «جغد» anywhere outside a field, or tap the logo owl five times, and it takes off. */
export default function OwlFlight() {
  const [flight, setFlight] = useState(0)
  const trips = useRef(0)
  useEffect(() => {
    let typed = ''
    const fly = () => {
      const line = LINES[trips.current++ % LINES.length]
      if (reducedMotion()) return toast(line, undefined, true)
      setFlight(trips.current)
      setTimeout(() => toast(line, undefined, true), 2600)
    }
    const listen = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return
      if ((e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]')) return
      typed = (typed + e.key.toLowerCase()).slice(-6)
      if (WORDS.some((word) => typed.endsWith(word))) {
        typed = ''
        fly()
      }
    }
    window.addEventListener('keydown', listen)
    window.addEventListener('owl:fly', fly)
    return () => {
      window.removeEventListener('keydown', listen)
      window.removeEventListener('owl:fly', fly)
    }
  }, [])
  if (!flight) return null
  return (
    <div
      key={flight}
      className="owl-flight"
      aria-hidden
      onAnimationEnd={(e) => e.target === e.currentTarget && setFlight(0)}
    >
      <svg viewBox="0 0 200 130" className="owl-flight-bird">
        <g stroke="#100f18" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
          <path className="flap back" fill="#9877ed" d="M96 62C74 22 38 8 8 14l16 10-20 6 22 8-14 12 26 2c14 14 34 20 58 10Z" />
          <path className="flap front" fill="#9877ed" d="M104 62c22-40 58-54 88-48l-16 10 20 6-22 8 14 12-26 2c-14 14-34 20-58 10Z" />
          <path fill="var(--color-accent)" d="M68 38c0-8 6-8 11-6l12 5q9-2 18 0l12-5c5-2 11-2 11 6v44c0 20-14 30-32 34-18-4-32-14-32-34Z" />
          <circle cx="86" cy="64" r="13" fill="#0b0912" />
          <circle cx="114" cy="64" r="13" fill="#0b0912" />
          <path fill="#ffbd58" d="m94 76 6-5 6 5-6 8Z" strokeWidth="2.5" />
        </g>
        <circle cx="89" cy="62" r="5.5" fill="#fff9e8" />
        <path d="M114 56v8l5 4" stroke="#fff9e8" strokeWidth="4" fill="none" strokeLinecap="round" />
      </svg>
      {[0, 1, 2, 3].map((i) => (
        <i key={i} className="feather" style={{ animationDelay: 700 + i * 420 + 'ms' }} />
      ))}
    </div>
  )
}
