import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { DoranDate } from '@doranjs/core'
import {
  accountCallback,
  botReply,
  daysUntil,
  reminderMessage,
  createDispatcher,
  telegramPayload,
} from './bot.ts'

const db = new DatabaseSync(':memory:')
db.exec(
  'CREATE TABLE spaces (telegram_chat_id TEXT, subscriptions TEXT, reminder_times TEXT, telegram_link TEXT, telegram_link_expiry INTEGER); CREATE TABLE muted_chats (chat_id TEXT PRIMARY KEY)',
)
const now = DoranDate.now()
const iso = (date) => new Date(date.epochMs).toISOString()
const sub = {
  name: 'Test',
  status: 'active',
  currency: 'USD',
  amount: 9.99,
  nextRenewalDate: iso(now.addDays(6)),
}
db.prepare("INSERT INTO spaces VALUES ('12',?,'09:00,18:00',NULL,NULL)").run(
  JSON.stringify([
    sub,
    {
      ...sub,
      name: 'Later',
      nextRenewalDate: iso(now.addDays(7)),
      currency: 'EUR',
      amount: 120,
      billingCycle: 'yearly',
    },
    { ...sub, name: 'Hidden', deleted: true },
    { ...sub, name: 'Paused', status: 'paused' },
  ]),
)
const reply = (text, id = 12, type = 'private') =>
  botReply(db, { text, chat: { id, type } }, 'https://example.org')
test('private chat isolation and setup', () => {
  assert.equal(reply('/week', 12, 'group'), undefined)
  assert.doesNotMatch(reply('/week', 13).text, /Test/)
  assert.match(reply('/start', 13).text, /اتصال به تلگرام/)
})
test('keyboard and week boundary', () => {
  const week = reply(reply('/start').reply_markup.keyboard[0][0].text)
  assert.match(week.text, /Test/)
  assert.doesNotMatch(week.text, /Later|Hidden|Paused/)
  assert.doesNotMatch(reply('/list').text, /Later|Test/)
  assert.equal(reply('/cost').entities[0].url, 'https://example.org')
})
test('scheduled alert includes only active subscriptions in their own reminder window', () => {
  const due = { ...sub, reminderDaysBefore: 6 }
  const items = [
    due,
    { ...due, name: 'Paused', status: 'paused' },
    { ...due, name: 'Deleted', deleted: true },
    { ...due, name: 'Early', reminderDaysBefore: 5 },
  ]
  const alert = reminderMessage(items, 'https://example.org', now)
  assert.equal(alert.count, 1)
  assert.match(alert.text, /Test[\s\S]*۹٫۹۹ دلار/)
  assert.equal(reminderMessage(items.slice(1), 'https://example.org', now), null)
})
test('pause persists and resume button works', () => {
  reply('/pause')
  assert.equal(db.prepare('SELECT COUNT(*) n FROM muted_chats').get().n, 1)
  const menu = reply('/settings')
  assert.match(menu.text, /18:00/)
  reply(menu.reply_markup.keyboard[1][1].text)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM muted_chats').get().n, 0)
})
test('rolls old renewals by their actual cycle', () => {
  for (const [billingCycle, days] of [
    ['weekly', 6],
    ['custom', 4],
    ['monthly', now.addDays(-1).addMonths(1)],
    ['yearly', now.addDays(-1).addYears(1)],
  ]) {
    const expected =
      typeof days === 'number'
        ? days
        : Math.round((days.startOf('day').epochMs - now.startOf('day').epochMs) / 86400000)
    assert.equal(
      daysUntil({ billingCycle, customDays: 5, nextRenewalDate: iso(now.addDays(-1)) }, now),
      expected,
    )
  }
})
test('failed deliveries retry, successful slots never repeat and changed chats do not inherit retries', async () => {
  const space = { id: 1, telegram_chat_id: '12', reminder_times: '09:00,18:00' }
  let calls = 0
  const dispatch = createDispatcher(async () => ++calls === 2)
  const day = '2026-12-24'
  assert.equal(await dispatch(space, day, '08:59'), undefined)
  assert.equal(await dispatch(space, day, '09:00'), undefined)
  const key = await dispatch(space, day, '09:01')
  assert.equal(key, day + 'T09:00')
  await dispatch({ ...space, last_reminder_key: key }, day, '09:00')
  await dispatch(space, day, '09:02')
  assert.equal(calls, 2)
  await dispatch(space, day, '18:00')
  await dispatch({ ...space, telegram_chat_id: '33' }, day, '18:01')
  assert.equal(calls, 3)
})
test('private link expires, cannot replay and only binds from a private chat', () => {
  const code = 'a'.repeat(32)
  const start = '/start ' + code
  db.prepare("INSERT INTO spaces VALUES (NULL,'[]','07:00',?,?)").run(code, Date.now() - 1)
  assert.match(reply(start, 22).text, /منقضی/)
  db.prepare('UPDATE spaces SET telegram_link_expiry=? WHERE telegram_link=?').run(
    Date.now() + 60000,
    code,
  )
  assert.equal(reply(start, 22, 'group'), undefined)
  assert.match(reply(start, 22).text, /07:00/)
  assert.match(reply(start, 23).text, /منقضی/)
  assert.doesNotMatch(reply('/settings', 23).text, /07:00/)
})

test('single reminder has a bold title, Jalali date and one app button without a preview', () => {
  const server = {
    ...sub,
    name: 'سرور',
    amount: 350000,
    currency: 'IRT',
    nextRenewalDate: iso(now),
    reminderDaysBefore: 0,
  }
  const url = 'https://eshterakino.amiralibg.xyz'
  const alert = reminderMessage([server], url, now)
  const payload = telegramPayload('12', alert)
  assert.equal(
    payload.text,
    '🦉 تمدید «سرور»\n\nامروز، ' + now.format('D MMMM', { digits: 'persian' }) + ' · ۳۵۰٬۰۰۰ تومان',
  )
  assert.equal(payload.text.slice(0, payload.entities[0].length), '🦉 تمدید «سرور»')
  assert.deepEqual(payload.reply_markup.inline_keyboard, [[{ text: 'مدیریت اشتراک‌ها', url }]])
  assert.deepEqual(payload.link_preview_options, { is_disabled: true })
  assert.equal(payload.count, undefined)
  assert.equal(reminderMessage([server], 'http://localhost:8000', now).reply_markup, undefined)
})

test('digest keeps the nearest renewal first and treats service names as plain text', () => {
  const due = { ...sub, reminderDaysBefore: 7 }
  const alert = reminderMessage(
    [due, { ...due, name: 'A & B <test>\n🌱', nextRenewalDate: iso(now.addDays(1)) }],
    'https://example.org',
    now,
  )
  assert.match(alert.text, /فردا — A & B <test> 🌱.*\n• ۶ روز دیگر — Test/)
  assert.doesNotMatch(alert.text, /https?:/)
  assert.equal(alert.count, 2)
  assert.equal(alert.reply_markup.inline_keyboard.length, 1)
})

test('all commands disable previews and preserve the appropriate controls', () => {
  for (const msg of [
    reply('/start', 13),
    reply('/start'),
    reply('/settings'),
    reply('/week'),
    reply('/pause'),
    reply('/resume'),
  ]) {
    const payload = telegramPayload(msg.chatId, msg)
    assert.equal(payload.link_preview_options.is_disabled, true)
    assert.doesNotMatch(payload.text, /https?:/)
    if (payload.reply_markup.inline_keyboard) continue
    const [entity] = payload.entities
    assert.equal(entity.type, 'text_link')
    assert.equal(entity.url, 'https://example.org')
    assert.equal(payload.text.slice(entity.offset).length, entity.length)
  }
})

function addSpace(id, name) {
  db.prepare("INSERT INTO spaces VALUES (?,?,'11:00',NULL,NULL)").run(
    String(id),
    JSON.stringify([{ ...sub, name }]),
  )
}
function press(button, id, type = 'private', from = id) {
  return accountCallback(
    db,
    { message: { chat: { id, type } }, from: { id: from }, data: button.callback_data },
    'https://example.org',
  )
}
test('a lost account can be disconnected without its token and replaced via the usual private link', () => {
  addSpace(51, 'Old subscription')
  reply('/pause', 51)
  const menu = reply('/start', 51).reply_markup.keyboard
  const prompt = reply(menu[2][0].text, 51)
  assert.match(prompt.text, /Old subscription/)
  const confirm = prompt.reply_markup.inline_keyboard[0][0]
  assert.ok(Buffer.byteLength(confirm.callback_data) <= 64)
  assert.match(press(confirm, 51).text, /اتصال قطع شد/)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM muted_chats WHERE chat_id='51'").get().n, 0)
  assert.doesNotMatch(reply('/week', 51).text, /Old subscription/)
  assert.match(
    db
      .prepare(
        "SELECT subscriptions FROM spaces WHERE telegram_chat_id IS NULL AND subscriptions LIKE '%Old subscription%'",
      )
      .get().subscriptions,
    /Old subscription/,
  )
  const code = 'b'.repeat(32)
  db.prepare("INSERT INTO spaces VALUES (NULL,?,'13:00',?,?)").run(
    JSON.stringify([{ ...sub, name: 'New subscription' }]),
    code,
    Date.now() + 60000,
  )
  assert.match(reply('/start ' + code, 51).text, /13:00/)
  assert.match(press(confirm, 51).text, /معتبر نیست/)
  assert.match(reply('/week', 51).text, /New subscription/)
})
test('disconnect is scoped to the selected space, private chat and current confirmation', () => {
  addSpace(52, 'Keep me')
  addSpace(52, 'Remove me')
  addSpace(53, 'Separate chat')
  const menu = reply('/switch', 52)
  assert.match(menu.text, /Keep me/)
  assert.match(menu.text, /Remove me/)
  assert.doesNotMatch(menu.text, /Separate chat/)
  const confirm = press(menu.reply_markup.inline_keyboard[1][0], 52)
  assert.match(confirm.text, /Remove me/)
  const button = confirm.reply_markup.inline_keyboard[0][0]
  assert.equal(press(button, 52, 'group'), undefined)
  assert.equal(press(button, 52, 'private', 53), undefined)
  assert.match(press(button, 53).text, /معتبر نیست/)
  assert.match(reply('/week', 52).text, /Remove me/)
  const done = press(button, 52)
  assert.match(done.text, /بقیه/)
  assert.doesNotMatch(reply('/week', 52).text, /Remove me/)
  assert.match(reply('/week', 52).text, /Keep me/)
  assert.match(reply('/week', 53).text, /Separate chat/)
})
test('cancelled, superseded and expired controls cannot disconnect a space', (t) => {
  addSpace(54, 'Still connected')
  const first = reply('/unlink', 54).reply_markup.inline_keyboard
  press(first.at(-1)[0], 54)
  assert.match(press(first[0][0], 54).text, /معتبر نیست/)
  const stale = reply('/switch', 54).reply_markup.inline_keyboard[0][0]
  const current = reply('/switch', 54).reply_markup.inline_keyboard[0][0]
  assert.match(press(stale, 54).text, /معتبر نیست/)
  const later = Date.now() + 301000
  t.mock.method(Date, 'now', () => later)
  assert.match(press(current, 54).text, /معتبر نیست/)
  assert.match(reply('/week', 54).text, /Still connected/)
})
test('space selection pages do not lose the selection when going back', () => {
  for (let i = 1; i <= 9; i++) addSpace(55, 'Space ' + i)
  const page = reply('/switch', 55)
  const second = press(page.reply_markup.inline_keyboard[8][0], 55)
  assert.match(second.text, /Space 9/)
  const confirm = press(second.reply_markup.inline_keyboard[0][0], 55)
  assert.match(confirm.text, /Space 9/)
  assert.match(press(confirm.reply_markup.inline_keyboard[1][0], 55).text, /Space 9/)
})
