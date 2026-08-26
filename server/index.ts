import { randomBytes, randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { DoranDate } from '@doranjs/core'
import cron from 'node-cron'
import express from 'express'
import cors from 'cors'

const PORT = Number(process.env.PORT ?? 8000)
const BASE_URL = process.env.BASE_URL ?? `http://localhost:${PORT}`
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN ?? '*'
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? ''
const CRON = process.env.REMINDER_CRON ?? '0 9 * * *'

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
  CREATE TABLE IF NOT EXISTS devices (
    token TEXT PRIMARY KEY,
    space_id TEXT NOT NULL REFERENCES spaces(id),
    created_at INTEGER NOT NULL
  );
`)

const app = express()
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
  res.status(201).json({ deviceToken: token })
})

app.get('/api/subscriptions', auth, (req, res) => {
  res.json({
    subscriptions: JSON.parse(req.space.subscriptions),
    telegramChatId: req.space.telegram_chat_id,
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
  const telegramChatId =
    typeof req.body?.telegramChatId === 'string'
      ? req.body.telegramChatId.trim() || null
      : req.space.telegram_chat_id

  db.prepare(`UPDATE spaces SET subscriptions = ?, telegram_chat_id = ? WHERE id = ?`).run(
    JSON.stringify(merged),
    telegramChatId,
    req.space.id,
  )
  res.json({ subscriptions: merged, serverTime: Date.now() })
})

app.post('/api/share', auth, (req, res) => {
  const shareId = req.space.share_id ?? randomBytes(8).toString('base64url')
  if (!req.space.share_id)
    db.prepare(`UPDATE spaces SET share_id = ? WHERE id = ?`).run(shareId, req.space.id)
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
  res.json({ subscriptions: active, telegramChatId: space.telegram_chat_id })
})

// ---------- telegram reminders ----------

const daysUntil = (iso) => {
  let d = DoranDate.fromEpochMs(Date.parse(iso)).startOf('day')
  const today = DoranDate.now().startOf('day')
  let guard = 0
  while (d.isBefore(today) && guard++ < 1000) d = d.addMonths(1)
  return Math.round((d.epochMs - today.epochMs) / 86_400_000)
}

async function sendTelegram(chatId, text) {
  if (!BOT_TOKEN) return
  try {
    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    })
  } catch (err) {
    console.error('telegram send failed:', err.message)
  }
}

// /start handler: reply with the chat id so users can paste it into settings
let lastUpdateId = 0
async function pollTelegram() {
  if (!BOT_TOKEN) return
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${BOT_TOKEN}/getUpdates?offset=${lastUpdateId + 1}&timeout=0`,
    )
    const data = await res.json()
    for (const u of data.result ?? []) {
      lastUpdateId = Math.max(lastUpdateId, u.update_id)
      const chatId = u.message?.chat?.id
      if (chatId && String(u.message?.text ?? '').startsWith('/start'))
        await sendTelegram(
          chatId,
          `شناسه چت شما: ${chatId}\nاین عدد رو در تنظیمات اشتراکینو وارد کن تا یادآوری روزانه بگیری.`,
        )
    }
  } catch (err) {
    console.error('telegram poll failed:', err.message)
  }
}

const fa = new Intl.NumberFormat('fa-IR')

async function runReminders() {
  if (!BOT_TOKEN) return
  const spaces = db.prepare(`SELECT * FROM spaces WHERE telegram_chat_id IS NOT NULL`).all()
  for (const space of spaces) {
    const subs = JSON.parse(space.subscriptions).filter((s) => !s.deleted && s.status === 'active')
    const due = subs.filter((s) => s.reminderDaysBefore >= daysUntil(s.nextRenewalDate))
    if (due.length === 0) continue
    const lines = due.map((s) => {
      const days = daysUntil(s.nextRenewalDate)
      const when = days <= 0 ? 'امروز' : days === 1 ? 'فردا' : `${fa.format(days)} روز دیگه`
      return `• ${s.name} — ${when} تمدید می‌شه`
    })
    await sendTelegram(
      space.telegram_chat_id,
      `یادآوری اشتراکینو:\n\n${lines.join('\n')}\n\nبرای مدیریت اشتراک‌ها به اپ سر بزن.`,
    )
  }
}

if (BOT_TOKEN) {
  cron.schedule(CRON, () => void runReminders())
  console.log(`reminder cron scheduled: ${CRON}`)
  // poll frequently so a fresh /start gets its chat-id reply within seconds
  const pollMs = Number(process.env.TELEGRAM_POLL_MS ?? 10_000)
  const poller = setInterval(() => void pollTelegram(), pollMs)
  void pollTelegram()
  console.log(`telegram /start poller scheduled: every ${pollMs}ms`)
}

// central error handler
app.use((err, _req, res, _next) => {
  console.error(err)
  res.status(500).json({ error: 'خطای داخلی سرور' })
})

app.listen(PORT, () => console.log(`eshterakino server on :${PORT}`))
