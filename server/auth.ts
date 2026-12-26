import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import nodemailer from 'nodemailer'
import { hash, transaction } from './database.ts'
import { label } from './devices.ts'
import { clearSwitchMenu } from './bot.ts'

const SESSION = 'eshterakino_session'
const STATE = 'eshterakino_google_state'
const SESSION_MS = 30 * 86400000
const CODE_MS = 600000
const WINDOW_MS = 900000
const randomToken = () => randomBytes(32).toString('base64url')
const normalize = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '')
const validEmail = (email) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
const cookie = (req, name) =>
  req.headers.cookie
    ?.split(/;\s*/)
    .find((pair) => pair.startsWith(name + '='))
    ?.slice(name.length + 1)

export function ownedSpace(db, userId) {
  return db.prepare('SELECT * FROM spaces WHERE owner_user_id=?').get(userId)
}

function summary(db, user) {
  const space = ownedSpace(db, user.id)
  const count = (json) => JSON.parse(json).filter((item) => !item.deleted).length
  return {
    user,
    space:
      (space && {
        key: space.key,
        subCount: count(space.subscriptions),
        paymentCount: count(space.payments),
        lastBackupAt: space.last_backup_at,
        hasTelegram: Boolean(space.telegram_chat_id),
      }) ||
      null,
  }
}

function allowedSource(req, env, base) {
  const source = req.get('Origin') || req.get('Referer')
  if (!source) return env.NODE_ENV !== 'production' && !req.get('Sec-Fetch-Site')
  if (!URL.canParse(source)) return false
  const { origin, hostname, protocol } = new URL(source)
  if (!['http:', 'https:'].includes(protocol)) return false
  return (
    origin === new URL(base).origin ||
    origin === req.protocol + '://' + req.get('host') ||
    env.ALLOWED_ORIGIN?.split(',').includes(origin) ||
    (env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1', '[::1]'].includes(hostname))
  )
}

/** One place for the SMTP settings, shared by sign-in and `npm run check`. */
export function smtpOptions(env) {
  const port = Number(env.SMTP_PORT || 587)
  return {
    host: env.SMTP_HOST,
    port,
    secure: env.SMTP_SECURE ? env.SMTP_SECURE === 'true' : port === 465,
    ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS ?? '' } } : {}),
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  }
}

export function authRoutes(app, db, env, base, fetchImpl, smtpSend) {
  const smtpFrom = env.EMAIL_FROM || env.SMTP_USER
  const smtpConfigured = Boolean(env.SMTP_HOST && smtpFrom)
  const delivery = smtpConfigured
    ? 'smtp'
    : env.RESEND_API_KEY && env.EMAIL_FROM
      ? 'resend'
      : env.EMAIL_WEBHOOK_URL
        ? 'webhook'
        : 'preview'
  const smtpTransport =
    delivery === 'smtp' && !smtpSend
      ? nodemailer.createTransport(smtpOptions(env))
      : null
  const google = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
  const cookieOptions = (req) => ({
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: req.secure || base.startsWith('https://'),
  })

  function session(req, res, next, readOnly = false) {
    const token = cookie(req, SESSION)
    if (token) {
      // Even with permissive CORS, do not expose cookie-backed reads to an arbitrary origin.
      if ((req.method !== 'GET' || req.get('Origin')) && !allowedSource(req, env, base))
        return res.status(403).json({ error: 'درخواست از آدرس معتبری نیومده.' })
      req.sessionHash = hash(token)
      const row = db
        .prepare(
          `SELECT u.id,u.email,u.name,s.device_id FROM auth_sessions s JOIN users u ON u.id=s.user_id
        WHERE s.token_hash=? AND s.expires_at>?`,
        )
        .get(req.sessionHash, Date.now())
      if (row) {
        req.user = { id: row.id, email: row.email, name: row.name }
        req.currentDeviceId = row.device_id
        if (!readOnly)
          db.prepare('UPDATE auth_sessions SET last_seen_at=? WHERE token_hash=?').run(
            Date.now(),
            req.sessionHash,
          )
      }
    }
    next()
  }

  function requireUser(req, res, next) {
    session(
      req,
      res,
      () => {
        if (!req.user) return res.status(401).json({ error: 'اول وارد حساب کاربری شو.' })
        next()
      },
      req.route.path === '/api/account/attach-preview',
    )
  }

  function auth(req, res, next) {
    const unauthorized = () => res.status(401).json({ error: 'device token نامعتبر است' })
    if (req.headers.authorization !== undefined) {
      const token = req.headers.authorization.match(/^Bearer (.+)$/i)?.[1]
      const device =
        token &&
        db
          .prepare(
            'UPDATE devices SET last_seen_at=? WHERE token=? AND revoked_at IS NULL RETURNING id,space_id',
          )
          .get(Date.now(), token)
      if (!device) return unauthorized()
      req.currentDeviceId = device.id
      req.space = db.prepare('SELECT * FROM spaces WHERE id=?').get(device.space_id)
      return next()
    }
    session(req, res, () => {
      req.space = req.user && ownedSpace(db, req.user.id)
      if (!req.space) return unauthorized()
      next()
    })
  }

  function signIn(req, res, email, profile = null) {
    const now = Date.now()
    if (profile) {
      const existing = db
        .prepare('SELECT id,google_sub FROM users WHERE google_sub=? OR email=?')
        .all(profile.sub, email)
      if (
        existing.length > 1 ||
        (existing[0]?.google_sub && existing[0].google_sub !== profile.sub)
      )
        throw new Error('Google identity mismatch')
      if (existing.length)
        db.prepare('UPDATE users SET email=?,google_sub=?,name=coalesce(?,name) WHERE id=?').run(
          email,
          profile.sub,
          label(profile.name),
          existing[0].id,
        )
    }
    db.prepare(
      'INSERT INTO users(id,email,name,google_sub,created_at) VALUES (?,?,?,?,?) ON CONFLICT(email) DO NOTHING',
    ).run(randomUUID(), email, label(profile?.name), profile?.sub ?? null, now)
    const user = db.prepare('SELECT id,email,name FROM users WHERE email=?').get(email)
    const token = randomToken()
    db.prepare(
      'INSERT INTO auth_sessions(token_hash,user_id,label,created_at,expires_at,last_seen_at) VALUES (?,?,?,?,?,?)',
    ).run(hash(token), user.id, label(req.body?.deviceLabel), now, now + SESSION_MS, now)
    res.cookie(SESSION, token, { ...cookieOptions(req), maxAge: SESSION_MS })
    return user
  }

  app.get('/api/auth/providers', (_req, res) =>
    res.json({ email: true, emailDelivery: delivery, google }),
  )
  app.get('/api/auth/me', session, (req, res) =>
    res.json(
      req.user ? { authenticated: true, ...summary(db, req.user) } : { authenticated: false },
    ),
  )
  app.post('/api/auth/logout', session, (req, res) => {
    if (req.sessionHash)
      db.prepare('DELETE FROM auth_sessions WHERE token_hash=?').run(req.sessionHash)
    res.clearCookie(SESSION, cookieOptions(req)).json({ ok: true })
  })

  app.delete('/api/auth/account', requireUser, (req, res) => {
    const user = req.user
    transaction(db, () => {
      const space = ownedSpace(db, user.id)
      if (space && req.body?.deleteCloudData === true) {
        db.prepare('DELETE FROM backups WHERE space_id=?').run(space.id)
        db.prepare('DELETE FROM devices WHERE space_id=?').run(space.id)
        db.prepare('DELETE FROM move_codes WHERE space_id=?').run(space.id)
        db.prepare('DELETE FROM spaces WHERE id=? AND owner_user_id=?').run(space.id, user.id)
        if (space.telegram_chat_id) {
          clearSwitchMenu(space.telegram_chat_id)
          db.prepare(
            'DELETE FROM muted_chats WHERE chat_id=? AND NOT EXISTS (SELECT 1 FROM spaces WHERE telegram_chat_id=?)',
          ).run(space.telegram_chat_id, space.telegram_chat_id)
        }
      } else db.prepare('UPDATE spaces SET owner_user_id=NULL WHERE owner_user_id=?').run(user.id)
      db.prepare('DELETE FROM auth_sessions WHERE user_id=?').run(user.id)
      db.prepare('DELETE FROM email_otps WHERE email=?').run(user.email)
      db.prepare('DELETE FROM users WHERE id=?').run(user.id)
    })
    res.clearCookie(SESSION, cookieOptions(req)).json({ ok: true })
  })

  const requestsByIp = new Map()
  let cleanupAt = 0
  app.post('/api/auth/email/request', async (req, res, next) => {
    try {
      const email = normalize(req.body?.email)
      if (!validEmail(email)) return res.status(400).json({ error: 'نشانی ایمیل معتبر نیست.' })
      if (
        delivery === 'preview' &&
        env.NODE_ENV === 'production' &&
        env.ALLOW_DEV_OTP_PREVIEW !== 'true'
      )
        return res.status(503).json({ error: 'ارسال ایمیل هنوز فعال نیست.' })
      const now = Date.now()
      const cutoff = now - WINDOW_MS
      if (now >= cleanupAt) {
        for (const [ip, times] of requestsByIp) if (times.at(-1) <= cutoff) requestsByIp.delete(ip)
        db.prepare('DELETE FROM email_otps WHERE created_at<=?').run(cutoff)
        db.prepare('DELETE FROM auth_sessions WHERE expires_at<=?').run(now)
        cleanupAt = now + WINDOW_MS
      }
      const requests = (requestsByIp.get(req.ip) ?? []).filter((ts) => ts > cutoff)
      const id = randomUUID()
      const code = String(randomInt(1000000)).padStart(6, '0')
      const accepted =
        requests.length < 15 &&
        transaction(db, () => {
          if (
            db
              .prepare('SELECT count(*) n FROM email_otps WHERE email=? AND created_at>?')
              .get(email, cutoff).n >= 5
          )
            return false
          db.prepare('UPDATE email_otps SET used_at=? WHERE email=? AND used_at IS NULL').run(
            now,
            email,
          )
          db.prepare(
            'INSERT INTO email_otps(id,email,code_hash,expires_at,created_at) VALUES (?,?,?,?,?)',
          ).run(id, email, hash(id + ':' + code), now + CODE_MS, now)
          return true
        })
      if (!accepted)
        return res
          .status(429)
          .json({ error: 'درخواست‌های زیادی فرستادی. ۱۵ دقیقه دیگر دوباره امتحان کن.' })
      requestsByIp.set(req.ip, [...requests, now])
      const result = { ok: true, delivery, expiresInSec: CODE_MS / 1000 }
      if (delivery === 'preview') {
        console.log('Development OTP:', code)
        return res.json({ ...result, devCode: code })
      }
      const message = {
        to: email,
        subject: 'کد ورود به ماهول',
        text: 'کد ورودت به ماهول ' + code + ' است. این کد تا ۱۰ دقیقه اعتبار دارد.',
      }
      if (delivery === 'smtp') {
        const html = `<div dir="rtl" style="font-family:tahoma,arial,sans-serif;line-height:1.8;color:#111;max-width:460px;margin:0 auto;padding:24px"><h2 style="margin:0 0 12px;font-size:18px">کد ورود به ماهول</h2><p style="margin:0 0 16px">کد یک‌بارمصرف ورودت به ماهول:</p><p style="margin:0 0 16px;font-size:28px;font-weight:700;letter-spacing:6px;direction:ltr;text-align:center;background:#f4f2ff;border-radius:10px;padding:14px">${code}</p><p style="margin:0;font-size:13px;color:#555">این کد تا ۱۰ دقیقه اعتبار دارد. اگر تو این درخواست را ندادی، این ایمیل را نادیده بگیر.</p></div>`
        try {
          const send = smtpSend ?? ((mail) => smtpTransport.sendMail(mail))
          await send({ from: smtpFrom, ...message, html })
        } catch (err) {
          console.error('SMTP delivery failed:', err?.message ?? err)
          db.prepare('UPDATE email_otps SET used_at=? WHERE id=?').run(Date.now(), id)
          return res.status(502).json({ error: 'ارسال ایمیل انجام نشد. دوباره امتحان کن.' })
        }
        return res.json(result)
      }
      const resend = delivery === 'resend'
      try {
        const response = await fetchImpl(
          resend ? 'https://api.resend.com/emails' : env.EMAIL_WEBHOOK_URL,
          {
            method: 'POST',
            signal: AbortSignal.timeout(10000),
            redirect: 'error',
            headers: {
              'Content-Type': 'application/json',
              ...(resend ? { Authorization: 'Bearer ' + env.RESEND_API_KEY } : {}),
            },
            body: JSON.stringify(
              resend ? { ...message, from: env.EMAIL_FROM } : { ...message, code },
            ),
          },
        )
        if (!response.ok) throw new Error('Delivery failed')
      } catch {
        db.prepare('UPDATE email_otps SET used_at=? WHERE id=?').run(Date.now(), id)
        return res.status(502).json({ error: 'ارسال ایمیل انجام نشد. دوباره امتحان کن.' })
      }
      res.json(result)
    } catch (error) {
      next(error)
    }
  })

  app.post('/api/auth/email/verify', (req, res) => {
    const email = normalize(req.body?.email)
    const code = String(req.body?.code ?? '')
      .trim()
      .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) & 15))
    const result = transaction(db, () => {
      const now = Date.now()
      const otp = db
        .prepare(
          'SELECT * FROM email_otps WHERE email=? AND used_at IS NULL AND expires_at>? ORDER BY created_at DESC LIMIT 1',
        )
        .get(email, now)
      if (!otp) return 400
      if (otp.attempts >= 5) return 429
      if (
        !timingSafeEqual(
          Buffer.from(hash(otp.id + ':' + code), 'hex'),
          Buffer.from(otp.code_hash, 'hex'),
        )
      ) {
        db.prepare('UPDATE email_otps SET attempts=attempts+1 WHERE id=?').run(otp.id)
        return 400
      }
      db.prepare('UPDATE email_otps SET used_at=? WHERE id=?').run(now, otp.id)
      return signIn(req, res, email)
    })
    if (result === 429)
      return res.status(429).json({ error: 'تعداد تلاش‌ها بیش از حد مجاز است. کد تازه بگیر.' })
    if (result === 400) return res.status(400).json({ error: 'کد اشتباه است یا مهلتش تمام شده.' })
    res.json(summary(db, result))
  })

  const redirectUri = base + '/api/auth/google/callback'
  app.get('/api/auth/google/start', (req, res) => {
    if (!google) return res.status(503).json({ error: 'ورود با گوگل روی این سرور فعال نیست.' })
    const state = randomToken()
    const verifier = randomToken()
    db.prepare('DELETE FROM oauth_states WHERE expires_at<=?').run(Date.now())
    db.prepare('INSERT INTO oauth_states(state,code_verifier,expires_at) VALUES (?,?,?)').run(
      state,
      verifier,
      Date.now() + CODE_MS,
    )
    res.cookie(STATE, state, { ...cookieOptions(req), maxAge: CODE_MS })
    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    })
    res.redirect('https://accounts.google.com/o/oauth2/v2/auth?' + params)
  })
  app.get('/api/auth/google/callback', async (req, res) => {
    const fail = () => res.redirect(base + '/?auth=google_error')
    try {
      const { state, code } = req.query
      if (typeof state !== 'string') return fail()
      const row = db
        .prepare('DELETE FROM oauth_states WHERE state=? RETURNING code_verifier,expires_at')
        .get(state)
      if (
        !google ||
        !row ||
        row.expires_at <= Date.now() ||
        cookie(req, STATE) !== state ||
        typeof code !== 'string' ||
        !code
      )
        return fail()
      res.clearCookie(STATE, cookieOptions(req))
      const tokenResponse = await fetchImpl('https://oauth2.googleapis.com/token', {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
        redirect: 'error',
        body: new URLSearchParams({
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: redirectUri,
          code,
          code_verifier: row.code_verifier,
          grant_type: 'authorization_code',
        }),
      })
      if (!tokenResponse.ok) return fail()
      const token = (await tokenResponse.json()).access_token
      if (typeof token !== 'string' || !token) return fail()
      const info = await fetchImpl('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: 'Bearer ' + token },
        signal: AbortSignal.timeout(10000),
        redirect: 'error',
      })
      if (!info.ok) return fail()
      const profile = await info.json()
      const email = normalize(profile.email)
      if (
        profile.email_verified !== true ||
        typeof profile.sub !== 'string' ||
        !profile.sub ||
        !validEmail(email)
      )
        return fail()
      transaction(db, () => signIn(req, res, email, profile))
      res.redirect(base + '/?auth=google_ok')
    } catch {
      return fail()
    }
  })

  return { auth, requireUser }
}
