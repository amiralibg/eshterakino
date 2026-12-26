import { useEffect, useState } from 'react'
import { Send } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { db } from '../lib/db'
import { createSpace, refreshTelegram, requestTelegramLink, telegramAvailability } from '../lib/sync'
import type { Settings } from '../lib/types'
import { Owl } from './Owl'
import { primaryBtn, Sheet } from './ui'

interface Props {
  settings: Settings
  onClose: () => void
  onDone: () => void
}

export default function TelegramSetup({ settings, onClose, onDone }: Props) {
  const [availability, setAvailability] = useState<'checking' | 'ready' | 'off' | 'error'>('checking')
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [expired, setExpired] = useState(false)
  const [error, setError] = useState(false)
  const [link, setLink] = useState<{ device: string; url: string; expires: number }>()
  const connected = Boolean(settings.telegramChatId)
  const pending = link && link.device === settings.deviceToken && !connected ? link : undefined

  useEffect(() => {
    const controller = new AbortController()
    void telegramAvailability(settings.syncServer, controller.signal)
      .then(({ available }) => setAvailability(available ? 'ready' : 'off'))
      .catch(() => {
        if (!controller.signal.aborted) setAvailability('error')
      })
    return () => controller.abort()
  }, [settings.syncServer, attempt])

  useEffect(() => {
    if (!pending) return
    let checking = false
    const refresh = async () => {
      if (checking || document.hidden) return
      checking = true
      try {
        await refreshTelegram(settings)
        setError(false)
      } catch {
        setError(true)
      } finally {
        // On return from Telegram, check for successful pairing even after expiry.
        if (Date.now() >= pending.expires) {
          setExpired(true)
          setLink(current => current === pending ? undefined : current)
        }
        checking = false
      }
    }
    const timer = setInterval(refresh, 3000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [pending, settings])

  async function connect() {
    setExpired(false)
    setBusy(true)
    setError(false)
    setLink(undefined)
    try {
      if (!settings.deviceToken) await createSpace(settings)
      const current = await db.settings.get('app')
      if (!current?.deviceToken || current.syncServer !== settings.syncServer) throw new Error()
      const expires = Date.now() + 600_000
      const url = await requestTelegramLink(current)
      setLink({ device: current.deviceToken, url, expires })
    } catch {
      setError(true)
      // Another device may already have completed the link.
      if (settings.deviceToken) await refreshTelegram(settings).catch(() => {})
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet icon={<Send size={19}/>} open title="یادآوری تلگرام" onClose={onClose}>
      <div className="flex flex-col items-center gap-4 py-3 text-center text-sm leading-7 text-ink-80">
        {!pending && <div className="w-20"><Owl pose={connected ? 'cheer' : 'hello'} /></div>}
        {connected ? (
          <>
            <p role="status" className="text-base font-bold text-ink">تلگرامت وصله!</p>
            {settings.remindersPaused ? (
              <p>یادآوری‌ها متوقف شده. برای فعال کردنشون توی ربات <bdi dir="ltr">/resume</bdi> رو بفرست.</p>
            ) : (
              <p>قبل از تمدید اشتراک‌هات، مبلغ و تاریخ تمدید رو توی تلگرام برات می‌فرستیم.</p>
            )}
            <button className={primaryBtn + ' w-full'} onClick={onDone}>ادامه</button>
          </>
        ) : pending ? (
          <>
            <QRCodeSVG value={pending.url} size={192} marginSize={4} level="M"
              className="hidden rounded-xl sm:block" title="کد اتصال خصوصی به ربات تلگرام" />
            <p>
              <span className="hidden sm:inline">کد رو با دوربین گوشی اسکن کن یا </span>
              تلگرام رو باز کن و توی گفت‌وگو با ربات، دکمه <bdi>Start</bdi> رو بزن.
            </p>
            <a className={primaryBtn + ' w-full'} href={pending.url} target="_blank" rel="noreferrer">
              <Send size={18} aria-hidden /> باز کردن تلگرام
            </a>
            <p className="text-xs leading-6 text-ink-60">
              لینک خصوصی و یک‌بارمصرفه و ۱۰ دقیقه اعتبار داره. برای کسی نفرستش.
            </p>
            <p role="status" className="text-xs text-accent">
              {error ? 'اتصال بررسی نشد. دوباره تلاش می‌کنیم…' : 'منتظریم توی تلگرام روی Start بزنی…'}
            </p>
            <button className="min-h-11 cursor-pointer underline underline-offset-4" onClick={connect}>
              ساخت لینک تازه
            </button>
          </>
        ) : availability === 'checking' ? (
          <p role="status">داریم وضعیت ربات رو بررسی می‌کنیم…</p>
        ) : availability !== 'ready' ? (
          <>
            <p role="alert">{availability === 'off' ? 'ربات تلگرام روی این سرور فعال نیست.' : 'به سرور وصل نشدیم.'}</p>
            <button className={primaryBtn} onClick={() => {
              setAvailability('checking')
              setAttempt(attempt + 1)
            }}>بررسی دوباره</button>
          </>
        ) : (
          <>
            <p>ماهول قبل از تمدید، تاریخ و مبلغ رو توی تلگرام بهت یادآوری می‌کنه.</p>
            {!settings.deviceToken && (
              <p className="rounded-xl bg-raised p-4 text-start text-xs leading-6">
                برای ارسال یادآوری، یه فضای ابری می‌سازیم و اشتراک‌ها و پرداخت‌هات رو با سرور همگام می‌کنیم.
                نیازی به ثبت‌نام نداری. اگه از قبل کلید داری، از تنظیمات به فضای خودت وصل شو.
              </p>
            )}
            {expired && <p role="status">اعتبار لینک تموم شد. یه لینک تازه بساز.</p>}
            {error && <p role="alert">لینک آماده نشد. اتصال اینترنتت رو بررسی کن و دوباره امتحان کن.</p>}
            <button className={primaryBtn + ' w-full'} disabled={busy} onClick={connect}>
              {busy ? 'در حال آماده‌سازی…' : settings.deviceToken ? 'ساخت لینک خصوصی' : 'فعال کردن همگام‌سازی و ساخت لینک'}
            </button>
          </>
        )}
      </div>
    </Sheet>
  )
}
