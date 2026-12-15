import type { Page, RunLog, RunResult, SavedPageType } from '../../shared/api'
import type { FolderRef, SpaceRef } from '../../shared/helpers/csv'

export const RUN_TIMEOUT_MS = 8_000

export type RunContext = {
  page: Page
  pages: Page[]
  spaces?: SpaceRef[]
  folders?: FolderRef[]
  secrets?: Record<string, string>
}

export type RunRequest = {
  language: 'javascript' | 'typescript'
  source: string
  context: RunContext
}

/** Calls the sandbox makes to the host. Only JSON strings cross this line. */
export type BridgeCall =
  | { op: 'main' }
  | { op: 'page'; kind: 'csv' | 'json' | 'module'; spec: string; from: string }
  | { op: 'save'; type: SavedPageType; title: string; content: string }
  | { op: 'log'; log: RunLog }
  | { op: 'timer'; id: number; ms: number }
  | { op: 'clearTimer'; id: number }
  | { op: 'done'; result: Omit<RunResult, 'logs'> }

export type MainInfo = { code: string; pageId: string; secrets: Record<string, string> }

export type LoadedPage = {
  id: string
  title: string
  type: string
  /** Raw content for CSV and JSON, compiled CommonJS for scripts. */
  content: string
}

/** What a `save` call answers: the page a later read finds, or null when nothing was shadowed. */
export type SavedReply = { id: string } | null

export type BridgeReply = { value?: unknown; error?: string }

/** The function the host hands to the prelude. It never throws. */
export type Bridge = (call: string) => string

/** Global the prelude leaves for the host, which takes its functions and deletes it. */
export const HOOKS_GLOBAL = '__paperHost'
export const BRIDGE_GLOBAL = '__paperBridge'
/** File name the prelude runs under; its frames are left out of printed stacks. */
export const PRELUDE_FILE = 'paper-helpers.js'

/** Functions the host calls in the sandbox. */
export type Hooks = {
  /** Runs the script. */
  main: () => void
  /** Settles a synchronous result once pending jobs have run. */
  flush: () => void
  /** Runs the timer with this id. */
  fire: (id: number) => void
}
