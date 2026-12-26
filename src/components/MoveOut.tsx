import { useState } from 'react'
import { ArrowLeft, Copy, Check } from 'lucide-react'
import { formatNumber } from '../lib/format'
import { buildMoveLink, markMoved, MOVE_TO, newHost } from '../lib/move'
import type { Settings } from '../lib/types'
import { Owl } from './Owl'
import { ghostBtn, primaryBtn, Sheet } from './ui'

interface Props {
  settings: Settings
  subCount: number
  paymentCount: number
  onClose: () => void
}

/** iPhone home-screen apps keep their own storage, so a link opened from one lands elsewhere. */
const installedOnIphone = () => (navigator as { standalone?: boolean }).standalone === true

async function copyLink() {
  const link = buildMoveLink()
  // Safari only allows a copy that starts inside the tap, so hand it the promise.
  if (typeof ClipboardItem !== 'undefined')
    await navigator.clipboard.write([
      new ClipboardItem({ 'text/plain': link.then((text) => new Blob([text], { type: 'text/plain' })) }),
    ])
  else await navigator.clipboard.writeText(await link)
}

/** Shown at the old address: send this browser's list to the new one. */
export default function MoveOut({ settings, subCount, paymentCount, onClose }: Props) {
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState(false)
  const n = (v: number) => formatNumber(v, settings.persianDigits)
  const host = <bdi dir="ltr">{newHost}</bdi>
  const installed = installedOnIphone()

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError(false)
    try {
      await work()
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  const go = () =>
    run(async () => {
      const link = await buildMoveLink()
      await markMoved('open')
      window.location.assign(link)
    })
  const copy = () =>
    run(async () => {
      await copyLink()
      await markMoved('copy')
      setCopied(true)
    })

  if (!subCount && !paymentCount && !settings.deviceToken)
    return (
      <Sheet open compact title="توی این مرورگر فهرستی نیست" onClose={onClose}>
        <div className="move-sheet">
          <span className="w-20"><Owl /></span>
          <h3>توی این مرورگر فهرستی نیست</h3>
          <p>شاید قبلا با یه مرورگر یا گوشی دیگه وارد شدی. همین آدرس رو همون‌جا باز کن.</p>
          <a className={primaryBtn + ' w-full'} href={MOVE_TO}>رفتن به {host}</a>
        </div>
      </Sheet>
    )

  const moveButton = (
    <button type="button" className={(installed ? ghostBtn : primaryBtn) + ' w-full'} disabled={busy} onClick={() => void go()}>
      بردن فهرستم به {host} <ArrowLeft size={18} aria-hidden />
    </button>
  )
  const copyButton = (
    <button type="button" className={(installed ? primaryBtn : ghostBtn) + ' w-full'} disabled={busy} onClick={() => void copy()}>
      {copied ? <Check size={17} aria-hidden /> : <Copy size={17} aria-hidden />}
      {copied ? 'کپی شد' : 'کپی لینک انتقال'}
    </button>
  )
  return (
    <Sheet open compact title="ماهول آدرس جدید داره" onClose={onClose}>
      <div className="move-sheet">
        <span className="w-20"><Owl pose="hello" /></span>
        <h3>ماهول آدرس جدید داره</h3>
        <p>
          اشتراکینو حالا شده ماهول و رفته روی {host}.{' '}
          {subCount + paymentCount === 0 ? 'فهرستت ' : (
            <b className="text-ink">
              {[subCount && `${n(subCount)} اشتراک`, paymentCount && `${n(paymentCount)} پرداخت`].filter(Boolean).join(' و ')}
              ت{' '}
            </b>
          )}
          رو با یه دکمه می‌بریم اونجا.
        </p>
        <p className="move-fine">
          {settings.deviceToken
            ? settings.telegramChatId
              ? 'همگام‌سازی و تلگرامت هم وصل می‌مونه. اینجا هم چیزی پاک نمی‌شه.'
              : 'همگام‌سازی هم وصل می‌مونه. اینجا هم چیزی پاک نمی‌شه.'
            : 'فهرستت مستقیم از همین مرورگر می‌ره و روی سرور ما ذخیره نمی‌شه. اینجا هم چیزی پاک نمی‌شه.'}
        </p>
        {installed ? <>{copyButton}{moveButton}</> : <>{moveButton}{copyButton}</>}
        <div role="status" className="move-fine">
          {copied && (
            <p>
              حالا {host} رو باز کن، «از اشتراکینو میای؟» رو بزن و لینک رو بچسبون. این لینک فهرستت رو توی خودش داره،
              برای کسی نفرستش.
            </p>
          )}
          {error && <p className="text-danger">لینک آماده نشد. اینترنتت رو چک کن و دوباره بزن.</p>}
          {installed && !copied && (
            <p>چون برنامه روی صفحه گوشیته، اول لینک رو کپی کن، {host} رو نصب کن و همون‌جا بچسبونش.</p>
          )}
        </div>
      </div>
    </Sheet>
  )
}

/** Stays at the top of the panel at the old address until they leave it for good. */
export function MoveBanner({ settings, onOpen }: { settings: Settings; onOpen: () => void }) {
  const host = <bdi dir="ltr">{newHost}</bdi>
  return (
    <aside className="move-banner">
      <span className="w-9 shrink-0" aria-hidden><Owl /></span>
      <p>
        {settings.movedAt
          ? <>فهرستت رو فرستادی به {host}. از این به بعد همون‌جا ادامه بده.</>
          : <>ماهول رفته روی {host}. فهرستت رو هم با خودت ببر.</>}
      </p>
      {settings.movedAt && <a className={primaryBtn} href={MOVE_TO}>رفتن به {host}</a>}
      <button type="button" className={settings.movedAt ? ghostBtn : primaryBtn} onClick={onOpen}>
        {settings.movedAt ? 'انتقال دوباره' : 'انتقال فهرستم'}
      </button>
    </aside>
  )
}
