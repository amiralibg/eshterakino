/** Tehran at dusk. The two ridges sit behind the tower and the rooftops. */
export default function NightSky() {
  return (
    <svg viewBox="0 0 220 92" preserveAspectRatio="xMidYMid slice" className="night-sky" aria-hidden="true">
      <path fill="#ffe2a1" d="M56 11a18 18 0 1 0 16 24A18 18 0 0 1 56 11" />
      <path className="twinkle" stroke="#fff1d2" strokeWidth="1.5" strokeLinecap="round" d="M97 13v6m-3-3h6m-75 9v4m-2-2h4m163 5v6m-3-3h6M80 43h.2M130 32h.2M178 13h.2M117 25h.2" />
      <path fill="currentColor" opacity=".34" d="m0 54 18-10 43 20 49-30 20 14 29-8 21 15 26-11 14 6v42H0Z" />
      <path fill="#171628" opacity=".74" d="m0 63 26-10 18 10 38-9 31 12 23-10 34 8 31-13 19 8v33H0Z"/>
      <path fill="#131220" d="M150 80l4-45-4-5v-6h3v-4h2l1-17 1 17h2v4h3v6l-4 5 5 45Z"/>
      <path stroke="#ffdb8c" strokeWidth="1.5" d="M151 27h10" />
      <path fill="#101019" d="M0 66h13v6h6V60h13v16h8v-9h19v10h6V63h8v-4h5v4h6v9h7V56h12v10h12v8h9V62h16v16h21v-9h9V55h10v13h9v-6h13v9h6V58h12v34H0Z"/>
      <path stroke="#ffdd9e" strokeWidth="2.5" strokeDasharray="2 4" d="M23 66h7m14 6h12m26 1h12m26 6h9m39-9h3"/>
      <path className="rail-lights" stroke="#ffdd9e" strokeWidth="2.5" strokeDasharray="2 4" d="M70 68h12m13-5h7m78 6h6m12-5h7"/>
    </svg>
  )
}
