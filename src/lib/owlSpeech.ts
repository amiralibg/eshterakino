import { DoranDate } from '@doranjs/core'
import { festivalOn } from './sky'

const SMALL_TALK = [
  'از این بالا همه تمدیدهات رو می‌بینم.',
  'اسمم ماهوله. ماهش اون بالاست، جغدش منم.',
  'آخ! قلقلکم اومد.',
  'یه چشمم به ساعته، یه چشمم به تو.',
  'اگه پنج بار پشت هم رو لوگو بزنی، پرواز می‌کنم.',
  'هوهو!',
]

/** What the owl says when it has nothing to report. Real dates and hours first. */
export function computeSpeech(taps: number, now = DoranDate.now(), hour = new Date().getHours()): string {
  if (taps <= 1) {
    const festival = festivalOn(now)
    if (festival === 'yalda') return 'یلدات مبارک! امشب یه دقیقه بیشتر بیدارم.'
    if (festival === 'nowruz') return 'عیدت مبارک!'
    if (hour < 5) return 'تو هم شب‌بیداری؟'
  }
  return SMALL_TALK[Math.max(0, taps - 1) % SMALL_TALK.length]
}
