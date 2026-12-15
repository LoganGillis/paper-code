import type { IconColorId, IconName } from './icons'
import type { PageFormatId } from './page-formats'

export const RPC_CHANNEL = 'desktop:rpc'

export type PageType = 'markdown' | 'javascript' | 'typescript' | 'csv' | 'json'

export type Appearance = {
  icon: IconName
  iconColor: IconColorId
}

export type Space = Appearance & {
  id: string
  name: string
  secretsExposed: boolean
  createdAt: string
  updatedAt: string
}

export type PageSummary = Appearance & {
  id: string
  title: string
  type: PageType
  folderId: string | null
  sortOrder: number
  archived: boolean
  deletedAt: string | null
  locked: boolean
  spellcheck: boolean
  updatedAt: string
}

export type Page = PageSummary & {
  spaceId: string
  content: string
  description: string
  createdAt: string
  updatedAt: string
}

/** A saved version without its content: `size` is the content's length in characters. */
export type PageVersionInfo = {
  id: string
  pageId: string
  title: string
  size: number
  createdAt: string
}

export type PageVersion = PageVersionInfo & {
  content: string
  description: string
}

export type RunRecord = {
  id: string
  pageId: string
  language: 'javascript' | 'typescript'
  source: string
  logs: RunLog[]
  result?: string
  error?: string
  inputs: string
  createdAt: string
}

export type FolderNode = Appearance & {
  id: string
  name: string
  parentId: string | null
  sortOrder: number
  folders: FolderNode[]
  pages: PageSummary[]
}

export type SpaceTree = {
  space: Space
  folders: FolderNode[]
  pages: PageSummary[]
  archivedPages: PageSummary[]
  trashedPages: PageSummary[]
}

/** A folder row as `folders.delete` removed it. */
export type TrashedFolderRow = Appearance & {
  id: string
  name: string
  parentId: string | null
  sortOrder: number
  createdAt: string
}

/** A page that sat under a trashed folder: where it was filed and how. */
export type TrashedFolderPage = {
  id: string
  folderId: string
  sortOrder: number
  archived: boolean
  /** True when it was already in the trash; restoring the folder leaves it there. */
  trashed: boolean
  updatedAt: string
}

/** What `folders.delete` removed, enough for `folders.restore` to put all of it back. */
export type TrashedFolder = {
  spaceId: string
  /** The folder first, then its subfolders, parents before children. */
  folders: TrashedFolderRow[]
  pages: TrashedFolderPage[]
}

export type AppConfig = {
  name: string
  version: string
  isDev: boolean
  databasePath: string
  seededThisLaunch: boolean
}

export type UpdateStatus = {
  state: 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'ready' | 'error'
  currentVersion: string
  availableVersion?: string
  percent?: number
  error?: string
}

export type RunLog = {
  level: 'log' | 'info' | 'warn' | 'error'
  message: string
  kind?: 'text' | 'table' | 'object'
  table?: string[][]
  object?: unknown
}

/** The page types a script can save: `$csv.save` and `$json.save`. */
export type SavedPageType = 'csv' | 'json'

/** A page a run saved. */
export type SavedPage = {
  id: string
  spaceId: string
  title: string
  type: SavedPageType
  action: 'created' | 'replaced'
}

/** A page a run asked to save that was not written, and why. */
export type UnsavedPage = {
  title: string
  type: SavedPageType
  reason: string
}

export type RunResult = {
  logs: RunLog[]
  result?: string
  resultKind?: 'text' | 'table' | 'object'
  resultTable?: string[][]
  resultObject?: unknown
  error?: string
  /** Pages the run saved, in the order it first saved them. */
  saved?: SavedPage[]
  unsaved?: UnsavedPage[]
}

/** When a run started (epoch ms) and how long it took; `ms` is null while it is still running. */
export type RunTiming = { startedAt: number; ms: number | null }

export type OutputSnapshot = {
  key: string
  title: string
  accent: IconColorId
  run: RunResult | null
  running: boolean
  timing?: RunTiming | null
  /** The output docks beside a code editor, so its window offers the sides to dock on. */
  sides?: boolean
}

export type SecretSummary = {
  id: string
  key: string
  spaceId: string
  updatedAt: string
}

export type TabRef = {
  pageId: string
  spaceId: string
}

/** Files read for an import, and the ones that could not be read with the reason. */
export type PickedFiles = {
  files: Array<{ name: string; content: string }>
  skipped: Array<{ name: string; reason: string }>
}

export type AppApi = {
  app: {
    getConfig: () => Promise<AppConfig>
    pickCsv: () => Promise<{ name: string; content: string; type: 'csv' | 'json' } | null>
    /** Lets the user pick any number of files to import. Null when cancelled. */
    pickFiles: () => Promise<PickedFiles | null>
    /** Saves one page to a file the user picks: the path written, or null when cancelled. */
    exportPage: (input: { id: string; format?: PageFormatId }) => Promise<string | null>
    getUpdateStatus: () => Promise<UpdateStatus>
    checkForUpdates: () => Promise<UpdateStatus>
    quitAndInstall: () => Promise<void>
    addToDictionary: (input: { word: string }) => Promise<void>
  }
  spaces: {
    list: () => Promise<Space[]>
    create: (input: { name: string; icon?: IconName; iconColor?: IconColorId }) => Promise<Space>
    update: (input: {
      id: string
      name?: string
      icon?: IconName
      iconColor?: IconColorId
      secretsExposed?: boolean
    }) => Promise<Space>
    delete: (input: { id: string }) => Promise<void>
    duplicate: (input: { id: string }) => Promise<Space>
    getTree: (input: { id: string }) => Promise<SpaceTree>
    exportToFolder: (input: { id: string }) => Promise<string | null>
    importFromFolder: () => Promise<Space | null>
    exportBackup: () => Promise<string | null>
    importBackup: () => Promise<number | null>
  }
  folders: {
    create: (input: {
      spaceId: string
      parentId?: string | null
      name: string
    }) => Promise<FolderNode>
    update: (input: {
      id: string
      name?: string
      icon?: IconName
      iconColor?: IconColorId
    }) => Promise<FolderNode>
    /** Trashes the folder's pages and removes it; the result puts it back with `restore`. */
    delete: (input: { id: string }) => Promise<TrashedFolder>
    /** Undoes a `delete`: the same folders, and each page still in the trash back in its place. */
    restore: (input: TrashedFolder) => Promise<{ pages: number; missing: number }>
    /** Copies the folder next to itself, or into `parentId` before `beforeId` when given. */
    duplicate: (input: {
      id: string
      parentId?: string | null
      beforeId?: string | null
    }) => Promise<FolderNode>
    move: (input: {
      id: string
      parentId?: string | null
      beforeId?: string | null
    }) => Promise<void>
  }
  pages: {
    get: (input: { id: string }) => Promise<Page>
    create: (input: {
      spaceId: string
      folderId?: string | null
      type: PageType
      title: string
      content?: string
    }) => Promise<Page>
    /** Copies the page next to itself, or into `folderId` before `beforeId` when given. */
    duplicate: (input: {
      id: string
      folderId?: string | null
      beforeId?: string | null
    }) => Promise<Page>
    /** Makes a copy of the page as another type, next to it. */
    convert: (input: { id: string; to: PageType }) => Promise<Page>
    update: (input: {
      id: string
      title?: string
      content?: string
      description?: string
      type?: PageType
      archived?: boolean
      locked?: boolean
      spellcheck?: boolean
      icon?: IconName
      iconColor?: IconColorId
    }) => Promise<Page>
    delete: (input: { id: string }) => Promise<void>
    /** Takes the page out of the trash. An undo passes back what trashing it changed. */
    restore: (input: { id: string; archived?: boolean; updatedAt?: string }) => Promise<Page>
    purge: (input: { id: string }) => Promise<void>
    move: (input: {
      id: string
      folderId?: string | null
      beforeId?: string | null
    }) => Promise<void>
    /** Newest first, without content: load one with `getVersion`. */
    listVersions: (input: { id: string }) => Promise<PageVersionInfo[]>
    getVersion: (input: { id: string; versionId: string }) => Promise<PageVersion>
    restoreVersion: (input: { id: string; versionId: string }) => Promise<Page>
    snapshot: (input: { id: string }) => Promise<PageVersionInfo>
    listRuns: (input: { id: string }) => Promise<RunRecord[]>
  }
  run: {
    execute: (input: {
      language: 'javascript' | 'typescript'
      source: string
      spaceId: string
      pageId: string
    }) => Promise<RunResult>
  }
  secrets: {
    encryptionAvailable: () => Promise<boolean>
    list: (input: { spaceId: string }) => Promise<SecretSummary[]>
    create: (input: { spaceId: string; key: string; value: string }) => Promise<SecretSummary>
    update: (input: { id: string; key?: string; value?: string }) => Promise<SecretSummary>
    delete: (input: { id: string }) => Promise<void>
  }
}

export type RpcRequest = {
  path: string
  input?: unknown
}

export type RpcSuccess<T = unknown> = {
  ok: true
  data: T
}

export type RpcFailure = {
  ok: false
  error: { message: string }
}

export type RpcResult<T = unknown> = RpcSuccess<T> | RpcFailure
