import { useEffect, useId, useState, type ReactNode } from 'react'
import { centsToInput, toCents } from '../lib/money'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

/* ---------- Icons ---------- */
const paths: Record<string, string> = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  bills: 'M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4',
  goals: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  invest: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  settings:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  plus: 'M12 5v14M5 12h14',
  chevron: 'M9 6l6 6-6 6',
  close: 'M6 6l12 12M18 6 6 18',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  back: 'M15 6l-6 6 6 6',
  share: 'M12 3v12M8 7l4-4 4 4M5 12v8h14v-8',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3',
  check: 'M5 12l5 5L20 7',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
}
export function Icon({ name, className = 'size-6' }: { name: keyof typeof paths | string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}

/* ---------- Layout ---------- */
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx('rounded-3xl bg-white p-5 shadow-sm ring-1 ring-black/5 dark:bg-zinc-900 dark:ring-white/10', className)}>{children}</section>
}

export function ScreenHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 px-1 pb-4 pt-2">
      <div>
        {subtitle && <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">{subtitle}</p>}
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      </div>
      {action}
    </header>
  )
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export function Button({
  children,
  variant = 'primary',
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant }) {
  const v: Record<BtnVariant, string> = {
    primary: 'bg-emerald-600 text-white active:bg-emerald-700 disabled:bg-zinc-300 dark:disabled:bg-zinc-700',
    secondary: 'bg-zinc-100 text-zinc-900 active:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-100 dark:active:bg-zinc-700',
    ghost: 'text-emerald-700 active:bg-emerald-50 dark:text-emerald-400 dark:active:bg-zinc-800',
    danger: 'bg-red-50 text-red-700 active:bg-red-100 dark:bg-red-950/50 dark:text-red-400',
  }
  return (
    <button
      type="button"
      className={cx('tap inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl px-4 text-base font-semibold transition active:scale-[0.98]', v[variant], className)}
      {...rest}
    >
      {children}
    </button>
  )
}

export function IconButton({ icon, label, onClick, className }: { icon: string; label: string; onClick: () => void; className?: string }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className={cx('tap grid size-11 place-items-center rounded-full bg-zinc-100 active:scale-95 dark:bg-zinc-800', className)}>
      <Icon name={icon} className="size-5" />
    </button>
  )
}

/* ---------- Bottom sheet ---------- */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="fade-in absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="sheet-in relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-zinc-50 px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3 dark:bg-zinc-950">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold">{title}</h2>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </div>
        {children}
      </div>
    </div>
  )
}

/* ---------- Form fields ---------- */
export function Field({ label, children, hint }: { label: string; children: (id: string) => ReactNode; hint?: string }) {
  const id = useId()
  return (
    <div className="mb-4">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-zinc-600 dark:text-zinc-400">
        {label}
      </label>
      {children(id)}
      {hint && <p className="mt-1 text-xs text-zinc-500">{hint}</p>}
    </div>
  )
}

export const inputCls =
  'w-full rounded-2xl border-0 bg-white px-4 py-3 text-base ring-1 ring-black/10 outline-none focus:ring-2 focus:ring-emerald-500 dark:bg-zinc-900 dark:ring-white/10'

export function TextInput({ id, value, onChange, placeholder, autoFocus }: { id?: string; value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean }) {
  return <input id={id} className={inputCls} value={value} placeholder={placeholder} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} />
}

/** Money input that keeps its own text state and reports cents (null when empty/invalid). */
export function MoneyInput({
  id,
  cents,
  onChange,
  placeholder = '0',
  large,
  autoFocus,
  symbol = '$',
}: {
  id?: string
  cents: number | null
  onChange: (c: number | null) => void
  placeholder?: string
  large?: boolean
  autoFocus?: boolean
  symbol?: string
}) {
  const [text, setText] = useState(cents ? centsToInput(cents) : '')
  return (
    <div className={cx('flex items-center rounded-2xl bg-white ring-1 ring-black/10 focus-within:ring-2 focus-within:ring-emerald-500 dark:bg-zinc-900 dark:ring-white/10', large ? 'px-5 py-4' : 'px-4 py-3')}>
      <span className={cx('mr-1 text-zinc-400', large ? 'text-4xl font-semibold' : 'text-base')}>{symbol}</span>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        autoFocus={autoFocus}
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          const t = e.target.value.replace(/[^0-9.,]/g, '')
          setText(t)
          onChange(toCents(t))
        }}
        className={cx('w-full min-w-0 border-0 bg-transparent outline-none tabular-nums', large ? 'text-4xl font-semibold' : 'text-base')}
      />
    </div>
  )
}

export function Select<T extends string | number>({ id, value, onChange, options }: { id?: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <select
      id={id}
      className={cx(inputCls, 'appearance-none')}
      value={String(value)}
      onChange={(e) => {
        const o = options.find((x) => String(x.value) === e.target.value)
        if (o) onChange(o.value)
      }}
    >
      {options.map((o) => (
        <option key={String(o.value)} value={String(o.value)}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Segmented<T extends string | number>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-2xl bg-zinc-200/70 p-1 dark:bg-zinc-800">
      {options.map((o) => (
        <button
          type="button"
          role="radio"
          aria-checked={o.value === value}
          key={String(o.value)}
          onClick={() => onChange(o.value)}
          className={cx('tap min-h-10 flex-1 rounded-xl px-2 text-sm font-semibold transition', o.value === value ? 'bg-white shadow-sm dark:bg-zinc-600' : 'text-zinc-600 dark:text-zinc-400')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx('tap relative h-8 w-13 shrink-0 rounded-full transition', checked ? 'bg-emerald-500' : 'bg-zinc-300 dark:bg-zinc-700')}
    >
      <span className={cx('absolute top-1 size-6 rounded-full bg-white shadow transition-all', checked ? 'left-6' : 'left-1')} />
    </button>
  )
}

export function Slider({ id, value, min, max, step = 1, onChange }: { id?: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  return <input id={id} type="range" className="w-full accent-emerald-600" value={value} min={min} max={max} step={step} onChange={(e) => onChange(Number(e.target.value))} />
}

export function ProgressBar({ value, color = 'bg-emerald-500', label }: { value: number; color?: string; label: string }) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800" role="progressbar" aria-label={label} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('h-full rounded-full transition-all duration-700', color)} style={{ width: `${v}%` }} />
    </div>
  )
}

export function ProgressRing({ value, size = 64, children }: { value: number; size?: number; children?: ReactNode }) {
  const v = Math.max(0, Math.min(100, value))
  const r = (size - 8) / 2
  const c = 2 * Math.PI * r
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={6} fill="none" className="stroke-zinc-200 dark:stroke-zinc-800" />
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={6} fill="none" strokeLinecap="round" className="stroke-emerald-500 transition-all duration-700" strokeDasharray={c} strokeDashoffset={c - (v / 100) * c} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-2xl">{children}</div>
    </div>
  )
}

export function Banner({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'good'; children: ReactNode }) {
  const t = {
    info: 'bg-sky-50 text-sky-900 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:ring-sky-900',
    warn: 'bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900',
    good: 'bg-emerald-50 text-emerald-900 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900',
  }[tone]
  return <div className={cx('rounded-2xl p-4 text-sm leading-relaxed ring-1', t)}>{children}</div>
}

export function Row({ children, onClick, className }: { children: ReactNode; onClick?: () => void; className?: string }) {
  const cls = cx('flex w-full items-center gap-3 py-3 text-left', onClick && 'tap active:opacity-70', className)
  return onClick ? (
    <button type="button" onClick={onClick} className={cls}>
      {children}
    </button>
  ) : (
    <div className={cls}>{children}</div>
  )
}

/* ---------- Confetti (CSS only) ---------- */
export function Confetti({ run }: { run: number }) {
  const [pieces, setPieces] = useState<{ left: number; delay: number; color: string; dur: number; rot: number }[]>([])
  useEffect(() => {
    if (!run) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const colors = ['#10b981', '#f59e0b', '#3b82f6', '#ec4899', '#8b5cf6', '#14b8a6']
    setPieces(
      Array.from({ length: 70 }, () => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.4,
        color: colors[Math.floor(Math.random() * colors.length)],
        dur: 1.8 + Math.random() * 1.4,
        rot: Math.random() * 360,
      })),
    )
    const t = setTimeout(() => setPieces([]), 3600)
    return () => clearTimeout(t)
  }, [run])
  if (!pieces.length) return null
  return (
    <div className="pointer-events-none fixed inset-0 z-[60] overflow-hidden" aria-hidden="true">
      {pieces.map((p, i) => (
        <span
          key={i}
          className="confetti"
          style={{ left: `${p.left}%`, background: p.color, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, transform: `rotate(${p.rot}deg)` }}
        />
      ))}
    </div>
  )
}
