import { useEffect, useState } from 'react'
import { cx, Icon } from './ui'

interface Props {
  title: string
  subtitle?: string
  /** auto-submit at this length; when undefined, 4–6 digits with an OK key */
  length?: number
  onSubmit: (pin: string) => Promise<string | null> // returns an error message or null
  footer?: React.ReactNode
  lockedUntil?: number
}

export function PinPad({ title, subtitle, length, onSubmit, footer, lockedUntil = 0 }: Props) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [shake, setShake] = useState(false)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now())
  const max = length ?? 6
  const locked = lockedUntil > now

  useEffect(() => {
    if (!locked) return
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [locked])

  async function submit(p: string) {
    setBusy(true)
    const err = await onSubmit(p)
    setBusy(false)
    if (err) {
      setError(err)
      setShake(true)
      setTimeout(() => setShake(false), 450)
      setPin('')
    }
  }

  function press(d: string) {
    if (busy || locked) return
    setError(null)
    if (pin.length >= max) return
    const next = pin + d
    setPin(next)
    if (length && next.length === length) void submit(next)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1))
      else if (e.key === 'Enter' && !length && pin.length >= 4) void submit(pin)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9']
  const secs = Math.ceil((lockedUntil - now) / 1000)

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-between bg-gradient-to-b from-emerald-50 to-zinc-50 px-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-[calc(env(safe-area-inset-top)+3rem)] [@media(max-height:700px)]:pt-[calc(env(safe-area-inset-top)+1.25rem)] dark:from-emerald-950/40 dark:to-zinc-950">
      <div className="flex flex-col items-center text-center">
        <div className="mb-5 grid size-14 place-items-center rounded-2xl [@media(max-height:700px)]:mb-3 [@media(max-height:700px)]:size-12 bg-emerald-600 text-white shadow-lg shadow-emerald-600/30">
          <Icon name="lock" className="size-7" />
        </div>
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-xs text-sm text-zinc-600 dark:text-zinc-400">{subtitle}</p>}
        <div className={cx('mt-7 flex h-4 gap-4 [@media(max-height:700px)]:mt-5', shake && 'shake')} role="status" aria-live="polite" aria-label={`${pin.length} digits entered`}>
          {Array.from({ length: length ?? Math.max(4, pin.length) }, (_, i) => (
            <span key={i} className={cx('size-3.5 rounded-full border-2 border-emerald-600 transition', i < pin.length && 'bg-emerald-600 scale-110')} />
          ))}
        </div>
        <p className="mt-4 h-5 text-sm font-medium text-red-600 dark:text-red-400" role="alert">
          {locked ? `Too many tries. Wait ${secs}s.` : busy ? '' : error}
        </p>
        {busy && <p className="text-sm text-zinc-500">Checking…</p>}
      </div>

      <div className="grid w-full max-w-xs grid-cols-3 gap-4 [@media(max-height:700px)]:gap-3">
        {keys.map((k) => (
          <PadKey key={k} onClick={() => press(k)} disabled={locked}>
            {k}
          </PadKey>
        ))}
        {length ? (
          <span />
        ) : (
          <PadKey onClick={() => pin.length >= 4 && submit(pin)} disabled={pin.length < 4 || busy} label="Done" subtle>
            <Icon name="check" className="size-7" />
          </PadKey>
        )}
        <PadKey onClick={() => press('0')} disabled={locked}>
          0
        </PadKey>
        <PadKey onClick={() => setPin((p) => p.slice(0, -1))} label="Delete" subtle disabled={!pin}>
          <Icon name="back" className="size-7" />
        </PadKey>
      </div>
      <div className="min-h-10 text-center">{footer}</div>
    </div>
  )
}

function PadKey({ children, onClick, disabled, label, subtle }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; label?: string; subtle?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={cx(
        'tap mx-auto grid size-20 place-items-center rounded-full text-3xl font-medium [@media(max-height:700px)]:size-[4.25rem] [@media(max-height:700px)]:text-2xl transition active:scale-90 disabled:opacity-30',
        subtle ? 'text-zinc-600 dark:text-zinc-300' : 'bg-white/80 shadow-sm ring-1 ring-black/5 active:bg-emerald-100 dark:bg-zinc-800/80 dark:ring-white/10 dark:active:bg-zinc-700',
      )}
    >
      {children}
    </button>
  )
}
