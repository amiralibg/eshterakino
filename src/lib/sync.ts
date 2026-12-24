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

interface AlertStatus {
  telegramChatId?: string | null
  telegramAvailable?: boolean
  remindersPaused?: boolean
}

export async function requestTelegramLink(settings: Settings) {
  const { code } = (await call(settings.syncServer, '/api/telegram/link', settings.deviceToken, {
    method: 'POST',
  })) as { code: string }
  const url = new URL(import.meta.env.VITE_BOT_URL ?? 'https://t.me/eshterakino_bot')
  url.searchParams.set('start', code)
  return url.href
}

export async function refreshTelegram(settings: Settings) {
  const status = (await call(
    settings.syncServer,
    '/api/telegram/status',
    settings.deviceToken,
  )) as AlertStatus
  await db.transaction('rw', db.settings, async () => {
    if ((await db.settings.get('app'))?.deviceToken === settings.deviceToken)
      await db.settings.update('app', {
        telegramChatId: status.telegramChatId ?? undefined,
        telegramAvailable: status.telegramAvailable,
        remindersPaused: status.remindersPaused,
      })
  })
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
export async function syncNow(
  settings: Settings,
  action?: 'times' | 'unlink',
): Promise<'ok' | 'fail'> {
  if (!settings.deviceToken || syncing) return 'fail'
  syncing = true
  try {
    const local = await db.subscriptions.toArray()
    // Background pulls must never restore a previous chat after another device unlinks it.
    const chat =
      action === 'unlink'
        ? { telegramChatId: '' }
        : action === 'times'
          ? {
              reminderTimes: settings.reminderTimes ?? '09:00',
            }
          : {}
    const data = (await call(settings.syncServer, '/api/subscriptions', settings.deviceToken, {
      method: 'PUT',
      body: JSON.stringify({ subscriptions: stripLocalIds(local), ...chat }),
    })) as AlertStatus & {
      subscriptions: Subscription[]
      reminderTimes?: string
    }

    // A user may mark a renewal paid or undo while the request is in flight.
    await db.transaction('rw', db.subscriptions, db.settings, async () => {
      if ((await db.settings.get('app'))?.deviceToken !== settings.deviceToken) return
      const current = new Map((await db.subscriptions.toArray()).map((s) => [s.uid, s]))
      const updates = data.subscriptions.flatMap((s) => {
        const own = current.get(s.uid)
        if (own && own.updatedAt >= s.updatedAt) return []
        return [{ ...s, id: own?.id }]
      })
      if (updates.length) await db.subscriptions.bulkPut(updates)
      await db.settings.update('app', {
        telegramChatId: data.telegramChatId ?? undefined,
        telegramAvailable: data.telegramAvailable,
        remindersPaused: data.remindersPaused,
        reminderTimes: data.reminderTimes,
      })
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
