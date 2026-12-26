import { db } from './db'
import { apiCall, applyMergedState, deviceLabel, stripLocalIds, stripPaymentLocalIds } from './sync'
import type { PaymentRecord, Settings, Subscription } from './types'

export interface AuthProviders {
  email: boolean
  emailDelivery: 'smtp' | 'resend' | 'webhook' | 'preview'
  google: boolean
}

export interface AuthUser {
  id: string
  email: string
  name?: string | null
}

export interface CloudSpaceSummary {
  key: string
  subCount: number
  paymentCount: number
  lastBackupAt?: number | null
  hasTelegram?: boolean
}

export interface AuthMeResponse {
  authenticated: boolean
  user?: AuthUser
  space?: CloudSpaceSummary | null
}

export interface MergeConflict {
  uid: string
  local: Subscription
  cloud: Subscription
}

export interface AttachPreviewResponse {
  targetSpaceKey: string | null
  willCreateSpace: boolean
  localOnlySubs: Subscription[]
  cloudOnlySubs: Subscription[]
  conflicts: MergeConflict[]
  localOnlyPaymentsCount: number
  cloudOnlyPaymentsCount: number
  totalSubsAfterMerge: number
  totalPaymentsAfterMerge: number
}

export async function getAuthProviders(syncServer: string): Promise<AuthProviders> {
  return apiCall<AuthProviders>(syncServer, '/api/auth/providers', undefined)
}

export async function getAuthMe(syncServer: string): Promise<AuthMeResponse> {
  return apiCall<AuthMeResponse>(syncServer, '/api/auth/me', undefined)
}

export async function requestEmailCode(
  syncServer: string,
  email: string,
): Promise<{ ok: true; delivery: string; expiresInSec: number; devCode?: string }> {
  return apiCall(syncServer, '/api/auth/email/request', undefined, {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

export async function verifyEmailCode(
  syncServer: string,
  email: string,
  code: string,
): Promise<{ user: AuthUser; space: CloudSpaceSummary | null }> {
  const res = await apiCall<{ user: AuthUser; space: CloudSpaceSummary | null }>(
    syncServer,
    '/api/auth/email/verify',
    undefined,
    {
      method: 'POST',
      body: JSON.stringify({ email, code, deviceLabel: deviceLabel() }),
    },
  )
  await db.settings.update('app', {
    accountEmail: res.user.email,
    accountName: res.user.name ?? undefined,
  })
  return res
}

export function googleStartUrl(syncServer: string): string {
  return `${syncServer}/api/auth/google/start`
}

export async function previewAccountAttach(
  settings: Settings,
  existingSyncKey?: string,
): Promise<AttachPreviewResponse> {
  const [localSubs, localPayments] = await Promise.all([
    db.subscriptions.toArray(),
    db.payments.toArray(),
  ])
  return apiCall<AttachPreviewResponse>(
    settings.syncServer,
    '/api/account/attach-preview',
    undefined,
    {
      method: 'POST',
      body: JSON.stringify({
        subscriptions: stripLocalIds(localSubs),
        payments: stripPaymentLocalIds(localPayments),
        existingSyncKey: existingSyncKey?.trim() || settings.syncKey || undefined,
        existingDeviceToken: settings.deviceToken || undefined,
      }),
    },
  )
}

export async function commitAccountAttach(
  settings: Settings,
  resolutions: Record<string, 'local' | 'cloud'>,
  existingSyncKey?: string,
): Promise<{ syncKey: string; lastBackupAt?: string }> {
  const [localSubs, localPayments] = await Promise.all([
    db.subscriptions.toArray(),
    db.payments.toArray(),
  ])
  const res = await apiCall<{
    syncKey: string
    deviceToken: string
    subscriptions: Subscription[]
    payments: PaymentRecord[]
    lastBackupAt?: number | null
    telegramChatId?: string | null
    telegramAvailable?: boolean
    remindersPaused?: boolean
  }>(settings.syncServer, '/api/account/attach-commit', undefined, {
    method: 'POST',
    body: JSON.stringify({
      subscriptions: stripLocalIds(localSubs),
      payments: stripPaymentLocalIds(localPayments),
      resolutions,
      existingSyncKey: existingSyncKey?.trim() || settings.syncKey || undefined,
      existingDeviceToken: settings.deviceToken || undefined,
      deviceLabel: deviceLabel(),
    }),
  })

  const lastBackupIso = res.lastBackupAt ? new Date(res.lastBackupAt).toISOString() : undefined
  await applyMergedState(res.subscriptions, res.payments ?? [], {
    syncKey: res.syncKey,
    deviceToken: res.deviceToken,
    lastBackupAt: lastBackupIso,
    telegramChatId: res.telegramChatId ?? undefined,
    telegramAvailable: res.telegramAvailable,
    remindersPaused: res.remindersPaused,
    onboardingDone: true,
  })
  return { syncKey: res.syncKey, lastBackupAt: lastBackupIso }
}

/** Sign out without touching any local subscriptions or payment history. */
export async function logoutAccount(syncServer: string): Promise<void> {
  try {
    await apiCall(syncServer, '/api/auth/logout', undefined, { method: 'POST' })
  } finally {
    await db.settings.update('app', {
      accountEmail: undefined,
      accountName: undefined,
    })
  }
}

export async function deleteAccount(
  syncServer: string,
  deleteCloudData: boolean,
): Promise<void> {
  await apiCall(syncServer, '/api/auth/account', undefined, {
    method: 'DELETE',
    body: JSON.stringify({ deleteCloudData }),
  })
  await db.settings.update('app', {
    accountEmail: undefined,
    accountName: undefined,
    ...(deleteCloudData
      ? {
          syncKey: undefined,
          deviceToken: undefined,
          telegramChatId: undefined,
          shareUrl: undefined,
          lastBackupAt: undefined,
        }
      : {}),
  })
}
