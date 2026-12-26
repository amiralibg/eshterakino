/// <reference types="node" />
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DoranDate } from '@doranjs/core'
import type { PaymentRecord, Subscription } from './types.ts'
import { DEFAULT_SETTINGS } from './types.ts'
import { buildJsonExport, previewJsonImport } from './export.ts'
import {
  advanceByCycle,
  confirmedPaymentsInMonth,
  forecastNextDays,
  isAutoRolledOver,
  monthlyInToman,
  nextAfterPayment,
  parseISO,
  paymentIdempotencyKey,
  upcomingRenewal,
} from './renewal.ts'

const today = DoranDate.fromJalali(1403, 6, 31)
const iso = (day: DoranDate) => new Date(day.epochMs).toISOString()
const ymd = (day: DoranDate) => [day.year, day.month, day.day]
const sub: Subscription = {
  uid: 'vpn',
  updatedAt: 10,
  name: 'VPN',
  currency: 'IRT',
  amount: 120,
  category: 'software',
  billingCycle: 'monthly',
  nextRenewalDate: iso(today),
  status: 'active',
  reminderDaysBefore: 3,
}
const payment: PaymentRecord = {
  uid: 'p',
  updatedAt: 20,
  subscriptionUid: sub.uid,
  subscriptionName: sub.name,
  amount: sub.amount,
  currency: sub.currency,
  idempotencyKey: 'vpn:1403-06-31',
  scheduledDate: iso(today),
  paidAt: iso(today),
  previousRenewalDate: iso(today),
  nextRenewalDate: iso(DoranDate.fromJalali(1403, 7, 30)),
}

test('weekly, yearly and custom charges cross the Shahrivar boundary on the scheduled day', () => {
  assert.deepEqual(ymd(advanceByCycle(today, { billingCycle: 'weekly' })), [1403, 7, 7])
  assert.deepEqual(ymd(advanceByCycle(today, { billingCycle: 'yearly' })), [1404, 6, 31])
  assert.deepEqual(
    ymd(advanceByCycle(today, { billingCycle: 'custom', customDays: 32 })),
    [1403, 8, 2],
  )
  assert.deepEqual(
    ymd(advanceByCycle(today, { billingCycle: 'custom', customDays: 0 })),
    [1403, 7, 30],
  )
})

test('monthly and yearly renewals clamp at Mehr and both lengths of Esfand', () => {
  assert.deepEqual(ymd(parseISO(nextAfterPayment(sub, today))), [1403, 7, 30])
  assert.deepEqual(ymd(advanceByCycle(DoranDate.fromJalali(1402, 11, 30), sub)), [1402, 12, 29])
  assert.deepEqual(ymd(advanceByCycle(DoranDate.fromJalali(1403, 11, 30), sub)), [1403, 12, 30])
  const leapDay = DoranDate.fromJalali(1403, 12, 30)
  assert.deepEqual(ymd(advanceByCycle(leapDay, { billingCycle: 'yearly' })), [1404, 12, 29])
  assert.deepEqual(ymd(advanceByCycle(leapDay, { billingCycle: 'weekly' })), [1404, 1, 7])
})

test('rollover changes the forecast only, confirmation and undo change the paid total', () => {
  const stale: Subscription = {
    ...sub,
    billingCycle: 'weekly',
    nextRenewalDate: iso(today.addDays(-21)),
  }
  assert.ok(isAutoRolledOver(stale, today))
  assert.equal(isAutoRolledOver(sub, today), false)
  const due = upcomingRenewal(stale, today)
  assert.deepEqual(ymd(due), [1403, 6, 31])
  assert.equal(paymentIdempotencyKey(stale.uid, due), 'vpn:1403-06-31')
  assert.equal(confirmedPaymentsInMonth([], 1403, 6).count, 0)
  const paid = confirmedPaymentsInMonth(
    [payment, { ...payment, uid: 'next', paidAt: iso(today.addDays(1)) }],
    1403,
    6,
  )
  assert.equal(paid.count, 1)
  assert.equal(paid.tomanTotal, 120)
  const undone = confirmedPaymentsInMonth([{ ...payment, deleted: true }], 1403, 6)
  assert.equal(undone.count, 0)
  assert.equal(undone.tomanTotal, 0)
})

test('30-day forecast counts five weekly occurrences and one full annual charge, excluding inactive and deleted records', () => {
  const weekly: Subscription = { ...sub, billingCycle: 'weekly' }
  const yearly: Subscription = { ...sub, uid: 'annual', billingCycle: 'yearly', amount: 1200 }
  const rates = { usdRate: 100, eurRate: 110 }
  const forecast = forecastNextDays(
    [
      weekly,
      yearly,
      { ...sub, uid: 'paused', status: 'paused' },
      { ...sub, uid: 'cancelled', status: 'cancelled' },
      { ...sub, uid: 'deleted', deleted: true },
      { ...yearly, uid: 'later', nextRenewalDate: iso(today.addDays(30)) },
    ],
    rates,
    30,
    today,
  )
  assert.deepEqual(
    forecast.items.map((item) => item.daysLeft),
    [0, 0, 7, 14, 21, 28],
  )
  assert.equal(forecast.count, 6)
  assert.equal(forecast.totalToman, 1800)
  assert.equal(monthlyInToman(weekly, rates), 520)
  assert.equal(monthlyInToman(yearly, rates), 100)
  assert.notEqual(
    forecast.totalToman,
    monthlyInToman(weekly, rates) + monthlyInToman(yearly, rates),
  )
})

test('export and import drop credentials, Telegram links, deleted records and local IDs', () => {
  const secrets = {
    deviceToken: 'secret-value',
    syncKey: 'secret-value',
    telegramChatId: 'secret-value',
    telegram_link: 'secret-value',
    code_hash: 'secret-value',
  }
  const exported = buildJsonExport(
    [
      { ...sub, id: 7, ...secrets },
      { ...sub, deleted: true },
    ],
    [
      { ...payment, id: 2, ...secrets },
      { ...payment, deleted: true },
    ],
    { ...DEFAULT_SETTINGS, ...secrets },
  )
  assert.deepEqual(exported.subscriptions, [sub])
  assert.deepEqual(exported.payments, [payment])
  const preview = previewJsonImport(
    JSON.stringify({
      ...exported,
      ...secrets,
      subscriptions: [{ ...sub, ...secrets }],
      payments: [{ ...payment, ...secrets }],
      preferences: { ...exported.preferences, ...secrets },
    }),
    [],
    [],
  )
  assert.equal(preview.ok, true)
  assert.deepEqual(preview.newSubs, [sub])
  assert.deepEqual(preview.newPayments, [payment])
  for (const doc of [exported, preview])
    assert.doesNotMatch(
      JSON.stringify(doc),
      /secret-value|deviceToken|syncKey|telegramChatId|telegram_link|code_hash/,
    )
})

test('import preview reports malformed input, invalid rows, duplicates and newer edits', () => {
  for (const text of ['{', 'null', '{}', '{"subscriptions":false}']) {
    const result = previewJsonImport(text, [], [])
    assert.equal(result.ok, false)
    assert.ok(result.error)
  }
  const doc = {
    subscriptions: [
      sub,
      { ...sub, uid: 'same-details' },
      { ...sub, uid: 'changed', updatedAt: 40 },
      null,
    ],
    payments: [payment, { ...payment, uid: 'duplicate' }],
  }
  const preview = previewJsonImport(
    JSON.stringify(doc),
    [sub, { ...sub, uid: 'changed' }],
    [payment],
  )
  assert.equal(preview.duplicateSubs.length, 2)
  assert.equal(preview.skippedInvalidSubs, 1)
  assert.equal(preview.updatedSubs.length, 1)
  assert.equal(preview.duplicatePayments, 2)
  assert.equal(preview.newPayments.length, 0)
})
