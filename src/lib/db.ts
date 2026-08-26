import Dexie, { type Table } from 'dexie'
import { DEFAULT_SETTINGS, type Settings, type Subscription } from './types'

class AppDB extends Dexie {
  subscriptions!: Table<Subscription, number>
  settings!: Table<Settings, string>

  constructor() {
    super('eshtrak-yar')
    this.version(1).stores({
      subscriptions: '++id',
      settings: 'key',
    })
  }
}

export const db = new AppDB()

export async function ensureSettings(): Promise<void> {
  const existing = await db.settings.get('app')
  if (!existing) await db.settings.put(DEFAULT_SETTINGS)
}

export async function saveSubscription(sub: Subscription): Promise<number> {
  if (sub.id != null) {
    await db.subscriptions.put(sub)
    return sub.id
  }
  return db.subscriptions.add({ ...sub, id: undefined })
}

export async function deleteSubscription(id: number): Promise<void> {
  await db.subscriptions.delete(id)
}
