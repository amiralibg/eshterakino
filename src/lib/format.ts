import { toLatinDigits } from '@doranjs/core'
export function formatNumber(value: number, persianDigits: boolean): string {
  const rounded = Math.round(value)
  if (persianDigits) return new Intl.NumberFormat('fa-IR').format(rounded)
  return new Intl.NumberFormat('en-US', { useGrouping: true }).format(rounded).replace(/,/g, '٬')
}

export function formatMoney(value: number, persianDigits: boolean): string {
  return formatNumber(value, persianDigits)
}

export function parseUserNumber(input: string): number {
  const cleaned = toLatinDigits(input).replace(/[^\d.]/g, '')
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : 0
}
