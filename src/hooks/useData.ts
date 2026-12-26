import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import type { PaymentRecord, Settings, Subscription } from '../lib/types'
import { daysUntil, isAutoRolledOver, trialDaysLeft, upcomingRenewal } from '../lib/renewal'

export interface EnrichedSubscription extends Subscription {
  renewal: ReturnType<typeof upcomingRenewal>
  daysLeft: number
  autoRolledOver: boolean
  trialDays: number | null
}

export function enrich(subs: Subscription[]): EnrichedSubscription[] {
  return subs
    .filter((s) => !s.deleted)
    .map((s) => {
      const renewal = upcomingRenewal(s)
      return {
        ...s,
        renewal,
        daysLeft: daysUntil(renewal),
        autoRolledOver: isAutoRolledOver(s),
        trialDays: trialDaysLeft(s),
      }
    })
    .sort((a, b) => a.renewal.epochMs - b.renewal.epochMs)
}

export function useSubscriptions() {
  const subs = useLiveQuery(() => db.subscriptions.toArray(), [], undefined)
  return subs === undefined ? undefined : enrich(subs)
}

export function useAllSubscriptions() {
  return useLiveQuery(() => db.subscriptions.toArray(), [], undefined)
}

export function usePayments(): PaymentRecord[] | undefined {
  const rows = useLiveQuery(() => db.payments.toArray(), [], undefined)
  return rows === undefined
    ? undefined
    : rows
        .filter((p) => !p.deleted)
        .sort((a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt))
}

export function useAllPayments(): PaymentRecord[] | undefined {
  return useLiveQuery(() => db.payments.toArray(), [], undefined)
}

export function useSettings(): Settings | undefined {
  const settings = useLiveQuery(() => db.settings.get('app'), [], undefined)
  return settings
}
