import { isDockSide, type DockSide } from '@shared/output-dock'

export const DOCK_KEY = 'paper.outputDock'
/** The bottom dock's height. The name is older than docking. */
export const BOTTOM_SIZE_KEY = 'paper.consoleHeight'
export const SIDE_SIZE_KEY = 'paper.outputWidth'
export const COLLAPSED_KEY = 'paper.outputCollapsed'
export const WRAP_KEY = 'paper.outputWrap'
export const FOLLOW_KEY = 'paper.outputFollow'

export const SPLITTER = 7
export const MIN_OUTPUT_HEIGHT = 88
export const MIN_EDITOR_HEIGHT = 120
export const MIN_OUTPUT_WIDTH = 280
export const MIN_EDITOR_WIDTH = 300
export const DEFAULT_BOTTOM = 144
export const DEFAULT_SIDE = 380
/** How far one arrow key moves the splitter. */
export const KEY_STEP = 16

const MAX_STORED_SIZE = 4000

/** The space the editor and the output share. */
export type Box = { width: number; height: number }

export type OutputPrefs = {
  dock: DockSide
  /** Preferred height when docked at the bottom. */
  bottom: number
  /** Preferred width when docked left or right. */
  side: number
  collapsed: boolean
  wrap: boolean
  follow: boolean
}

export const DEFAULT_PREFS: OutputPrefs = {
  dock: 'bottom',
  bottom: DEFAULT_BOTTOM,
  side: DEFAULT_SIDE,
  collapsed: false,
  wrap: true,
  follow: false
}

export function readDock(raw: string | null): DockSide {
  return isDockSide(raw) ? raw : DEFAULT_PREFS.dock
}

/** A stored size, or `fallback` when it is missing, not a number, or below `min`. */
export function readSize(raw: string | null, fallback: number, min: number): number {
  const value = raw === null || raw.trim() === '' ? Number.NaN : Number(raw)
  if (!Number.isFinite(value) || value < min) return fallback
  return Math.min(MAX_STORED_SIZE, Math.round(value))
}

export function readFlag(raw: string | null, fallback: boolean): boolean {
  if (raw === '1') return true
  if (raw === '0') return false
  return fallback
}

/** True when the pane has room for the editor and the output side by side. */
export function fitsBeside(box: Box | null): boolean {
  return !box || box.width >= MIN_EDITOR_WIDTH + SPLITTER + MIN_OUTPUT_WIDTH
}

/** Where the panel sits in a pane of this size: a side dock falls back to the bottom. */
export function effectiveDock(dock: DockSide, box: Box | null): DockSide {
  return dock === 'bottom' || fitsBeside(box) ? dock : 'bottom'
}

/** The smallest and largest the output may be, leaving the editor its own minimum. */
export function sizeLimits(side: DockSide, box: Box | null): { min: number; max: number } {
  const min = side === 'bottom' ? MIN_OUTPUT_HEIGHT : MIN_OUTPUT_WIDTH
  if (!box) return { min, max: MAX_STORED_SIZE }
  const room =
    side === 'bottom'
      ? box.height - SPLITTER - MIN_EDITOR_HEIGHT
      : box.width - SPLITTER - MIN_EDITOR_WIDTH
  return { min, max: Math.max(min, Math.floor(room)) }
}

export function clampSize(side: DockSide, size: number, box: Box | null): number {
  const { min, max } = sizeLimits(side, box)
  return Math.min(max, Math.max(min, Math.round(size)))
}

/** The size after dragging the splitter by (`dx`, `dy`): toward the editor grows the output. */
export function dragSize(side: DockSide, start: number, dx: number, dy: number): number {
  if (side === 'bottom') return start - dy
  return side === 'left' ? start + dx : start - dx
}

/** How an arrow key on the splitter changes the size, or null for any other key. */
export function keyDelta(side: DockSide, key: string): number | null {
  const grow = side === 'bottom' ? 'ArrowUp' : side === 'left' ? 'ArrowRight' : 'ArrowLeft'
  const shrink = side === 'bottom' ? 'ArrowDown' : side === 'left' ? 'ArrowLeft' : 'ArrowRight'
  if (key === grow) return KEY_STEP
  if (key === shrink) return -KEY_STEP
  return null
}

export function defaultSize(side: DockSide): number {
  return side === 'bottom' ? DEFAULT_BOTTOM : DEFAULT_SIDE
}

export type KeyLike = {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
}

/** ⌘J on a Mac, Ctrl+J elsewhere: collapse or expand the output. */
export function isCollapseKey(event: KeyLike, mac: boolean): boolean {
  if (event.altKey || event.shiftKey || event.key.toLowerCase() !== 'j') return false
  return mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
}

export type PrefsStorage = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

const flag = (value: boolean): string => (value ? '1' : '0')

const WRITERS: {
  [K in keyof OutputPrefs]: [key: string, text: (value: OutputPrefs[K]) => string]
} = {
  dock: [DOCK_KEY, (value) => value],
  bottom: [BOTTOM_SIZE_KEY, (value) => String(Math.round(value))],
  side: [SIDE_SIZE_KEY, (value) => String(Math.round(value))],
  collapsed: [COLLAPSED_KEY, flag],
  wrap: [WRAP_KEY, flag],
  follow: [FOLLOW_KEY, flag]
}

export const PREF_KEYS: readonly string[] = Object.values(WRITERS).map(([key]) => key)

/** The stored choices, with a default for anything missing or malformed. */
export function readOutputPrefs(storage: PrefsStorage): OutputPrefs {
  const get = (key: string): string | null => {
    try {
      return storage.getItem(key)
    } catch {
      return null
    }
  }
  return {
    dock: readDock(get(DOCK_KEY)),
    bottom: readSize(get(BOTTOM_SIZE_KEY), DEFAULT_BOTTOM, MIN_OUTPUT_HEIGHT),
    side: readSize(get(SIDE_SIZE_KEY), DEFAULT_SIDE, MIN_OUTPUT_WIDTH),
    collapsed: readFlag(get(COLLAPSED_KEY), DEFAULT_PREFS.collapsed),
    wrap: readFlag(get(WRAP_KEY), DEFAULT_PREFS.wrap),
    follow: readFlag(get(FOLLOW_KEY), DEFAULT_PREFS.follow)
  }
}

export type OutputPrefsStore = {
  get: () => OutputPrefs
  subscribe: (listener: () => void) => () => void
  set: (patch: Partial<OutputPrefs>) => void
  /** Reads storage again, after another window wrote to it. */
  reload: () => void
}

function same(a: OutputPrefs, b: OutputPrefs): boolean {
  return (Object.keys(WRITERS) as Array<keyof OutputPrefs>).every((name) => a[name] === b[name])
}

/** One set of output choices for every pane in a window, kept in `storage`. */
export function createOutputPrefs(storage: PrefsStorage): OutputPrefsStore {
  let state = readOutputPrefs(storage)
  const listeners = new Set<() => void>()
  const publish = (next: OutputPrefs): void => {
    if (same(state, next)) return
    state = next
    for (const listener of [...listeners]) listener()
  }
  return {
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    set: (patch) => {
      const next = { ...state, ...patch }
      for (const name of Object.keys(patch) as Array<keyof OutputPrefs>) {
        if (next[name] === state[name]) continue
        const [key, text] = WRITERS[name] as [string, (value: unknown) => string]
        try {
          storage.setItem(key, text(next[name]))
        } catch {
          // Storage is full or unavailable: the choice still applies until the window closes.
        }
      }
      publish(next)
    },
    reload: () => publish(readOutputPrefs(storage))
  }
}
