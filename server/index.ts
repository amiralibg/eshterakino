import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { accountCallback, clearSwitchMenu, botReply, reminderMessage, createDispatcher, telegramPayload } from './bot.ts'
import cron from 'node-cron'
import express from 'express'
import cors from 'cors'
import {
  ingest,
  initAnalytics,
  overview,
  prune,
  recentEvents,
  retention,
  trackServer,
} from './analytics.ts'

const PORT = Number(process.env.PORT ?? 8000)
const BASE_URL = process.env.BASE_URL ?? `http://localhost:${PORT}`
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN ?? '*'
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? ''
const ADMIN_TOKEN = process.env.ADMIN_TOKEN ?? ''
const STARTED_AT = Date.now()

const db = new DatabaseSync(process.env.DB_PATH ?? 'eshterakino.db')
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS spaces (
    id TEXT PRIMARY KEY,
    key TEXT UNIQUE NOT NULL,
    share_id TEXT UNIQUE,
    telegram_chat_id TEXT,
    subscriptions TEXT NOT NULL DEFAULT '[]'
  );
  CREATE TABLE IF NOT EXISTS muted_chats (chat_id TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS devices (
    token TEXT PRIMARY KEY,
    space_id TEXT NOT NULL REFERENCES spaces(id),
    created_at INTEGER NOT NULL
  );
`)
// migrations for spaces created before reminder times existed
for (const stmt of [
  `ALTER TABLE spaces ADD COLUMN reminder_times TEXT NOT NULL DEFAULT '09:00'`,
  `ALTER TABLE spaces ADD COLUMN last_reminder_key TEXT`,
  `ALTER TABLE spaces ADD COLUMN telegram_link TEXT`,
  `ALTER TABLE spaces ADD COLUMN telegram_link_expiry INTEGER`,
]) {
  try {
    db.exec(stmt)
  } catch {
    /* column already exists */
  }
}
initAnalytics(db)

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

/** current HH:MM in the reminder timezone (container runs TZ=Asia/Tehran) */
function nowHHMM() {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: process.env.TZ ?? 'Asia/Tehran',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date())
}

const app = express()
// behind nginx/Dokploy: without this every request looks like it came from the
// proxy, and the per-IP beacon rate limit would throttle everyone at once
app.set('trust proxy', true)
app.use(cors({ origin: ALLOWED_ORIGIN === '*' ? true : ALLOWED_ORIGIN.split(',') }))
app.use(express.json({ limit: '1mb' }))

const newToken = () => randomBytes(24).toString('base64url')
const newKey = () => randomBytes(4).toString('hex') // 8 chars, easy to type

function getSpaceByDevice(token) {
  return db
    .prepare(
      `SELECT s.* FROM spaces s JOIN devices d ON d.space_id = s.id WHERE d.token = ?`,
    )
    .get(token)
}

function auth(req, res, next) {
  const token = (req.headers.authorization ?? '').replace(/^Bearer /, '')
  const space = token && getSpaceByDevice(token)
  if (!space) return res.status(401).json({ error: 'device token نامعتبر است' })
  req.space = space
  next()
}

app.get('/health', (_req, res) => res.json({ status: 'ok' }))

// ---------- analytics ----------

/**
 * Anonymous event ingest. Always answers 204 — the tracker sends this with
 * `sendBeacon` during page unload, where a status code has nowhere to go, and a
 * failing analytics call must never look like a failing app.
 */
const beaconBuckets = new Map()
// `type: () => true` because the tracker labels its body text/plain on purpose —
// see the comment in src/lib/analytics.ts
app.post('/api/events', express.json({ type: () => true, limit: '64kb' }), (req, res) => {
  const now = Date.now()
  const ip = req.ip ?? 'unknown'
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
setInterval(() => {
  const cutoff = Date.now() - 120_000
  for (const [ip, b] of beaconBuckets) if (b.since < cutoff) beaconBuckets.delete(ip)
}, 120_000).unref()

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
  if (!ADMIN_TOKEN)
    return res.status(503).json({ error: 'ADMIN_TOKEN روی سرور تنظیم نشده' })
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
    tz: process.env.TZ ?? 'Asia/Tehran',
    memoryMb: Math.round(process.memoryUsage().rss / 1e6),
    telegram: Boolean(BOT_TOKEN),
    baseUrl: BASE_URL,
    retentionDays: Number(process.env.ANALYTICS_RETENTION_DAYS ?? 180),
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

// create a fresh space and bind the calling device to it
app.post('/api/spaces', (_req, res) => {
  const id = randomUUID()
  const key = newKey()
  const token = newToken()
  db.prepare(`INSERT INTO spaces (id, key) VALUES (?, ?)`).run(id, key)
  db.prepare(`INSERT INTO devices (token, space_id, created_at) VALUES (?, ?, ?)`).run(
    token,
    id,
    Date.now(),
  )
  trackServer(db, 'space_created')
  res.status(201).json({ key, deviceToken: token })
})

// bind another device to an existing space
app.post('/api/devices', (req, res) => {
  const key = String(req.body?.key ?? '').trim().toLowerCase()
  const space = db.prepare(`SELECT * FROM spaces WHERE key = ?`).get(key)
  if (!space) return res.status(404).json({ error: 'کلید همگام‌سازی پیدا نشد' })
  const token = newToken()
  db.prepare(`INSERT INTO devices (token, space_id, created_at) VALUES (?, ?, ?)`).run(
    token,
    space.id,
    Date.now(),
  )
  trackServer(db, 'device_joined')
  res.status(201).json({ deviceToken: token })
})

function alertStatus(chatId) {
  return {
    telegramChatId: chatId,
    telegramAvailable: Boolean(BOT_TOKEN),
    remindersPaused: Boolean(chatId && db.prepare('SELECT 1 FROM muted_chats WHERE chat_id = ?').get(chatId)),
  }
}

app.post('/api/telegram/link',auth,(req,res)=>{
  if(!BOT_TOKEN) return res.sendStatus(503)
  if(req.space.telegram_chat_id) return res.sendStatus(409)
  const code=newToken()
  db.prepare('UPDATE spaces SET telegram_link=?, telegram_link_expiry=? WHERE id=?')
    .run(code,Date.now()+600000,req.space.id)
  res.set('Cache-Control','no-store').json({code})
})

app.get('/api/telegram/status',auth,(req,res)=>{
  res.set('Cache-Control','no-store').json(alertStatus(req.space.telegram_chat_id))
})

app.get('/api/subscriptions', auth, (req, res) => {
  res.json({
    subscriptions: JSON.parse(req.space.subscriptions),
    ...alertStatus(req.space.telegram_chat_id),
    reminderTimes: req.space.reminder_times,
    shareId: req.space.share_id,
    serverTime: Date.now(),
  })
})

// full-state push; server merges by uid, last write wins
app.put('/api/subscriptions', auth, (req, res) => {
  const incoming = Array.isArray(req.body?.subscriptions) ? req.body.subscriptions : null
  if (!incoming) return res.status(400).json({ error: 'subscriptions الزامی است' })

  const byUid = new Map()
  for (const s of JSON.parse(req.space.subscriptions)) byUid.set(s.uid, s)
  for (const s of incoming) {
    if (!s?.uid) continue
    const existing = byUid.get(s.uid)
    if (!existing || (s.updatedAt ?? 0) >= (existing.updatedAt ?? 0)) byUid.set(s.uid, s)
  }
  const merged = [...byUid.values()]
  // The private bot handshake is the only way to bind a new chat.
  const unlink=req.body?.telegramChatId === ''
  const telegramChatId = unlink ? null : req.space.telegram_chat_id
  if (unlink && req.space.telegram_chat_id) clearSwitchMenu(req.space.telegram_chat_id)
  if(unlink)db.prepare('UPDATE spaces SET telegram_link=NULL, telegram_link_expiry=NULL WHERE id=?').run(req.space.id)
  // only touch reminder times when the client actually sent them
  const reminderTimes =
    typeof req.body?.reminderTimes === 'string'
      ? sanitizeTimes(req.body.reminderTimes)
      : req.space.reminder_times

  db.prepare(
    `UPDATE spaces SET subscriptions = ?, telegram_chat_id = ?, reminder_times = ? WHERE id = ?`,
  ).run(JSON.stringify(merged), telegramChatId, reminderTimes, req.space.id)
  res.json({
    subscriptions: merged,
    ...alertStatus(telegramChatId),
    reminderTimes,
    serverTime: Date.now(),
  })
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
  const active = JSON.parse(space.subscriptions).filter((s) => !s.deleted)
  trackServer(db, 'share_viewed', { items: active.length })
  res.json({ subscriptions: active })
})

// ---------- telegram reminders ----------

async function telegramRequest(method, payload) {
  if (!BOT_TOKEN) return
  try {
    const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    })
    return response.ok
  } catch (err) {
    console.error('telegram request failed:', method, err.message)
  }
}

function sendTelegram(chatId, message) {
  return telegramRequest('sendMessage', telegramPayload(chatId, message))
}

let lastUpdateId = 0
let polling = false
async function pollTelegram() {
  if (!BOT_TOKEN || polling) return
  polling = true
  try {
    const types = encodeURIComponent(JSON.stringify(['message', 'callback_query']))
    const res = await fetch(
      `https://api.telegram.org/bot${BOT_TOKEN}/getUpdates?offset=${lastUpdateId + 1}&timeout=0&allowed_updates=${types}`,
      {signal: AbortSignal.timeout(15000)},
    )
    const data = await res.json()
    for (const u of data.result ?? []) {
      lastUpdateId = Math.max(lastUpdateId, u.update_id)
      const query = u.callback_query
      if (query) void telegramRequest('answerCallbackQuery', { callback_query_id: query.id })
      const reply = query ? accountCallback(db, query, BASE_URL) : botReply(db, u.message, BASE_URL)
      if (reply) await sendTelegram(reply.chatId, reply)
    }
  } catch (err) {
    console.error('telegram poll failed:', err.message)
  } finally {
    polling = false
  }
}

const deliver = createDispatcher(async (space) => {
  const alert = reminderMessage(JSON.parse(space.subscriptions), BASE_URL)
  if (!alert) return true
  const sent = await sendTelegram(space.telegram_chat_id, alert)
  if (sent) trackServer(db,'reminder_sent',{items:alert.count})
  return Boolean(sent)
})

async function dispatchReminders() {
  const now=nowHHMM()
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone: process.env.TZ ?? 'Asia/Tehran'}).format(new Date())
  // Recheck each binding after awaiting earlier deliveries. A user may have
  // disconnected or muted the space while the queue was draining.
  const spaces = db.prepare('SELECT id, telegram_chat_id FROM spaces WHERE telegram_chat_id IS NOT NULL').all()
  const current = db.prepare(`SELECT * FROM spaces WHERE id=? AND telegram_chat_id=?
    AND telegram_chat_id NOT IN (SELECT chat_id FROM muted_chats)`)
  for (const entry of spaces) {
    try {
      const space = current.get(entry.id, entry.telegram_chat_id)
      if (!space) continue
      const key=await deliver(space,today,now)
      if(key)db.prepare('UPDATE spaces SET last_reminder_key = ? WHERE id = ? AND telegram_chat_id = ?')
        .run(key,space.id,space.telegram_chat_id)
    } catch (error) {
      console.error('reminder dispatch failed:',error.message)
    }
  }
}

if (BOT_TOKEN) {
  cron.schedule('* * * * *', () => void dispatchReminders())
  console.log('reminder dispatcher scheduled: every minute, per-space times')
  // poll frequently so a fresh /start gets its chat-id reply within seconds
  const pollMs = Number(process.env.TELEGRAM_POLL_MS ?? 3000)
  setInterval(() => void pollTelegram(), pollMs)
  void pollTelegram()
  console.log(`telegram /start poller scheduled: every ${pollMs}ms`)
}

// raw events age out nightly; the visitor/session rollups the charts read stay
cron.schedule('17 3 * * *', () => {
  const dropped = prune(db)
  if (dropped) console.log(`analytics: pruned ${dropped} events past retention`)
})

// central error handler
app.use((err, _req, res, _next) => {
  console.error(err)
  res.status(500).json({ error: 'خطای داخلی سرور' })
})

app.listen(PORT, () => console.log(`eshterakino server on :${PORT}`))
