import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { MAX_CENTS, centsToInput, toCents } from '../lib/money'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

/* ---------- Icons (24px stroke icons) ---------- */
const paths: Record<string, string> = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  bills: 'M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4',
  budget: 'M3 6h18v12H3zM3 10h18M7 15h3',
  goals: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  invest: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  pie: 'M21 12A9 9 0 1 1 12 3v9zM14 3.3A9 9 0 0 1 20.7 10H14z',
  markets: 'M4 19V9M9 19V5M14 19v-7M19 19V8M3 21h18',
  plan: 'M12 2l3 7h7l-5.5 4.5L18.5 21 12 16.5 5.5 21l2-7.5L2 9h7z',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  compass: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z',
  scale: 'M12 3v18M7 21h10M5 7h14M5 7l-3 6a3 3 0 0 0 6 0zM19 7l-3 6a3 3 0 0 0 6 0z',
  piggy: 'M19 10c1 0 2 .5 2 2v2h-2l-1 3h-3v-2H9v2H6l-1-3a6 6 0 0 1 4-9h5a5 5 0 0 1 5 5zM16 9h.01M2 10a2 2 0 0 0 2 2',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  debt: 'M2 7h20v12H2zM2 11h20M6 15h4',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8zM5 2l.6 1.4L7 4l-1.4.6L5 6l-.6-1.4L3 4l1.4-.6z',
  settings:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  chevron: 'M9 6l6 6-6 6',
  chevronDown: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M18 6 6 18',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  back: 'M15 6l-6 6 6 6',
  share: 'M12 3v12M8 7l4-4 4 4M5 12v8h14v-8',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3',
  check: 'M5 12l5 5L20 7',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  refresh: 'M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
  stop: 'M6 6h12v12H6z',
  alert: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  coins: 'M9 14a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM15.5 9.5A6 6 0 1 1 9.5 19',
  newspaper: 'M4 4h13v16H6a2 2 0 0 1-2-2zM17 8h3v10a2 2 0 0 1-2 2M8 8h5M8 12h5M8 16h3',
  star: 'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  wallet: 'M3 7a2 2 0 0 1 2-2h14v4M3 7v10a2 2 0 0 0 2 2h16V9H5a2 2 0 0 1-2-2zM17 14h.01',
}
export function Icon({ name, className = 'size-6' }: { name: keyof typeof paths | string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={paths[name] ?? paths.info} />
    </svg>
  )
}

/* ---------- Layout ---------- */
export function Card({ children, className, as: As = 'section' }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'article' }) {
  return <As className={cx('rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-zinc-800 dark:bg-zinc-900/70', className)}>{children}</As>
}

export function PageHeader({ title, subtitle, actions, back }: { title: string; subtitle?: ReactNode; actions?: ReactNode; back?: () => void }) {
  return (
    <header className="mb-5 flex items-start justify-between gap-3 pt-1">
      <div className="flex min-w-0 items-start gap-2">
        {back && (
          <button type="button" onClick={back} aria-label="Back" className="tap -ml-2 mt-0.5 grid size-10 shrink-0 place-items-center rounded-full text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">
            <Icon name="back" className="size-6" />
          </button>
        )}
        <div className="min-w-0">
          <h1 className="truncate text-[26px] font-semibold leading-tight tracking-tight sm:text-3xl">{title}</h1>
          {subtitle && <div className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">{subtitle}</div>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  )
}

/** Back-compat alias used by the original screens. */
export function ScreenHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return <PageHeader title={title} subtitle={subtitle} actions={action} />
}

export function SectionTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cx('mb-3 flex items-center justify-between gap-2', className)}>
      <h2 className="text-[15px] font-semibold tracking-tight">{children}</h2>
      {action}
    </div>
  )
}

export function Label({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('text-[13px] font-medium text-zinc-500 dark:text-zinc-400', className)}>{children}</div>
}

export function Stat({ label, value, sub, tone, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: 'up' | 'down' | null; className?: string }) {
  return (
    <div className={cx('min-w-0', className)}>
      <Label>{label}</Label>
      <div className="mt-1 truncate text-xl font-semibold tabular-nums tracking-tight sm:text-2xl">{value}</div>
      {sub && <div className={cx('mt-0.5 truncate text-xs', tone === 'up' ? 'text-emerald-600 dark:text-emerald-400' : tone === 'down' ? 'text-red-600 dark:text-red-400' : 'text-zinc-500')}>{sub}</div>}
    </div>
  )
}

export function Grid({ children, cols = 2, className }: { children: ReactNode; cols?: 2 | 3 | 4; className?: string }) {
  const c = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3', 4: 'grid-cols-2 lg:grid-cols-4' }[cols]
  return <div className={cx('grid gap-4', c, className)}>{children}</div>
}

/* ---------- Buttons ---------- */
type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
type BtnSize = 'sm' | 'md'
export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: BtnSize }) {
  const v: Record<BtnVariant, string> = {
    primary: 'bg-emerald-600 text-white shadow-sm hover:bg-emerald-700 active:bg-emerald-800 disabled:bg-zinc-300 disabled:text-zinc-500 disabled:shadow-none dark:disabled:bg-zinc-800',
    secondary: 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200 active:bg-zinc-300 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700',
    outline: 'border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-transparent dark:text-zinc-100 dark:hover:bg-zinc-800',
    ghost: 'text-emerald-700 hover:bg-emerald-50 active:bg-emerald-100 dark:text-emerald-400 dark:hover:bg-zinc-800',
    danger: 'bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-400 dark:hover:bg-red-950',
  }
  const s = size === 'sm' ? 'min-h-9 px-3 text-sm rounded-lg' : 'min-h-11 px-4 text-[15px] rounded-xl'
  return (
    <button type="button" className={cx('tap inline-flex items-center justify-center gap-2 font-semibold transition disabled:cursor-not-allowed active:scale-[0.98]', s, v[variant], className)} {...rest}>
      {children}
    </button>
  )
}

export function IconButton({ icon, label, onClick, className }: { icon: string; label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cx('tap grid size-10 place-items-center rounded-full bg-zinc-100 text-zinc-700 transition hover:bg-zinc-200 active:scale-95 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700', className)}
    >
      <Icon name={icon} className="size-5" />
    </button>
  )
}

/* ---------- Dialog: bottom sheet on phones, centered on larger screens ---------- */
export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  // Remember what had focus before the sheet rendered (an autoFocus field inside takes focus during commit).
  const openerRef = useRef<HTMLElement | null>(null)
  if (open && !openerRef.current && document.activeElement instanceof HTMLElement && !document.activeElement.closest('[role="dialog"]')) openerRef.current = document.activeElement
  useEffect(() => {
    if (!open) return
    // Focus moves into the sheet, stays there while it's open, and returns to whatever opened it.
    const opener = openerRef.current
    const panel = panelRef.current
    const focusables = () =>
      panel
        ? [...panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter(
            (el) => el.offsetParent !== null || el === document.activeElement,
          )
        : []
    const t = setTimeout(() => {
      if (panel && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true })
    }, 0)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return closeRef.current()
      if (e.key !== 'Tab' || !panel) return
      const f = focusables()
      if (!f.length) return e.preventDefault()
      const first = f[0]
      const last = f[f.length - 1]
      const active = document.activeElement
      if (e.shiftKey && (active === first || active === panel || !panel.contains(active))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (active === last || !panel.contains(active))) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    // Everything behind the sheet is hidden from screen readers and can't be focused or tapped.
    const root = document.getElementById('root')
    const sheets = Number(root?.dataset.sheets ?? 0) + 1
    if (root) {
      root.dataset.sheets = String(sheets)
      root.setAttribute('inert', '')
    }
    return () => {
      if (root) {
        const left = Number(root.dataset.sheets ?? 1) - 1
        root.dataset.sheets = String(left)
        if (left <= 0) root.removeAttribute('inert')
      }
      clearTimeout(t)
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      openerRef.current = null
      if (opener && opener.isConnected && opener !== document.body) opener.focus({ preventScroll: true })
    }
  }, [open])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="fade-in absolute inset-0 bg-zinc-950/50 backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={cx(
          'sheet-in relative max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl outline-none bg-zinc-50 px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3 shadow-2xl sm:rounded-2xl sm:pb-6 dark:bg-zinc-950 dark:ring-1 dark:ring-zinc-800',
          wide ? 'sm:max-w-2xl' : 'sm:max-w-lg',
        )}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-zinc-300 sm:hidden dark:bg-zinc-700" />
        <div className="mb-4 flex items-center justify-between gap-3 sm:pt-2">
          <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

/* ---------- Form fields ---------- */
export function Field({ label, children, hint }: { label: string; children: (id: string) => ReactNode; hint?: ReactNode }) {
  const id = useId()
  return (
    <div className="mb-4">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
        {label}
      </label>
      {children(id)}
      {hint && <p className="mt-1.5 text-xs leading-relaxed text-zinc-500">{hint}</p>}
    </div>
  )
}

export const inputCls =
  'w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-base outline-none transition placeholder:text-zinc-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 dark:border-zinc-700 dark:bg-zinc-900'

export function TextInput({ id, value, onChange, placeholder, autoFocus, maxLength }: { id?: string; value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; maxLength?: number }) {
  return <input id={id} className={inputCls} value={value} placeholder={placeholder} autoFocus={autoFocus} maxLength={maxLength ?? 120} onChange={(e) => onChange(e.target.value)} />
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
  cents: number | null | undefined
  onChange: (c: number | null) => void
  placeholder?: string
  large?: boolean
  autoFocus?: boolean
  symbol?: string
}) {
  const [text, setText] = useState(cents ? centsToInput(cents) : '')
  const invalid = text.trim() !== '' && toCents(text) === null
  const msg = !invalid ? '' : /[-−]/.test(text) ? 'Amounts can’t be negative.' : /\d{13,}/.test(text.replace(/[,.\s]/g, '')) || (Number(text.replace(/[^0-9.]/g, '')) || 0) > MAX_CENTS / 100 ? 'That’s more than the $1 billion limit.' : 'Enter an amount like 1,250.00'
  return (
    <div>
    <div
      className={cx(
        'flex items-center rounded-xl border bg-white transition focus-within:ring-4 dark:bg-zinc-900',
        invalid ? 'border-red-500 focus-within:ring-red-500/15' : 'border-zinc-300 focus-within:border-emerald-500 focus-within:ring-emerald-500/15 dark:border-zinc-700',
        large ? 'px-5 py-4' : 'px-3.5 py-2.5',
      )}
    >
      <span className={cx('mr-1 text-zinc-500', large ? 'text-4xl font-semibold' : 'text-base')}>{symbol}</span>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        autoFocus={autoFocus}
        placeholder={placeholder}
        value={text}
        maxLength={20}
        aria-invalid={invalid || undefined}
        onChange={(e) => {
          const t = e.target.value.replace(/[^0-9.,\-−\s$]/g, '')
          setText(t)
          onChange(toCents(t))
        }}
        className={cx('w-full min-w-0 border-0 bg-transparent tabular-nums outline-none', large ? 'text-4xl font-semibold' : 'text-base')}
      />
    </div>
    {invalid && (
      <p role="alert" className="mt-1.5 text-sm text-red-600 dark:text-red-400">
        {msg}
      </p>
    )}
    </div>
  )
}

/** Plain number input (shares, %, years). Reports null when empty or invalid. */
export function NumberInput({
  id,
  value,
  onChange,
  suffix,
  min,
  max,
  step = 'any',
  placeholder,
  decimals = true,
}: {
  id?: string
  value: number | null | undefined
  onChange: (v: number | null) => void
  suffix?: string
  min?: number
  max?: number
  step?: number | 'any'
  placeholder?: string
  decimals?: boolean
}) {
  const [text, setText] = useState(value === null || value === undefined ? '' : String(value))
  useEffect(() => {
    const parsed = Number(text)
    if (value !== undefined && value !== null && (text === '' || parsed !== value)) setText(String(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <div className="flex items-center rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 transition focus-within:border-emerald-500 focus-within:ring-4 focus-within:ring-emerald-500/15 dark:border-zinc-700 dark:bg-zinc-900">
      <input
        id={id}
        inputMode={decimals ? 'decimal' : 'numeric'}
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        maxLength={14}
        onChange={(e) => {
          const t = e.target.value.replace(decimals ? /[^0-9.\-]/g : /[^0-9\-]/g, '')
          setText(t)
          if (t === '' || t === '-' || t === '.') return onChange(null)
          let n = Number(t)
          if (!Number.isFinite(n)) return onChange(null)
          if (min !== undefined) n = Math.max(min, n)
          if (max !== undefined) n = Math.min(max, n)
          onChange(n)
        }}
        step={step}
        className="w-full min-w-0 border-0 bg-transparent text-base tabular-nums outline-none"
      />
      {suffix && <span className="ml-1 shrink-0 text-sm text-zinc-500">{suffix}</span>}
    </div>
  )
}

export function Select<T extends string | number>({ id, value, onChange, options }: { id?: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="relative">
      <select
        id={id}
        className={cx(inputCls, 'appearance-none pr-10')}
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
      <Icon name="chevronDown" className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-zinc-400" />
    </div>
  )
}

export function Segmented<T extends string | number>({ value, onChange, options, label, size = 'md' }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string; size?: 'sm' | 'md' }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-xl bg-zinc-200/70 p-1 dark:bg-zinc-800">
      {options.map((o) => (
        <button
          type="button"
          role="radio"
          aria-checked={o.value === value}
          key={String(o.value)}
          onClick={() => onChange(o.value)}
          className={cx(
            'tap flex-1 rounded-lg px-2 font-semibold transition',
            size === 'sm' ? 'min-h-8 text-xs' : 'min-h-10 text-sm',
            o.value === value ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-600 dark:text-white' : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Route-linked sub navigation (pill tabs). */
export function Tabs({ items, active, onSelect }: { items: { id: string; label: string }[]; active: string; onSelect: (id: string) => void }) {
  const ref = useRef<HTMLElement>(null)
  // Keep the current tab in view when the row is wider than the screen (e.g. Plan on a small phone).
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[aria-current="page"]')
    const nav = ref.current
    if (!el || !nav || nav.scrollWidth <= nav.clientWidth) return
    const left = el.offsetLeft - (nav.clientWidth - el.offsetWidth) / 2
    nav.scrollTo({ left: Math.max(0, left), behavior: 'auto' })
  }, [active])
  return (
    <nav ref={ref} aria-label="Section" className="no-scrollbar -mx-4 mb-5 flex gap-1 overflow-x-auto px-4 pb-1 [mask-image:linear-gradient(to_right,transparent,#000_1rem,#000_calc(100%-1.5rem),transparent)] sm:mx-0 sm:px-0 sm:[mask-image:none]">
      {items.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-current={active === t.id ? 'page' : undefined}
          onClick={() => onSelect(t.id)}
          className={cx(
            'tap min-h-10 shrink-0 rounded-full px-3.5 py-2 text-sm font-semibold transition',
            active === t.id ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'text-zinc-600 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800',
          )}
        >
          {t.label}
        </button>
      ))}
    </nav>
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
      className="tap group -my-2 -mr-1 inline-flex h-11 w-14 shrink-0 items-center justify-center rounded-full"
    >
      <span className={cx('relative h-7 w-12 rounded-full transition', checked ? 'bg-emerald-500' : 'bg-zinc-300 dark:bg-zinc-700')}>
        <span className={cx('absolute top-0.5 size-6 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
      </span>
    </button>
  )
}

export function Slider({ id, value, min, max, step = 1, onChange, label }: { id?: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; label?: string }) {
  return <input id={id} aria-label={label} type="range" className="w-full accent-emerald-600" value={value} min={min} max={max} step={step} onChange={(e) => onChange(Number(e.target.value))} />
}

export function ProgressBar({ value, color = 'bg-emerald-500', label, className }: { value: number; color?: string; label: string; className?: string }) {
  const v = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0))
  return (
    <div className={cx('h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800', className)} role="progressbar" aria-label={label} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('h-full rounded-full transition-all duration-700', color)} style={{ width: `${v}%` }} />
    </div>
  )
}

export function ProgressRing({ value, size = 64, children, stroke = 6 }: { value: number; size?: number; children?: ReactNode; stroke?: number }) {
  const v = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0))
  const r = (size - stroke - 2) / 2
  const c = 2 * Math.PI * r
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" className="stroke-zinc-200 dark:stroke-zinc-800" />
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" strokeLinecap="round" className="stroke-emerald-500 transition-all duration-700" strokeDasharray={c} strokeDashoffset={c - (v / 100) * c} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-2xl">{children}</div>
    </div>
  )
}

export function Banner({ tone = 'info', children, icon }: { tone?: 'info' | 'warn' | 'good' | 'error'; children: ReactNode; icon?: string }) {
  const t = {
    info: 'bg-sky-50 text-sky-950 border-sky-200 dark:bg-sky-950/30 dark:text-sky-100 dark:border-sky-900',
    warn: 'bg-amber-50 text-amber-950 border-amber-200 dark:bg-amber-950/30 dark:text-amber-100 dark:border-amber-900',
    good: 'bg-emerald-50 text-emerald-950 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-100 dark:border-emerald-900',
    error: 'bg-red-50 text-red-950 border-red-200 dark:bg-red-950/30 dark:text-red-100 dark:border-red-900',
  }[tone]
  const ic = icon ?? { info: 'info', warn: 'alert', good: 'check', error: 'alert' }[tone]
  return (
    <div className={cx('flex gap-3 rounded-xl border p-3.5 text-sm leading-relaxed', t)}>
      <Icon name={ic} className="mt-0.5 size-4 shrink-0 opacity-80" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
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

/* ---------- Data status ---------- */
export type DataKind = 'live' | 'delayed' | 'cached' | 'stale' | 'manual' | 'simulated' | 'estimate' | 'reference'
export function DataBadge({ kind, at, title }: { kind: DataKind; at?: number | null; title?: string }) {
  const map: Record<DataKind, [string, string]> = {
    live: ['Live', 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900'],
    delayed: ['May be delayed', 'bg-zinc-100 text-zinc-700 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-700'],
    cached: ['Cached', 'bg-zinc-100 text-zinc-700 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-700'],
    stale: ['Offline copy', 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-900'],
    manual: ['Manual', 'bg-zinc-100 text-zinc-700 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-700'],
    simulated: ['Simulated', 'bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:ring-violet-900'],
    estimate: ['Projection', 'bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:ring-sky-900'],
    reference: ['Reference', 'bg-zinc-100 text-zinc-700 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-700'],
  }
  const [text, cls] = map[kind]
  return (
    <span title={title} className={cx('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', cls)}>
      {kind === 'live' && <span className="size-1.5 rounded-full bg-emerald-500" />}
      {text}
      {at ? <span className="font-normal opacity-80">· {timeAgo(at)}</span> : null}
    </span>
  )
}

export function timeAgo(ms: number): string {
  const s = Math.round((Date.now() - ms) / 1000)
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.round(m / 60)
  if (h < 48) return `${h}h ago`
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function Delta({ pct, cents, currency = 'USD', className }: { pct?: number | null; cents?: number | null; currency?: string; className?: string }) {
  const v = pct ?? (cents !== undefined && cents !== null ? cents : null)
  if (v === null || v === undefined || !Number.isFinite(v)) return <span className={cx('text-zinc-500', className)}>—</span>
  const up = v > 0
  const flat = v === 0
  const text =
    pct !== undefined && pct !== null
      ? `${Math.abs(pct).toFixed(2)}%`
      : new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(Math.abs(cents ?? 0) / 100)
  return (
    <span className={cx('whitespace-nowrap tabular-nums font-medium', flat ? 'text-zinc-500' : up ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400', className)}>
      {flat ? '' : up ? '▲ ' : '▼ '}
      {text}
    </span>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse rounded-lg bg-zinc-200/80 dark:bg-zinc-800', className)} />
}

export function EmptyState({ icon = 'info', title, children, action }: { icon?: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-8 text-center">
      <div className="grid size-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
        <Icon name={icon} className="size-6" />
      </div>
      <h3 className="mt-3 font-semibold">{title}</h3>
      {children && <div className="mt-1 max-w-sm text-sm leading-relaxed text-zinc-500">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : String(error)
  return (
    <div className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/30 dark:text-red-200">
      <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
      <span className="flex-1">{msg}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="tap -my-3 -mr-2 inline-flex min-h-11 shrink-0 items-center px-3 font-semibold underline underline-offset-2">
          Retry
        </button>
      )}
    </div>
  )
}

export function Disclaimer({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <p className={cx('flex gap-2 text-xs leading-relaxed text-zinc-500', className)}>
      <Icon name="shield" className="mt-px size-3.5 shrink-0" />
      <span>{children ?? 'Educational information, not financial, tax or investment advice. Projections are estimates based on your assumptions, not guarantees. Verify important decisions with official sources or a qualified professional.'}</span>
    </p>
  )
}

export function Collapsible({ title, children, defaultOpen }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className="group border-b border-zinc-100 py-1 last:border-0 dark:border-zinc-800" open={defaultOpen}>
      <summary className="tap flex cursor-pointer list-none items-center justify-between gap-3 py-2.5 font-medium">
        <span>{title}</span>
        <Icon name="chevronDown" className="size-5 shrink-0 text-zinc-400 transition group-open:rotate-180" />
      </summary>
      <div className="pb-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">{children}</div>
    </details>
  )
}

export function ExtLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  if (!/^https?:\/\//.test(href)) return <span className={className}>{children}</span>
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cx('inline-flex items-center gap-0.5 font-medium text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-400', className)}>
      {children}
      <Icon name="external" className="size-3.5" />
    </a>
  )
}

export function Sparkline({ values, width = 80, height = 28, className }: { values: number[]; width?: number; height?: number; className?: string }) {
  if (values.length < 2) return <div style={{ width, height }} />
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * width},${height - 2 - ((v - min) / span) * (height - 4)}`).join(' ')
  const up = values[values.length - 1] >= values[0]
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden="true">
      <polyline points={pts} fill="none" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" className={up ? 'stroke-emerald-500' : 'stroke-red-500'} />
    </svg>
  )
}

/** Horizontal labelled bars (allocation, sectors). Values in %, 0–100. */
export function BarList({ items, format }: { items: { label: ReactNode; pct: number; color?: string; value?: ReactNode }[]; format?: (pct: number) => string }) {
  return (
    <ul className="space-y-2.5">
      {items.map((it, i) => (
        <li key={i}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2 truncate">
              {it.color && <span className="size-2.5 shrink-0 rounded-full" style={{ background: it.color }} />}
              <span className="truncate">{it.label}</span>
            </span>
            <span className="shrink-0 tabular-nums text-zinc-600 dark:text-zinc-300">
              {it.value !== undefined && <span className="mr-2 text-zinc-500">{it.value}</span>}
              {format ? format(it.pct) : `${it.pct.toFixed(1)}%`}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
            <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, it.pct))}%`, background: it.color ?? '#10b981' }} />
          </div>
        </li>
      ))}
    </ul>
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
        <span key={i} className="confetti" style={{ left: `${p.left}%`, background: p.color, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, transform: `rotate(${p.rot}deg)` }} />
      ))}
    </div>
  )
}
