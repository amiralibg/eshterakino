import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Cloud,
  KeyRound,
  Mail,
  RefreshCw,
  ArrowLeft,
} from 'lucide-react'
import { Owl } from './Owl'
import { Sheet, ghostBtn, inputCls, primaryBtn, toast } from './ui'
import {
  commitAccountAttach,
  getAuthMe,
  getAuthProviders,
  googleStartUrl,
  previewAccountAttach,
  requestEmailCode,
  verifyEmailCode,
  type AttachPreviewResponse,
  type AuthProviders,
  type AuthUser,
} from '../lib/auth'
import { formatMoney, formatNumber } from '../lib/format'
import { parseISO } from '../lib/renewal'
import { CURRENCY_LABELS, type Settings } from '../lib/types'

interface Props {
  open: boolean
  settings: Settings
  /** When true, opens straight into attach/merge preview (e.g. after Google OAuth callback). */
  startAtPreview?: boolean
  onClose: () => void
  onGuest?: () => void
  onComplete: () => void
}

type Stage = 'auth' | 'code' | 'preview'

export default function AccountModal({
  open,
  settings,
  startAtPreview = false,
  onClose,
  onGuest,
  onComplete,
}: Props) {
  const [stage, setStage] = useState<Stage>('auth')
  const [providers, setProviders] = useState<AuthProviders | null>(null)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [devCode, setDevCode] = useState<string | null>(null)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [preview, setPreview] = useState<AttachPreviewResponse | null>(null)
  const [resolutions, setResolutions] = useState<Record<string, 'local' | 'cloud'>>({})
  const [existingKey, setExistingKey] = useState(settings.syncKey ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const message = (err: unknown, fallback: string) =>
    err instanceof Error && /[آ-ی]/.test(err.message) ? err.message : fallback

  const fa = settings.persianDigits
  const digits = fa ? 'persian' : 'latin'
  const n = (v: number) => formatNumber(v, fa)

  useEffect(() => {
    if (!open) return
    setError(null)
    setStage('auth')
    setPreview(null)
    setDevCode(null)
    setCode('')
    setExistingKey(settings.syncKey ?? '')

    let cancelled = false
    const boot = async () => {
      try {
        const [prov, me] = await Promise.all([
          getAuthProviders(settings.syncServer),
          getAuthMe(settings.syncServer),
        ])
        if (cancelled) return
        setProviders(prov)
        if (me.authenticated && me.user) {
          setUser(me.user)
          await loadPreview(settings.syncKey ?? '')
        } else {
          setStage('auth')
        }
      } catch {
        if (!cancelled) {
          setProviders({ email: true, emailDelivery: 'preview', google: false })
          setStage('auth')
        }
      }
    }
    void boot()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, startAtPreview])

  const loadPreview = async (keyOverride?: string) => {
    setBusy(true)
    setError(null)
    setPreview(null)
    try {
      const data = await previewAccountAttach(settings, keyOverride ?? existingKey)
      setPreview(data)
      const defaults: Record<string, 'local' | 'cloud'> = {}
      for (const c of data.conflicts) {
        defaults[c.uid] = (c.local.updatedAt ?? 0) >= (c.cloud.updatedAt ?? 0) ? 'local' : 'cloud'
      }
      setResolutions(defaults)
      setStage('preview')
    } catch (err) {
      setError(message(err, 'دریافت پیش‌نمایش همگام‌سازی ممکن نشد.'))
      setStage('preview')
    } finally {
      setBusy(false)
    }
  }

  const sendCode = async () => {
    const trimmed = email.trim().toLowerCase()
    if (!trimmed || !trimmed.includes('@')) {
      setError('آدرس ایمیلت رو بررسی کن.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await requestEmailCode(settings.syncServer, trimmed)
      setDevCode(res.devCode ?? null)
      setStage('code')
    } catch (err) {
      setError(message(err, 'ارسال کد به ایمیل ممکن نشد.'))
    } finally {
      setBusy(false)
    }
  }

  const verifyCode = async () => {
    if (code.trim().length < 6) {
      setError('هر ۶ رقم کد رو وارد کن.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await verifyEmailCode(settings.syncServer, email.trim().toLowerCase(), code.trim())
      setUser(res.user)
      await loadPreview()
    } catch (err) {
      setError(message(err, 'کد اشتباهه یا مهلتش تموم شده.'))
      setBusy(false)
    }
  }

  const commitMerge = async () => {
    setBusy(true)
    setError(null)
    try {
      await commitAccountAttach(settings, resolutions, existingKey)
      toast('حسابت وصل شد', undefined, true)
      onComplete()
      onClose()
    } catch (err) {
      setError(message(err, 'حسابت وصل نشد. دوباره امتحان کن.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      icon={<Cloud size={20}/>}
      compact={stage !== 'preview'}
      wide={stage === 'preview'}
      title={
        stage === 'auth'
          ? 'ورود به ماهول'
          : stage === 'code'
            ? 'کد ورود'
            : 'بررسی اشتراک‌ها'
      }
    >
      <div className="space-y-5">
        {error && (
          <p role="alert" className="mt-14 rounded-[var(--radius-control)] bg-danger-dim p-3 text-xs text-danger">
            {error}
          </p>
        )}

        {stage === 'auth' && (
          <div className="space-y-5 pb-1 pt-9">
            <div className="mx-auto w-16"><Owl pose="hello" /></div>
            <div className="text-center">
              <h3 className="text-2xl font-black">ورود به ماهول</h3>
              <p className="mt-2 text-sm leading-7 text-ink-60">ایمیلت رو بنویس تا کد ورود رو برات بفرستیم.</p>
            </div>
            <form className="space-y-3" onSubmit={e => { e.preventDefault(); void sendCode() }}>
              <label className="relative block">
                <Mail className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-ink-60" size={18} aria-hidden />
                <input id="auth-email" readOnly={busy} type="email" aria-label="ایمیل" autoComplete="email" required
                  dir="ltr" value={email} onChange={e => setEmail(e.target.value)}
                  placeholder="name@example.com" className={inputCls + ' pe-12'} autoFocus />
              </label>
              <button type="submit" disabled={busy} className={primaryBtn + ' min-h-12 w-full'}>
                {busy ? 'در حال فرستادن کد…' : 'دریافت کد ورود'} <ArrowLeft size={18}/>
              </button>
            </form>
            {providers?.google && <a href={googleStartUrl(settings.syncServer)} className={ghostBtn + ' w-full'}>
              ادامه با گوگل
            </a>}
            {onGuest && <button onClick={() => { onClose(); onGuest() }} className="min-h-11 w-full cursor-pointer text-sm text-ink-60 hover:text-ink">
              فعلا بدون حساب ادامه می‌دم
            </button>}
          </div>
        )}

        {stage === 'code' && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void verifyCode()
            }}
            className="space-y-4"
          >
            <div className="pt-8 text-center">
              <div className="mx-auto mb-4 w-14"><Owl /></div>
              <h3 className="text-xl font-black">کد ورود رو بنویس</h3>
              <bdi dir="ltr" className="my-2 block break-all">{email}</bdi>
              <p className="text-sm text-ink-60">این کد تا ۱۰ دقیقه اعتبار داره.</p>
            </div>

            {devCode && (
              <div className="rounded-[var(--radius-control)] border border-accent-line bg-accent-dim p-3 text-xs">
                <p className="font-bold text-accent">حالت آزمایشی، ایمیلی فرستاده نشده</p>
                <p className="mt-1 text-ink-80">
                  کد ورود: <b dir="ltr" className="num tracking-widest text-ink">{devCode}</b>
                </p>
              </div>
            )}

            <div>
              <label htmlFor="auth-otp" className="mb-1.5 block text-xs font-medium text-ink-60">
                کد ۶ رقمی
              </label>
              <input
                id="auth-otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                dir="ltr"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^0-9۰-۹٠-٩]/g, ''))}
                placeholder="۱۲۳۴۵۶"
                className={inputCls + ' text-center text-lg font-bold tracking-[0.3em]'}
                autoFocus
              />
            </div>

            <button type="button" disabled={busy} className="min-h-10 cursor-pointer text-sm text-accent"
              onClick={() => { setCode(''); void sendCode() }}>ارسال دوباره کد</button>
            <div className="flex gap-2">
              <button type="submit" disabled={busy || code.trim().length < 6} className={primaryBtn + ' flex-1'}>
                <Check size={16} aria-hidden />
                {busy ? 'در حال بررسی…' : 'ادامه'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStage('auth')
                  setError(null)
                }}
                className={ghostBtn}
              >
                تغییر ایمیل
              </button>
            </div>
          </form>
        )}

        {stage === 'preview' && (
          <div className="space-y-4">
            {user && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-line bg-canvas px-3.5 py-2.5 text-xs [overflow-wrap:anywhere]">
                <span className="flex items-center gap-2 text-ink-80">
                  <Cloud size={15} className="text-accent" aria-hidden />
                  حساب <b dir="ltr">{user.email}</b>
                </span>
                {preview?.targetSpaceKey && (
                  <span dir="ltr" className="rounded-full bg-raised px-2 py-0.5 text-[11px] text-ink-60">
                    {preview.targetSpaceKey}
                  </span>
                )}
              </div>
            )}

            {/* Optional attach existing space key */}
            {!settings.syncKey && (
              <div className="rounded-[var(--radius-control)] border border-line bg-canvas p-3.5">
                <label htmlFor="attach-key" className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-ink-80">
                  <KeyRound size={14} className="text-accent" aria-hidden />
                  کلید همگام‌سازی قبلی (اختیاری)
                </label>
                <div className="flex gap-2">
                  <input
                    id="attach-key" disabled={busy}
                    dir="ltr"
                    value={existingKey}
                    onChange={(e) => { setExistingKey(e.target.value); setPreview(null) }}
                    placeholder="کلید ۸ کاراکتری…"
                    className={inputCls + ' py-2 text-xs'}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void loadPreview(existingKey)}
                    className={ghostBtn + ' shrink-0 px-3 py-2 text-xs'}
                  >
                    <RefreshCw size={13} className={busy ? 'animate-spin' : ''} aria-hidden />
                    بررسی
                  </button>
                </div>
              </div>
            )}

            {busy && !preview && <p role="status">داریم فهرستت رو بررسی می‌کنیم…</p>}
            {error && settings.syncKey && !preview && (
              <button className={ghostBtn} disabled={busy} onClick={() => void loadPreview()}>بررسی دوباره</button>
            )}
            {preview && (
              <>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-[var(--radius-control)] border border-line bg-canvas p-3">
                    <p className="num text-lg font-black text-accent">{n(preview.localOnlySubs.length)}</p>
                    <p className="mt-0.5 text-[11px] text-ink-60">فقط روی این دستگاه</p>
                  </div>
                  <div className="rounded-[var(--radius-control)] border border-line bg-canvas p-3">
                    <p className="num text-lg font-black text-ink">{n(preview.cloudOnlySubs.length)}</p>
                    <p className="mt-0.5 text-[11px] text-ink-60">فقط در حساب</p>
                  </div>
                  <div className="rounded-[var(--radius-control)] border border-line bg-canvas p-3">
                    <p className="num text-lg font-black text-ink">{n(preview.conflicts.length)}</p>
                    <p className="mt-0.5 text-[11px] text-ink-60">نیاز به بررسی</p>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-ink-60">
                  {preview.willCreateSpace
                    ? 'یک فضای ابری تازه برای حسابت ساخته می‌شه و اشتراک‌ها و پرداخت‌های این دستگاه داخلش ذخیره می‌شن.'
                    : `بعد از اتصال، ${n(preview.totalSubsAfterMerge)} اشتراک و ${n(preview.totalPaymentsAfterMerge)} پرداخت ثبت‌شده همگام می‌شن و یک نسخه پشتیبان خودکار ذخیره می‌شه.`}
                </p>

                {preview.conflicts.length > 0 && (
                  <div className="space-y-2.5">
                    <p className="flex items-center gap-1.5 text-xs font-bold text-ink">
                      <AlertTriangle size={14} className="text-accent" aria-hidden />
                      برای اشتراک‌هایی که هر دو جا تغییر کردن، نسخه دلخواهت رو انتخاب کن:
                    </p>
                    {preview.conflicts.map((c) => {
                      const pick = resolutions[c.uid] ?? 'local'
                      return (
                        <div
                          key={c.uid}
                          className="rounded-[var(--radius-control)] border border-line-strong bg-canvas p-3 text-xs"
                        >
                          <p className="mb-2 font-bold text-ink">{c.local.name}</p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            <button
                              type="button"
                              aria-pressed={pick === 'local'}
                              onClick={() =>
                                setResolutions((prev) => ({ ...prev, [c.uid]: 'local' }))
                              }
                              className="cursor-pointer rounded-lg border border-line p-2.5 text-start transition-colors hover:bg-raised aria-pressed:border-accent aria-pressed:bg-accent-dim"
                            >
                              <span className="block text-[11px] font-bold text-accent">
                                نسخه این دستگاه
                              </span>
                              <span className="mt-1 block font-semibold">
                                {formatMoney(c.local.amount, fa)} {CURRENCY_LABELS[c.local.currency]}
                              </span>
                              <span className="text-[11px] text-ink-60">
                                تمدید: {parseISO(c.local.nextRenewalDate).format('D MMMM YYYY', { digits })}
                              </span>
                            </button>

                            <button
                              type="button"
                              aria-pressed={pick === 'cloud'}
                              onClick={() =>
                                setResolutions((prev) => ({ ...prev, [c.uid]: 'cloud' }))
                              }
                              className="cursor-pointer rounded-lg border border-line p-2.5 text-start transition-colors hover:bg-raised aria-pressed:border-accent aria-pressed:bg-accent-dim"
                            >
                              <span className="block text-[11px] font-bold text-ink-80">
                                نسخه ابری
                              </span>
                              <span className="mt-1 block font-semibold">
                                {formatMoney(c.cloud.amount, fa)} {CURRENCY_LABELS[c.cloud.currency]}
                              </span>
                              <span className="text-[11px] text-ink-60">
                                تمدید: {parseISO(c.cloud.nextRenewalDate).format('D MMMM YYYY', { digits })}
                              </span>
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void commitMerge()}
                    className={primaryBtn + ' flex-1'}
                  >
                    <Check size={16} aria-hidden />
                    {busy ? 'در حال همگام‌سازی…' : 'اتصال حساب'}
                  </button>
                  <button type="button" onClick={onClose} className={ghostBtn}>
                    انصراف
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Sheet>
  )
}
