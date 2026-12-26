import { attachRoutes } from './attach.ts'
import { authRoutes } from './auth.ts'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { clearSwitchMenu } from './bot.ts'
import { backupRoutes, snapshot } from './backups.ts'
import { changeType, hasData, merge, parseInput, readState, writeState } from './records.ts'
import { migrate, transaction } from './database.ts'
import { deviceRoutes } from './devices.ts'
import express from 'express'
import cors from 'cors'
import {
  ingest,
  initAnalytics,
  overview,
  recentEvents,
  retention,
  trackServer,
} from './analytics.ts'

/** normalize whatever the user typed into "HH:MM,HH:MM"; unreadable junk is ignored.
    same rules as src/lib/reminderTimes.ts — "۹, 21:5/۷:۳۰ dddd" → "07:30,09:00,21:05" */
function sanitizeTimes(raw) {
  const norm = String(raw ?? '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
  const times = new Set()
  for (const m of norm.matchAll(/(\d{1,2})(?:[:.](\d{1,2}))?/g)) {
    const h = Number(m[1])
    const min = m[2] === undefined ? 0 : Number(m[2])
    if (h > 23 || min > 59) continue
    times.add(`${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`)
  }
  return [...times].sort().join(',') || '09:00'
}

function parseBotUrl(raw) {
  const value = String(raw ?? '').trim()
  if (!value) return undefined
  const normalized = /^[A-Za-z0-9_]{3,64}$/.test(value.replace(/^@/, ''))
    ? `https://t.me/${value.replace(/^@/, '')}`
    : value
  if (!URL.canParse(normalized)) return undefined
  const parsed = new URL(normalized)
  if (!['https:', 'http:'].includes(parsed.protocol)) return undefined
  return parsed.href.replace(/\/+$/, '')
}

export function createApp({ db, env = process.env, fetchImpl = fetch, smtpSend = undefined }) {
  migrate(db)
  initAnalytics(db)
  const PORT = Number(env.PORT ?? 8000)
  const BASE_URL = (env.BASE_URL || `http://localhost:${PORT}`).replace(/\/+$/, '')
  const ALLOWED_ORIGIN = env.ALLOWED_ORIGIN ?? '*'
  const BOT_TOKEN = env.TELEGRAM_BOT_TOKEN ?? ''
  const BOT_URL = parseBotUrl(env.TELEGRAM_BOT_URL)
  const ADMIN_TOKEN = env.ADMIN_TOKEN ?? ''
  const STARTED_AT = Date.now()

  const app = express()
  // behind nginx/Dokploy: without this every request looks like it came from the
  // proxy, and the per-IP beacon rate limit would throttle everyone at once
  app.set('trust proxy', 1)
  app.use(
    cors({ credentials: true, origin: ALLOWED_ORIGIN === '*' ? true : ALLOWED_ORIGIN.split(',') }),
  )
  app.use(express.json({ limit: '1mb' }))

  const newToken = () => randomBytes(24).toString('base64url')

  app.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  const guards = authRoutes(app, db, env, BASE_URL, fetchImpl, smtpSend)
  const { auth } = guards
  deviceRoutes(app, db, auth)
  app.get('/health', (_req, res) => res.json({ status: 'ok' }))

  // ---------- analytics ----------

  /**
   * Anonymous event ingest. Always answers 204 — the tracker sends this with
   * `sendBeacon` during page unload, where a status code has nowhere to go, and a
   * failing analytics call must never look like a failing app.
   */
  const beaconBuckets = new Map()
  let nextCleanup = Date.now() + 120_000
  // `type: () => true` because the tracker labels its body text/plain on purpose —
  // see the comment in src/lib/analytics.ts
  app.post('/api/events', express.json({ type: () => true, limit: '64kb' }), (req, res) => {
    const now = Date.now()
    const ip = req.ip ?? 'unknown'
    if (now > nextCleanup) {
      clearColdBuckets()
      nextCleanup = now + 120_000
    }
    const bucket = beaconBuckets.get(ip)
    if (bucket && now - bucket.since < 60_000) {
      if (bucket.n >= 120) return res.status(204).end()
      bucket.n++
    } else {
      beaconBuckets.set(ip, { since: now, n: 1 })
    }
    try {
      ingest(db, req.body, req.headers['user-agent'])
    } catch (err) {
      console.error('event ingest failed:', err.message)
    }
    res.status(204).end()
  })
  // the rate-limit map is per-process; drop cold entries so it can't grow unbounded
  function clearColdBuckets() {
    const cutoff = Date.now() - 120_000
    for (const [ip, b] of beaconBuckets) if (b.since < cutoff) beaconBuckets.delete(ip)
  }

  // ---------- admin ----------

  /** constant-time compare so the token can't be guessed a character at a time */
  function tokenMatches(given) {
    if (!ADMIN_TOKEN || !given) return false
    const a = Buffer.from(given)
    const b = Buffer.from(ADMIN_TOKEN)
    return a.length === b.length && timingSafeEqual(a, b)
  }

  const adminFails = new Map()
  function admin(req, res, next) {
    if (!ADMIN_TOKEN) return res.status(503).json({ error: 'ADMIN_TOKEN روی سرور تنظیم نشده' })
    const ip = req.ip ?? 'unknown'
    const fail = adminFails.get(ip)
    if (fail && fail.n >= 10 && Date.now() - fail.at < 15 * 60_000)
      return res.status(429).json({ error: 'تلاش بیش از حد — ۱۵ دقیقه دیگر دوباره امتحان کن' })

    const given = (req.headers.authorization ?? '').replace(/^Bearer /, '')
    if (!tokenMatches(given)) {
      adminFails.set(ip, { n: (fail?.n ?? 0) + 1, at: Date.now() })
      return res.status(401).json({ error: 'رمز ادمین نادرست است' })
    }
    adminFails.delete(ip)
    next()
  }

  // cheap probe the admin page uses to validate a pasted token before loading data
  app.get('/api/admin/session', admin, (_req, res) => res.json({ ok: true }))

  app.get('/api/admin/overview', admin, (req, res) => {
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30))
    res.json(overview(db, days))
  })

  app.get('/api/admin/live', admin, (req, res) => {
    res.json({ events: recentEvents(db, Number(req.query.limit) || 60), serverTime: Date.now() })
  })

  app.get('/api/admin/retention', admin, (req, res) => {
    res.json({ cohorts: retention(db, Math.min(60, Math.max(2, Number(req.query.days) || 14))) })
  })

  app.get('/api/admin/system', admin, (_req, res) => {
    const size = (table) =>
      Number(Object.values(db.prepare(`SELECT COUNT(*) FROM ${table}`).get())[0] ?? 0)
    res.json({
      uptimeSec: Math.round((Date.now() - STARTED_AT) / 1000),
      node: process.version,
      tz: env.TZ ?? 'Asia/Tehran',
      memoryMb: Math.round(process.memoryUsage().rss / 1e6),
      telegram: Boolean(BOT_TOKEN),
      baseUrl: BASE_URL,
      retentionDays: Number(env.ANALYTICS_RETENTION_DAYS ?? 180),
      counts: {
        events: size('events'),
        visitors: size('visitors'),
        sessions: size('sessions'),
        spaces: size('spaces'),
        devices: size('devices'),
      },
      serverTime: Date.now(),
    })
  })

  function alertStatus(chatId) {
    return {
      telegramChatId: chatId,
      telegramAvailable: Boolean(BOT_TOKEN),
      ...(BOT_URL ? { telegramBotUrl: BOT_URL } : {}),
      remindersPaused: Boolean(
        chatId && db.prepare('SELECT 1 FROM muted_chats WHERE chat_id = ?').get(chatId),
      ),
    }
  }

  app.get('/api/telegram/availability', (_req, res) => {
    res.json({ available: Boolean(BOT_TOKEN), ...(BOT_URL ? { botUrl: BOT_URL } : {}) })
  })

  app.post('/api/telegram/link', auth, (req, res) => {
    if (!BOT_TOKEN) return res.sendStatus(503)
    if (req.space.telegram_chat_id) return res.sendStatus(409)
    const code = newToken()
    db.prepare('UPDATE spaces SET telegram_link=?, telegram_link_expiry=? WHERE id=?').run(
      code,
      Date.now() + 600000,
      req.space.id,
    )
    res.set('Cache-Control', 'no-store').json({ code, ...(BOT_URL ? { botUrl: BOT_URL } : {}) })
  })

  app.get('/api/telegram/status', auth, (req, res) => {
    res.set('Cache-Control', 'no-store').json(alertStatus(req.space.telegram_chat_id))
  })

  attachRoutes(app, db, guards.requireUser, alertStatus)
  backupRoutes(app, db, auth)
  function syncResponse(space, state) {
    return {
      ...state,
      ...alertStatus(space.telegram_chat_id),
      reminderTimes: space.reminder_times,
      shareId: space.share_id,
      lastBackupAt: space.last_backup_at,
      serverTime: Date.now(),
    }
  }

  app.get('/api/subscriptions', auth, (req, res) =>
    res.json(syncResponse(req.space, readState(req.space))),
  )

  app.put('/api/subscriptions', auth, (req, res) => {
    if (!Array.isArray(req.body?.subscriptions))
      return res.status(400).json({ error: 'subscriptions الزامی است' })
    const incoming = parseInput(req.body)
    if (!incoming) return res.status(400).json({ error: 'فهرست پرداخت‌ها معتبر نیست.' })
    const result = transaction(db, () => {
      const space = db.prepare('SELECT * FROM spaces WHERE id=?').get(req.space.id)
      const before = readState(space)
      const after = merge(before, incoming)
      const change = changeType(before, after)
      if (change !== 'none') {
        const deleting = change === 'delete'
        if (
          hasData(before) &&
          (deleting || !space.last_backup_at || Date.now() - space.last_backup_at > 600000)
        ) {
          const backup = snapshot(
            db,
            space.id,
            deleting ? before : after,
            deleting ? 'before_delete' : 'auto',
          )
          space.last_backup_at = backup.createdAt
        }
        writeState(db, space.id, after)
      }
      // A private bot handshake remains the only way to bind a new chat.
      if (req.body.telegramChatId === '') {
        if (space.telegram_chat_id) clearSwitchMenu(space.telegram_chat_id)
        space.telegram_chat_id = null
        db.prepare(
          'UPDATE spaces SET telegram_chat_id=NULL, telegram_link=NULL, telegram_link_expiry=NULL WHERE id=?',
        ).run(space.id)
      }
      if (typeof req.body.reminderTimes === 'string') {
        space.reminder_times = sanitizeTimes(req.body.reminderTimes)
        db.prepare('UPDATE spaces SET reminder_times=? WHERE id=?').run(
          space.reminder_times,
          space.id,
        )
      }
      return syncResponse(space, after)
    })
    res.json(result)
  })

  app.post('/api/share', auth, (req, res) => {
    const shareId = req.space.share_id ?? randomBytes(8).toString('base64url')
    if (!req.space.share_id) {
      db.prepare(`UPDATE spaces SET share_id = ? WHERE id = ?`).run(shareId, req.space.id)
      trackServer(db, 'share_created')
    }
    res.json({ shareId, url: `${BASE_URL}/s/${shareId}` })
  })

  app.delete('/api/share', auth, (req, res) => {
    db.prepare(`UPDATE spaces SET share_id = NULL WHERE id = ?`).run(req.space.id)
    res.json({ shareId: null })
  })

  // public, read-only
  app.get('/api/shared/:shareId', (req, res) => {
    const space = db.prepare(`SELECT * FROM spaces WHERE share_id = ?`).get(req.params.shareId)
    if (!space) return res.status(404).json({ error: 'یافت نشد' })
    const active = readState(space).subscriptions.filter((s) => !s.deleted)
    trackServer(db, 'share_viewed', { items: active.length })
    res.json({ subscriptions: active })
  })

  // central error handler
  app.use((err, _req, res, _next) => {
    if (err.status === 400 || err.status === 413)
      return res.status(err.status).json({ error: 'درخواست معتبر نیست یا حجم آن زیاد است.' })
    console.error('Request failed', err.code ?? err.name)
    res.status(500).json({ error: 'خطای داخلی سرور' })
  })

  return app
}
