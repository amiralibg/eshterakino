import Brand from './components/Owl'
import { useEffect, useRef, useState } from 'react'
import { CalendarDays, LayoutGrid, List, Plus, Settings2 } from 'lucide-react'
import { DoranProvider } from '@doranjs/react'
import { useSubscriptions, useSettings, type EnrichedSubscription } from './hooks/useData'
import { DoranDate } from '@doranjs/core'
import { primaryBtn, Toaster } from './components/ui'
import type { Service } from './lib/services'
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

  useEffect(() => {
    document.documentElement.dataset.accent = settings.accent ?? 'violet'
  }, [settings.accent])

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

  const [preset, setPreset] = useState<Service>()
  const openAdd = (service?: Service) => {
    setPreset(service)
    setEditing(null)
    setFormOpen(true)
    track('sub_form_open', { mode: 'add' })
  }
  const openEdit = (sub: EnrichedSubscription) => {
    setPreset(undefined)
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
      <div className="tracker mx-auto max-w-[1140px] px-4 pb-28 sm:px-8">
        <header className="mb-6 flex items-center justify-between gap-3 border-b border-line py-5 sm:mb-7">
          <Brand/>
          <nav
            aria-label="بخش‌ها"
            className="view-tabs fixed inset-x-0 bottom-0 z-40 flex justify-evenly border-t border-line bg-surface p-2 pb-[max(.5rem,env(safe-area-inset-bottom))] md:static md:gap-2 md:border-0 md:bg-transparent md:p-0"
          >
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => changeView(id)}
                aria-current={view === id ? 'page' : undefined}
                className="flex cursor-pointer flex-col items-center gap-1 rounded-xl px-5 py-2 text-xs font-semibold text-ink-60 hover:text-ink aria-[current=page]:text-accent md:flex-row md:gap-2 md:py-3 md:text-sm"
              >
                <Icon size={18} />
                {label}
              </button>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <button
              aria-label="تنظیمات"
              onClick={() => {
                setSettingsOpen(true)
                track('settings_open')
              }}
              className="cursor-pointer rounded-xl p-2.5 text-ink-80 hover:bg-raised"
            >
              <Settings2 size={20} />
            </button>
            <button
              className={primaryBtn + ' max-sm:px-3'}
              onClick={() => openAdd()}
              aria-label="افزودن اشتراک"
            >
              <Plus size={18} />
              <span className="whitespace-nowrap">افزودن<span className="max-sm:hidden"> اشتراک</span></span>
            </button>
          </div>
        </header>
        <div className="mb-5 flex items-center justify-between">
          <h2 key={view} className="fade-in text-xl font-extrabold sm:text-2xl">
            {view === 'dashboard'
              ? 'نمای کلی'
              : view === 'list'
                ? 'اشتراک‌های من'
                : 'تقویم تمدیدها'}
          </h2>
          <span className="text-xs text-ink-60 sm:text-sm">
            {DoranDate.now().format('dddd، D MMMM YYYY', {
              digits: settings.persianDigits ? 'persian' : 'latin',
            })}
          </span>
        </div>
        <main className="flex-1">
          {subs === undefined ? (
            <div className="space-y-3" aria-busy="true" aria-label="در حال بارگذاری">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-20 animate-pulse rounded-[var(--radius-card)] bg-surface"
                />
              ))}
            </div>
          ) : (
            <>
              {view === 'dashboard' && (
                <DashboardView
                  onEdit={openEdit}
                  onAdd={openAdd}
                  onList={() => changeView('list')}
                  subs={subs}
                  rates={settings}
                  persianDigits={settings.persianDigits}
                />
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

        <Toaster />
        {formOpen && (
          <SubscriptionForm
            preset={preset}
            editing={editing}
            persianDigits={settings.persianDigits}
            onClose={() => setFormOpen(false)}
          />
        )}
        <SettingsSheet
          open={settingsOpen}
          settings={settings}
          onClose={() => setSettingsOpen(false)}
        />
      </div>
    </DoranProvider>
  )
}
