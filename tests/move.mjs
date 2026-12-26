/** The whole move, in a real browser, between two real origins that share one server. */
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { createApp } from '../server/app.ts'

const OLD = 'http://127.0.0.1:5311'
const NEW = 'http://127.0.0.1:5312'
process.env.VITE_MOVE_FROM = OLD
process.env.VITE_MOVE_TO = NEW
const shots = process.env.SHOTS
const db = new DatabaseSync(':memory:')
const api = createApp({ db, env: { NODE_ENV: 'test', BASE_URL: NEW } }).listen(0, '127.0.0.1')
await once(api, 'listening')
const serve = (port) => createServer({ cacheDir: 'node_modules/.vite-' + port, server: { host: '127.0.0.1', port, strictPort: true, hmr: false,
  proxy: { '/api': { target: 'http://127.0.0.1:' + api.address().port } } } })
const sites = [await serve(5311), await serve(5312)]
let browser
const errors = []

const day = (n) => new Date(Date.now() + n * 864e5).toISOString()
const subs = [
  { uid: 'a', updatedAt: 5, name: 'اسپاتیفای', service: 'spotify', category: 'streaming', amount: 11.99, currency: 'USD', billingCycle: 'monthly', nextRenewalDate: day(5), reminderDaysBefore: 3, status: 'active', trial: { endsAt: day(5), cancelRemindDays: 2 } },
  { uid: 'b', updatedAt: 6, name: 'باشگاه', category: 'fitness', amount: 1800000, currency: 'IRT', billingCycle: 'monthly', nextRenewalDate: day(12), reminderDaysBefore: 3, status: 'paused', notes: 'شعبه ونک' },
  { uid: 'gone', updatedAt: 7, name: 'حذف‌شده', category: 'other', amount: 5, currency: 'IRT', billingCycle: 'monthly', nextRenewalDate: day(3), reminderDaysBefore: 3, status: 'active', deleted: true },
]
const payment = { uid: 'p', idempotencyKey: 'a:1', subscriptionUid: 'a', subscriptionName: 'اسپاتیفای', scheduledDate: day(-25), paidAt: day(-25), previousRenewalDate: day(-25), nextRenewalDate: day(5), amount: 11.99, currency: 'USD', updatedAt: 4 }

const idb = (page, write) => page.evaluate((write) => new Promise((ok, no) => {
  const open = indexedDB.open('eshterakino')
  open.onerror = no
  open.onsuccess = () => {
    const t = open.result.transaction(['subscriptions', 'payments', 'settings'], 'readwrite')
    const out = {}
    if (write) {
      write.subs.forEach((s) => t.objectStore('subscriptions').add(s))
      write.payments.forEach((p) => t.objectStore('payments').add(p))
      const settings = t.objectStore('settings')
      settings.get('app').onsuccess = (e) => settings.put({ ...e.target.result, onboardingDone: true, ...write.settings })
    } else {
      t.objectStore('subscriptions').getAll().onsuccess = (e) => { out.subs = e.target.result }
      t.objectStore('payments').getAll().onsuccess = (e) => { out.payments = e.target.result }
      t.objectStore('settings').get('app').onsuccess = (e) => { out.settings = e.target.result }
    }
    t.oncomplete = () => { open.result.close(); ok(out) }
  }
}), write)

async function visitor(settings, width = 390) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] })
  const page = await context.newPage()
  page.setDefaultTimeout(9000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/api/nerkh/**', (route) => route.fulfill({ json: {} }))
  if (settings) {
    // ?move keeps an empty browser at the old address long enough to give it a list
    await page.goto(OLD + '/?move=1')
    await page.getByRole('heading', { name: 'توی این مرورگر فهرستی نیست' }).first().waitFor()
    await idb(page, { subs, payments: [payment], settings })
    await page.goto(OLD)
  }
  const button = (name) => page.getByRole('button', { name, exact: true })
  return { page, button, context, shot: (name) => shots && page.screenshot({ path: `${shots}/${name}.png` }) }
}
const send = (v) => v.page.getByRole('button', { name: /بردن فهرستم به/ }).click()
const arrive = (v) => v.page.getByRole('heading', { name: 'رسیدی!' }).last().waitFor()

try {
  await Promise.all(sites.map((s) => s.listen()))
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL })

  // 1. Nothing here: straight to the new address, path kept, share links too
  let v = await visitor()
  await v.page.goto(OLD + '/welcome?utm_source=x')
  await v.page.waitForURL(NEW + '/welcome?utm_source=x')
  await v.page.getByRole('button', { name: 'از اشتراکینو میای؟ فهرستت رو بیار' }).waitFor()
  await v.page.goto(OLD + '/s/abcdef')
  await v.page.waitForURL(NEW + '/s/abcdef')
  console.log('ok  visitors without a list are redirected')

  // 2. A guest: one tap, nothing on the server, everything arrives
  v = await visitor({ accent: 'mint', monthlyBudgetToman: 4000000 })
  const requests = []
  v.page.on('request', (r) => r.url().includes('/api/') && requests.push(r.method() + ' ' + new URL(r.url()).pathname + ' ' + (r.postData() ?? '')))
  await v.page.getByRole('heading', { name: 'ماهول آدرس جدید داره' }).last().waitFor()
  await v.page.waitForTimeout(400)
  await v.shot('1-old-dialog')
  await v.page.evaluate(() => localStorage.setItem('eshterakino:analytics', 'off'))
  await send(v)
  await arrive(v)
  await v.page.waitForTimeout(300)
  await v.shot('2-new-arrived')
  assert.equal(v.page.url(), NEW + '/')
  let here = await idb(v.page)
  assert.deepEqual(here.subs.map((s) => s.uid).sort(), ['a', 'b'])
  assert.equal(here.subs.find((s) => s.uid === 'a').trial.cancelRemindDays, 2)
  assert.equal(here.subs.find((s) => s.uid === 'b').notes, 'شعبه ونک')
  assert.equal(here.payments.length, 1)
  assert.equal(here.settings.accent, 'mint')
  assert.equal(here.settings.monthlyBudgetToman, 4000000)
  assert.equal(await v.page.evaluate(() => localStorage.getItem('eshterakino:analytics')), 'off')
  assert.equal(db.prepare('SELECT count(*) n FROM spaces').get().n, 0)
  assert.ok(!requests.some((r) => r.includes('باشگاه')), 'a guest list reached the server')
  await v.button('دیدن اشتراک‌هام').click()
  await v.page.locator('.sky-star').first().waitFor()
  await v.shot('3-new-panel')
  await v.page.goBack().catch(() => {})
  assert.ok(!v.page.url().includes('#'), 'the list stayed in history')
  console.log('ok  guest moved with one tap, nothing sent to the server')

  // 3. Old address afterwards: list kept, banner changed, second trip adds nothing
  await v.page.goto(OLD)
  await v.page.getByText('از این به بعد همون‌جا ادامه بده').waitFor()
  await v.shot('4-old-banner')
  assert.equal((await idb(v.page)).subs.length, 3)
  await v.button('انتقال دوباره').click()
  await send(v)
  await v.page.getByRole('heading', { name: 'این فهرست رو اضافه کنیم؟' }).last().waitFor()
  await v.shot('5-new-confirm')
  await v.button('اضافه کن').click()
  await arrive(v)
  here = await idb(v.page)
  assert.equal(here.subs.length, 2)
  assert.equal(here.payments.length, 1)
  console.log('ok  moving twice asks first and duplicates nothing')

  // 4. Synced: the new address gets its own token, the key never travels
  const space = await (await fetch(`http://127.0.0.1:${api.address().port}/api/spaces`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json()
  db.prepare("UPDATE spaces SET telegram_chat_id='77'").run()
  v = await visitor({ deviceToken: space.deviceToken, syncKey: space.key, telegramChatId: '77' }, 1280)
  await v.page.getByText('همگام‌سازی و تلگرامت هم وصل می‌مونه').waitFor()
  await v.shot('6-old-desktop')
  await v.page.getByRole('button', { name: 'کپی لینک انتقال' }).click()
  await v.page.getByText('لینک رو بچسبون').waitFor()
  const link = await v.page.evaluate(() => navigator.clipboard.readText())
  assert.ok(link.startsWith(NEW + '/move#z'))
  assert.ok(!link.includes(space.key) && !link.includes(space.deviceToken))
  await send(v)
  await arrive(v)
  await v.page.getByText('همگام‌سازی هم وصله.').waitFor()
  here = await idb(v.page)
  assert.equal(here.settings.syncKey, space.key)
  assert.notEqual(here.settings.deviceToken, space.deviceToken)
  assert.equal(here.settings.telegramChatId, '77')
  console.log('ok  synced list stays synced with its own token')

  // 5. The copied link, pasted in another browser: always asks, then works
  const paste = await visitor()
  await paste.page.goto(NEW)
  await paste.button('از اشتراکینو میای؟ فهرستت رو بیار').click()
  await paste.shot('7-new-paste')
  await paste.page.locator('#move-link').fill('https://example.com/nonsense')
  await paste.button('آوردن').click()
  await paste.page.getByText('لینک ناقصه یا خراب شده').waitFor()
  await paste.button('امتحان دوباره').click()
  await paste.page.locator('#move-link').fill(link)
  await paste.button('آوردن').click()
  await paste.page.getByText('فقط اگه خودت این لینک رو ساختی').waitFor()
  await paste.button('اضافه کن').click()
  await arrive(paste)
  assert.equal((await idb(paste.page)).subs.length, 2)
  console.log('ok  pasted link asks first; damaged link explains itself')

  // 6. A crafted link opened from anywhere else never imports by itself
  const target = await visitor()
  await target.page.goto(link)
  await target.page.getByRole('heading', { name: 'این فهرست رو اضافه کنیم؟' }).last().waitFor()
  assert.equal((await idb(target.page)).subs.length, 0)
  await target.button('نه، بی‌خیال').click()
  await target.button('شروع بدون ثبت‌نام').waitFor()
  assert.equal((await idb(target.page)).subs.length, 0)
  console.log('ok  a link from elsewhere cannot add anything unasked')

  // 7. Server down for a synced user: explain, stay, do not lose sync quietly
  v = await visitor({ deviceToken: space.deviceToken, syncKey: space.key })
  await v.page.route('**/api/move', (route) => route.abort())
  await send(v)
  await v.page.getByText('لینک آماده نشد').waitFor()
  assert.ok(v.page.url().startsWith(OLD))
  console.log('ok  an unreachable server stops the move with a message')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await Promise.all(sites.map((s) => s.close()))
  api.close()
  db.close()
}
