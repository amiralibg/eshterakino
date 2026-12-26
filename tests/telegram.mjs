import assert from 'node:assert/strict'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { createApp } from '../server/app.ts'
import { botReply } from '../server/bot.ts'

const db = new DatabaseSync(':memory:')
const api = createApp({ db, env: { TELEGRAM_BOT_TOKEN: 'test', NODE_ENV: 'test' } }).listen(0, '127.0.0.1')
await once(api, 'listening')
const web = await createServer({ server: { host: '127.0.0.1', port: 0, proxy: {
  '/api': { target: 'http://127.0.0.1:' + api.address().port },
} } })
let browser
try {
  await web.listen()
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL })
  const errors = []
  for (const width of [1366, 375, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 820 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(7500)
    page.on('pageerror', e => errors.push(e.message))
    await page.route('**/api/nerkh/**', route => route.fulfill({ json: {} }))
    await page.goto(web.resolvedUrls.local[0])
    const button = name => page.getByRole('button', { name, exact: true })
    const telegram = button('فعال‌سازی یادآوری تلگرام')
    await telegram.waitFor()
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    await page.getByRole('radio', { name: 'سالانه' }).click()
    await page.getByText('برآورد سالانه').waitFor()
    await page.getByRole('radio', { name: 'ماهانه' }).click()
    await button('ماه').click()
    await page.getByText('امشب ماه کامله!').waitFor()
    for (let tap = 0; tap < 3; tap++) await button('بیدار کردن جغد').click()
    await page.getByText('تو هم شب‌بیداری؟').waitFor()
    await page.getByRole('checkbox', { name: 'فیلیمو' }).uncheck()
    await button('برگردوندن همه اشتراک‌ها').click()
    await button('پرداخت کردم').click()
    await button('برگردان').click()
    const count = () => db.prepare('SELECT COUNT(*) AS n FROM spaces').get().n
    const before = count()
    if (width === 320) {
      await page.route('**/api/telegram/availability', route => route.fulfill({ json: { available: false } }))
      await telegram.click()
      await page.getByText('ربات تلگرام روی این سرور فعال نیست.').waitFor()
      assert.equal(count(), before)
      await page.keyboard.press('Escape')
      await button('شروع بدون ثبت‌نام').click()
      await button('تنظیمات').click()
      await page.getByRole('button', { name: /یادآوری تلگرام/ }).click()
      await page.getByText('ربات تلگرام روی این سرور فعال نیست.').waitFor()
    } else {
      await telegram.click()
      const consent = button('فعال کردن همگام‌سازی و ساخت لینک')
      await consent.waitFor()
      assert.equal(count(), before)
      await consent.click()
      const link = page.getByRole('link', { name: 'باز کردن تلگرام' })
      const url = new URL(await link.getAttribute('href'))
      assert.equal(count(), before + 1)
      assert.equal(url.host, 't.me')
      assert.equal(await page.locator('dialog svg[role="img"]').isVisible(), width >= 640)
      const code = url.searchParams.get('start')
      assert.match(code, /^[\w-]{32}$/)
      botReply(db, { text: '/start ' + code, chat: { type: 'private', id: width } }, web.resolvedUrls.local[0])
      await page.getByText('تلگرامت وصله!').waitFor()
      await button('ادامه').click()
      await button('تنظیمات').waitFor()
    }
    if (width === 320) {
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
      await button('افزودن اشتراک').click()
      const grip = await page.locator('.sheet-grip').boundingBox()
      await page.mouse.move(160, grip.y + 10)
      await page.mouse.down()
      await page.mouse.move(160, grip.y + 130, { steps: 8 })
      await page.mouse.up()
      await page.locator('dialog[open]').waitFor({ state: 'hidden' })
      await page.getByRole('searchbox').fill('claude')
      await button('Claude Pro').click()
      await button('ثبت اولین اشتراک').click()
      await button('فعلا نه، روی همین دستگاه بمونه').click()
      await page.getByRole('button', { name: /تعیین بودجه/ }).click()
      await page.locator('#budget-cap').waitFor()
      await page.keyboard.press('Escape')
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    }
    await page.close()
    console.log('Passed at', width)
  }
  const login = await browser.newPage({ viewport: { width: 375, height: 812 } })
  login.setDefaultTimeout(7500)
  login.on('pageerror', e => errors.push(e.message))
  await login.route('**/api/nerkh/**', route => route.fulfill({ json: {} }))
  await login.goto(web.resolvedUrls.local[0])
  const click = name => login.getByRole('button', { name, exact: true }).click()
  await click('ورود یا ثبت‌نام')
  await login.locator('#auth-email').fill('reader@example.org')
  const delivery = login.waitForResponse(r => r.url().endsWith('/api/auth/email/request'))
  await click('دریافت کد ورود')
  const { devCode } = await (await delivery).json()
  await login.locator('#auth-otp').fill(devCode)
  await click('ادامه')
  await click('اتصال حساب')
  await login.getByRole('button', { name: 'حساب من' }).waitFor()
  await login.close()
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await web.close()
  api.close()
  db.close()
}
