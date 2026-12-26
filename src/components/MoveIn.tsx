import { useEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { formatNumber } from '../lib/format'
import { isEmptyHere, MOVE_FROM, receiveParcel, unpackParcel, type Incoming } from '../lib/move'
import type { MoveParcel } from '../lib/moveLink'
import { Owl } from './Owl'
import { ghostBtn, inputCls, primaryBtn, Sheet } from './ui'

type Stage =
  | { at: 'ask' | 'working' | 'broken' }
  | { at: 'confirm'; parcel: MoveParcel }
  | { at: 'done'; parcel: MoveParcel; connected: boolean }

const TITLES = {
  ask: 'آوردن فهرست از اشتراکینو',
  working: 'داریم فهرستت رو می‌چینیم…',
  broken: 'این لینک باز نشد',
  confirm: 'این فهرست رو اضافه کنیم؟',
  done: 'رسیدی!',
}

/** Shown at the new address: take in a list sent from the old one. */
export default function MoveIn({
  incoming,
  persianDigits,
  onClose,
  onDone,
}: {
  incoming?: Incoming
  persianDigits: boolean
  onClose: () => void
  onDone: () => void
}) {
  const [stage, setStage] = useState<Stage>({ at: incoming ? 'working' : 'ask' })
  const [pasted, setPasted] = useState('')
  const n = (v: number) => formatNumber(v, persianDigits)

  async function add(parcel: MoveParcel) {
    setStage({ at: 'working' })
    try {
      setStage({ at: 'done', parcel, ...(await receiveParcel(parcel)) })
    } catch {
      setStage({ at: 'broken' })
    }
  }
  async function open({ text, trusted }: Incoming) {
    const parcel = await unpackParcel(text)
    if (!parcel) return setStage({ at: 'broken' })
    // One tap for the usual trip. Anything else could be somebody else's list, so ask.
    if (trusted && (await isEmptyHere())) return add(parcel)
    setStage({ at: 'confirm', parcel })
  }

  const opened = useRef(false)
  useEffect(() => {
    if (!incoming || opened.current) return
    opened.current = true
    void open(incoming)
  })

  const parcel = 'parcel' in stage ? stage.parcel : undefined
  const subs = parcel?.data.subscriptions.length ?? 0
  const payments = Array.isArray(parcel?.data.payments) ? parcel.data.payments.length : 0
  const amount = `${n(subs)} اشتراک` + (payments ? ` و ${n(payments)} پرداخت` : '')
  const title = TITLES[stage.at]

  return (
    <Sheet open compact title={title} onClose={stage.at === 'done' ? onDone : onClose}>
      <div className="move-sheet">
        <span className="w-20">
          <Owl key={stage.at} pose={stage.at === 'done' ? 'cheer' : stage.at === 'working' ? 'hello' : 'watch'} />
        </span>
        <h3 role="status">{title}</h3>

        {stage.at === 'ask' && (
          <>
            <p>آدرس قبلی رو با همون مرورگری باز کن که همیشه استفاده می‌کردی. از اونجا فهرستت با یه دکمه میاد اینجا.</p>
            <a className={primaryBtn + ' w-full'} href={MOVE_FROM + '/?move=1'}>
              باز کردن آدرس قبلی <ArrowLeft size={18} aria-hidden />
            </a>
            <form
              className="grid w-full gap-2 border-t border-line pt-4 text-start"
              onSubmit={(e) => {
                e.preventDefault()
                if (pasted.trim()) void open({ text: pasted, trusted: false })
              }}
            >
              <label htmlFor="move-link" className="text-xs text-ink-60">لینک انتقال رو کپی کردی؟ اینجا بچسبونش</label>
              <div className="flex gap-2">
                <input id="move-link" dir="ltr" autoComplete="off" spellCheck={false} className={inputCls} value={pasted}
                  onChange={(e) => setPasted(e.target.value)} />
                <button type="submit" className={ghostBtn}>آوردن</button>
              </div>
            </form>
          </>
        )}

        {stage.at === 'confirm' && (
          <>
            <p>توی این لینک {amount} هست. فقط اگه خودت این لینک رو ساختی ادامه بده.</p>
            {stage.parcel.code && <p className="move-fine">این مرورگر به همگام‌سازی همون فهرست هم وصل می‌شه.</p>}
            <button type="button" className={primaryBtn + ' w-full'} onClick={() => void add(stage.parcel)}>اضافه کن</button>
            <button type="button" className={ghostBtn + ' w-full'} onClick={onClose}>نه، بی‌خیال</button>
          </>
        )}

        {stage.at === 'broken' && (
          <>
            <p>لینک ناقصه یا خراب شده. از آدرس قبلی یه لینک تازه بگیر.</p>
            <button type="button" className={primaryBtn + ' w-full'} onClick={() => setStage({ at: 'ask' })}>امتحان دوباره</button>
          </>
        )}

        {stage.at === 'done' && (
          <>
            <p>{subs + payments ? `${amount}ت از اشتراکینو اومد ماهول.` : 'فهرستت از اشتراکینو اومد ماهول.'}</p>
            {stage.parcel.synced && (
              <p className="move-fine">
                {stage.connected
                  ? 'همگام‌سازی هم وصله.'
                  : 'فقط همگام‌سازی وصل نشد. از تنظیمات با کلید فضات دوباره وصلش کن.'}
              </p>
            )}
            {stage.parcel.account && <p className="move-fine">برای مدیریت حسابت یه بار دیگه وارد شو.</p>}
            <button type="button" className={primaryBtn + ' w-full'} onClick={onDone}>دیدن اشتراک‌هام</button>
          </>
        )}
      </div>
    </Sheet>
  )
}
