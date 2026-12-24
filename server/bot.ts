import { randomBytes } from 'node:crypto'
import { DoranDate } from '@doranjs/core'

const labels = {
  '/switch': '🔄 تغییر یا قطع اتصال',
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

// Only temporary button references leave the server. Neither device tokens nor
// sync keys are involved. A restart expires the menu without changing any links.
const menus = new Map()
const menuLifetime = 5 * 60_000
const pageSize = 8

export function clearSwitchMenu(chatId) {
  menus.delete(String(chatId))
}

function linkedSpaces(db, chatId) {
  return db
    .prepare(
      'SELECT rowid, subscriptions, reminder_times FROM spaces WHERE telegram_chat_id = ? ORDER BY rowid',
    )
    .all(chatId)
}

function describeSpace(space) {
  const subs = JSON.parse(space.subscriptions).filter((s) => s && !s.deleted)
  const names = subs
    .slice(0, 3)
    .map((s) => Array.from(serviceName(s)).slice(0, 22).join(''))
    .join('، ')
  const extra = subs.length > 3 ? ' و ' + fa.format(subs.length - 3) + ' مورد دیگر' : ''
  return (names || 'بدون اشتراک') + extra + ' · ' + space.reminder_times.split(',').join('، ')
}

function switchMenu(chatId, spaces, page = 0, selected) {
  const now = Date.now()
  for (const [id, menu] of menus) if (menu.expires <= now) menus.delete(id)
  const nonce = randomBytes(12).toString('hex')
  const rows = []
  const button = (text, action) => ({ text, callback_data: `account:${nonce}:${action}` })
  const options = new Map()
  const target = selected ?? (spaces.length === 1 ? spaces[0] : undefined)
  let text
  if (target) {
    text =
      'قطع اتصال این فضا؟\n\n' +
      describeSpace(target) +
      '\n\nیادآوری‌های این فضا متوقف می‌شن. اشتراک‌ها و اطلاعاتت حذف نمی‌شن. بعدش می‌تونی فضای جدید رو وصل کنی.'
    rows.push([button('تأیید قطع اتصال', 'confirm')])
    if (spaces.length > 1) rows.push([button('بازگشت', 'back')])
  } else {
    text = 'کدوم فضا رو می‌خوای از تلگرام جدا کنی؟'
    const start = page * pageSize
    spaces.slice(start, start + pageSize).forEach((space, i) => {
      const action = 'pick' + i
      options.set(action, space.rowid)
      const number = fa.format(start + i + 1)
      text += '\n\n' + number + '٫ ' + describeSpace(space)
      rows.push([button('فضای ' + number, action)])
    })
    if (page > 0) rows.push([button('صفحه قبل', 'prev')])
    if (start + pageSize < spaces.length) rows.push([button('صفحه بعد', 'next')])
  }
  rows.push([button('انصراف', 'cancel')])
  menus.set(chatId, { nonce, expires: now + menuLifetime, options, target: target?.rowid, page })
  return { chatId, text, reply_markup: { inline_keyboard: rows } }
}

export function accountCallback(db, query, baseUrl) {
  const chat = query?.message?.chat
  if (chat?.type !== 'private' || chat.id !== query.from?.id) return
  const chatId = String(chat.id)
  const match = /^account:([a-f0-9]{24}):(pick[0-7]|next|prev|back|confirm|cancel)$/.exec(
    query.data,
  )
  const menu = menus.get(chatId)
  const expired = {
    chatId,
    text: 'این گزینه دیگه معتبر نیست. برای مدیریت اتصال‌ها /switch رو بفرست.',
  }
  if (!match || !menu || menu.nonce !== match[1] || menu.expires <= Date.now()) return expired
  clearSwitchMenu(chatId)
  const action = match[2]
  if (action === 'cancel') return { chatId, text: 'اتصال‌ها تغییری نکردند.' }
  const spaces = linkedSpaces(db, chatId)
  if (!spaces.length) return expired
  if (['back', 'next', 'prev'].includes(action)) {
    const page = menu.page + (action === 'next' ? 1 : action === 'prev' ? -1 : 0)
    if (page < 0 || page * pageSize >= spaces.length) return expired
    return switchMenu(chatId, spaces, page)
  }
  if (menu.options.has(action)) {
    const target = spaces.find((s) => s.rowid === menu.options.get(action))
    return target ? switchMenu(chatId, spaces, menu.page, target) : expired
  }
  if (action !== 'confirm' || menu.target == null) return expired
  const result = db
    .prepare(
      `UPDATE spaces SET telegram_chat_id=NULL, telegram_link=NULL, telegram_link_expiry=NULL
    WHERE rowid=? AND telegram_chat_id=?`,
    )
    .run(menu.target, chatId)
  if (!result.changes) return expired
  const remaining = spaces.length - 1
  if (!remaining) db.prepare('DELETE FROM muted_chats WHERE chat_id=?').run(chatId)
  const status = remaining
    ? 'اتصال این فضا قطع شد. بقیهٔ اتصال‌ها تغییری نکردند.'
    : 'اتصال قطع شد. دیگه از این فضا یادآوری نمی‌گیری.'
  return {
    chatId,
    ...withWebsite(
      status +
        '\n\nبرای اتصال حساب جدید، در تنظیمات اشتراکینو وارد فضای جدید شو، «اتصال به تلگرام» رو بزن و لینک خصوصی رو باز کن. کلید یا توکن رو اینجا نفرست.',
      'باز کردن اشتراکینو',
      baseUrl,
    ),
    reply_markup: remaining ? undefined : { remove_keyboard: true },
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
  if (link) clearSwitchMenu(chatId)
  const spaces = linkedSpaces(db, chatId)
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
  if (command === '/switch' || command === '/unlink') return switchMenu(chatId, spaces)
  if (command === '/pause')
    db.prepare('INSERT OR IGNORE INTO muted_chats (chat_id) VALUES (?)').run(chatId)
  if (command === '/resume') db.prepare('DELETE FROM muted_chats WHERE chat_id = ?').run(chatId)
  const paused = !!db.prepare('SELECT 1 FROM muted_chats WHERE chat_id = ?').get(chatId)
  const rows = [['/week'], ['/settings', paused ? '/resume' : '/pause'], ['/switch']]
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
