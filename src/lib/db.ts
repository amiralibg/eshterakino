import Dexie, { type Table } from 'dexie'
import { DEFAULT_SETTINGS, type Settings, type Subscription } from './types'

class AppDB extends Dexie {
  subscriptions!: Table<Subscription, number>
  settings!: Table<Settings, string>

  constructor() {
    super('eshterakino')
    this.version(1).stores({
      subscriptions: '++id',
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
  else if (!existing.syncServer) await db.settings.put({ ...DEFAULT_SETTINGS, ...existing })
}

export async function saveSubscription(sub: Subscription): Promise<number> {
  // callers may pass enriched records (renewal/daysLeft are derived, never stored)
  const { renewal: _r, daysLeft: _d, ...base } = sub as Subscription & Record<string, unknown>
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
