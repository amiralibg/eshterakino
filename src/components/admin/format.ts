/**
 * Formatting and palette helpers shared by every admin chart.
 *
 * Split out of `charts.tsx` so that file exports components only — Vite's fast
 * refresh gives up on a module that mixes the two.
 */
import { DoranDate } from '@doranjs/core'

const fa = new Intl.NumberFormat('fa-IR')

export const num = (n: number) => fa.format(Math.round(n || 0))

/** categorical hues, assigned in this order and never cycled — see index.css */
export const SERIES = [
  'var(--color-chart-1)',
  'var(--color-chart-2)',
  'var(--color-chart-3)',
  'var(--color-chart-4)',
]

/** a 5th series is not a generated hue; it folds into the neutral "other" slot */
export const seriesColor = (i: number) => SERIES[i] ?? 'var(--color-chart-other)'

/** "2026-08-26" → "۴ شهریور" */
export function jalaliShort(day: string): string {
  try {
    return DoranDate.fromEpochMs(Date.parse(`${day}T12:00:00Z`)).format('D MMMM')
  } catch {
    return day
  }
}
