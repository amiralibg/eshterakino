import { isDeepStrictEqual } from 'node:util'

export const active = (items) => items.filter((item) => !item.deleted)
export const byUid = (items) => new Map(items.map((item) => [item.uid, item]))
export const stamp = (item) => (Number.isSafeInteger(item?.updatedAt) ? item.updatedAt : 0)
export const hasData = (state) =>
  state.subscriptions.some((s) => !s.deleted) || state.payments.some((p) => !p.deleted)

const credentialKeys = new Set([
  'deviceToken',
  'existingDeviceToken',
  'syncKey',
  'existingSyncKey',
  'telegramChatId',
  'telegram_link',
  'telegramLink',
  'code_hash',
  'token_hash',
])
function records(json) {
  return JSON.parse(json, (key, value) => (credentialKeys.has(key) ? undefined : value))
}

export function readState(row) {
  return {
    subscriptions: records(row?.subscriptions ?? '[]'),
    payments: records(row?.payments ?? '[]'),
  }
}

export function parseInput(body) {
  const { subscriptions = [], payments = [] } = body ?? {}
  if (!Array.isArray(subscriptions) || !Array.isArray(payments)) return null
  return readState({
    subscriptions: JSON.stringify(subscriptions),
    payments: JSON.stringify(payments),
  })
}

export function writeState(db, id, state) {
  db.prepare('UPDATE spaces SET subscriptions=?,payments=? WHERE id=?').run(
    JSON.stringify(state.subscriptions),
    JSON.stringify(state.payments),
    id,
  )
}

const fields = [
  'name',
  'amount',
  'currency',
  'billingCycle',
  'customDays',
  'nextRenewalDate',
  'status',
  'category',
  'notes',
]
export function different(local, cloud) {
  return fields.some((field) => local[field] !== cloud[field])
}

function newest(cloud, local, resolutions = {}) {
  const items = byUid(cloud)
  for (const item of local) {
    if (typeof item?.uid !== 'string' || !item.uid) continue
    const old = items.get(item.uid)
    const choice = resolutions?.[item.uid]
    if (
      old &&
      !old.deleted &&
      !item.deleted &&
      different(item, old) &&
      (choice === 'local' || choice === 'cloud')
    ) {
      const winner = choice === 'local' ? item : old
      const loser = winner === old ? item : old
      items.set(
        item.uid,
        stamp(winner) > stamp(loser) ? winner : { ...winner, updatedAt: stamp(loser) + 1 },
      )
    } else if (!old || stamp(item) > stamp(old) || (stamp(item) === stamp(old) && !old.deleted)) {
      items.set(item.uid, item)
    }
  }
  return items
}

export function merge(cloud, local, resolutions = {}) {
  const subscriptions = [...newest(cloud.subscriptions, local.subscriptions, resolutions).values()]
  const payments = newest(cloud.payments, local.payments)
  const seen = new Map()
  for (const payment of payments.values()) {
    if (payment.deleted || !payment.idempotencyKey) continue
    const prior = seen.get(payment.idempotencyKey)
    if (!prior) {
      seen.set(payment.idempotencyKey, payment)
      continue
    }
    const winner = stamp(prior) >= stamp(payment) ? prior : payment
    const loser = winner === prior ? payment : prior
    // Clients merge by uid. Dropping the duplicate here would leave it active offline.
    payments.set(loser.uid, { ...loser, deleted: true, updatedAt: stamp(winner) + 1 })
    seen.set(winner.idempotencyKey, winner)
  }
  return { subscriptions, payments: [...payments.values()] }
}

export function changeType(before, after) {
  if (isDeepStrictEqual(before, after)) return 'none'
  for (const field of ['subscriptions', 'payments']) {
    const live = byUid(active(after[field]))
    if (before[field].some((item) => !item.deleted && !live.has(item.uid))) return 'delete'
  }
  return 'edit'
}
