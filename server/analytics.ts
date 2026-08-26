/**
 * Anonymous product analytics for اشتراکینو.
 *
 * Design constraints, in order:
 *   1. No PII. No IP addresses, no raw user-agent strings, no subscription names
 *      or amounts. The visitor id is generated in the browser and means nothing
 *      off-device; clearing site data makes you a new person.
 *   2. Cheap. Same SQLite file as the sync data, three narrow tables, all
 *      reporting done with plain aggregate queries.
 *   3. Bounded. Raw events are pruned past a retention window so the file can't
 *      grow forever on a box that also holds everyone's subscriptions.
 */

const RETENTION_DAYS = Number(process.env.ANALYTICS_RETENTION_DAYS ?? 180)
const TZ = process.env.TZ ?? 'Asia/Tehran'

/** event names we accept — anything else is dropped at the door */
const NAME_RE = /^[a-z][a-z0-9_]{1,39}$/
const MAX_BATCH = 50
const MAX_PROP_KEYS = 8

export function initAnalytics(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      day TEXT NOT NULL,
      hour INTEGER NOT NULL,
      dow INTEGER NOT NULL,
      visitor TEXT NOT NULL,
      session TEXT NOT NULL,
      name TEXT NOT NULL,
      path TEXT,
      props TEXT,
      src TEXT,
      device TEXT,
      os TEXT,
      browser TEXT,
      pwa INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_events_day ON events(day);
    CREATE INDEX IF NOT EXISTS idx_events_name_ts ON events(name, ts);
    CREATE INDEX IF NOT EXISTS idx_events_visitor ON events(visitor, ts);
    CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts);

    CREATE TABLE IF NOT EXISTS visitors (
      id TEXT PRIMARY KEY,
      first_ts INTEGER NOT NULL,
      first_day TEXT NOT NULL,
      last_ts INTEGER NOT NULL,
      events INTEGER NOT NULL DEFAULT 0,
      src TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_visitors_first_day ON visitors(first_day);

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      visitor TEXT NOT NULL,
      day TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      last_ts INTEGER NOT NULL,
      events INTEGER NOT NULL DEFAULT 0,
      src TEXT,
      device TEXT,
      os TEXT,
      browser TEXT,
      pwa INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_day ON sessions(day);
  `)
}

// ---------- helpers ----------

/** YYYY-MM-DD / hour / weekday for a timestamp, in the reporting timezone */
function localParts(ts) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  }).formatToParts(new Date(ts))
  const get = (t) => parts.find((p) => p.type === t)?.value ?? ''
  const dows = { Sat: 0, Sun: 1, Mon: 2, Tue: 3, Wed: 4, Thu: 5, Fri: 6 } // Persian week starts Saturday
  return {
    day: `${get('year')}-${get('month')}-${get('day')}`,
    hour: Number(get('hour')) % 24,
    dow: dows[get('weekday')] ?? 0,
  }
}

/** day key N days back from today, in the reporting timezone */
export function dayKey(offsetDays = 0) {
  return localParts(Date.now() + offsetDays * 86_400_000).day
}

/** every day key in [days ago, today], oldest first — so charts show empty days as zero */
function dayRange(days) {
  const out = []
  for (let i = days - 1; i >= 0; i--) out.push(dayKey(-i))
  return out
}

const clip = (v, n) => (typeof v === 'string' ? v.slice(0, n) : v)

/**
 * Bucket a user-agent into device/os/browser. The raw string is never stored —
 * it's the most fingerprintable thing a request carries.
 */
export function parseUA(ua = '') {
  const s = String(ua)
  const device = /iPad|Tablet/i.test(s)
    ? 'tablet'
    : /Mobi|Android|iPhone|iPod/i.test(s)
      ? 'mobile'
      : 'desktop'
  const os = /iPhone|iPad|iPod|iOS/i.test(s)
    ? 'iOS'
    : /Android/i.test(s)
      ? 'Android'
      : /Windows/i.test(s)
        ? 'Windows'
        : /Mac OS X|Macintosh/i.test(s)
          ? 'macOS'
          : /Linux/i.test(s)
            ? 'Linux'
            : 'other'
  // order matters: every Chromium UA also claims Safari, Edge also claims Chrome
  const browser = /Edg\//i.test(s)
    ? 'Edge'
    : /OPR\/|Opera/i.test(s)
      ? 'Opera'
      : /SamsungBrowser/i.test(s)
        ? 'Samsung'
        : /Firefox\//i.test(s)
          ? 'Firefox'
          : /Chrome\//i.test(s)
            ? 'Chrome'
            : /Safari\//i.test(s)
              ? 'Safari'
              : 'other'
  return { device, os, browser }
}

/** referrer → bare host, with the ones that matter for a launch named properly */
export function normalizeSource(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return 'direct'
  if (!/^https?:\/\//i.test(s)) return clip(s.toLowerCase(), 48) // already a utm_source
  let host
  try {
    host = new URL(s).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return 'direct'
  }
  const named = {
    't.co': 'twitter',
    'x.com': 'twitter',
    'twitter.com': 'twitter',
    'l.instagram.com': 'instagram',
    'instagram.com': 'instagram',
    'lm.facebook.com': 'facebook',
    'facebook.com': 'facebook',
    'news.ycombinator.com': 'hackernews',
    'linkedin.com': 'linkedin',
    'www.linkedin.com': 'linkedin',
    'web.telegram.org': 'telegram',
    't.me': 'telegram',
    'reddit.com': 'reddit',
    'out.reddit.com': 'reddit',
    'github.com': 'github',
    'google.com': 'google',
  }
  return named[host] ?? clip(host, 48)
}

/** keep only small scalars; a props bag is for buckets, not payloads */
function sanitizeProps(props) {
  if (!props || typeof props !== 'object' || Array.isArray(props)) return null
  const out = {}
  for (const [k, v] of Object.entries(props).slice(0, MAX_PROP_KEYS)) {
    if (!/^[a-z][a-zA-Z0-9_]{0,23}$/.test(k)) continue
    if (typeof v === 'string') out[k] = v.slice(0, 64)
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
    else if (typeof v === 'boolean') out[k] = v
  }
  return Object.keys(out).length ? JSON.stringify(out) : null
}

// ---------- ingest ----------

/**
 * Write one batch. Returns how many events were accepted.
 * Everything is best-effort: a malformed event is skipped, never a 500, because
 * the tracker fires from `sendBeacon` where nobody is listening for the answer.
 */
export function ingest(db, body, ua) {
  const visitor = clip(String(body?.v ?? ''), 40)
  const session = clip(String(body?.s ?? ''), 40)
  const list = Array.isArray(body?.e) ? body.e.slice(0, MAX_BATCH) : []
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(visitor) || !/^[A-Za-z0-9_-]{8,40}$/.test(session)) return 0
  if (list.length === 0) return 0

  const src = normalizeSource(body?.src || body?.ref)
  const { device, os, browser } = parseUA(ua)
  const pwa = body?.pwa ? 1 : 0
  const now = Date.now()

  const insert = db.prepare(
    `INSERT INTO events (ts, day, hour, dow, visitor, session, name, path, props, src, device, os, browser, pwa)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )

  let accepted = 0
  for (const raw of list) {
    const name = String(raw?.n ?? '')
    if (!NAME_RE.test(name)) continue
    // never trust a client clock: clamp to a sane window around server time
    const ts = Math.min(now, Math.max(now - 86_400_000, Number(raw?.t) || now))
    const { day, hour, dow } = localParts(ts)
    insert.run(
      ts,
      day,
      hour,
      dow,
      visitor,
      session,
      name,
      clip(String(raw?.path ?? '/'), 80),
      sanitizeProps(raw?.p),
      src,
      device,
      os,
      browser,
      pwa,
    )
    accepted++
  }
  if (accepted === 0) return 0

  const { day } = localParts(now)
  db.prepare(
    `INSERT INTO visitors (id, first_ts, first_day, last_ts, events, src)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET last_ts = excluded.last_ts, events = events + excluded.events`,
  ).run(visitor, now, day, now, accepted, src)
  db.prepare(
    `INSERT INTO sessions (id, visitor, day, started_at, last_ts, events, src, device, os, browser, pwa)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET last_ts = excluded.last_ts, events = events + excluded.events`,
  ).run(session, visitor, day, now, now, accepted, src, device, os, browser, pwa)

  return accepted
}

/** server-side event, for things the browser can't witness (share views, reminders sent) */
export function trackServer(db, name, props) {
  if (!NAME_RE.test(name)) return
  const ts = Date.now()
  const { day, hour, dow } = localParts(ts)
  db.prepare(
    `INSERT INTO events (ts, day, hour, dow, visitor, session, name, path, props, src, device, os, browser, pwa)
     VALUES (?, ?, ?, ?, 'server', 'server', ?, '/', ?, 'server', 'server', 'server', 'server', 0)`,
  ).run(ts, day, hour, dow, name, sanitizeProps(props))
}

/** drop raw events past the retention window; visitor/session rollups survive */
export function prune(db) {
  const cutoff = Date.now() - RETENTION_DAYS * 86_400_000
  const { changes } = db.prepare(`DELETE FROM events WHERE ts < ?`).run(cutoff)
  db.prepare(`DELETE FROM sessions WHERE last_ts < ?`).run(cutoff)
  return Number(changes ?? 0)
}

// ---------- reporting ----------

const one = (db, sql, ...args) => Object.values(db.prepare(sql).get(...args) ?? {})[0] ?? 0
const rows = (db, sql, ...args) => db.prepare(sql).all(...args)

/** fill a day-keyed query result out to every day in the range, zeros included */
function densify(days, result, keys) {
  const byDay = new Map(result.map((r) => [r.day, r]))
  return dayRange(days).map((day) => {
    const r = byDay.get(day) ?? {}
    const out = { day }
    for (const k of keys) out[k] = Number(r[k] ?? 0)
    return out
  })
}

/**
 * Everything the admin dashboard needs for one time range, in one round trip.
 * `spaces`/`devices` come from the sync tables — those are ground truth about
 * real usage in a way client events can never be.
 */
export function overview(db, days) {
  const from = dayKey(-(days - 1))
  const today = dayKey()

  const timeseries = densify(
    days,
    rows(
      db,
      `SELECT day,
              COUNT(DISTINCT visitor) AS visitors,
              COUNT(DISTINCT session) AS sessions,
              COUNT(*)                AS events
         FROM events WHERE day >= ? AND visitor != 'server' GROUP BY day`,
      from,
    ),
    ['visitors', 'sessions', 'events'],
  )
  const newByDay = densify(
    days,
    rows(db, `SELECT first_day AS day, COUNT(*) AS newVisitors FROM visitors WHERE first_day >= ? GROUP BY first_day`, from),
    ['newVisitors'],
  )
  for (const [i, row] of timeseries.entries()) row.newVisitors = newByDay[i].newVisitors

  const breakdown = (col) =>
    rows(
      db,
      `SELECT ${col} AS label, COUNT(DISTINCT visitor) AS visitors, COUNT(*) AS events
         FROM events WHERE day >= ? AND visitor != 'server' AND ${col} IS NOT NULL
        GROUP BY ${col} ORDER BY visitors DESC LIMIT 10`,
      from,
    )

  // funnel: each step counts visitors who reached it inside the range
  const step = (name) =>
    one(
      db,
      `SELECT COUNT(DISTINCT visitor) FROM events WHERE day >= ? AND name = ? AND visitor != 'server'`,
      from,
      name,
    )
  const funnel = [
    { step: 'باز کردن اپ', key: 'app_open', visitors: step('app_open') },
    { step: 'شروع افزودن', key: 'sub_form_open', visitors: step('sub_form_open') },
    { step: 'ثبت اشتراک', key: 'sub_add', visitors: step('sub_add') },
    { step: 'روشن کردن همگام‌سازی', key: 'sync_enable', visitors: step('sync_enable') },
    { step: 'اتصال تلگرام', key: 'telegram_link', visitors: step('telegram_link') },
  ]

  // content mix: read straight out of the synced spaces, not from events
  const mix = { category: {}, currency: {}, cycle: {}, status: {} }
  let subsTracked = 0
  let spacesWithSubs = 0
  const subsPerSpace = []
  for (const row of rows(db, `SELECT subscriptions FROM spaces`)) {
    let list = []
    try {
      list = JSON.parse(row.subscriptions).filter((s) => !s.deleted)
    } catch {
      continue
    }
    if (list.length) {
      spacesWithSubs++
      subsPerSpace.push(list.length)
    }
    subsTracked += list.length
    for (const s of list) {
      for (const [dim, val] of [
        ['category', s.category],
        ['currency', s.currency],
        ['cycle', s.billingCycle],
        ['status', s.status],
      ]) {
        const k = String(val ?? 'other')
        mix[dim][k] = (mix[dim][k] ?? 0) + 1
      }
    }
  }
  const toList = (obj) =>
    Object.entries(obj)
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
  subsPerSpace.sort((a, b) => a - b)

  const sessionStats =
    db
      .prepare(
        `SELECT COUNT(*) AS n,
                AVG(last_ts - started_at) / 1000.0 AS avgSec,
                SUM(CASE WHEN events <= 1 THEN 1 ELSE 0 END) AS bounced,
                AVG(events) AS avgEvents
           FROM sessions WHERE day >= ?`,
      )
      .get(from) ?? {}

  return {
    range: { days, from, to: today },
    kpis: {
      visitorsToday: one(db, `SELECT COUNT(DISTINCT visitor) FROM events WHERE day = ? AND visitor != 'server'`, today),
      visitorsRange: one(db, `SELECT COUNT(DISTINCT visitor) FROM events WHERE day >= ? AND visitor != 'server'`, from),
      visitorsAllTime: one(db, `SELECT COUNT(*) FROM visitors`),
      newVisitors: one(db, `SELECT COUNT(*) FROM visitors WHERE first_day >= ?`, from),
      returningVisitors: one(
        db,
        `SELECT COUNT(DISTINCT e.visitor) FROM events e JOIN visitors v ON v.id = e.visitor
          WHERE e.day >= ? AND v.first_day < ? AND e.visitor != 'server'`,
        from,
        from,
      ),
      online: one(db, `SELECT COUNT(DISTINCT visitor) FROM events WHERE ts > ? AND visitor != 'server'`, Date.now() - 5 * 60_000),
      sessions: Number(sessionStats.n ?? 0),
      avgSessionSec: Math.round(Number(sessionStats.avgSec ?? 0)),
      avgEventsPerSession: Math.round(Number(sessionStats.avgEvents ?? 0) * 10) / 10,
      bounceRate: sessionStats.n ? Math.round((100 * sessionStats.bounced) / sessionStats.n) : 0,
      events: one(db, `SELECT COUNT(*) FROM events WHERE day >= ? AND visitor != 'server'`, from),
      spaces: one(db, `SELECT COUNT(*) FROM spaces`),
      devices: one(db, `SELECT COUNT(*) FROM devices`),
      telegramLinked: one(db, `SELECT COUNT(*) FROM spaces WHERE telegram_chat_id IS NOT NULL`),
      shareLinks: one(db, `SELECT COUNT(*) FROM spaces WHERE share_id IS NOT NULL`),
      subsTracked,
      spacesWithSubs,
      medianSubsPerSpace: subsPerSpace.length ? subsPerSpace[Math.floor(subsPerSpace.length / 2)] : 0,
    },
    timeseries,
    topEvents: rows(
      db,
      `SELECT name AS label, COUNT(*) AS events, COUNT(DISTINCT visitor) AS visitors
         FROM events WHERE day >= ? GROUP BY name ORDER BY events DESC LIMIT 14`,
      from,
    ),
    breakdowns: {
      source: breakdown('src'),
      device: breakdown('device'),
      browser: breakdown('browser'),
      os: breakdown('os'),
      path: breakdown('path'),
    },
    pwa: rows(
      db,
      `SELECT CASE pwa WHEN 1 THEN 'نصب‌شده' ELSE 'مرورگر' END AS label,
              COUNT(DISTINCT visitor) AS visitors
         FROM events WHERE day >= ? AND visitor != 'server' GROUP BY pwa`,
      from,
    ),
    funnel,
    mix: {
      category: toList(mix.category),
      currency: toList(mix.currency),
      cycle: toList(mix.cycle),
      status: toList(mix.status),
    },
    heatmap: rows(
      db,
      `SELECT dow, hour, COUNT(*) AS count FROM events
        WHERE day >= ? AND visitor != 'server' GROUP BY dow, hour`,
      from,
    ),
  }
}

/** the last N events, for watching a launch happen in real time */
export function recentEvents(db, limit = 60) {
  return rows(
    db,
    `SELECT ts, name, props, path, src, device, browser, os, pwa, substr(visitor, 1, 6) AS visitor
       FROM events ORDER BY id DESC LIMIT ?`,
    Math.min(200, Math.max(1, limit)),
  ).map((r) => ({ ...r, props: r.props ? JSON.parse(r.props) : null }))
}

/**
 * Day-N retention by signup cohort: of the people first seen on day D, how many
 * came back on a later day. Small numbers early on — that's expected, not a bug.
 */
export function retention(db, days = 14) {
  const from = dayKey(-(days - 1))
  const cohorts = rows(
    db,
    `SELECT first_day AS day, COUNT(*) AS size FROM visitors WHERE first_day >= ? GROUP BY first_day ORDER BY first_day`,
    from,
  )
  const returned = rows(
    db,
    `SELECT v.first_day AS cohort,
            CAST((julianday(e.day) - julianday(v.first_day)) AS INTEGER) AS offset,
            COUNT(DISTINCT e.visitor) AS n
       FROM events e JOIN visitors v ON v.id = e.visitor
      WHERE v.first_day >= ? AND e.day > v.first_day
      GROUP BY cohort, offset`,
    from,
  )
  const byCohort = new Map(cohorts.map((c) => [c.day, { ...c, offsets: {} }]))
  for (const r of returned) {
    const cohort = byCohort.get(r.cohort)
    if (cohort) cohort.offsets[r.offset] = r.n
  }
  return [...byCohort.values()]
}
