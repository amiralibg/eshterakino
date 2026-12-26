import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { botReply } from './bot.ts'
import { createApp } from './app.ts'

const email = 'reader@example.org'
const bearer = (token) => ({ authorization: 'Bearer ' + token })
const cookie = (response) => ({ cookie: response.headers.get('set-cookie').split(';')[0] })

async function fixture(t, options = {}) {
  const db = options.db ?? new DatabaseSync(':memory:')
  const env = { NODE_ENV: 'test', BASE_URL: 'http://localhost:5173', ...options.env }
  const app = createApp({ db, env, fetchImpl: options.fetchImpl, smtpSend: options.smtpSend })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    db.close()
  })
  const base = 'http://127.0.0.1:' + server.address().port
  async function request(path, method = 'GET', body, headers = {}, status = 200) {
    const response = await fetch(base + path, {
      method,
      redirect: 'manual',
      headers: { 'content-type': 'application/json', origin: env.BASE_URL, ...headers },
      body: JSON.stringify(body),
    })
    const text = await response.text()
    assert.equal(response.status, status, method + ' ' + path + ' → ' + text)
    return { headers: response.headers, data: text && status !== 302 ? JSON.parse(text) : null }
  }
  async function login(address = email) {
    const { data } = await request('/api/auth/email/request', 'POST', { email: address })
    return cookie(
      await request('/api/auth/email/verify', 'POST', { email: address, code: data.devCode }),
    )
  }
  async function space() {
    const { data } = await request('/api/spaces', 'POST', { deviceLabel: 'Desktop' }, {}, 201)
    return { ...data, headers: bearer(data.deviceToken) }
  }
  return { db, request, login, space }
}

test('migrations preserve a legacy space, Telegram link, key and existing device', async (t) => {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE spaces(id TEXT PRIMARY KEY, key TEXT UNIQUE, subscriptions TEXT DEFAULT '[]',
      share_id TEXT, telegram_chat_id TEXT, telegram_link TEXT);
    CREATE TABLE devices(token TEXT PRIMARY KEY, space_id TEXT, created_at INTEGER);
    INSERT INTO spaces(id,key,telegram_link) VALUES ('old','abcd1234','private');
    INSERT INTO devices VALUES ('legacy','old',42);
  `)
  const { request } = await fixture(t, { db })
  const old = bearer('legacy')
  const { data } = await request('/api/subscriptions', 'GET', undefined, old)
  assert.deepEqual(data.payments, [])
  assert.equal(db.prepare('SELECT telegram_link FROM spaces').get().telegram_link, 'private')
  const { data: list } = await request('/api/devices', 'GET', undefined, old)
  assert.equal(list.devices[0].id, createHash('sha256').update('legacy').digest('hex').slice(0, 12))
  await request('/api/devices', 'POST', { key: 'ABCD1234' }, {}, 201)
  await request('/health')
})

test('email sign-in normalizes address and Persian digits, protects cookies, and logout ends the session', async (t) => {
  const { request, db } = await fixture(t)
  assert.deepEqual((await request('/api/auth/providers')).data, {
    email: true,
    emailDelivery: 'preview',
    google: false,
  })
  await request('/api/auth/google/start', 'GET', undefined, {}, 503)
  assert.deepEqual((await request('/api/auth/me')).data, { authenticated: false })
  await request('/api/auth/email/request', 'POST', { email: 'bad' }, {}, 400)
  const { data } = await request('/api/auth/email/request', 'POST', {
    email: ' READER@example.org ',
  })
  assert.match(data.devCode, /^\d{6}$/)
  assert.equal(data.expiresInSec, 600)
  const code = data.devCode.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])
  const signed = await request('/api/auth/email/verify', 'POST', { email, code })
  assert.equal(signed.data.user.email, email)
  assert.equal(signed.data.space, null)
  const header = signed.headers.get('set-cookie')
  assert.match(header, /eshterakino_session=[\w-]{43}; Max-Age=2592000; Path=\//)
  assert.match(header, /HttpOnly; SameSite=Lax/)
  const session = cookie(signed)
  assert.equal(
    db.prepare('SELECT token_hash FROM auth_sessions').get().token_hash,
    createHash('sha256').update(session.cookie.split('=')[1]).digest('hex'),
  )
  assert.deepEqual((await request('/api/auth/me', 'GET', undefined, session)).data, {
    authenticated: true,
    ...signed.data,
  })
  await request('/api/auth/email/verify', 'POST', { email, code }, {}, 400)
  await request('/api/auth/logout', 'POST', {}, { ...session, origin: 'https://bad.example' }, 403)
  await request('/api/auth/logout', 'POST', {}, session)
  assert.deepEqual((await request('/api/auth/me', 'GET', undefined, session)).data, {
    authenticated: false,
  })
})

test('old, expired and locked codes fail and rolling email and IP limits apply', async (t) => {
  const { request, db } = await fixture(t)
  const send = async (address = email, status = 200) =>
    (await request('/api/auth/email/request', 'POST', { email: address }, {}, status)).data.devCode
  const verify = (code, status) =>
    request('/api/auth/email/verify', 'POST', { email, code }, {}, status)
  const first = await send()
  db.exec('UPDATE email_otps SET expires_at=1')
  await verify(first, 400)
  const second = await send()
  const valid = await send()
  await verify(second === valid ? 'wrong' : second, 400)
  for (let i = 1; i < 5; i++) await verify(valid === '000000' ? '111111' : '000000', 400)
  await verify(valid, 429)
  await send()
  await send()
  await send(email, 429)
  for (let i = 0; i < 10; i++) await send('other' + i + '@example.org')
  await send('overflow@example.org', 429)
})

const sub = (uid, updatedAt = 10, name = uid) => ({
  uid,
  name,
  updatedAt,
  status: 'active',
  amount: 20,
})
const pay = (uid, updatedAt = 10, idempotencyKey = 's:1403-01-01') => ({
  uid,
  updatedAt,
  idempotencyKey,
  amount: 20,
  subscriptionUid: 's',
})
const active = (items) => items.filter((item) => !item.deleted)
const noSecrets = (data) =>
  assert.doesNotMatch(JSON.stringify(data), /deviceToken|telegram_link|code_hash|secret-value/)

test('two devices converge after a duplicate payment, stale sync, undo and revocation', async (t) => {
  const { request, space } = await fixture(t)
  const { key, headers: first } = await space()
  const second = bearer(
    (await request('/api/devices', 'POST', { key, deviceLabel: 'Phone' }, {}, 201)).data
      .deviceToken,
  )
  const sync = async (headers, payments) =>
    (await request('/api/subscriptions', 'PUT', { subscriptions: [sub('s')], payments }, headers))
      .data
  await sync(first, [pay('a')])
  const merged = await sync(second, [pay('b', 12)])
  assert.deepEqual(active(merged.payments), [pay('b', 12)])
  assert.ok(merged.payments.find((p) => p.uid === 'a').deleted)
  assert.deepEqual((await sync(first, [pay('a')])).payments, merged.payments)
  assert.deepEqual((await sync(first, undefined)).payments, merged.payments)
  await sync(second, [{ ...pay('b', 13), deleted: true }])
  const undone = await sync(first, merged.payments)
  assert.equal(undone.payments.length, 2)
  assert.ok(undone.payments.every((p) => p.deleted))
  const { devices } = (await request('/api/devices', 'GET', undefined, first)).data
  noSecrets(devices)
  assert.equal(devices.length, 2)
  const desktop = devices.find((d) => d.current)
  assert.equal(desktop.label, 'Desktop')
  await request('/api/devices/' + desktop.id, 'DELETE', {}, first, 400)
  const phone = devices.find((d) => !d.current)
  await request('/api/devices/' + phone.id, 'DELETE', {}, (await space()).headers, 404)
  await request('/api/devices/' + phone.id, 'DELETE', {}, first)
  await request('/api/subscriptions', 'GET', undefined, second, 401)
  assert.equal((await request('/api/devices', 'GET', undefined, first)).data.devices.length, 1)
})

test('synced deletion creates a scoped recovery point and restoring wins over stale devices', async (t) => {
  const { request, space } = await fixture(t)
  const { headers, key } = await space()
  const other = (await space()).headers
  const send = (subscriptions, payments) =>
    request('/api/subscriptions', 'PUT', { subscriptions, payments }, headers)
  const future = Date.now() + 100000
  await send([sub('s')], [pay('p')])
  const removed = { ...sub('s', future), deleted: true }
  const deleted = await send(
    [removed, sub('new')],
    [{ ...pay('p', future), deleted: true }, pay('extra', 10, 'extra')],
  )
  const list = async () => (await request('/api/backups', 'GET', undefined, headers)).data.backups
  const [backup] = await list()
  assert.equal(backup.reason, 'before_delete')
  assert.equal(deleted.data.lastBackupAt, backup.createdAt)
  const root = '/api/backups/' + backup.id
  await request(root + '/preview', 'GET', undefined, other, 404)
  await request(root + '/restore', 'POST', {}, other, 404)
  const fresh = bearer((await request('/api/devices', 'POST', { key }, {}, 201)).data.deviceToken)
  const preview = (await request(root + '/preview', 'GET', undefined, fresh)).data
  noSecrets(preview)
  assert.equal(preview.diff.restoredSubs, 1)
  assert.equal(preview.diff.removedSubs, 1)
  assert.deepEqual(preview.sampleNames, ['s'])
  const restored = (await request(root + '/restore', 'POST', {}, fresh)).data
  assert.equal(restored.restoredVersion, backup.version)
  assert.deepEqual(
    active(restored.subscriptions).map((s) => s.uid),
    ['s'],
  )
  assert.deepEqual(
    active(restored.payments).map((p) => p.uid),
    ['p'],
  )
  assert.ok(restored.subscriptions.find((s) => s.uid === 's').updatedAt > future)
  assert.ok(restored.payments.find((s) => s.uid === 'p').updatedAt > future)
  assert.equal((await list())[0].reason, 'pre_restore')
  const stale = await send(deleted.data.subscriptions, deleted.data.payments)
  assert.deepEqual(stale.data.subscriptions, restored.subscriptions)
  assert.deepEqual(stale.data.payments, restored.payments)
  for (let i = 0; i < 31; i++) await request('/api/backups', 'POST', {}, headers)
  const backups = await list()
  assert.equal(backups.length, 30)
  assert.equal(backups[0].version, backup.version + 32)
  assert.equal(backups[0].reason, 'manual')
})

test('attach preview is read-only, resolves both directions and retry keeps data and devices unique', async (t) => {
  const { request, login, space, db } = await fixture(t)
  const { headers, key, deviceToken } = await space()
  await request(
    '/api/subscriptions',
    'PUT',
    {
      subscriptions: [
        sub('cloud'),
        sub('a', 30, 'old A'),
        sub('b', 10, 'old B'),
        { ...sub('gone', 90), deleted: true },
      ],
      payments: [pay('cloud'), pay('shared', 20, 'same')],
    },
    headers,
  )
  const session = await login()
  const input = {
    existingSyncKey: key,
    existingDeviceToken: deviceToken,
    deviceLabel: 'Laptop',
    subscriptions: [
      {
        ...sub('local'),
        deviceToken: 'secret-value',
        telegram_link: 'secret-value',
        code_hash: 'secret-value',
      },
      sub('a', 10, 'new A'),
      sub('b', 30, 'new B'),
      sub('gone', 20),
    ],
    payments: [pay('local', 20, 'other'), pay('shared2', 30, 'same')],
  }
  const preview = '/api/account/attach-preview'
  const commit = '/api/account/attach-commit'
  await request(preview, 'POST', input, {}, 401)
  await request(preview, 'POST', { existingSyncKey: 'invalid' }, session, 404)
  const before = db.prepare('SELECT total_changes() n').get().n
  const { data } = await request(preview, 'POST', input, session)
  assert.equal(db.prepare('SELECT total_changes() n').get().n, before)
  noSecrets(data)
  assert.equal(data.targetSpaceKey, key)
  assert.deepEqual(data.localOnlySubs, [sub('local')])
  assert.deepEqual(data.cloudOnlySubs, [sub('cloud')])
  assert.deepEqual(
    data.conflicts.map((c) => c.uid),
    ['a', 'b'],
  )
  assert.equal(data.totalSubsAfterMerge, 4)
  assert.equal(data.localOnlyPaymentsCount, 1)
  assert.equal(data.cloudOnlyPaymentsCount, 1)
  assert.equal(data.totalPaymentsAfterMerge, 3)
  const body = { ...input, resolutions: { a: 'local', b: 'cloud' } }
  const attached = (await request(commit, 'POST', body, session)).data
  assert.equal(attached.deviceToken, deviceToken)
  assert.equal(attached.syncKey, key)
  assert.deepEqual(
    active(attached.subscriptions).map((s) => s.name),
    ['cloud', 'new A', 'old B', 'local'],
  )
  assert.ok(
    attached.subscriptions.filter((s) => ['a', 'b'].includes(s.uid)).every((s) => s.updatedAt > 30),
  )
  assert.equal(active(attached.payments).length, 3)
  assert.deepEqual((await request(commit, 'POST', body, session)).data, attached)
  assert.equal((await request('/api/devices', 'GET', undefined, session)).data.devices.length, 1)
  assert.equal(
    (await request('/api/backups', 'GET', undefined, headers)).data.backups[0].reason,
    'pre_merge',
  )
  assert.deepEqual(
    (await request('/api/subscriptions', 'GET', undefined, headers)).data.payments,
    attached.payments,
  )
  const summary = (await request('/api/auth/me', 'GET', undefined, session)).data.space
  assert.deepEqual(summary, {
    key,
    subCount: 4,
    paymentCount: 3,
    lastBackupAt: attached.lastBackupAt,
    hasTelegram: false,
  })
  const stranger = await login('someone@example.org')
  for (const path of [preview, commit]) {
    await request(path, 'POST', { existingSyncKey: key }, stranger, 403)
    const refused = await request(path, 'POST', input, stranger, 403)
    assert.equal(refused.data.error, 'این فضا به یه حساب دیگه وصله.')
  }
  assert.equal((await request('/api/auth/me', 'GET', undefined, session)).data.space.key, key)
  await request('/api/subscriptions', 'GET', undefined, headers)
})

test('new account recovery, cookie-only sync, session invalidation and deletion with or without cloud data', async (t) => {
  const { request, login, db } = await fixture(t)
  const session = await login()
  const second = await login()
  const body = { subscriptions: [sub('a')], payments: [pay('p')] }
  assert.equal(
    (await request('/api/account/attach-preview', 'POST', body, session)).data.willCreateSpace,
    true,
  )
  const attached = (await request('/api/account/attach-commit', 'POST', body, session)).data
  assert.ok(attached.lastBackupAt)
  assert.deepEqual(
    (await request('/api/account/attach-commit', 'POST', body, session)).data,
    attached,
  )
  await request(
    '/api/subscriptions',
    'PUT',
    body,
    { ...second, origin: 'https://bad.example' },
    403,
  )
  await request('/api/subscriptions', 'PUT', body, second)
  const device = bearer(attached.deviceToken)
  await request('/api/auth/account', 'DELETE', { deleteCloudData: false }, session)
  assert.equal((await request('/api/auth/me', 'GET', undefined, second)).data.authenticated, false)
  assert.equal((await request('/api/backups', 'GET', undefined, device)).data.backups.length, 1)
  const third = await login()
  await request('/api/account/attach-commit', 'POST', { existingSyncKey: attached.syncKey }, third)
  await request('/api/auth/account', 'DELETE', { deleteCloudData: true }, third)
  await request('/api/subscriptions', 'GET', undefined, device, 401)
  await request('/api/devices', 'POST', { key: attached.syncKey }, {}, 404)
  for (const table of ['spaces', 'devices', 'backups', 'users', 'auth_sessions'])
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n, 0)
})

test('production requires delivery and sends codes to the configured transport only', async (t) => {
  const env = { NODE_ENV: 'production', BASE_URL: 'https://example.org' }
  const disabled = await fixture(t, { env })
  const path = '/api/auth/email/request'
  assert.equal(
    (await disabled.request(path, 'POST', { email }, {}, 503)).data.error,
    'ارسال ایمیل هنوز فعال نیست.',
  )
  for (const resend of [false, true]) {
    const sent = []
    const { request } = await fixture(t, {
      env: {
        ...env,
        EMAIL_WEBHOOK_URL: 'https://mailer.example.org',
        ...(resend ? { RESEND_API_KEY: 'fake', EMAIL_FROM: 'login@example.org' } : {}),
      },
      fetchImpl: async (url, init) => {
        sent.push({ url, ...init })
        return new Response('{}')
      },
    })
    const result = (await request(path, 'POST', { email })).data
    assert.deepEqual(result, {
      ok: true,
      delivery: resend ? 'resend' : 'webhook',
      expiresInSec: 600,
    })
    assert.equal(sent.length, 1)
    assert.equal(
      sent[0].url,
      resend ? 'https://api.resend.com/emails' : 'https://mailer.example.org',
    )
    const message = JSON.parse(sent[0].body)
    assert.equal(message.to, email)
    const code = message.text.match(/\d{6}/)[0]
    if (resend) assert.equal(sent[0].headers.Authorization, 'Bearer fake')
    else assert.equal(message.code, code)
    const arabic = code.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)])
    const signed = await request('/api/auth/email/verify', 'POST', { email, code: arabic })
    assert.match(signed.headers.get('set-cookie'), /; Secure;/)
    assert.equal(signed.headers.get('access-control-allow-credentials'), 'true')
  }
})

test('Google uses single-use browser-bound PKCE, verified email and the same account', async (t) => {
  let verified = false
  let challenge
  const calls = []
  const { request, login } = await fixture(t, {
    env: { GOOGLE_CLIENT_ID: 'test', GOOGLE_CLIENT_SECRET: 'fake' },
    fetchImpl: async (url, init) => {
      calls.push(url)
      if (url === 'https://oauth2.googleapis.com/token') {
        assert.equal(
          createHash('sha256').update(init.body.get('code_verifier')).digest('base64url'),
          challenge,
        )
        return Response.json({ access_token: 'access' })
      }
      assert.equal(url, 'https://openidconnect.googleapis.com/v1/userinfo')
      assert.equal(init.headers.Authorization, 'Bearer access')
      return Response.json({ sub: '123', name: 'Reader', email, email_verified: verified })
    },
  })
  const original = await login()
  const me = (await request('/api/auth/me', 'GET', undefined, original)).data
  for (const mode of ['unbound', 'unverified', 'success']) {
    const start = await request('/api/auth/google/start', 'GET', undefined, {}, 302)
    const url = new URL(start.headers.get('location'))
    assert.equal(url.searchParams.get('scope'), 'openid email profile')
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
    challenge = url.searchParams.get('code_challenge')
    const path = '/api/auth/google/callback?code=example&state=' + url.searchParams.get('state')
    verified = mode === 'success'
    const result = await request(
      path,
      'GET',
      undefined,
      mode === 'unbound' ? {} : cookie(start),
      302,
    )
    assert.equal(
      result.headers.get('location'),
      'http://localhost:5173/?auth=google_' + (verified ? 'ok' : 'error'),
    )
    if (verified) {
      const session = result.headers
        .getSetCookie()
        .find((c) => c.startsWith('eshterakino_session='))
        .split(';')[0]
      const signed = (await request('/api/auth/me', 'GET', undefined, { cookie: session })).data
      assert.equal(signed.user.id, me.user.id)
      assert.equal(signed.user.name, 'Reader')
    }
    const replay = await request(path, 'GET', undefined, cookie(start), 302)
    assert.match(replay.headers.get('location'), /google_error$/)
  }
  assert.equal(calls.length, 4)
})

test('automatic snapshots skip unchanged and recent writes and preview counts only recovered deletions', async (t) => {
  const { request, space, db } = await fixture(t)
  const { headers } = await space()
  const push = (subscriptions) => request('/api/subscriptions', 'PUT', { subscriptions }, headers)
  const list = async () => (await request('/api/backups', 'GET', undefined, headers)).data.backups
  await push([sub('s')])
  await push([sub('s'), sub('keep')])
  const [backup] = await list()
  assert.equal(backup.reason, 'auto')
  assert.equal(backup.subCount, 2)
  await push([sub('s'), sub('keep', 20, 'new name')])
  assert.equal((await list()).length, 1)
  db.exec('UPDATE spaces SET last_backup_at=1; UPDATE backups SET created_at=1')
  await push([sub('s'), sub('keep', 20, 'new name')])
  assert.equal((await list()).length, 1)
  await push([sub('extra')])
  assert.equal((await list()).length, 2)
  await push([{ ...sub('s', 30), deleted: true }])
  const { diff } = (
    await request('/api/backups/' + backup.id + '/preview', 'GET', undefined, headers)
  ).data
  assert.deepEqual(diff, {
    restoredSubs: 1,
    addedSubs: 0,
    removedSubs: 1,
    changedSubs: 1,
    currentSubCount: 2,
    snapshotSubCount: 2,
    currentPaymentCount: 0,
    snapshotPaymentCount: 0,
  })
  const before = await list()
  db.exec(
    "CREATE TRIGGER interrupt BEFORE UPDATE OF subscriptions ON spaces BEGIN SELECT RAISE(ABORT,'interrupted'); END",
  )
  const logged = t.mock.method(console, 'error', () => {})
  await request('/api/backups/' + backup.id + '/restore', 'POST', {}, headers, 500)
  assert.equal(logged.mock.callCount(), 1)
  assert.deepEqual(await list(), before)
  assert.deepEqual(
    active((await request('/api/subscriptions', 'GET', undefined, headers)).data.subscriptions).map(
      (s) => s.uid,
    ),
    ['keep', 'extra'],
  )
})

test('Telegram availability is public and does not create a space or expose the bot token', async (t) => {
  for (const token of ['', 'test-token']) {
    const { request, db } = await fixture(t, { env: { TELEGRAM_BOT_TOKEN: token } })
    const { data } = await request('/api/telegram/availability')
    assert.deepEqual(data, { available: Boolean(token) })
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM spaces').get().count, 0)
  }
})

test('legacy sharing, Telegram handshake, admin and analytics still work alongside payment sync', async (t) => {
  const { request, space, db } = await fixture(t, {
    env: { TELEGRAM_BOT_TOKEN: 'test', ADMIN_TOKEN: 'admin' },
  })
  const { headers } = await space()
  const send = async (body) =>
    (await request('/api/subscriptions', 'PUT', { subscriptions: [sub('s')], ...body }, headers))
      .data
  const pushed = await send({
    payments: [pay('p')],
    telegramChatId: 'bad',
    reminderTimes: '۹, 21:5/۷:۳۰',
  })
  assert.equal(pushed.telegramChatId, null)
  assert.equal(pushed.reminderTimes, '07:30,09:00,21:05')
  const link = await request('/api/telegram/link', 'POST', {}, headers)
  assert.match(link.data.code, /^[\w-]{32}$/)
  botReply(
    db,
    { text: '/start ' + link.data.code, chat: { type: 'private', id: 9876 } },
    'https://example.org',
  )
  assert.equal(
    (await request('/api/telegram/status', 'GET', undefined, headers)).data.telegramChatId,
    '9876',
  )
  const { shareId } = (await request('/api/share', 'POST', {}, headers)).data
  assert.deepEqual((await request('/api/shared/' + shareId)).data, { subscriptions: [sub('s')] })
  await request('/api/share', 'DELETE', {}, headers)
  await request('/api/shared/' + shareId, 'GET', undefined, {}, 404)
  const unlinked = await send({ telegramChatId: '' })
  assert.equal(unlinked.telegramChatId, null)
  assert.deepEqual(unlinked.payments, [pay('p')])
  await request('/api/events', 'POST', {}, {}, 204)
  await request('/api/admin/system', 'GET', undefined, {}, 401)
  const admin = await request('/api/admin/system', 'GET', undefined, bearer('admin'))
  assert.equal(admin.data.counts.spaces, 1)
  for (const path of ['session', 'overview', 'live', 'retention'])
    await request('/api/admin/' + path, 'GET', undefined, bearer('admin'))
})

test('SMTP delivery sends Persian OTP emails and rolls back OTP on transport error', async (t) => {
  const sent = []
  let failNext = false
  const { request } = await fixture(t, {
    env: {
      NODE_ENV: 'production',
      BASE_URL: 'https://example.org',
      SMTP_HOST: 'smtp.c1.liara.email',
      SMTP_PORT: '587',
      SMTP_USER: 'mailer',
      SMTP_PASS: 'secret',
      EMAIL_FROM: 'Eshterakino <noreply@example.ir>',
    },
    smtpSend: async (mail) => {
      if (failNext) throw new Error('SMTP connection refused')
      sent.push(mail)
    },
  })
  assert.deepEqual((await request('/api/auth/providers')).data, {
    email: true,
    emailDelivery: 'smtp',
    google: false,
  })
  const res = (await request('/api/auth/email/request', 'POST', { email })).data
  assert.deepEqual(res, { ok: true, delivery: 'smtp', expiresInSec: 600 })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].from, 'Eshterakino <noreply@example.ir>')
  assert.equal(sent[0].to, email)
  const code = sent[0].text.match(/\d{6}/)[0]
  assert.match(sent[0].html, new RegExp(code))
  const verified = await request('/api/auth/email/verify', 'POST', { email, code })
  assert.equal(verified.data.user.email, email)

  failNext = true
  const logged = t.mock.method(console, 'error', () => {})
  await request('/api/auth/email/request', 'POST', { email }, {}, 502)
  assert.equal(logged.mock.callCount(), 1)
})

test('TELEGRAM_BOT_URL normalizes @username and flows through availability and link responses', async (t) => {
  const { request, space } = await fixture(t, {
    env: { TELEGRAM_BOT_TOKEN: 'test-token', TELEGRAM_BOT_URL: '@my_dev_bot' },
  })
  assert.deepEqual((await request('/api/telegram/availability')).data, {
    available: true,
    botUrl: 'https://t.me/my_dev_bot',
  })
  const { headers } = await space()
  const link = (await request('/api/telegram/link', 'POST', {}, headers)).data
  assert.equal(link.botUrl, 'https://t.me/my_dev_bot')
  assert.match(link.code, /^[\w-]{32}$/)
})

test('a move code connects the new address once, expires, and never exposes the old token', async (t) => {
  const { db, request, space } = await fixture(t)
  const old = await space()
  await request('/api/move', 'POST', undefined, {}, 401)
  const { data } = await request('/api/move', 'POST', undefined, old.headers, 201)
  assert.deepEqual(Object.keys(data), ['code'])
  assert.equal(db.prepare('SELECT count(*) n FROM move_codes WHERE code_hash=?').get(data.code).n, 0)

  await request('/api/move/claim', 'POST', { code: 'guess' }, {}, 404)
  const claimed = await request('/api/move/claim', 'POST', { code: data.code, deviceLabel: 'New' }, {}, 201)
  assert.equal(claimed.data.key, old.key)
  assert.notEqual(claimed.data.deviceToken, old.deviceToken)
  await request('/api/subscriptions', 'GET', undefined, bearer(claimed.data.deviceToken))
  await request('/api/subscriptions', 'GET', undefined, old.headers)
  await request('/api/move/claim', 'POST', { code: data.code }, {}, 404)

  const late = await request('/api/move', 'POST', undefined, old.headers, 201)
  db.prepare('UPDATE move_codes SET expires_at=1').run()
  await request('/api/move/claim', 'POST', { code: late.data.code }, {}, 404)
})

test('deleting an account and its cloud data also clears waiting move codes', async (t) => {
  const { db, request, login } = await fixture(t)
  const session = await login()
  const { data } = await request('/api/account/attach-commit', 'POST', { subscriptions: [], payments: [] }, session)
  await request('/api/move', 'POST', undefined, bearer(data.deviceToken), 201)
  await request('/api/auth/account', 'DELETE', { deleteCloudData: true }, session)
  assert.equal(db.prepare('SELECT count(*) n FROM move_codes').get().n, 0)
})
