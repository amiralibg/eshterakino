import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { DoranNlpInput } from '@doranjs/react'
import { parseISO } from '../lib/renewal'
import { formatNumber, parseUserNumber } from '../lib/format'
import { saveSubscription } from '../lib/db'
import { track } from '../lib/analytics'
import Select from './Select'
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
  open: boolean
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

const chipBase =
  'rounded-full border px-3.5 py-1.5 text-sm transition-colors cursor-pointer select-none'
const chipOff = 'border-line text-ink-60 hover:border-line-strong hover:text-ink'
const chipOn = 'border-accent bg-accent-dim font-medium text-accent'

const fieldLabel = 'mb-2 block text-sm font-medium text-ink-60'
const inputCls =
  'w-full rounded-[var(--radius-control)] border border-line-strong bg-canvas px-3 py-2.5 text-sm text-ink placeholder:text-ink-38 outline-none transition-shadow focus-visible:border-accent/60 focus-visible:shadow-[0_0_0_3px_rgb(232_163_61/0.18)]'

export default function SubscriptionForm({ open, editing, persianDigits, onClose }: Props) {
  const [form, setForm] = useState<Subscription>(blank)
  const [dateText, setDateText] = useState('')
  const [amountText, setAmountText] = useState('')

  useEffect(() => {
    if (open) {
      setForm(editing ? { ...editing } : blank())
      setDateText(editing ? parseISO(editing.nextRenewalDate).format('D MMMM YYYY') : '')
      setAmountText(
        editing && editing.amount
          ? formatNumber(editing.amount, persianDigits)
          : '',
      )
    }
  }, [open, editing, persianDigits])

  if (!open) return null

  const set = <K extends keyof Subscription>(key: K, value: Subscription[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  const canSave = form.name.trim().length > 0 && form.amount > 0 && form.nextRenewalDate !== ''

  const submit = async () => {
    if (!canSave) return
    await saveSubscription({ ...form, name: form.name.trim() })
    // buckets only — the name, amount and notes never leave the device
    track(editing ? 'sub_edit' : 'sub_add', {
      category: form.category,
      currency: form.currency,
      cycle: form.billingCycle,
      status: form.status,
      reminderDays: form.reminderDaysBefore,
    })
    onClose()
  }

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
        aria-label={editing ? 'ویرایش اشتراک' : 'اشتراک جدید'}
        className="rise-in relative max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-[var(--radius-card)] border border-line bg-surface p-6 sm:rounded-[var(--radius-card)]"
      >
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-xl font-extrabold">{editing ? 'ویرایش اشتراک' : 'اشتراک جدید'}</h2>
          <button
            onClick={onClose}
            aria-label="بستن"
            className="rounded-full p-2 text-ink-60 transition-colors hover:bg-raised hover:text-ink"
          >
            <X className="size-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
          className="space-y-5"
        >
          <div>
            <label htmlFor="sub-name" className={fieldLabel}>
              نام
            </label>
            <input
              id="sub-name"
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="مثلاً اسپاتیفای، هاست سرور…"
              className={inputCls}
              autoFocus
            />
          </div>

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
                مبلغ
              </label>
              <input
                id="sub-amount"
                inputMode="numeric"
                value={amountText}
                onChange={(e) => {
                  setAmountText(e.target.value)
                  set('amount', parseUserNumber(e.target.value))
                }}
                onBlur={() =>
                  setAmountText(form.amount ? formatNumber(form.amount, persianDigits) : '')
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
              تاریخ تمدید بعدی
            </label>
            <DoranNlpInput
              value={dateText}
              onChange={setDateText}
              onResolve={(_, gregorian) =>
                set('nextRenewalDate', gregorian ? gregorian.toISOString() : '')
              }
              placeholder="مثلاً ۲۵ شهریور یا سه هفته دیگه"
              className="w-full"
            />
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

          <div className="flex gap-3 pt-2">
            <button
              type="submit"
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
        </form>
      </div>
    </div>
  )
}
