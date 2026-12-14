import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { IconColorId, IconName } from '@shared/icons'
import type {
  Page,
  PageType,
  SavedPage,
  Space,
  SpaceTree,
  TabRef,
  TrashedFolder
} from '@shared/api'
import { lockedMessage } from '@shared/locks'
import { api } from '@/lib/rpc'
import { DESK_PAGE_ID, buildDeskPage, isDeskPageId } from '@/lib/desk'
import { GUIDE_PAGE_ID, buildGuidePage, isGuidePageId, isKnownGuidePage } from '@/lib/guide'
import { buildGuideDataPages, isGuideDataPageId } from '@shared/guide-data'
import { jsonFileContent, resolveJsonPaste } from '@/lib/json-actions'
import { useJsonPreview } from '@/lib/json-preview'
import { clearError, errorText, showError, showUndo } from '@/lib/notify'
import { toast } from 'sonner'
import {
  createTreeHistory,
  groupActions,
  type HistoryResult,
  type TreeAction
} from '@/lib/tree-history'
import {
  appearanceAction,
  archiveAction,
  folderAppearedAction,
  lockAction,
  moveAction,
  pageAppearedAction,
  quoted,
  renameFolderAction,
  renamePageAction,
  renameSpaceAction,
  trashFolderAction,
  trashPageAction,
  type TreeEffects
} from '@/lib/tree-actions'
import { placeOf, type Place } from '@/lib/tree-nav'
import { defaultPageTitle, displayTitle } from '@shared/titles'
import {
  NAME_MAX,
  PAGE_TITLE_MAX,
  collectPages,
  findAnyPage,
  findFolderNode,
  folderInTree,
  folderWithin,
  pageState,
  pagesInFolder,
  patchTreePage,
  spaceOfFolder,
  spaceOfPage
} from '@/lib/pages'
import { readIdList, readTabRef, readTabRefs } from '@/lib/stored'
import {
  blockPageId,
  blockText,
  buildBlockPage,
  findRunBlock,
  isBlockPageId,
  parseBlockPageId,
  writeRunBlock
} from '@/lib/run-block'
import { flushPage } from '@/lib/page-panes'
import { findFolder } from '@/lib/move-targets'
import { PAGE_TYPE_NAMES } from '@/lib/page-info'
import { reportImport } from '@/lib/import-files'
import { convertPageContent } from '@shared/page-convert'
import { planClipboardPage, planImport, type SkippedFile } from '@shared/import-files'
import type { PickedFiles } from '@shared/api'

/** Page tooling: each tree change returns what it made or moved, so it can be undone. */
export type WorkspaceTools = {
  /** Closes these tabs at once; the desk stays. When the open page closes, `focus` opens next. */
  closeTabs: (pageIds: string[], focus?: string) => void
  /** Saves open edits, then makes a copy as `to` next to the page and opens it. */
  convertPage: (id: string, to: PageType) => Promise<Page | null>
  movePageTo: (
    id: string,
    folderId: string | null
  ) => Promise<{ id: string; from: string | null; to: string | null } | null>
  moveFolderTo: (
    id: string,
    parentId: string | null
  ) => Promise<{ id: string; from: string | null; to: string | null } | null>
  /** Makes pages from read files in a space (and folder), then says what was skipped and why. */
  importFiles: (
    spaceId: string,
    folderId: string | null | undefined,
    picked: PickedFiles
  ) => Promise<{ created: Page[]; skipped: SkippedFile[] }>
  /** Asks for files, then imports them. Null when the dialog is cancelled. */
  importFromDialog: (
    spaceId: string,
    folderId?: string | null
  ) => Promise<{ created: Page[]; skipped: SkippedFile[] } | null>
  /** A new page from the clipboard, its type read from the text. */
  createPageFromClipboard: (spaceId: string, options?: SelectPageOptions) => Promise<Page | null>
}

export type SelectPageOptions = {
  newTab?: boolean
  /** Where a new page goes; leave it out for the selected folder in that space. */
  folderId?: string | null
}

const SPACE_KEY = 'paper.spaceId'
const PAGE_KEY = 'paper.activePageId'
const TABS_KEY = 'paper.tabs'
const OPEN_SPACES_KEY = 'paper.openSpaces'
const BESIDE_KEY = 'paper.beside'
const PINNED_KEY = 'paper.pinnedTabs'

function pinDesk(tabs: TabRef[], hostSpace: string): TabRef[] {
  const rest = tabs.filter((tab) => !isDeskPageId(tab.pageId))
  return [{ pageId: DESK_PAGE_ID, spaceId: hostSpace }, ...rest]
}

function isLockedPageId(id: string): boolean {
  return isGuidePageId(id) || isDeskPageId(id) || isGuideDataPageId(id) || isBlockPageId(id)
}

function blockLanguage(node: { attrs?: Record<string, unknown> }): 'javascript' | 'typescript' {
  return node.attrs?.language === 'typescript' ? 'typescript' : 'javascript'
}

/** Main rejects longer names; say so here instead of showing its validation error. */
function tooLong(value: string, max: number, what: string): boolean {
  if (value.length <= max) return false
  showError(`${what} can be at most ${max} characters.`)
  return true
}

type WorkspaceContextValue = {
  ready: boolean
  spaces: Space[]
  trees: Record<string, SpaceTree>
  spaceId: string | null
  page: Page | null
  pagesById: Record<string, Page>
  tabs: TabRef[]
  openSpaceIds: string[]
  activeFolderId: string | null
  selectSpace: (id: string) => void
  toggleSpace: (id: string) => void
  selectPage: (id: string, spaceId: string, options?: SelectPageOptions) => Promise<void>
  openGuide: () => void
  openDesk: () => void
  openRunBlock: (input: {
    pageId: string
    spaceId: string
    blockId: string
    language: 'javascript' | 'typescript'
    source: string
    newTab?: boolean
  }) => void
  /** Writes a run block back into its page; false (after showing why) when it could not. */
  saveBlockContent: (
    parentId: string,
    blockId: string,
    patch: { source?: string; language?: 'javascript' | 'typescript' }
  ) => Promise<boolean>
  preserveEditorFocus: boolean
  closeTab: (pageId: string) => void
  beside: TabRef | null
  paneFocus: 'main' | 'beside'
  setPaneFocus: (focus: 'main' | 'beside') => void
  openBeside: (id: string, spaceId: string) => Promise<void>
  closeBeside: () => void
  exportSpace: (id: string) => Promise<void>
  importSpace: () => Promise<void>
  movePage: (input: {
    id: string
    folderId?: string | null
    beforeId?: string | null
  }) => Promise<boolean>
  moveFolder: (input: {
    id: string
    parentId?: string | null
    beforeId?: string | null
  }) => Promise<boolean>
  showArchived: boolean
  setShowArchived: (value: boolean) => void
  showTrash: boolean
  setShowTrash: (value: boolean) => void
  archivePage: (id: string) => Promise<void>
  unarchivePage: (id: string) => Promise<void>
  restorePage: (id: string) => Promise<void>
  purgePage: (id: string) => Promise<void>
  pinnedTabIds: string[]
  togglePinTab: (pageId: string) => void
  exportBackup: () => Promise<void>
  importBackup: () => Promise<void>
  /** Snapshots the page once its queued saves have landed; false (after showing why) on failure. */
  flushSave: (id: string) => Promise<boolean>
  updatePageFlags: (id: string, flags: { locked?: boolean; spellcheck?: boolean }) => Promise<void>
  /** The restored page, or null (after showing why) when it could not be restored. */
  restorePageVersion: (id: string, versionId: string) => Promise<Page | null>
  /** Bumped for a page whose stored text changed outside its editor, so open panes reload it. */
  pageReloads: Record<string, number>
  /** Refreshes the sidebar and open panes after a run saved pages. */
  reloadSavedPages: (saved: SavedPage[]) => Promise<void>
  changePageType: (id: string, type: PageType) => Promise<void>
  selectFolder: (spaceId: string, folderId: string | null) => void
  createSpace: (name: string) => Promise<void>
  /** Resolves to the new folder's id, or null when it could not be made. */
  createFolder: (spaceId: string, name: string, parentId?: string | null) => Promise<string | null>
  /** The new page, or null (after showing why) when it could not be made. */
  createPage: (
    spaceId: string,
    type: PageType,
    title: string,
    content?: string,
    options?: SelectPageOptions
  ) => Promise<Page | null>
  importCsv: (spaceId: string, options?: SelectPageOptions) => Promise<void>
  /** Reloads a space's sidebar tree, e.g. after a page was made outside these actions. */
  refreshTree: (spaceId: string) => Promise<SpaceTree | null>
  pasteJsonFromClipboard: (spaceId: string, options?: SelectPageOptions) => Promise<void>
  duplicateSpace: (id: string) => Promise<void>
  /** Copies a folder next to itself, or to `place` (a paste). Resolves to the copy's id. */
  duplicateFolder: (id: string, place?: Place) => Promise<string | null>
  /** Copies a page next to itself, or puts it at `place` (a paste). Opens it unless pasted. */
  duplicatePage: (id: string, place?: Place, open?: boolean) => Promise<string | null>
  renameSpace: (id: string, name: string) => Promise<void>
  renameFolder: (id: string, name: string) => Promise<void>
  /** False (after showing why) when the title was not saved. */
  renamePage: (id: string, title: string) => Promise<boolean>
  /** False (after showing why) when the content was not saved. */
  savePageContent: (id: string, content: string) => Promise<boolean>
  /** False (after showing why) when the description was not saved. */
  savePageDescription: (id: string, description: string) => Promise<boolean>
  updateSpaceAppearance: (
    id: string,
    appearance: { icon: IconName; iconColor: IconColorId }
  ) => Promise<void>
  setSpaceSecretsExposed: (id: string, exposed: boolean) => Promise<void>
  updateFolderAppearance: (
    id: string,
    appearance: { icon: IconName; iconColor: IconColorId }
  ) => Promise<void>
  updatePageAppearance: (
    id: string,
    appearance: { icon: IconName; iconColor: IconColorId }
  ) => Promise<void>
  runningPageIds: string[]
  setPageRunning: (id: string, running: boolean) => void
  deleteSpace: (id: string) => Promise<void>
  deleteFolder: (id: string) => Promise<void>
  deletePage: (id: string) => Promise<void>
  tools: WorkspaceTools
  /**
   * Adds a step to the sidebar's undo history. Call it after the change has landed, with
   * `undo`/`redo` that call the RPCs directly (not the workspace actions, which record again)
   * and throw when they cannot apply. See `lib/tree-actions.ts` for examples.
   */
  record: (action: TreeAction) => void
  undoTree: () => Promise<HistoryResult>
  redoTree: () => Promise<HistoryResult>
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

export function WorkspaceProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [ready, setReady] = useState(false)
  const preview = useJsonPreview()
  // Each piece of state has a ref that is updated first, so actions read the latest value
  // and never run side effects inside state updaters.
  const [spaces, setSpaces] = useState<Space[]>([])
  const spacesRef = useRef<Space[]>([])
  const [trees, setTrees] = useState<Record<string, SpaceTree>>({})
  const treesRef = useRef<Record<string, SpaceTree>>({})
  const [spaceId, setSpaceId] = useState<string | null>(null)
  const spaceIdRef = useRef<string | null>(null)
  const [page, setPage] = useState<Page | null>(null)
  const pageRef = useRef<Page | null>(null)
  const [pagesById, setPagesById] = useState<Record<string, Page>>({})
  const pagesByIdRef = useRef<Record<string, Page>>({})
  const [tabs, setTabs] = useState<TabRef[]>([])
  const tabsRef = useRef<TabRef[]>([])
  const [openSpaceIds, setOpenSpaceIds] = useState<string[]>([])
  const openSpacesRef = useRef<string[]>([])
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null)
  const activeFolderRef = useRef<string | null>(null)
  const [runningPageIds, setRunningPageIds] = useState<string[]>([])
  const [preserveEditorFocus, setPreserveEditorFocus] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [showTrash, setShowTrash] = useState(false)
  const [pinnedTabIds, setPinnedTabIds] = useState<string[]>(() =>
    readIdList(window.localStorage.getItem(PINNED_KEY))
  )
  const pinnedRef = useRef(pinnedTabIds)
  const [beside, setBeside] = useState<TabRef | null>(null)
  const besideRef = useRef<TabRef | null>(null)
  const [paneFocus, setPaneFocus] = useState<'main' | 'beside'>('main')
  const writes = useRef(new Map<string, Promise<void>>())
  const selecting = useRef(0)
  const booted = useRef(false)
  const history = useMemo(() => createTreeHistory(), [])
  /** The step each created page recorded, so an Undo on its toast takes that step back. */
  const appeared = useRef(new Map<string, TreeAction>())

  const setPageRunning = useCallback((id: string, running: boolean) => {
    setRunningPageIds((current) => {
      if (running) return current.includes(id) ? current : [...current, id]
      return current.filter((item) => item !== id)
    })
  }, [])

  const hostSpace = useCallback(
    (): string => spaceIdRef.current ?? spacesRef.current[0]?.id ?? '',
    []
  )

  const commitTabs = useCallback((next: TabRef[]) => {
    tabsRef.current = next
    setTabs(next)
    window.localStorage.setItem(TABS_KEY, JSON.stringify(next))
  }, [])

  const commitBeside = useCallback((next: TabRef | null) => {
    besideRef.current = next
    setBeside(next)
    if (next) {
      window.localStorage.setItem(BESIDE_KEY, JSON.stringify(next))
    } else {
      window.localStorage.removeItem(BESIDE_KEY)
      setPaneFocus('main')
    }
  }, [])

  const commitOpenSpaces = useCallback((next: string[]) => {
    openSpacesRef.current = next
    setOpenSpaceIds(next)
    window.localStorage.setItem(OPEN_SPACES_KEY, JSON.stringify(next))
  }, [])

  const openSpace = useCallback(
    (id: string) => {
      if (!openSpacesRef.current.includes(id)) commitOpenSpaces([...openSpacesRef.current, id])
    },
    [commitOpenSpaces]
  )

  const commitTrees = useCallback((next: Record<string, SpaceTree>) => {
    treesRef.current = next
    setTrees(next)
  }, [])

  const setFolder = useCallback((folderId: string | null) => {
    activeFolderRef.current = folderId
    setActiveFolderId(folderId)
  }, [])

  /** Makes `next` the current space. A selected folder never carries over from another space. */
  const enterSpace = useCallback(
    (next: string | null, folderId?: string | null) => {
      const changed = next !== spaceIdRef.current
      spaceIdRef.current = next
      setSpaceId(next)
      if (next) window.localStorage.setItem(SPACE_KEY, next)
      if (folderId !== undefined) setFolder(folderId)
      else if (changed) setFolder(null)
    },
    [setFolder]
  )

  const showPage = useCallback((next: Page) => {
    pageRef.current = next
    setPage(next)
  }, [])

  const storePage = useCallback(
    (next: Page) => {
      pagesByIdRef.current = { ...pagesByIdRef.current, [next.id]: next }
      setPagesById(pagesByIdRef.current)
      if (pageRef.current?.id === next.id) showPage(next)
    },
    [showPage]
  )

  /** Stores a page returned by a metadata change, keeping the text this window already has. */
  const storeMeta = useCallback(
    (updated: Page) => {
      const cached = pagesByIdRef.current[updated.id]
      storePage(
        cached ? { ...updated, content: cached.content, description: cached.description } : updated
      )
    },
    [storePage]
  )

  const patchPage = useCallback(
    (id: string, patch: Partial<Page>) => {
      const cached = pagesByIdRef.current[id]
      if (cached) {
        storePage({ ...cached, ...patch })
        return
      }
      const current = pageRef.current
      if (current?.id === id) showPage({ ...current, ...patch })
    },
    [showPage, storePage]
  )

  const dropPages = useCallback((ids: string[]) => {
    if (!ids.some((id) => id in pagesByIdRef.current)) return
    const next = { ...pagesByIdRef.current }
    for (const id of ids) delete next[id]
    pagesByIdRef.current = next
    setPagesById(next)
  }, [])

  /** Runs `task` after the writes already queued for page `id`, so they land in order. */
  const queueWrite = useCallback(<T,>(id: string, task: () => Promise<T>): Promise<T> => {
    const before = writes.current.get(id) ?? Promise.resolve()
    const run = before.then(task)
    const tail = run.then(
      () => undefined,
      () => undefined
    )
    writes.current.set(id, tail)
    void tail.then(() => {
      if (writes.current.get(id) === tail) writes.current.delete(id)
    })
    return run
  }, [])

  /** Bumps a page's `updatedAt` in its tree so the desk's Recent list follows edits. */
  const touchTree = useCallback(
    (updated: Page) => {
      const tree = treesRef.current[updated.spaceId]
      if (!tree) return
      const next = patchTreePage(tree, updated.id, { updatedAt: updated.updatedAt })
      if (next !== tree) commitTrees({ ...treesRef.current, [updated.spaceId]: next })
    },
    [commitTrees]
  )

  const refreshTree = useCallback(
    async (id: string): Promise<SpaceTree | null> => {
      try {
        const next = await api.spaces.getTree({ id })
        commitTrees({ ...treesRef.current, [id]: next })
        return next
      } catch (cause) {
        showError(errorText(cause, 'Could not refresh the sidebar'))
        return null
      }
    },
    [commitTrees]
  )

  const refreshSpaces = useCallback(async () => {
    const list = await api.spaces.list()
    const loaded = await Promise.all(list.map((space) => api.spaces.getTree({ id: space.id })))
    const nextTrees: Record<string, SpaceTree> = {}
    for (const tree of loaded) nextTrees[tree.space.id] = tree
    spacesRef.current = list
    setSpaces(list)
    commitTrees(nextTrees)
    return { list, trees: nextTrees }
  }, [commitTrees])

  const record = useCallback((action: TreeAction) => history.record(action), [history])

  /** Steps the sidebar's history and says what happened in a short toast. */
  const stepTree = useCallback(
    async (direction: 'undo' | 'redo', entry?: TreeAction): Promise<HistoryResult> => {
      const result = entry
        ? await history.undoEntry(entry)
        : await (direction === 'undo' ? history.undo() : history.redo())
      const id = 'paper-tree-history'
      if (result.status === 'empty') {
        if (!entry) toast(direction === 'undo' ? 'Nothing to undo' : 'Nothing to redo', { id })
      } else if (result.status === 'dropped') {
        toast(`Could not ${direction} that. ${result.reason}`, { id })
      } else {
        toast(`${direction === 'undo' ? 'Undone' : 'Redone'}: ${result.action.label}`, { id })
      }
      return result
    },
    [history]
  )
  const undoTree = useCallback(() => stepTree('undo'), [stepTree])
  const redoTree = useCallback(() => stepTree('redo'), [stepTree])

  const openDesk = useCallback(() => {
    const host = hostSpace()
    const desk = buildDeskPage(host)
    storePage(desk)
    showPage(desk)
    setFolder(null)
    window.localStorage.setItem(PAGE_KEY, DESK_PAGE_ID)
    commitTabs(pinDesk(tabsRef.current, host))
  }, [commitTabs, hostSpace, setFolder, showPage, storePage])

  const rememberGuideData = useCallback(
    (host: string) => {
      for (const extra of buildGuideDataPages(host)) storePage(extra)
    },
    [storePage]
  )

  /** The tabs after showing `id`: it replaces the current tab unless asked for a new one. */
  const placeTab = useCallback(
    (id: string, nextSpaceId: string, newTab: boolean): TabRef[] => {
      const current = tabsRef.current
      if (isDeskPageId(id) || current.some((tab) => tab.pageId === id)) {
        return pinDesk(current, nextSpaceId)
      }
      const activeId = pageRef.current?.id
      const canReplace = Boolean(
        activeId &&
        !isDeskPageId(activeId) &&
        !newTab &&
        !pinnedRef.current.includes(activeId) &&
        current.some((tab) => tab.pageId === activeId)
      )
      if (!canReplace || !activeId) {
        return pinDesk([...current, { pageId: id, spaceId: nextSpaceId }], nextSpaceId)
      }
      // A block page reads and writes the page it opened from, so that one stays cached.
      if (parseBlockPageId(id)?.pageId !== activeId) dropPages([activeId])
      return pinDesk(
        current.map((tab) =>
          tab.pageId === activeId ? { pageId: id, spaceId: nextSpaceId } : tab
        ),
        nextSpaceId
      )
    },
    [dropPages]
  )

  /** Like `selectPage`, but throws when the page cannot be opened. */
  const openPage = useCallback(
    async (id: string, nextSpaceId: string, options?: SelectPageOptions) => {
      const ticket = ++selecting.current
      const newTab = Boolean(options?.newTab)
      const active = document.activeElement
      setPreserveEditorFocus(
        Boolean(
          active?.closest('.cm-editor') ||
          active?.closest('.tiptap') ||
          (active instanceof HTMLInputElement && active.getAttribute('aria-label') === 'Page title')
        )
      )
      if (isGuidePageId(id)) {
        const host =
          nextSpaceId && !isGuidePageId(nextSpaceId) && !isDeskPageId(nextSpaceId)
            ? nextSpaceId
            : hostSpace()
        if (!host) return
        const guide = buildGuidePage(host, id)
        const nextTabs = placeTab(id, host, newTab)
        storePage(guide)
        rememberGuideData(host)
        showPage(guide)
        if (besideRef.current?.pageId === id) commitBeside(null)
        window.localStorage.setItem(PAGE_KEY, id)
        commitTabs(nextTabs)
        return
      }
      if (isDeskPageId(id)) {
        openDesk()
        return
      }
      const block = parseBlockPageId(id)
      if (block) {
        let parent = pagesByIdRef.current[block.pageId]
        if (!parent && isGuidePageId(block.pageId)) {
          const host = hostSpace()
          parent = buildGuidePage(host, block.pageId)
          storePage(parent)
          rememberGuideData(host)
        }
        if (!parent) {
          await writes.current.get(block.pageId)
          parent = await api.pages.get({ id: block.pageId })
          if (ticket !== selecting.current) return
          storePage(parent)
        }
        // openRunBlock stores the block as the inline editor shows it; the cached parent may
        // not have that text yet.
        const fromDoc = findRunBlock(parent.content, block.blockId)
        const next =
          pagesByIdRef.current[id] ??
          (fromDoc
            ? buildBlockPage(parent, block.blockId, blockLanguage(fromDoc), blockText(fromDoc))
            : buildBlockPage(parent, block.blockId, 'javascript', ''))
        const nextTabs = placeTab(id, parent.spaceId, newTab)
        storePage(next)
        showPage(next)
        if (besideRef.current?.pageId === block.pageId) commitBeside(null)
        window.localStorage.setItem(PAGE_KEY, id)
        commitTabs(nextTabs)
        return
      }
      const cached = pagesByIdRef.current[id]
      let next = cached
      if (!next) {
        // A save still on its way for this page lands before it is read back.
        await writes.current.get(id)
        next = await api.pages.get({ id })
        if (ticket !== selecting.current) return
      }
      const nextTabs = placeTab(id, nextSpaceId, newTab)
      if (!cached) storePage(next)
      showPage(next)
      enterSpace(nextSpaceId, next.folderId)
      setPaneFocus('main')
      if (besideRef.current?.pageId === id) commitBeside(null)
      window.localStorage.setItem(PAGE_KEY, id)
      commitTabs(nextTabs)
      openSpace(nextSpaceId)
    },
    [
      commitBeside,
      commitTabs,
      enterSpace,
      hostSpace,
      openDesk,
      openSpace,
      placeTab,
      rememberGuideData,
      showPage,
      storePage
    ]
  )

  const selectPage = useCallback(
    async (id: string, nextSpaceId: string, options?: SelectPageOptions) => {
      try {
        await openPage(id, nextSpaceId, options)
      } catch (cause) {
        showError(errorText(cause, 'Could not open the page'))
      }
    },
    [openPage]
  )

  /** Home from a Guide page; else the Guide tab already open; else the home in a new tab. */
  const openGuide = useCallback(() => {
    const host = hostSpace()
    if (!host) return
    const active = pageRef.current
    if (active && isGuidePageId(active.id)) {
      void selectPage(GUIDE_PAGE_ID, active.spaceId)
      return
    }
    const open = tabsRef.current.find((tab) => isGuidePageId(tab.pageId))
    void selectPage(open?.pageId ?? GUIDE_PAGE_ID, open?.spaceId ?? host, { newTab: !open })
  }, [hostSpace, selectPage])

  const openRunBlock = useCallback(
    (input: {
      pageId: string
      spaceId: string
      blockId: string
      language: 'javascript' | 'typescript'
      source: string
      newTab?: boolean
    }) => {
      const parent = pagesByIdRef.current[input.pageId]
      const host: Page = parent ?? {
        id: input.pageId,
        spaceId: input.spaceId,
        folderId: null,
        title: 'Untitled',
        type: 'markdown',
        content: '',
        description: '',
        icon: 'FileText',
        iconColor: 'slate',
        sortOrder: 0,
        archived: false,
        deletedAt: null,
        locked: false,
        spellcheck: false,
        createdAt: '',
        updatedAt: ''
      }
      storePage(buildBlockPage(host, input.blockId, input.language, input.source))
      void selectPage(blockPageId(input.pageId, input.blockId), input.spaceId, {
        newTab: input.newTab
      })
    },
    [selectPage, storePage]
  )

  const saveBlockContent = useCallback(
    async (
      parentId: string,
      blockId: string,
      patch: { source?: string; language?: 'javascript' | 'typescript' }
    ): Promise<boolean> => {
      if (isLockedPageId(parentId)) return false
      return queueWrite(parentId, async () => {
        try {
          const parent = pagesByIdRef.current[parentId] ?? (await api.pages.get({ id: parentId }))
          if (parent.locked) {
            showError(lockedMessage(parent.title, 'change'))
            return false
          }
          const nextContent = writeRunBlock(parent.content, blockId, patch)
          if (!nextContent) {
            showError('This block is no longer in its page.')
            return false
          }
          const updated = await api.pages.update({ id: parentId, content: nextContent })
          storePage(updated)
          touchTree(updated)
          const block = findRunBlock(updated.content, blockId)
          if (block) {
            storePage(buildBlockPage(updated, blockId, blockLanguage(block), blockText(block)))
          }
          return true
        } catch (cause) {
          showError(errorText(cause, 'Could not save the block'))
          return false
        }
      })
    },
    [queueWrite, storePage, touchTree]
  )

  /** Closes what shows pages that are gone: their tabs, block tabs, and the beside pane. */
  const forgetPages = useCallback(
    (ids: string[]) => {
      const gone = new Set(ids)
      const hit = (pageId: string): boolean => gone.has(parseBlockPageId(pageId)?.pageId ?? pageId)
      const closing = tabsRef.current
        .filter((tab) => !isDeskPageId(tab.pageId) && hit(tab.pageId))
        .map((tab) => tab.pageId)
      const viewing = pageRef.current?.id
      if (closing.length > 0) {
        commitTabs(
          pinDesk(
            tabsRef.current.filter((tab) => !closing.includes(tab.pageId)),
            hostSpace()
          )
        )
      }
      const besideId = besideRef.current?.pageId
      if (besideId && (hit(besideId) || (viewing && hit(viewing)))) commitBeside(null)
      if (viewing && hit(viewing)) openDesk()
      dropPages([...ids, ...closing])
    },
    [commitBeside, commitTabs, dropPages, hostSpace, openDesk]
  )

  const effects = useMemo<TreeEffects>(
    () => ({ api, refreshTree, refreshSpaces, storeMeta, forgetPages }),
    [forgetPages, refreshSpaces, refreshTree, storeMeta]
  )

  const closeTab = useCallback(
    (pageId: string) => {
      if (isDeskPageId(pageId)) return
      const current = tabsRef.current
      const host = spaceIdRef.current ?? current.find((tab) => !isDeskPageId(tab.pageId))?.spaceId
      const nextTabs = pinDesk(
        current.filter((tab) => tab.pageId !== pageId),
        host ?? ''
      )
      commitTabs(nextTabs)
      dropPages([pageId])
      const viewing = pageRef.current?.id
      if (besideRef.current && (besideRef.current.pageId === pageId || viewing === pageId)) {
        commitBeside(null)
      }
      if (viewing !== pageId) return
      const fallback = nextTabs.find((tab) => !isDeskPageId(tab.pageId))
      if (!fallback) {
        openDesk()
        return
      }
      void openPage(fallback.pageId, fallback.spaceId).catch((cause: unknown) => {
        showError(errorText(cause, 'Could not open the page'))
        openDesk()
      })
    },
    [commitBeside, commitTabs, dropPages, openDesk, openPage]
  )

  const selectSpace = useCallback(
    (id: string) => {
      enterSpace(id)
      openSpace(id)
    },
    [enterSpace, openSpace]
  )

  const toggleSpace = useCallback(
    (id: string) => {
      const open = openSpacesRef.current
      commitOpenSpaces(open.includes(id) ? open.filter((item) => item !== id) : [...open, id])
      enterSpace(id)
    },
    [commitOpenSpaces, enterSpace]
  )

  useEffect(() => {
    if (booted.current) return
    booted.current = true
    void (async () => {
      try {
        const { list, trees: nextTrees } = await refreshSpaces()
        const config = await api.app.getConfig()
        const known = (id: string): boolean => list.some((space) => space.id === id)
        const storedSpace = window.localStorage.getItem(SPACE_KEY)
        const host = (storedSpace && known(storedSpace) ? storedSpace : list[0]?.id) ?? ''

        // Tabs of trashed or missing pages would open a blank or editable trashed page.
        const usable = (tab: TabRef): boolean => {
          if (isDeskPageId(tab.pageId)) return false
          const pageId = parseBlockPageId(tab.pageId)?.pageId ?? tab.pageId
          if (isGuidePageId(pageId)) return isKnownGuidePage(pageId)
          if (isGuideDataPageId(pageId)) return known(tab.spaceId)
          const state = pageState(nextTrees, pageId)
          return state === 'live' || state === 'archived'
        }
        const validTabs = pinDesk(
          readTabRefs(window.localStorage.getItem(TABS_KEY)).filter(usable),
          host
        )
        commitTabs(validTabs)
        storePage(buildDeskPage(host))

        const storedOpen = readIdList(window.localStorage.getItem(OPEN_SPACES_KEY)).filter(known)
        commitOpenSpaces(storedOpen.length > 0 ? storedOpen : list[0] ? [list[0].id] : [])
        if (host) enterSpace(host)

        const welcome = collectPages(nextTrees).find((item) => item.page.title === 'Welcome')
        const storedPage = window.localStorage.getItem(PAGE_KEY)
        const preferred =
          config.seededThisLaunch && welcome
            ? { pageId: welcome.page.id, spaceId: welcome.spaceId }
            : storedPage && !isDeskPageId(storedPage)
              ? validTabs.find((tab) => tab.pageId === storedPage)
              : undefined
        if (preferred) {
          try {
            await openPage(preferred.pageId, preferred.spaceId)
          } catch {
            commitTabs(tabsRef.current.filter((tab) => tab.pageId !== preferred.pageId))
            openDesk()
          }
        } else {
          openDesk()
        }

        const storedBeside = readTabRef(window.localStorage.getItem(BESIDE_KEY))
        const mainId = pageRef.current?.id
        const besideOk =
          storedBeside &&
          mainId &&
          !isDeskPageId(mainId) &&
          storedBeside.pageId !== mainId &&
          !isDeskPageId(storedBeside.pageId) &&
          !isBlockPageId(storedBeside.pageId) &&
          known(storedBeside.spaceId) &&
          (isGuidePageId(storedBeside.pageId)
            ? isKnownGuidePage(storedBeside.pageId)
            : pageState(nextTrees, storedBeside.pageId) === 'live')
        const loaded = !besideOk
          ? null
          : isGuidePageId(storedBeside.pageId)
            ? buildGuidePage(storedBeside.spaceId, storedBeside.pageId)
            : await api.pages.get({ id: storedBeside.pageId }).catch(() => null)
        if (storedBeside && loaded && !loaded.archived && !loaded.deletedAt) {
          storePage(loaded)
          if (isGuidePageId(loaded.id)) rememberGuideData(loaded.spaceId)
          commitBeside(storedBeside)
          if (tabsRef.current.some((tab) => tab.pageId === storedBeside.pageId)) {
            commitTabs(
              pinDesk(
                tabsRef.current.filter((tab) => tab.pageId !== storedBeside.pageId),
                pageRef.current?.spaceId ?? storedBeside.spaceId
              )
            )
          }
        } else {
          window.localStorage.removeItem(BESIDE_KEY)
        }
      } catch (cause) {
        showError(errorText(cause, 'Failed to load workspace'))
      } finally {
        setReady(true)
      }
    })()
  }, [
    commitBeside,
    commitOpenSpaces,
    commitTabs,
    enterSpace,
    openDesk,
    openPage,
    refreshSpaces,
    rememberGuideData,
    storePage
  ])

  const selectFolder = useCallback(
    (nextSpaceId: string, folderId: string | null) => enterSpace(nextSpaceId, folderId),
    [enterSpace]
  )

  /** The selected folder when it is in `space`, else null for the space root. */
  const folderHere = useCallback((space: string): string | null => {
    const folder = activeFolderRef.current
    return spaceIdRef.current === space && folder && folderInTree(treesRef.current[space], folder)
      ? folder
      : null
  }, [])

  const createSpace = useCallback(
    async (name: string) => {
      if (tooLong(name, NAME_MAX, 'Space names')) return
      try {
        const space = await api.spaces.create({ name })
        await refreshSpaces()
        openSpace(space.id)
        enterSpace(space.id)
      } catch (cause) {
        showError(errorText(cause, 'Could not create the space'))
      }
    },
    [enterSpace, openSpace, refreshSpaces]
  )

  const createFolder = useCallback(
    async (nextSpaceId: string, name: string, parentId?: string | null) => {
      try {
        const folder = await api.folders.create({
          spaceId: nextSpaceId,
          parentId: parentId !== undefined ? parentId : folderHere(nextSpaceId),
          name
        })
        enterSpace(nextSpaceId, folder.id)
        await refreshTree(nextSpaceId)
        record(
          folderAppearedAction(effects, {
            id: folder.id,
            spaceId: nextSpaceId,
            label: `Create ${quoted(name)}`
          })
        )
        return folder.id
      } catch (cause) {
        showError(errorText(cause, 'Could not create the folder'))
        return null
      }
    },
    [effects, enterSpace, folderHere, record, refreshTree]
  )

  const createPage = useCallback(
    async (
      nextSpaceId: string,
      type: PageType,
      title: string,
      content?: string,
      options?: SelectPageOptions
    ): Promise<Page | null> => {
      let created: Page
      try {
        created = await api.pages.create({
          spaceId: nextSpaceId,
          folderId: options?.folderId !== undefined ? options.folderId : folderHere(nextSpaceId),
          type,
          title: title.trim().slice(0, PAGE_TITLE_MAX),
          content
        })
      } catch (cause) {
        showError(errorText(cause, 'Could not create the page'))
        return null
      }
      const action = pageAppearedAction(effects, {
        id: created.id,
        spaceId: nextSpaceId,
        label: `Create ${quoted(created.title)}`
      })
      record(action)
      appeared.current.set(created.id, action)
      await refreshTree(nextSpaceId)
      await selectPage(created.id, nextSpaceId, options)
      return created
    },
    [effects, folderHere, record, refreshTree, selectPage]
  )

  const importCsv = useCallback(
    async (nextSpaceId: string, options?: SelectPageOptions) => {
      try {
        const picked = await api.app.pickCsv()
        if (!picked) return
        const content =
          picked.type === 'json' ? await jsonFileContent(picked.content, preview) : picked.content
        if (content == null) return
        const created = await createPage(nextSpaceId, picked.type, picked.name, content, options)
        if (created) clearError()
      } catch (cause) {
        showError(errorText(cause, 'Could not open the file'))
      }
    },
    [createPage, preview]
  )

  const duplicateSpace = useCallback(
    async (id: string) => {
      try {
        const copy = await api.spaces.duplicate({ id })
        await refreshSpaces()
        openSpace(copy.id)
        enterSpace(copy.id)
      } catch (cause) {
        showError(errorText(cause, 'Could not duplicate the space'))
      }
    },
    [enterSpace, openSpace, refreshSpaces]
  )

  const duplicateFolder = useCallback(
    async (id: string, place?: Place): Promise<string | null> => {
      const found = findFolderNode(treesRef.current, id)
      const space = found?.spaceId
      try {
        const copy = await api.folders.duplicate(
          place ? { id, parentId: place.parent, beforeId: place.beforeId } : { id }
        )
        if (!space) return copy.id
        record(
          folderAppearedAction(effects, {
            id: copy.id,
            spaceId: space,
            label: `${place ? 'Paste' : 'Duplicate'} ${quoted(found.folder.name)}`
          })
        )
        await refreshTree(space)
        enterSpace(space, copy.id)
        return copy.id
      } catch (cause) {
        showError(errorText(cause, 'Could not duplicate the folder'))
        return null
      }
    },
    [effects, enterSpace, record, refreshTree]
  )

  const duplicatePage = useCallback(
    async (id: string, place?: Place, open = !place): Promise<string | null> => {
      const title = findAnyPage(treesRef.current, id)?.page.title ?? ''
      let copy: Page
      try {
        copy = await api.pages.duplicate(
          place ? { id, folderId: place.parent, beforeId: place.beforeId } : { id }
        )
      } catch (cause) {
        showError(errorText(cause, 'Could not duplicate the page'))
        return null
      }
      record(
        pageAppearedAction(effects, {
          id: copy.id,
          spaceId: copy.spaceId,
          label: `${place ? 'Paste' : 'Duplicate'} ${quoted(displayTitle(title))}`
        })
      )
      await refreshTree(copy.spaceId)
      if (open) await selectPage(copy.id, copy.spaceId)
      return copy.id
    },
    [effects, record, refreshTree, selectPage]
  )

  const renameSpace = useCallback(
    async (id: string, name: string) => {
      if (tooLong(name, NAME_MAX, 'Space names')) return
      const from = spacesRef.current.find((space) => space.id === id)?.name
      try {
        await api.spaces.update({ id, name })
        if (from !== undefined && from !== name) {
          record(renameSpaceAction(effects, { id, from, to: name }))
        }
        await refreshSpaces()
      } catch (cause) {
        showError(errorText(cause, 'Could not rename the space'))
      }
    },
    [effects, record, refreshSpaces]
  )

  const renameFolder = useCallback(
    async (id: string, name: string) => {
      if (tooLong(name, NAME_MAX, 'Folder names')) return
      const found = findFolderNode(treesRef.current, id)
      const space = found?.spaceId ?? spaceIdRef.current
      try {
        await api.folders.update({ id, name })
      } catch (cause) {
        showError(errorText(cause, 'Could not rename the folder'))
        return
      }
      if (found && found.folder.name !== name) {
        record(
          renameFolderAction(effects, {
            id,
            spaceId: found.spaceId,
            from: found.folder.name,
            to: name
          })
        )
      }
      if (space) await refreshTree(space)
    },
    [effects, record, refreshTree]
  )

  const renamePage = useCallback(
    async (id: string, title: string): Promise<boolean> => {
      if (isLockedPageId(id)) return false
      const next = title.trim()
      if (!next || tooLong(next, PAGE_TITLE_MAX, 'Titles')) return false
      const from = findAnyPage(treesRef.current, id)?.page.title ?? pagesByIdRef.current[id]?.title
      let updated: Page
      try {
        updated = await api.pages.update({ id, title: next })
      } catch (cause) {
        showError(errorText(cause, 'Could not rename the page'))
        return false
      }
      if (from !== undefined && from !== updated.title) {
        record(
          renamePageAction(effects, {
            id,
            spaceId: updated.spaceId,
            from,
            to: updated.title
          })
        )
      }
      storeMeta(updated)
      await refreshTree(updated.spaceId)
      return true
    },
    [effects, record, refreshTree, storeMeta]
  )

  const savePageContent = useCallback(
    async (id: string, content: string): Promise<boolean> => {
      if (isLockedPageId(id)) return false
      return queueWrite(id, async () => {
        try {
          const updated = await api.pages.update({ id, content })
          patchPage(id, { content: updated.content, updatedAt: updated.updatedAt })
          touchTree(updated)
          return true
        } catch (cause) {
          showError(errorText(cause, 'Could not save the page'))
          return false
        }
      })
    },
    [patchPage, queueWrite, touchTree]
  )

  const savePageDescription = useCallback(
    async (id: string, description: string): Promise<boolean> => {
      if (isLockedPageId(id)) return false
      return queueWrite(id, async () => {
        try {
          const updated = await api.pages.update({ id, description })
          patchPage(id, { description: updated.description, updatedAt: updated.updatedAt })
          touchTree(updated)
          return true
        } catch (cause) {
          showError(errorText(cause, 'Could not save the description'))
          return false
        }
      })
    },
    [patchPage, queueWrite, touchTree]
  )

  const updateSpaceAppearance = useCallback(
    async (id: string, appearance: { icon: IconName; iconColor: IconColorId }) => {
      const space = spacesRef.current.find((item) => item.id === id)
      try {
        await api.spaces.update({ id, ...appearance })
        if (space) {
          record(
            appearanceAction(effects, {
              kind: 'space',
              id,
              spaceId: id,
              name: space.name,
              from: space,
              to: appearance
            })
          )
        }
        await refreshSpaces()
      } catch (cause) {
        showError(errorText(cause, 'Could not change the icon'))
      }
    },
    [effects, record, refreshSpaces]
  )

  const setSpaceSecretsExposed = useCallback(
    async (id: string, exposed: boolean) => {
      try {
        await api.spaces.update({ id, secretsExposed: exposed })
        await refreshSpaces()
      } catch (cause) {
        showError(errorText(cause, 'Could not change the space'))
      }
    },
    [refreshSpaces]
  )

  const updateFolderAppearance = useCallback(
    async (id: string, appearance: { icon: IconName; iconColor: IconColorId }) => {
      const found = findFolderNode(treesRef.current, id)
      const space = found?.spaceId ?? spaceIdRef.current
      try {
        await api.folders.update({ id, ...appearance })
      } catch (cause) {
        showError(errorText(cause, 'Could not change the icon'))
        return
      }
      if (found) {
        record(
          appearanceAction(effects, {
            kind: 'folder',
            id,
            spaceId: found.spaceId,
            name: found.folder.name,
            from: found.folder,
            to: appearance
          })
        )
      }
      if (space) await refreshTree(space)
    },
    [effects, record, refreshTree]
  )

  const updatePageAppearance = useCallback(
    async (id: string, appearance: { icon: IconName; iconColor: IconColorId }) => {
      if (isLockedPageId(id)) return
      const before = findAnyPage(treesRef.current, id)?.page ?? pagesByIdRef.current[id]
      let updated: Page
      try {
        updated = await api.pages.update({ id, ...appearance })
      } catch (cause) {
        showError(errorText(cause, 'Could not change the icon'))
        return
      }
      if (before) {
        record(
          appearanceAction(effects, {
            kind: 'page',
            id,
            spaceId: updated.spaceId,
            name: displayTitle(updated.title),
            from: before,
            to: appearance
          })
        )
      }
      storeMeta(updated)
      await refreshTree(updated.spaceId)
    },
    [effects, record, refreshTree, storeMeta]
  )

  const deleteSpace = useCallback(
    async (id: string) => {
      try {
        await api.spaces.delete({ id })
      } catch (cause) {
        showError(errorText(cause, 'Could not delete the space'))
        return
      }
      history.forget((action) => action.spaceId === id)
      let list = spacesRef.current.filter((space) => space.id !== id)
      try {
        list = (await refreshSpaces()).list
      } catch (cause) {
        showError(errorText(cause, 'Could not refresh the sidebar'))
      }
      const nextHost = list[0]?.id ?? ''
      if (spaceIdRef.current === id || !spaceIdRef.current) enterSpace(list[0]?.id ?? null)
      commitOpenSpaces(openSpacesRef.current.filter((item) => item !== id))
      const gone = (tab: TabRef): boolean =>
        !isDeskPageId(tab.pageId) &&
        (tab.spaceId === id || !list.some((space) => space.id === tab.spaceId))
      const removed = tabsRef.current.filter(gone).map((tab) => tab.pageId)
      commitTabs(
        pinDesk(
          tabsRef.current.filter((tab) => !gone(tab)),
          nextHost
        )
      )
      if (besideRef.current?.spaceId === id) commitBeside(null)
      storePage(buildDeskPage(nextHost))
      const viewing = pageRef.current
      if (viewing && !isDeskPageId(viewing.id)) {
        if (viewing.spaceId === id || removed.includes(viewing.id)) openDesk()
      }
      dropPages(removed)
    },
    [
      commitBeside,
      commitOpenSpaces,
      commitTabs,
      dropPages,
      enterSpace,
      history,
      openDesk,
      refreshSpaces,
      storePage
    ]
  )

  const deleteFolder = useCallback(
    async (id: string) => {
      const before = treesRef.current
      const space = spaceOfFolder(before, id)
      const trashed = pagesInFolder(before, id)
      const selected = activeFolderRef.current
      const name = findFolderNode(before, id)?.folder.name ?? ''
      let snapshot: TrashedFolder
      try {
        snapshot = await api.folders.delete({ id })
      } catch (cause) {
        showError(errorText(cause, 'Could not delete the folder'))
        return
      }
      const action = trashFolderAction(effects, { snapshot, name })
      record(action)
      if (selected && folderWithin(before, id, selected)) setFolder(null)
      forgetPages(trashed)
      if (space) await refreshTree(space)
      showUndo(`Moved ${quoted(name)} to the trash`, () => void stepTree('undo', action))
    },
    [effects, forgetPages, record, refreshTree, setFolder, stepTree]
  )

  const archivePage = useCallback(
    async (id: string) => {
      if (isLockedPageId(id)) return
      let updated: Page
      try {
        updated = await api.pages.update({ id, archived: true })
      } catch (cause) {
        showError(errorText(cause, 'Could not archive the page'))
        return
      }
      record(
        archiveAction(effects, {
          id,
          spaceId: updated.spaceId,
          title: displayTitle(updated.title),
          archived: true
        })
      )
      forgetPages([id])
      await refreshTree(updated.spaceId)
    },
    [effects, forgetPages, record, refreshTree]
  )

  const unarchivePage = useCallback(
    async (id: string) => {
      let updated: Page
      try {
        updated = await api.pages.update({ id, archived: false })
      } catch (cause) {
        showError(errorText(cause, 'Could not unarchive the page'))
        return
      }
      record(
        archiveAction(effects, {
          id,
          spaceId: updated.spaceId,
          title: displayTitle(updated.title),
          archived: false
        })
      )
      storeMeta(updated)
      await refreshTree(updated.spaceId)
    },
    [effects, record, refreshTree, storeMeta]
  )

  const restorePage = useCallback(
    async (id: string) => {
      let updated: Page
      try {
        updated = await api.pages.restore({ id })
      } catch (cause) {
        showError(errorText(cause, 'Could not restore the page'))
        return
      }
      record(
        pageAppearedAction(effects, {
          id,
          spaceId: updated.spaceId,
          label: `Restore ${quoted(displayTitle(updated.title))}`
        })
      )
      storeMeta(updated)
      await refreshTree(updated.spaceId)
    },
    [effects, record, refreshTree, storeMeta]
  )

  const purgePage = useCallback(
    async (id: string) => {
      const space = spaceOfPage(treesRef.current, id) ?? spaceIdRef.current
      try {
        await api.pages.purge({ id })
      } catch (cause) {
        showError(errorText(cause, 'Could not delete the page'))
        return
      }
      forgetPages([id])
      if (space) await refreshTree(space)
    },
    [forgetPages, refreshTree]
  )

  const togglePinTab = useCallback((pageId: string) => {
    if (isDeskPageId(pageId)) return
    const current = pinnedRef.current
    const next = current.includes(pageId)
      ? current.filter((id) => id !== pageId)
      : [...current, pageId]
    pinnedRef.current = next
    setPinnedTabIds(next)
    window.localStorage.setItem(PINNED_KEY, JSON.stringify(next))
  }, [])

  const exportBackup = useCallback(async () => {
    try {
      await api.spaces.exportBackup()
      clearError()
    } catch (cause) {
      showError(errorText(cause, 'Failed to export backup'))
    }
  }, [])

  const importBackup = useCallback(async () => {
    try {
      const count = await api.spaces.importBackup()
      if (count == null) return
      await refreshSpaces()
      clearError()
    } catch (cause) {
      showError(errorText(cause, 'Failed to import backup'))
    }
  }, [refreshSpaces])

  const flushSave = useCallback(async (id: string): Promise<boolean> => {
    if (isLockedPageId(id)) return false
    try {
      await writes.current.get(id)
      await api.pages.snapshot({ id })
      return true
    } catch (cause) {
      showError(errorText(cause, 'Could not save a snapshot'))
      return false
    }
  }, [])

  const updatePageFlags = useCallback(
    async (id: string, flags: { locked?: boolean; spellcheck?: boolean }) => {
      if (isLockedPageId(id)) return
      const wasLocked = findAnyPage(treesRef.current, id)?.page.locked
      let updated: Page
      try {
        updated = await api.pages.update({ id, ...flags })
      } catch (cause) {
        showError(errorText(cause, 'Could not update the page'))
        return
      }
      if (flags.locked !== undefined && wasLocked !== undefined && wasLocked !== updated.locked) {
        record(
          lockAction(effects, {
            id,
            spaceId: updated.spaceId,
            title: displayTitle(updated.title),
            locked: updated.locked
          })
        )
      }
      storeMeta(updated)
      // The tree's lock flag drives its menus and drag; refresh it so they follow at once.
      await refreshTree(updated.spaceId)
    },
    [effects, record, refreshTree, storeMeta]
  )

  const restorePageVersion = useCallback(
    async (id: string, versionId: string): Promise<Page | null> => {
      let updated: Page
      try {
        updated = await queueWrite(id, () => api.pages.restoreVersion({ id, versionId }))
      } catch (cause) {
        showError(errorText(cause, 'Could not restore the version'))
        return null
      }
      storePage(updated)
      await refreshTree(updated.spaceId)
      return updated
    },
    [queueWrite, refreshTree, storePage]
  )

  const [pageReloads, setPageReloads] = useState<Record<string, number>>({})
  const reloadSavedPages = useCallback(
    async (saved: SavedPage[]) => {
      for (const space of new Set(saved.map((item) => item.spaceId))) await refreshTree(space)
      const cached = saved.filter((item) => item.id in pagesByIdRef.current)
      const fresh = await Promise.all(
        cached.map((item) => api.pages.get({ id: item.id }).catch(() => null))
      )
      const bumped: string[] = []
      for (const next of fresh) {
        if (!next) continue
        storePage(next)
        bumped.push(next.id)
      }
      if (bumped.length === 0) return
      setPageReloads((counts) => {
        const out = { ...counts }
        for (const id of bumped) out[id] = (out[id] ?? 0) + 1
        return out
      })
    },
    [refreshTree, storePage]
  )

  const changePageType = useCallback(
    async (id: string, type: PageType) => {
      if (isLockedPageId(id)) return
      let updated: Page
      try {
        updated = await api.pages.update({ id, type })
      } catch (cause) {
        showError(errorText(cause, 'Could not change the page type'))
        return
      }
      storeMeta(updated)
      await refreshTree(updated.spaceId)
    },
    [refreshTree, storeMeta]
  )

  const deletePage = useCallback(
    async (id: string) => {
      const space =
        spaceOfPage(treesRef.current, id) ?? pagesByIdRef.current[id]?.spaceId ?? spaceIdRef.current
      const before = findAnyPage(treesRef.current, id)?.page ?? pagesByIdRef.current[id]
      try {
        await api.pages.delete({ id })
      } catch (cause) {
        showError(errorText(cause, 'Could not move the page to the trash'))
        return
      }
      const action =
        before && space
          ? trashPageAction(effects, {
              id,
              spaceId: space,
              title: displayTitle(before.title),
              archived: before.archived,
              updatedAt: before.updatedAt
            })
          : null
      if (action) record(action)
      forgetPages([id])
      if (space) await refreshTree(space)
      showUndo('Moved to trash', () => (action ? void stepTree('undo', action) : restorePage(id)))
    },
    [effects, forgetPages, record, refreshTree, restorePage, stepTree]
  )

  const pasteJsonFromClipboard = useCallback(
    async (nextSpaceId: string, options?: SelectPageOptions) => {
      let raw: string
      try {
        raw = await navigator.clipboard.readText()
      } catch (cause) {
        showError(errorText(cause, 'Could not read the clipboard'))
        return
      }
      const create = async (text: string, asText: boolean): Promise<void> => {
        const created = await createPage(
          nextSpaceId,
          'json',
          defaultPageTitle('json'),
          text,
          options
        )
        if (!created) return
        clearError()
        showUndo(
          asText ? 'Pasted as text into a new JSON page' : 'Pasted into a new JSON page',
          () => {
            const action = appeared.current.get(created.id)
            return action ? void stepTree('undo', action) : deletePage(created.id)
          }
        )
      }
      const pasted = await resolveJsonPaste(raw, preview, {
        onCsv: (csv) => {
          void createPage(nextSpaceId, 'csv', defaultPageTitle('csv'), csv, options)
        },
        onText: (text) => void create(text, true)
      })
      if (pasted) await create(pasted.text, pasted.asText)
    },
    [createPage, deletePage, preview, stepTree]
  )

  const openBeside = useCallback(
    async (id: string, nextSpaceId: string) => {
      if (isDeskPageId(id) || isBlockPageId(id)) return
      const main = pageRef.current
      // A block page and its own page side by side would both write the same document.
      if (main?.id === id || parseBlockPageId(main?.id ?? '')?.pageId === id) return
      if (isGuidePageId(id)) {
        if (!isKnownGuidePage(id)) return
        const guide = buildGuidePage(nextSpaceId || hostSpace(), id)
        storePage(guide)
        rememberGuideData(guide.spaceId)
      } else if (!pagesByIdRef.current[id]) {
        try {
          storePage(await api.pages.get({ id }))
        } catch (cause) {
          showError(errorText(cause, 'Could not open the page'))
          return
        }
      }
      commitBeside({ pageId: id, spaceId: nextSpaceId })
      setPaneFocus('beside')
      if (tabsRef.current.some((tab) => tab.pageId === id)) {
        commitTabs(
          pinDesk(
            tabsRef.current.filter((tab) => tab.pageId !== id),
            main?.spaceId ?? nextSpaceId
          )
        )
      }
    },
    [commitBeside, commitTabs, hostSpace, rememberGuideData, storePage]
  )

  const closeBeside = useCallback(() => commitBeside(null), [commitBeside])

  const exportSpace = useCallback(async (id: string) => {
    try {
      await api.spaces.exportToFolder({ id })
      clearError()
    } catch (cause) {
      showError(errorText(cause, 'Failed to export space'))
    }
  }, [])

  const importSpace = useCallback(async () => {
    try {
      const space = await api.spaces.importFromFolder()
      if (!space) return
      await refreshSpaces()
      openSpace(space.id)
      enterSpace(space.id)
      clearError()
    } catch (cause) {
      showError(errorText(cause, 'Failed to import space'))
    }
  }, [enterSpace, openSpace, refreshSpaces])

  /** Records a move once the tree shows where it landed; a move that changed nothing is not one. */
  const recordMove = useCallback(
    (kind: 'page' | 'folder', id: string, space: string, from: Place | null, after: SpaceTree) => {
      const to = placeOf(after, kind, id)
      if (!from || !to || (from.parent === to.parent && from.beforeId === to.beforeId)) return
      const name =
        kind === 'page'
          ? displayTitle(findAnyPage(treesRef.current, id)?.page.title ?? '')
          : (findFolderNode(treesRef.current, id)?.folder.name ?? '')
      record(moveAction(effects, { kind, id, spaceId: space, name, from, to }))
    },
    [effects, record]
  )

  const movePage = useCallback(
    async (input: { id: string; folderId?: string | null; beforeId?: string | null }) => {
      const space = spaceOfPage(treesRef.current, input.id) ?? spaceIdRef.current
      const tree = space ? treesRef.current[space] : undefined
      const from = tree ? placeOf(tree, 'page', input.id) : null
      try {
        await api.pages.move(input)
      } catch (cause) {
        showError(errorText(cause, 'Could not move the page'))
        return false
      }
      const after = space ? await refreshTree(space) : null
      if (space && after) recordMove('page', input.id, space, from, after)
      return true
    },
    [recordMove, refreshTree]
  )

  const moveFolder = useCallback(
    async (input: { id: string; parentId?: string | null; beforeId?: string | null }) => {
      const space = spaceOfFolder(treesRef.current, input.id) ?? spaceIdRef.current
      const tree = space ? treesRef.current[space] : undefined
      const from = tree ? placeOf(tree, 'folder', input.id) : null
      try {
        await api.folders.move(input)
      } catch (cause) {
        showError(errorText(cause, 'Could not move the folder'))
        return false
      }
      const after = space ? await refreshTree(space) : null
      if (space && after) recordMove('folder', input.id, space, from, after)
      return true
    },
    [recordMove, refreshTree]
  )

  const closeTabs = useCallback(
    (ids: string[], focus?: string) => {
      const drop = new Set(ids.filter((id) => !isDeskPageId(id)))
      if (drop.size === 0) return
      const current = tabsRef.current
      const host =
        spaceIdRef.current ?? current.find((tab) => !isDeskPageId(tab.pageId))?.spaceId ?? ''
      const nextTabs = pinDesk(
        current.filter((tab) => !drop.has(tab.pageId)),
        host
      )
      commitTabs(nextTabs)
      dropPages([...drop])
      const viewing = pageRef.current?.id
      const besideId = besideRef.current?.pageId
      if (besideId && (drop.has(besideId) || (viewing && drop.has(viewing)))) commitBeside(null)
      if (!viewing || !drop.has(viewing)) return
      const fallback =
        nextTabs.find((tab) => tab.pageId === focus) ??
        nextTabs.find((tab) => !isDeskPageId(tab.pageId))
      if (!fallback) {
        openDesk()
        return
      }
      void openPage(fallback.pageId, fallback.spaceId).catch((cause: unknown) => {
        showError(errorText(cause, 'Could not open the page'))
        openDesk()
      })
    },
    [commitBeside, commitTabs, dropPages, openDesk, openPage]
  )

  const convertPage = useCallback(
    async (id: string, to: PageType): Promise<Page | null> => {
      try {
        await flushPage(id)
        await writes.current.get(id)
      } catch {
        // The failed save has already said why.
        return null
      }
      let copy: Page
      try {
        if (isGuideDataPageId(id)) {
          const host = hostSpace()
          const source = buildGuideDataPages(host).find((item) => item.id === id)
          if (!source) throw new Error('This page is no longer there.')
          copy = await api.pages.create({
            spaceId: host,
            folderId: null,
            type: to,
            title: `${source.title} copy`,
            content: convertPageContent(source.type, to, source.content)
          })
        } else {
          copy = await api.pages.convert({ id, to })
        }
      } catch (cause) {
        showError(errorText(cause, 'Could not convert the page'))
        return null
      }
      clearError()
      await refreshTree(copy.spaceId)
      record(
        pageAppearedAction(effects, {
          id: copy.id,
          spaceId: copy.spaceId,
          label: `Convert to ${quoted(copy.title)}`
        })
      )
      await selectPage(copy.id, copy.spaceId)
      return copy
    },
    [effects, hostSpace, record, refreshTree, selectPage]
  )

  const movePageTo = useCallback(
    async (id: string, folderId: string | null) => {
      const from =
        collectPages(treesRef.current).find((hit) => hit.page.id === id)?.page.folderId ??
        pagesByIdRef.current[id]?.folderId ??
        null
      if (!(await movePage({ id, folderId }))) return null
      clearError()
      if (pagesByIdRef.current[id]) patchPage(id, { folderId })
      return { id, from, to: folderId }
    },
    [movePage, patchPage]
  )

  const moveFolderTo = useCallback(
    async (id: string, parentId: string | null) => {
      const space = spaceOfFolder(treesRef.current, id)
      const from = space ? (findFolder(treesRef.current[space], id)?.parentId ?? null) : null
      if (!(await moveFolder({ id, parentId }))) return null
      clearError()
      return { id, from, to: parentId }
    },
    [moveFolder]
  )

  const importFiles = useCallback(
    async (nextSpaceId: string, folderId: string | null | undefined, picked: PickedFiles) => {
      const target = folderId !== undefined ? folderId : folderHere(nextSpaceId)
      const created: Page[] = []
      const skipped: SkippedFile[] = [...picked.skipped]
      for (const file of picked.files) {
        const plan = planImport({ name: file.name, text: file.content })
        if (!plan.ok) {
          skipped.push({ name: file.name, reason: plan.reason })
          continue
        }
        let content: string | null = plan.page.content
        if (plan.page.json) content = await jsonFileContent(content, preview)
        if (content == null) {
          skipped.push({ name: file.name, reason: 'Cancelled.' })
          continue
        }
        try {
          created.push(
            await api.pages.create({
              spaceId: nextSpaceId,
              folderId: target,
              type: plan.page.type,
              title: plan.page.title,
              content
            })
          )
        } catch (cause) {
          skipped.push({ name: file.name, reason: errorText(cause, 'Could not be saved.') })
        }
      }
      if (created.length > 0) {
        await refreshTree(nextSpaceId)
        record(
          groupActions(
            created.length === 1
              ? `Import ${quoted(created[0].title)}`
              : `Import ${created.length} files`,
            created.map((page) =>
              pageAppearedAction(effects, { id: page.id, spaceId: nextSpaceId, label: '' })
            ),
            { spaceId: nextSpaceId }
          )
        )
        openSpace(nextSpaceId)
        await selectPage(created[0].id, nextSpaceId)
      }
      reportImport(created.length, skipped)
      return { created, skipped }
    },
    [effects, folderHere, openSpace, preview, record, refreshTree, selectPage]
  )

  const importFromDialog = useCallback(
    async (nextSpaceId: string, folderId?: string | null) => {
      let picked: PickedFiles | null
      try {
        picked = await api.app.pickFiles()
      } catch (cause) {
        showError(errorText(cause, 'Could not read the files'))
        return null
      }
      if (!picked) return null
      return importFiles(nextSpaceId, folderId, picked)
    },
    [importFiles]
  )

  const createPageFromClipboard = useCallback(
    async (nextSpaceId: string, options?: SelectPageOptions): Promise<Page | null> => {
      let raw: string
      try {
        raw = await navigator.clipboard.readText()
      } catch (cause) {
        showError(errorText(cause, 'Could not read the clipboard'))
        return null
      }
      const plan = planClipboardPage(raw)
      if (!plan) {
        showError('The clipboard is empty.')
        return null
      }
      const content = plan.json ? await jsonFileContent(plan.content, preview) : plan.content
      if (content == null) return null
      const created = await createPage(nextSpaceId, plan.type, plan.title, content, options)
      if (!created) return null
      clearError()
      showUndo(
        `Made a ${PAGE_TYPE_NAMES[plan.type]} page from the clipboard`,
        () => void stepTree('undo')
      )
      return created
    },
    [createPage, preview, stepTree]
  )

  const tools = useMemo<WorkspaceTools>(
    () => ({
      closeTabs,
      convertPage,
      movePageTo,
      moveFolderTo,
      importFiles,
      importFromDialog,
      createPageFromClipboard
    }),
    [
      closeTabs,
      convertPage,
      createPageFromClipboard,
      importFiles,
      importFromDialog,
      moveFolderTo,
      movePageTo
    ]
  )

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      ready,
      spaces,
      trees,
      spaceId,
      page,
      pagesById,
      tabs,
      openSpaceIds,
      activeFolderId,
      selectSpace,
      toggleSpace,
      selectPage,
      openGuide,
      openDesk,
      openRunBlock,
      saveBlockContent,
      closeTab,
      beside,
      paneFocus,
      setPaneFocus,
      openBeside,
      closeBeside,
      exportSpace,
      importSpace,
      movePage,
      moveFolder,
      showArchived,
      setShowArchived,
      showTrash,
      setShowTrash,
      restorePage,
      purgePage,
      pinnedTabIds,
      togglePinTab,
      exportBackup,
      importBackup,
      flushSave,
      updatePageFlags,
      restorePageVersion,
      pageReloads,
      reloadSavedPages,
      archivePage,
      unarchivePage,
      changePageType,
      selectFolder,
      createSpace,
      createFolder,
      createPage,
      refreshTree,
      importCsv,
      pasteJsonFromClipboard,
      duplicateSpace,
      duplicateFolder,
      duplicatePage,
      renameSpace,
      renameFolder,
      renamePage,
      savePageContent,
      savePageDescription,
      updateSpaceAppearance,
      setSpaceSecretsExposed,
      updateFolderAppearance,
      updatePageAppearance,
      deleteSpace,
      deleteFolder,
      deletePage,
      runningPageIds,
      setPageRunning,
      preserveEditorFocus,
      tools,
      record,
      undoTree,
      redoTree
    }),
    [
      activeFolderId,
      archivePage,
      beside,
      changePageType,
      closeBeside,
      closeTab,
      createFolder,
      createPage,
      refreshTree,
      createSpace,
      deleteFolder,
      deletePage,
      deleteSpace,
      duplicateFolder,
      duplicatePage,
      duplicateSpace,
      exportBackup,
      exportSpace,
      flushSave,
      updatePageFlags,
      restorePageVersion,
      pageReloads,
      reloadSavedPages,
      importBackup,
      importCsv,
      pasteJsonFromClipboard,
      importSpace,
      moveFolder,
      movePage,
      openBeside,
      openDesk,
      paneFocus,
      openGuide,
      openRunBlock,
      openSpaceIds,
      saveBlockContent,
      page,
      pagesById,
      preserveEditorFocus,
      ready,
      renameFolder,
      renamePage,
      renameSpace,
      savePageContent,
      savePageDescription,
      selectFolder,
      selectPage,
      selectSpace,
      spaceId,
      spaces,
      tabs,
      toggleSpace,
      trees,
      updateFolderAppearance,
      updatePageAppearance,
      updateSpaceAppearance,
      setSpaceSecretsExposed,
      runningPageIds,
      setPageRunning,
      showArchived,
      setShowArchived,
      showTrash,
      setShowTrash,
      restorePage,
      purgePage,
      pinnedTabIds,
      togglePinTab,
      unarchivePage,
      tools,
      record,
      undoTree,
      redoTree
    ]
  )

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

/** The workspace, or null outside it (the pop-out output window). */
export function useOptionalWorkspace(): WorkspaceContextValue | null {
  return useContext(WorkspaceContext)
}

export function useWorkspace(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext)
  if (!context) {
    throw new Error('useWorkspace must be used within WorkspaceProvider')
  }
  return context
}
