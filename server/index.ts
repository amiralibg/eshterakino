import { DatabaseSync } from 'node:sqlite'
import cron from 'node-cron'
import { accountCallback, botReply, reminderMessage, createDispatcher, telegramPayload } from './bot.ts'
import { prune, trackServer } from './analytics.ts'
import { createApp } from './app.ts'

const PORT = Number(process.env.PORT ?? 8000)
const BASE_URL = process.env.BASE_URL ?? `http://localhost:${PORT}`
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? ''
const db = new DatabaseSync(process.env.DB_PATH ?? 'eshterakino.db')
const app = createApp({ db })

/** current HH:MM in the reminder timezone (container runs TZ=Asia/Tehran) */
function nowHHMM() {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: process.env.TZ ?? 'Asia/Tehran',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date())
}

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
    if (!response.ok) {
      const { description } = await response.json().catch(() => ({}))
      console.error('telegram request rejected:', method, description ?? response.status)
    }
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
let lastPollError = ''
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
    // A wrong token, a webhook or a second server on the same bot all land here.
    const problem = data.ok ? '' : (data.description ?? 'unknown error')
    if (problem && problem !== lastPollError) console.error('telegram poll rejected:', problem)
    lastPollError = problem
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

app.listen(PORT, () => console.log(`eshterakino server on :${PORT}`))
