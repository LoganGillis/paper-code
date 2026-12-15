import { fakeStorage, makeContainer } from './testing/fake-dom'
import { StrictMode, act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { FakeBackend, installFakeApi } from './testing/fake-api'
import { JsonPreviewContext } from './json-preview'
import { useRunPage } from './run-page'
import { WorkspaceProvider, useWorkspace } from './workspace'

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), info: vi.fn(), dismiss: vi.fn() })
}))

type Workspace = ReturnType<typeof useWorkspace>
type Runner = ReturnType<typeof useRunPage>

let ws: Workspace
let runner: Runner
let root: Root | null = null
let backend: FakeBackend

function Probe({ onValue }: { onValue: (value: Workspace, run: Runner) => void }): null {
  const value = useWorkspace()
  const run = useRunPage({ tabId: 'P1', shared: true })
  useEffect(() => onValue(value, run))
  return null
}

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

async function mount(): Promise<void> {
  const next = createRoot(makeContainer())
  root = next
  const probe = createElement(Probe, {
    onValue: (value: Workspace, run: Runner) => {
      ws = value
      runner = run
    }
  })
  await act(async () => {
    next.render(
      createElement(
        StrictMode,
        null,
        createElement(
          JsonPreviewContext.Provider,
          { value: async () => null },
          createElement(WorkspaceProvider, null, probe)
        )
      )
    )
  })
  await settle()
}

function storeTabs(ids: string[], active: string): void {
  const tabs = ids.map((pageId) => ({ pageId, spaceId: pageId.startsWith('Q') ? 'S2' : 'S1' }))
  fakeStorage.setItem('paper.tabs', JSON.stringify(tabs))
  fakeStorage.setItem('paper.activePageId', active)
  fakeStorage.setItem('paper.spaceId', 'S1')
  fakeStorage.setItem('paper.openSpaces', JSON.stringify(['S1', 'S2']))
}

const tabIds = (): string[] => ws.tabs.map((tab) => tab.pageId)
const storedTabIds = (): string[] =>
  (JSON.parse(fakeStorage.getItem('paper.tabs') ?? '[]') as Array<{ pageId: string }>).map(
    (tab) => tab.pageId
  )

function doc(text: string, block: string): string {
  return JSON.stringify({
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text }] },
      {
        type: 'runnableCode',
        attrs: { blockId: 'b1', language: 'javascript' },
        content: [{ type: 'text', text: block }]
      }
    ]
  })
}

beforeEach(() => {
  fakeStorage.clear()
  backend = new FakeBackend()
  backend.space('S1')
  backend.space('S2')
  backend.folder('F1', 'S1')
  backend.page('P1')
  backend.page('P2', { folderId: 'F1' })
  backend.page('P3')
  backend.page('Q1', { spaceId: 'S2' })
  installFakeApi(backend)
  vi.mocked(toast.error).mockClear()
})

afterEach(async () => {
  const current = root
  root = null
  if (current) await act(async () => current.unmount())
})

describe('tabs', () => {
  it('closing the active tab selects the next one once, under StrictMode', async () => {
    storeTabs(['paper:desk', 'P1', 'P2', 'P3'], 'P2')
    await mount()
    expect(ws.page?.id).toBe('P2')
    backend.calls = []
    await act(async () => ws.closeTab('P2'))
    await settle()
    expect(tabIds()).toEqual(['paper:desk', 'P1', 'P3'])
    expect(storedTabIds()).toEqual(['paper:desk', 'P1', 'P3'])
    expect(ws.page?.id).toBe('P1')
    expect(backend.callsTo('pages.get')).toHaveLength(1)
  })

  it('the desk tab cannot be closed', async () => {
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    await act(async () => ws.closeTab('paper:desk'))
    expect(tabIds()).toEqual(['paper:desk', 'P1'])
  })
})

describe('start-up', () => {
  it('drops tabs of trashed or missing pages and falls back to the desk', async () => {
    backend.pages.P2.deletedAt = 'gone'
    backend.pages.P3.deletedAt = 'gone'
    storeTabs(['paper:desk', 'P1', 'P2', 'GONE', 'paper:block/P2/b1'], 'P2')
    fakeStorage.setItem('paper.beside', JSON.stringify({ pageId: 'P3', spaceId: 'S1' }))
    await mount()
    expect(ws.ready).toBe(true)
    expect(tabIds()).toEqual(['paper:desk', 'P1'])
    expect(ws.page?.id).toBe('paper:desk')
    expect(ws.beside).toBeNull()
    expect(fakeStorage.getItem('paper.beside')).toBeNull()
  })

  it('opens the desk when the stored page cannot be loaded', async () => {
    storeTabs(['paper:desk', 'P1'], 'P1')
    backend.failing.add('pages.get')
    await mount()
    expect(ws.ready).toBe(true)
    expect(ws.page?.id).toBe('paper:desk')
    expect(tabIds()).toEqual(['paper:desk'])
  })

  it('survives malformed stored state', async () => {
    fakeStorage.setItem('paper.tabs', '{"pageId":"P1"}')
    fakeStorage.setItem('paper.openSpaces', '"S1"')
    fakeStorage.setItem('paper.pinnedTabs', '{"P1":true}')
    fakeStorage.setItem('paper.beside', '[1,2]')
    await mount()
    expect(ws.ready).toBe(true)
    expect(tabIds()).toEqual(['paper:desk'])
    expect(ws.pinnedTabIds).toEqual([])
    expect(ws.openSpaceIds).toEqual(['S1'])
  })
})

describe('folders and spaces', () => {
  it('a folder selected in one space never parents new items in another', async () => {
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    await act(async () => ws.selectFolder('S1', 'F1'))
    await act(async () => ws.toggleSpace('S2'))
    expect(ws.activeFolderId).toBeNull()
    await act(async () => {
      await ws.createPage('S2', 'markdown', 'Captured line')
    })
    await act(async () => ws.createFolder('S2', 'Untitled folder'))
    expect(backend.callsTo('pages.create')[0]?.folderId).toBeNull()
    expect(backend.callsTo('folders.create')[0]?.parentId).toBeNull()
    expect(ws.trees.S2?.pages.some((item) => item.title === 'Captured line')).toBe(true)
  })

  it('still files new pages in the folder selected in the same space', async () => {
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    await act(async () => ws.selectFolder('S1', 'F1'))
    await act(async () => {
      await ws.createPage('S1', 'markdown', 'Inside')
    })
    expect(backend.callsTo('pages.create')[0]?.folderId).toBe('F1')
  })

  it('trashing a folder closes the tabs of its pages and forgets the folder', async () => {
    storeTabs(['paper:desk', 'P1', 'P2', 'paper:block/P2/b1'], 'P2')
    await mount()
    expect(ws.activeFolderId).toBe('F1')
    await act(async () => ws.deleteFolder('F1'))
    await settle()
    expect(tabIds()).toEqual(['paper:desk', 'P1'])
    expect(ws.page?.id).toBe('paper:desk')
    expect(ws.pagesById.P2).toBeUndefined()
    expect(ws.activeFolderId).toBeNull()
  })

  it('refreshes the space an item lives in, not the current one', async () => {
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    backend.calls = []
    await act(async () => ws.deletePage('Q1'))
    expect(backend.callsTo('spaces.getTree').map((input) => input.id)).toEqual(['S2'])
    expect(ws.trees.S2?.pages.some((item) => item.id === 'Q1')).toBe(false)

    await act(async () => ws.toggleSpace('S2'))
    backend.calls = []
    await act(async () => ws.duplicateFolder('F1'))
    expect(backend.callsTo('spaces.getTree').map((input) => input.id)).toEqual(['S1'])
    expect(ws.spaceId).toBe('S1')
    expect(ws.activeFolderId).toBe('F1-copy')
  })

  it('restoring a version refreshes the page and its title', async () => {
    backend.versions.V1 = { pageId: 'P1', title: 'Older', content: 'older text' }
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    let restored: Awaited<ReturnType<Workspace['restorePageVersion']>> = null
    await act(async () => {
      restored = await ws.restorePageVersion('P1', 'V1')
    })
    expect(restored).toMatchObject({ content: 'older text' })
    expect(ws.page?.title).toBe('Older')
    expect(ws.pagesById.P1?.content).toBe('older text')
    expect(ws.trees.S1?.pages.find((item) => item.id === 'P1')?.title).toBe('Older')
  })
})

describe('saving', () => {
  it('a content save bumps the page in the tree so Recent follows it', async () => {
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    const before = ws.trees.S1?.pages.find((item) => item.id === 'P1')?.updatedAt
    await act(async () => {
      await ws.savePageContent('P1', 'typed')
    })
    const after = ws.trees.S1?.pages.find((item) => item.id === 'P1')?.updatedAt
    expect(after).toBe(backend.pages.P1.updatedAt)
    expect(after).not.toBe(before)
    expect(ws.pagesById.P1?.content).toBe('typed')
  })

  it('a failed save says so and reports false', async () => {
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    backend.failing.add('pages.update')
    let saved = true
    await act(async () => {
      saved = await ws.savePageContent('P1', 'typed')
    })
    expect(saved).toBe(false)
    expect(toast.error).toHaveBeenCalled()
  })

  it('a title that is too long is refused before it reaches main', async () => {
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    let renamed = true
    await act(async () => {
      renamed = await ws.renamePage('P1', 'x'.repeat(121))
    })
    expect(renamed).toBe(false)
    expect(backend.callsTo('pages.update')).toHaveLength(0)
    expect(toast.error).toHaveBeenCalled()
  })

  it('a block write waits for the page save before it, so neither is lost', async () => {
    backend.pages.P1.content = doc('hello', 'x')
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    backend.held.set('pages.update', [])
    let writes: Promise<unknown> = Promise.resolve()
    await act(async () => {
      writes = Promise.all([
        ws.savePageContent('P1', doc('hello world', 'x')),
        ws.saveBlockContent('P1', 'b1', { source: 'y' })
      ])
    })
    await act(async () => {
      backend.release('pages.update')
      await writes
    })
    expect(backend.pages.P1.content).toBe(doc('hello world', 'y'))
  })

  it('a block of a locked page is not written', async () => {
    backend.pages.P1.content = doc('hello', 'x')
    backend.pages.P1.locked = true
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    let saved = true
    await act(async () => {
      saved = await ws.saveBlockContent('P1', 'b1', { source: 'y' })
    })
    expect(saved).toBe(false)
    expect(backend.callsTo('pages.update')).toHaveLength(0)
    expect(toast.error).toHaveBeenCalled()
  })
})

describe('run blocks', () => {
  it('Maximize opens the block as the inline editor shows it', async () => {
    backend.pages.P1.content = doc('hello', 'stale')
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    await act(async () =>
      ws.openRunBlock({
        pageId: 'P1',
        spaceId: 'S1',
        blockId: 'b1',
        language: 'javascript',
        source: 'fresh'
      })
    )
    await settle()
    expect(ws.page?.id).toBe('paper:block/P1/b1')
    expect(ws.page?.content).toBe('fresh')
    expect(tabIds()).toEqual(['paper:desk', 'paper:block/P1/b1'])
    // The block reads and writes its page, so that stays loaded.
    expect(ws.pagesById.P1).toBeDefined()
  })

  it('opening a block closes its own page beside it, and the page cannot go beside it', async () => {
    backend.pages.P1.content = doc('hello', 'x')
    storeTabs(['paper:desk', 'P3'], 'P3')
    await mount()
    await act(async () => ws.openBeside('P1', 'S1'))
    expect(ws.beside?.pageId).toBe('P1')
    await act(async () => ws.selectPage('paper:block/P1/b1', 'S1'))
    expect(ws.beside).toBeNull()
    await act(async () => ws.openBeside('P1', 'S1'))
    expect(ws.beside).toBeNull()
  })
})

describe('running', () => {
  it('a held ⌘↵ starts one run, not one per key repeat', async () => {
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    backend.held.set('run.execute', [])
    const input = { language: 'javascript' as const, source: '1', spaceId: 'S1', pageId: 'P1' }
    let runs: Promise<unknown> = Promise.resolve()
    await act(async () => {
      runs = Promise.all([runner.execute(input), runner.execute(input), runner.execute(input)])
    })
    await act(async () => {
      backend.release('run.execute')
      await runs
    })
    expect(backend.callsTo('run.execute')).toHaveLength(1)
    expect(ws.runningPageIds).toEqual([])
  })
})

describe('sidebar undo', () => {
  it('undoes and redoes a rename, including one made from the page header', async () => {
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    await act(async () => {
      await ws.renamePage('P1', 'Renamed')
    })
    expect(backend.pages.P1.title).toBe('Renamed')
    await act(async () => {
      await ws.undoTree()
    })
    expect(backend.pages.P1.title).toBe('P1')
    expect(ws.page?.title).toBe('P1')
    await act(async () => {
      await ws.redoTree()
    })
    expect(backend.pages.P1.title).toBe('Renamed')
    expect(toast).toHaveBeenLastCalledWith('Redone: Rename “P1” to “Renamed”', expect.anything())
  })

  it('puts a trashed folder back with its pages, and trashes it again on redo', async () => {
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    await act(async () => ws.deleteFolder('F1'))
    expect(backend.folders.some((row) => row.id === 'F1')).toBe(false)
    expect(backend.pages.P2.deletedAt).not.toBeNull()
    await act(async () => {
      await ws.undoTree()
    })
    expect(backend.folders.some((row) => row.id === 'F1')).toBe(true)
    expect(backend.pages.P2).toMatchObject({ deletedAt: null, folderId: 'F1' })
    expect(ws.trees.S1?.folders[0]?.pages.map((page) => page.id)).toEqual(['P2'])
    await act(async () => {
      await ws.redoTree()
    })
    expect(backend.folders.some((row) => row.id === 'F1')).toBe(false)
  })

  it('undoes trashing a page and keeps it archived when it was', async () => {
    backend.pages.P3.archived = true
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    await act(async () => ws.deletePage('P3'))
    expect(backend.pages.P3).toMatchObject({ archived: false })
    await act(async () => {
      await ws.undoTree()
    })
    expect(backend.pages.P3).toMatchObject({ archived: true, deletedAt: null })
  })

  it('undoes a create by moving the page to the trash, and a move by moving it back', async () => {
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    let id = ''
    await act(async () => {
      id = (await ws.createPage('S1', 'markdown', 'Fresh', undefined, { folderId: null }))!.id
    })
    await act(async () => {
      await ws.movePage({ id: 'P1', folderId: 'F1', beforeId: null })
    })
    expect(backend.pages.P1.folderId).toBe('F1')
    await act(async () => {
      await ws.undoTree()
    })
    expect(backend.callsTo('pages.move').at(-1)).toMatchObject({ id: 'P1', folderId: null })
    await act(async () => {
      await ws.undoTree()
    })
    expect(backend.pages[id].deletedAt).not.toBeNull()
    expect(ws.tabs.some((tab) => tab.pageId === id)).toBe(false)
  })

  it('drops a step that can no longer apply and says why', async () => {
    storeTabs(['paper:desk', 'P1'], 'P1')
    await mount()
    await act(async () => {
      await ws.renameFolder('F1', 'Renamed')
    })
    backend.folders = backend.folders.filter((row) => row.id !== 'F1')
    let status = ''
    await act(async () => {
      status = (await ws.undoTree()).status
    })
    expect(status).toBe('dropped')
    expect(toast).toHaveBeenLastCalledWith(
      'Could not undo that. That folder no longer exists.',
      expect.anything()
    )
    await act(async () => {
      status = (await ws.redoTree()).status
    })
    expect(status).toBe('empty')
  })

  it('forgets the history of a deleted space', async () => {
    storeTabs(['paper:desk', 'Q1'], 'P1')
    await mount()
    await act(async () => {
      await ws.renamePage('Q1', 'Other')
    })
    await act(async () => ws.deleteSpace('S2'))
    let status = ''
    await act(async () => {
      status = (await ws.undoTree()).status
    })
    expect(status).toBe('empty')
  })
})
