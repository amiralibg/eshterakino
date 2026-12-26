/**
 * `/admin` — the owner's read-only view of how ماهول is actually being used.
 *
 * Everything here comes from two sources: anonymous client events, and the sync
 * tables (spaces, devices, share links) which are ground truth about real usage.
 * The page is a plain SPA route with no server rendering, so it ships to every
 * visitor — that's fine, because it holds no data until the server accepts the
 * admin token, and the token is checked on every single request.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Activity, KeyRound, LogOut, RefreshCw } from 'lucide-react'
import {
  CATEGORY_LABELS,
  CURRENCY_LABELS,
  CYCLE_LABELS,
  STATUS_LABELS,
  type Category,
  type Currency,
  type BillingCycle,
  type Status,
} from '../../lib/types'
import {
  Bars,
  Empty,
  Funnel,
  Heatmap,
  Panel,
  Stat,
  TimeSeries,
} from './charts'
import { jalaliShort, num, seriesColor } from './format'

const API = import.meta.env.VITE_SYNC_URL ?? 'http://localhost:8000'
const TOKEN_KEY = 'eshterakino:admin-token'

const RANGES = [
  { days: 7, label: '۷ روز' },
  { days: 30, label: '۳۰ روز' },
  { days: 90, label: '۹۰ روز' },
]

/** every event the app emits, in Persian — anything unmapped shows its raw name */
const EVENT_LABELS: Record<string, string> = {
  app_open: 'باز کردن اپ',
  view_change: 'تغییر بخش',
  settings_open: 'باز کردن تنظیمات',
  sub_form_open: 'باز کردن فرم اشتراک',
  sub_add: 'افزودن اشتراک',
  sub_edit: 'ویرایش اشتراک',
  sub_delete: 'حذف اشتراک',
  reminder_shown: 'نمایش بنر یادآوری',
  reminder_dismiss: 'بستن بنر یادآوری',
  sync_enable: 'روشن کردن همگام‌سازی',
  sync_fail: 'خطای همگام‌سازی',
  telegram_link: 'اتصال تلگرام',
  telegram_unlink: 'قطع تلگرام',
  move_out: 'فرستادن فهرست به آدرس جدید',
  move_in: 'رسیدن فهرست به آدرس جدید',
  share_create: 'ساخت لینک اشتراکی',
  share_revoke: 'حذف لینک اشتراکی',
  rates_live_ok: 'دریافت نرخ لحظه‌ای',
  rates_live_fail: 'خطای نرخ لحظه‌ای',
  pwa_install: 'نصب روی صفحه اصلی',
  space_created: 'ساخت فضا (سرور)',
  device_joined: 'اتصال دستگاه (سرور)',
  share_created: 'ساخت لینک (سرور)',
  share_viewed: 'بازدید لینک اشتراکی',
  reminder_sent: 'ارسال یادآوری تلگرام',
}
const eventLabel = (name: string) => EVENT_LABELS[name] ?? name

const SOURCE_LABELS: Record<string, string> = {
  direct: 'مستقیم',
  twitter: 'توییتر / ایکس',
  telegram: 'تلگرام',
  instagram: 'اینستاگرام',
  linkedin: 'لینکدین',
  github: 'گیت‌هاب',
  google: 'گوگل',
  reddit: 'ردیت',
  hackernews: 'هکرنیوز',
  server: 'رویداد سرور',
}
const DEVICE_LABELS: Record<string, string> = {
  mobile: 'موبایل',
  desktop: 'دسکتاپ',
  tablet: 'تبلت',
  server: 'سرور',
}

interface Breakdown {
  label: string
  visitors: number
  events: number
}
interface Overview {
  range: { days: number; from: string; to: string }
  kpis: Record<string, number>
  timeseries: { day: string; visitors: number; sessions: number; events: number; newVisitors: number }[]
  topEvents: { label: string; events: number; visitors: number }[]
  breakdowns: Record<string, Breakdown[]>
  pwa: { label: string; visitors: number }[]
  funnel: { step: string; key: string; visitors: number }[]
  mix: Record<string, { label: string; count: number }[]>
  heatmap: { dow: number; hour: number; count: number }[]
}
interface LiveEvent {
  ts: number
  name: string
  props: Record<string, string | number | boolean> | null
  src: string
  device: string
  browser: string
  visitor: string
}
interface System {
  uptimeSec: number
  node: string
  tz: string
  memoryMb: number
  telegram: boolean
  baseUrl: string
  retentionDays: number
  counts: Record<string, number>
}

export default function AdminPage() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) ?? '')
  const [authed, setAuthed] = useState(false)
  const [days, setDays] = useState(30)
  const [data, setData] = useState<Overview | null>(null)
  const [live, setLive] = useState<LiveEvent[]>([])
  const [system, setSystem] = useState<System | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const load = useCallback(
    async (tk: string, range: number) => {
      setLoading(true)
      try {
        const get = async (path: string) => {
          const res = await fetch(`${API}/api/admin/${path}`, {
            headers: { Authorization: `Bearer ${tk}` },
          })
          if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `خطای ${res.status}`)
          return res.json()
        }
        const [overview, liveData, sys] = await Promise.all([
          get(`overview?days=${range}`),
          get('live?limit=60'),
          get('system'),
        ])
        setData(overview as Overview)
        setLive((liveData as { events: LiveEvent[] }).events)
        setSystem(sys as System)
        setAuthed(true)
        setError(null)
        sessionStorage.setItem(TOKEN_KEY, tk)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'اتصال به سرور برقرار نشد')
        setAuthed(false)
      } finally {
        setLoading(false)
      }
    },
    [],
  )

  // a token kept from a previous tab gets tried once, silently
  const triedStoredToken = useRef(false)
  useEffect(() => {
    if (triedStoredToken.current) return
    triedStoredToken.current = true
    if (token) void load(token, days)
  }, [token, days, load])

  // keep the panel warm during a launch without hammering the box
  useEffect(() => {
    if (!authed) return
    const iv = setInterval(() => void load(token, days), 60_000)
    return () => clearInterval(iv)
  }, [authed, token, days, load])

  if (!authed || !data) {
    return (
      <Gate
        token={token}
        error={error}
        loading={loading}
        onToken={setToken}
        onSubmit={() => void load(token, days)}
      />
    )
  }

  const k = data.kpis
  const mixRows = (
    key: string,
    labels: Record<string, string>,
  ) =>
    data.mix[key]?.map((r, i) => ({
      label: labels[r.label] ?? r.label,
      value: r.count,
      color: seriesColor(i),
    })) ?? []

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-6 sm:pt-10">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-extrabold">
            <Activity className="size-5 text-accent" aria-hidden />
            پنل ماهول
          </h1>
          <p className="mt-1 text-xs text-ink-38">
            {jalaliShort(data.range.from)} تا {jalaliShort(data.range.to)} · آمار ناشناس
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-full border border-line p-1">
            {RANGES.map((r) => (
              <button
                key={r.days}
                onClick={() => {
                  setDays(r.days)
                  void load(token, r.days)
                }}
                className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  days === r.days
                    ? 'bg-accent font-bold text-on-accent'
                    : 'text-ink-60 hover:bg-raised hover:text-ink'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <button
            onClick={() => void load(token, days)}
            aria-label="تازه‌سازی"
            className="cursor-pointer rounded-full border border-line p-2.5 text-ink-60 transition-colors hover:border-line-strong hover:text-ink"
          >
            <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => {
              sessionStorage.removeItem(TOKEN_KEY)
              setToken('')
              setAuthed(false)
            }}
            aria-label="خروج"
            className="cursor-pointer rounded-full border border-line p-2.5 text-ink-60 transition-colors hover:border-danger/50 hover:text-danger"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </header>

      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Stat
            label="همین حالا آنلاین"
            value={num(k.online)}
            sub="۵ دقیقه گذشته"
            tone="accent"
          />
          <Stat label="بازدیدکننده امروز" value={num(k.visitorsToday)} />
          <Stat
            label="بازدیدکننده در بازه"
            value={num(k.visitorsRange)}
            sub={`${num(k.newVisitors)} تازه · ${num(k.returningVisitors)} بازگشتی`}
          />
          <Stat label="نشست" value={num(k.sessions)} sub={`${num(k.bounceRate)}٪ تک‌رویدادی`} />
          <Stat
            label="میانگین طول نشست"
            value={`${num(Math.round(k.avgSessionSec / 60))}′`}
            sub={`${num(k.avgEventsPerSession)} رویداد در نشست`}
          />
          <Stat label="کل رویدادها" value={num(k.events)} sub={`${num(k.visitorsAllTime)} بازدیدکننده از ابتدا`} />
        </div>

        <Panel
          title="بازدیدکننده و نشست روزانه"
          hint="بازدیدکننده = مرورگر یکتا. نشست = یک ورود؛ بعد از ۳۰ دقیقه سکوت، نشست تازه شمرده می‌شود."
        >
          <TimeSeries
            rows={data.timeseries}
            series={[
              { key: 'visitors', label: 'بازدیدکننده', color: 'var(--color-chart-1)' },
              { key: 'sessions', label: 'نشست', color: 'var(--color-chart-2)' },
              { key: 'newVisitors', label: 'تازه‌وارد', color: 'var(--color-chart-3)' },
            ]}
          />
        </Panel>

        <div className="grid gap-5 lg:grid-cols-2">
          <Panel title="از کجا آمدند" hint="ریفرر مرورگر یا utm_source، فقط تا سطح دامنه.">
            <Bars
              rows={(data.breakdowns.source ?? []).map((r) => ({
                label: SOURCE_LABELS[r.label] ?? r.label,
                value: r.visitors,
                note: 'نفر',
              }))}
            />
          </Panel>

          <Panel
            title="قیف تبدیل"
            hint="در بازه انتخاب‌شده، چند نفر به هر مرحله رسیدند. هر نفر یک بار شمرده می‌شود."
          >
            <Funnel steps={data.funnel} />
          </Panel>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <Panel title="دستگاه">
            <Bars
              rows={(data.breakdowns.device ?? []).map((r, i) => ({
                label: DEVICE_LABELS[r.label] ?? r.label,
                value: r.visitors,
                color: seriesColor(i),
              }))}
            />
          </Panel>
          <Panel title="مرورگر">
            <Bars
              rows={(data.breakdowns.browser ?? []).map((r, i) => ({
                label: r.label,
                value: r.visitors,
                color: seriesColor(i),
              }))}
            />
          </Panel>
          <Panel title="سیستم‌عامل">
            <Bars
              rows={(data.breakdowns.os ?? []).map((r, i) => ({
                label: r.label,
                value: r.visitors,
                color: seriesColor(i),
              }))}
            />
          </Panel>
          <Panel title="نصب‌شده یا مرورگر" hint="PWA روی صفحه اصلی، در برابر تب معمولی.">
            <Bars
              rows={data.pwa.map((r, i) => ({
                label: r.label,
                value: r.visitors,
                color: seriesColor(i),
              }))}
            />
          </Panel>
        </div>

        <div>
          <h2 className="mb-4 flex items-center gap-2.5 text-sm font-semibold text-ink-60">
            وضعیت محصول
            <span aria-hidden className="h-px flex-1 bg-line" />
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="فضای همگام‌سازی" value={num(k.spaces)} sub={`${num(k.devices)} دستگاه`} />
            <Stat label="فضای دارای اشتراک" value={num(k.spacesWithSubs)} />
            <Stat
              label="اشتراک ثبت‌شده"
              value={num(k.subsTracked)}
              sub={`میانه ${num(k.medianSubsPerSpace)} در هر فضا`}
            />
            <Stat label="تلگرام متصل" value={num(k.telegramLinked)} tone="accent" />
            <Stat label="لینک اشتراکی" value={num(k.shareLinks)} />
            <Stat
              label="نرخ فعال‌سازی"
              value={`${num(k.spaces ? (k.spacesWithSubs / k.spaces) * 100 : 0)}٪`}
              sub="فضاهای دارای اشتراک"
            />
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <Panel
            title="ترکیب اشتراک‌ها"
            hint="از فضاهای همگام‌شده خوانده می‌شود — نه از رویدادها. فقط دسته‌بندی، بدون نام و مبلغ."
          >
            <Bars rows={mixRows('category', CATEGORY_LABELS as Record<Category, string>)} />
          </Panel>

          <Panel title="ارز، دوره و وضعیت">
            <div className="grid gap-5 sm:grid-cols-3">
              <div>
                <p className="mb-2.5 text-[11px] font-medium text-ink-38">ارز</p>
                <Bars rows={mixRows('currency', CURRENCY_LABELS as Record<Currency, string>)} />
              </div>
              <div>
                <p className="mb-2.5 text-[11px] font-medium text-ink-38">دوره</p>
                <Bars rows={mixRows('cycle', CYCLE_LABELS as Record<BillingCycle, string>)} />
              </div>
              <div>
                <p className="mb-2.5 text-[11px] font-medium text-ink-38">وضعیت</p>
                <Bars rows={mixRows('status', STATUS_LABELS as Record<Status, string>)} />
              </div>
            </div>
          </Panel>
        </div>

        <Panel
          title="چه ساعتی سراغ اپ می‌آیند"
          hint="روز هفته × ساعت، به وقت تهران. رنگ پررنگ‌تر یعنی رویداد بیشتر."
        >
          <Heatmap cells={data.heatmap} />
        </Panel>

        <div className="grid gap-5 lg:grid-cols-2">
          <Panel title="پرتکرارترین رویدادها">
            <Bars
              rows={data.topEvents.map((e) => ({
                label: eventLabel(e.label),
                value: e.events,
                note: `${num(e.visitors)} نفر`,
              }))}
            />
          </Panel>

          <Panel title="جریان زنده" hint="۶۰ رویداد آخر، تازه‌ترین بالا.">
            <LiveFeed events={live} />
          </Panel>
        </div>

        {system && <SystemPanel system={system} />}
      </div>
    </div>
  )
}

// ---------- gate ----------

function Gate({
  token,
  error,
  loading,
  onToken,
  onSubmit,
}: {
  token: string
  error: string | null
  loading: boolean
  onToken: (v: string) => void
  onSubmit: () => void
}) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit()
        }}
        className="rounded-[var(--radius-card)] border border-line bg-surface p-6"
      >
        <span
          aria-hidden
          className="mb-4 grid size-10 place-items-center rounded-[var(--radius-control)] bg-accent-dim text-accent"
        >
          <KeyRound className="size-5" />
        </span>
        <h1 className="text-lg font-extrabold">پنل مدیریت</h1>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-38">
          رمز ادمین همان <code className="text-ink-60">ADMIN_TOKEN</code> سرور است.
        </p>
        <input
          type="password"
          value={token}
          autoFocus
          onChange={(e) => onToken(e.target.value)}
          placeholder="ADMIN_TOKEN"
          dir="ltr"
          className="mt-5 w-full rounded-[var(--radius-control)] border border-line-strong bg-canvas px-3 py-2.5 text-sm outline-none transition-shadow focus-visible:border-accent/60 focus-visible:shadow-[0_0_0_3px_rgb(232_163_61/0.18)]"
        />
        {error && (
          <p role="alert" className="mt-3 rounded-[var(--radius-control)] bg-danger/10 p-3 text-xs text-danger">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={loading || token.length === 0}
          className="mt-4 w-full cursor-pointer rounded-[var(--radius-control)] bg-accent px-4 py-2.5 text-sm font-bold text-on-accent transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50 disabled:hover:scale-100"
        >
          {loading ? 'در حال بررسی…' : 'ورود'}
        </button>
      </form>
    </div>
  )
}

// ---------- live feed ----------

/** props that are true of every visit and tell you nothing in a feed row */
const NOISY_PROPS = new Set(['lang', 'width', 'pwa'])

function summariseProps(props: LiveEvent['props']): string {
  if (!props) return ''
  return Object.entries(props)
    .filter(([k]) => !NOISY_PROPS.has(k))
    .map(([, v]) => String(v))
    .join(' · ')
}

function LiveFeed({ events }: { events: LiveEvent[] }) {
  if (events.length === 0) return <Empty label="هنوز رویدادی ثبت نشده" />
  const clock = new Intl.DateTimeFormat('fa-IR', {
    timeZone: 'Asia/Tehran',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  return (
    <ul className="max-h-[22rem] space-y-1.5 overflow-y-auto pl-1">
      {events.map((e, i) => (
        <li
          key={`${e.ts}-${i}`}
          className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] bg-raised/50 px-3 py-2 text-xs"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span
              aria-hidden
              className="size-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: e.src === 'server' ? 'var(--color-chart-4)' : 'var(--color-accent)' }}
            />
            <span className="truncate font-medium">{eventLabel(e.name)}</span>
            {summariseProps(e.props) && (
              <span className="hidden truncate text-ink-38 sm:inline" dir="ltr">
                {summariseProps(e.props)}
              </span>
            )}
          </span>
          <span className="shrink-0 tabular-nums text-ink-38">
            {DEVICE_LABELS[e.device] ?? e.device} · {clock.format(new Date(e.ts))}
          </span>
        </li>
      ))}
    </ul>
  )
}

// ---------- system ----------

function SystemPanel({ system }: { system: System }) {
  const hours = Math.floor(system.uptimeSec / 3600)
  const uptime =
    hours >= 24
      ? `${num(Math.floor(hours / 24))} روز و ${num(hours % 24)} ساعت`
      : `${num(hours)} ساعت`
  const rows: [string, string][] = [
    ['آپ‌تایم', uptime],
    ['حافظه', `${num(system.memoryMb)} مگابایت`],
    ['نود', system.node],
    ['منطقه زمانی', system.tz],
    ['ربات تلگرام', system.telegram ? 'فعال' : 'خاموش'],
    ['نگهداری رویداد', `${num(system.retentionDays)} روز`],
    ['رویداد ذخیره‌شده', num(system.counts.events)],
    ['بازدیدکننده ذخیره‌شده', num(system.counts.visitors)],
  ]
  return (
    <Panel
      title="وضعیت سرور"
      hint={`رویدادهای خام بعد از ${num(system.retentionDays)} روز پاک می‌شوند؛ جمع‌بندی‌ها می‌مانند.`}
    >
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[11px] text-ink-38">{label}</dt>
            <dd className="mt-1 truncate text-sm font-bold" dir="auto">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  )
}
