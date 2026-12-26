import Brand from './components/Owl'
import NightSky from './components/NightSky'
import OwlFlight from './components/OwlFlight'
import { countdownText } from './lib/renewal'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  CalendarDays,
  Cloud,
  History,
  LayoutGrid,
  List,
  Plus,
  Settings2,
  Send,
  ArrowUpLeft,
  UserRound,
} from 'lucide-react'
import { DoranProvider } from '@doranjs/react'
import {
  useAllPayments,
  useAllSubscriptions,
  usePayments,
  useSettings,
  useSubscriptions,
  type EnrichedSubscription,
} from './hooks/useData'
import { DoranDate } from '@doranjs/core'
import { primaryBtn, toast, Toaster } from './components/ui'
import type { Service } from './lib/services'
import DashboardView from './components/DashboardView'
import ListView from './components/ListView'
import CalendarView from './components/CalendarView'
import PaymentsView from './components/PaymentsView'
import SubscriptionForm from './components/SubscriptionForm'
import SettingsSheet from './components/SettingsSheet'
import AccountModal from './components/AccountModal'
import { initAnalytics, track } from './lib/analytics'
import { getAuthMe } from './lib/auth'
import { db } from './lib/db'
import { syncLiveRates } from './lib/rates'
import { syncNow } from './lib/sync'
import { DEFAULT_SETTINGS, type Subscription } from './lib/types'
import { arriveAtOldAddress, incoming, isNewAddress, isOldAddress, putOffMove, type Incoming } from './lib/move'
import MoveOut, { MoveBanner } from './components/MoveOut'

const TelegramSetup = lazy(() => import('./components/TelegramSetup'))
const MoveIn = lazy(() => import('./components/MoveIn'))
const LandingPage = lazy(() => import('./components/LandingPage'))
const SharePage = lazy(() => import('./components/SharePage'))
const AdminPage = lazy(() => import('./components/admin/AdminPage'))

type View = 'dashboard' | 'list' | 'calendar' | 'payments'

const shareMatch = window.location.pathname.match(/^\/s\/([A-Za-z0-9_-]+)$/)
const isAdmin = window.location.pathname === '/admin'
const forceWelcomePath = window.location.pathname === '/welcome'
const forceAppPath = window.location.pathname === '/app'
const initialAuthParam = new URLSearchParams(window.location.search).get('auth')

const TABS: { id: View; label: string; icon: typeof LayoutGrid }[] = [
  { id: 'dashboard', label: 'داشبورد', icon: LayoutGrid },
  { id: 'list', label: 'فهرست', icon: List },
  { id: 'calendar', label: 'تقویم', icon: CalendarDays },
  { id: 'payments', label: 'پرداخت‌ها', icon: History },
]

export default function App() {
  const [view, setView] = useState<View>('dashboard')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Subscription | null>(null)
  const [settingsSection, setSettingsSection] = useState<'حساب' | 'هزینه‌ها' | null>(null)
  const [telegramOpen, setTelegramOpen] = useState(false)
  const [authOpen, setAuthOpen] = useState(() => initialAuthParam === 'google_ok')
  const [authStartPreview, setAuthStartPreview] = useState(() => initialAuthParam === 'google_ok')
  const [showLandingOverride, setShowLandingOverride] = useState<boolean | null>(() =>
    initialAuthParam === 'google_ok'
      ? false
      : forceWelcomePath || incoming
        ? true
        : forceAppPath
          ? false
          : null,
  )

  const subs = useSubscriptions()
  const allSubs = useAllSubscriptions()
  const payments = usePayments()
  const allPayments = useAllPayments()
  const loadedSettings = useSettings()
  const settings = loadedSettings ?? DEFAULT_SETTINGS

  useEffect(() => {
    document.documentElement.dataset.accent = settings.accent ?? 'violet'
  }, [settings.accent])

  // At the old address, people without a list go straight to the new one. The rest are asked once a visit.
  const [arrived, setArrived] = useState(!isOldAddress || isAdmin)
  const [moveOut, setMoveOut] = useState(false)
  const [moveIn, setMoveIn] = useState<Incoming | 'ask' | null>(incoming ?? null)
  useEffect(() => {
    if (!isOldAddress || isAdmin) return
    void arriveAtOldAddress(Boolean(shareMatch)).then((next) => {
      if (next === 'leave') return
      setMoveOut(next === 'ask')
      setArrived(true)
    })
  }, [])

  // Strip ?auth= callback query param after boot
  const oauthHandledRef = useRef(false)
  useEffect(() => {
    if (oauthHandledRef.current || !initialAuthParam) return
    oauthHandledRef.current = true
    const params = new URLSearchParams(window.location.search)
    params.delete('auth')
    const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`
    window.history.replaceState({}, '', cleanUrl)
    if (initialAuthParam === 'google_error') {
      toast('ورود با گوگل کامل نشد. دوباره امتحان کن یا با ایمیل وارد شو.')
    }
  }, [])

  // Refresh optional account session once per load (silently ignored when offline)
  const checkedAuthRef = useRef(false)
  useEffect(() => {
    if (checkedAuthRef.current || isAdmin || shareMatch || !loadedSettings) return
    checkedAuthRef.current = true
    void getAuthMe(loadedSettings.syncServer)
      .then((me) => {
        if (me.authenticated && me.user) {
          void db.settings.update('app', {
            accountEmail: me.user.email,
            accountName: me.user.name ?? undefined,
          })
        } else if (loadedSettings.accountEmail) {
          void db.settings.update('app', {
            accountEmail: undefined,
            accountName: undefined,
          })
        }
      })
      .catch(() => {
        /* offline or sync server unreachable — stay local */
      })
  }, [loadedSettings])

  // one visit event per load, with the shape of the library this person already has
  const openedRef = useRef(false)
  useEffect(() => {
    if (openedRef.current || isAdmin || subs === undefined || !loadedSettings) return
    openedRef.current = true
    initAnalytics({
      subs: subs.length,
      synced: Boolean(loadedSettings.deviceToken),
      telegram: Boolean(loadedSettings.telegramChatId),
      account: Boolean(loadedSettings.accountEmail),
    })
  }, [subs, loadedSettings])

  // pull live USD/EUR rates once per session unless the user set rates by hand
  const syncedRatesRef = useRef(false)
  useEffect(() => {
    if (syncedRatesRef.current || !loadedSettings || loadedSettings.manualRates) return
    syncedRatesRef.current = true
    void syncLiveRates(loadedSettings)
  }, [loadedSettings])

  // cross-device sync: on load, after every local subscription OR payment change (debounced).
  const lastSyncedSig = useRef<string | null>(null)
  useEffect(() => {
    if (!loadedSettings?.deviceToken) return
    const sig =
      allSubs === undefined || allPayments === undefined
        ? 'loading'
        : JSON.stringify([
            allSubs.map((s) => [s.uid, s.updatedAt, Boolean(s.deleted)]),
            allPayments.map((p) => [p.uid, p.updatedAt, Boolean(p.deleted)]),
          ])
    if (sig === lastSyncedSig.current) return
    const t = setTimeout(() => {
      void syncNow(loadedSettings).then((ok) => {
        if (ok === 'ok') lastSyncedSig.current = sig
      })
    }, 1200)
    return () => clearTimeout(t)
  }, [loadedSettings, allSubs, allPayments])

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
    window.scrollTo(0, 0)
    setView(next)
    track('view_change', { view: next })
  }
  const openSettings = (focusTelegram = false, budget = false) => {
    if (focusTelegram) return setTelegramOpen(true)
    setSettingsSection(budget ? 'هزینه‌ها' : 'حساب')
    track('settings_open')
  }
  const enterApp = () => {
    window.scrollTo(0, 0)
    setShowLandingOverride(false)
    void db.settings.update('app', { onboardingDone: true })
    if (window.location.pathname === '/welcome') {
      window.history.replaceState({}, '', '/')
    }
  }

  if (isAdmin)
    return (
      <Suspense fallback={<div className="min-h-dvh bg-canvas" />}>
        <AdminPage />
      </Suspense>
    )
  if (!arrived) return <div className="min-h-dvh bg-canvas" />
  if (shareMatch)
    return (
      <Suspense fallback={<div className="min-h-dvh bg-canvas" />}>
        <SharePage shareId={shareMatch[1]} />
      </Suspense>
    )

  const isFreshVisitor =
    subs !== undefined &&
    loadedSettings !== undefined &&
    subs.length === 0 &&
    !loadedSettings.onboardingDone &&
    !loadedSettings.deviceToken &&
    !loadedSettings.accountEmail

  const showingLanding =
    showLandingOverride !== null ? showLandingOverride : isFreshVisitor

  const telegramSetup = telegramOpen && loadedSettings && (
    <Suspense fallback={null}>
      <TelegramSetup
        settings={loadedSettings}
        onClose={() => setTelegramOpen(false)}
        onDone={() => {
          setTelegramOpen(false)
          if (showingLanding) enterApp()
        }}
      />
    </Suspense>
  )

  const moveDialogs = loadedSettings && (
    <>
      {moveOut && (
        <MoveOut
          settings={loadedSettings}
          subCount={subs?.length ?? 0}
          paymentCount={payments?.length ?? 0}
          onClose={() => {
            putOffMove()
            setMoveOut(false)
          }}
        />
      )}
      {moveIn && (
        <Suspense fallback={null}>
          <MoveIn
            incoming={moveIn === 'ask' ? undefined : moveIn}
            persianDigits={settings.persianDigits}
            onClose={() => {
              setMoveIn(null)
              setShowLandingOverride(null)
            }}
            onDone={() => {
              setMoveIn(null)
              enterApp()
            }}
          />
        </Suspense>
      )}
    </>
  )

  if (showingLanding) {
    return (
      <DoranProvider locale="fa-IR">
        <Suspense fallback={<div className="min-h-dvh bg-canvas" />}>
          <LandingPage
            persianDigits={settings.persianDigits}
            usdRate={settings.usdRate}
            accent={settings.accent ?? 'violet'}
            onAccentChange={(accent) => void db.settings.update('app', { accent })}
            onTelegram={() => {
              // Keep the dialog mounted when a guest creates their first sync space.
              setShowLandingOverride(true)
              setTelegramOpen(true)
            }}
            onStartGuest={enterApp}
            onOpenAuth={() => {
              setShowLandingOverride(true)
              setAuthStartPreview(false)
              setAuthOpen(true)
            }}
            hasLocalData={Boolean(subs && subs.length > 0)}
            onMoveIn={
              isNewAddress
                ? () => {
                    // Keep the dialog mounted when the list arrives behind it.
                    setShowLandingOverride(true)
                    setMoveIn('ask')
                  }
                : undefined
            }
          />
        </Suspense>
        <Toaster />
        <OwlFlight />
        {moveDialogs}
        {telegramSetup}
        <AccountModal
          open={authOpen}
          settings={settings}
          startAtPreview={authStartPreview}
          onClose={() => setAuthOpen(false)}
          onGuest={enterApp}
          onComplete={enterApp}
        />
      </DoranProvider>
    )
  }

  const nearest = subs?.find(sub => sub.status === 'active')
  return (
    <DoranProvider locale="fa-IR">
      <div className="tracker panel">
        <header className="panel-rail">
          <Brand />
          <nav aria-label="بخش‌ها" className="view-tabs">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button key={id} data-view={id} onClick={() => changeView(id)} aria-current={view === id ? 'page' : undefined}>
                <Icon size={20} /><span>{label}</span>
              </button>
            ))}
            <button type="button" className="dock-add" onClick={() => openAdd()} aria-label="افزودن اشتراک">
              <Plus size={25} strokeWidth={2.4} />
            </button>
          </nav>
          {/* the dashboard already opens with the whole sky */}
          {view !== 'dashboard' && <button type="button" className="rail-almanac" onClick={() => changeView('calendar')}>
            <NightSky />
            <div className="rail-almanac-body">
              <div className="rail-almanac-meta">
                <span>{nearest ? 'تمدید بعدی' : 'امروز'}</span>
                {nearest && <em>{countdownText(nearest.daysLeft, settings.persianDigits)}</em>}
              </div>
              <strong>
                {nearest ? (
                  <bdi>{nearest.name}</bdi>
                ) : (
                  DoranDate.now().format('dddd، D MMMM', {
                    digits: settings.persianDigits ? 'persian' : 'latin',
                  })
                )}
              </strong>
            </div>
          </button>}
          <div className="panel-tools">
            <button onClick={() => { window.scrollTo(0, 0); setShowLandingOverride(true) }} aria-label="معرفی ماهول">
              <ArrowUpLeft size={18}/><span>معرفی ماهول</span>
            </button>
            <button onClick={() => setTelegramOpen(true)} aria-label="تلگرام">
              <Send size={18}/><span>تلگرام</span>
              {settings.telegramChatId && <small>{settings.remindersPaused ? 'متوقف' : 'وصل'}</small>}
            </button>
            <button aria-label="تنظیمات" onClick={() => openSettings()}>
              <Settings2 size={19}/><span>تنظیمات</span>
            </button>
            <div className="panel-user-wrap">
              <button className="panel-user" aria-label={settings.accountEmail ? 'حساب من' : 'ورود به ماهول'}
                onClick={() => {
                  if (settings.accountEmail) openSettings()
                  else { setAuthStartPreview(false); setAuthOpen(true) }
                }}>
                {settings.accountEmail ? <Cloud size={19}/> : <UserRound size={19}/>}
                <span>{settings.accountEmail ? 'حساب من' : 'ورود به ماهول'}
                  <bdi dir={settings.accountEmail ? 'ltr' : 'rtl'}>{settings.accountEmail || (settings.deviceToken ? 'همگام‌سازی روشنه' : 'مهمان')}</bdi>
                </span>
              </button>
            </div>
          </div>
        </header>
        <div className="panel-body">
        {isOldAddress && <MoveBanner settings={settings} onOpen={() => setMoveOut(true)} />}
        <div className="mb-6 flex items-end justify-between gap-4 border-b border-line pb-5">
          <div>
          <h2 key={view} className="fade-in text-xl font-black tracking-tight sm:text-2xl">
            {view === 'dashboard'
              ? 'داشبورد'
              : view === 'list'
                ? 'اشتراک‌های من'
                : view === 'calendar'
                  ? 'تقویم تمدیدها'
                  : 'سابقه پرداخت‌ها'}
          </h2>
          <span className="mt-1 block text-xs text-ink-60 sm:text-sm">
            {DoranDate.now().format('dddd، D MMMM YYYY', {
              digits: settings.persianDigits ? 'persian' : 'latin',
            })}
          </span>
          </div>
          <button className={primaryBtn + ' panel-add'} onClick={() => openAdd()}>
            <Plus size={18} aria-hidden />
            <span>افزودن اشتراک</span>
          </button>
        </div>
        <main className="flex-1">
          {subs === undefined || payments === undefined ? (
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
                  onPayments={() => changeView('payments')}
                  onCalendar={() => changeView('calendar')}
                  onOpenAuth={() => {
                    setAuthStartPreview(false)
                    setAuthOpen(true)
                  }}
                  onOpenSettings={(focusTelegram) => openSettings(focusTelegram, !focusTelegram)}
                  subs={subs}
                  payments={payments}
                  settings={settings}
                />
              )}
              {view === 'list' && (
                <ListView subs={subs} persianDigits={settings.persianDigits} onEdit={openEdit} />
              )}
              {view === 'calendar' && (
                <CalendarView subs={subs} persianDigits={settings.persianDigits} />
              )}
              {view === 'payments' && (
                <PaymentsView
                  payments={payments}
                  persianDigits={settings.persianDigits}
                  onGoDashboard={() => changeView('dashboard')}
                />
              )}
            </>
          )}
        </main>
        </div>

        <Toaster />
        <OwlFlight />
        {moveDialogs}
        {formOpen && (
          <SubscriptionForm
            preset={preset}
            editing={editing}
            persianDigits={settings.persianDigits}
            onClose={() => setFormOpen(false)}
          />
        )}
        <SettingsSheet
          key={settingsSection ?? 'closed'}
          open={Boolean(settingsSection)}
          initialSection={settingsSection ?? 'حساب'}
          settings={settings}
          onTelegram={() => setTelegramOpen(true)}
          onClose={() => setSettingsSection(null)}
          onOpenAuth={() => {
            setAuthStartPreview(false)
            setAuthOpen(true)
          }}
        />
        {telegramSetup}
        <AccountModal
          open={authOpen}
          settings={settings}
          startAtPreview={authStartPreview}
          onClose={() => setAuthOpen(false)}
          onComplete={() => {}}
        />
      </div>
    </DoranProvider>
  )
}
