import { randomBytes, randomUUID } from 'node:crypto'
import { trackServer } from './analytics.ts'
import { hash, transaction } from './database.ts'

const MOVE_MS = 600000

export const label = (value) =>
  typeof value === 'string' ? value.trim().slice(0, 120) || null : null

export function createSpace(db, owner = null) {
  const id = randomUUID()
  const key = randomBytes(4).toString('hex')
  db.prepare('INSERT INTO spaces(id,key,owner_user_id) VALUES (?,?,?)').run(id, key, owner)
  trackServer(db, 'space_created')
  return db.prepare('SELECT * FROM spaces WHERE id=?').get(id)
}

export function newDevice(db, spaceId, deviceLabel) {
  const token = randomBytes(24).toString('base64url')
  const id = randomUUID()
  const now = Date.now()
  db.prepare(
    'INSERT INTO devices(id,token,space_id,label,created_at,last_seen_at) VALUES (?,?,?,?,?,?)',
  ).run(id, token, spaceId, label(deviceLabel), now, now)
  return { id, token }
}

export function deviceRoutes(app, db, auth) {
  app.post('/api/spaces', (req, res) => {
    const result = transaction(db, () => {
      const { id, key } = createSpace(db)
      return { key, deviceToken: newDevice(db, id, req.body?.deviceLabel).token }
    })
    res.status(201).json(result)
  })

  app.post('/api/devices', (req, res) => {
    const key = String(req.body?.key ?? '')
      .trim()
      .toLowerCase()
    const space = db.prepare('SELECT id FROM spaces WHERE key=?').get(key)
    if (!space) return res.status(404).json({ error: 'کلید همگام‌سازی پیدا نشد' })
    const { token } = newDevice(db, space.id, req.body?.deviceLabel)
    trackServer(db, 'device_joined')
    res.status(201).json({ deviceToken: token })
  })

  // Moving to a new address: the old one asks for a code, the new one trades it once
  // for its own device token. The sync key and the old token never leave the old address.
  app.post('/api/move', auth, (req, res) => {
    const code = randomBytes(24).toString('base64url')
    const now = Date.now()
    db.prepare('DELETE FROM move_codes WHERE expires_at<=?').run(now)
    db.prepare('INSERT INTO move_codes(code_hash,space_id,expires_at) VALUES (?,?,?)').run(
      hash(code),
      req.space.id,
      now + MOVE_MS,
    )
    res.status(201).json({ code })
  })

  app.post('/api/move/claim', (req, res) => {
    const result = transaction(db, () => {
      const row = db
        .prepare('DELETE FROM move_codes WHERE code_hash=? RETURNING space_id,expires_at')
        .get(hash(String(req.body?.code ?? '')))
      if (!row || row.expires_at <= Date.now()) return
      const space = db.prepare('SELECT id,key,share_id FROM spaces WHERE id=?').get(row.space_id)
      const { token } = newDevice(db, space.id, req.body?.deviceLabel)
      return { key: space.key, deviceToken: token, shareId: space.share_id }
    })
    if (!result) return res.status(404).json({ error: 'این لینک انتقال قبلا استفاده شده یا وقتش گذشته.' })
    trackServer(db, 'device_joined')
    res.status(201).json(result)
  })

  app.get('/api/devices', auth, (req, res) => {
    const devices = db
      .prepare(
        `SELECT id,label,created_at AS createdAt,last_seen_at AS lastSeenAt
      FROM devices WHERE space_id=? AND revoked_at IS NULL ORDER BY created_at DESC`,
      )
      .all(req.space.id)
      .map((d) => ({ ...d, current: d.id === req.currentDeviceId }))
    res.json({ devices })
  })

  app.delete('/api/devices/:id', auth, (req, res) => {
    if (req.params.id === req.currentDeviceId)
      return res.status(400).json({ error: 'نمی‌توانی همین دستگاه را از اینجا قطع کنی.' })
    const result = db
      .prepare('UPDATE devices SET revoked_at=? WHERE space_id=? AND id=? AND revoked_at IS NULL')
      .run(Date.now(), req.space.id, req.params.id)
    if (!result.changes) return res.status(404).json({ error: 'دستگاه پیدا نشد.' })
    res.json({ ok: true })
  })
}
