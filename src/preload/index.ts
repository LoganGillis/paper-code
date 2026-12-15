import { contextBridge, ipcRenderer, webFrame } from 'electron'
import {
  RPC_CHANNEL,
  type OutputSnapshot,
  type RpcRequest,
  type RpcResult,
  type UpdateStatus
} from '../shared/api'
import type { DockSide } from '../shared/output-dock'

const flushers = new Set<() => Promise<void>>()

// Main asks before a window closes or the app quits, then waits for `done` with its token.
ipcRenderer.on('paper:flush-saves', (_event, token: unknown) => {
  void Promise.allSettled([...flushers].map(async (flush) => flush())).then(() => {
    ipcRenderer.send('paper:flush-saves-done', token)
  })
})

const api = {
  onFlushSaves: (callback: () => Promise<void>): (() => void) => {
    flushers.add(callback)
    return () => {
      flushers.delete(callback)
    }
  },
  spelling: {
    isMisspelled: (word: string): boolean => webFrame.isWordMisspelled(word),
    suggestions: (word: string): string[] => webFrame.getWordSuggestions(word)
  },
  invoke: (path: string, input?: unknown): Promise<RpcResult> => {
    const request: RpcRequest = { path, input }
    return ipcRenderer.invoke(RPC_CHANNEL, request)
  },
  onCloseTab: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('paper:close-tab', listener)
    return () => {
      ipcRenderer.removeListener('paper:close-tab', listener)
    }
  },
  onUpdateStatus: (callback: (status: UpdateStatus) => void): (() => void) => {
    const listener = (_event: unknown, status: UpdateStatus): void => callback(status)
    ipcRenderer.on('paper:update-status', listener)
    return () => {
      ipcRenderer.removeListener('paper:update-status', listener)
    }
  },
  setTitle: (title: string): void => {
    ipcRenderer.send('paper:set-title', title)
  },
  openOutput: (snapshot: OutputSnapshot): Promise<void> =>
    ipcRenderer.invoke('paper:output-open', snapshot),
  updateOutput: (snapshot: OutputSnapshot): void => {
    ipcRenderer.send('paper:output-update', snapshot)
  },
  dockOutput: (key: string): Promise<void> => ipcRenderer.invoke('paper:output-dock', key),
  dockOutputSide: (side: DockSide): void => {
    ipcRenderer.send('paper:output-dock-side', side)
  },
  outputIsOpen: (key: string): Promise<boolean> => ipcRenderer.invoke('paper:output-is-open', key),
  outputHello: (): Promise<OutputSnapshot | null> => ipcRenderer.invoke('paper:output-hello'),
  clearOutput: (): void => {
    ipcRenderer.send('paper:output-clear')
  },
  closeWindow: (): void => {
    ipcRenderer.send('paper:close-window')
  },
  onOutputState: (callback: (snapshot: OutputSnapshot) => void): (() => void) => {
    const listener = (_event: unknown, snapshot: OutputSnapshot): void => callback(snapshot)
    ipcRenderer.on('paper:output-state', listener)
    return () => ipcRenderer.removeListener('paper:output-state', listener)
  },
  onOutputClosed: (callback: (key: string) => void): (() => void) => {
    const listener = (_event: unknown, key: string): void => callback(key)
    ipcRenderer.on('paper:output-closed', listener)
    return () => ipcRenderer.removeListener('paper:output-closed', listener)
  },
  onOutputCleared: (callback: (key: string) => void): (() => void) => {
    const listener = (_event: unknown, key: string): void => callback(key)
    ipcRenderer.on('paper:output-cleared', listener)
    return () => ipcRenderer.removeListener('paper:output-cleared', listener)
  },
  onOutputDockSide: (callback: (key: string, side: DockSide) => void): (() => void) => {
    const listener = (_event: unknown, key: string, side: DockSide): void => callback(key, side)
    ipcRenderer.on('paper:output-dock-side', listener)
    return () => ipcRenderer.removeListener('paper:output-dock-side', listener)
  }
}

// Sandboxed preload: only contextBridge and ipcRenderer are used, and nothing else is exposed.
try {
  contextBridge.exposeInMainWorld('api', api)
} catch (error) {
  console.error(error)
}
