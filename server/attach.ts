import { ownedSpace } from './auth.ts'
import { snapshot } from './backups.ts'
import { transaction } from './database.ts'
import { createSpace, label, newDevice } from './devices.ts'
import {
  active,
  byUid,
  changeType,
  different,
  merge,
  parseInput,
  readState,
  stamp,
  writeState,
} from './records.ts'

function onlyPayments(source, other, merged) {
  const uids = byUid(active(other))
  const keys = new Set(
    active(other)
      .map((p) => p.idempotencyKey)
      .filter(Boolean),
  )
  const surviving = byUid(active(merged))
  return active(source).filter(
    (p) => surviving.has(p.uid) && !uids.has(p.uid) && !keys.has(p.idempotencyKey),
  ).length
}

function preview(space, local, cloud) {
  const merged = merge(cloud, local)
  const localById = byUid(local.subscriptions)
  const cloudById = byUid(cloud.subscriptions)
  const localOnlySubs = []
  const conflicts = []
  for (const item of active(local.subscriptions)) {
    const remote = cloudById.get(item.uid)
    if (!remote || (remote.deleted && stamp(remote) < stamp(item))) localOnlySubs.push(item)
    else if (!remote.deleted && different(item, remote))
      conflicts.push({ uid: item.uid, local: item, cloud: remote })
  }
  const cloudOnlySubs = active(cloud.subscriptions).filter((item) => {
    const incoming = localById.get(item.uid)
    return !incoming || (incoming.deleted && stamp(incoming) < stamp(item))
  })
  return {
    targetSpaceKey: space?.key ?? null,
    willCreateSpace: !space,
    localOnlySubs,
    cloudOnlySubs,
    conflicts,
    localOnlyPaymentsCount: onlyPayments(local.payments, cloud.payments, merged.payments),
    cloudOnlyPaymentsCount: onlyPayments(cloud.payments, local.payments, merged.payments),
    totalSubsAfterMerge: active(merged.subscriptions).length,
    totalPaymentsAfterMerge: active(merged.payments).length,
  }
}

function attachDevice(db, req, spaceId, token) {
  const device = db
    .prepare(
      `SELECT id,token FROM devices WHERE space_id=? AND revoked_at IS NULL
    AND (token=? OR id=?) ORDER BY token=? DESC LIMIT 1`,
    )
    .get(spaceId, token, req.currentDeviceId, token)
  const current = device ?? newDevice(db, spaceId, req.body.deviceLabel)
  if (device)
    db.prepare('UPDATE devices SET label=coalesce(?,label),last_seen_at=? WHERE id=?').run(
      label(req.body.deviceLabel),
      Date.now(),
      device.id,
    )
  db.prepare('UPDATE auth_sessions SET device_id=? WHERE token_hash=?').run(
    current.id,
    req.sessionHash,
  )
  return current.token
}

export function attachRoutes(app, db, requireUser, alertStatus) {
  function attach(req, commit) {
    const input = parseInput(req.body)
    if (!input) return { status: 400, error: 'فهرست اشتراک‌ها یا پرداخت‌ها معتبر نیست.' }
    const { existingSyncKey, existingDeviceToken, resolutions } = req.body
    const token = typeof existingDeviceToken === 'string' ? existingDeviceToken : null
    let existing
    if (existingSyncKey != null) {
      const key = typeof existingSyncKey === 'string' ? existingSyncKey.trim().toLowerCase() : ''
      existing = db.prepare('SELECT * FROM spaces WHERE key=?').get(key)
      if (!existing) return { status: 404, error: 'کلید همگام‌سازی پیدا نشد.' }
      // Device access authorizes sync, never transfer of account ownership.
      if (existing.owner_user_id != null && existing.owner_user_id !== req.user.id)
        return { status: 403, error: 'این فضا به یه حساب دیگه وصله.' }
    }
    const target = ownedSpace(db, req.user.id) ?? existing
    const cloud = readState(target)
    const local = merge(readState(null), input)
    if (!commit) return preview(target, local, cloud)

    const space = target ?? createSpace(db, req.user.id)
    const merged = merge(cloud, local, resolutions)
    const changed = changeType(cloud, merged) !== 'none'
    let lastBackupAt = space.last_backup_at
    if (
      (cloud.subscriptions.length || cloud.payments.length) &&
      (changed || space.owner_user_id !== req.user.id)
    )
      lastBackupAt = snapshot(db, space.id, cloud, 'pre_merge').createdAt
    if (space.owner_user_id !== req.user.id)
      db.prepare('UPDATE spaces SET owner_user_id=? WHERE id=? AND owner_user_id IS NULL').run(
        req.user.id,
        space.id,
      )
    if (changed) writeState(db, space.id, merged)
    const deviceToken = attachDevice(db, req, space.id, token)
    if (!lastBackupAt) lastBackupAt = snapshot(db, space.id, merged, 'auto').createdAt
    return {
      syncKey: space.key,
      deviceToken,
      ...merged,
      lastBackupAt,
      ...alertStatus(space.telegram_chat_id),
    }
  }

  for (const action of ['preview', 'commit']) {
    app.post('/api/account/attach-' + action, requireUser, (req, res) => {
      const result =
        action === 'commit' ? transaction(db, () => attach(req, true)) : attach(req, false)
      if (result.error) return res.status(result.status).json({ error: result.error })
      res.json(result)
    })
  }
}
