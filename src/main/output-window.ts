import { BrowserWindow, ipcMain, type WebContents } from 'electron'
import type { OutputSnapshot } from '../shared/api'
import { isDockSide } from '../shared/output-dock'
import { createPaperWindow, loadRenderer } from './window'

type Slot = {
  key: string
  window: BrowserWindow
  owner: WebContents
}

const slots = new Map<string, Slot>()
const snapshots = new Map<string, OutputSnapshot>()

function slotFor(contents: WebContents): Slot | undefined {
  for (const slot of slots.values()) {
    if (!slot.window.isDestroyed() && slot.window.webContents.id === contents.id) return slot
  }
  return undefined
}

/** Only the window that opened an output window, or that window itself, may control it. */
function mayControl(slot: Slot, sender: WebContents): boolean {
  if (!slot.owner.isDestroyed() && slot.owner.id === sender.id) return true
  return !slot.window.isDestroyed() && slot.window.webContents.id === sender.id
}

function isSnapshot(value: unknown): value is OutputSnapshot {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as OutputSnapshot).key === 'string' &&
    (value as OutputSnapshot).key.length > 0
  )
}

function sendState(slot: Slot): void {
  const snapshot = snapshots.get(slot.key)
  if (!snapshot || slot.window.isDestroyed()) return
  slot.window.webContents.send('paper:output-state', snapshot)
}

function openSlot(key: string): Slot | undefined {
  const slot = slots.get(key)
  return slot && !slot.window.isDestroyed() ? slot : undefined
}

export function registerOutputWindows(): void {
  ipcMain.handle('paper:output-open', (event, snapshot: OutputSnapshot) => {
    if (!isSnapshot(snapshot) || slotFor(event.sender)) return
    const open = openSlot(snapshot.key)
    if (open) {
      if (!mayControl(open, event.sender)) return
      snapshots.set(snapshot.key, snapshot)
      sendState(open)
      open.window.show()
      open.window.focus()
      return
    }

    const parent = BrowserWindow.fromWebContents(event.sender)
    const win = createPaperWindow({
      title: snapshot.title ? `Output — ${snapshot.title}` : 'Output',
      width: 720,
      height: 520,
      minWidth: 480,
      minHeight: 320
    })
    if (parent) {
      const [x, y] = parent.getPosition()
      win.setPosition(x + 56, y + 48)
    }
    const owner = event.sender
    const slot: Slot = { key: snapshot.key, window: win, owner }
    slots.set(snapshot.key, slot)
    snapshots.set(snapshot.key, snapshot)
    const closeWithOwner = (): void => {
      if (!win.isDestroyed()) win.close()
    }
    owner.once('destroyed', closeWithOwner)
    win.on('closed', () => {
      if (slots.get(snapshot.key)?.window === win) {
        slots.delete(snapshot.key)
        snapshots.delete(snapshot.key)
      }
      if (!owner.isDestroyed()) {
        owner.removeListener('destroyed', closeWithOwner)
        owner.send('paper:output-closed', snapshot.key)
      }
    })
    loadRenderer(win, `paper=output&key=${encodeURIComponent(snapshot.key)}`)
  })

  ipcMain.on('paper:output-update', (event, snapshot: OutputSnapshot) => {
    if (!isSnapshot(snapshot) || slotFor(event.sender)) return
    const open = openSlot(snapshot.key)
    if (!open || !mayControl(open, event.sender)) return
    snapshots.set(snapshot.key, snapshot)
    sendState(open)
  })

  ipcMain.handle('paper:output-dock', (event, key: string) => {
    const slot = typeof key === 'string' ? slots.get(key) : undefined
    if (!slot || slot.window.isDestroyed() || !mayControl(slot, event.sender)) return
    slot.window.close()
  })

  // An output window picks where its output docks. The owner hears the side before the close.
  ipcMain.on('paper:output-dock-side', (event, side: unknown) => {
    const slot = slotFor(event.sender)
    if (!slot || !isDockSide(side)) return
    if (!slot.owner.isDestroyed()) slot.owner.send('paper:output-dock-side', slot.key, side)
    slot.window.close()
  })

  ipcMain.handle('paper:output-is-open', (event, key: string) => {
    const slot = typeof key === 'string' ? slots.get(key) : undefined
    return Boolean(slot && !slot.window.isDestroyed() && mayControl(slot, event.sender))
  })

  ipcMain.handle('paper:output-hello', (event) => {
    const slot = slotFor(event.sender)
    if (!slot) return null
    return snapshots.get(slot.key) ?? null
  })

  ipcMain.on('paper:output-clear', (event) => {
    const slot = slotFor(event.sender)
    if (!slot) return
    const current = snapshots.get(slot.key)
    if (!current) return
    const next: OutputSnapshot = { ...current, run: null, running: false, timing: null }
    snapshots.set(slot.key, next)
    sendState(slot)
    if (!slot.owner.isDestroyed()) slot.owner.send('paper:output-cleared', slot.key)
  })

  ipcMain.on('paper:close-window', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win) win.close()
  })
}
