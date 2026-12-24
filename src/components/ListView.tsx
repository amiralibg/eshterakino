import { useState } from 'react'
import { Pencil, Search, Trash2 } from 'lucide-react'
import type { EnrichedSubscription } from '../hooks/useData'
import { deleteSubscription } from '../lib/db'
import { track } from '../lib/analytics'
import { countdownText } from '../lib/renewal'
import { formatMoney } from '../lib/format'
import { CATEGORY_LABELS, CURRENCY_LABELS, STATUS_LABELS } from '../lib/types'
import { getService } from '../lib/services'
import { card, inputCls, Segmented, ServiceAvatar, toast } from './ui'

interface Props {
  subs: EnrichedSubscription[]
  persianDigits: boolean
  onEdit: (sub: EnrichedSubscription) => void
}

export default function ListView({ subs, persianDigits: fa, onEdit }: Props) {
  const [confirm, setConfirm] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const matches = subs.filter(
    (s) =>
      (filter === 'all' || s.status === filter) &&
      [s.name, CATEGORY_LABELS[s.category], ...(getService(s.service)?.aliases ?? [])]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  return (
    <div className="fade-in">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:justify-between">
        <div className="relative sm:w-2/5">
          <Search size={17} className="absolute end-4 top-4 text-ink-60" />
          <input
            type="search"
            className={inputCls + ' pe-11'}
            aria-label="جستجو"
            placeholder="جستجوی نام یا دسته…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Segmented
          value={filter}
          onChange={setFilter}
          label="وضعیت"
          options={[
            { value: 'all', label: 'همه' },
            ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
          ]}
        />
      </div>
      <ul key={filter} className={card + ' swap-in divide-y divide-line'}>
        {!matches.length && (
          <li className="p-10 text-center text-sm text-ink-60">
            {subs.length ? 'اشتراکی با این مشخصات پیدا نشد.' : 'برای شروع، اشتراک جدید اضافه کن.'}
          </li>
        )}
        {matches.map((s) => (
          <li key={s.uid} className="flex flex-wrap items-center gap-2 p-4 sm:px-6">
            <button
              onClick={() => onEdit(s)}
              aria-label={'ویرایش ' + s.name}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-start text-sm hover:text-accent"
            >
              <ServiceAvatar sub={s} dim={s.status !== 'active'} />
              <span className="min-w-0 flex-1">
                <b className="block truncate">{s.name}</b>
                <span className="text-xs text-ink-60">{CATEGORY_LABELS[s.category]}</span>
              </span>
              <span className="hidden w-1/4 text-ink-60 sm:block">
                {s.status === 'active' &&
                  s.renewal.format('D MMMM YYYY', { digits: fa ? 'persian' : 'latin' })}
              </span>
              <span className="text-end sm:w-1/4">
                {formatMoney(s.amount, fa)} {CURRENCY_LABELS[s.currency]}
                <span className="block text-xs text-ink-60">
                  {s.status === 'active' ? countdownText(s.daysLeft, fa) : STATUS_LABELS[s.status]}
                </span>
              </span>
              <Pencil size={16} className="ms-4 hidden text-ink-60 sm:block" />
            </button>
            <button
              aria-label={'حذف ' + s.name}
              onClick={() => setConfirm(s.uid)}
              className="cursor-pointer p-2 text-ink-60 hover:text-danger"
            >
              <Trash2 size={17} />
            </button>
            {s.notes && <p className="w-full wrap-anywhere ps-14 text-xs text-ink-60">{s.notes}</p>}
            {confirm === s.uid && (
              <div className="swap-in flex w-full items-center gap-4 text-sm">
                <button
                  className="cursor-pointer rounded-lg bg-danger-dim p-2 text-danger"
                  onClick={async () => {
                    await deleteSubscription(s)
                    track('sub_delete', { category: s.category, status: s.status })
                    setConfirm('')
                    toast('اشتراک حذف شد')
                  }}
                >
                  تأیید حذف
                </button>
                <button className="cursor-pointer" onClick={() => setConfirm('')}>
                  انصراف
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
