export type Category = 'streaming' | 'hosting' | 'software' | 'fitness' | 'other'
export type Currency = 'IRT' | 'USD' | 'EUR'
export type BillingCycle = 'monthly' | 'yearly' | 'weekly' | 'custom'
export type Status = 'active' | 'paused' | 'cancelled'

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
}

const DEFAULT_SYNC_SERVER = import.meta.env.VITE_SYNC_URL ?? 'http://localhost:8000'

export const DEFAULT_SETTINGS: Settings = {
  key: 'app',
  persianDigits: true,
  usdRate: 110_000,
  eurRate: 120_000,
  manualRates: false,
  syncServer: DEFAULT_SYNC_SERVER,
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
