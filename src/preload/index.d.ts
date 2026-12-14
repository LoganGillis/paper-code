import type { OutputSnapshot, RpcResult, UpdateStatus } from '../shared/api'

declare global {
  interface Window {
    api: {
      /** Runs `callback` (with any others) before the window closes or the app quits. */
      onFlushSaves: (callback: () => Promise<void>) => () => void
      spelling: {
        isMisspelled: (word: string) => boolean
        suggestions: (word: string) => string[]
      }
      invoke: (path: string, input?: unknown) => Promise<RpcResult>
      onCloseTab: (callback: () => void) => () => void
      onUpdateStatus: (callback: (status: UpdateStatus) => void) => () => void
      setTitle: (title: string) => void
      /** Removed from the preload (always undefined). Delete once the editor uses `spelling`. */
      onSpellContext?: (
        callback: (payload: { misspelledWord: string; suggestions: string[] }) => void
      ) => () => void
      openOutput: (snapshot: OutputSnapshot) => Promise<void>
      updateOutput: (snapshot: OutputSnapshot) => void
      dockOutput: (key: string) => Promise<void>
      outputIsOpen: (key: string) => Promise<boolean>
      outputHello: () => Promise<OutputSnapshot | null>
      clearOutput: () => void
      closeWindow: () => void
      onOutputState: (callback: (snapshot: OutputSnapshot) => void) => () => void
      onOutputClosed: (callback: (key: string) => void) => () => void
      onOutputCleared: (callback: (key: string) => void) => () => void
    }
  }
}

export {}
