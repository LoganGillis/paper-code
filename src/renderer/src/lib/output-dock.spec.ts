import { describe, expect, it } from 'vitest'
import {
  BOTTOM_SIZE_KEY,
  COLLAPSED_KEY,
  DEFAULT_PREFS,
  DOCK_KEY,
  MIN_EDITOR_HEIGHT,
  MIN_EDITOR_WIDTH,
  MIN_OUTPUT_HEIGHT,
  MIN_OUTPUT_WIDTH,
  SIDE_SIZE_KEY,
  SPLITTER,
  clampSize,
  createOutputPrefs,
  dragSize,
  effectiveDock,
  fitsBeside,
  isCollapseKey,
  keyDelta,
  readOutputPrefs,
  readSize,
  sizeLimits,
  type KeyLike,
  type PrefsStorage
} from './output-dock'

function memory(initial: Record<string, string> = {}): PrefsStorage & {
  data: Record<string, string>
} {
  const data = { ...initial }
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value
    }
  }
}

const key = (k: string, mods: Partial<KeyLike> = {}): KeyLike => ({
  key: k,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...mods
})

describe('output prefs', () => {
  it('defaults anything missing or malformed', () => {
    expect(readOutputPrefs(memory())).toEqual(DEFAULT_PREFS)
    expect(
      readOutputPrefs(
        memory({
          [DOCK_KEY]: 'top',
          [BOTTOM_SIZE_KEY]: 'tall',
          [SIDE_SIZE_KEY]: '12',
          [COLLAPSED_KEY]: 'yes'
        })
      )
    ).toEqual(DEFAULT_PREFS)
  })

  it('reads stored choices and keeps the older bottom height', () => {
    const prefs = readOutputPrefs(
      memory({
        [DOCK_KEY]: 'left',
        [BOTTOM_SIZE_KEY]: '200',
        [SIDE_SIZE_KEY]: '420.6',
        [COLLAPSED_KEY]: '1'
      })
    )
    expect(prefs).toMatchObject({ dock: 'left', bottom: 200, side: 421, collapsed: true })
  })

  it('survives storage that throws', () => {
    const broken: PrefsStorage = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('full')
      }
    }
    const store = createOutputPrefs(broken)
    expect(store.get()).toEqual(DEFAULT_PREFS)
    store.set({ dock: 'right' })
    expect(store.get().dock).toBe('right')
  })

  it('writes only what changed and tells listeners once', () => {
    const storage = memory()
    const store = createOutputPrefs(storage)
    let calls = 0
    const off = store.subscribe(() => {
      calls += 1
    })
    store.set({ dock: 'right', side: 333.4 })
    store.set({ dock: 'right' })
    expect(calls).toBe(1)
    expect(storage.data).toEqual({ [DOCK_KEY]: 'right', [SIDE_SIZE_KEY]: '333' })
    storage.data[DOCK_KEY] = 'left'
    store.reload()
    expect(store.get().dock).toBe('left')
    expect(calls).toBe(2)
    off()
    store.set({ collapsed: true })
    expect(calls).toBe(2)
  })

  it('caps sizes read back', () => {
    expect(readSize('99999', 144, 88)).toBe(4000)
    expect(readSize('  ', 144, 88)).toBe(144)
  })
})

describe('docking', () => {
  const wide = { width: 1200, height: 700 }
  const narrow = { width: MIN_EDITOR_WIDTH + SPLITTER + MIN_OUTPUT_WIDTH - 1, height: 700 }

  it('falls back to the bottom when a side dock does not fit', () => {
    expect(fitsBeside(null)).toBe(true)
    expect(fitsBeside(narrow)).toBe(false)
    expect(effectiveDock('left', narrow)).toBe('bottom')
    expect(effectiveDock('right', wide)).toBe('right')
    expect(effectiveDock('bottom', wide)).toBe('bottom')
  })

  it('leaves the editor its minimum', () => {
    expect(sizeLimits('bottom', wide)).toEqual({
      min: MIN_OUTPUT_HEIGHT,
      max: 700 - SPLITTER - MIN_EDITOR_HEIGHT
    })
    expect(sizeLimits('left', wide).max).toBe(1200 - SPLITTER - MIN_EDITOR_WIDTH)
    expect(clampSize('right', 5000, wide)).toBe(1200 - SPLITTER - MIN_EDITOR_WIDTH)
    expect(clampSize('right', 10, wide)).toBe(MIN_OUTPUT_WIDTH)
    // A pane too short for both keeps the output's minimum.
    expect(clampSize('bottom', 300, { width: 800, height: 150 })).toBe(MIN_OUTPUT_HEIGHT)
  })

  it('grows the output when the splitter moves toward the editor', () => {
    expect(dragSize('bottom', 200, 0, -30)).toBe(230)
    expect(dragSize('left', 300, 40, 0)).toBe(340)
    expect(dragSize('right', 300, 40, 0)).toBe(260)
    expect(keyDelta('bottom', 'ArrowUp')).toBeGreaterThan(0)
    expect(keyDelta('left', 'ArrowRight')).toBeGreaterThan(0)
    expect(keyDelta('right', 'ArrowRight')).toBeLessThan(0)
    expect(keyDelta('right', 'ArrowUp')).toBeNull()
  })

  it('collapses on Cmd+J on a Mac and Ctrl+J elsewhere', () => {
    expect(isCollapseKey(key('j', { metaKey: true }), true)).toBe(true)
    expect(isCollapseKey(key('J', { metaKey: true }), true)).toBe(true)
    expect(isCollapseKey(key('j', { ctrlKey: true }), true)).toBe(false)
    expect(isCollapseKey(key('j', { ctrlKey: true }), false)).toBe(true)
    expect(isCollapseKey(key('j', { ctrlKey: true, shiftKey: true }), false)).toBe(false)
    expect(isCollapseKey(key('k', { metaKey: true }), true)).toBe(false)
  })
})
