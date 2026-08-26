import { useState } from 'react'
import { RefreshCw, X } from 'lucide-react'
import { db } from '../lib/db'
import { syncLiveRates } from '../lib/rates'
import { formatNumber, parseUserNumber } from '../lib/format'
import type { Settings } from '../lib/types'

interface Props {
  open: boolean
  settings: Settings
  onClose: () => void
}

const inputCls =
  'w-full rounded-[var(--radius-control)] border border-line-strong bg-canvas px-3 py-2.5 text-sm text-ink outline-none transition-shadow focus-visible:border-accent/60 focus-visible:shadow-[0_0_0_3px_rgb(232_163_61/0.18)]'

export default function SettingsSheet({ open, settings, onClose }: Props) {
  const [syncing, setSyncing] = useState(false)
  const [syncFailed, setSyncFailed] = useState(false)
  const [usdText, setUsdText] = useState<string | null>(null)
  const [eurText, setEurText] = useState<string | null>(null)

  if (!open) return null

  const sync = async () => {
    setSyncing(true)
    setSyncFailed(false)
    const ok = await syncLiveRates(settings)
    setSyncing(false)
    if (!ok) setSyncFailed(true)
  }

  const setManualRate = (patch: Partial<Settings>) =>
    void db.settings.put({ ...settings, ...patch, manualRates: true })

  const updated = settings.ratesUpdatedAt
    ? new Intl.DateTimeFormat('fa-IR', { dateStyle: 'short', timeStyle: 'short' }).format(
        new Date(settings.ratesUpdatedAt),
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
        className="rise-in relative w-full max-w-md rounded-t-[var(--radius-card)] border border-line bg-surface p-6 sm:rounded-[var(--radius-card)]"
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
                className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-line-strong px-3 py-1.5 text-xs font-medium text-ink-60 transition-colors hover:border-accent/50 hover:text-accent disabled:opacity-50"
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

          <p className="text-center text-xs leading-relaxed text-ink-38">
            همه‌چیز فقط روی همین دستگاه ذخیره می‌شه — بدون سرور.
          </p>
        </div>
      </div>
    </div>
  )
}
