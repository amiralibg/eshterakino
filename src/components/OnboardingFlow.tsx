import { useState } from 'react'
import { DoranNlpInput } from '@doranjs/react'
import {
  ArrowRight,
  Bell,
  Check,
  Cloud,
  Search,
  Plus,
  Sparkles,
  UserRound,
} from 'lucide-react'
import { OwlButton } from './Owl'
import Select from './Select'
import { card, ghostBtn, inputCls, primaryBtn, ServiceAvatar, toast } from './ui'
import { saveSubscription } from '../lib/db'
import { formatMoney, formatNumber, parseUserNumber } from '../lib/format'
import { chargeInToman, parseISO, type Rates } from '../lib/renewal'
import { getService, POPULAR, SERVICES, type Service } from '../lib/services'
import { track } from '../lib/analytics'
import {
  CATEGORY_LABELS,
  CURRENCY_LABELS,
  CYCLE_LABELS,
  type BillingCycle,
  type Category,
  type Currency,
  type Subscription,
} from '../lib/types'

interface Props {
  rates: Rates
  persianDigits: boolean
  onOpenAuth: () => void
  signedIn: boolean
  synced: boolean
  telegramConnected: boolean
  onOpenTelegram: () => void
  onFirstSaved: () => void
  onFinish: () => void
}

type Step = 'pick' | 'details' | 'done'

export default function OnboardingFlow({
  rates,
  persianDigits: fa,
  onOpenAuth,
  signedIn,
  synced,
  telegramConnected,
  onOpenTelegram,
  onFirstSaved,
  onFinish,
}: Props) {
  const [query, setQuery] = useState('')
  const [step, setStep] = useState<Step>('pick')
  const [selectedService, setSelectedService] = useState<Service | undefined>()
  const [name, setName] = useState('')
  const [category, setCategory] = useState<Category>('streaming')
  const [amount, setAmount] = useState(0)
  const [amountText, setAmountText] = useState('')
  const [currency, setCurrency] = useState<Currency>('IRT')
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly')
  const [dateText, setDateText] = useState('ماه بعد')
  const [nextRenewalDate, setNextRenewalDate] = useState('')
  const [isTrial, setIsTrial] = useState(false)
  const [savedSub, setSavedSub] = useState<Subscription | null>(null)
  const [saving, setSaving] = useState(false)

  const digits = fa ? 'persian' : 'latin'

  const startWithPreset = (service?: Service) => {
    setSelectedService(service)
    if (service) {
      setName(service.name)
      setCategory(service.category)
      setCurrency(service.currency)
      setBillingCycle(service.cycle)
      setAmount(service.amount ?? 0)
      setAmountText(service.amount ? formatMoney(service.amount, fa) : '')
    } else {
      setName(query.trim())
      setCategory('other')
      setCurrency('IRT')
      setBillingCycle('monthly')
      setAmount(0)
      setAmountText('')
    }
    setDateText('ماه بعد')
    setNextRenewalDate('')
    setIsTrial(false)
    window.scrollTo(0, 0)
    setStep('details')
  }

  const canSave = name.trim().length > 0 && amount > 0 && nextRenewalDate !== ''

  const submitFirst = async () => {
    if (!canSave || saving) return
    setSaving(true)
    try {
      const sub: Subscription = {
        uid: crypto.randomUUID(),
        updatedAt: Date.now(),
        name: name.trim(),
        service: selectedService?.id,
        category,
        amount,
        currency,
        billingCycle,
        nextRenewalDate,
        reminderDaysBefore: 3,
        status: 'active',
        ...(isTrial
          ? {
              trial: {
                endsAt: nextRenewalDate,
                firstPaidAmount: amount,
                cancelRemindDays: 2,
              },
            }
          : {}),
      }
      onFirstSaved()
      await saveSubscription(sub)
      track('sub_add', {
        category: sub.category,
        currency: sub.currency,
        cycle: sub.billingCycle,
        status: sub.status,
        onboarding: true,
      })
      setSavedSub(sub)
      window.scrollTo(0, 0)
      setStep('done')
      toast('اولین اشتراکت اضافه شد', undefined, true)
    } finally {
      setSaving(false)
    }
  }

  if (step === 'pick') {
    const normalize = (value: string) => value.toLowerCase().replace(/[\s‌_-]/g, '')
    const results = query.trim()
      ? SERVICES.filter(service => [service.name, service.id, ...(service.aliases ?? [])]
          .some(label => normalize(label).includes(normalize(query))))
      : POPULAR.map(id => getService(id)!)
    return (
      <section className="starter rise-in">
        <div className="min-w-0">
          <p className="text-xs font-bold text-accent">۱ از ۳</p>
          <h3 className="mt-2 text-xl font-black sm:text-2xl">کدوم اشتراک رو اول اضافه کنیم؟</h3>
          <p className="mt-2 text-sm leading-7 text-ink-60">اسم سرویس رو جستجو کن یا از همین فهرست انتخاب کن.</p>
          <label className="my-5 flex items-center gap-3 rounded-xl border border-line-strong px-4 focus-within:border-accent">
            <Search size={18} className="text-ink-60" />
            <input type="search" aria-label="جستجوی سرویس" placeholder="نتفلیکس، باشگاه، اینترنت…" className="min-w-0 flex-1 py-3 outline-none"
              value={query} onChange={e => setQuery(e.target.value)} />
          </label>
          <div className="service-picker">
            {results.map(service => (
              <button key={service.id} onClick={() => startWithPreset(service)}>
                <ServiceAvatar sub={service} size="sm" /><bdi>{service.name}</bdi>
              </button>
            ))}
          </div>
          {!results.length && <p role="status" className="text-sm text-ink-60">توی فهرست نیست. می‌تونی خودت اضافه‌اش کنی.</p>}
          <button className="mt-3 flex min-h-11 cursor-pointer items-center gap-2 text-sm font-bold text-accent"
            onClick={() => startWithPreset()}><Plus size={18} />
            {query.trim() ? <span className="break-all">افزودن «{query.trim()}»</span> : 'اشتراک دلخواه'}
          </button>
        </div>
        <aside>
          <OwlButton welcome />
          {!signedIn && <>
            <h4>قبلا اینجا حساب داشتی؟</h4>
            <p>وارد شو تا اشتراک‌هات رو روی این دستگاه هم ببینی.</p>
            <button className={ghostBtn} onClick={onOpenAuth}><UserRound size={16}/> ورود و بازیابی</button>
          </>}
          <h4>یادآوری تلگرام</h4>
          <p>{telegramConnected ? 'تلگرامت وصله.' : 'قبل از تمدید، تاریخ و مبلغ رو توی تلگرام بگیر.'}</p>
          <button className={ghostBtn} onClick={onOpenTelegram}><Bell size={16}/>{telegramConnected ? 'بررسی اتصال' : 'اتصال به تلگرام'}</button>
          {!synced && <p>بدون حساب هم می‌تونی شروع کنی. تا وقتی همگام‌سازی رو روشن نکردی، فهرستت فقط توی همین مرورگر می‌مونه.</p>}
        </aside>
      </section>
    )
  }

  if (step === 'details') {
    const previewToman = amount > 0 ? chargeInToman({ amount, currency }, rates) : 0
    return (
      <section className={card + ' swap-in mx-auto max-w-xl p-5 sm:p-8'}>
        <div className="mb-5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setStep('pick')}
            className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-ink-60 hover:text-ink"
          >
            <ArrowRight size={15} aria-hidden />
            بازگشت
          </button>
          <span className="text-xs font-bold text-accent">۲ از ۳</span>
        </div>

        <div className="mb-5 flex items-center gap-3">
          <ServiceAvatar
            sub={{
              name: name || 'اشتراک',
              service: selectedService?.id,
              category,
            }}
            size="md"
          />
          <div>
            <h3 className="text-lg font-extrabold">قیمت و تاریخ تمدید رو بررسی کن</h3>
            <p className="text-xs text-ink-60">
              {selectedService
                ? 'اگه مبلغ یا واحد پول فرق داره، تغییرش بده.'
                : 'اسم سرویس، مبلغ و تاریخ تمدید بعدی رو وارد کن.'}
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submitFirst()
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="ob-name" className="mb-1.5 block text-xs font-medium text-ink-60">
              نام اشتراک
            </label>
            <input
              id="ob-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثلا اسپاتیفای، هاست، باشگاه…"
              className={inputCls}
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ob-amount" className="mb-1.5 block text-xs font-medium text-ink-60">
                مبلغ
              </label>
              <input
                id="ob-amount"
                inputMode="decimal"
                value={amountText}
                onChange={(e) => {
                  setAmountText(e.target.value)
                  setAmount(parseUserNumber(e.target.value))
                }}
                onBlur={() => setAmountText(amount ? formatMoney(amount, fa) : '')}
                placeholder="۰"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="ob-currency" className="mb-1.5 block text-xs font-medium text-ink-60">
                ارز
              </label>
              <Select
                id="ob-currency"
                value={currency}
                onChange={(v) => setCurrency(v as Currency)}
                options={(Object.keys(CURRENCY_LABELS) as Currency[]).map((c) => ({
                  value: c,
                  label: CURRENCY_LABELS[c],
                }))}
              />
            </div>
          </div>

          {previewToman > 0 && currency !== 'IRT' && (
            <p className="text-xs text-ink-60">
              معادل تقریبی: <b className="num text-ink">{formatNumber(previewToman, fa)} تومان</b>
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ob-cycle" className="mb-1.5 block text-xs font-medium text-ink-60">
                دوره پرداخت
              </label>
              <Select
                id="ob-cycle"
                value={billingCycle}
                onChange={(v) => setBillingCycle(v as BillingCycle)}
                options={(['monthly', 'yearly', 'weekly'] as BillingCycle[]).map((c) => ({
                  value: c,
                  label: CYCLE_LABELS[c],
                }))}
              />
            </div>
            <div>
              <label htmlFor="ob-cat" className="mb-1.5 block text-xs font-medium text-ink-60">
                دسته
              </label>
              <Select
                id="ob-cat"
                value={category}
                onChange={(v) => setCategory(v as Category)}
                options={(Object.keys(CATEGORY_LABELS) as Category[]).map((c) => ({
                  value: c,
                  label: CATEGORY_LABELS[c],
                }))}
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-60">
              تاریخ تمدید بعدی
            </label>
            <DoranNlpInput
              value={dateText}
              onChange={(v) => {
                setDateText(v)
                setNextRenewalDate('')
              }}
              onResolve={(_, gregorian) =>
                setNextRenewalDate(gregorian ? gregorian.toISOString() : '')
              }
              placeholder="مثلا ۱۵ فروردین یا دو هفته دیگه"
              className="w-full"
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {['فردا', 'هفته بعد', 'ماه بعد'].map((label) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setDateText(label)}
                  className="cursor-pointer rounded-lg bg-raised px-3 py-1.5 text-xs text-ink-80 hover:text-accent"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-control)] border border-line bg-canvas px-3.5 py-3 text-xs">
            <span className="flex items-center gap-2 font-medium text-ink-80">
              <Sparkles size={15} className="text-accent" aria-hidden />
              الان توی دوره رایگان هستم
            </span>
            <input
              type="checkbox"
              checked={isTrial}
              onChange={(e) => setIsTrial(e.target.checked)}
              className="size-4 accent-[var(--color-accent)]"
            />
          </label>

          <button type="submit" disabled={!canSave || saving} className={primaryBtn + ' w-full'}>
            <Check size={18} aria-hidden />
            ثبت اولین اشتراک
          </button>
        </form>
      </section>
    )
  }

  return (
    <section className={card + ' swap-in mx-auto max-w-xl p-6 sm:p-8'}>
      <div className="mb-4 flex items-center justify-between">
        <span className="text-xs font-bold text-accent">۳ از ۳ · اشتراکت ثبت شد</span>
      </div>

      {savedSub && (
        <div className="mb-6 flex items-center gap-3 rounded-[12px] border border-accent-line bg-canvas p-4">
          <ServiceAvatar sub={savedSub} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-extrabold">{savedSub.name}</p>
            <p className="mt-0.5 text-xs text-ink-60">
              تمدید بعدی: {parseISO(savedSub.nextRenewalDate).format('dddd، D MMMM YYYY', { digits })}
            </p>
          </div>
          <div className="text-end">
            <p className="num text-base font-black">
              {formatMoney(savedSub.amount, fa)}{' '}
              <span className="text-xs font-normal text-ink-60">
                {CURRENCY_LABELS[savedSub.currency]}
              </span>
            </p>
          </div>
        </div>
      )}

      <h3 className="text-lg font-extrabold">{telegramConnected ? 'تلگرامت وصله' : 'دوست داری قبل از تمدید خبردار بشی؟'}</h3>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-60">
        بعدا هم می‌تونی از تنظیمات این گزینه‌ها رو تغییر بدی.
      </p>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {!signedIn && (
        <button
          type="button"
          onClick={() => {
            onFinish()
            onOpenAuth()
          }}
          className="flex cursor-pointer flex-col items-start gap-2 rounded-[var(--radius-card)] border border-line-strong bg-canvas p-4 text-start transition-colors hover:border-accent/60 hover:bg-raised"
        >
          <Cloud size={18} className="text-accent" aria-hidden />
          <span className="text-sm font-bold">ذخیره در حساب</span>
          <span className="text-xs leading-relaxed text-ink-60">
            با حسابت روی دستگاه‌های دیگه هم به فهرستت دسترسی داری.
          </span>
        </button>)}

        <button
          type="button"
          onClick={() => {
            onFinish()
            onOpenTelegram()
          }}
          className="flex cursor-pointer flex-col items-start gap-2 rounded-[var(--radius-card)] border border-line-strong bg-canvas p-4 text-start transition-colors hover:border-accent/60 hover:bg-raised"
        >
          <Bell size={18} className="text-accent" aria-hidden />
          <span className="text-sm font-bold">{telegramConnected ? 'تلگرام وصله' : 'راه‌اندازی یادآوری تلگرام'}</span>
          <span className="text-xs leading-relaxed text-ink-60">
            تاریخ و مبلغ رو قبل از تمدید توی تلگرام بگیر.
          </span>
        </button>
      </div>

      {!synced && (
        <div className="mt-5 rounded-xl border border-line bg-canvas p-3.5 text-xs leading-relaxed text-ink-60">
          فهرستت فقط توی همین مرورگره. قبل از پاک کردن اطلاعات سایت یا عوض کردن
          مرورگر، از فهرستت نسخه پشتیبان بگیر.
        </div>
      )}
      <button type="button" onClick={onFinish} className={ghostBtn + ' mt-5 w-full'}>
        {synced ? 'رفتن به داشبورد' : 'فعلا نه، روی همین دستگاه بمونه'}
      </button>
    </section>
  )
}
