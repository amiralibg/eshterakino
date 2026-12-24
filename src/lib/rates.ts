import type { Settings } from './types'
import { track } from './analytics'
import { db } from './db'

interface NerkhResponse {
  data?: {
    prices?: Record<string, { current?: string } | undefined>
  }
}

/** Live rates via a same-origin proxy (dev server / host rewrite) — nerkh.io sends no CORS header. */
export async function fetchLiveRates(): Promise<{ usd: number; eur: number } | null> {
  try {
    const res = await fetch('/api/nerkh/prices?type=CURRENCY')
    if (!res.ok) return null
    const json = (await res.json()) as NerkhResponse
    const usd = Number(json.data?.prices?.USD?.current)
    const eur = Number(json.data?.prices?.EUR?.current)
    if (!Number.isFinite(usd) || usd <= 0 || !Number.isFinite(eur) || eur <= 0) return null
    return { usd, eur }
  } catch {
    return null
  }
}

/** Fetch live rates and write them into settings. Returns false on failure. */
export async function syncLiveRates(settings: Settings): Promise<boolean> {
  const rates = await fetchLiveRates()
  if (!rates) {
    track('rates_live_fail')
    return false
  }
  await db.settings.update(settings.key, {
    usdRate: rates.usd,
    eurRate: rates.eur,
    ratesUpdatedAt: new Date().toISOString(),
  })
  track('rates_live_ok')
  return true
}
