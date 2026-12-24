import { useEffect, useState } from 'react'
import { Bell, Check, Copy, Link2, RefreshCw, RefreshCcwDot, Trash2, X } from 'lucide-react'
import {
  analyticsBlockedByBrowser,
  analyticsEnabled,
  setAnalyticsEnabled,
  track,
} from '../lib/analytics'
import { db } from '../lib/db'
import { parseTimes } from '../lib/reminderTimes'
import { syncLiveRates } from '../lib/rates'
import {
  createShare,
  createSpace,
  getLastSyncAt,
  joinSpace,
  removeShare,
  syncNow,
  requestTelegramLink,
  refreshTelegram,
} from '../lib/sync'
import { formatNumber, parseUserNumber } from '../lib/format'
import type { Settings } from '../lib/types'

interface Props {
  open: boolean
  settings: Settings
  onClose: () => void
}

const inputCls =
  'w-full rounded-[var(--radius-control)] border border-line-strong bg-canvas px-3 py-2.5 text-sm text-ink outline-none transition-shadow focus-visible:border-accent/60 focus-visible:shadow-[0_0_0_3px_var(--color-accent-line)]'

const smallBtn =
  'flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-line-strong px-3 py-1.5 text-xs font-medium text-ink-60 transition-colors hover:border-accent/50 hover:text-accent disabled:opacity-50 disabled:hover:border-line-strong disabled:hover:text-ink-60'

const BOT_URL = import.meta.env.VITE_BOT_URL ?? 'https://t.me/eshterakino_bot'

export default function SettingsSheet({ open, settings, onClose }: Props) {
  const [syncing, setSyncing] = useState(false)
  const [syncFailed, setSyncFailed] = useState(false)
  const [usdText, setUsdText] = useState<string | null>(null)
  const [eurText, setEurText] = useState<string | null>(null)
  const [joinKey, setJoinKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  // chat settings are drafted locally; null = show the stored value
  const [link, setLink] = useState<{ url: string; device?: string; expires: number }>()
  const pendingLink =
    link && link.device === settings.deviceToken && !settings.telegramChatId ? link.url : undefined
  useEffect(() => {
    if (!link) return
    const timeout = setTimeout(() => setLink(undefined), Math.max(0, link.expires - Date.now()))
    return () => clearTimeout(timeout)
  }, [link])
  useEffect(() => {
    if (!open || !settings.deviceToken || !settings.telegramAvailable) return
    const refresh = () =>
      void refreshTelegram(settings).catch(() => setError('بررسی اتصال تلگرام ممکن نشد.'))
    window.addEventListener('focus', refresh)
    const interval = pendingLink ? setInterval(refresh, 4000) : undefined
    return () => {
      window.removeEventListener('focus', refresh)
      clearInterval(interval)
    }
  }, [open, pendingLink, settings])
  const [timesDraft, setTimesDraft] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [statsOn, setStatsOn] = useState(analyticsEnabled)

  if (!open) return null

  const copy = async (text: string, tag: string) => {
    await navigator.clipboard.writeText(text)
    setCopied(tag)
    setTimeout(() => setCopied(null), 1500)
  }

  const sync = async () => {
    setSyncing(true)
    setSyncFailed(false)
    const ok = await syncLiveRates(settings)
    setSyncing(false)
    if (!ok) setSyncFailed(true)
  }

  const setManualRate = (patch: Partial<Settings>) =>
    void db.settings.put({ ...settings, ...patch, manualRates: true })

  const timesValue = timesDraft ?? settings.reminderTimes ?? '09:00'
  const times = parseTimes(timesValue)
  // typed text that parses to nothing — nothing readable to save
  const timesInvalid = timesDraft !== null && times.length === 0
  const chatDirty = timesDraft !== null && timesDraft.trim() !== (settings.reminderTimes ?? '09:00')

  const saveChatSettings = async () => {
    // store the canonical badge list, not the raw text, and push to the server
    // right away so the dispatcher picks the new times up on the next minute
    const next = { ...settings, reminderTimes: times.join(',') || settings.reminderTimes }
    if ((await syncNow(next, 'times')) !== 'ok') throw new Error('Reminder settings sync failed')
    setTimesDraft(null)
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch {
      setError('اتصال به سرور ممکن نشد.')
    }
    setBusy(false)
  }

  const updated = settings.ratesUpdatedAt
    ? new Intl.DateTimeFormat('fa-IR', { dateStyle: 'short', timeStyle: 'short' }).format(
        new Date(settings.ratesUpdatedAt),
      )
    : null

  const lastSync = getLastSyncAt()
  const lastSyncText = lastSync
    ? new Intl.DateTimeFormat('fa-IR', { dateStyle: 'short', timeStyle: 'short' }).format(
        new Date(lastSync),
      )
    : null

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        aria-label="بستن"
        onClick={onClose}
        className="absolute inset-0 bg-[rgb(0_0_0/0.72)] backdrop-blur-sm"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="تنظیمات"
        className="sheet-up relative max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-[var(--radius-card)] border border-line bg-surface p-6 sm:rounded-[var(--radius-card)]"
      >
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-xl font-extrabold">تنظیمات</h2>
          <button
            onClick={onClose}
            aria-label="بستن"
            className="cursor-pointer rounded-full p-2 text-ink-60 transition-colors hover:bg-raised hover:text-ink"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="space-y-6">
          {error && (
            <p
              role="alert"
              className="rounded-[var(--radius-control)] bg-danger/10 p-3 text-xs text-danger"
            >
              {error}
            </p>
          )}

          <fieldset>
            <legend className="mb-3 text-sm font-bold">رنگ اصلی</legend>
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  ['violet', 'بنفش', '#bba4ff'],
                  ['mint', 'نعنایی', '#68efc2'],
                  ['blue', 'آبی', '#83bcff'],
                  ['amber', 'کهربایی', '#ffbd63'],
                ] as const
              ).map(([key, label, color]) => {
                const selected = (settings.accent ?? 'violet') === key
                return (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={selected}
                    onClick={() => void db.settings.update('app', { accent: key })}
                    className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-line py-3 text-xs hover:bg-raised aria-pressed:border-accent aria-pressed:bg-accent-dim"
                  >
                    <span
                      className="grid size-6 place-items-center rounded-full text-on-accent"
                      style={{ background: color }}
                    >
                      {selected && <Check size={16} />}
                    </span>
                    {label}
                  </button>
                )
              })}
            </div>
          </fieldset>
          <button
            type="button"
            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-line p-3 text-xs hover:bg-raised"
            onClick={() =>
              document.getElementById('telegram-setup')?.scrollIntoView({ block: 'start' })
            }
          >
            <span className="flex items-center gap-2 font-bold">
              <Bell size={16} />
              یادآوری تلگرام
            </span>
            <span className="text-accent">
              {settings.telegramAvailable === false
                ? 'ربات غیرفعال است'
                : !settings.telegramChatId
                  ? 'راه‌اندازی'
                  : settings.remindersPaused
                    ? 'متوقف'
                    : 'متصل'}
            </span>
          </button>
          <ToggleRow
            label="نمایش اعداد فارسی"
            checked={settings.persianDigits}
            onToggle={() =>
              void db.settings.put({ ...settings, persianDigits: !settings.persianDigits })
            }
          />

          <ToggleRow
            label="آمار ناشناس استفاده"
            checked={statsOn}
            disabled={analyticsBlockedByBrowser()}
            onToggle={() => {
              setAnalyticsEnabled(!statsOn)
              setStatsOn(!statsOn)
            }}
            note={
              analyticsBlockedByBrowser()
                ? 'مرورگرت Do Not Track رو روشن کرده؛ هیچ آماری فرستاده نمی‌شه.'
                : 'فقط شمارش صفحه‌ها و دکمه‌ها، بدون نام اشتراک، مبلغ یا هر چیزی که تایپ می‌کنی.'
            }
          />

          <fieldset className="rounded-[var(--radius-card)] border border-line p-4">
            <legend className="px-2 text-xs font-medium text-ink-60">نرخ ارز</legend>
            <div className="mb-4 flex items-center justify-between gap-3">
              <p className="text-xs leading-relaxed text-ink-38">
                {settings.manualRates
                  ? 'نرخ دستی فعال است؛ برای برگشت به نرخ لحظه‌ای، همگام‌سازی کن.'
                  : updated
                    ? `نرخ لحظه‌ای نرخ‌آیو · آخرین به‌روزرسانی ${updated}`
                    : 'نرخ لحظه‌ای از نرخ‌آیو گرفته می‌شود.'}
              </p>
              <button
                type="button"
                onClick={() => void sync()}
                disabled={syncing}
                className={smallBtn}
              >
                <RefreshCw className={`size-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden />
                {syncing ? 'در حال دریافت…' : 'نرخ لحظه‌ای'}
              </button>
            </div>
            {syncFailed && (
              <p role="alert" className="mb-3 text-xs text-danger">
                دریافت نرخ لحظه‌ای ممکن نشد؛ نرخ دستی را وارد کن.
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="usd-rate" className="mb-2 block text-xs text-ink-60">
                  دلار (تومان)
                </label>
                <input
                  id="usd-rate"
                  inputMode="numeric"
                  value={usdText ?? formatNumber(settings.usdRate, settings.persianDigits)}
                  onChange={(e) => setUsdText(e.target.value)}
                  onBlur={() => {
                    if (usdText !== null) {
                      setManualRate({ usdRate: parseUserNumber(usdText) || settings.usdRate })
                      setUsdText(null)
                    }
                  }}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="eur-rate" className="mb-2 block text-xs text-ink-60">
                  یورو (تومان)
                </label>
                <input
                  id="eur-rate"
                  inputMode="numeric"
                  value={eurText ?? formatNumber(settings.eurRate, settings.persianDigits)}
                  onChange={(e) => setEurText(e.target.value)}
                  onBlur={() => {
                    if (eurText !== null) {
                      setManualRate({ eurRate: parseUserNumber(eurText) || settings.eurRate })
                      setEurText(null)
                    }
                  }}
                  className={inputCls}
                />
              </div>
            </div>
          </fieldset>

          <fieldset
            id="telegram-setup"
            className="scroll-mt-4 rounded-[var(--radius-card)] border border-line p-4"
          >
            <legend className="px-2 text-xs font-medium text-ink-60">
              همگام‌سازی و یادآوری تلگرام
            </legend>

            {!settings.deviceToken ? (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-ink-38">
                  برای یادآوری تلگرام، یک فضای همگام‌سازی بساز تا اشتراک‌ها روی سرور ذخیره شوند. روی
                  دستگاه بعدی فقط کلید رو وارد کن.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run(() => createSpace(settings))}
                    className={smallBtn}
                  >
                    <RefreshCcwDot className="size-3.5" aria-hidden />
                    ساخت فضای تازه
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    value={joinKey}
                    onChange={(e) => setJoinKey(e.target.value)}
                    placeholder="کلید فضای موجود…"
                    className={inputCls}
                    dir="ltr"
                  />
                  <button
                    type="button"
                    disabled={busy || joinKey.trim().length < 4}
                    onClick={() => void run(() => joinSpace(settings, joinKey))}
                    className={`${smallBtn} self-stretch justify-center`}
                  >
                    پیوستن
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-line bg-canvas p-3">
                  <div className="min-w-0">
                    <p className="text-xs text-ink-38">کلید فضای شما</p>
                    <p dir="ltr" className="text-sm font-bold tracking-widest">
                      {settings.syncKey}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copy(settings.syncKey ?? '', 'key')}
                    className={smallBtn}
                  >
                    {copied === 'key' ? (
                      <Check className="size-3.5 text-accent" aria-hidden />
                    ) : (
                      <Copy className="size-3.5" aria-hidden />
                    )}
                    {copied === 'key' ? 'کپی شد' : 'کپی'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 text-xs text-ink-38">
                  <span>
                    {lastSyncText ? `آخرین همگام‌سازی: ${lastSyncText}` : 'هنوز همگام نشده'}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run(() => syncNow(settings).then(() => {}))}
                    className={smallBtn}
                  >
                    <RefreshCw className="size-3.5" aria-hidden />
                    همگام‌سازی کن
                  </button>
                </div>

                <div className="space-y-3 border-t border-line pt-4 text-xs leading-6">
                  <h3 className="flex items-center gap-2 text-sm font-bold">
                    <Bell size={16} />
                    یادآوری تلگرام
                  </h3>
                  {settings.telegramAvailable === false && !settings.telegramChatId ? (
                    <p className="text-ink-60">ربات روی این سرور فعال نیست.</p>
                  ) : settings.telegramChatId ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <a className="text-accent" href={BOT_URL} target="_blank" rel="noreferrer">
                        {settings.telegramAvailable === false
                          ? 'ربات غیرفعال است'
                          : settings.remindersPaused
                            ? 'متوقف · فعال‌سازی در ربات'
                            : 'متصل · باز کردن ربات'}
                      </a>
                      <button
                        disabled={busy}
                        className={smallBtn}
                        onClick={() =>
                          void run(async () => {
                            if ((await syncNow(settings, 'unlink')) !== 'ok')
                              throw new Error('unlink failed')
                            setLink(undefined)
                            track('telegram_unlink')
                          })
                        }
                      >
                        قطع اتصال
                      </button>
                    </div>
                  ) : (
                    <>
                      <p className="text-ink-60">
                        لینک خصوصی را باز کن و در ربات Start را بزن. لینک فقط یک بار و تا ۱۰ دقیقه
                        اعتبار دارد.
                      </p>
                      {pendingLink && (
                        <a
                          className="block rounded-xl bg-accent p-2 text-center font-bold text-on-accent"
                          target="_blank"
                          rel="noreferrer"
                          href={pendingLink}
                        >
                          باز کردن تلگرام
                        </a>
                      )}
                      <button
                        className={smallBtn}
                        disabled={busy}
                        onClick={() =>
                          void run(async () =>
                            setLink({
                              url: await requestTelegramLink(settings),
                              device: settings.deviceToken,
                              expires: Date.now() + 600000,
                            }),
                          )
                        }
                      >
                        {pendingLink ? 'ساخت لینک تازه' : 'اتصال به تلگرام'}
                      </button>
                    </>
                  )}
                </div>

                <div>
                  <label htmlFor="reminder-times" className="mb-2 block text-xs text-ink-60">
                    ساعت‌های یادآوری (به وقت تهران)
                  </label>
                  <input
                    id="reminder-times"
                    value={timesValue}
                    onChange={(e) => setTimesDraft(e.target.value)}
                    placeholder="هرچی راحتی: 9 / 21:00 / ۷:۳۰"
                    dir="ltr"
                    className={inputCls}
                  />
                  {times.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {times.map((t) => (
                        <span
                          key={t}
                          dir="ltr"
                          className="flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent-dim px-2.5 py-1 text-[11px] font-bold text-accent"
                        >
                          <Bell className="size-3" aria-hidden />
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                  {timesInvalid && (
                    <p role="alert" className="mt-2 text-[11px] text-danger">
                      هیچ ساعت خوانایی پیدا نشد — مثلاً ۹ یا ۱۶:۳۰ بنویس.
                    </p>
                  )}
                  <p className="mt-2 text-[11px] leading-relaxed text-ink-38">
                    هر روز سر این ساعت‌ها یادآوری می‌گیری — هر فرمتی راحت باشه می‌فهمیم؛ هر عدد
                    خوانا یک یادآوری جدیده.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={!chatDirty || timesInvalid || busy}
                  onClick={() => void run(saveChatSettings)}
                  className={
                    chatDirty
                      ? 'flex w-full cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] bg-accent px-4 py-2.5 text-sm font-bold text-on-accent transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50'
                      : smallBtn + ' w-full justify-center'
                  }
                >
                  {saved ? (
                    <>
                      <Check className="size-4 text-accent" aria-hidden />
                      ذخیره شد
                    </>
                  ) : (
                    'ذخیره تنظیمات یادآوری'
                  )}
                </button>

                <div className="border-t border-line pt-4">
                  {settings.shareUrl ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-line bg-canvas p-3">
                        <p dir="ltr" className="truncate text-xs text-ink-60">
                          {settings.shareUrl}
                        </p>
                        <button
                          type="button"
                          onClick={() => void copy(settings.shareUrl ?? '', 'share')}
                          className={smallBtn}
                        >
                          {copied === 'share' ? (
                            <Check className="size-3.5 text-accent" aria-hidden />
                          ) : (
                            <Copy className="size-3.5" aria-hidden />
                          )}
                          {copied === 'share' ? 'کپی شد' : 'کپی'}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void run(() => removeShare(settings))}
                        className={`${smallBtn} hover:border-danger/50 hover:text-danger`}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                        غیرفعال‌کردن لینک
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs leading-relaxed text-ink-38">
                        لینک ناشناس بساز تا دیگران فقط فهرستت رو ببینن — برای تقسیم هزینه خانواده.
                      </p>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void run(() => createShare(settings).then(() => undefined))}
                        className={smallBtn}
                      >
                        <Link2 className="size-3.5" aria-hidden />
                        ساخت لینک
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="mt-4 border-t border-line pt-3">
              <label htmlFor="sync-server" className="mb-2 block text-[11px] text-ink-38">
                آدرس سرور همگام‌سازی
              </label>
              <input
                id="sync-server"
                value={settings.syncServer}
                onChange={(e) =>
                  void db.settings.put({ ...settings, syncServer: e.target.value.trim() })
                }
                dir="ltr"
                className={`${inputCls} text-xs`}
              />
            </div>
          </fieldset>

          <p className="text-center text-xs leading-relaxed text-ink-38">
            بدون همگام‌سازی، همه‌چیز فقط روی همین دستگاه ذخیره می‌شه — بدون سرور.
          </p>
        </div>
      </div>
    </div>
  )
}

/** One settings switch. Both rows share this so the border, padding and height
    stay identical whether or not the row carries an explanation underneath. */
function ToggleRow({
  label,
  checked,
  onToggle,
  note,
  disabled,
}: {
  label: string
  checked: boolean
  onToggle: () => void
  note?: string
  disabled?: boolean
}) {
  return (
    <div className="overflow-hidden rounded-[var(--radius-control)] border border-line bg-canvas transition-colors has-[button:hover]:border-line-strong">
      <button
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={onToggle}
        className="flex w-full cursor-pointer items-center justify-between p-4 transition-colors disabled:cursor-default disabled:opacity-60"
      >
        <span className="text-sm font-medium">{label}</span>
        <span
          aria-hidden
          className={`relative h-6.5 w-11 rounded-full transition-colors ${
            checked ? 'bg-accent' : 'bg-raised'
          }`}
        >
          <span
            className={`absolute top-1 size-4.5 rounded-full transition-all ${
              checked ? 'right-1 bg-on-accent' : 'right-[1.375rem] bg-ink-38'
            }`}
          />
        </span>
      </button>
      {note && (
        <p className="border-t border-line px-4 py-3 text-[11px] leading-relaxed text-ink-38">
          {note}
        </p>
      )}
    </div>
  )
}
