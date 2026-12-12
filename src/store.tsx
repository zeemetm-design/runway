import { createContext, useContext } from 'react'
import type { AppData } from './types'

export interface Toast {
  id: number
  message: string
  undo?: () => void
}

export interface Store {
  data: AppData
  update: (fn: (d: AppData) => AppData) => void
  lock: () => void
  toast: (message: string, undo?: () => void) => void
  celebrate: () => void
  openCheckIn: (weekKey?: string) => void
  changePin: (newPin: string) => Promise<void>
  wipe: () => Promise<void>
  replaceVault: (vault: unknown) => Promise<void>
  exportVault: () => Promise<unknown>
  /** digits in the current PIN (for strength hints) */
  pinLength: number
}

export const StoreContext = createContext<Store | null>(null)

export function useStore(): Store {
  const s = useContext(StoreContext)
  if (!s) throw new Error('useStore outside provider')
  return s
}
