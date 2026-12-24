import type { SubscriptionIcon } from './subscriptionIcons'
import type { BillingCycle, Category, Currency } from './types'

/**
 * Known services for one-tap adding and recognisable avatars. Brand tints are
 * decorative only: they colour the avatar tile, never a button or a link.
 */
export interface Service {
  id: string
  name: string
  defaultIcon: SubscriptionIcon
  /** brand hue, already toned for the dark canvas */
  tint: string
  category: Category
  currency: Currency
  cycle: BillingCycle
  /** typical price, prefilled but always editable */
  amount?: number
  /** extra words that should match a search ("netflix", "نت فلیکس") */
  aliases?: string[]
}

export const SERVICES: Service[] = [
  { id: 'netflix', name: 'نتفلیکس', defaultIcon: 'film', tint: '#e5574f', category: 'streaming', currency: 'USD', cycle: 'monthly', amount: 7.99, aliases: ['netflix'] },
  { id: 'spotify', name: 'اسپاتیفای', defaultIcon: 'headphones', tint: '#3fbf6a', category: 'streaming', currency: 'USD', cycle: 'monthly', amount: 11.99, aliases: ['spotify'] },
  { id: 'youtube', name: 'یوتیوب پریمیوم', defaultIcon: 'tv', tint: '#ef5b55', category: 'streaming', currency: 'USD', cycle: 'monthly', amount: 13.99, aliases: ['youtube', 'یوتوب'] },
  { id: 'filimo', name: 'فیلیمو', defaultIcon: 'film', tint: '#f0a23a', category: 'streaming', currency: 'IRT', cycle: 'monthly', amount: 119_000, aliases: ['filimo'] },
  { id: 'namava', name: 'نماوا', defaultIcon: 'tv', tint: '#e86a8c', category: 'streaming', currency: 'IRT', cycle: 'monthly', amount: 129_000, aliases: ['namava'] },
  { id: 'apple-music', name: 'اپل موزیک', defaultIcon: 'music', tint: '#f2677c', category: 'streaming', currency: 'USD', cycle: 'monthly', amount: 10.99, aliases: ['apple music'] },
  { id: 'chatgpt', name: 'ChatGPT Plus', defaultIcon: 'bot', tint: '#5fbfa0', category: 'software', currency: 'USD', cycle: 'monthly', amount: 20, aliases: ['openai', 'چت جی پی تی'] },
  { id: 'claude', name: 'Claude Pro', defaultIcon: 'chat', tint: '#d9895f', category: 'software', currency: 'USD', cycle: 'monthly', amount: 20, aliases: ['anthropic', 'کلود'] },
  { id: 'copilot', name: 'GitHub Copilot', defaultIcon: 'code', tint: '#a9a3f0', category: 'software', currency: 'USD', cycle: 'monthly', amount: 10, aliases: ['github'] },
  { id: 'icloud', name: 'iCloud+', defaultIcon: 'cloud', tint: '#6aa8f0', category: 'software', currency: 'USD', cycle: 'monthly', amount: 2.99, aliases: ['apple', 'آیکلود'] },
  { id: 'adobe', name: 'Adobe CC', defaultIcon: 'brush', tint: '#ec5f4f', category: 'software', currency: 'USD', cycle: 'monthly', amount: 22.99, aliases: ['photoshop', 'ادوبی'] },
  { id: 'telegram', name: 'تلگرام پریمیوم', defaultIcon: 'chat', tint: '#5aaee6', category: 'software', currency: 'USD', cycle: 'monthly', amount: 4.99, aliases: ['telegram premium'] },
  { id: 'vpn', name: 'VPN', defaultIcon: 'shield', tint: '#8f9bb3', category: 'software', currency: 'IRT', cycle: 'monthly', aliases: ['فیلترشکن', 'وی پی ان'] },
  { id: 'hetzner', name: 'هتزنر', defaultIcon: 'server', tint: '#e0605a', category: 'hosting', currency: 'EUR', cycle: 'monthly', amount: 4.5, aliases: ['hetzner', 'سرور'] },
  { id: 'domain', name: 'دامنه', defaultIcon: 'globe', tint: '#b48ead', category: 'hosting', currency: 'IRT', cycle: 'yearly', aliases: ['domain', 'دامین'] },
  { id: 'internet', name: 'اینترنت خانگی', defaultIcon: 'wifi', tint: '#7fb2c9', category: 'other', currency: 'IRT', cycle: 'monthly', aliases: ['adsl', 'فیبر'] },
  { id: 'gym', name: 'باشگاه', defaultIcon: 'gym', tint: '#d97e57', category: 'fitness', currency: 'IRT', cycle: 'monthly', aliases: ['gym', 'ورزش'] },
  { id: 'digikala', name: 'دیجی‌کالا پلاس', defaultIcon: 'shopping', tint: '#e8556b', category: 'other', currency: 'IRT', cycle: 'monthly', amount: 99_000, aliases: ['digikala'] },
  { id: 'snappfood', name: 'اسنپ‌فود پرو', defaultIcon: 'food', tint: '#ec4d8b', category: 'other', currency: 'IRT', cycle: 'monthly', aliases: ['snapp', 'اسنپ'] },
]

/** presets shown first in the empty state and the form — the most common first */
export const POPULAR: string[] = ['netflix', 'spotify', 'chatgpt', 'filimo', 'youtube', 'icloud', 'hetzner', 'gym']

const byId = new Map(SERVICES.map((s) => [s.id, s]))

export function getService(id: string | undefined): Service | undefined {
  return id ? byId.get(id) : undefined
}

const norm = (s: string) => s.toLowerCase().replace(/[\s‌_-]+/g, '')

/** best-effort match from a typed name, so a hand-typed «نتفلیکس» still gets its avatar */
export function guessService(name: string): Service | undefined {
  const n = norm(name)
  if (n.length < 2) return undefined
  return SERVICES.find((s) =>
    [s.name, s.id, ...(s.aliases ?? [])].some((k) => {
      const kk = norm(k)
      return n.includes(kk) || (n.length >= 3 && kk.startsWith(n))
    }),
  )
}

/** fallback glyph: the first letter of the name, for services we don't know */
export function initialOf(name: string): string {
  const ch = [...name.trim()][0]
  return ch ? ch.toUpperCase() : '?'
}
