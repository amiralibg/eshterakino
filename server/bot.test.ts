import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { DoranDate } from '@doranjs/core'
import { botReply, daysUntil, reminderMessage, createDispatcher } from './bot.ts'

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
  assert.match(reply('/start', 13).text, /13/)
})
test('keyboard and week boundary', () => {
  const week = reply(reply('/start').reply_markup.keyboard[0][0].text)
  assert.match(week.text, /Test/)
  assert.doesNotMatch(week.text, /Later|Hidden|Paused/)
  assert.doesNotMatch(reply('/list').text, /Later|Test/)
  assert.match(reply('/cost').text, /https:\/\/example.org/)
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
  assert.match(alert.text, /Test.*۹٫۹۹ دلار/)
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
