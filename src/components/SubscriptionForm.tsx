import { useState } from 'react'
import { Sparkles, Pencil, Plus } from 'lucide-react'
import { Sheet, ServiceAvatar, toast } from './ui'
import { SERVICES, type Service } from '../lib/services'
import { DoranNlpInput } from '@doranjs/react'
import { nextAfterPayment, parseISO } from '../lib/renewal'
import { formatMoney, parseUserNumber } from '../lib/format'
import { saveSubscription } from '../lib/db'
import { track } from '../lib/analytics'
import Select from './Select'
import IconPicker from './IconPicker'
import {
  CATEGORY_LABELS,
  CURRENCY_LABELS,
  CYCLE_LABELS,
  STATUS_LABELS,
  type BillingCycle,
  type Category,
  type Currency,
  type Status,
  type Subscription,
} from '../lib/types'

interface Props {
  preset?: Service
  editing: Subscription | null
  persianDigits: boolean
  onClose: () => void
}

function blank(): Subscription {
  return {
    uid: crypto.randomUUID(),
    updatedAt: Date.now(),
    name: '',
    category: 'streaming',
    amount: 0,
    currency: 'IRT',
    billingCycle: 'monthly',
    nextRenewalDate: '',
    reminderDaysBefore: 3,
    status: 'active',
  }
}

function applyPreset(form: Subscription, service: Service): Subscription {
  return {
    ...form,
    name: service.name,
    service: service.id,
    currency: service.currency,
    category: service.category,
    amount: service.amount ?? 0,
    billingCycle: service.cycle,
  }
}

const chipBase =
  'rounded-full border px-3.5 py-1.5 text-sm transition-colors cursor-pointer select-none'
const chipOff = 'border-line text-ink-60 hover:border-line-strong hover:text-ink'
const chipOn = 'border-accent bg-accent-dim font-medium text-accent'

const fieldLabel = 'mb-2 block text-sm font-medium text-ink-60'
const inputCls =
  'w-full rounded-[var(--radius-control)] border border-line-strong bg-canvas px-3 py-2.5 text-sm text-ink placeholder:text-ink-38 outline-none transition-shadow focus-visible:border-accent/60 focus-visible:shadow-[0_0_0_3px_var(--color-accent-line)]'

export default function SubscriptionForm({ preset, editing, persianDigits, onClose }: Props) {
  const [form, setForm] = useState<Subscription>(
    () => editing ?? (preset ? applyPreset(blank(), preset) : blank()),
  )
  const [dateText, setDateText] = useState(() =>
    editing ? parseISO(editing.nextRenewalDate).format('D MMMM YYYY') : '',
  )
  const [amountText, setAmountText] = useState(() =>
    form.amount ? formatMoney(form.amount, persianDigits) : '',
  )
  const [hasTrial, setHasTrial] = useState(() => Boolean(editing?.trial?.endsAt))
  const [trialEndText, setTrialEndText] = useState(() =>
    editing?.trial?.endsAt ? parseISO(editing.trial.endsAt).format('D MMMM YYYY') : '',
  )
  const [trialEndsAt, setTrialEndsAt] = useState(() => editing?.trial?.endsAt ?? '')
  const [trialCancelDays, setTrialCancelDays] = useState(
    () => editing?.trial?.cancelRemindDays ?? 2,
  )

  function choose(service: Service) {
    setForm((f) => applyPreset(f, service))
    setAmountText(service.amount ? formatMoney(service.amount, persianDigits) : '')
  }

  const set = <K extends keyof Subscription>(key: K, value: Subscription[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  const canSave =
    form.name.trim().length > 0 &&
    form.amount > 0 &&
    form.nextRenewalDate !== '' &&
    (form.billingCycle !== 'custom' ||
      (Number.isInteger(form.customDays) && Number(form.customDays) > 0))

  const submit = async () => {
    if (!canSave) return
    const trial = hasTrial
      ? {
          endsAt: trialEndsAt || form.nextRenewalDate,
          firstPaidAmount: form.amount,
          cancelRemindDays: Math.max(0, Math.min(30, trialCancelDays)),
        }
      : undefined

    await saveSubscription({ ...form, name: form.name.trim(), trial })
    // buckets only — the name, amount and notes never leave the device
    track(editing ? 'sub_edit' : 'sub_add', {
      category: form.category,
      currency: form.currency,
      cycle: form.billingCycle,
      status: form.status,
      reminderDays: form.reminderDaysBefore,
      trial: Boolean(trial),
    })
    toast(editing ? 'تغییرات ذخیره شد' : 'اشتراک اضافه شد', undefined, true)
    onClose()
  }

  return (
    <Sheet
      icon={editing ? <Pencil size={18}/> : <Plus size={22}/>}
      footer={
        <div className="flex gap-3">
          <button
            type="submit"
            form="subscription"
            disabled={!canSave}
            className="flex-1 cursor-pointer rounded-[var(--radius-control)] bg-accent py-3 text-sm font-bold text-on-accent transition-all hover:bg-accent-strong disabled:cursor-not-allowed disabled:bg-raised disabled:text-ink-38"
          >
            {editing ? 'ذخیره تغییرات' : 'افزودن اشتراک'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-[var(--radius-control)] border border-line-strong px-5 py-3 text-sm text-ink-60 transition-colors hover:text-ink"
          >
            انصراف
          </button>
        </div>
      }
      open
      onClose={onClose}
      title={editing ? 'ویرایش اشتراک' : 'اشتراک جدید'}
    >
      <form
        id="subscription"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
        className="space-y-4"
      >
        <div>
          <label htmlFor="sub-name" className={fieldLabel}>
            نام و آیکون
          </label>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <input
              id="sub-name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value, service: undefined })}
              placeholder="مثلا اسپاتیفای، هاست سرور…"
              className={inputCls}
              autoFocus
            />
            <IconPicker sub={form} onChange={(icon) => set('icon', icon)} />
          </div>
        </div>

        {!editing && !form.service && (
          <div className="service-suggestions">
            {SERVICES.filter((s) =>
              [s.name, s.id, ...(s.aliases ?? [])].some((n) =>
                n.toLowerCase().includes(form.name.trim().toLowerCase()),
              ),
            )
              .slice(0, 6)
              .map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="flex cursor-pointer items-center gap-2 rounded-xl border border-line p-1 pe-2 text-xs hover:bg-raised"
                  onClick={() => choose(s)}
                >
                  <ServiceAvatar size="sm" sub={s} />
                  {s.name}
                </button>
              ))}
          </div>
        )}
        {form.service && !editing && (
          <p className="text-xs text-accent">
            قبل از ذخیره، مبلغ و واحد پول رو بررسی کن.
          </p>
        )}
        <div>
          <span className={fieldLabel}>دسته</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="دسته">
            {(Object.keys(CATEGORY_LABELS) as Category[]).map((c) => (
              <button
                type="button"
                key={c}
                role="radio"
                aria-checked={form.category === c}
                onClick={() => set('category', c)}
                className={`${chipBase} ${form.category === c ? chipOn : chipOff}`}
              >
                {CATEGORY_LABELS[c]}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="sub-amount" className={fieldLabel}>
              {hasTrial ? 'مبلغ بعد از دوره رایگان' : 'مبلغ'}
            </label>
            <input
              id="sub-amount"
              inputMode="decimal"
              value={amountText}
              onChange={(e) => {
                setAmountText(e.target.value)
                set('amount', parseUserNumber(e.target.value))
              }}
              onBlur={() =>
                setAmountText(form.amount ? formatMoney(form.amount, persianDigits) : '')
              }
              placeholder="۰"
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="sub-currency" className={fieldLabel}>
              ارز
            </label>
            <Select
              id="sub-currency"
              value={form.currency}
              onChange={(v) => set('currency', v as Currency)}
              options={(Object.keys(CURRENCY_LABELS) as Currency[]).map((c) => ({
                value: c,
                label: CURRENCY_LABELS[c],
              }))}
            />
          </div>
        </div>

        <div>
          <span className={fieldLabel}>دوره پرداخت</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="دوره پرداخت">
            {(Object.keys(CYCLE_LABELS) as BillingCycle[]).map((c) => (
              <button
                type="button"
                key={c}
                role="radio"
                aria-checked={form.billingCycle === c}
                onClick={() => set('billingCycle', c)}
                className={`${chipBase} ${form.billingCycle === c ? chipOn : chipOff}`}
              >
                {CYCLE_LABELS[c]}
              </button>
            ))}
          </div>
          {form.billingCycle === 'custom' && (
            <div className="mt-3">
              <label htmlFor="sub-custom-days" className={fieldLabel}>
                هر چند روز یک‌بار؟
              </label>
              <input
                id="sub-custom-days"
                inputMode="numeric"
                value={form.customDays ? String(form.customDays) : ''}
                onChange={(e) => set('customDays', parseUserNumber(e.target.value))}
                className={inputCls}
              />
            </div>
          )}
        </div>

        <div>
          <label htmlFor="sub-date" className={fieldLabel}>
            {hasTrial ? 'تاریخ اولین کسر مبلغ' : 'تاریخ تمدید بعدی'}
          </label>
          <DoranNlpInput
            value={dateText}
            onChange={(value) => {
              setDateText(value)
              set('nextRenewalDate', '')
            }}
            onResolve={(_, gregorian) =>
              set('nextRenewalDate', gregorian ? gregorian.toISOString() : '')
            }
            placeholder="مثلا ۲۵ شهریور یا سه هفته دیگه"
            className="w-full"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {['امروز', 'فردا', 'هفته بعد'].map((label) => (
              <button
                type="button"
                className="cursor-pointer rounded-lg bg-raised px-3 py-2 text-xs text-ink-80 hover:text-accent"
                key={label}
                onClick={() => setDateText(label)}
              >
                {label}
              </button>
            ))}
            {editing && editing.status === 'active' && (
              <button
                type="button"
                className="cursor-pointer rounded-lg bg-accent-dim px-3 py-2 text-xs font-bold text-accent"
                onClick={() => {
                  const next = nextAfterPayment(editing)
                  setDateText(parseISO(next).format('D MMMM YYYY'))
                  set('nextRenewalDate', next)
                }}
              >
                انتقال به دوره بعد
              </button>
            )}
          </div>
        </div>

        {/* Free Trial optional tracking */}
        <div className="rounded-[var(--radius-control)] border border-line bg-canvas p-3.5">
          <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-ink-80">
            <span className="flex items-center gap-2">
              <Sparkles size={14} className="text-accent" aria-hidden />
              دوره رایگان
            </span>
            <input
              type="checkbox"
              checked={hasTrial}
              onChange={(e) => setHasTrial(e.target.checked)}
              className="size-4 accent-[var(--color-accent)]"
            />
          </label>
          {hasTrial && (
            <div className="mt-3 space-y-3 border-t border-line pt-3">
              <div>
                <label className="mb-1.5 block text-xs text-ink-60">
                  مهلت لغو دوره رایگان (اگه خالی بذاری همون تاریخ تمدید حساب می‌شه)
                </label>
                <DoranNlpInput
                  value={trialEndText}
                  onChange={(v) => {
                    setTrialEndText(v)
                    setTrialEndsAt('')
                  }}
                  onResolve={(_, gregorian) =>
                    setTrialEndsAt(gregorian ? gregorian.toISOString() : '')
                  }
                  placeholder="مثلا هفته بعد"
                  className="w-full"
                />
              </div>
              <div>
                <label htmlFor="trial-cancel-days" className="mb-1.5 block text-xs text-ink-60">
                  چند روز قبل هشدار لغو نشون بده؟
                </label>
                <input
                  id="trial-cancel-days"
                  inputMode="numeric"
                  value={String(trialCancelDays)}
                  onChange={(e) => setTrialCancelDays(parseUserNumber(e.target.value))}
                  className={inputCls}
                />
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="sub-remind" className={fieldLabel}>
              یادآوری (روز قبل)
            </label>
            <input
              id="sub-remind"
              inputMode="numeric"
              value={String(form.reminderDaysBefore)}
              onChange={(e) => set('reminderDaysBefore', parseUserNumber(e.target.value))}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="sub-status" className={fieldLabel}>
              وضعیت
            </label>
            <Select
              id="sub-status"
              value={form.status}
              onChange={(v) => set('status', v as Status)}
              options={(Object.keys(STATUS_LABELS) as Status[]).map((s) => ({
                value: s,
                label: STATUS_LABELS[s],
              }))}
            />
          </div>
        </div>

        <div>
          <label htmlFor="sub-notes" className={fieldLabel}>
            یادداشت (اختیاری)
          </label>
          <textarea
            id="sub-notes"
            value={form.notes ?? ''}
            onChange={(e) => set('notes', e.target.value)}
            rows={2}
            className={`${inputCls} resize-none`}
          />
        </div>
      </form>
    </Sheet>
  )
}
