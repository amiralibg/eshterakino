import { useEffect, useRef, useState } from 'react'
import { reducedMotion } from '../lib/motion'

const lines = ['از این بالا همه چی پیداست.', 'یه چشمم به ساعته، یکی به تو!', 'تو هم شب‌بیداری؟', 'هیس... ماه خوابیده.']

/** The right eye is a working clock. Tapping spins it once and it lands back on the real time. */
function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10_000)
    return () => clearInterval(timer)
  }, [])
  const minutes = now.getHours() * 60 + now.getMinutes()
  return { hour: minutes / 2, minute: minutes * 6 }
}

export default function LandingOwl({ night, onNight }: { night: boolean; onNight: (night: boolean) => void }) {
  const [taps, setTaps] = useState(0)
  const pupil = useRef<SVGCircleElement>(null)
  const clock = useClock()
  const step = taps % 5
  const midnight = night || step === 3

  // The left eye follows the pointer anywhere on the page, not only over the owl.
  useEffect(() => {
    if (reducedMotion()) return
    let frame = 0
    const look = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const eye = pupil.current
        const box = eye?.ownerSVGElement?.getBoundingClientRect()
        if (!eye || !box || box.bottom < 0) return
        const x = e.clientX - box.left - box.width * 0.386
        const y = e.clientY - box.top - box.height * 0.474
        const pull = 22 / Math.max(160, Math.hypot(x, y))
        eye.style.transform = `translate(${x * pull}px,${y * pull}px)`
      })
    }
    window.addEventListener('pointermove', look, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', look)
    }
  }, [])

  return (
    <div className="landing-owl">
      <button className="block w-full cursor-pointer rounded-full" aria-label="بیدار کردن جغد" onClick={() => setTaps((t) => t + 1)}>
        <svg viewBox="0 0 560 460" className="w-full overflow-visible" aria-hidden="true">
          <defs>
            <pattern id="ink-dots" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(18)">
              <circle r="1.5" cx="3" cy="3" fill="#161121" />
            </pattern>
            <clipPath id="owl-eyes"><circle cx="216" cy="218" r="53" /><circle cx="331" cy="218" r="53" /></clipPath>
          </defs>
          <g strokeLinecap="round" strokeLinejoin="round" stroke="#100f18" strokeWidth="6">
            <path fill="#b68e68" d="M16 379q122 0 258-18l163-24 51-46 12 7-25 34 66-10 2 21q-260 53-522 61z" />
            <path className="leaf leaf-a" fill="#8fb49b" d="M93 377q-47-10-53-57 46 3 53 57 8-46 44-58-1 48-44 58" />
            <path className="leaf leaf-b" fill="#8fb49b" d="M482 304q-6-44 37-54-4 41-37 54" />
            <g key={taps} className={taps ? 'perched' : undefined}>
              <g transform="rotate(-5 270 265)">
                <path className="wing wing-a" fill="var(--color-accent)" d="M177 206Q87 211 81 305l25-13-3 17q63-18 83-61" />
                <path className="wing wing-b" fill="var(--color-accent)" d="M374 205q76 17 83 92l-22-9 4 15q-61-18-73-62" />
                <g className="breathing">
                  <path fill="var(--color-accent)" d="M144 99Q144 82 164 93l75 35q38-9 70 0l75-32q18-8 16 15l-5 155q-1 64-37 84l-32-14-53 28-54-26-35 15q-36-17-37-79Z" />
                  <path fill="url(#ink-dots)" stroke="none" d="M144 143l24 28q-16 149 108 191l-57-24-35 15q-36-17-37-79Z" />
                  <g fill="#100f18">
                    <circle cx="216" cy="218" r="51" />
                    <circle cx="331" cy="218" r="51" />
                  </g>
                  <circle ref={pupil} className="pupil" cx="216" cy="218" r="22" fill="#fff9e8" stroke="none" />
                  <g stroke="#fff9e8" fill="none">
                    <path className="clock-hand" strokeWidth="9" d="M331 218v-20" style={{ rotate: clock.hour + 'deg' }} />
                    <path className="clock-hand" strokeWidth="6" d="M331 218v-34" style={{ rotate: clock.minute + 'deg' }} />
                  </g>
                  <g clipPath="url(#owl-eyes)" stroke="none">
                    <path className="eyelid" fill="var(--color-accent)" d="M150 150h250v136H150Z" />
                  </g>
                  <path fill="#ffbd58" d="M253 270l20-15 19 15-19 25Z" />
                  <path strokeWidth="4" fill="none" d="M227 302q7 13 16 0m20 12q8 12 17 0m19-12q8 12 16 0" />
                  {step === 4 && <path fill="#100f18" d="M154 186h237l-13 65q-52 38-89-17l-15-26-16 30q-43 46-90 9Z" />}
                  {step === 4 && <path stroke="white" fill="none" d="M184 227l21-21m-5 27 23-25m90 16 16-16" />}
                </g>
              </g>
              <path stroke="#ffbd58" strokeWidth="13" fill="none" d="M207 363l-2 17m19-18-1 16m17-18v15m67-23 1 16m16-19 2 17m14-20 3 16" />
            </g>
          </g>
        </svg>
      </button>
      <button type="button" className="moon-switch" aria-label="ماه" aria-pressed={night} onClick={() => onNight(!night)}>
        <svg viewBox="0 0 90 90" aria-hidden="true">
          <path fill="#ffda87" d={midnight ? 'M45 6a39 39 0 1 0 .1 0' : 'M53 4C-9 4-6 89 47 84q31-3 38-35C47 72 26 26 53 4'} />
          <path d="M21 45q5 8 10 0" stroke="#191427" strokeWidth="3" fill="none" />
        </svg>
      </button>
      <span className="owl-talk" aria-live="polite">{step ? lines[step - 1] : night ? 'امشب ماه کامله!' : ''}</span>
    </div>
  )
}
