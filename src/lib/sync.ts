import { track } from './analytics'
import { db } from './db'
import type { PaymentRecord, Settings, Subscription } from './types'

export const DEFAULT_SYNC_SERVER =
  import.meta.env.VITE_SYNC_URL ?? (import.meta.env.DEV ? '' : 'http://localhost:8000')

let lastSyncAt: string | null = null
let syncing = false

export function getLastSyncAt(): string | null {
  return lastSyncAt
}

export function deviceLabel(): string {
  const ua = navigator.userAgent
  const os = /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac/.test(ua)
        ? 'macOS'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'دستگاه'
  const browser = /Edg/.test(ua)
    ? 'Edge'
    : /Chrome/.test(ua)
      ? 'Chrome'
      : /Firefox/.test(ua)
        ? 'Firefox'
        : /Safari/.test(ua)
          ? 'Safari'
          : 'مرورگر'
  return `${browser} · ${os}`
}

export function stripLocalIds(subs: Subscription[]): Omit<Subscription, 'id'>[] {
  return subs.map(({ id: _id, ...rest }) => {
    const extra = rest as Record<string, unknown>
    delete extra.renewal
    delete extra.daysLeft
    delete extra.autoRolledOver
    delete extra.trialDays
    return rest
  })
}

export function stripPaymentLocalIds(payments: PaymentRecord[]): Omit<PaymentRecord, 'id'>[] {
  return payments.map(({ id: _id, ...rest }) => rest)
}

export async function apiCall<T = unknown>(
  base: string,
  path: string,
  token: string | undefined,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  })
  if (!res.ok) {
    let msg = `${path} → ${res.status}`
    try {
      const body = (await res.json()) as { error?: string }
      if (body?.error) msg = body.error
    } catch {
      /* ignore non-JSON error */
    }
    throw new Error(msg)
  }
  return res.json() as Promise<T>
}

interface AlertStatus {
  telegramChatId?: string | null
  telegramAvailable?: boolean
  telegramBotUrl?: string
  remindersPaused?: boolean
}

export interface BackupSummary {
  id: string
  version: number
  reason: string
  subCount: number
  paymentCount: number
  createdAt: number
}

export interface BackupPreview {
  backup: BackupSummary
  diff: {
    restoredSubs: number
    addedSubs: number
    removedSubs: number
    changedSubs: number
    currentSubCount: number
    snapshotSubCount: number
    currentPaymentCount: number
    snapshotPaymentCount: number
  }
  sampleNames: string[]
}

export interface DeviceInfo {
  id: string
  label: string | null
  createdAt: number
  lastSeenAt: number | null
  current: boolean
}

export function telegramAvailability(server: string, signal: AbortSignal) {
  return apiCall<{ available: boolean; botUrl?: string }>(
    server,
    '/api/telegram/availability',
    undefined,
    { signal },
  )
}

export async function requestTelegramLink(settings: Settings) {
  const { code, botUrl } = await apiCall<{ code: string; botUrl?: string }>(
    settings.syncServer,
    '/api/telegram/link',
    settings.deviceToken,
    { method: 'POST' },
  )
  const url = new URL(botUrl ?? import.meta.env.VITE_BOT_URL ?? 'https://t.me/eshterakino_bot')
  url.searchParams.set('start', code)
  return url.href
}

export async function refreshTelegram(settings: Settings) {
  const status = await apiCall<AlertStatus>(
    settings.syncServer,
    '/api/telegram/status',
    settings.deviceToken,
  )
  await db.transaction('rw', db.settings, async () => {
    if ((await db.settings.get('app'))?.deviceToken === settings.deviceToken)
      await db.settings.update('app', {
        telegramChatId: status.telegramChatId ?? undefined,
        telegramAvailable: status.telegramAvailable,
        telegramBotUrl: status.telegramBotUrl,
        remindersPaused: status.remindersPaused,
      })
  })
}

export async function createSpace(settings: Settings): Promise<void> {
  const data = await apiCall<{ key: string; deviceToken: string }>(
    settings.syncServer,
    '/api/spaces',
    undefined,
    {
      method: 'POST',
      body: JSON.stringify({ deviceLabel: deviceLabel() }),
    },
  )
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
  const data = await apiCall<{ deviceToken: string }>(
    settings.syncServer,
    '/api/devices',
    undefined,
    {
      method: 'POST',
      body: JSON.stringify({ key: key.trim(), deviceLabel: deviceLabel() }),
    },
  )
  await db.settings.put({
    ...settings,
    syncKey: key.trim().toLowerCase(),
    deviceToken: data.deviceToken,
    shareUrl: undefined,
  })
  track('sync_enable', { how: 'join' })
  await syncNow({ ...settings, syncKey: key.trim().toLowerCase(), deviceToken: data.deviceToken })
}

export async function applyMergedState(
  subs: Subscription[],
  payments: PaymentRecord[],
  settingsPatch: Partial<Settings>,
  expectedDeviceToken?: string,
): Promise<void> {
  await db.transaction('rw', db.subscriptions, db.payments, db.settings, async () => {
    const existingSettings = await db.settings.get('app')
    if (expectedDeviceToken && existingSettings?.deviceToken !== expectedDeviceToken) return

    const currentSubs = new Map((await db.subscriptions.toArray()).map((s) => [s.uid, s]))
    const subUpdates = subs.flatMap((s) => {
      const own = currentSubs.get(s.uid)
      if (own && own.updatedAt >= s.updatedAt) return []
      return [{ ...s, id: own?.id }]
    })
    if (subUpdates.length) await db.subscriptions.bulkPut(subUpdates)

    const currentPayments = new Map((await db.payments.toArray()).map((p) => [p.uid, p]))
    const payUpdates = payments.flatMap((p) => {
      const own = currentPayments.get(p.uid)
      if (own && own.updatedAt >= p.updatedAt) return []
      return [{ ...p, id: own?.id }]
    })
    if (payUpdates.length) await db.payments.bulkPut(payUpdates)

    await db.settings.update('app', settingsPatch)
  })
}

/**
 * Push the full local state (subscriptions + payments), get the merged truth back,
 * and apply any newer remote records locally.
 */
export async function syncNow(
  settings: Settings,
  action?: 'times' | 'unlink',
): Promise<'ok' | 'fail'> {
  if (!settings.deviceToken || syncing) return 'fail'
  syncing = true
  try {
    const [localSubs, localPayments] = await Promise.all([
      db.subscriptions.toArray(),
      db.payments.toArray(),
    ])
    const chat =
      action === 'unlink'
        ? { telegramChatId: '' }
        : action === 'times'
          ? { reminderTimes: settings.reminderTimes ?? '09:00' }
          : {}
    const data = await apiCall<
      AlertStatus & {
        subscriptions: Subscription[]
        payments?: PaymentRecord[]
        reminderTimes?: string
        lastBackupAt?: number | null
      }
    >(settings.syncServer, '/api/subscriptions', settings.deviceToken, {
      method: 'PUT',
      body: JSON.stringify({
        subscriptions: stripLocalIds(localSubs),
        payments: stripPaymentLocalIds(localPayments),
        ...chat,
      }),
    })

    await applyMergedState(
      data.subscriptions,
      data.payments ?? [],
      {
        telegramChatId: data.telegramChatId ?? undefined,
        telegramAvailable: data.telegramAvailable,
        telegramBotUrl: data.telegramBotUrl,
        remindersPaused: data.remindersPaused,
        reminderTimes: data.reminderTimes,
        lastBackupAt: data.lastBackupAt ? new Date(data.lastBackupAt).toISOString() : settings.lastBackupAt,
      },
      settings.deviceToken,
    )

    lastSyncAt = new Date().toISOString()
    return 'ok'
  } catch {
    track('sync_fail')
    return 'fail'
  } finally {
    syncing = false
  }
}

export async function listBackups(settings: Settings): Promise<{
  backups: BackupSummary[]
  lastBackupAt: number | null
}> {
  return apiCall(settings.syncServer, '/api/backups', settings.deviceToken)
}

export async function createManualBackup(settings: Settings): Promise<{
  backup: BackupSummary
  lastBackupAt: number
}> {
  const res = await apiCall<{ backup: BackupSummary; lastBackupAt: number }>(
    settings.syncServer,
    '/api/backups',
    settings.deviceToken,
    { method: 'POST' },
  )
  await db.settings.update('app', {
    lastBackupAt: new Date(res.lastBackupAt).toISOString(),
  })
  return res
}

export async function previewBackupRestore(settings: Settings, backupId: string): Promise<BackupPreview> {
  return apiCall(settings.syncServer, `/api/backups/${encodeURIComponent(backupId)}/preview`, settings.deviceToken)
}

export async function restoreBackup(settings: Settings, backupId: string): Promise<{ restoredVersion: number }> {
  const res = await apiCall<{
    subscriptions: Subscription[]
    payments: PaymentRecord[]
    lastBackupAt: number
    restoredVersion: number
  }>(settings.syncServer, `/api/backups/${encodeURIComponent(backupId)}/restore`, settings.deviceToken, {
    method: 'POST',
  })

  await applyMergedState(
    res.subscriptions,
    res.payments ?? [],
    {
      lastBackupAt: new Date(res.lastBackupAt).toISOString(),
    },
    settings.deviceToken,
  )
  return { restoredVersion: res.restoredVersion }
}

export async function listDevices(settings: Settings): Promise<DeviceInfo[]> {
  const res = await apiCall<{ devices: DeviceInfo[] }>(
    settings.syncServer,
    '/api/devices',
    settings.deviceToken,
  )
  return res.devices
}

export async function revokeDevice(settings: Settings, deviceId: string): Promise<void> {
  await apiCall(
    settings.syncServer,
    `/api/devices/${encodeURIComponent(deviceId)}`,
    settings.deviceToken,
    { method: 'DELETE' },
  )
}

export async function createShare(settings: Settings): Promise<string> {
  const data = await apiCall<{ url: string }>(
    settings.syncServer,
    '/api/share',
    settings.deviceToken,
    { method: 'POST' },
  )
  await db.settings.put({ ...settings, shareUrl: data.url })
  track('share_create')
  return data.url
}

export async function removeShare(settings: Settings): Promise<void> {
  await apiCall(settings.syncServer, '/api/share', settings.deviceToken, { method: 'DELETE' })
  await db.settings.put({ ...settings, shareUrl: undefined })
  track('share_revoke')
}
