/** Geometry and dates behind the night-sky visuals. Pure, so it can be tested without a DOM. */

/** Days before a renewal at which the moon is still completely dark. */
export const MOON_DAYS = 30

/** How full the countdown moon is: 0 a month away, 1 on the day itself. */
export function moonFullness(daysLeft: number): number {
  return 1 - Math.min(MOON_DAYS, Math.max(0, daysLeft)) / MOON_DAYS
}

/** SVG path of the lit part of a moon of radius `r` centred on (c, c). */
export function moonPath(fullness: number, c: number, r: number): string {
  const f = Math.min(1, Math.max(0, fullness))
  const terminator = r * Math.abs(1 - 2 * f)
  return `M${c} ${c - r}A${r} ${r} 0 0 1 ${c} ${c + r}A${terminator.toFixed(2)} ${r} 0 0 ${f > 0.5 ? 1 : 0} ${c} ${c - r}Z`
}

export interface SkyPoint {
  /** px from the today edge */
  x: number
  /** px from the top */
  y: number
}

/**
 * Place charges in the sky. Distance from the today edge is the date and height is the price.
 * Charges that would sit on top of each other move vertically, never along the date axis.
 */
export function layoutSky(
  items: { daysLeft: number; toman: number }[],
  { width, height, size, span = 30 }: { width: number; height: number; size: number; span?: number },
): SkyPoint[] {
  const pad = size / 2 + 2
  const prices = items.map((i) => Math.sqrt(Math.max(0, i.toman)))
  const low = Math.min(...prices)
  const range = Math.max(...prices) - low
  const top = pad
  const bottom = Math.max(top, height - pad)
  const placed: SkyPoint[] = []
  items.forEach((item, i) => {
    const x = pad + (Math.min(span - 1, Math.max(0, item.daysLeft)) / (span - 1)) * (width - pad * 2)
    const ideal = range ? bottom - ((prices[i] - low) / range) * (bottom - top) : (top + bottom) / 2
    const free = (y: number) => placed.every((p) => Math.hypot(p.x - x, p.y - y) >= size + 3)
    let y = ideal
    for (let step = 0; step <= bottom - top; step++) {
      const options = [ideal - step, ideal + step].filter((v) => v >= top && v <= bottom)
      const found = options.find(free)
      if (found !== undefined) {
        y = found
        break
      }
    }
    placed.push({ x, y })
  })
  return placed
}

export type Festival = 'yalda' | 'nowruz'

/** Nights the sky dresses up for, by Jalali date. */
export function festivalOn({ month, day }: { month: number; day: number }): Festival | null {
  if (month === 9 && day === 30) return 'yalda'
  if ((month === 12 && day >= 29) || (month === 1 && day <= 13)) return 'nowruz'
  return null
}
