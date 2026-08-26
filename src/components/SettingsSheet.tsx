import { useState } from 'react'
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
import { createShare, createSpace, getLastSyncAt, joinSpace, removeShare, syncNow } from '../lib/sync'
import { formatNumber, parseUserNumber } from '../lib/format'
import type { Settings } from '../lib/types'

interface Props {
  open: boolean
  settings: Settings
  onClose: () => void
}

const inputCls =
  'w-full rounded-[var(--radius-control)] border border-line-strong bg-canvas px-3 py-2.5 text-sm text-ink outline-none transition-shadow focus-visible:border-accent/60 focus-visible:shadow-[0_0_0_3px_rgb(232_163_61/0.18)]'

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
  const [tgDraft, setTgDraft] = useState<string | null>(null)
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

  const tgValue = tgDraft ?? settings.telegramChatId ?? ''
  const timesValue = timesDraft ?? settings.reminderTimes ?? '09:00'
  const times = parseTimes(timesValue)
  // typed text that parses to nothing — nothing readable to save
  const timesInvalid = timesDraft !== null && times.length === 0
  const chatDirty =
    (tgDraft !== null && tgDraft.trim() !== (settings.telegramChatId ?? '')) ||
    (timesDraft !== null && timesDraft.trim() !== (settings.reminderTimes ?? '09:00'))

  const saveChatSettings = async () => {
    // store the canonical badge list, not the raw text, and push to the server
    // right away so the dispatcher picks the new times up on the next minute
    const next = {
      ...settings,
      telegramChatId: tgValue.trim() || undefined,
      reminderTimes: times.join(',') || settings.reminderTimes,
    }
    await db.settings.put(next)
    // the chat id itself is never sent — only that a link now exists, and how
    // many reminder times this space asked for
    track(next.telegramChatId ? 'telegram_link' : 'telegram_unlink', {
      times: times.length,
    })
    setTgDraft(null)
    setTimesDraft(null)
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
    void syncNow(next)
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
        className="absolute inset-0 bg-[rgb(10_8_6/0.72)] backdrop-blur-sm"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="تنظیمات"
        className="rise-in relative max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-[var(--radius-card)] border border-line bg-surface p-6 sm:rounded-[var(--radius-card)]"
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
            <p role="alert" className="rounded-[var(--radius-control)] bg-danger/10 p-3 text-xs text-danger">
              {error}
            </p>
          )}

          <button
            role="switch"
            aria-checked={settings.persianDigits}
            onClick={() =>
              void db.settings.put({ ...settings, persianDigits: !settings.persianDigits })
            }
            className="flex w-full cursor-pointer items-center justify-between rounded-[var(--radius-control)] border border-line bg-canvas p-4 transition-colors hover:border-line-strong"
          >
            <span className="text-sm font-medium">نمایش اعداد فارسی</span>
            <span
              aria-hidden
              className={`relative h-6.5 w-11 rounded-full transition-colors ${
                settings.persianDigits ? 'bg-accent' : 'bg-raised'
              }`}
            >
              <span
                className={`absolute top-1 size-4.5 rounded-full transition-all ${
                  settings.persianDigits ? 'right-1 bg-on-accent' : 'right-[1.375rem] bg-ink-38'
                }`}
              />
            </span>
          </button>

          <div className="rounded-[var(--radius-control)] border border-line bg-canvas">
            <button
              role="switch"
              aria-checked={statsOn}
              disabled={analyticsBlockedByBrowser()}
              onClick={() => {
                setAnalyticsEnabled(!statsOn)
                setStatsOn(!statsOn)
              }}
              className="flex w-full cursor-pointer items-center justify-between p-4 transition-colors hover:bg-raised/40 disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent"
            >
              <span className="text-sm font-medium">آمار ناشناس استفاده</span>
              <span
                aria-hidden
                className={`relative h-6.5 w-11 rounded-full transition-colors ${
                  statsOn ? 'bg-accent' : 'bg-raised'
                }`}
              >
                <span
                  className={`absolute top-1 size-4.5 rounded-full transition-all ${
                    statsOn ? 'right-1 bg-on-accent' : 'right-[1.375rem] bg-ink-38'
                  }`}
                />
              </span>
            </button>
            <p className="border-t border-line px-4 py-3 text-[11px] leading-relaxed text-ink-38">
              {analyticsBlockedByBrowser()
                ? 'مرورگرت Do Not Track رو روشن کرده؛ هیچ آماری فرستاده نمی‌شه.'
                : 'فقط شمارش صفحه‌ها و دکمه‌ها، بدون نام اشتراک، مبلغ یا هر چیزی که تایپ می‌کنی.'}
            </p>
          </div>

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
              <button type="button" onClick={() => void sync()} disabled={syncing} className={smallBtn}>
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

          <fieldset className="rounded-[var(--radius-card)] border border-line p-4">
            <legend className="px-2 text-xs font-medium text-ink-60">همگام‌سازی بین دستگاه‌ها</legend>

            {!settings.deviceToken ? (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-ink-38">
                  با ساخت یک فضای همگام‌سازی، اشتراک‌هات بین همه دستگاه‌هات یکی می‌مونه. روی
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

                <div>
                  <label htmlFor="tg-chat" className="mb-2 block text-xs text-ink-60">
                    شناسه چت تلگرام (برای یادآوری روزانه)
                  </label>
                  <input
                    id="tg-chat"
                    value={tgValue}
                    onChange={(e) => setTgDraft(e.target.value)}
                    placeholder="مثلاً ۱۲۳۴۵۶۷۸۹"
                    dir="ltr"
                    className={inputCls}
                  />
                  <p className="mt-2 text-[11px] leading-relaxed text-ink-38">
                    در تلگرام به{' '}
                    <a
                      href={BOT_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent"
                    >
                      ربات اشتراکینو
                    </a>{' '}
                    پیام بده («/start») — چند ثانیه بعد شناسه چتت رو برمی‌گردونه. همون عدد رو اینجا
                    وارد کن.
                  </p>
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
