import assert from 'node:assert/strict'
import test from 'node:test'
import { buildJsonExport, previewJsonImport } from './export.ts'
import { packParcel, unpackParcel, type MoveParcel } from './moveLink.ts'
import type { PaymentRecord, Settings, Subscription } from './types.ts'

const trial = { endsAt: '2027-01-03T00:00:00.000Z', firstPaidAmount: 9.5, cancelRemindDays: 2 }
const sub = {
  uid: 'a', id: 4, updatedAt: 10, name: 'اسپاتیفای 🎧', category: 'streaming', amount: 11.99, currency: 'USD',
  billingCycle: 'monthly', nextRenewalDate: '2027-01-01T00:00:00.000Z', reminderDaysBefore: 3, status: 'active',
  notes: 'حساب خانوادگی', trial,
} as Subscription
const settings = {
  key: 'app', persianDigits: true, usdRate: 1, eurRate: 1, manualRates: false, syncServer: '',
  syncKey: 'KEY-SECRET', deviceToken: 'TOKEN-SECRET', telegramChatId: 'CHAT-SECRET', accountEmail: 'me@secret.ir',
} as Settings

const parcel = (extra: Partial<MoveParcel> = {}): MoveParcel => ({ v: 1, data: buildJsonExport([sub], [], settings), ...extra })

test('a parcel survives the trip with Persian text, notes and the free trial', async () => {
  const back = await unpackParcel('https://mahowl.ir/move#' + (await packParcel(parcel({ code: 'once', synced: true }))))
  assert.equal(back?.code, 'once')
  const { newSubs } = previewJsonImport(JSON.stringify(back?.data), [], [])
  assert.equal(newSubs[0].name, sub.name)
  assert.equal(newSubs[0].notes, sub.notes)
  assert.deepEqual(newSubs[0].trial, trial)
  assert.equal(newSubs[0].updatedAt, 10)
})

test('no key, token, chat or email is ever inside the link', async () => {
  const back = await unpackParcel(await packParcel(parcel()))
  assert.doesNotMatch(JSON.stringify(back), /secret/i)
})

test('browsers without compression still make a link that others can open', async () => {
  const kept = globalThis.CompressionStream
  // @ts-expect-error simulating an older browser
  delete globalThis.CompressionStream
  try {
    const packed = await packParcel(parcel())
    assert.equal(packed[0], 'j')
    assert.equal((await unpackParcel(packed))?.data.subscriptions[0].name, sub.name)
  } finally {
    globalThis.CompressionStream = kept
  }
})

test('damaged, foreign or empty links are refused, not thrown', async () => {
  const good = await packParcel(parcel())
  for (const bad of ['', '#', 'https://mahowl.ir/move', good.slice(0, -20), 'x' + good, 'z!!!', 'jbnVsbA', 'jeyJ2IjoyfQ'])
    assert.equal(await unpackParcel(bad), null, bad.slice(0, 20))
})

test('a long history still fits in a link', async () => {
  const payments = Array.from({ length: 1500 }, (_, i) => ({
    uid: crypto.randomUUID(), idempotencyKey: 'a:' + i, subscriptionUid: 'a', subscriptionName: sub.name,
    scheduledDate: sub.nextRenewalDate, paidAt: sub.nextRenewalDate, previousRenewalDate: sub.nextRenewalDate,
    nextRenewalDate: sub.nextRenewalDate, amount: 5 + i, currency: 'USD', updatedAt: i,
  })) as PaymentRecord[]
  const back = await unpackParcel(await packParcel(parcel({ data: buildJsonExport([sub], payments, settings) })))
  assert.equal(back?.data.payments.length, 1500)
})

test('a broken trial in a file is dropped without losing the subscription', () => {
  const doc = { subscriptions: [{ ...sub, trial: { endsAt: 'nope' } }] }
  const { newSubs } = previewJsonImport(JSON.stringify(doc), [], [])
  assert.equal(newSubs.length, 1)
  assert.equal(newSubs[0].trial, undefined)
})
