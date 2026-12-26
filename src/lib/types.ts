export type Category = 'streaming' | 'hosting' | 'software' | 'fitness' | 'other'
export type Currency = 'IRT' | 'USD' | 'EUR'
export type BillingCycle = 'monthly' | 'yearly' | 'weekly' | 'custom'
export type Status = 'active' | 'paused' | 'cancelled'

export interface TrialInfo {
  /** Gregorian UTC ISO string for when the free trial ends / first charge happens */
  endsAt: string
  /** Optional expected amount once paid billing begins (defaults to subscription amount) */
  firstPaidAmount?: number
  /** Optional reminder days before trial ends to cancel in time */
  cancelRemindDays?: number
}

export interface Subscription {
  id?: number
  /** sync identity — stable across devices */
  uid: string
  /** last-write-wins timestamp for sync */
  updatedAt: number
  /** tombstone for sync; purged records stay until all devices have seen the deletion */
  deleted?: boolean
  name: string
  /** id from the service catalog (src/lib/services.ts), drives the avatar */
  service?: string
  icon?: import('./subscriptionIcons').SubscriptionIcon
  category: Category
  amount: number
  currency: Currency
  billingCycle: BillingCycle
  customDays?: number
  /** Gregorian UTC ISO string, as returned by the Doran picker (`valueFormat="iso"`). */
  nextRenewalDate: string
  reminderDaysBefore: number
  status: Status
  notes?: string
  /** Optional free-trial tracking before the first paid renewal */
  trial?: TrialInfo
}

export interface PaymentRecord {
  id?: number
  /** stable sync identity */
  uid: string
  /** deterministic key `${subscriptionUid}:${jalaliOrIsoScheduledDay}` to prevent double-counting */
  idempotencyKey: string
  subscriptionUid: string
  /** snapshot of subscription name at payment time */
  subscriptionName: string
  /** scheduled renewal date (ISO UTC) that was confirmed paid */
  scheduledDate: string
  /** timestamp (ISO UTC) when the user confirmed payment */
  paidAt: string
  /** stored subscription.nextRenewalDate right before this payment (used by undo) */
  previousRenewalDate: string
  /** stored subscription.nextRenewalDate right after this payment */
  nextRenewalDate: string
  /** original charge amount & currency at payment time */
  amount: number
  currency: Currency
  /** toman per unit of currency at payment time (1 for IRT, usdRate/eurRate when available) */
  conversionRate?: number
  /** toman equivalent at payment time when conversionRate is known */
  tomanAmount?: number
  /** last-write-wins timestamp for sync */
  updatedAt: number
  /** tombstone set on undo so reversals sync cleanly across devices */
  deleted?: boolean
}

export interface Settings {
  key: 'app'
  accent?: 'mint' | 'blue' | 'violet' | 'amber'
  persianDigits: boolean
  usdRate: number
  eurRate: number
  /** true once the user edits a rate by hand; live sync then stops touching it */
  manualRates: boolean
  ratesUpdatedAt?: string
  /** base url of the sync server */
  syncServer: string
  /** space key — enter it on another device to share the list */
  syncKey?: string
  /** this device's auth token for the sync server */
  deviceToken?: string
  /** set by the server once the bot links a chat; never typed by hand any more */
  telegramChatId?: string
  telegramAvailable?: boolean
  /** server-provided bot link (from TELEGRAM_BOT_URL), overrides build-time default */
  telegramBotUrl?: string
  /** @username or first name of the linked Telegram chat, for display */
  telegramName?: string
  /** daily reminder times, "HH:MM,HH:MM" (server normalizes; default 09:00) */
  reminderTimes?: string
  /** bot sends a spend report on the 1st of each Jalali month */
  monthlyReport?: boolean
  /** bot keeps quiet until switched back on */
  remindersPaused?: boolean
  shareUrl?: string
  lastSyncAt?: string
  /** ISO timestamp of the latest successful versioned cloud backup */
  lastBackupAt?: string
  /** optional monthly spending budget in toman */
  monthlyBudgetToman?: number
  /** Jalali day-of-month (1–29) when the budget cycle starts */
  budgetStartDay?: number
  /** set at the old address once this list was sent to the new one */
  movedAt?: string
  /** true once the user has left the landing page / entered the tracker */
  onboardingDone?: boolean
  /** cached display fields for optional signed-in account (session itself is httpOnly cookie) */
  accountEmail?: string
  accountName?: string
  /** dismissed owl guide insight ids */
  dismissedInsights?: string[]
}

const DEFAULT_SYNC_SERVER =
  import.meta.env?.VITE_SYNC_URL ?? (import.meta.env?.DEV ? '' : 'http://localhost:8000')

export const DEFAULT_SETTINGS: Settings = {
  key: 'app',
  persianDigits: true,
  usdRate: 110_000,
  eurRate: 120_000,
  manualRates: false,
  syncServer: DEFAULT_SYNC_SERVER,
  budgetStartDay: 1,
}

export const CATEGORIES: Category[] = ['streaming', 'software', 'hosting', 'fitness', 'other']

export const CATEGORY_LABELS: Record<Category, string> = {
  streaming: 'استریمینگ',
  hosting: 'هاست و دامنه',
  software: 'نرم‌افزار و AI',
  fitness: 'باشگاه',
  other: 'سایر',
}

export const CATEGORY_COLORS: Record<Category, string> = {
  streaming: 'var(--color-cat-streaming)',
  hosting: 'var(--color-cat-hosting)',
  software: 'var(--color-cat-software)',
  fitness: 'var(--color-cat-fitness)',
  other: 'var(--color-cat-other)',
}

export const CURRENCY_LABELS: Record<Currency, string> = {
  IRT: 'تومان',
  USD: 'دلار',
  EUR: 'یورو',
}

export const CYCLE_LABELS: Record<BillingCycle, string> = {
  monthly: 'ماهانه',
  yearly: 'سالانه',
  weekly: 'هفتگی',
  custom: 'سفارشی',
}

export const STATUS_LABELS: Record<Status, string> = {
  active: 'فعال',
  paused: 'مکث‌شده',
  cancelled: 'لغوشده',
}
