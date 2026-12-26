import Dexie, { type Table } from 'dexie'
import { DoranDate } from '@doranjs/core'
import {
  conversionRateFor,
  nextAfterPayment,
  paymentIdempotencyKey,
  upcomingRenewal,
  type Rates,
} from './renewal'
import { DEFAULT_SETTINGS, type PaymentRecord, type Settings, type Subscription } from './types'

class AppDB extends Dexie {
  subscriptions!: Table<Subscription, number>
  payments!: Table<PaymentRecord, number>
  settings!: Table<Settings, string>

  constructor() {
    super('eshterakino')
    this.version(1).stores({
      subscriptions: '++id',
      settings: 'key',
    })
    this.version(2).stores({
      subscriptions: '++id, uid',
      payments: '++id, &uid, idempotencyKey, subscriptionUid, paidAt',
      settings: 'key',
    })
  }
}

export const db = new AppDB()

/** assign sync identity to legacy records that predate sync */
export async function migrateSubscriptions(): Promise<void> {
  const legacy = await db.subscriptions.filter((s) => !s.uid).toArray()
  if (legacy.length === 0) return
  await db.subscriptions.bulkPut(
    legacy.map((s) => ({ ...s, uid: crypto.randomUUID(), updatedAt: Date.now() })),
  )
}

export async function ensureSettings(): Promise<void> {
  const existing = await db.settings.get('app')
  if (!existing) await db.settings.put(DEFAULT_SETTINGS)
  else if (existing.syncServer === undefined)
    await db.settings.put({ ...DEFAULT_SETTINGS, ...existing })
}

export async function saveSubscription(sub: Subscription): Promise<number> {
  // callers may pass enriched records (renewal/daysLeft/autoRolledOver are derived, never stored)
  const {
    renewal: _r,
    daysLeft: _d,
    autoRolledOver: _a,
    trialDays: _t,
    ...base
  } = sub as Subscription & Record<string, unknown>
  const record: Subscription = {
    ...(base as Subscription),
    uid: base.uid ?? crypto.randomUUID(),
    updatedAt: Date.now(),
  }
  if (record.id != null) {
    await db.subscriptions.put(record)
    return record.id
  }
  return db.subscriptions.add(record)
}

/** tombstone instead of hard delete, so sync can propagate the removal */
export async function deleteSubscription(sub: Subscription): Promise<void> {
  if (sub.id == null) return
  await saveSubscription({ ...sub, deleted: true })
}

export interface MarkPaidResult {
  subscription: Subscription
  payment: PaymentRecord
}

/**
 * Atomically record a confirmed payment and advance the subscription's next renewal date.
 * Guards against stale taps and duplicate charges for the same scheduled renewal date.
 */
export async function markRenewalPaid(
  sub: Subscription,
  rates?: Rates,
  now = DoranDate.now(),
): Promise<MarkPaidResult | null> {
  if (sub.id == null) return null
  const id = sub.id
  return db.transaction('rw', db.subscriptions, db.payments, async () => {
    const current = await db.subscriptions.get(id)
    if (
      !current ||
      current.deleted ||
      current.uid !== sub.uid ||
      current.updatedAt !== sub.updatedAt
    ) {
      return null
    }

    const scheduled = upcomingRenewal(current, now)
    const scheduledIso = new Date(scheduled.epochMs).toISOString()
    const nextDate = nextAfterPayment(current, now)
    const idempotencyKey = paymentIdempotencyKey(current.uid, scheduled)

    // Never double-count an already-confirmed payment for this scheduled renewal
    const existing = await db.payments
      .where('idempotencyKey')
      .equals(idempotencyKey)
      .filter((p) => !p.deleted)
      .first()
    if (existing) return null

    const stamp = Math.max(Date.now(), current.updatedAt + 1)
    const rate = conversionRateFor(current.currency, rates)
    const tomanAmount = rate != null ? Math.round(current.amount * rate) : undefined

    const payment: PaymentRecord = {
      uid: crypto.randomUUID(),
      idempotencyKey,
      subscriptionUid: current.uid,
      subscriptionName: current.name,
      scheduledDate: scheduledIso,
      paidAt: new Date(now.epochMs).toISOString(),
      previousRenewalDate: current.nextRenewalDate,
      nextRenewalDate: nextDate,
      amount: current.amount,
      currency: current.currency,
      conversionRate: rate,
      tomanAmount,
      updatedAt: stamp,
    }

    const updatedSub: Subscription = {
      ...current,
      nextRenewalDate: nextDate,
      // If a trial ended and the user confirmed payment, clear the trial marker
      trial: undefined,
      updatedAt: stamp,
    }

    const paymentId = await db.payments.add(payment)
    await db.subscriptions.put(updatedSub)
    return { subscription: updatedSub, payment: { ...payment, id: paymentId } }
  })
}

/**
 * Atomically undo a confirmed payment: tombstones the payment record (so sync propagates
 * the undo) and rolls the subscription date back if it has not been overwritten since.
 */
export async function undoPayment(paymentUid: string): Promise<{
  payment: PaymentRecord
  subscriptionRestored: boolean
} | null> {
  return db.transaction('rw', db.subscriptions, db.payments, async () => {
    const payment = await db.payments.where('uid').equals(paymentUid).first()
    if (!payment || payment.deleted || payment.id == null) return null

    const stamp = Math.max(Date.now(), payment.updatedAt + 1)
    const tombstoned: PaymentRecord = {
      ...payment,
      deleted: true,
      updatedAt: stamp,
    }
    await db.payments.put(tombstoned)

    const sub = await db.subscriptions.where('uid').equals(payment.subscriptionUid).first()
    let subscriptionRestored = false
    if (sub && !sub.deleted && sub.id != null && sub.nextRenewalDate === payment.nextRenewalDate) {
      await db.subscriptions.put({
        ...sub,
        nextRenewalDate: payment.previousRenewalDate,
        updatedAt: Math.max(stamp, sub.updatedAt + 1),
      })
      subscriptionRestored = true
    }

    return { payment: tombstoned, subscriptionRestored }
  })
}

/** Only advance or undo the date if the same version is still on this device. */
export async function changeRenewalDate(sub: Subscription, date: string) {
  if (sub.id == null) return
  const id = sub.id
  return db.transaction('rw', db.subscriptions, async () => {
    const current = await db.subscriptions.get(id)
    if (
      !current ||
      current.deleted ||
      current.uid !== sub.uid ||
      current.updatedAt !== sub.updatedAt
    )
      return
    const next = {
      ...current,
      nextRenewalDate: date,
      updatedAt: Math.max(Date.now(), current.updatedAt + 1),
    }
    await db.subscriptions.put(next)
    return next
  })
}
