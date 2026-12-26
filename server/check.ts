/**
 * Checks the real mail and Telegram settings without opening the app.
 *
 *   npm run check                      only connects and reports
 *   npm run check -- you@example.com   also sends one test email
 *
 * Exits with 1 when something configured does not work. Never prints a secret.
 */
import nodemailer from 'nodemailer'
import { smtpOptions } from './auth.ts'

const env = process.env
let failed = false
const ok = (text) => console.log('  ✓ ' + text)
const note = (text) => console.log('  • ' + text)
const fail = (text) => {
  failed = true
  console.log('  ✗ ' + text)
}

async function checkMail(to) {
  console.log('\nEmail')
  if (!env.SMTP_HOST) {
    if (env.RESEND_API_KEY || env.EMAIL_WEBHOOK_URL) return note('SMTP is off. Resend or a webhook is in use and is not tested here.')
    return note('SMTP_HOST is empty. Locally the code shows on screen. In production, email sign-in answers 503.')
  }
  const from = env.EMAIL_FROM || env.SMTP_USER
  if (!from?.includes('@')) return fail('EMAIL_FROM must be an address you added to the mail server, like noreply@example.com.')
  const options = smtpOptions(env)
  const transport = nodemailer.createTransport(options)
  try {
    await transport.verify()
    ok(`Signed in to ${options.host}:${options.port}`)
  } catch (err) {
    return fail(`${options.host}:${options.port} refused: ${err.message}`)
  }
  if (!to) return note('Add an address to send a real test: npm run check -- you@example.com')
  try {
    const sent = await transport.sendMail({
      from,
      to,
      subject: 'تست ایمیل ماهول',
      text: 'اگه این ایمیل رو می‌بینی، ارسال ایمیل درست کار می‌کنه.',
    })
    ok(`Server accepted it for ${to}: ${sent.response}`)
    note('Nothing in the inbox? Check spam, then Liara developer mode, which accepts mail but never delivers it.')
  } catch (err) {
    fail('Not sent: ' + err.message)
  }
}

async function checkTelegram() {
  console.log('\nTelegram')
  if (!env.TELEGRAM_BOT_TOKEN) return note('TELEGRAM_BOT_TOKEN is empty, so reminders are off.')
  const call = async (method) => {
    const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      signal: AbortSignal.timeout(10000),
    })
    const data = await response.json()
    if (!data.ok) throw new Error(data.description)
    return data.result
  }
  try {
    const bot = await call('getMe')
    ok(`Token belongs to @${bot.username}`)
    const configured = (env.TELEGRAM_BOT_URL ?? '').trim().replace(/\/+$/, '').split(/[/@]/).pop()
    if (!configured) fail(`TELEGRAM_BOT_URL is empty, so the app may link to another bot. Set it to https://t.me/${bot.username}`)
    else if (configured.toLowerCase() !== bot.username.toLowerCase()) fail(`TELEGRAM_BOT_URL points at @${configured}, not @${bot.username}`)
    else ok('TELEGRAM_BOT_URL points at the same bot')
    const { url } = await call('getWebhookInfo')
    if (url) fail('A webhook is set on this bot, so polling cannot read messages. Call deleteWebhook first.')
    else ok('No webhook in the way')
  } catch (err) {
    // fetch errors can carry the request URL, and the token is part of it
    fail('Telegram did not answer: ' + String(err.message).replaceAll(env.TELEGRAM_BOT_TOKEN, '<token>'))
  }
  if (!/^https?:\/\/[^/]*\.[^/]+/.test(env.BASE_URL ?? '') || env.BASE_URL.includes('127.0.0.1'))
    note('BASE_URL is local, so messages arrive without the «مدیریت اشتراک‌ها» button. That is normal in development.')
}

await checkMail(process.argv[2])
await checkTelegram()
console.log(failed ? '\nSomething needs fixing.' : '\nDone.')
process.exitCode = failed ? 1 : 0
