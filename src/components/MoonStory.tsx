import { useEffect, useRef, useState } from 'react'
import { DoranDate } from '@doranjs/core'
import { Check } from 'lucide-react'
import { countdownText } from '../lib/renewal'
import { Moon, Stars } from './Sky'

const START = 14
/** The story ends when the reminder arrives, not on the due date. */
const END = 3

const STEPS = [
  {
    title: 'یه بار بنویسش',
    text: 'اسم سرویس، مبلغ و تاریخ تمدید. تاریخ رو هم لازم نیست حساب کنی. بنویس «دو هفته دیگه»، خودم پیداش می‌کنم.',
  },
  {
    title: 'ماه رو نگاه کن',
    text: 'هرچی به تمدید نزدیک‌تر بشی، ماه کامل‌تر می‌شه. با یه نگاه می‌فهمی چقدر وقت داری.',
  },
  {
    title: 'جغد خبرت می‌کنه',
    text: 'چند روز مونده به تمدید، اسم و مبلغش توی تلگرام برات میاد. اگه نخواستی تمدید کنی، هنوز وقت داری.',
  },
]

/** Three steps beside one moon. Scrolling is the only clock: it runs the fortnight down to today. */
export default function MoonStory({ persianDigits }: { persianDigits: boolean }) {
  const root = useRef<HTMLElement>(null)
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    let frame = 0
    const read = () => {
      frame = 0
      const box = root.current?.getBoundingClientRect()
      if (!box) return
      const travel = box.height - innerHeight
      const p = Math.min(1, Math.max(0, -box.top / Math.max(1, travel)))
      setProgress(Math.round(p * 200) / 200)
    }
    const onScroll = () => { frame ||= requestAnimationFrame(read) }
    read()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  const digits = persianDigits ? 'persian' : 'latin'
  // Hold at two weeks through the first step and at three days once the message is in.
  const run = Math.min(1, Math.max(0, (progress - 0.2) / 0.46))
  const daysLeft = Math.round(START - (START - END) * run)
  const step = progress < 0.3 ? 0 : progress < 0.68 ? 1 : 2
  const due = DoranDate.now().addDays(START).format('dddd، D MMMM', { digits })
  const reminderDate = DoranDate.now().addDays(START).format('D MMMM', { digits })

  return (
    <section ref={root} id="how" className="story" aria-labelledby="story-title">
      <h2 id="story-title" className="sr-only">ماهول چطور کار می‌کنه</h2>
      <div className="story-stage" data-step={step} aria-hidden>
        <Stars count={34} seed={31} />
        <div className="story-moon">
          <Moon fullness={0.08 + 0.82 * run} />
        </div>
        <p className="story-count">{countdownText(daysLeft, persianDigits)}</p>
        <div className="story-card story-note">
          <span className="story-field">دو هفته دیگه</span>
          <span className="flex items-center gap-2 text-xs"><Check size={14} className="text-accent" />{due}</span>
        </div>
        <div className="story-card story-message">
          <b>🦉 تمدید «ChatGPT Plus»</b>
          <span>۳ روز دیگر، {reminderDate} · ۲۰ دلار</span>
          <i>مدیریت اشتراک‌ها</i>
        </div>
      </div>
      <ol className="story-steps">
        {STEPS.map(({ title, text }, i) => (
          <li key={title} className={i === step ? 'is-current' : undefined}>
            <h3>{title}</h3>
            <p>{text}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
