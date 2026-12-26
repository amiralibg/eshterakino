import { useEffect, useRef, useState } from 'react'
import './owl.css'

type Pose = 'watch' | 'hello' | 'cheer'

/** Same silhouette and clock as the static mark, with independent moving parts. */
export function Owl({ pose = 'watch' }: { pose?: Pose }) {
  const ref = useRef<SVGSVGElement>(null)
  useEffect(() => {
    const owl = ref.current
    if (!owl || pose === 'cheer') return
    const motion = matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)')
    let frame = 0
    function reset() {
      cancelAnimationFrame(frame)
      frame = 0
      owl?.style.removeProperty('--look-x')
      owl?.style.removeProperty('--look-y')
    }
    function look(e: PointerEvent) {
      if (!motion.matches || e.pointerType !== 'mouse' || frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        if (!owl) return
        const rect = owl.getBoundingClientRect()
        if (rect.bottom < 0 || rect.top > innerHeight) return
        const x = e.clientX - rect.left - (rect.width * 21) / 64
        const y = e.clientY - rect.top - (rect.height * 30) / 64
        const factor = 4.3 / Math.max(90, Math.hypot(x, y))
        owl.style.setProperty('--look-x', x * factor + 'px')
        owl.style.setProperty('--look-y', y * factor + 'px')
      })
    }
    window.addEventListener('pointermove', look, { passive: true })
    document.documentElement.addEventListener('pointerleave', reset)
    motion.addEventListener('change', reset)
    return () => {
      reset()
      window.removeEventListener('pointermove', look)
      document.documentElement.removeEventListener('pointerleave', reset)
      motion.removeEventListener('change', reset)
    }
  }, [pose])

  return (
    <svg ref={ref} className={'owl owl-' + pose} aria-hidden="true" viewBox="0 0 64 64">
      <g className="owl-body">
        <g fill="#9877ed">
          <path className="owl-wing left" d="M12 30Q-3 35 0 51Q13 49 14 35Z" />
          <path className="owl-wing right" d="M52 30Q67 35 64 51Q51 49 50 35Z" />
        </g>
        <path
          fill="#bba4ff"
          d="M5 8Q5 4 9 6L23 12Q32 10 41 12L55 6Q59 4 59 8V44Q59 52 54 56Q52 58 49 56L43 52 34 58Q32 59.5 30 58L21 52 15 56Q12 58 10 56Q5 52 5 44Z"
        />
        <g fill="#0b0912">
          <g className="owl-lid">
            <circle cx="21" cy="30" r="10" />
            <circle className="owl-pupil" cx="21" cy="30" r="4" fill="#fdfaff" />
          </g>
          <circle cx="43" cy="30" r="10" />
          <path d="M27 41 32 37 37 41 32 47Z" />
        </g>
        <g
          fill="none"
          stroke="#fdfaff"
          strokeWidth="3.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path className="owl-hand" d="M43 24.7V30L47.2 33" />
          <path className="owl-check" d="M38.5 30L42 33.5 48 26.5" pathLength="1" />
        </g>
      </g>
    </svg>
  )
}

export function OwlButton({ welcome = false }: { welcome?: boolean }) {
  const [taps, setTaps] = useState(0)
  const recent = useRef<number[]>([])
  return (
    <button
      type="button"
      className={'owl-button ' + (welcome ? 'owl-welcome' : 'owl-brand')}
      aria-label="سلام به ماهول"
      onClick={() => {
        setTaps((t) => t + 1)
        const now = Date.now()
        recent.current = [...recent.current.filter((t) => now - t < 3000), now]
        if (recent.current.length < 5) return
        recent.current = []
        window.dispatchEvent(new Event('owl:fly'))
      }}
    >
      <Owl key={taps} pose={taps || welcome ? 'hello' : 'watch'} />
    </button>
  )
}

export default function Brand() {
  return (
    <h1 className="brand">
      <OwlButton />
      <span>
        <img src="/logo.svg?v=mahowl" alt="ماهول" />
      </span>
    </h1>
  )
}
