import { useEffect, useState } from 'react'
import type { NWCategory, NWItem } from '../../types'
import { useStore } from '../../store'
import { uid } from '../../lib/money'
import { NW_CATEGORY } from '../../lib/finance/networth'
import { Button, Field, Icon, MoneyInput, NumberInput, Select, Sheet, TextInput } from '../../components/ui'

const CATS = Object.keys(NW_CATEGORY) as NWCategory[]

/** Add / edit a manual account balance or debt. `restrict` limits the category choices. */
export function NWItemForm({ open, onClose, item, restrict, defaultCategory }: { open: boolean; onClose: () => void; item?: NWItem | null; restrict?: 'asset' | 'liability' | NWCategory[]; defaultCategory?: NWCategory }) {
  const { update, toast, data } = useStore()
  const [name, setName] = useState('')
  const [category, setCategory] = useState<NWCategory>('checking')
  const [balance, setBalance] = useState<number | null>(null)
  const [rate, setRate] = useState<number | null>(null)
  const [minPay, setMinPay] = useState<number | null>(null)
  const [target, setTarget] = useState<number | null>(null)
  const [k, setK] = useState(0)

  useEffect(() => {
    if (!open) return
    setName(item?.name ?? '')
    setCategory(item?.category ?? defaultCategory ?? (restrict === 'liability' ? 'credit_card' : Array.isArray(restrict) ? restrict[0] : 'checking'))
    setBalance(item?.balanceCents ?? null)
    setRate(item?.ratePct ?? null)
    setMinPay(item?.minPaymentCents ?? null)
    setTarget(item?.targetCents ?? null)
    setK((x) => x + 1)
  }, [open, item, restrict, defaultCategory])

  const options = CATS.filter((c) => (Array.isArray(restrict) ? restrict.includes(c) : restrict ? NW_CATEGORY[c].kind === restrict : true))
  const kind = NW_CATEGORY[category].kind
  const isCash = category === 'checking' || category === 'savings' || category === 'hysa'
  const valid = balance !== null && balance >= 0

  function save() {
    if (!valid || balance === null) return
    const next: NWItem = {
      id: item?.id ?? uid(),
      name: name.trim() || NW_CATEGORY[category].label,
      kind,
      category,
      balanceCents: balance,
      ratePct: rate ?? undefined,
      minPaymentCents: kind === 'liability' ? (minPay ?? undefined) : undefined,
      targetCents: isCash ? (target ?? undefined) : undefined,
      updatedAt: Date.now(),
    }
    update((d) => ({ ...d, netWorth: { ...d.netWorth, items: item ? d.netWorth.items.map((x) => (x.id === next.id ? next : x)) : [...d.netWorth.items, next] } }))
    toast(item ? 'Updated' : 'Added')
    onClose()
  }

  function remove() {
    if (!item) return
    const before = data.netWorth.items
    update((d) => ({ ...d, netWorth: { ...d.netWorth, items: d.netWorth.items.filter((x) => x.id !== item.id) } }))
    toast(`Removed ${item.name}`, () => update((d) => ({ ...d, netWorth: { ...d.netWorth, items: before } })))
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title={item ? `Edit ${item.name}` : kind === 'liability' ? 'Add a debt' : 'Add an account'}>
      <div key={k}>
        <Field label="Type">{(id) => <Select id={id} value={category} onChange={setCategory} options={options.map((c) => ({ value: c, label: `${NW_CATEGORY[c].emoji} ${NW_CATEGORY[c].label}` }))} />}</Field>
        <Field label="Nickname" hint="No account numbers needed, just a name you’ll recognise.">
          {(id) => <TextInput id={id} value={name} onChange={setName} placeholder={kind === 'liability' ? 'e.g. Visa card' : 'e.g. Ally savings'} />}
        </Field>
        <Field label={kind === 'liability' ? 'Amount owed' : 'Current balance / value'}>{(id) => <MoneyInput id={id} cents={balance} onChange={setBalance} />}</Field>
        {(kind === 'liability' || isCash) && (
          <Field label={kind === 'liability' ? 'Interest rate (APR)' : 'Interest rate (APY)'} hint={kind === 'liability' ? 'Find it on your statement.' : 'Optional. Used for interest projections.'}>
            {(id) => <NumberInput id={id} value={rate} onChange={setRate} min={0} max={100} suffix="%" placeholder={kind === 'liability' ? '22.9' : '4.0'} />}
          </Field>
        )}
        {kind === 'liability' && <Field label="Minimum monthly payment">{(id) => <MoneyInput id={id} cents={minPay} onChange={setMinPay} />}</Field>}
        {isCash && <Field label="Savings target (optional)">{(id) => <MoneyInput id={id} cents={target} onChange={setTarget} />}</Field>}
        <div className="mt-2 flex gap-3">
          {item && (
            <Button variant="danger" onClick={remove}>
              <Icon name="trash" className="size-4" /> Remove
            </Button>
          )}
          <Button className="flex-1" disabled={!valid} onClick={save}>
            {item ? 'Save' : 'Add'}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
