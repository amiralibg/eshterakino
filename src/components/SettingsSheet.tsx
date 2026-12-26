import { useEffect, useRef, useState } from 'react'
import {
  Settings2,
  ArchiveRestore,
  Bell,
  Check,
  Cloud,
  Copy,
  Download,
  Laptop,
  Link2,
  LogOut,
  RefreshCcwDot,
  RefreshCw,
  Trash2,
  Upload,
  UserRound,
  Wallet,
} from 'lucide-react'
import {
  analyticsBlockedByBrowser,
  analyticsEnabled,
  setAnalyticsEnabled,
  track,
} from '../lib/analytics'
import { deleteAccount, logoutAccount } from '../lib/auth'
import { db } from '../lib/db'
import {
  buildJsonExport,
  buildPaymentsCsv,
  buildSubscriptionsCsv,
  downloadTextFile,
  previewJsonImport,
  todayStamp,
  type ImportPreview,
} from '../lib/export'
import { parseTimes } from '../lib/reminderTimes'
import { syncLiveRates } from '../lib/rates'
import {
  createManualBackup,
  createShare,
  createSpace,
  getLastSyncAt,
  joinSpace,
  listBackups,
  listDevices,
  previewBackupRestore,
  refreshTelegram,
  removeShare,
  restoreBackup,
  revokeDevice,
  syncNow,
  type BackupPreview,
  type BackupSummary,
  type DeviceInfo,
} from '../lib/sync'
import { formatNumber, parseUserNumber } from '../lib/format'
import type { Settings } from '../lib/types'
import { Sheet, toast } from './ui'

interface Props {
  initialSection: string
  open: boolean
  settings: Settings
  onTelegram: () => void
  onClose: () => void
  onOpenAuth: () => void
}

const inputCls =
  'w-full rounded-[var(--radius-control)] border border-line-strong bg-canvas px-3 py-2.5 text-sm text-ink outline-none transition-shadow focus-visible:border-accent/60 focus-visible:shadow-[0_0_0_3px_var(--color-accent-line)]'

const smallBtn =
  'flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-line-strong px-3 py-1.5 text-xs font-medium text-ink-60 transition-colors hover:border-accent/50 hover:text-accent disabled:opacity-50 disabled:hover:border-line-strong disabled:hover:text-ink-60'

const BOT_URL = import.meta.env.VITE_BOT_URL ?? 'https://t.me/eshterakino_bot'

const BACKUP_REASONS: Record<string, string> = {
  auto: 'پشتیبان خودکار',
  manual: 'پشتیبان دستی',
  before_delete: 'قبل از حذف اشتراک',
  pre_merge: 'قبل از ادغام حساب',
  pre_restore: 'قبل از بازیابی قبلی',
}

export default function SettingsSheet({
  initialSection,
  open,
  settings,
  onTelegram,
  onClose,
  onOpenAuth,
}: Props) {
  const [syncing, setSyncing] = useState(false)
  const [syncFailed, setSyncFailed] = useState(false)
  const [usdText, setUsdText] = useState<string | null>(null)
  const [eurText, setEurText] = useState<string | null>(null)
  const [budgetText, setBudgetText] = useState<string | null>(null)
  const [joinKey, setJoinKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [timesDraft, setTimesDraft] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [statsOn, setStatsOn] = useState(analyticsEnabled)

  // Cloud recovery state
  const [backups, setBackups] = useState<BackupSummary[]>([])
  const [restorePreview, setRestorePreview] = useState<BackupPreview | null>(null)
  const [devices, setDevices] = useState<DeviceInfo[]>([])
  const [showRecovery, setShowRecovery] = useState(false)
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false)
  const [deleteCloudData, setDeleteCloudData] = useState(false)

  // Local JSON import preview state
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null)

  useEffect(() => {
    if (!open || !settings.deviceToken || !settings.telegramAvailable) return
    const refresh = () =>
      void refreshTelegram(settings).catch(() => setError('بررسی اتصال تلگرام ممکن نشد.'))
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
    }
  }, [open, settings])

  const loadRecoveryData = async () => {
    if (!settings.deviceToken) return
    try {
      const [bRes, dRes] = await Promise.all([listBackups(settings), listDevices(settings)])
      setBackups(bRes.backups)
      setDevices(dRes)
      if (bRes.lastBackupAt) {
        await db.settings.update('app', {
          lastBackupAt: new Date(bRes.lastBackupAt).toISOString(),
        })
      }
    } catch {
      /* recovery server might be offline */
    }
  }

  useEffect(() => {
    if (open && showRecovery && settings.deviceToken) {
      void loadRecoveryData()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, showRecovery, settings.deviceToken])

  const [section, setSection] = useState(initialSection)
  if (!open) return null

  const fa = settings.persianDigits
  const n = (v: number) => formatNumber(v, fa)

  const formatDateTime = (isoOrMs: string | number | undefined | null) => {
    if (!isoOrMs) return null
    return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'short', timeStyle: 'short' }).format(
      new Date(isoOrMs),
    )
  }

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
  const timesInvalid = timesDraft !== null && times.length === 0
  const chatDirty = timesDraft !== null && timesDraft.trim() !== (settings.reminderTimes ?? '09:00')

  const saveChatSettings = async () => {
    const next = { ...settings, reminderTimes: times.join(',') || settings.reminderTimes }
    if ((await syncNow(next, 'times')) !== 'ok') throw new Error('ساعت یادآوری ذخیره نشد. دوباره امتحان کن.')
    setTimesDraft(null)
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError(err instanceof Error && /[آ-ی]/.test(err.message) ? err.message : 'به سرور وصل نشدیم. دوباره امتحان کن.')
    }
    setBusy(false)
  }

  const handleJsonExport = async () => {
    const [subs, payments] = await Promise.all([
      db.subscriptions.toArray(),
      db.payments.toArray(),
    ])
    const payload = buildJsonExport(subs, payments, settings)
    downloadTextFile(
      `mahowl-backup-${todayStamp()}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8',
    )
    toast('فایل پشتیبان JSON دانلود شد')
  }

  const handleCsvExport = async () => {
    const [subs, payments] = await Promise.all([
      db.subscriptions.toArray(),
      db.payments.toArray(),
    ])
    downloadTextFile(
      `mahowl-subscriptions-${todayStamp()}.csv`,
      buildSubscriptionsCsv(subs, settings),
      'text/csv;charset=utf-8',
    )
    if (payments.some((p) => !p.deleted)) {
      downloadTextFile(
        `mahowl-payments-${todayStamp()}.csv`,
        buildPaymentsCsv(payments),
        'text/csv;charset=utf-8',
      )
    }
    toast('فایل CSV دانلود شد')
  }

  const handleImportFile = async (file: File) => {
    const text = await file.text()
    const [subs, payments] = await Promise.all([
      db.subscriptions.toArray(),
      db.payments.toArray(),
    ])
    const preview = previewJsonImport(text, subs, payments)
    setImportPreview(preview)
  }

  const applyJsonImport = async () => {
    if (!importPreview || !importPreview.ok) return
    setBusy(true)
    try {
      await db.transaction('rw', db.subscriptions, db.payments, db.settings, async () => {
        const existingSubs = new Map((await db.subscriptions.toArray()).map((s) => [s.uid, s]))
        for (const sub of [...importPreview.newSubs, ...importPreview.updatedSubs]) {
          const own = existingSubs.get(sub.uid)
          await db.subscriptions.put({ ...sub, id: own?.id })
        }
        const existingPays = new Map((await db.payments.toArray()).map((p) => [p.uid, p]))
        for (const pay of importPreview.newPayments) {
          const own = existingPays.get(pay.uid)
          await db.payments.put({ ...pay, id: own?.id })
        }
        if (importPreview.preferences) {
          const cur = (await db.settings.get('app')) ?? settings
          await db.settings.put({ ...cur, ...importPreview.preferences })
        }
      })
      toast(
        `${n(importPreview.newSubs.length + importPreview.updatedSubs.length)} اشتراک و ${n(importPreview.newPayments.length)} پرداخت وارد شد`,
        undefined,
        true,
      )
      setImportPreview(null)
    } finally {
      setBusy(false)
    }
  }

  const updated = formatDateTime(settings.ratesUpdatedAt)
  const lastSyncText = formatDateTime(getLastSyncAt())
  const lastBackupText = formatDateTime(settings.lastBackupAt)

  return (
    <Sheet icon={<Settings2 size={20}/>} open={open} title="تنظیمات" wide onClose={onClose}>
        <nav className="settings-tabs sticky top-0 z-10 mb-5 flex gap-1 bg-surface py-2" aria-label="بخش‌های تنظیمات">
          {['حساب', 'هزینه‌ها', 'نمایش', 'فایل‌ها'].map(label =>
            <button type="button" key={label} aria-pressed={section === label}
              className="min-h-11 flex-1 cursor-pointer rounded-xl text-sm text-ink-60 hover:bg-raised aria-pressed:bg-accent-dim aria-pressed:font-bold aria-pressed:text-accent"
              onClick={e => {
                setSection(label)
                e.currentTarget.parentElement?.parentElement?.scrollTo(0, 0)
              }}>{label}</button>
          )}
        </nav>
        <div className="space-y-5">
          {error && (
            <p
              role="alert"
              className="rounded-[var(--radius-control)] bg-danger/10 p-3 text-xs text-danger"
            >
              {error}
            </p>
          )}

          <div hidden={section !== 'حساب'} className="space-y-5">
          {/* Optional Account */}
          <fieldset className="rounded-[var(--radius-card)] border border-line p-4">
            <legend className="px-2 text-xs font-medium text-ink-60">حساب من</legend>
            {settings.accountEmail ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-sm font-bold">
                      <Cloud size={15} className="text-accent" aria-hidden />
                      <span dir="ltr" className="truncate">
                        {settings.accountEmail}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-60">
                      {lastBackupText
                        ? `آخرین پشتیبان موفق: ${lastBackupText}`
                        : 'متصل به پشتیبان و همگام‌سازی ابری'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await logoutAccount(settings.syncServer)
                        toast('از حساب خارج شدی. فهرستت روی این دستگاه موند.')
                      })
                    }
                    className={smallBtn}
                  >
                    <LogOut size={13} aria-hidden />
                    خروج از حساب
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmDeleteAccount((v) => !v)}
                    className={`${smallBtn} hover:border-danger/50 hover:text-danger`}
                  >
                    <Trash2 size={13} aria-hidden />
                    حذف حساب
                  </button>
                </div>

                {confirmDeleteAccount && (
                  <div className="space-y-3 rounded-[var(--radius-control)] border border-danger/40 bg-danger-dim p-3 text-xs">
                    <p className="leading-relaxed text-ink">
                      با حذف حساب، نشست‌های ورود پاک می‌شن. اشتراک‌های محلی این مرورگر دست‌نخورده
                      می‌مونن.
                    </p>
                    <label className="flex cursor-pointer items-center gap-2 text-ink-80">
                      <input
                        type="checkbox"
                        checked={deleteCloudData}
                        onChange={(e) => setDeleteCloudData(e.target.checked)}
                        className="size-4 accent-[var(--color-danger)]"
                      />
                      نسخه‌های پشتیبان ابری و اتصال تلگرام این فضا هم پاک بشن
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            await deleteAccount(settings.syncServer, deleteCloudData)
                            setConfirmDeleteAccount(false)
                            toast('حساب کاربری حذف شد.')
                          })
                        }
                        className="cursor-pointer rounded-lg bg-danger px-3 py-1.5 font-bold text-on-accent"
                      >
                        حذف حساب
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAccount(false)}
                        className={smallBtn}
                      >
                        انصراف
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs leading-relaxed text-ink-60">
                  وارد شو تا روی دستگاه‌های دیگه هم به فهرستت دسترسی داشته باشی.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onOpenAuth()
                  }}
                  className={smallBtn + ' border-accent-line text-accent'}
                >
                  <UserRound size={13} aria-hidden />
                  ورود
                </button>
              </div>
            )}
          </fieldset>

          <button
            type="button"
            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-line p-3 text-xs hover:bg-raised"
            onClick={() => settings.telegramChatId
              ? document.getElementById('telegram-setup')?.scrollIntoView({ block: 'start' })
              : onTelegram()
            }
          >
            <span className="flex items-center gap-2 font-bold">
              <Bell size={16} />
              یادآوری تلگرام
            </span>
            <span className="text-accent">
              {settings.telegramAvailable === false
                ? 'ربات خاموشه'
                : !settings.telegramChatId
                  ? 'راه‌اندازی'
                  : settings.remindersPaused
                    ? 'متوقف'
                    : 'متصل'}
            </span>
          </button>

          {/* Sync, Cloud Backups, Devices & Telegram */}
          <fieldset
            className="scroll-mt-4 rounded-[var(--radius-card)] border border-line p-4"
          >
            <legend className="px-2 text-xs font-medium text-ink-60">
              همگام‌سازی، پشتیبان ابری و تلگرام
            </legend>

            {!settings.deviceToken ? (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-ink-38">
                  برای دسترسی از چند دستگاه، یه فضای تازه بساز و کلیدش رو توی دستگاه بعدی وارد کن. اگه کلید داری، همین‌جا بنویسش.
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

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-38">
                  <div className="space-y-0.5">
                    <p>{lastSyncText ? `آخرین همگام‌سازی: ${lastSyncText}` : 'هنوز همگام نشده'}</p>
                    {lastBackupText && <p className="text-ink-60">آخرین پشتیبان موفق: {lastBackupText}</p>}
                  </div>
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

                {/* Versioned Backups & Connected Devices */}
                <div className="border-t border-line pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowRecovery((v) => !v)}
                      className="flex cursor-pointer items-center gap-1.5 text-xs font-bold text-ink hover:text-accent"
                    >
                      <ArchiveRestore size={15} className="text-accent" aria-hidden />
                      نسخه‌های قبلی و دستگاه‌ها
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await createManualBackup(settings)
                          await loadRecoveryData()
                          setShowRecovery(true)
                          toast('نسخه پشتیبان ابری ذخیره شد')
                        })
                      }
                      className={smallBtn}
                    >
                      ذخیره نسخه پشتیبان
                    </button>
                  </div>

                  {showRecovery && (
                    <div className="mt-3 space-y-4">
                      {/* Backups list */}
                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold text-ink-60">
                          نسخه‌های پشتیبان جدا از همگام‌سازی نگه داشته می‌شن تا حذف اشتباه قابل برگشت باشه:
                        </p>
                        {backups.length === 0 ? (
                          <p className="rounded-lg border border-line bg-canvas p-3 text-xs text-ink-38">
                            هنوز نسخه پشتیبان نداری. برای ساختنش روی «ذخیره نسخه پشتیبان» بزن.
                          </p>
                        ) : (
                          <ul className="space-y-1.5">
                            {backups.slice(0, 6).map((b) => (
                              <li
                                key={b.id}
                                className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-line bg-canvas px-3 py-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-ink">
                                    نسخه {n(b.version)} · {BACKUP_REASONS[b.reason] ?? b.reason}
                                  </p>
                                  <p className="text-[11px] text-ink-60">
                                    {formatDateTime(b.createdAt)} · {n(b.subCount)} اشتراک ·{' '}
                                    {n(b.paymentCount)} پرداخت
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void run(async () => {
                                      const prev = await previewBackupRestore(settings, b.id)
                                      setRestorePreview(prev)
                                    })
                                  }
                                  className={smallBtn}
                                >
                                  پیش‌نمایش
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}

                        {restorePreview && (
                          <div className="space-y-2 rounded-[var(--radius-control)] border border-accent-line bg-accent-dim p-3 text-xs">
                            <p className="font-bold text-ink">
                              پیش‌نمایش بازیابی نسخه {n(restorePreview.backup.version)}
                            </p>
                            <ul className="space-y-0.5 text-ink-80">
                              <li>• اشتراک‌ها بعد از بازیابی: <b className="num">{n(restorePreview.diff.snapshotSubCount)}</b> (فعلی: {n(restorePreview.diff.currentSubCount)})</li>
                              <li>• پرداخت‌ها بعد از بازیابی: <b className="num">{n(restorePreview.diff.snapshotPaymentCount)}</b></li>
                              {restorePreview.diff.restoredSubs > 0 && (
                                <li>• اشتراک‌های حذف‌شده‌ای که برمی‌گردن: <b className="num text-accent">{n(restorePreview.diff.restoredSubs)}</b></li>
                              )}
                              {restorePreview.diff.removedSubs > 0 && (
                                <li>• اشتراک‌هایی که در این نسخه نیستن: <b className="num">{n(restorePreview.diff.removedSubs)}</b></li>
                              )}
                            </ul>
                            <p className="text-[11px] text-ink-60">
                              قبل از بازیابی، از وضعیت فعلی یک نسخه امن ذخیره می‌شه.
                            </p>
                            <div className="flex gap-2 pt-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void run(async () => {
                                    const r = await restoreBackup(settings, restorePreview.backup.id)
                                    setRestorePreview(null)
                                    await loadRecoveryData()
                                    toast(`نسخه ${n(r.restoredVersion)} با موفقیت بازیابی شد`, undefined, true)
                                  })
                                }
                                className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 font-bold text-on-accent"
                              >
                                بازیابی اطلاعات
                              </button>
                              <button
                                type="button"
                                onClick={() => setRestorePreview(null)}
                                className={smallBtn}
                              >
                                انصراف
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Devices list */}
                      <div className="space-y-2 border-t border-line pt-3">
                        <p className="flex items-center gap-1.5 text-xs font-bold text-ink-80">
                          <Laptop size={14} aria-hidden />
                          دستگاه‌های متصل ({n(devices.length)})
                        </p>
                        <ul className="space-y-1.5">
                          {devices.map((d) => (
                            <li
                              key={d.id}
                              className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-line bg-canvas px-3 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-ink">
                                  {d.label || 'دستگاه متصل'}{' '}
                                  {d.current && (
                                    <span className="text-[11px] font-bold text-accent">(همین دستگاه)</span>
                                  )}
                                </p>
                                <p className="text-[11px] text-ink-60">
                                  آخرین فعالیت: {formatDateTime(d.lastSeenAt ?? d.createdAt)}
                                </p>
                              </div>
                              {!d.current && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void run(async () => {
                                      await revokeDevice(settings, d.id)
                                      await loadRecoveryData()
                                      toast('دسترسی دستگاه قطع شد')
                                    })
                                  }
                                  className={`${smallBtn} hover:border-danger/50 hover:text-danger`}
                                >
                                  قطع دسترسی
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </div>

                {/* Telegram reminders */}
                <div id="telegram-setup" className="space-y-3 border-t border-line pt-4 text-xs leading-6">
                  <h3 className="flex items-center gap-2 text-sm font-bold">
                    <Bell size={16} />
                    یادآوری تلگرام
                  </h3>
                  {settings.telegramAvailable === false && !settings.telegramChatId ? (
                    <p className="text-ink-60">ربات روی این سرور فعال نیست.</p>
                  ) : settings.telegramChatId ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <a className="text-accent" href={settings.telegramBotUrl || BOT_URL} target="_blank" rel="noreferrer">
                        {settings.telegramAvailable === false
                          ? 'ربات خاموشه'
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
                              throw new Error('تلگرام قطع نشد. دوباره امتحان کن.')
                            track('telegram_unlink')
                          })
                        }
                      >
                        قطع اتصال
                      </button>
                    </div>
                  ) : (
                    <button className={smallBtn} disabled={busy} onClick={onTelegram}>
                      اتصال به تلگرام
                    </button>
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
                      ساعت رو اینطوری بنویس: ۹ یا ۱۶:۳۰
                    </p>
                  )}
                  <p className="mt-2 text-[11px] leading-relaxed text-ink-38">
                    برای چند یادآوری در روز، ساعت‌ها رو با ویرگول جدا کن.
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
                        هر کسی لینک رو داشته باشه می‌تونه فهرستت رو ببینه، ولی نمی‌تونه تغییرش بده.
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

            <details className="mt-4 border-t border-line pt-3">
              <summary className="cursor-pointer py-2 text-xs text-ink-60">تنظیمات پیشرفته</summary>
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
            </details>
          </fieldset>

          </div>
          <div hidden={section !== 'هزینه‌ها'} className="space-y-5">
          {/* Monthly Budget */}
          <fieldset className="rounded-[var(--radius-card)] border border-line p-4">
            <legend className="px-2 text-xs font-medium text-ink-60">بودجه ماهانه</legend>
            <div className="grid grid-cols-[1.5fr_1fr] gap-3">
              <div>
                <label htmlFor="budget-cap" className="mb-2 flex items-center gap-1.5 text-xs text-ink-60">
                  <Wallet size={13} aria-hidden />
                  سقف ماهانه (تومان)
                </label>
                <input
                  id="budget-cap"
                  inputMode="numeric"
                  placeholder="مثلا ۳٬۰۰۰٬۰۰۰"
                  value={
                    budgetText ??
                    (settings.monthlyBudgetToman
                      ? formatNumber(settings.monthlyBudgetToman, fa)
                      : '')
                  }
                  onChange={(e) => setBudgetText(e.target.value)}
                  onBlur={() => {
                    if (budgetText !== null) {
                      const val = Math.round(parseUserNumber(budgetText))
                      void db.settings.update('app', {
                        monthlyBudgetToman: val > 0 ? val : undefined,
                      })
                      setBudgetText(null)
                    }
                  }}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="budget-start-day" className="mb-2 block text-xs text-ink-60">
                  روز شروع دوره
                </label>
                <input
                  id="budget-start-day"
                  inputMode="numeric"
                  value={String(settings.budgetStartDay ?? 1)}
                  onChange={(e) => {
                    const day = Math.min(29, Math.max(1, Math.floor(parseUserNumber(e.target.value) || 1)))
                    void db.settings.update('app', { budgetStartDay: day })
                  }}
                  className={inputCls}
                />
              </div>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-ink-38">
              اگه روز ۲۵ حقوق می‌گیری، شروع ماه رو روی ۲۵ بذار. برای خاموش کردن بودجه، مبلغ رو پاک کن.
            </p>
          </fieldset>

          {/* Exchange Rates */}
          <fieldset className="rounded-[var(--radius-card)] border border-line p-4">
            <legend className="px-2 text-xs font-medium text-ink-60">نرخ ارز</legend>
            <div className="mb-4 flex items-center justify-between gap-3">
              <p className="text-xs leading-relaxed text-ink-38">
                {settings.manualRates
                  ? 'الان نرخ دستی رو می‌بینی. برای گرفتن نرخ روز، همگام‌سازی کن.'
                  : updated
                    ? `نرخ لحظه‌ای نرخ‌آیو · آخرین به‌روزرسانی ${updated}`
                    : 'نرخ ارز رو از نرخ‌آیو می‌گیریم.'}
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
                نرخ ارز رو نگرفتیم. می‌تونی خودت واردش کنی.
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

          </div>
          <div hidden={section !== 'نمایش'} className="space-y-5">
          {/* Theme Accent */}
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
                ? 'گزینه Do Not Track مرورگرت روشنه. آماری نمی‌فرستیم.'
                : 'فقط شمارش صفحه‌ها و دکمه‌ها، بدون نام اشتراک، مبلغ یا هر چیزی که تایپ می‌کنی.'
            }
          />

          </div>
          <div hidden={section !== 'فایل‌ها'}>
          {/* Local JSON / CSV Export & Import with Preview */}
          <fieldset className="rounded-[var(--radius-card)] border border-line p-4">
            <legend className="px-2 text-xs font-medium text-ink-60">
              ورود و خروج اطلاعات
            </legend>
            <p className="mb-3 text-xs leading-relaxed text-ink-38">
              فایل JSON اشتراک‌ها، پرداخت‌ها و تنظیمات ظاهری رو نگه می‌داره. کلیدها و اطلاعات ورود توی فایل ذخیره نمی‌شن.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void handleJsonExport()} className={smallBtn}>
                <Download size={13} aria-hidden />
                خروجی JSON
              </button>
              <button type="button" onClick={() => void handleCsvExport()} className={smallBtn}>
                <Download size={13} aria-hidden />
                خروجی CSV
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={smallBtn}
              >
                <Upload size={13} aria-hidden />
                ورودی JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void handleImportFile(f)
                  e.target.value = ''
                }}
              />
            </div>

            {importPreview && (
              <div className="mt-3 space-y-2.5 rounded-[var(--radius-control)] border border-line-strong bg-canvas p-3 text-xs">
                {!importPreview.ok ? (
                  <p className="text-danger">{importPreview.error}</p>
                ) : (
                  <>
                    <p className="font-bold text-ink">پیش‌نمایش فایل پشتیبان (نسخه {n(importPreview.schemaVersion ?? 1)})</p>
                    <ul className="space-y-1 text-ink-60">
                      <li>• اشتراک جدید: <b className="num text-ink">{n(importPreview.newSubs.length)}</b></li>
                      <li>• به‌روزرسانی اشتراک موجود: <b className="num text-ink">{n(importPreview.updatedSubs.length)}</b></li>
                      <li>• تکراری (نادیده گرفته می‌شه): <b className="num text-ink">{n(importPreview.duplicateSubs.length)}</b></li>
                      <li>• پرداخت جدید: <b className="num text-ink">{n(importPreview.newPayments.length)}</b></li>
                      {importPreview.skippedInvalidSubs > 0 && (
                        <li className="text-danger">• ردیف نامعتبر ردشده: {n(importPreview.skippedInvalidSubs)}</li>
                      )}
                    </ul>
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        disabled={
                          busy ||
                          (importPreview.newSubs.length === 0 &&
                            importPreview.updatedSubs.length === 0 &&
                            importPreview.newPayments.length === 0)
                        }
                        onClick={() => void applyJsonImport()}
                        className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 font-bold text-on-accent disabled:opacity-50"
                      >
                        وارد کردن اطلاعات
                      </button>
                      <button
                        type="button"
                        onClick={() => setImportPreview(null)}
                        className={smallBtn}
                      >
                        انصراف
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </fieldset>

          </div>
        </div>
    </Sheet>
  )
}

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
