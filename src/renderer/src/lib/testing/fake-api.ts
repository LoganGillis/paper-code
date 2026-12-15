import type { FolderNode, Page, PageSummary, RpcResult, Space, SpaceTree } from '@shared/api'

type FolderRow = { id: string; spaceId: string; parentId: string | null; name: string }
type Input = Record<string, unknown> & { id?: string }
type Handler = (input: Input) => unknown

/** An in-memory stand-in for main's RPC handlers, enough for the workspace's flows. */
export class FakeBackend {
  spaces: Space[] = []
  folders: FolderRow[] = []
  pages: Record<string, Page> = {}
  versions: Record<string, { pageId: string; title: string; content: string }> = {}
  calls: Array<{ path: string; input: Input }> = []
  /** Paths that fail with "boom". */
  failing = new Set<string>()
  /** Paths whose replies wait until `release(path)`. */
  held = new Map<string, Array<() => void>>()
  private tick = 0

  stamp(): string {
    this.tick += 1
    return new Date(Date.UTC(2026, 0, 1) + this.tick * 1000).toISOString()
  }

  space(id: string, name = id): Space {
    const space: Space = {
      id,
      name,
      icon: 'Folder',
      iconColor: 'slate',
      secretsExposed: false,
      createdAt: '',
      updatedAt: ''
    }
    this.spaces.push(space)
    return space
  }

  folder(id: string, spaceId: string, parentId: string | null = null): void {
    this.folders.push({ id, spaceId, parentId, name: id })
  }

  page(id: string, extra: Partial<Page> = {}): Page {
    const page: Page = {
      id,
      spaceId: 'S1',
      folderId: null,
      title: id,
      type: 'markdown',
      content: `content-${id}`,
      description: '',
      icon: 'FileText',
      iconColor: 'slate',
      sortOrder: 0,
      archived: false,
      deletedAt: null,
      locked: false,
      spellcheck: false,
      createdAt: '',
      updatedAt: this.stamp(),
      ...extra
    }
    this.pages[id] = page
    return page
  }

  release(path: string): void {
    for (const resume of this.held.get(path) ?? []) resume()
    this.held.delete(path)
  }

  callsTo(path: string): Input[] {
    return this.calls.filter((call) => call.path === path).map((call) => call.input)
  }

  private folderNode(row: FolderRow, live: PageSummary[]): FolderNode {
    return {
      id: row.id,
      name: row.name,
      parentId: row.parentId,
      sortOrder: 0,
      icon: 'Folder',
      iconColor: 'slate',
      folders: this.folders
        .filter((child) => child.parentId === row.id)
        .map((child) => this.folderNode(child, live)),
      pages: live.filter((page) => page.folderId === row.id)
    }
  }

  tree(spaceId: string): SpaceTree {
    const space = this.spaces.find((item) => item.id === spaceId)
    if (!space) throw new Error('Space not found')
    const mine = Object.values(this.pages).filter((page) => page.spaceId === spaceId)
    const live = mine.filter((page) => !page.archived && !page.deletedAt)
    const summary = (page: Page): PageSummary => ({ ...page })
    return {
      space,
      folders: this.folders
        .filter((row) => row.spaceId === spaceId && row.parentId === null)
        .map((row) => this.folderNode(row, live.map(summary))),
      pages: live.filter((page) => !page.folderId).map(summary),
      archivedPages: mine.filter((page) => page.archived && !page.deletedAt).map(summary),
      trashedPages: mine.filter((page) => page.deletedAt).map(summary)
    }
  }

  private subtree(id: string): string[] {
    return [
      id,
      ...this.folders.filter((row) => row.parentId === id).flatMap((row) => this.subtree(row.id))
    ]
  }

  private find(id: string | undefined): Page {
    const page = id ? this.pages[id] : undefined
    if (!page) throw new Error('Page not found')
    return page
  }

  handlers: Record<string, Handler> = {
    'app.getConfig': () => ({ seededThisLaunch: false }),
    'spaces.list': () => this.spaces,
    'spaces.getTree': (input) => this.tree(String(input.id)),
    'spaces.create': (input) => this.space(`S${this.spaces.length + 1}`, String(input.name)),
    'spaces.update': () => undefined,
    'spaces.delete': (input) => {
      this.spaces = this.spaces.filter((space) => space.id !== input.id)
      this.folders = this.folders.filter((row) => row.spaceId !== input.id)
      for (const page of Object.values(this.pages)) {
        if (page.spaceId === input.id) delete this.pages[page.id]
      }
    },
    'folders.create': (input) => {
      const id = `G${this.folders.length + 1}`
      const row = {
        id,
        spaceId: String(input.spaceId),
        parentId: (input.parentId as string | null | undefined) ?? null,
        name: String(input.name)
      }
      this.folders.push(row)
      return this.folderNode(row, [])
    },
    'folders.update': (input) => {
      const row = this.folders.find((item) => item.id === input.id)
      if (!row) throw new Error('That folder no longer exists.')
      if (typeof input.name === 'string') row.name = input.name
      return this.folderNode(row, [])
    },
    'folders.move': () => undefined,
    'folders.duplicate': (input) => {
      const source = this.folders.find((row) => row.id === input.id)
      if (!source) throw new Error('Folder not found')
      const row = { ...source, id: `${source.id}-copy`, name: `${source.name} copy` }
      this.folders.push(row)
      return this.folderNode(row, [])
    },
    'folders.delete': (input) => {
      const ids = this.subtree(String(input.id))
      if (!this.folders.some((row) => row.id === input.id)) {
        throw new Error('That folder no longer exists.')
      }
      const snapshot = {
        spaceId: this.folders.find((row) => row.id === input.id)!.spaceId,
        folders: ids.map((id) => ({ ...this.folders.find((row) => row.id === id)! })),
        pages: [] as Array<{ id: string; folderId: string; trashed: boolean }>
      }
      for (const page of Object.values(this.pages)) {
        if (page.folderId && ids.includes(page.folderId)) {
          snapshot.pages.push({ id: page.id, folderId: page.folderId, trashed: !!page.deletedAt })
          Object.assign(page, { deletedAt: this.stamp(), archived: false, folderId: null })
        }
      }
      this.folders = this.folders.filter((row) => !ids.includes(row.id))
      return snapshot
    },
    'folders.restore': (input) => {
      const folders = input.folders as FolderRow[]
      if (folders.some((row) => this.folders.some((item) => item.id === row.id))) {
        throw new Error('That folder is already back.')
      }
      this.folders.push(...folders.map((row) => ({ ...row })))
      for (const entry of input.pages as Array<{
        id: string
        folderId: string
        trashed: boolean
      }>) {
        const page = this.pages[entry.id]
        if (!page) continue
        page.folderId = entry.folderId
        if (!entry.trashed) page.deletedAt = null
      }
      return { pages: (input.pages as unknown[]).length, missing: 0 }
    },
    'pages.get': (input) => ({ ...this.find(input.id) }),
    'pages.create': (input) => {
      const id = `N${Object.keys(this.pages).length + 1}`
      return {
        ...this.page(id, {
          spaceId: String(input.spaceId),
          folderId: (input.folderId as string | null | undefined) ?? null,
          title: String(input.title),
          type: input.type as Page['type'],
          content: typeof input.content === 'string' ? input.content : ''
        })
      }
    },
    'pages.update': (input) => {
      const { id, ...patch } = input
      const page = this.find(id)
      if (page.locked && patch.content !== undefined) throw new Error('This page is locked.')
      Object.assign(page, patch, { updatedAt: this.stamp() })
      return { ...page }
    },
    'pages.delete': (input) => {
      Object.assign(this.find(input.id), { deletedAt: this.stamp(), archived: false })
    },
    'pages.restore': (input) => {
      const page = this.find(input.id)
      if (input.archived !== undefined && !page.deletedAt) {
        throw new Error('That page is not in the trash.')
      }
      page.deletedAt = null
      if (typeof input.archived === 'boolean') page.archived = input.archived
      return { ...page }
    },
    'pages.purge': (input) => {
      delete this.pages[String(input.id)]
    },
    'pages.move': (input) => {
      const page = this.find(input.id)
      const folder = this.folders.find((row) => row.id === input.folderId)
      if (folder && folder.spaceId !== page.spaceId) throw new Error('Pages stay in their space.')
      page.folderId = (input.folderId as string | null | undefined) ?? null
    },
    'pages.snapshot': () => ({}),
    'pages.restoreVersion': (input) => {
      const page = this.find(input.id)
      const version = this.versions[String(input.versionId)]
      if (!version || version.pageId !== page.id) throw new Error('Version not found')
      Object.assign(page, {
        title: version.title,
        content: version.content,
        updatedAt: this.stamp()
      })
      return { ...page }
    },
    'run.execute': () => ({ logs: [] })
  }

  invoke = async (path: string, input?: unknown): Promise<RpcResult> => {
    const args = (input ?? {}) as Input
    this.calls.push({ path, input: args })
    const hold = this.held.get(path)
    if (hold) await new Promise<void>((resume) => hold.push(resume))
    try {
      if (this.failing.has(path)) throw new Error('boom')
      const handler = this.handlers[path]
      if (!handler) throw new Error(`No fake for ${path}`)
      return { ok: true, data: structuredClone(handler(args)) }
    } catch (cause) {
      return { ok: false, error: { message: cause instanceof Error ? cause.message : 'failed' } }
    }
  }
}

/** Puts `backend` behind `window.api` the way the preload does. */
export function installFakeApi(backend: FakeBackend): void {
  const target = window as unknown as Record<string, unknown>
  target.api = {
    invoke: backend.invoke,
    onFlushSaves: () => () => undefined,
    onCloseTab: () => () => undefined
  }
}
