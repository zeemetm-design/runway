import { useEffect, useMemo, useRef, useState } from 'react'
import type { AppData, Risk } from '../types'
import { useStore } from '../store'
import { computeAllocation, efTargetCents, investPct, RISK_INVEST_PCT, RISK_LABEL } from '../lib/budget'
import { isVault } from '../lib/crypto'
import { migrate, validateData } from '../lib/data'
import { fmt } from '../lib/money'
import { clearMarketCache } from '../lib/market'
import { getTheme, setTheme, type Theme } from '../lib/theme'
import { BUCKETS, bucketValue } from '../components/Donut'
import { Banner, Button, Card, Field, ScreenHeader, Segmented, Select, Sheet, Slider, Toggle, inputCls } from '../components/ui'
import { RISK_INFO } from './Onboarding'

const CURRENCIES = ['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'NZD', 'INR', 'JPY', 'MXN']

export async function shareOrDownload(filename: string, text: string) {
  const file = new File([text], filename, { type: 'application/json' })
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean }
  if (nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename })
      return true
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}

export function Settings() {
  const store = useStore()
  const { data, update, toast, lock } = store
  const s = data.settings
  const cur = s.currency
  const [theme, setThemeState] = useState<Theme>(getTheme())
  const [pinOpen, setPinOpen] = useState(false)
  const [wipeOpen, setWipeOpen] = useState(false)
  const [importing, setImporting] = useState<{ kind: 'vault'; raw: unknown } | { kind: 'plain'; data: AppData } | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null))
  }, [])

  const set = (patch: Partial<typeof s>) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }))

  const sampleIncome = data.checkIns[0]?.incomeCents ?? 100000
  const preview = useMemo(
    () => computeAllocation({ incomeCents: sampleIncome, expenses: data.expenses, goals: data.goals, balances: data.balances, settings: s, today: new Date() }),
    [sampleIncome, data.expenses, data.goals, data.balances, s],
  )

  async function exportBackup(encrypted: boolean) {
    const date = new Date().toISOString().slice(0, 10)
    const text = encrypted ? JSON.stringify(await store.exportVault()) : JSON.stringify(data, null, 2)
    const ok = await shareOrDownload(`runway-backup-${date}${encrypted ? '' : '-UNENCRYPTED'}.json`, text)
    if (ok) {
      set({ lastBackupAt: Date.now() })
      toast('Backup exported')
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      const json: unknown = JSON.parse(await f.text())
      if (isVault(json)) return setImporting({ kind: 'vault', raw: json })
      const err = validateData(json)
      if (err) return toast(err)
      setImporting({ kind: 'plain', data: migrate(json) })
    } catch {
      toast('That file isn’t a Runway backup.')
    }
  }

  async function requestPersist() {
    const ok = await navigator.storage?.persist?.()
    setPersisted(!!ok)
    toast(ok ? 'Storage marked as persistent' : 'The browser declined. Keep regular backups.')
  }

  return (
    <div>
      <ScreenHeader title="Settings" />

      <Group title="Budget rules">
        <Field label={`Emergency fund target: ${s.efTargetMonths} months (${fmt(efTargetCents(data.expenses, s.efTargetMonths), cur, true)})`}>
          {(id) => <Slider id={id} value={s.efTargetMonths} min={0} max={12} onChange={(v) => set({ efTargetMonths: v })} />}
        </Field>
        <Field label={`To emergency fund while it’s not full: ${s.efPct}% of what’s left after bills`}>
          {(id) => <Slider id={id} value={s.efPct} min={0} max={100} step={5} onChange={(v) => set({ efPct: v })} />}
        </Field>
        <Field label={`Goals cap: up to ${s.goalsCapPct}% of what’s left after bills`}>
          {(id) => <Slider id={id} value={s.goalsCapPct} min={0} max={100} step={5} onChange={(v) => set({ goalsCapPct: v })} />}
        </Field>
        <Field label="Investing style">
          {() => (
            <Segmented<Risk>
              label="Investing style"
              value={s.risk}
              onChange={(risk) => set({ risk })}
              options={(Object.keys(RISK_LABEL) as Risk[]).map((r) => ({ value: r, label: RISK_LABEL[r] }))}
            />
          )}
        </Field>
        <p className="-mt-2 mb-4 text-sm text-zinc-500">{RISK_INFO[s.risk].text}</p>
        <div className="mb-3 flex items-center justify-between">
          <span>
            <span className="block font-medium">Custom invest %</span>
            <span className="text-sm text-zinc-500">Override the {RISK_INVEST_PCT[s.risk]}% style default</span>
          </span>
          <Toggle checked={s.investPctOverride !== null} onChange={(on) => set({ investPctOverride: on ? RISK_INVEST_PCT[s.risk] : null })} label="Custom invest percent" />
        </div>
        {s.investPctOverride !== null && (
          <Field label={`Investing ${s.investPctOverride}% · Savings ${100 - s.investPctOverride}% of the final remainder`}>
            {(id) => <Slider id={id} value={s.investPctOverride ?? 0} min={0} max={100} step={5} onChange={(v) => set({ investPctOverride: v })} />}
          </Field>
        )}
        <div className="rounded-2xl bg-zinc-50 p-3 dark:bg-zinc-800/60">
          <div className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Preview for a {fmt(sampleIncome, cur, true)} week</div>
          {BUCKETS.map((b) => (
            <div key={b.key} className="flex justify-between py-0.5 text-sm">
              <span className="flex items-center gap-2">
                <span className="size-2.5 rounded-full" style={{ background: b.color }} />
                {b.label}
              </span>
              <span className="tabular-nums">{fmt(bucketValue(preview, b.key), cur)}</span>
            </div>
          ))}
          <div className="mt-1 text-xs text-zinc-500">Invest share of remainder: {investPct(s)}%</div>
        </div>
      </Group>

      <Group title="General">
        <Field label="Appearance">
          {() => (
            <Segmented<Theme>
              label="Appearance"
              value={theme}
              onChange={(t) => {
                setTheme(t)
                setThemeState(t)
              }}
              options={[
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
          )}
        </Field>
        <Field label="Currency">{(id) => <Select id={id} value={s.currency} onChange={(currency) => set({ currency })} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />}</Field>
        <Field label="Week starts on" hint="Changing this affects which week future check-ins belong to.">
          {() => (
            <Segmented<0 | 1>
              label="Week starts on"
              value={s.weekStartsOn}
              onChange={(weekStartsOn) => set({ weekStartsOn })}
              options={[
                { value: 1, label: 'Monday' },
                { value: 0, label: 'Sunday' },
              ]}
            />
          )}
        </Field>
      </Group>

      <Group title="Privacy & security">
        <Field label="Auto-lock when the app is in the background for">
          {(id) => (
            <Select
              id={id}
              value={s.autoLockMinutes}
              onChange={(autoLockMinutes) => set({ autoLockMinutes })}
              options={[0, 1, 5, 15, 60].map((m) => ({ value: m, label: m === 0 ? 'Immediately' : `${m} minute${m > 1 ? 's' : ''}` }))}
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={() => setPinOpen(true)}>
            Change PIN
          </Button>
          <Button variant="secondary" onClick={lock}>
            Lock now
          </Button>
        </div>
        <p className="mt-3 text-sm text-zinc-500">Your data is encrypted on this device with a key made from your PIN. That keeps casual snoopers out, but it isn’t bank-grade security. The app never asks for bank logins or account numbers.</p>
      </Group>

      <Group title="Market data">
        {s.apiKey ? (
          <div className="flex items-center justify-between">
            <span>
              <span className="block font-medium">Finnhub key saved</span>
              <span className="font-mono text-sm text-zinc-500">••••{s.apiKey.slice(-4)}</span>
            </span>
            <Button
              variant="danger"
              onClick={() => {
                set({ apiKey: '' })
                clearMarketCache()
              }}
            >
              Remove
            </Button>
          </div>
        ) : (
          <p className="text-sm text-zinc-500">No API key yet. Add one from the Invest tab to see live prices.</p>
        )}
      </Group>

      <Group title="Backup">
        <p className="mb-3 text-sm text-zinc-500">
          Data lives only on this phone. Deleting the app or clearing website data erases it, so save a backup to Files or iCloud Drive now and then.
          {s.lastBackupAt ? ` Last backup: ${new Date(s.lastBackupAt).toLocaleDateString()}.` : ' You haven’t made a backup yet.'}
        </p>
        <div className="grid gap-3">
          <Button onClick={() => exportBackup(true)}>Export encrypted backup</Button>
          <Button variant="secondary" onClick={() => exportBackup(false)}>
            Export readable JSON (not encrypted)
          </Button>
          <Button variant="secondary" onClick={() => fileRef.current?.click()}>
            Import backup…
          </Button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onFile} />
        </div>
        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="text-zinc-500">Persistent storage: {persisted === null ? 'unknown' : persisted ? 'granted ✅' : 'not granted'}</span>
          {!persisted && (
            <Button variant="ghost" className="!min-h-9 text-sm" onClick={requestPersist}>
              Request
            </Button>
          )}
        </div>
      </Group>

      <Group title="Danger zone">
        <Button variant="danger" className="w-full" onClick={() => setWipeOpen(true)}>
          Erase all data
        </Button>
      </Group>

      <p className="pb-6 text-center text-xs text-zinc-500">Runway · private, on-device · v1.0</p>

      <ChangePinSheet open={pinOpen} onClose={() => setPinOpen(false)} />

      <Sheet open={wipeOpen} onClose={() => setWipeOpen(false)} title="Erase everything?">
        <WipeConfirm onCancel={() => setWipeOpen(false)} />
      </Sheet>

      <Sheet open={!!importing} onClose={() => setImporting(null)} title="Import backup">
        {importing?.kind === 'vault' && (
          <>
            <Banner tone="warn">This replaces ALL current data on this phone with the backup. After importing, unlock with the PIN that was set when the backup was made.</Banner>
            <Button className="mt-4 w-full" onClick={() => store.replaceVault(importing.raw)}>
              Replace my data
            </Button>
          </>
        )}
        {importing?.kind === 'plain' && (
          <>
            <Banner tone="warn">
              This replaces ALL current data with the backup: {importing.data.expenses.length} bills, {importing.data.goals.length} goals and {importing.data.checkIns.length} check-ins. Your current PIN stays the same.
            </Banner>
            <Button
              className="mt-4 w-full"
              onClick={() => {
                const d = importing.data
                update(() => d)
                setImporting(null)
                toast('Backup restored')
              }}
            >
              Replace my data
            </Button>
          </>
        )}
      </Sheet>
    </div>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      <h2 className="mb-2 px-1 text-sm font-semibold text-zinc-500">{title}</h2>
      <Card>{children}</Card>
    </section>
  )
}

function ChangePinSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { changePin, toast } = useStore()
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [busy, setBusy] = useState(false)
  const valid = /^\d{4,6}$/.test(a) && a === b
  return (
    <Sheet
      open={open}
      onClose={() => {
        setA('')
        setB('')
        onClose()
      }}
      title="Change PIN"
    >
      <Field label="New PIN (4–6 digits)">
        {(id) => <input id={id} className={inputCls} type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={a} onChange={(e) => setA(e.target.value.replace(/\D/g, ''))} />}
      </Field>
      <Field label="Confirm new PIN">
        {(id) => <input id={id} className={inputCls} type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={b} onChange={(e) => setB(e.target.value.replace(/\D/g, ''))} />}
      </Field>
      {b.length >= 4 && a !== b && <p className="mb-3 text-sm text-red-600">PINs don’t match.</p>}
      <Button
        className="w-full"
        disabled={!valid || busy}
        onClick={async () => {
          setBusy(true)
          await changePin(a)
          setBusy(false)
          setA('')
          setB('')
          onClose()
          toast('PIN changed')
        }}
      >
        {busy ? 'Re-encrypting…' : 'Change PIN'}
      </Button>
    </Sheet>
  )
}

function WipeConfirm({ onCancel }: { onCancel: () => void }) {
  const { wipe } = useStore()
  const [text, setText] = useState('')
  return (
    <>
      <p className="mb-4 text-zinc-600 dark:text-zinc-400">This permanently deletes every bill, goal, check-in and setting on this phone. It can’t be undone unless you have a backup.</p>
      <Field label='Type "ERASE" to confirm'>{(id) => <input id={id} className={inputCls} value={text} onChange={(e) => setText(e.target.value)} autoCapitalize="characters" />}</Field>
      <div className="flex gap-3">
        <Button variant="secondary" className="flex-1" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="danger" className="flex-1" disabled={text.trim().toUpperCase() !== 'ERASE'} onClick={() => wipe()}>
          Erase
        </Button>
      </div>
    </>
  )
}
