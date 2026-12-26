import { analyticsEnabled, setAnalyticsEnabled, track } from './analytics'
import { db } from './db'
import { buildJsonExport, previewJsonImport } from './export'
import { packParcel, unpackParcel, type MoveParcel } from './moveLink'
import { apiCall, applyMergedState, deviceLabel, syncNow } from './sync'
import type { PaymentRecord, Settings, Subscription } from './types'

/**
 * Moving house. The browser keeps lists per address, so when the site moves the
 * old address has to hand each list to the new one. Everything here is off until
 * VITE_MOVE_TO is set at build time. The same build runs at both addresses.
 */
const originOf = (value: unknown) =>
  typeof value === 'string' && URL.canParse(value) ? new URL(value).origin : ''

export const MOVE_TO = originOf(import.meta.env.VITE_MOVE_TO)
export const MOVE_FROM = originOf(import.meta.env.VITE_MOVE_FROM)
const on = Boolean(MOVE_TO && MOVE_FROM && MOVE_TO !== MOVE_FROM)
export const isOldAddress = on && window.location.origin === MOVE_FROM
export const isNewAddress = on && window.location.origin === MOVE_TO
export const newHost = MOVE_TO && new URL(MOVE_TO).host

/** The new address sent them back here to fetch their list. */
const askedToMove = isOldAddress && new URLSearchParams(window.location.search).has('move')

export interface Incoming {
  text: string
  /** the browser itself says this navigation came from the old address */
  trusted: boolean
}

/** Read once at boot and wiped from the address bar, so the list is not left in history. */
export const incoming: Incoming | undefined = takeIncoming()

function takeIncoming(): Incoming | undefined {
  if (!isNewAddress || window.location.pathname !== '/move') return
  const text = window.location.hash.slice(1)
  window.history.replaceState({}, '', '/')
  return { text, trusted: originOf(document.referrer) === MOVE_FROM }
}

const isMovable = (subs: Subscription[], payments: PaymentRecord[], settings: Settings) =>
  Boolean(settings.deviceToken) || subs.some((s) => !s.deleted) || payments.some((p) => !p.deleted)

const LATER = 'eshterakino:move-later'
/** Closing the dialog keeps it closed for this visit. The banner stays. */
export function putOffMove() {
  try {
    sessionStorage.setItem(LATER, '1')
  } catch {
    /* storage disabled: it asks again on the next load */
  }
}
function wasPutOff() {
  try {
    return sessionStorage.getItem(LATER) === '1'
  } catch {
    return false
  }
}

/** Who gets sent on, who gets asked, and who just sees the banner. */
export async function arriveAtOldAddress(isShare: boolean): Promise<'leave' | 'ask' | 'stay'> {
  const { pathname, search } = window.location
  if (isShare || (!askedToMove && (await isEmptyHere()))) {
    window.location.replace(MOVE_TO + pathname + search)
    return 'leave'
  }
  if (askedToMove) {
    window.history.replaceState({}, '', '/')
    return 'ask'
  }
  return (await db.settings.get('app'))?.movedAt || wasPutOff() ? 'stay' : 'ask'
}

/** Undefined when this device was disconnected from its space; throws when the server is unreachable. */
async function requestCode(settings: Settings): Promise<string | undefined> {
  // A space on someone's own server cannot be claimed through ours.
  if (!settings.deviceToken || (settings.syncServer && originOf(settings.syncServer) !== window.location.origin)) return
  const response = await fetch(`${settings.syncServer}/api/move`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${settings.deviceToken}` },
  })
  if (response.status === 401) return
  if (!response.ok) throw new Error('move code ' + response.status)
  return ((await response.json()) as { code: string }).code
}

export async function buildMoveLink(): Promise<string> {
  const [subs, payments, settings] = await Promise.all([
    db.subscriptions.toArray(),
    db.payments.toArray(),
    db.settings.get('app'),
  ])
  if (!settings) throw new Error('no settings')
  const parcel: MoveParcel = {
    v: 1,
    data: buildJsonExport(subs, payments, settings),
    code: await requestCode(settings),
    ...(settings.deviceToken ? { synced: true } : {}),
    ...(settings.accountEmail ? { account: true } : {}),
    ...(analyticsEnabled() || navigator.doNotTrack === '1' ? {} : { noAnalytics: true }),
  }
  return `${MOVE_TO}/move#${await packParcel(parcel)}`
}

export async function markMoved(how: 'open' | 'copy') {
  track('move_out', { how })
  await db.settings.update('app', { movedAt: new Date().toISOString() })
}

export { unpackParcel }

export async function isEmptyHere() {
  const [subs, payments, settings] = await Promise.all([
    db.subscriptions.toArray(),
    db.payments.toArray(),
    db.settings.get('app'),
  ])
  return !settings || !isMovable(subs, payments, settings)
}

/** Adds the parcel to whatever is already here. Running it twice changes nothing. */
export async function receiveParcel(parcel: MoveParcel): Promise<{ connected: boolean }> {
  if (parcel.noAnalytics) setAnalyticsEnabled(false)
  const empty = await isEmptyHere()
  const preview = previewJsonImport(
    JSON.stringify(parcel.data),
    await db.subscriptions.toArray(),
    await db.payments.toArray(),
  )
  if (!preview.ok) throw new Error('unreadable parcel')
  await applyMergedState(
    [...preview.newSubs, ...preview.updatedSubs] as Subscription[],
    preview.newPayments as PaymentRecord[],
    empty ? (preview.preferences ?? {}) : {},
  )
  const settings = await db.settings.get('app')
  if (!settings) throw new Error('no settings')
  if (!settings.deviceToken && parcel.code) {
    try {
      const space = await apiCall<{ key: string; deviceToken: string; shareId: string | null }>(
        settings.syncServer,
        '/api/move/claim',
        undefined,
        { method: 'POST', body: JSON.stringify({ code: parcel.code, deviceLabel: deviceLabel() }) },
      )
      const joined = {
        syncKey: space.key,
        deviceToken: space.deviceToken,
        shareUrl: space.shareId ? `${window.location.origin}/s/${space.shareId}` : undefined,
      }
      await db.settings.update('app', joined)
      await syncNow({ ...settings, ...joined })
    } catch {
      // The list is already here. Only the connection is missing, and the screen says so.
    }
  }
  track('move_in', { synced: Boolean(parcel.synced) })
  return { connected: Boolean((await db.settings.get('app'))?.deviceToken) }
}
