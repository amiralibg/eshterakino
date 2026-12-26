/** Covers its eyes. Hovering makes it peek for a moment, then think better of it. */
export default function ShyOwl() {
  return (
    <svg viewBox="0 0 300 260" className="shy-owl" aria-hidden="true">
      <g stroke="#100f18" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
        <path fill="var(--color-accent)" d="M66 38q0-17 18-8l40 18q26-6 52 0l40-18q18-9 18 8v126q0 44-30 58l-26-11-28 23-28-23-26 11q-30-14-30-58Z" />
        <circle cx="112" cy="116" r="33" fill="#100f18" />
        <circle cx="188" cy="116" r="33" fill="#100f18" />
        <circle cx="112" cy="116" r="13" fill="#fff9e8" stroke="none" />
        <path d="M188 95v21l12 8" stroke="#fff9e8" strokeWidth="7" fill="none" />
        <path fill="#ffbd58" d="m136 152 14-11 14 11-14 18Z" />
        <path strokeWidth="3.5" fill="none" d="M120 186q6 10 13 0m10 9q7 10 14 0m10-9q6 10 13 0" />
        <path className="shy-wing left" fill="#9877ed" d="M62 208C32 160 44 96 92 84c24-6 48 4 54 26l-16 2 10 16-18 1 6 16-20-3C104 176 92 200 62 208Z" />
        <path className="shy-wing right" fill="#9877ed" d="M238 208c30-48 18-112-30-124-24-6-48 4-54 26l16 2-10 16 18 1-6 16 20-3c4 34 16 58 46 66Z" />
      </g>
    </svg>
  )
}
