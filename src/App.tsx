import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import type { AppData } from './types'
import { StoreContext, type Store, type Toast } from './store'
import { isVault, newSession, open, openWithSession, seal, WrongPinError, type Session, type Vault } from './lib/crypto'
import { defaultData, migrate, validateData } from './lib/data'
import { clearVault, loadVault, markSetupDone, setupDoneOnDevice, storedSavedAt, writeVault } from './lib/persist'
import { clearMarketCache } from './lib/market'
import { weekKey } from './lib/weeks'
import { navigate } from './lib/router'
import { PinPad } from './components/PinPad'
import { Banner, Button, Confetti, Icon, cx } from './components/ui'
import { Onboarding } from './screens/Onboarding'
import { CheckInSheet } from './screens/CheckIn'
import { Shell } from './Shell'

type Phase = 'loading' | 'loadError' | 'missing' | 'welcome' | 'create' | 'confirm' | 'locked' | 'unlocked'

const LOCKOUT_KEY = 'runway.lockout'
const readLockout = (): { fails: number; until: number } => {
  try {
    return JSON.parse(localStorage.getItem(LOCKOUT_KEY) ?? '') as { fails: number; until: number }
  } catch {
    return { fails: 0, until: 0 }
  }
}

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

export default function App() {
  const [phase, setPhase] = useState<Phase>('loading')
  const [vault, setVault] = useState<Vault | null>(null)
  const [data, setData] = useState<AppData | null>(null)
  const [firstPin, setFirstPin] = useState('')
  const [lockout, setLockout] = useState(readLockout)
  const [hidden, setHidden] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [confetti, setConfetti] = useState(0)
  const [checkInWeek, setCheckInWeek] = useState<string | null>(null)
  const [saveError, setSaveError] = useState(false)
  /** Data from a readable backup, waiting for a new PIN before it's encrypted and saved. */
  const [restoreData, setRestoreData] = useState<AppData | null>(null)

  const sessionRef = useRef<Session | null>(null)
  const dataRef = useRef<AppData | null>(null)
  const savingRef = useRef<Promise<void> | null>(null)
  const dirtyRef = useRef(false)
  const hiddenAt = useRef(0)
  const promptedRef = useRef(false)
  /** savedAt of the copy this window last loaded or wrote; a newer stored copy means another window saved. */
  const lastSavedAtRef = useRef(0)
  const channelRef = useRef<BroadcastChannel | null>(null)
  const syncRef = useRef<() => Promise<boolean>>(async () => false)
  /** Every write this window makes is recorded, so it's never mistaken for another window's save. */
  const writeOwn = useCallback(async (v: Vault) => {
    await writeVault(v)
    lastSavedAtRef.current = Math.max(lastSavedAtRef.current, v.savedAt ?? 0)
  }, [])

  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW()

  // Read storage before showing anything. A read error never falls through to the setup
  // wizard, because a fresh setup would then overwrite the saved data.
  const boot = useCallback(async () => {
    setPhase('loading')
    const r = await loadVault()
    if (r.status === 'found') {
      setVault(r.vault)
      lastSavedAtRef.current = r.vault.savedAt ?? 0
      setPhase('locked')
    } else if (r.status === 'error') setPhase('loadError')
    else setPhase(setupDoneOnDevice() ? 'missing' : 'welcome')
  }, [])

  useEffect(() => {
    void boot()
    navigator.storage?.persist?.().catch(() => undefined)
  }, [boot])

  /** Encrypts and saves the latest data right away. Calls made during a save are coalesced into one more save. */
  const saveNow = useCallback((): Promise<void> => {
    dirtyRef.current = true
    if (savingRef.current) return savingRef.current
    const run = (async () => {
      while (dirtyRef.current) {
        dirtyRef.current = false
        const s = sessionRef.current
        const d = dataRef.current
        if (!s || !d) break
        // Another window saved since we last loaded: take its copy instead of overwriting it.
        if (storedSavedAt() > lastSavedAtRef.current && (await syncRef.current())) break
        try {
          const v = await seal(s, d)
          await writeOwn(v)
          lastSavedAtRef.current = v.savedAt ?? Date.now()
          setVault(v)
          setSaveError(false)
          channelRef.current?.postMessage({ type: 'saved', savedAt: lastSavedAtRef.current })
        } catch {
          setSaveError(true)
          break
        }
      }
    })().finally(() => {
      savingRef.current = null
    })
    savingRef.current = run
    return run
  }, [])

  const update = useCallback(
    (fn: (d: AppData) => AppData) => {
      if (!dataRef.current) return
      const next = fn(dataRef.current)
      dataRef.current = next
      setData(next)
      void saveNow()
    },
    [saveNow],
  )

  // Remember on this device that setup is done, and repair data whose "setup finished" save was lost.
  useEffect(() => {
    if (phase !== 'unlocked' || !data) return
    if (data.onboardingComplete) markSetupDone()
    else if (setupDoneOnDevice() || data.checkIns.length > 0) update((d) => ({ ...d, onboardingComplete: true }))
  }, [phase, data, update])

  const lock = useCallback(() => {
    void saveNow().finally(() => {
      sessionRef.current = null
      dataRef.current = null
      setData(null)
      setCheckInWeek(null)
      navigate('/', { replace: true })
      setPhase('locked')
    })
  }, [saveNow])

  // Blur when hidden (app switcher) and auto-lock after the timeout.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now()
        setHidden(true)
        void saveNow()
      } else {
        setHidden(false)
        const mins = dataRef.current?.settings.autoLockMinutes ?? 1
        if (sessionRef.current && hiddenAt.current && Date.now() - hiddenAt.current >= mins * 60_000) lock()
      }
    }
    const flush = () => void saveNow()
    document.addEventListener('visibilitychange', onVis)
    document.addEventListener('freeze', flush)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      document.removeEventListener('freeze', flush)
      window.removeEventListener('pagehide', flush)
    }
  }, [lock, saveNow])

  /**
   * Pick up a newer copy saved by another window (e.g. the home-screen app and a browser tab).
   * Same PIN: swap in the newer data. PIN changed or backup restored there: lock so this window can't overwrite it.
   * Returns true if this window's data was replaced.
   */
  syncRef.current = async () => {
    const r = await loadVault().catch(() => null)
    if (!r) return false
    if (r.status === 'empty') {
      if (phase === 'locked' || phase === 'unlocked') {
        sessionRef.current = null
        dataRef.current = null
        setData(null)
        void boot()
      }
      return true
    }
    if (r.status !== 'found' || (r.vault.savedAt ?? 0) <= lastSavedAtRef.current) return false
    const s = sessionRef.current
    lastSavedAtRef.current = r.vault.savedAt ?? 0
    setVault(r.vault)
    if (!s) return false
    try {
      const next = migrate(await openWithSession<unknown>(s, r.vault))
      dataRef.current = next
      dirtyRef.current = false
      setData(next)
      toast('Updated with changes made in another window')
    } catch {
      sessionRef.current = null
      dataRef.current = null
      setData(null)
      setPhase('locked')
      toast('Runway was changed in another window. Unlock to continue.')
    }
    return true
  }

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const ch = new BroadcastChannel('runway-sync')
    channelRef.current = ch
    ch.onmessage = () => void syncRef.current()
    const onFocus = () => document.visibilityState === 'visible' && storedSavedAt() > lastSavedAtRef.current && void syncRef.current()
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      ch.close()
      channelRef.current = null
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [])

  // Prompt for this week's check-in once per unlock.
  useEffect(() => {
    if (phase !== 'unlocked' || !data?.onboardingComplete || promptedRef.current) return
    promptedRef.current = true
    const k = weekKey(new Date(), data.settings.weekStartsOn)
    if (!data.checkIns.some((c) => c.weekKey === k) && !data.skippedWeeks.includes(k)) setCheckInWeek(k)
  }, [phase, data])

  const toast = useCallback((message: string, undo?: () => void) => {
    const id = Date.now() + Math.random()
    setToasts([{ id, message, undo }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), undo ? 5000 : 3000)
  }, [])

  async function startSession(session: Session, d: AppData) {
    sessionRef.current = session
    dataRef.current = d
    setData(d)
    promptedRef.current = false
    setPhase('unlocked')
  }

  async function unlock(pin: string): Promise<string | null> {
    // Read storage again: another window may have saved since this one loaded.
    const fresh = await loadVault().catch(() => null)
    const current = fresh?.status === 'found' ? fresh.vault : vault
    if (!current) return 'No data found.'
    try {
      const { data: raw, session } = await open<unknown>(pin, current)
      setVault(current)
      lastSavedAtRef.current = current.savedAt ?? 0
      localStorage.removeItem(LOCKOUT_KEY)
      setLockout({ fails: 0, until: 0 })
      await startSession(session, migrate(raw))
      return null
    } catch (e) {
      if (!(e instanceof WrongPinError)) return 'Couldn’t open your data.'
      const fails = lockout.fails + 1
      const until = fails >= 5 ? Date.now() + 30_000 * 2 ** (fails - 5) : 0
      const next = { fails, until }
      localStorage.setItem(LOCKOUT_KEY, JSON.stringify(next))
      setLockout(next)
      return fails >= 3 ? `Wrong PIN (${fails} tries)` : 'Wrong PIN'
    }
  }

  const store: Store | null = useMemo(
    () =>
      data
        ? {
            data,
            update,
            lock,
            toast,
            celebrate: () => setConfetti((c) => c + 1),
            pinLength: sessionRef.current?.pinLength ?? vault?.pinLength ?? 4,
            openCheckIn: (k) => setCheckInWeek(k ?? weekKey(new Date(), data.settings.weekStartsOn)),
            changePin: async (pin) => {
              const s = sessionRef.current
              if (!s) return
              sessionRef.current = await newSession(pin)
              await saveNow()
            },
            exportVault: async () => {
              await saveNow()
              return sessionRef.current && dataRef.current ? seal(sessionRef.current, dataRef.current) : null
            },
            replaceVault: async (v) => {
              if (!isVault(v)) return
              await savingRef.current
              const nv = { ...v, savedAt: Date.now() }
              await writeOwn(nv)
              lastSavedAtRef.current = nv.savedAt
              channelRef.current?.postMessage({ type: 'saved', savedAt: nv.savedAt })
              sessionRef.current = null
              dataRef.current = null
              setData(null)
              setVault(v)
              setPhase('locked')
            },
            wipe: async () => {
              await savingRef.current
              sessionRef.current = null
              dataRef.current = null
              await clearVault()
              clearMarketCache()
              localStorage.removeItem(LOCKOUT_KEY)
              channelRef.current?.postMessage({ type: 'wiped' })
              setData(null)
              setVault(null)
              navigate('/', { replace: true })
              setPhase('welcome')
            },
          }
        : null,
    [data, update, lock, toast, saveNow, vault?.pinLength],
  )

  async function forgotPin() {
    if (!window.confirm('Forgot your PIN? Your data is encrypted with it, so the only way back in is to erase everything and start fresh.')) return
    if (!window.confirm('Really erase all Runway data on this device? This cannot be undone.')) return
    await clearVault()
    clearMarketCache()
    localStorage.removeItem(LOCKOUT_KEY)
    setLockout({ fails: 0, until: 0 })
    setVault(null)
    setPhase('welcome')
  }

  /** Restore from a backup file before unlocking (fresh install, or after iOS cleared storage). */
  async function restoreFromFile(f: File): Promise<string | null> {
    if (f.size > 25 * 1024 * 1024) return 'That file is too large to be a Runway backup.'
    try {
      const json: unknown = JSON.parse(await f.text())
      if (isVault(json)) {
        const v = { ...json, savedAt: Date.now() }
        await writeOwn(v)
        setVault(v)
        setPhase('locked')
        return null
      }
      const err = validateData(json)
      if (err) return err
      setRestoreData({ ...migrate(json), onboardingComplete: true, onboardingStep: undefined })
      setPhase('create')
      return null
    } catch {
      return 'That file isn’t a Runway backup.'
    }
  }

  const installHint = isIOS && !isStandalone() && (
    <div className="mx-auto max-w-xs text-xs text-zinc-500">
      Install: tap <Icon name="share" className="inline size-4 align-text-bottom" /> Share → <b>Add to Home Screen</b>, then open Runway from your Home Screen. (Its data is separate from this Safari tab.)
    </div>
  )

  let body: React.ReactNode
  if (phase === 'loading') body = <div className="min-h-[100dvh]" />
  else if (phase === 'loadError')
    body = (
      <StartupNotice
        title="Couldn’t open your saved data"
        text="Your phone didn’t let Runway read its storage just now. Your data hasn’t been touched. Try again; if it keeps happening, close Runway fully and reopen it."
        primary={{ label: 'Try again', onClick: () => void boot() }}
      />
    )
  else if (phase === 'missing')
    body = (
      <StartupNotice
        title="Your saved data wasn’t found"
        text="Runway was set up on this device before, but its storage is now empty. iOS can clear website data when the phone is low on space. Data is also separate between Safari and the Home Screen icon, and between different web addresses. If you have a backup file, restore it now."
        onRestore={restoreFromFile}
        primary={{
          label: 'Start fresh',
          onClick: () => {
            if (window.confirm('Start over with a new setup?')) setPhase('welcome')
          },
        }}
      />
    )
  else if (phase === 'welcome') body = <Welcome onStart={() => setPhase('create')} onRestore={restoreFromFile} hint={installHint} />
  else if (phase === 'create')
    body = (
      <PinPad
        key="create"
        title="Create a PIN"
        subtitle={restoreData ? 'Choose a PIN for your restored data (4–6 digits). It encrypts your data on this device.' : '4–6 digits (6 is much stronger). It locks the app and encrypts your data on this device. There’s no way to recover it, so pick one you’ll remember.'}
        onSubmit={async (p) => {
          setFirstPin(p)
          setPhase('confirm')
          return null
        }}
      />
    )
  else if (phase === 'confirm')
    body = (
      <PinPad
        key="confirm"
        title="Confirm your PIN"
        length={firstPin.length}
        onSubmit={async (p) => {
          if (p !== firstPin) {
            setTimeout(() => setPhase('create'), 900)
            return 'PINs didn’t match, so let’s try again'
          }
          // Never overwrite existing data with a fresh setup.
          const existing = await loadVault()
          if (existing.status !== 'empty') {
            if (existing.status === 'found') setVault(existing.vault)
            setPhase(existing.status === 'found' ? 'locked' : 'loadError')
            return 'You already have saved data on this device'
          }
          const session = await newSession(p)
          const d = restoreData ?? defaultData()
          try {
            const v = await seal(session, d)
            await writeOwn(v)
            setVault(v)
          } catch {
            return 'Couldn’t save to this device. Check that storage isn’t full.'
          }
          setRestoreData(null)
          await startSession(session, d)
          return null
        }}
      />
    )
  else if (phase === 'locked')
    body = (
      <PinPad
        key="locked"
        title="Welcome back"
        subtitle="Enter your PIN to unlock Runway"
        length={vault?.pinLength}
        lockedUntil={lockout.until}
        onSubmit={unlock}
        footer={
          <div className="space-y-3">
            <button type="button" onClick={forgotPin} className="tap inline-flex min-h-11 items-center px-3 text-sm font-medium text-zinc-500 underline-offset-2 active:underline">
              Forgot PIN?
            </button>
            {installHint}
          </div>
        }
      />
    )
  else if (store && data) {
    const backupDue = data.onboardingComplete && data.checkIns.length >= 2 && (!data.settings.lastBackupAt || Date.now() - data.settings.lastBackupAt > 28 * 86400_000)
    body = (
      <StoreContext.Provider value={store}>
        {!data.onboardingComplete ? (
          <Onboarding />
        ) : (
          <Shell
            banner={
              backupDue ? (
                <div className="mb-4">
                  <Banner tone="warn">
                    It’s been a while since your last backup.{' '}
                    <button type="button" className="font-semibold underline" onClick={() => navigate('/settings')}>
                      Back up now
                    </button>
                  </Banner>
                </div>
              ) : null
            }
          />
        )}
        <CheckInSheet weekKey={checkInWeek} onClose={() => setCheckInWeek(null)} />
      </StoreContext.Provider>
    )
  }

  return (
    <>
      <div className={cx('transition-[filter] duration-150', hidden && phase === 'unlocked' && 'blur-xl')}>{body}</div>
      {hidden && phase === 'unlocked' && <div className="fixed inset-0 z-[70] bg-zinc-50/80 dark:bg-zinc-950/80" />}
      {saveError && phase === 'unlocked' && (
        <div role="alert" className="fixed inset-x-0 top-0 z-[60] bg-red-600 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+0.5rem)] text-center text-sm text-white">
          Couldn’t save your latest changes to this device.{' '}
          <button type="button" className="font-semibold underline" onClick={() => void saveNow()}>
            Retry
          </button>{' '}
          or export a backup in Settings.
        </div>
      )}
      <Confetti run={confetti} />
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-50 lg:bottom-6 lg:left-60 flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast-in pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl bg-zinc-900 px-4 py-3 text-sm text-white shadow-lg dark:bg-zinc-100 dark:text-zinc-900">
            <span>{t.message}</span>
            {t.undo && (
              <button
                type="button"
                className="font-semibold text-emerald-400 dark:text-emerald-700"
                onClick={() => {
                  t.undo?.()
                  setToasts((x) => x.filter((y) => y.id !== t.id))
                }}
              >
                Undo
              </button>
            )}
          </div>
        ))}
        {needRefresh && (
          <div className="toast-in pointer-events-auto flex items-center gap-3 rounded-2xl bg-emerald-700 px-4 py-3 text-sm text-white shadow-lg">
            <span>A new version is available.</span>
            <Button variant="secondary" className="!min-h-8 !px-3 text-sm" onClick={() => void saveNow().then(() => updateServiceWorker(true))}>
              Refresh
            </Button>
          </div>
        )}
      </div>
    </>
  )
}

function RestoreButton({ onRestore, variant = 'ghost' }: { onRestore: (f: File) => Promise<string | null>; variant?: 'ghost' | 'secondary' }) {
  const ref = useRef<HTMLInputElement>(null)
  const [err, setErr] = useState<string | null>(null)
  return (
    <>
      <Button variant={variant} className="w-full" onClick={() => ref.current?.click()}>
        Restore from a backup file
      </Button>
      <input
        ref={ref}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-label="Backup file"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) setErr(await onRestore(f))
        }}
      />
      {err && <p className="text-sm text-red-600">{err}</p>}
    </>
  )
}

function StartupNotice({ title, text, primary, onRestore }: { title: string; text: string; primary: { label: string; onClick: () => void }; onRestore?: (f: File) => Promise<string | null> }) {
  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-lg flex-col justify-center gap-4 px-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-[calc(env(safe-area-inset-top)+2rem)]">
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      <p className="text-zinc-600 dark:text-zinc-400">{text}</p>
      {onRestore && <RestoreButton onRestore={onRestore} variant="secondary" />}
      <Button variant={onRestore ? 'ghost' : 'primary'} className="w-full" onClick={primary.onClick}>
        {primary.label}
      </Button>
    </div>
  )
}

function Welcome({ onStart, onRestore, hint }: { onStart: () => void; onRestore: (f: File) => Promise<string | null>; hint: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-lg flex-col justify-between bg-gradient-to-b from-emerald-50 to-zinc-50 px-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-[calc(env(safe-area-inset-top)+4rem)] [@media(max-height:700px)]:pt-[calc(env(safe-area-inset-top)+1.5rem)] dark:from-emerald-950/40 dark:to-zinc-950">
      <div>
        <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" className="size-20 rounded-[22px] shadow-xl shadow-emerald-700/20 [@media(max-height:700px)]:size-14 [@media(max-height:700px)]:rounded-2xl" />
        <h1 className="mt-6 text-4xl font-bold tracking-tight [@media(max-height:700px)]:mt-3 [@media(max-height:700px)]:text-3xl">Runway</h1>
        <p className="mt-2 text-lg text-zinc-600 dark:text-zinc-400">Your private home base for budgeting, investing and financial independence.</p>
        <ul className="mt-8 space-y-4 [@media(max-height:700px)]:mt-5 [@media(max-height:700px)]:space-y-2.5">
          {[
            ['🔒', 'Private by design', 'Everything stays encrypted on this phone. No accounts, no bank logins, no servers.'],
            ['🗓️', 'Once a week', 'Tell it what you earned and it splits the money across bills, goals, savings and investing.'],
            ['📈', 'Invest with a plan', 'Portfolios, markets and low-cost fund ideas, with every data source labelled.'],
            ['🧭', 'Plan for independence', 'FI calculator, net worth, Roth IRA rules, savings rates and an AI guide.'],
          ].map(([e, t, d]) => (
            <li key={t} className="flex gap-4">
              <span className="text-2xl">{e}</span>
              <span>
                <span className="block font-semibold">{t}</span>
                <span className="text-sm text-zinc-600 dark:text-zinc-400">{d}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-8 space-y-4 text-center [@media(max-height:700px)]:mt-5 [@media(max-height:700px)]:space-y-2">
        <Button className="w-full" onClick={onStart}>
          Get started
        </Button>
        <RestoreButton onRestore={onRestore} />
        {hint}
      </div>
    </div>
  )
}
