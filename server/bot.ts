import { DoranDate } from '@doranjs/core'

const labels = {
  '/week': '📅 هفت روز آینده',
  '/settings': '🕘 زمان یادآوری',
  '/pause': '🔕 توقف یادآوری‌ها',
  '/resume': '🔔 فعال‌سازی یادآوری‌ها',
}
const units = { IRT: 'تومان', USD: 'دلار', EUR: 'یورو' }
const fa = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 })

export function daysUntil(sub, now = DoranDate.now()) {
  const ms = Date.parse(sub.nextRenewalDate)
  if (!Number.isFinite(ms)) return Infinity
  let d = DoranDate.fromEpochMs(ms).startOf('day')
  const today = now.startOf('day')
  if (d.isBefore(today)) {
    if (sub.billingCycle === 'weekly' || sub.billingCycle === 'custom') {
      const step = sub.billingCycle === 'weekly' ? 7 : validStep(sub)
      const elapsed = Math.round((today.epochMs - d.epochMs) / 86400000)
      d = d.addDays(Math.ceil(elapsed / step) * step)
    } else {
      for (let i = 0; i < 1000 && d.isBefore(today); i++)
        d = sub.billingCycle === 'yearly' ? d.addYears(1) : d.addMonths(1)
    }
  }
  return Math.round((d.epochMs - today.epochMs) / 86400000)
}

function validStep(s) {
  return Number.isSafeInteger(s.customDays) && s.customDays > 0 ? s.customDays : 30
}

// Keep previews off at the transport boundary, including links inside user-entered names.
export function telegramPayload(chatId, { text, entities, reply_markup }) {
  return {
    chat_id: chatId,
    text,
    entities,
    reply_markup,
    link_preview_options: { is_disabled: true },
  }
}

function website(baseUrl) {
  if (!URL.canParse(baseUrl)) return
  const url = new URL(baseUrl)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !url.hostname.includes('.') ||
    url.hostname === '127.0.0.1'
  )
    return
  return baseUrl
}

function when(days) {
  return days === 0 ? 'امروز' : days === 1 ? 'فردا' : fa.format(days) + ' روز دیگر'
}

function serviceName(s) {
  return Array.from(String(s.name).replace(/\s+/g, ' ').trim()).slice(0, 80).join('')
}

function price(s) {
  return Number.isFinite(s.amount) && Object.hasOwn(units, s.currency)
    ? ' · ' + fa.format(s.amount) + ' ' + units[s.currency]
    : ''
}

function upcoming(subs, now) {
  return subs
    .filter((s) => s && s.status === 'active' && !s.deleted)
    .map((s) => ({ s, days: daysUntil(s, now) }))
    .filter(({ days }) => Number.isFinite(days) && days >= 0)
    .sort((a, b) => a.days - b.days)
}

function summary(title, items, baseUrl) {
  const lines = items
    .slice(0, 20)
    .map(({ s, days }) => `• ${when(days)} — ${serviceName(s)}${price(s)}`)
  if (items.length > 20) lines.push('و ' + fa.format(items.length - 20) + ' تمدید دیگر')
  return reminderCard(title, lines.join('\n'), baseUrl)
}

function reminderCard(title, body, baseUrl) {
  const url = website(baseUrl)
  return {
    text: title + '\n\n' + body,
    entities: [{ type: 'bold', offset: 0, length: title.length }],
    reply_markup: url ? { inline_keyboard: [[{ text: 'مدیریت اشتراک‌ها', url }]] } : undefined,
  }
}

export function reminderMessage(subscriptions, baseUrl, now = DoranDate.now()) {
  const due = upcoming(subscriptions, now).filter(({ s, days }) => days <= s.reminderDaysBefore)
  if (!due.length) return null
  if (due.length === 1) {
    const { s, days } = due[0]
    const date = now.addDays(days).format('D MMMM', { digits: 'persian' })
    return {
      ...reminderCard(`🦉 تمدید «${serviceName(s)}»`, `${when(days)}، ${date}${price(s)}`, baseUrl),
      count: 1,
    }
  }
  return {
    ...summary('🦉 ' + fa.format(due.length) + ' تمدید پیش رو', due, baseUrl),
    count: due.length,
  }
}

// Setup and settings need the reply keyboard, so use a named text link alongside it.
function withWebsite(text, label, baseUrl) {
  const url = website(baseUrl)
  if (!url) return { text }
  const prefix = text + '\n\n'
  return {
    text: prefix + label,
    entities: [{ type: 'text_link', offset: prefix.length, length: label.length, url }],
  }
}

export function botReply(db, message, baseUrl) {
  if (message?.chat?.type !== 'private' || !message.text) return
  const chatId = String(message.chat.id)
  const raw = message.text.trim()
  const command =
    Object.keys(labels).find((k) => labels[k] === raw) ?? raw.split(/[\s@]/)[0].toLowerCase()
  const link = raw.match(/^\/start\s+([A-Za-z0-9_-]{32})$/)
  if (link) {
    const changed = db
      .prepare(
        `UPDATE spaces SET telegram_chat_id=?, telegram_link=NULL, telegram_link_expiry=NULL
      WHERE telegram_link=? AND telegram_link_expiry>? AND telegram_chat_id IS NULL`,
      )
      .run(chatId, link[1], Date.now())
    if (!changed.changes)
      return {
        chatId,
        text: 'این لینک منقضی شده یا قبلاً استفاده شده. از تنظیمات اشتراکینو لینک تازه بگیر.',
      }
  }
  const spaces = db
    .prepare('SELECT subscriptions, reminder_times FROM spaces WHERE telegram_chat_id = ?')
    .all(chatId)
  if (!spaces.length)
    return {
      chatId,
      ...withWebsite(
        '🦉 برای دریافت یادآوری، در تنظیمات اشتراکینو همگام‌سازی را فعال کن و «اتصال به تلگرام» را بزن.',
        'باز کردن اشتراکینو',
        baseUrl,
      ),
      reply_markup: { remove_keyboard: true },
    }
  if (command === '/pause')
    db.prepare('INSERT OR IGNORE INTO muted_chats (chat_id) VALUES (?)').run(chatId)
  if (command === '/resume') db.prepare('DELETE FROM muted_chats WHERE chat_id = ?').run(chatId)
  const paused = !!db.prepare('SELECT 1 FROM muted_chats WHERE chat_id = ?').get(chatId)
  const rows = [['/week'], ['/settings', paused ? '/resume' : '/pause']]
  const reply = (text, label = 'مدیریت اشتراک‌ها') => ({
    chatId,
    ...withWebsite(text, label, baseUrl),
    reply_markup: {
      resize_keyboard: true,
      keyboard: rows.map((row) => row.map((k) => ({ text: labels[k] }))),
    },
  })
  if (link || command === '/settings' || command === '/pause' || command === '/resume') {
    const times = [...new Set(spaces.flatMap((s) => s.reminder_times.split(',')))].sort()
    return reply(
      (paused ? '🔕 یادآوری‌ها متوقف‌اند.' : '🔔 یادآوری‌ها فعال‌اند.') +
        '\nساعت‌ها به وقت تهران: ' +
        times.join('، '),
      'تغییر ساعت در اشتراکینو',
    )
  }
  if (command === '/week') {
    const items = upcoming(
      spaces.flatMap((s) => JSON.parse(s.subscriptions)),
      DoranDate.now(),
    ).filter(({ days }) => days < 7)
    return items.length
      ? { chatId, ...summary(labels['/week'], items, baseUrl) }
      : reply('در هفت روز آینده تمدیدی نداری.')
  }
  return reply(
    paused
      ? '🔕 یادآوری‌ها متوقف‌اند.'
      : '🦉 پیش از تمدید هر اشتراک، زمان و مبلغش را اینجا یادآوری می‌کنم.',
  )
}

// Call once per minute for each linked, unmuted space. A failed send stays eligible
// for two more ticks. Re-read the current subscriptions on each attempt.
export function createDispatcher(send) {
  const pending = new Map()
  const busy = new Set()
  return async (space, day, time, ms = Date.now()) => {
    const { id, telegram_chat_id: chat } = space
    if (busy.has(id)) return
    const times = space.reminder_times.split(',')
    const retry = pending.get(id)
    pending.delete(id)
    const slot = times.includes(time)
      ? { chat, day, time, expires: ms + 150000, attempt: 0 }
      : retry
    if (
      !slot ||
      slot.chat !== chat ||
      slot.day !== day ||
      slot.expires < ms ||
      !times.includes(slot.time)
    )
      return
    const key = day + 'T' + slot.time
    if (space.last_reminder_key === key) return
    busy.add(id)
    try {
      if (await send(space)) return key
      if (slot.attempt < 2) pending.set(id, { ...slot, attempt: slot.attempt + 1 })
    } finally {
      busy.delete(id)
    }
  }
}
