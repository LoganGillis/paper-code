import { useSyncExternalStore } from 'react'
import {
  PREF_KEYS,
  createOutputPrefs,
  type OutputPrefs,
  type OutputPrefsStore
} from '@/lib/output-dock'

let store: OutputPrefsStore | null = null

/** The window's one set of output choices. Other Paper windows share the storage behind it. */
export function outputPrefs(): OutputPrefsStore {
  if (store) return store
  const next = createOutputPrefs(window.localStorage)
  store = next
  // A pop-out window toggling wrap, say, reaches the docked panels through storage.
  window.addEventListener?.('storage', (event) => {
    if (event.key === null || PREF_KEYS.includes(event.key)) next.reload()
  })
  // An output window asks to dock on a side just before it closes.
  window.api?.onOutputDockSide?.((_key, side) => next.set({ dock: side }))
  return next
}

const subscribe = (listener: () => void): (() => void) => outputPrefs().subscribe(listener)
const snapshot = (): OutputPrefs => outputPrefs().get()

/** The app-wide output choices: dock side, sizes, collapsed, wrap, and follow. */
export function useOutputPrefs(): OutputPrefs {
  return useSyncExternalStore(subscribe, snapshot)
}

export function setOutputPrefs(patch: Partial<OutputPrefs>): void {
  outputPrefs().set(patch)
}
