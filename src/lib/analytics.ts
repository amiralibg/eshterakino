/**
 * Anonymous usage tracking.
 *
 * What it sends: an event name, a handful of bucketed props, and two random ids
 * this browser made up for itself. What it never sends: subscription names,
 * amounts, dates, notes, sync keys, chat ids, or anything typed into a field.
 * Read `track()` call sites — the props are always enums, never user text.
 *
 * Off by one line: `localStorage['eshterakino:analytics'] = 'off'`, which is
 * what the switch in settings writes. Do-Not-Track is honoured without asking.
 */

const ENDPOINT = `${import.meta.env.VITE_SYNC_URL ?? 'http://localhost:8000'}/api/events`
const VISITOR_KEY = 'eshterakino:vid'
const SESSION_KEY = 'eshterakino:sid'
const SESSION_AT_KEY = 'eshterakino:sid-at'
const SOURCE_KEY = 'eshterakino:src'
const OPT_OUT_KEY = 'eshterakino:analytics'

/** a session ends after this much silence, so "sessions" means visits */
const SESSION_IDLE_MS = 30 * 60_000
const FLUSH_DEBOUNCE_MS = 1500
const MAX_QUEUE = 40

export type EventProps = Record<string, string | number | boolean>

interface QueuedEvent {
  n: string
  t: number
  path: string
  p?: EventProps
}

const queue: QueuedEvent[] = []
let flushTimer: ReturnType<typeof setTimeout> | undefined

// ---------- identity ----------

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** every storage read is guarded: Safari private mode throws on access, not on write */
function read(store: Storage, key: string): string | null {
  try {
    return store.getItem(key)
  } catch {
    return null
  }
}
function write(store: Storage, key: string, value: string): void {
  try {
    store.setItem(key, value)
  } catch {
    /* storage disabled — tracking degrades to nothing, which is fine */
  }
}

function visitorId(): string {
  const existing = read(localStorage, VISITOR_KEY)
  if (existing) return existing
  const fresh = randomId()
  write(localStorage, VISITOR_KEY, fresh)
  return fresh
}

function sessionId(): string {
  const now = Date.now()
  const last = Number(read(sessionStorage, SESSION_AT_KEY) ?? 0)
  const existing = read(sessionStorage, SESSION_KEY)
  write(sessionStorage, SESSION_AT_KEY, String(now))
  if (existing && now - last < SESSION_IDLE_MS) return existing
  const fresh = randomId()
  write(sessionStorage, SESSION_KEY, fresh)
  return fresh
}

/**
 * Where this visit came from, decided once and kept for the session — otherwise
 * an in-app navigation would overwrite the referrer that actually brought them.
 */
function source(): string {
  const kept = read(sessionStorage, SOURCE_KEY)
  if (kept) return kept
  const utm = new URLSearchParams(window.location.search).get('utm_source')
  const ref = document.referrer
  const sameSite = ref.startsWith(window.location.origin)
  const resolved = utm ?? (ref && !sameSite ? ref : 'direct')
  write(sessionStorage, SOURCE_KEY, resolved)
  return resolved
}

// ---------- opt out ----------

export function analyticsEnabled(): boolean {
  if (navigator.doNotTrack === '1') return false
  return read(localStorage, OPT_OUT_KEY) !== 'off'
}

export function setAnalyticsEnabled(on: boolean): void {
  write(localStorage, OPT_OUT_KEY, on ? 'on' : 'off')
  if (!on) queue.length = 0
}

/** true when the browser is refusing tracking regardless of the app's switch */
export function analyticsBlockedByBrowser(): boolean {
  return navigator.doNotTrack === '1'
}

// ---------- sending ----------

function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true
  )
}

function payload(events: QueuedEvent[]): string {
  return JSON.stringify({
    v: visitorId(),
    s: sessionId(),
    src: source(),
    pwa: isStandalone() ? 1 : 0,
    e: events,
  })
}

export function flush(): void {
  clearTimeout(flushTimer)
  flushTimer = undefined
  if (queue.length === 0 || !analyticsEnabled()) return
  const batch = queue.splice(0, queue.length)
  const body = payload(batch)
  // text/plain keeps this a "simple" request: no CORS preflight, which matters
  // because sendBeacon always sends credentials and a preflighted credentialed
  // beacon is rejected outright by a wildcard CORS origin. The server parses the
  // body as JSON regardless of what the header claims.
  const blob = new Blob([body], { type: 'text/plain;charset=UTF-8' })
  try {
    if (navigator.sendBeacon?.(ENDPOINT, blob)) return
  } catch {
    /* fall through to fetch */
  }
  void fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body,
    keepalive: true,
  }).catch(() => {
    /* analytics must never surface as an app error */
  })
}

/**
 * Record one event. Names are lowercase snake_case; props must be enums or
 * counts — never anything the user typed.
 */
export function track(name: string, props?: EventProps): void {
  if (!analyticsEnabled()) return
  if (queue.length >= MAX_QUEUE) return
  queue.push({
    n: name,
    t: Date.now(),
    path: window.location.pathname.replace(/^\/s\/.+$/, '/s/:id'), // share ids are secrets
    ...(props && Object.keys(props).length ? { p: props } : {}),
  })
  clearTimeout(flushTimer)
  flushTimer = setTimeout(flush, FLUSH_DEBOUNCE_MS)
}

let started = false

/** call once at boot: records the visit and arranges for the queue to drain */
export function initAnalytics(props?: EventProps): void {
  if (started || !analyticsEnabled()) return
  started = true
  track('app_open', {
    pwa: isStandalone(),
    lang: navigator.language.slice(0, 8),
    width: Math.min(3840, window.innerWidth),
    ...props,
  })
  // "hidden" is the only unload signal iOS Safari reliably fires
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush()
  })
  window.addEventListener('pagehide', flush)
}
