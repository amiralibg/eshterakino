import { useEffect, useRef, useState } from 'react'
import { CalendarDays, LayoutGrid, List, Plus, Settings2 } from 'lucide-react'
import { DoranProvider } from '@doranjs/react'
import { useSubscriptions, useSettings, type EnrichedSubscription } from './hooks/useData'
import ReminderBanner from './components/ReminderBanner'
import DashboardView from './components/DashboardView'
import ListView from './components/ListView'
import CalendarView from './components/CalendarView'
import SubscriptionForm from './components/SubscriptionForm'
import SettingsSheet from './components/SettingsSheet'
import SharePage from './components/SharePage'
import AdminPage from './components/admin/AdminPage'
import { initAnalytics, track } from './lib/analytics'
import { syncLiveRates } from './lib/rates'
import { syncNow } from './lib/sync'
import { DEFAULT_SETTINGS, type Subscription } from './lib/types'

type View = 'dashboard' | 'list' | 'calendar'

const shareMatch = window.location.pathname.match(/^\/s\/([A-Za-z0-9_-]+)$/)
const isAdmin = window.location.pathname === '/admin'

const TABS: { id: View; label: string; icon: typeof LayoutGrid }[] = [
  { id: 'dashboard', label: 'داشبورد', icon: LayoutGrid },
  { id: 'list', label: 'فهرست', icon: List },
  { id: 'calendar', label: 'تقویم', icon: CalendarDays },
]

export default function App() {
  const [view, setView] = useState<View>('dashboard')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Subscription | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const subs = useSubscriptions()
  const loadedSettings = useSettings()
  const settings = loadedSettings ?? DEFAULT_SETTINGS

  // one visit event per load, with the shape of the library this person already has
  const openedRef = useRef(false)
  useEffect(() => {
    if (openedRef.current || isAdmin || subs === undefined || !loadedSettings) return
    openedRef.current = true
    initAnalytics({
      subs: subs.length,
      synced: Boolean(loadedSettings.deviceToken),
      telegram: Boolean(loadedSettings.telegramChatId),
    })
  }, [subs, loadedSettings])

  // pull live USD/EUR rates once per session unless the user set rates by hand
  const syncedRatesRef = useRef(false)
  useEffect(() => {
    if (syncedRatesRef.current || !loadedSettings || loadedSettings.manualRates) return
    syncedRatesRef.current = true
    void syncLiveRates(loadedSettings)
  }, [loadedSettings])

  // cross-device sync: on load, after every local change (debounced), and every 5 minutes.
  // signature guard prevents sync → re-render → sync loops when nothing actually changed
  const lastSyncedSig = useRef<string | null>(null)
  useEffect(() => {
    if (!loadedSettings?.deviceToken) return
    const sig =
      subs === undefined ? 'loading' : JSON.stringify(subs.map((s) => [s.uid, s.updatedAt]))
    if (sig === lastSyncedSig.current) return
    const t = setTimeout(() => {
      void syncNow(loadedSettings).then((ok) => {
        if (ok === 'ok') lastSyncedSig.current = sig
      })
    }, 1200)
    return () => clearTimeout(t)
  }, [loadedSettings, subs])

  // periodic pull so remote changes from other devices arrive
  useEffect(() => {
    if (!loadedSettings?.deviceToken) return
    const iv = setInterval(() => void syncNow(loadedSettings), 60_000)
    return () => clearInterval(iv)
  }, [loadedSettings])

  const openAdd = () => {
    setEditing(null)
    setFormOpen(true)
    track('sub_form_open', { mode: 'add' })
  }
  const openEdit = (sub: EnrichedSubscription) => {
    setEditing(sub)
    setFormOpen(true)
    track('sub_form_open', { mode: 'edit' })
  }
  const changeView = (next: View) => {
    setView(next)
    track('view_change', { view: next })
  }

  if (isAdmin) return <AdminPage />
  if (shareMatch) return <SharePage shareId={shareMatch[1]} />

  return (
    <DoranProvider locale="fa-IR">
      <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-4 pb-40 pt-6 sm:pb-28 sm:pt-10">
        <header className="mb-8 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="grid size-10 place-items-center rounded-[var(--radius-control)] bg-accent"
            >
              <svg viewBox="0 0 64 64" className="size-7">
                <rect width="64" height="64" rx="14" fill="none" />
                <rect x="23" y="12" width="4" height="9" rx="2" fill="#241703" />
                <rect x="37" y="12" width="4" height="9" rx="2" fill="#241703" />
                <rect x="15" y="17" width="34" height="32" rx="7" fill="#241703" />
                <rect x="15" y="26" width="34" height="6" fill="#241703" />
                <rect x="20" y="24" width="24" height="3" rx="1.5" fill="#E8A33D" />
                <circle cx="32" cy="39" r="5.5" fill="#E8A33D" />
              </svg>
            </span>
            <div>
              <h1 className="text-lg font-extrabold leading-tight">اشتراکینو</h1>
              <p className="text-xs text-ink-38">هیچ تمدیدی دیگه غافلگیرت نمی‌کنه</p>
            </div>
          </div>
          <button
            onClick={() => {
              setSettingsOpen(true)
              track('settings_open')
            }}
            aria-label="تنظیمات"
            className="cursor-pointer rounded-full border border-line p-2.5 text-ink-60 transition-colors hover:border-line-strong hover:text-ink"
          >
            <Settings2 className="size-5" />
          </button>
        </header>

        <main className="flex-1">
          {subs === undefined ? (
            <div className="space-y-3" aria-busy="true" aria-label="در حال بارگذاری">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-20 animate-pulse rounded-[var(--radius-card)] bg-surface" />
              ))}
            </div>
          ) : (
            <>
              {view === 'dashboard' && (
                <>
                  <ReminderBanner subs={subs} />
                  <DashboardView
                    subs={subs}
                    rates={settings}
                    persianDigits={settings.persianDigits}
                  />
                </>
              )}
              {view === 'list' && (
                <ListView subs={subs} persianDigits={settings.persianDigits} onEdit={openEdit} />
              )}
              {view === 'calendar' && (
                <CalendarView subs={subs} persianDigits={settings.persianDigits} />
              )}
            </>
          )}
        </main>

        <nav
          aria-label="بخش‌ها"
          className="fixed inset-x-0 bottom-4 z-40 mx-auto w-fit rounded-full border border-line bg-overlay/90 p-1.5 backdrop-blur-md"
        >
          <div className="flex gap-1">
            {TABS.map((t) => {
              const Icon = t.icon
              const activeTab = view === t.id
              return (
                <button
                  key={t.id}
                  onClick={() => changeView(t.id)}
                  aria-label={t.label}
                  aria-current={activeTab ? 'page' : undefined}
                  className={`flex cursor-pointer items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium transition-colors ${
                    activeTab
                      ? 'bg-accent font-bold text-on-accent'
                      : 'text-ink-60 hover:bg-raised hover:text-ink'
                  }`}
                >
                  <Icon className="size-4" aria-hidden />
                  <span className="max-sm:hidden">{t.label}</span>
                </button>
              )
            })}
          </div>
        </nav>

        <button
          onClick={openAdd}
          aria-label="افزودن اشتراک"
          className="fixed bottom-24 z-40 cursor-pointer rounded-full bg-accent p-4 text-on-accent shadow-[0_8px_24px_rgb(0_0_0/0.45)] transition-transform hover:scale-105 active:scale-95 right-[max(1rem,calc(50vw-20rem))]"
        >
          <Plus className="size-6" strokeWidth={2.5} />
        </button>

        <SubscriptionForm
          open={formOpen}
          editing={editing}
          persianDigits={settings.persianDigits}
          onClose={() => setFormOpen(false)}
        />
        <SettingsSheet
          open={settingsOpen}
          settings={settings}
          onClose={() => setSettingsOpen(false)}
        />
      </div>
    </DoranProvider>
  )
}
