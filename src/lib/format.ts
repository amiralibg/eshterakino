import { toLatinDigits } from '@doranjs/core'
export function formatNumber(value: number, persianDigits: boolean): string {
  const rounded = Math.round(value)
  if (persianDigits) return new Intl.NumberFormat('fa-IR').format(rounded)
  return new Intl.NumberFormat('en-US', { useGrouping: true }).format(rounded).replace(/,/g, '٬')
}

export function formatMoney(value: number, persianDigits: boolean): string {
  return new Intl.NumberFormat(persianDigits ? 'fa-IR' : 'en-US', {
    maximumFractionDigits: 2,
  }).format(value)
}

export function parseUserNumber(input: string): number {
  const cleaned = toLatinDigits(input)
    .replace(/٫/g, '.')
    .replace(/[^\d.]/g, '')
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : 0
}
