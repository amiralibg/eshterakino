import { track } from './analytics'
import { db } from './db'
import type { Settings, Subscription } from './types'

export const DEFAULT_SYNC_SERVER = import.meta.env.VITE_SYNC_URL ?? 'http://localhost:8000'

let lastSyncAt: string | null = null
let syncing = false

export function getLastSyncAt(): string | null {
  return lastSyncAt
}

function stripLocalIds(subs: Subscription[]): Subscription[] {
  return subs.map(({ id: _id, ...rest }) => {
    const extra = rest as Record<string, unknown>
    delete extra.renewal
    delete extra.daysLeft
    return rest
  })
}

async function call(
  base: string,
  path: string,
  token: string | undefined,
  init?: RequestInit,
): Promise<unknown> {
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  })
  if (!res.ok) throw new Error(`${path} → ${res.status}`)
  return res.json()
}

export async function createSpace(settings: Settings): Promise<void> {
  const data = (await call(settings.syncServer, '/api/spaces', undefined, {
    method: 'POST',
  })) as { key: string; deviceToken: string }
  await db.settings.put({
    ...settings,
    syncKey: data.key,
    deviceToken: data.deviceToken,
    shareUrl: undefined,
  })
  track('sync_enable', { how: 'create' })
  await syncNow({ ...settings, syncKey: data.key, deviceToken: data.deviceToken })
}

export async function joinSpace(settings: Settings, key: string): Promise<void> {
  const data = (await call(settings.syncServer, '/api/devices', undefined, {
    method: 'POST',
    body: JSON.stringify({ key: key.trim() }),
  })) as { deviceToken: string }
  await db.settings.put({
    ...settings,
    syncKey: key.trim().toLowerCase(),
    deviceToken: data.deviceToken,
    shareUrl: undefined,
  })
  track('sync_enable', { how: 'join' })
  await syncNow({ ...settings, syncKey: key.trim().toLowerCase(), deviceToken: data.deviceToken })
}

/**
 * Push the full local state, get the merged truth back, replace local state.
 * The server merges by uid with last-write-wins, so conflicts resolve themselves.
 */
export async function syncNow(settings: Settings): Promise<'ok' | 'fail'> {
  if (!settings.deviceToken || syncing) return 'fail'
  syncing = true
  try {
    const local = await db.subscriptions.toArray()
    // only send chat settings this device actually knows about, so a fresh
    // device joining a space can't wipe values it never had
    const chat = {
      ...(settings.telegramChatId !== undefined
        ? { telegramChatId: settings.telegramChatId }
        : {}),
      ...(settings.reminderTimes !== undefined ? { reminderTimes: settings.reminderTimes } : {}),
    }
    const data = (await call(settings.syncServer, '/api/subscriptions', settings.deviceToken, {
      method: 'PUT',
      body: JSON.stringify({ subscriptions: stripLocalIds(local), ...chat }),
    })) as {
      subscriptions: Subscription[]
      telegramChatId?: string | null
      reminderTimes?: string
    }

    const localByUid = new Map(local.map((s) => [s.uid, s]))
    const merged = data.subscriptions.map((s) => {
      const own = localByUid.get(s.uid)
      return own ? { ...s, id: own.id } : s
    })
    await db.transaction('rw', db.subscriptions, async () => {
      await db.subscriptions.clear()
      await db.subscriptions.bulkPut(merged)
    })
    // adopt the space's chat settings so all devices stay consistent
    await db.settings.put({
      ...settings,
      telegramChatId: data.telegramChatId ?? undefined,
      reminderTimes: data.reminderTimes,
    })

    lastSyncAt = new Date().toISOString()
    return 'ok'
  } catch {
    track('sync_fail')
    return 'fail'
  } finally {
    syncing = false
  }
}

export async function createShare(settings: Settings): Promise<string> {
  const data = (await call(settings.syncServer, '/api/share', settings.deviceToken, {
    method: 'POST',
  })) as { url: string }
  await db.settings.put({ ...settings, shareUrl: data.url })
  track('share_create')
  return data.url
}

export async function removeShare(settings: Settings): Promise<void> {
  await call(settings.syncServer, '/api/share', settings.deviceToken, { method: 'DELETE' })
  await db.settings.put({ ...settings, shareUrl: undefined })
  track('share_revoke')
}
