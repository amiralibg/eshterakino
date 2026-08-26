const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'

/** pull every readable time out of whatever the user typed.
    "۹, 21:5/۷:۳۰ dddd" → ["07:30", "09:00", "21:05"] — junk is ignored. */
export function parseTimes(raw: string): string[] {
  const norm = raw.replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
  const out = new Set<string>()
  for (const m of norm.matchAll(/(\d{1,2})(?:[:.](\d{1,2}))?/g)) {
    const h = Number(m[1])
    const min = m[2] === undefined ? 0 : Number(m[2])
    if (h > 23 || min > 59) continue
    out.add(`${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`)
  }
  return [...out].sort()
}
