import { randomUUID } from 'node:crypto'
import { transaction } from './database.ts'
import { active, byUid, different, readState, stamp, writeState } from './records.ts'

const metadata =
  'id,version,reason,sub_count AS subCount,payment_count AS paymentCount,created_at AS createdAt'

// Called inside the same transaction as the change it protects.
export function snapshot(db, spaceId, state, reason) {
  const now = Date.now()
  const backup = db
    .prepare(
      `INSERT INTO backups(id,space_id,version,reason,subscriptions,payments,sub_count,payment_count,created_at)
    SELECT ?,?,coalesce(max(version),0)+1,?,?,?,?,?,? FROM backups WHERE space_id=? RETURNING ${metadata}`,
    )
    .get(
      randomUUID(),
      spaceId,
      reason,
      JSON.stringify(state.subscriptions),
      JSON.stringify(state.payments),
      active(state.subscriptions).length,
      active(state.payments).length,
      now,
      spaceId,
    )
  db.prepare('DELETE FROM backups WHERE space_id=? AND version<=?').run(
    spaceId,
    backup.version - 30,
  )
  db.prepare('UPDATE spaces SET last_backup_at=? WHERE id=?').run(now, spaceId)
  return backup
}

function preview(current, saved) {
  const live = byUid(active(current.subscriptions))
  const target = byUid(active(saved.subscriptions))
  const removed = [...live.keys()].filter((uid) => !target.has(uid))
  const all = byUid(current.subscriptions)
  const restored = [...target.keys()].filter((uid) => all.get(uid)?.deleted)
  const added = [...target.keys()].filter((uid) => !all.has(uid))
  const changed = [...target.values()].filter(
    (item) => live.has(item.uid) && different(item, live.get(item.uid)),
  )
  return {
    diff: {
      restoredSubs: restored.length,
      addedSubs: added.length,
      removedSubs: removed.length,
      changedSubs: changed.length,
      currentSubCount: live.size,
      snapshotSubCount: target.size,
      currentPaymentCount: active(current.payments).length,
      snapshotPaymentCount: active(saved.payments).length,
    },
    sampleNames: [...target.values()]
      .map((item) => item.name)
      .filter((name) => typeof name === 'string')
      .slice(0, 5),
  }
}

function restoreRecords(live, saved, now) {
  const records = byUid(live)
  const restored = saved.map((item) => {
    const old = records.get(item.uid)
    records.delete(item.uid)
    return { ...item, updatedAt: Math.max(now, stamp(item) + 1, stamp(old) + 1) }
  })
  for (const item of records.values()) {
    restored.push(
      item.deleted ? item : { ...item, deleted: true, updatedAt: Math.max(now, stamp(item) + 1) },
    )
  }
  return restored
}

export function backupRoutes(app, db, auth) {
  app.get('/api/backups', auth, (req, res) => {
    const backups = db
      .prepare(`SELECT ${metadata} FROM backups WHERE space_id=? ORDER BY version DESC`)
      .all(req.space.id)
    res.json({ backups, lastBackupAt: req.space.last_backup_at })
  })

  app.post('/api/backups', auth, (req, res) => {
    const backup = transaction(db, () => snapshot(db, req.space.id, readState(req.space), 'manual'))
    res.json({ backup, lastBackupAt: backup.createdAt })
  })

  function findBackup(req, res, next) {
    const row = db
      .prepare(`SELECT ${metadata},subscriptions,payments FROM backups WHERE space_id=? AND id=?`)
      .get(req.space.id, req.params.id)
    if (!row) return res.status(404).json({ error: 'نسخه پشتیبان پیدا نشد.' })
    const { subscriptions, payments, ...backup } = row
    req.backup = backup
    req.saved = readState({ subscriptions, payments })
    next()
  }

  app.get('/api/backups/:id/preview', auth, findBackup, (req, res) => {
    res.json({ backup: req.backup, ...preview(readState(req.space), req.saved) })
  })

  app.post('/api/backups/:id/restore', auth, findBackup, (req, res) => {
    const result = transaction(db, () => {
      const current = readState(db.prepare('SELECT * FROM spaces WHERE id=?').get(req.space.id))
      const safety = snapshot(db, req.space.id, current, 'pre_restore')
      const now = Date.now()
      const state = {
        subscriptions: restoreRecords(current.subscriptions, req.saved.subscriptions, now),
        payments: restoreRecords(current.payments, req.saved.payments, now),
      }
      writeState(db, req.space.id, state)
      return { ...state, lastBackupAt: safety.createdAt, restoredVersion: req.backup.version }
    })
    res.json(result)
  })
}
