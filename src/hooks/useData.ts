import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import type { Settings, Subscription } from '../lib/types'
import { daysUntil, upcomingRenewal } from '../lib/renewal'

export interface EnrichedSubscription extends Subscription {
  id: number
  renewal: ReturnType<typeof upcomingRenewal>
  daysLeft: number
}

export function enrich(subs: Subscription[]): EnrichedSubscription[] {
  return subs
    .filter((s): s is Subscription & { id: number } => s.id != null)
    .map((s) => {
      const renewal = upcomingRenewal(s)
      return { ...s, renewal, daysLeft: daysUntil(renewal) }
    })
    .sort((a, b) => a.renewal.epochMs - b.renewal.epochMs)
}

export function useSubscriptions() {
  const subs = useLiveQuery(() => db.subscriptions.toArray(), [], undefined)
  return subs === undefined ? undefined : enrich(subs)
}

export function useSettings(): Settings | undefined {
  const settings = useLiveQuery(() => db.settings.get('app'), [], undefined)
  return settings
}
