import { useLayoutEffect, useRef } from 'react'
import { reducedMotion } from '../lib/motion'

/** Counts from the old value to the new one. The final text holds the width, so nothing around it moves. */
export default function RollingNumber({ value, format }: { value: number; format: (v: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef(value)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const from = shown.current
    if (from === value || reducedMotion()) {
      shown.current = value
      el.textContent = format(value)
      return
    }
    const began = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, Math.max(0, now - began) / 480)
      shown.current = from + (value - from) * (1 - Math.pow(1 - t, 3))
      el.textContent = format(shown.current)
      if (t < 1) frame = requestAnimationFrame(tick)
      else shown.current = value
    })
    return () => cancelAnimationFrame(frame)
  })
  return (
    <span className="rolling num">
      <span className="rolling-final">{format(value)}</span>
      <span ref={ref} aria-hidden />
    </span>
  )
}
