import { DoranDate } from '@doranjs/core'
import {
  CATEGORY_LABELS,
  CURRENCY_LABELS,
  CYCLE_LABELS,
  STATUS_LABELS,
  type BillingCycle,
  type Category,
  type Currency,
  type PaymentRecord,
  type Settings,
  type Status,
  type Subscription,
} from './types.ts'
import { chargeInToman, parseISO, type Rates } from './renewal.ts'

export const EXPORT_SCHEMA_VERSION = 2

export interface SafePreferencesExport {
  accent?: Settings['accent']
  persianDigits?: boolean
  usdRate?: number
  eurRate?: number
  manualRates?: boolean
  monthlyBudgetToman?: number
  budgetStartDay?: number
}

export interface EshterakinoExport {
  app: 'eshterakino'
  schemaVersion: number
  exportedAt: string
  subscriptions: Omit<Subscription, 'id'>[]
  payments: Omit<PaymentRecord, 'id'>[]
  preferences: SafePreferencesExport
}

const VALID_CATEGORIES = new Set<Category>(['streaming', 'hosting', 'software', 'fitness', 'other'])
const VALID_CURRENCIES = new Set<Currency>(['IRT', 'USD', 'EUR'])
const VALID_CYCLES = new Set<BillingCycle>(['monthly', 'yearly', 'weekly', 'custom'])
const VALID_STATUSES = new Set<Status>(['active', 'paused', 'cancelled'])

/** Build a clean, credential-free versioned JSON export. Never includes deviceToken, syncKey, telegram ids, or share links. */
export function buildJsonExport(
  subs: Subscription[],
  payments: PaymentRecord[],
  settings: Settings,
): EshterakinoExport {
  return {
    app: 'eshterakino',
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    subscriptions: subs
      .filter((s) => !s.deleted)
      .map((s) => ({
        uid: s.uid,
        updatedAt: s.updatedAt,
        name: s.name,
        ...(s.service ? { service: s.service } : {}),
        ...(s.icon ? { icon: s.icon } : {}),
        category: s.category,
        amount: s.amount,
        currency: s.currency,
        billingCycle: s.billingCycle,
        ...(s.customDays ? { customDays: s.customDays } : {}),
        nextRenewalDate: s.nextRenewalDate,
        reminderDaysBefore: s.reminderDaysBefore,
        status: s.status,
        ...(s.notes ? { notes: s.notes } : {}),
        ...(s.trial ? { trial: s.trial } : {}),
      })),
    payments: payments
      .filter((p) => !p.deleted)
      .map((p) => ({
        uid: p.uid,
        idempotencyKey: p.idempotencyKey,
        subscriptionUid: p.subscriptionUid,
        subscriptionName: p.subscriptionName,
        scheduledDate: p.scheduledDate,
        paidAt: p.paidAt,
        previousRenewalDate: p.previousRenewalDate,
        nextRenewalDate: p.nextRenewalDate,
        amount: p.amount,
        currency: p.currency,
        ...(p.conversionRate != null ? { conversionRate: p.conversionRate } : {}),
        ...(p.tomanAmount != null ? { tomanAmount: p.tomanAmount } : {}),
        updatedAt: p.updatedAt,
      })),
    preferences: {
      accent: settings.accent,
      persianDigits: settings.persianDigits,
      usdRate: settings.usdRate,
      eurRate: settings.eurRate,
      manualRates: settings.manualRates,
      ...(settings.monthlyBudgetToman ? { monthlyBudgetToman: settings.monthlyBudgetToman } : {}),
      ...(settings.budgetStartDay ? { budgetStartDay: settings.budgetStartDay } : {}),
    },
  }
}

export interface ImportPreview {
  ok: boolean
  error?: string
  schemaVersion?: number
  exportedAt?: string
  newSubs: Omit<Subscription, 'id'>[]
  updatedSubs: Omit<Subscription, 'id'>[]
  duplicateSubs: Omit<Subscription, 'id'>[]
  skippedInvalidSubs: number
  newPayments: Omit<PaymentRecord, 'id'>[]
  duplicatePayments: number
  preferences?: SafePreferencesExport
}

function fingerprint(s: Pick<Subscription, 'name' | 'amount' | 'currency' | 'billingCycle'>): string {
  return `${s.name.trim().toLowerCase()}|${s.amount}|${s.currency}|${s.billingCycle}`
}

function sanitizeTrial(raw: unknown): Subscription['trial'] {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  if (typeof r.endsAt !== 'string' || !Number.isFinite(Date.parse(r.endsAt))) return undefined
  const { firstPaidAmount: paid, cancelRemindDays: days } = r
  return {
    endsAt: r.endsAt,
    ...(typeof paid === 'number' && Number.isFinite(paid) && paid > 0 ? { firstPaidAmount: paid } : {}),
    ...(typeof days === 'number' && Number.isInteger(days) && days >= 0 ? { cancelRemindDays: Math.min(90, days) } : {}),
  }
}

function sanitizeSub(raw: unknown): Omit<Subscription, 'id'> | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const name = typeof r.name === 'string' ? r.name.trim() : ''
  const amount = typeof r.amount === 'number' && Number.isFinite(r.amount) && r.amount > 0 ? r.amount : 0
  const nextRenewalDate =
    typeof r.nextRenewalDate === 'string' && Number.isFinite(Date.parse(r.nextRenewalDate))
      ? r.nextRenewalDate
      : ''
  if (!name || !amount || !nextRenewalDate) return null

  const category = VALID_CATEGORIES.has(r.category as Category) ? (r.category as Category) : 'other'
  const currency = VALID_CURRENCIES.has(r.currency as Currency) ? (r.currency as Currency) : 'IRT'
  const billingCycle = VALID_CYCLES.has(r.billingCycle as BillingCycle)
    ? (r.billingCycle as BillingCycle)
    : 'monthly'
  const status = VALID_STATUSES.has(r.status as Status) ? (r.status as Status) : 'active'
  const customDays =
    billingCycle === 'custom' && typeof r.customDays === 'number' && Number.isInteger(r.customDays) && r.customDays > 0
      ? r.customDays
      : undefined
  const reminderDaysBefore =
    typeof r.reminderDaysBefore === 'number' && Number.isFinite(r.reminderDaysBefore) && r.reminderDaysBefore >= 0
      ? Math.min(90, Math.floor(r.reminderDaysBefore))
      : 3
  const trial = sanitizeTrial(r.trial)

  return {
    uid: typeof r.uid === 'string' && r.uid.trim() ? r.uid.trim() : crypto.randomUUID(),
    updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : Date.now(),
    name,
    ...(typeof r.service === 'string' ? { service: r.service } : {}),
    ...(typeof r.icon === 'string' ? { icon: r.icon as Subscription['icon'] } : {}),
    category,
    amount,
    currency,
    billingCycle,
    ...(customDays ? { customDays } : {}),
    nextRenewalDate,
    reminderDaysBefore,
    status,
    ...(typeof r.notes === 'string' && r.notes.trim() ? { notes: r.notes.trim() } : {}),
    ...(trial ? { trial } : {}),
  }
}

function sanitizePayment(raw: unknown): Omit<PaymentRecord, 'id'> | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (
    typeof r.subscriptionUid !== 'string' ||
    typeof r.scheduledDate !== 'string' ||
    !Number.isFinite(Date.parse(r.scheduledDate)) ||
    typeof r.paidAt !== 'string' ||
    !Number.isFinite(Date.parse(r.paidAt)) ||
    typeof r.amount !== 'number' ||
    !Number.isFinite(r.amount) ||
    r.amount <= 0
  ) {
    return null
  }
  const currency = VALID_CURRENCIES.has(r.currency as Currency) ? (r.currency as Currency) : 'IRT'
  const scheduledDay = parseISO(r.scheduledDate)
  const fallbackKey = `${r.subscriptionUid}:${String(scheduledDay.year).padStart(4, '0')}-${String(scheduledDay.month).padStart(2, '0')}-${String(scheduledDay.day).padStart(2, '0')}`
  return {
    uid: typeof r.uid === 'string' && r.uid.trim() ? r.uid.trim() : crypto.randomUUID(),
    idempotencyKey:
      typeof r.idempotencyKey === 'string' && r.idempotencyKey.trim()
        ? r.idempotencyKey.trim()
        : fallbackKey,
    subscriptionUid: r.subscriptionUid,
    subscriptionName: typeof r.subscriptionName === 'string' ? r.subscriptionName.trim() : 'اشتراک',
    scheduledDate: r.scheduledDate,
    paidAt: r.paidAt,
    previousRenewalDate:
      typeof r.previousRenewalDate === 'string' ? r.previousRenewalDate : r.scheduledDate,
    nextRenewalDate: typeof r.nextRenewalDate === 'string' ? r.nextRenewalDate : r.scheduledDate,
    amount: r.amount,
    currency,
    ...(typeof r.conversionRate === 'number' && Number.isFinite(r.conversionRate)
      ? { conversionRate: r.conversionRate }
      : {}),
    ...(typeof r.tomanAmount === 'number' && Number.isFinite(r.tomanAmount)
      ? { tomanAmount: r.tomanAmount }
      : {}),
    updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : Date.now(),
  }
}

/** Validate a JSON export file and compute an import preview with duplicate detection. */
export function previewJsonImport(
  jsonText: string,
  existingSubs: Subscription[],
  existingPayments: PaymentRecord[],
): ImportPreview {
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    return {
      ok: false,
      error: 'فایل انتخاب‌شده JSON معتبر نیست.',
      newSubs: [],
      updatedSubs: [],
      duplicateSubs: [],
      skippedInvalidSubs: 0,
      newPayments: [],
      duplicatePayments: 0,
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      ok: false,
      error: 'ساختار فایل پشتیبان قابل خواندن نیست.',
      newSubs: [],
      updatedSubs: [],
      duplicateSubs: [],
      skippedInvalidSubs: 0,
      newPayments: [],
      duplicatePayments: 0,
    }
  }

  const doc = parsed as Record<string, unknown>
  if (!Array.isArray(doc.subscriptions)) {
    return {
      ok: false,
      error: 'فهرست اشتراک‌ها در فایل پیدا نشد.',
      newSubs: [],
      updatedSubs: [],
      duplicateSubs: [],
      skippedInvalidSubs: 0,
      newPayments: [],
      duplicatePayments: 0,
    }
  }

  const activeExisting = existingSubs.filter((s) => !s.deleted)
  const existingByUid = new Map(activeExisting.map((s) => [s.uid, s]))
  const existingByFp = new Set(activeExisting.map(fingerprint))
  const seenImportUids = new Set<string>()

  const newSubs: Omit<Subscription, 'id'>[] = []
  const updatedSubs: Omit<Subscription, 'id'>[] = []
  const duplicateSubs: Omit<Subscription, 'id'>[] = []
  let skippedInvalidSubs = 0

  for (const item of doc.subscriptions) {
    const clean = sanitizeSub(item)
    if (!clean) {
      skippedInvalidSubs++
      continue
    }
    if (seenImportUids.has(clean.uid)) {
      duplicateSubs.push(clean)
      continue
    }
    seenImportUids.add(clean.uid)

    const match = existingByUid.get(clean.uid)
    if (match) {
      if (clean.updatedAt > match.updatedAt) updatedSubs.push(clean)
      else duplicateSubs.push(clean)
    } else if (existingByFp.has(fingerprint(clean))) {
      duplicateSubs.push(clean)
    } else {
      newSubs.push(clean)
    }
  }

  const existingPayUids = new Set(existingPayments.filter((p) => !p.deleted).map((p) => p.uid))
  const existingPayKeys = new Set(
    existingPayments.filter((p) => !p.deleted).map((p) => p.idempotencyKey),
  )
  const newPayments: Omit<PaymentRecord, 'id'>[] = []
  let duplicatePayments = 0

  if (Array.isArray(doc.payments)) {
    for (const rawP of doc.payments) {
      const cleanP = sanitizePayment(rawP)
      if (!cleanP) continue
      if (existingPayUids.has(cleanP.uid) || existingPayKeys.has(cleanP.idempotencyKey)) {
        duplicatePayments++
      } else {
        existingPayUids.add(cleanP.uid)
        existingPayKeys.add(cleanP.idempotencyKey)
        newPayments.push(cleanP)
      }
    }
  }

  const safePrefs = sanitizePreferences(doc.preferences)

  return {
    ok: true,
    schemaVersion: typeof doc.schemaVersion === 'number' ? doc.schemaVersion : 1,
    exportedAt: typeof doc.exportedAt === 'string' ? doc.exportedAt : undefined,
    newSubs,
    updatedSubs,
    duplicateSubs,
    skippedInvalidSubs,
    newPayments,
    duplicatePayments,
    preferences: safePrefs,
  }
}

const VALID_ACCENTS = new Set<NonNullable<Settings['accent']>>(['mint', 'blue', 'violet', 'amber'])

function sanitizePreferences(raw: unknown): SafePreferencesExport | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const out: SafePreferencesExport = {}
  if (typeof r.accent === 'string' && VALID_ACCENTS.has(r.accent as NonNullable<Settings['accent']>)) {
    out.accent = r.accent as Settings['accent']
  }
  if (typeof r.persianDigits === 'boolean') out.persianDigits = r.persianDigits
  if (typeof r.usdRate === 'number' && Number.isFinite(r.usdRate) && r.usdRate > 0) out.usdRate = r.usdRate
  if (typeof r.eurRate === 'number' && Number.isFinite(r.eurRate) && r.eurRate > 0) out.eurRate = r.eurRate
  if (typeof r.manualRates === 'boolean') out.manualRates = r.manualRates
  if (
    typeof r.monthlyBudgetToman === 'number' &&
    Number.isFinite(r.monthlyBudgetToman) &&
    r.monthlyBudgetToman > 0
  ) {
    out.monthlyBudgetToman = Math.round(r.monthlyBudgetToman)
  }
  if (
    typeof r.budgetStartDay === 'number' &&
    Number.isInteger(r.budgetStartDay) &&
    r.budgetStartDay >= 1 &&
    r.budgetStartDay <= 29
  ) {
    out.budgetStartDay = r.budgetStartDay
  }
  return Object.keys(out).length ? out : undefined
}

function csvCell(v: string | number | undefined | null): string {
  const s = v == null ? '' : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function buildSubscriptionsCsv(subs: Subscription[], rates: Rates): string {
  const header = [
    'نام اشتراک',
    'دسته',
    'مبلغ',
    'ارز',
    'معادل تومانی',
    'دوره پرداخت',
    'تاریخ تمدید (شمسی)',
    'وضعیت',
    'یادداشت',
  ]
  const rows = subs
    .filter((s) => !s.deleted)
    .map((s) => [
      s.name,
      CATEGORY_LABELS[s.category],
      s.amount,
      CURRENCY_LABELS[s.currency],
      Math.round(chargeInToman(s, rates)),
      s.billingCycle === 'custom' ? `هر ${s.customDays ?? 30} روز` : CYCLE_LABELS[s.billingCycle],
      parseISO(s.nextRenewalDate).format('YYYY/MM/DD', { digits: 'latin' }),
      STATUS_LABELS[s.status],
      s.notes ?? '',
    ])
  return '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n')
}

export function buildPaymentsCsv(payments: PaymentRecord[]): string {
  const header = [
    'نام اشتراک',
    'تاریخ پرداخت (شمسی)',
    'تاریخ سررسید (شمسی)',
    'مبلغ',
    'ارز',
    'نرخ تبدیل',
    'مبلغ تومانی',
  ]
  const rows = payments
    .filter((p) => !p.deleted)
    .sort((a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt))
    .map((p) => [
      p.subscriptionName,
      parseISO(p.paidAt).format('YYYY/MM/DD', { digits: 'latin' }),
      parseISO(p.scheduledDate).format('YYYY/MM/DD', { digits: 'latin' }),
      p.amount,
      CURRENCY_LABELS[p.currency],
      p.conversionRate ?? '',
      p.tomanAmount ?? (p.currency === 'IRT' ? p.amount : ''),
    ])
  return '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n')
}

export function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function todayStamp(): string {
  return DoranDate.now().format('YYYY-MM-DD', { digits: 'latin' })
}
