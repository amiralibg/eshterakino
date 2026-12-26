import { useMemo, useState } from 'react'
import { DoranDate } from '@doranjs/core'
import { ArrowLeft, Check, RotateCcw, Send, UserRound } from 'lucide-react'
import { OwlButton } from './Owl'
import LandingOwl from './LandingOwl'
import MoonStory from './MoonStory'
import RenewalSky, { type SkyCharge } from './RenewalSky'
import RollingNumber from './RollingNumber'
import { ShootingStar, Skyline, Stars } from './Sky'
import ShyOwl from './ShyOwl'
import { burst } from '../lib/motion'
import { festivalOn } from '../lib/sky'
import './landing.css'
import { formatMoney, formatNumber } from '../lib/format'
import { getService } from '../lib/services'
import { ghostBtn, primaryBtn, Segmented, ServiceAvatar } from './ui'

interface Props {
  persianDigits: boolean
  usdRate: number
  accent: 'mint' | 'blue' | 'violet' | 'amber'
  onAccentChange: (accent: 'mint' | 'blue' | 'violet' | 'amber') => void
  onStartGuest: () => void
  onTelegram: () => void
  onOpenAuth: () => void
  /** set only at the new address: bring a list from the old one */
  onMoveIn?: () => void
  hasLocalData?: boolean
}

const UNITS = { USD: 'دلار', EUR: 'یورو', IRT: 'تومان' }

const ACCENTS = [
  ['violet', 'بنفش', '#bba4ff'],
  ['mint', 'نعنایی', '#68efc2'],
  ['blue', 'آبی', '#83bcff'],
  ['amber', 'کهربایی', '#ffbd63'],
] as const

export default function LandingPage({
  persianDigits: fa,
  usdRate,
  accent,
  onAccentChange,
  onStartGuest,
  onTelegram,
  onOpenAuth,
  onMoveIn,
  hasLocalData = false,
}: Props) {
  const [period, setPeriod] = useState<'month' | 'year'>('month')
  const [demoPaid, setDemoPaid] = useState(false)
  const [night, setNight] = useState(false)

  const [excluded, setExcluded] = useState<string[]>([])
  const today = useMemo(() => DoranDate.now(), [])
  const digits = fa ? 'persian' : 'latin'
  const n = (v: number) => formatNumber(v, fa)

  const demoSubs = useMemo(() => {
    const chatgpt = getService('chatgpt')!
    const spotify = getService('spotify')!
    const filimo = getService('filimo')!
    const hetzner = getService('hetzner')!
    return [
      {
        service: chatgpt,
        amount: 20,
        currency: 'USD' as const,
        toman: 20 * usdRate,
        days: demoPaid ? 32 : 2,
        date: today.addDays(demoPaid ? 32 : 2).format('D MMMM', { digits }),
        trial: false,
      },
      {
        service: spotify,
        amount: 11.99,
        currency: 'USD' as const,
        toman: 11.99 * usdRate,
        days: 5,
        date: today.addDays(5).format('D MMMM', { digits }),
        trial: true,
      },
      {
        service: filimo,
        amount: 119_000,
        currency: 'IRT' as const,
        toman: 119_000,
        days: 11,
        date: today.addDays(11).format('D MMMM', { digits }),
        trial: false,
      },
      {
        service: hetzner,
        amount: 4.5,
        currency: 'EUR' as const,
        toman: Math.round(4.5 * usdRate * 1.09),
        days: 18,
        date: today.addDays(18).format('D MMMM', { digits }),
        trial: false,
      },
    ]
  }, [today, digits, usdRate, demoPaid])

  const monthlyTotal = demoSubs.filter(item => !excluded.includes(item.service.id)).reduce((sum, item) => sum + item.toman, 0)
  const displayTotal = period === 'month' ? monthlyTotal : monthlyTotal * 12
  const featured = demoSubs[0]
  const charges = useMemo<SkyCharge[]>(
    () =>
      demoSubs
        .filter((item) => item.days < 30)
        .map((item) => ({
          key: item.service.id,
          sub: { name: item.service.name, service: item.service.id, category: item.service.category },
          daysLeft: item.days,
          toman: item.toman,
          price: `${formatMoney(item.amount, fa)} ${UNITS[item.currency]}`,
          off: excluded.includes(item.service.id),
        })),
    [demoSubs, excluded, fa],
  )
  const toggle = (id: string) =>
    setExcluded((list) => (list.includes(id) ? list.filter((key) => key !== id) : [...list, id]))

  return (
    <div dir="rtl" className="landing min-h-dvh text-ink">
      <a
        href="#landing-main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-on-accent"
      >
        رفتن به محتوای اصلی
      </a>

      <div className="night" data-midnight={night}>
        <div className="night-scene" aria-hidden>
          <Stars count={90} seed={11} />
          <svg className="constellation" viewBox="0 0 1200 420" preserveAspectRatio="xMidYMid slice">
            <path pathLength={1} d="M70 150 190 70l130 60 120-80 170 60 130-70 180 95 150-60" />
            {[[70, 150], [190, 70], [320, 130], [440, 50], [610, 110], [740, 40], [920, 135], [1070, 75]].map(([x, y]) => (
              <circle key={x} cx={x} cy={y} r="4.5" />
            ))}
          </svg>
          <Skyline />
        </div>
        <ShootingStar festival={festivalOn(today)} first={2200} />
        <header className="landing-wrap relative z-10 flex items-center justify-between gap-4 py-6">
          <div className="brand">
            <OwlButton />
            <span><img src="/logo.svg?v=mahowl" alt="ماهول" /></span>
          </div>
          <nav className="hidden gap-9 text-sm text-ink-80 md:flex" aria-label="معرفی ماهول">
            <a href="#how">چطور کار می‌کنه</a>
            <a href="#demo">پیش‌نمایش</a>
            <a href="#privacy">حریم خصوصی</a>
          </nav>
          <button type="button" className={ghostBtn} onClick={onOpenAuth}>
            <UserRound size={17} aria-hidden /> ورود یا ثبت‌نام
          </button>
        </header>
        <section id="landing-main" className="landing-wrap landing-hero">
          <LandingOwl night={night} onNight={setNight} />
          <div className="landing-copy">
            <h1>کی باید<br /><span>تمدید کنم؟</span></h1>
            <p>
              تاریخ تمدید و مبلغ هر اشتراک رو یه بار بنویس. اگه تلگرامت رو وصل کنی، قبل از تمدید بهت یادآوری می‌کنم.
            </p>
            <div className="landing-actions">
              <button type="button" onClick={onStartGuest} className={primaryBtn}>
                {hasLocalData ? 'ادامه در ماهول' : 'شروع بدون ثبت‌نام'}
                <ArrowLeft size={19} aria-hidden />
              </button>
              <button type="button" onClick={onTelegram} className={ghostBtn}>
                <Send size={18} aria-hidden />
                فعال‌سازی یادآوری تلگرام
              </button>
            </div>
            {onMoveIn && (
              <button type="button" className="landing-move" onClick={onMoveIn}>
                از اشتراکینو میای؟ فهرستت رو بیار
              </button>
            )}
          </div>
        </section>
      </div>

      <main>
        <MoonStory persianDigits={fa} />

        <section id="demo" className="landing-wrap landing-demo">
          <div className="landing-intro reveal">
            <h2>این ماه چقدر خرج اشتراک‌هات می‌کنی؟</h2>
            <p>هر ستاره یه تمدیده. یکی رو خاموش کن تا ببینی چقدر از خرجت کم می‌شه. اینا فقط نمونه‌ان.</p>
          </div>
          <div className="reveal">
            <RenewalSky
              charges={charges}
              persianDigits={fa}
              pickLabel="خاموش یا روشن کردن"
              onPick={toggle}
              heading={
                <div aria-live="polite">
                  <span className="text-sm text-ink-80">برآورد {period === 'month' ? 'ماهانه' : 'سالانه'}</span>
                  <p className="mt-1 text-[clamp(1.7rem,4vw,2.8rem)] font-black leading-tight">
                    <RollingNumber value={displayTotal} format={n} />{' '}
                    <span className="text-sm font-medium text-ink-80">تومان</span>
                  </p>
                </div>
              }
            >
              <div className="demo-list">
                {demoSubs.map(item => (
                  <label key={item.service.id} className="demo-row">
                    <input type="checkbox" className="size-5 cursor-pointer accent-accent" aria-label={item.service.name}
                      checked={!excluded.includes(item.service.id)} onChange={() => toggle(item.service.id)} />
                    <ServiceAvatar sub={item.service} size="sm" />
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate">{item.service.name}</strong>
                      <span className="text-xs text-ink-60">{item.trial ? 'پایان دوره رایگان' : 'تمدید'} · {item.date}</span>
                    </span>
                    <span className="whitespace-nowrap">{formatMoney(item.amount, fa)} {UNITS[item.currency]}</span>
                  </label>
                ))}
              </div>
              <div className="demo-foot">
                <Segmented
                  size="sm"
                  label="دوره نمایش پیش‌نمایش"
                  value={period}
                  onChange={setPeriod}
                  options={[
                    { value: 'month', label: 'ماهانه' },
                    { value: 'year', label: 'سالانه' },
                  ]}
                />
                <span className="text-xs text-ink-60">نرخ دلار در این نمونه · {n(usdRate)} تومان</span>
                {excluded.length > 0 && <button className="cursor-pointer text-sm text-accent" onClick={() => setExcluded([])}>برگردوندن همه اشتراک‌ها</button>}
                {!excluded.includes(featured.service.id) && <div className="demo-pay" aria-live="polite">
                  <span>{demoPaid ? 'پرداخت ثبت شد' : featured.service.name} · تمدید {n(featured.days)} روز دیگه</span>
                  <button type="button" className={ghostBtn} onClick={(e) => {
                    if (!demoPaid) {
                      const box = e.currentTarget.getBoundingClientRect()
                      burst(box.left + box.width / 2, box.top + box.height / 2)
                    }
                    setDemoPaid(!demoPaid)
                  }}>
                    {demoPaid ? <RotateCcw size={15} aria-hidden /> : <Check size={15} aria-hidden />}
                    {demoPaid ? 'برگردان' : 'پرداخت کردم'}
                  </button>
                </div>}
              </div>
            </RenewalSky>
          </div>
        </section>

        <section id="privacy" className="landing-wrap landing-privacy">
          <div className="reveal"><ShyOwl /></div>
          <div className="landing-intro reveal">
            <h2>بدون حساب هم می‌تونی شروع کنی</h2>
            <p>تا وقتی همگام‌سازی رو فعال نکردی، اطلاعاتت فقط توی همین مرورگر می‌مونه. برای یادآوری تلگرام هم حساب لازم نداری. با ورود به حسابت می‌تونی روی دستگاه جدید به اشتراک‌هات دسترسی پیدا کنی.</p>
            <button type="button" onClick={onOpenAuth} className={ghostBtn + ' landing-login'}>ورود به ماهول</button>
          </div>
        </section>

        <section className="dawn">
          <div className="dawn-sun" aria-hidden />
          <Skyline />
          <div className="landing-wrap dawn-copy">
            <h2>صبح شد، تمدیدی هم از یادت نرفت.</h2>
            <button type="button" onClick={onStartGuest} className={primaryBtn}>
              اضافه کردن اولین اشتراک <ArrowLeft size={19} aria-hidden />
            </button>
          </div>
        </section>
      </main>

      <footer className="py-8">
        <div className="mx-auto flex max-w-[1140px] flex-wrap items-center justify-between gap-4 px-4 text-xs text-ink-60 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="font-bold text-ink">ماهول</span>
            <bdi dir="ltr">Mahowl</bdi>
            <span>·</span>
            <span>مدیریت فارسی و شمسی اشتراک‌ها</span>
          </div>
          <div className="flex items-center gap-2" role="group" aria-label="رنگ پوسته">
            <span className="text-ink-38">رنگ:</span>
            {ACCENTS.map(([key, label, hex]) => (
              <button
                key={key}
                type="button"
                aria-label={`رنگ ${label}`}
                aria-pressed={accent === key}
                onClick={() => onAccentChange(key)}
                className="grid size-6 cursor-pointer place-items-center rounded-full border border-line-strong transition-transform hover:scale-110"
                style={{ background: hex }}
              >
                {accent === key && <Check size={12} className="text-on-accent" aria-hidden />}
              </button>
            ))}
          </div>
        </div>
      </footer>
    </div>
  )
}
