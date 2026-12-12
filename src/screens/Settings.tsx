import { useEffect, useMemo, useRef, useState } from 'react'
import type { AppData, Risk } from '../types'
import { useStore } from '../store'
import { computeAllocation, efTargetCents, investPct, RISK_INVEST_PCT, RISK_LABEL } from '../lib/budget'
import { isVault } from '../lib/crypto'
import { changeWeekStart, migrateWithNotes, validateData } from '../lib/data'
import { fmt } from '../lib/money'
import { CoinGecko, Finnhub, TwelveData, clearMarketCache } from '../lib/market'
import { AI_MODELS } from '../lib/ai/models'
import { getTheme, setTheme, type Theme } from '../lib/theme'
import { BUCKETS, bucketValue } from '../components/Donut'
import { Banner, Button, Card, ExtLink, Field, PageHeader, Segmented, Select, Sheet, Slider, Toggle, inputCls } from '../components/ui'
import { RISK_INFO } from './Onboarding'
import { navigate } from '../lib/router'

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
  const [importing, setImporting] = useState<{ kind: 'vault'; raw: unknown } | { kind: 'plain'; data: AppData; notes: string[] } | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null))
  }, [])

  const set = (patch: Partial<typeof s>) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }))
  const setAi = (patch: Partial<typeof s.ai>) => update((d) => ({ ...d, settings: { ...d.settings, ai: { ...d.settings.ai, ...patch } } }))

  const sampleIncome = data.checkIns[0]?.incomeCents ?? 100000
  const preview = useMemo(
    () => computeAllocation({ incomeCents: sampleIncome, expenses: data.expenses, goals: data.goals, balances: data.balances, settings: s, today: new Date() }),
    [sampleIncome, data.expenses, data.goals, data.balances, s],
  )

  async function exportBackup(encrypted: boolean) {
    const date = new Date().toISOString().slice(0, 10)
    // The readable export never includes API keys.
    const text = encrypted ? JSON.stringify(await store.exportVault()) : JSON.stringify(stripSecrets(data), null, 2)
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
    if (f.size > 25 * 1024 * 1024) return toast('That file is too large to be a Runway backup.')
    try {
      const json: unknown = JSON.parse(await f.text())
      if (isVault(json)) return setImporting({ kind: 'vault', raw: json })
      const err = validateData(json)
      if (err) return toast(err)
      const { data: d, notes } = migrateWithNotes(json)
      setImporting({ kind: 'plain', data: { ...d, onboardingComplete: true, onboardingStep: undefined }, notes })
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
      <PageHeader title="Settings" subtitle="Budget rules, connections, security and backups" />

      <Group title="Your expenses & goals">
        <p className="mb-3 text-sm text-zinc-500">
          {data.expenses.length} recurring expense{data.expenses.length === 1 ? '' : 's'} and {data.goals.length} goal{data.goals.length === 1 ? '' : 's'} saved. Edit them any time; there’s no need to go through setup again.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={() => navigate('/budget/bills')}>
            Edit expenses
          </Button>
          <Button variant="secondary" onClick={() => navigate('/budget/goals')}>
            Edit goals
          </Button>
        </div>
      </Group>

      <Group title="Budget rules">
        <Field label={`Emergency fund target: ${s.efTargetMonths} months (${fmt(efTargetCents(data.expenses, s.efTargetMonths), cur, true)})`}>
          {(id) => <Slider id={id} value={s.efTargetMonths} min={0} max={12} onChange={(v) => set({ efTargetMonths: v })} />}
        </Field>
        <Field label={`To emergency fund while it’s not full: ${s.efPct}% of what’s left after bills`}>
          {(id) => <Slider id={id} value={s.efPct} min={0} max={100} step={5} onChange={(v) => set({ efPct: v })} />}
        </Field>
        <ToggleRow
          label="Safety net first"
          text="Builds a starter emergency fund (one month of bills, at least $1,000) with at least 60% of what’s left after bills, and invests at half your usual share until the full fund is reached."
          checked={s.efPriority}
          onChange={(efPriority) => set({ efPriority })}
        />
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
        <Field label="Week starts on" hint="Past check-ins stay with the same weeks; only the day each week starts on changes.">
          {() => (
            <Segmented<0 | 1>
              label="Week starts on"
              value={s.weekStartsOn}
              onChange={(weekStartsOn) => update((d) => changeWeekStart(d, weekStartsOn))}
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

      <Group title="Data connections">
        <p className="mb-4 text-sm text-zinc-500">All optional and free. Keys are stored encrypted on this device and sent only to the matching provider. Only ticker symbols are sent, never your amounts.</p>
        <KeyField
          name="Finnhub"
          purpose="Stock & ETF quotes, market status, news and company data"
          signup="https://finnhub.io/register"
          value={s.apiKey}
          onSave={(apiKey) => {
            set({ apiKey })
            clearMarketCache()
          }}
          test={async (k) => {
            const q = await new Finnhub(k).quote('SPY', true)
            return `Works. SPY is $${q.data.price.toFixed(2)}.`
          }}
        />
        <KeyField
          name="Twelve Data"
          purpose="Historical price charts and the portfolio benchmark comparison"
          signup="https://twelvedata.com/pricing"
          value={s.twelveDataKey}
          onSave={(twelveDataKey) => set({ twelveDataKey })}
          test={async (k) => {
            const r = await new TwelveData(k).daily('SPY', 5)
            return `Works. Latest SPY close $${r.data[r.data.length - 1]?.close.toFixed(2) ?? '?'}.`
          }}
        />
        <KeyField
          name="CoinGecko demo key"
          purpose="Raises crypto rate limits (crypto prices already work without a key)"
          signup="https://www.coingecko.com/en/developers/dashboard"
          value={s.coingeckoKey}
          onSave={(coingeckoKey) => set({ coingeckoKey })}
          test={async (k) => {
            const r = await new CoinGecko(k).chart('bitcoin', 1)
            return r.data.length ? 'Works.' : 'Connected, but no data returned.'
          }}
        />
      </Group>

      <Group title="AI assistant">
        <p className="mb-4 text-sm text-zinc-500">
          The assistant uses your own Anthropic API key (usage is billed to your Anthropic account). Questions go directly from this device to Anthropic. Without a key, the assistant works as an offline guide to the app and its lessons.
        </p>
        <KeyField
          name="Anthropic API key"
          purpose="Turns on the full AI assistant"
          signup="https://console.anthropic.com/settings/keys"
          value={s.ai.anthropicKey}
          onSave={(anthropicKey) => setAi({ anthropicKey })}
          test={async (k) => {
            const [{ default: Anthropic }, { friendlyError }] = await Promise.all([import('@anthropic-ai/sdk'), import('../lib/ai/assistant')])
            const client = new Anthropic({ apiKey: k, dangerouslyAllowBrowser: true, maxRetries: 0 })
            try {
              const m = await client.models.retrieve(s.ai.model)
              return `Works. ${m.display_name} is available.`
            } catch (e) {
              throw new Error(friendlyError(e).replace(' Check it in Settings.', ' Check that you copied the whole key.'))
            }
          }}
        />
        <Field label="Model" hint="Opus 5.5 gives the best answers. Sonnet and Haiku are faster and cost less.">
          {(id) => <Select id={id} value={s.ai.model} onChange={(model) => setAi({ model })} options={AI_MODELS} />}
        </Field>
        <ToggleRow label="Web search" text="Lets the assistant search the web for recent news and facts, with cited sources." checked={s.ai.webSearch} onChange={(webSearch) => setAi({ webSearch })} />
        <ToggleRow
          label="Share my Runway numbers"
          text="When a question depends on your situation, the assistant may read a summary of your budget, balances, debts, portfolios and plans. Off by default."
          checked={s.ai.shareAppData}
          onChange={(shareAppData) => setAi({ shareAppData })}
        />
        <p className="mt-3 text-xs text-zinc-500">If the selected model declines a request for safety reasons, Anthropic may automatically retry it on another Claude model (server-side fallback). Conversations are saved encrypted on this device; start a new chat to clear one.</p>
      </Group>

      <Group title="Backup">
        <p className="mb-3 text-sm text-zinc-500">
          Data lives only on this device. Deleting the app or clearing website data erases it, so save a backup to Files or iCloud Drive now and then.
          {s.lastBackupAt ? ` Last backup: ${new Date(s.lastBackupAt).toLocaleDateString()}.` : ' You haven’t made a backup yet.'}
        </p>
        <p className="mb-3 text-xs text-zinc-500">
          An encrypted backup is protected by your PIN{store.pinLength < 6 ? '. Yours is 4–5 digits, so keep backup files somewhere private, or use Change PIN for a stronger 6-digit one' : ', so keep backup files somewhere private'}. The readable file has no protection at all.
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

      <p className="pb-6 text-center text-xs text-zinc-500">Runway · private, on-device · v2.0</p>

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
              This replaces ALL current data with the backup: {importing.data.expenses.length} expenses, {importing.data.goals.length} goals and {importing.data.checkIns.length} check-ins. Your current PIN stays the same.
            </Banner>
            {importing.notes.length > 0 && (
              <div className="mt-3" data-testid="import-notes">
                <Banner>
                  <b>Some entries were repaired:</b>
                  <ul className="mt-1 list-disc pl-5">
                    {importing.notes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </Banner>
              </div>
            )}
            <Button
              className="mt-4 w-full"
              onClick={() => {
                const d = importing.data
                // Keep current API keys when the backup has none (readable backups never include them).
                update((cur) => ({
                  ...d,
                  settings: {
                    ...d.settings,
                    apiKey: d.settings.apiKey || cur.settings.apiKey,
                    twelveDataKey: d.settings.twelveDataKey || cur.settings.twelveDataKey,
                    coingeckoKey: d.settings.coingeckoKey || cur.settings.coingeckoKey,
                    ai: { ...d.settings.ai, anthropicKey: d.settings.ai.anthropicKey || cur.settings.ai.anthropicKey },
                  },
                }))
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

/** Copy of the data without API keys, for readable exports. */
export function stripSecrets(d: AppData): AppData {
  return { ...d, settings: { ...d.settings, apiKey: '', twelveDataKey: '', coingeckoKey: '', ai: { ...d.settings.ai, anthropicKey: '' } } }
}

function ToggleRow({ label, text, checked, onChange }: { label: string; text: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-4">
      <span>
        <span className="block font-medium">{label}</span>
        <span className="text-sm text-zinc-500">{text}</span>
      </span>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </div>
  )
}

function KeyField({ name, purpose, signup, value, onSave, test }: { name: string; purpose: string; signup: string; value: string; onSave: (v: string) => void; test: (k: string) => Promise<string> }) {
  const [draft, setDraft] = useState('')
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null)
  const [busy, setBusy] = useState(false)
  async function save() {
    const k = draft.trim()
    if (!k) return
    setBusy(true)
    setStatus(null)
    try {
      const msg = await test(k)
      onSave(k)
      setDraft('')
      setStatus({ ok: true, msg })
    } catch (e) {
      setStatus({ ok: false, msg: e instanceof Error ? e.message : 'That key didn’t work.' })
    }
    setBusy(false)
  }
  return (
    <div className="mb-5 border-b border-zinc-100 pb-5 last:mb-0 last:border-0 last:pb-0 dark:border-zinc-800">
      <div className="mb-2 flex items-start justify-between gap-3">
        <span>
          <span className="block font-medium">{name}</span>
          <span className="text-sm text-zinc-500">{purpose}</span>
        </span>
        {value ? <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">Connected</span> : <ExtLink href={signup} className="-my-2.5 min-h-11 shrink-0 text-sm">Get a free key</ExtLink>}
      </div>
      {value ? (
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-sm text-zinc-500">••••{value.slice(-4)}</span>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              onSave('')
              setStatus(null)
            }}
          >
            Remove
          </Button>
        </div>
      ) : (
        <div className="flex gap-2">
          <input className={inputCls} type="password" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Paste key" aria-label={`${name} key`} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} maxLength={200} />
          <Button variant="secondary" disabled={!draft.trim() || busy} onClick={save}>
            {busy ? 'Testing…' : 'Save'}
          </Button>
        </div>
      )}
      {status && <p className={status.ok ? 'mt-2 text-sm text-emerald-700 dark:text-emerald-400' : 'mt-2 text-sm text-red-600'}>{status.msg}</p>}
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
