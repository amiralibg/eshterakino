import { useMemo, useState } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  History,
  Pencil,
  Plus,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react'
import type { EnrichedSubscription } from '../hooks/useData'
import {
  budgetWindow,
  chargesBetween,
  chargeInToman,
  countdownText,
  forecastNextDays,
  monthlyInToman,
  parseISO,
  type ForecastCharge,
} from '../lib/renewal'
import { formatMoney, formatNumber } from '../lib/format'
import { computeOwlInsights, type OwlInsight } from '../lib/insights'
import {
  CATEGORIES,
  CATEGORY_COLORS,
  CATEGORY_LABELS,
  CURRENCY_LABELS,
  CYCLE_LABELS,
  type PaymentRecord,
  type Settings,
} from '../lib/types'
import { type Service } from '../lib/services'
import { db, markRenewalPaid, undoPayment } from '../lib/db'
import { computeSpeech } from '../lib/owlSpeech'
import { burst } from '../lib/motion'
import { Owl, OwlButton } from './Owl'
import RenewalSky, { type SkyCharge } from './RenewalSky'
import RollingNumber from './RollingNumber'
import { Moon } from './Sky'
import OnboardingFlow from './OnboardingFlow'
import { card, chipBtn, ServiceAvatar, Segmented, toast, primaryBtn, ghostBtn } from './ui'

interface Props {
  subs: EnrichedSubscription[]
  payments: PaymentRecord[]
  settings: Settings
  onEdit: (sub: EnrichedSubscription) => void
  onAdd: (service?: Service) => void
  onList: () => void
  onPayments: () => void
  onCalendar: () => void
  onOpenAuth: () => void
  onOpenSettings: (focusTelegram?: boolean) => void
}

const chargeKey = (c: ForecastCharge) => `${c.sub.uid}:${c.daysLeft}`

/** The owl on the rooftop: one real observation at a time, or small talk when there is none. */
function OwlNote({
  insights,
  onDismiss,
  onAct,
}: {
  insights: OwlInsight[]
  onDismiss: (id: string) => void
  onAct: (action: NonNullable<OwlInsight['action']>) => void
}) {
  const [taps, setTaps] = useState(0)
  const note = insights[0]
  const speech = taps || !note ? computeSpeech(taps) : note.text
  return (
    <div className="ledge-note">
      <button type="button" className="ledge-owl" aria-label="حرف زدن با جغد" onClick={() => setTaps((t) => t + 1)}>
        <Owl key={taps} pose={taps ? 'hello' : 'watch'} />
      </button>
      <div className="ledge-words" role="status">
        <p key={speech} className="swap-in min-w-0 flex-1 basis-44">{speech}</p>
        {taps > 0 && note ? (
          <button type="button" className={chipBtn} onClick={() => setTaps(0)}>
            داشتی می‌گفتی…
          </button>
        ) : (
          note && (
            <div className="flex items-center gap-1">
              {note.actionLabel && note.action && (
                <button type="button" className={chipBtn} onClick={() => note.action && onAct(note.action)}>
                  {note.actionLabel}
                </button>
              )}
              <button
                type="button"
                aria-label="بستن یادداشت جغد"
                onClick={() => onDismiss(note.id)}
                className="grid size-9 cursor-pointer place-items-center rounded-full text-ink-60 transition-colors hover:bg-raised hover:text-ink"
              >
                <X size={14} aria-hidden />
              </button>
            </div>
          )
        )}
      </div>
    </div>
  )
}

export default function DashboardView({
  subs,
  payments,
  settings,
  onEdit,
  onAdd,
  onList,
  onPayments,
  onCalendar,
  onOpenAuth,
  onOpenSettings,
}: Props) {
  const [period, setPeriod] = useState<'month' | 'year'>('month')
  const [payingUid, setPayingUid] = useState<string | null>(null)
  const [onboardingStepActive, setOnboardingStepActive] = useState(false)

  const fa = settings.persianDigits
  const rates = useMemo(
    () => ({ usdRate: settings.usdRate, eurRate: settings.eurRate }),
    [settings.usdRate, settings.eurRate],
  )
  const active = useMemo(() => subs.filter((s) => s.status === 'active'), [subs])
  const n = (v: number) => formatNumber(v, fa)
  const digits = fa ? 'persian' : 'latin'

  const insights = useMemo(
    () => computeOwlInsights(subs, payments, settings),
    [subs, payments, settings],
  )

  const forecast30 = useMemo(() => forecastNextDays(active, rates, 30), [active, rates])

  const charges = useMemo<SkyCharge[]>(
    () =>
      forecast30.items.map((c) => ({
        key: chargeKey(c),
        sub: c.sub,
        daysLeft: c.daysLeft,
        toman: c.toman,
        price: `${formatMoney(c.sub.amount, fa)} ${CURRENCY_LABELS[c.sub.currency]}`,
      })),
    [forecast30, fa],
  )

  const budgetState = useMemo(() => {
    if (!settings.monthlyBudgetToman || settings.monthlyBudgetToman <= 0) return null
    const win = budgetWindow(settings.budgetStartDay ?? 1)
    let cycleTotal = 0
    for (const s of active) {
      for (const _d of chargesBetween(s, win.start, win.end)) {
        cycleTotal += chargeInToman(s, rates)
      }
    }
    const pct = Math.round((cycleTotal / settings.monthlyBudgetToman) * 100)
    return {
      cap: settings.monthlyBudgetToman,
      spent: cycleTotal,
      pct,
      windowLabel: `${win.start.format('D MMMM', { digits })} تا ${win.end.format('D MMMM', { digits })}`,
    }
  }, [active, rates, settings.monthlyBudgetToman, settings.budgetStartDay, digits])

  // First-time onboarding (or completing step 3 after adding the first subscription)
  if (!subs.length || onboardingStepActive) {
    return (
      <OnboardingFlow
        rates={rates}
        persianDigits={fa}
        onOpenAuth={onOpenAuth}
        signedIn={Boolean(settings.accountEmail)}
        synced={Boolean(settings.deviceToken)}
        telegramConnected={Boolean(settings.telegramChatId)}
        onOpenTelegram={() => onOpenSettings(true)}
        onFirstSaved={() => setOnboardingStepActive(true)}
        onFinish={() => {
          window.scrollTo(0, 0)
          setOnboardingStepActive(false)
          void db.settings.update('app', { onboardingDone: true })
        }}
      />
    )
  }

  if (!active.length) {
    return (
      <section className={card + ' p-6 text-center sm:p-12'}>
        <OwlButton welcome />
        <h3 className="text-xl font-bold">اشتراک فعالی نداری</h3>
        <p className="mb-6 mt-2 text-sm text-ink-60">
          همه اشتراک‌هات متوقف یا لغو شدن.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button className={primaryBtn} onClick={() => onAdd()}>
            <Plus size={18} aria-hidden />
            افزودن اشتراک تازه
          </button>
          <button className={ghostBtn} onClick={onList}>
            مدیریت اشتراک‌ها
          </button>
        </div>
      </section>
    )
  }

  const groups = CATEGORIES.map((category) => ({
    category,
    value: active
      .filter((s) => s.category === category)
      .reduce((sum, s) => sum + monthlyInToman(s, rates), 0),
  }))
    .filter((g) => g.value > 0)
    .sort((a, b) => b.value - a.value)
  const total = groups.reduce((sum, g) => sum + g.value, 0)
  const factor = period === 'month' ? 1 : 12
  const [next, ...later] = active

  const dismissInsight = (id: string) => {
    const nextList = [...new Set([...(settings.dismissedInsights ?? []), id])]
    void db.settings.update('app', { dismissedInsights: nextList })
  }

  const markPaid = async (button: HTMLElement) => {
    if (payingUid) return
    const { left, top, width, height } = button.getBoundingClientRect()
    setPayingUid(next.uid)
    try {
      const result = await markRenewalPaid(next, rates)
      if (!result) {
        toast('این تمدید قبلا ثبت شده یا اشتراک تغییر کرده.')
        return
      }
      burst(left + width / 2, top + height / 2)
      const { subscription: updated, payment } = result
      toast(
        'پرداخت «' +
          next.name +
          '» ثبت شد · تمدید بعدی ' +
          parseISO(updated.nextRenewalDate).format('D MMMM YYYY', { digits }),
        {
          label: 'برگردان',
          run: async () => {
            const undone = await undoPayment(payment.uid)
            toast(
              undone
                ? 'پرداخت حذف شد و تاریخ قبلی برگشت'
                : 'این پرداخت قبلا تغییر کرده. سابقه پرداخت‌ها رو ببین.',
            )
          },
        },
        true,
      )
    } finally {
      setPayingUid(null)
    }
  }

  const recentPayments = payments.slice(0, 3)

  return (
    <div className="rise-in space-y-4 lg:space-y-5">
      <RenewalSky
        charges={charges}
        persianDigits={fa}
        pickLabel="ویرایش"
        onPick={(key) => {
          const charge = forecast30.items.find((c) => chargeKey(c) === key)
          const target = subs.find((s) => s.uid === charge?.sub.uid)
          if (target) onEdit(target)
        }}
        heading={
          <>
            <h3 className="text-sm font-bold text-ink-80">۳۰ روز آینده</h3>
            <p className="mt-1 text-[clamp(1.6rem,3.4vw,2.4rem)] font-black leading-tight">
              <RollingNumber value={forecast30.totalToman} format={n} />{' '}
              <span className="text-sm font-medium text-ink-80">تومان</span>
            </p>
            <p className="mt-1 text-xs text-ink-80">
              {forecast30.count
                ? `${n(forecast30.count)} تمدید · ستاره بالاتر یعنی گرون‌تر`
                : 'توی این ۳۰ روز تمدیدی نداری.'}
            </p>
          </>
        }
      >
        <OwlNote
          insights={insights}
          onDismiss={dismissInsight}
          onAct={(act) => {
            if (act.type === 'edit') {
              const target = subs.find((s) => s.uid === act.subUid)
              if (target) onEdit(target)
            } else if (act.type === 'view') {
              if (act.view === 'payments') onPayments()
              else if (act.view === 'calendar') onCalendar()
              else onList()
            } else onOpenSettings(false)
          }}
        />
      </RenewalSky>

      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr] lg:gap-5">
        {/* Nearest Renewal */}
        <section className={card + ' flex min-w-0 flex-col justify-between gap-5 p-5 sm:p-6'}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-ink-80">نزدیک‌ترین تمدید</h3>
            {next.trialDays !== null && (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent-dim px-2.5 py-0.5 text-[11px] font-bold text-accent">
                <Sparkles size={11} aria-hidden />
                دوره رایگان
              </span>
            )}
            {next.autoRolledOver && (
              <span
                title="تاریخ تمدید قبلی گذشته. تاریخ بعدی رو نشون می‌دیم، ولی پرداختی ثبت نشده."
                className="rounded-full border border-line-strong px-2 py-0.5 text-[11px] text-ink-60"
              >
                تاریخ بعدی
              </span>
            )}
          </div>

          <div key={next.uid + next.nextRenewalDate} className="swap-in flex items-center gap-4 sm:gap-6">
            <div className="shrink-0 text-center">
              <Moon daysLeft={next.daysLeft} className="mx-auto w-20 sm:w-24" />
              <b className="mt-2.5 block text-xs text-ink">{countdownText(next.daysLeft, fa)}</b>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-3">
                <ServiceAvatar sub={next} size="sm" />
                <b className="min-w-0 truncate text-base font-extrabold sm:text-lg">
                  <bdi>{next.name}</bdi>
                </b>
              </div>
              <p className="num mt-2 text-2xl font-black sm:text-3xl">
                {formatMoney(next.amount, fa)}{' '}
                <span className="text-sm font-medium text-ink-80">{CURRENCY_LABELS[next.currency]}</span>
              </p>
              <p className="mt-1 text-xs leading-6 text-ink-60">
                {next.currency !== 'IRT' && <>حدود {n(chargeInToman(next, rates))} تومان · </>}
                <span className="whitespace-nowrap">{next.renewal.format('dddd، D MMMM', { digits })}</span>
              </p>
            </div>
          </div>

          <div className="flex gap-2.5">
            <button
              onClick={(e) => void markPaid(e.currentTarget)}
              disabled={payingUid === next.uid}
              className={primaryBtn + ' max-sm:grow max-sm:px-3 sm:px-7'}
            >
              <Check size={18} aria-hidden />
              <span>پرداخت کردم</span>
            </button>
            <button
              onClick={() => onEdit(next)}
              aria-label={'ویرایش ' + next.name}
              className={ghostBtn}
            >
              <Pencil size={15} aria-hidden />
              <span>ویرایش</span>
            </button>
          </div>
        </section>

        {/* Spending Estimate + Budget */}
        <section className={card + ' flex flex-col justify-between gap-4 p-5 sm:p-6'}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold">میانگین هزینه</h3>
            <Segmented
              size="sm"
              label="دوره هزینه"
              value={period}
              onChange={setPeriod}
              options={[
                { value: 'month', label: 'ماهانه' },
                { value: 'year', label: 'سالانه' },
              ]}
            />
          </div>

          <div>
            <p className="text-[clamp(1.85rem,3.3vw,2.65rem)] font-black leading-tight [overflow-wrap:anywhere]">
              <RollingNumber value={total * factor} format={n} />{' '}
              <span className="text-sm font-medium text-ink-60">تومان</span>
            </p>
            <p className="mt-1 text-xs text-ink-60">
              {factor === 1 ? 'سالانه' : 'ماهانه'} {n(total * (factor === 1 ? 12 : 1))} تومان ·{' '}
              <button className="cursor-pointer hover:text-accent" onClick={onList}>
                {n(active.length)} اشتراک فعال
              </button>
            </p>
          </div>

          {/* Optional Monthly Budget Bar */}
          {budgetState ? (
            <div className="border-t border-line pt-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-ink-80">
                  <Wallet size={13} className="text-accent" aria-hidden />
                  بودجه ({budgetState.windowLabel})
                </span>
                <span
                  className={`num font-bold ${
                    budgetState.pct >= 100
                      ? 'text-danger'
                      : budgetState.pct >= 85
                        ? 'text-accent'
                        : 'text-ink-60'
                  }`}
                >
                  {n(budgetState.pct)}٪
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden>
                <div
                  className="meter-fill h-full rounded-full transition-[width]"
                  style={{
                    width: `${Math.min(100, budgetState.pct)}%`,
                    background:
                      budgetState.pct >= 100 ? 'var(--color-danger)' : 'var(--color-accent)',
                  }}
                />
              </div>
              <p className="num mt-1.5 text-[11px] text-ink-38">
                {n(budgetState.spent)} از {n(budgetState.cap)} تومان
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenSettings(false)}
              className="flex cursor-pointer items-center justify-between border-t border-line pt-3 text-xs text-ink-60 hover:text-accent"
            >
              <span className="flex items-center gap-1.5">
                <Wallet size={13} aria-hidden />
                تعیین بودجه ماهانه
              </span>
              <span>تنظیم</span>
            </button>
          )}
        </section>

        {/* Upcoming Renewals */}
        <section className={card + ' min-w-0 overflow-hidden'}>
          <div className="flex items-center justify-between px-5 py-5 sm:px-6">
            <h3 className="font-extrabold">تمدیدهای پیش رو</h3>
            <button
              onClick={onList}
              className="flex cursor-pointer items-center gap-2 text-xs font-bold text-accent hover:underline"
            >
              همه اشتراک‌ها
              <ArrowLeft size={15} aria-hidden />
            </button>
          </div>
          {!later.length && (
            <button
              onClick={() => onAdd()}
              className="flex w-full cursor-pointer items-center justify-center gap-2 border-t border-line p-6 text-sm text-ink-60 hover:text-accent"
            >
              <Plus size={16} aria-hidden />
              افزودن اشتراک بعدی
            </button>
          )}
          {later
            .filter((s, i) => i < 5 || s.daysLeft <= s.reminderDaysBefore)
            .map((s) => (
              <button
                key={s.uid}
                onClick={() => onEdit(s)}
                className="flex w-full cursor-pointer items-center gap-3 border-t border-line px-4 py-3.5 text-start text-sm hover:bg-raised sm:px-6"
              >
                <ServiceAvatar sub={s} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <b className="truncate">{s.name}</b>
                    {s.trialDays !== null && (
                      <span className="shrink-0 rounded-full bg-accent-dim px-1.5 py-0.5 text-[10px] font-bold text-accent">
                        رایگان
                      </span>
                    )}
                  </span>
                  <span className="text-xs text-ink-60">
                    {s.renewal.format('D MMMM', { digits })} · {CYCLE_LABELS[s.billingCycle]}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1 sm:w-[45%] sm:flex-row sm:items-center sm:justify-between">
                  <span className="num font-bold">
                    {formatMoney(s.amount, fa)}{' '}
                    <span className="text-xs font-normal text-ink-60">
                      {CURRENCY_LABELS[s.currency]}
                    </span>
                  </span>
                  <span
                    className={
                      s.daysLeft <= s.reminderDaysBefore
                        ? 'rounded-full bg-accent-dim px-2.5 py-0.5 text-[11px] font-bold text-accent'
                        : 'text-xs text-ink-60'
                    }
                  >
                    {countdownText(s.daysLeft, fa)}
                  </span>
                </span>
                <ChevronLeft size={16} className="text-ink-38" aria-hidden />
              </button>
            ))}
        </section>

        {/* Category Breakdown + Recent Payments quick link */}
        <div className="space-y-4">
          <section className={card + ' p-5 sm:p-6'}>
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold">سهم دسته‌ها</h3>
              <span className="text-xs text-ink-60">
                {period === 'month' ? 'ماهانه' : 'سالانه'} · تومان
              </span>
            </div>
            <div
              aria-hidden
              className="category-bar my-5 flex h-2 gap-1 overflow-hidden rounded-full"
            >
              {groups.map((g) => (
                <div
                  key={g.category}
                  className="rounded-full"
                  style={{ flex: g.value, background: CATEGORY_COLORS[g.category] }}
                />
              ))}
            </div>
            <ul className="divide-y divide-line text-sm">
              {groups.map(({ category, value }) => (
                <li key={category} className="flex flex-wrap items-center gap-2 py-3.5">
                  <span
                    className="size-2.5 rounded-full"
                    style={{ background: CATEGORY_COLORS[category] }}
                  />
                  <span className="text-ink-80">{CATEGORY_LABELS[category]}</span>
                  <span className="num text-xs text-ink-60">{n((value / total) * 100)}٪</span>
                  <b className="ms-auto swap-in" key={period}>
                    {n(value * factor)}
                  </b>
                </li>
              ))}
            </ul>
          </section>

          <section className={card + ' p-5 sm:p-6'}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-extrabold">
                <History size={15} className="text-accent" aria-hidden />
                آخرین پرداخت‌های ثبت‌شده
              </h3>
              <button
                type="button"
                onClick={onPayments}
                className="cursor-pointer text-xs font-bold text-accent hover:underline"
              >
                همه پرداخت‌ها
              </button>
            </div>
            {recentPayments.length === 0 ? (
              <p className="text-xs leading-relaxed text-ink-60">
                با زدن «پرداخت کردم» روی هر اشتراک، پرداخت واقعی‌ت اینجا ثبت می‌شه.
              </p>
            ) : (
              <ul className="divide-y divide-line text-xs">
                {recentPayments.map((p) => (
                  <li key={p.uid} className="flex items-center justify-between gap-2 py-2.5">
                    <span className="min-w-0 truncate font-semibold text-ink-80">
                      {p.subscriptionName}
                    </span>
                    <span className="num shrink-0 text-ink-60">
                      {formatMoney(p.amount, fa)} {CURRENCY_LABELS[p.currency]} ·{' '}
                      {parseISO(p.paidAt).format('D MMMM', { digits })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
