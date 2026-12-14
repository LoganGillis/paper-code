import { describe, expect, it } from 'vitest'
import type { FolderNode, PageSummary, PageType, SpaceTree } from '@shared/api'
import { pagePool, sourcePage } from '@/lib/page-specs'
import { buildEnv } from './env'
import type { Env, SpecMode } from './infer'
import { PageDataStore } from './page-data'

function summary(
  id: string,
  title: string,
  type: PageType,
  folderId: string | null = null
): PageSummary {
  return {
    id,
    title,
    type,
    folderId,
    icon: 'FileText',
    iconColor: 'slate',
    sortOrder: 0,
    archived: false,
    deletedAt: null,
    locked: false,
    spellcheck: true,
    updatedAt: ''
  } as PageSummary
}

function folder(id: string, name: string, pages: PageSummary[]): FolderNode {
  return {
    id,
    name,
    parentId: null,
    sortOrder: 0,
    icon: 'Folder',
    iconColor: 'slate',
    folders: [],
    pages
  }
}

function tree(
  id: string,
  name: string,
  pages: PageSummary[],
  folders: FolderNode[] = []
): SpaceTree {
  return {
    space: {
      id,
      name,
      icon: 'Box',
      iconColor: 'slate',
      secretsExposed: false,
      createdAt: '',
      updatedAt: ''
    },
    folders,
    pages,
    archivedPages: [],
    trashedPages: []
  } as SpaceTree
}

const trees = {
  a: tree(
    'a',
    'Home',
    [
      summary('script', 'report', 'javascript'),
      summary('orders', 'Orders', 'csv'),
      summary('dj', 'Data', 'json'),
      summary('dc', 'Data', 'csv')
    ],
    [
      folder('x', 'X', [summary('x-log', 'Log', 'csv', 'x')]),
      folder('y', 'Y', [summary('y-log', 'Log', 'csv', 'y')])
    ]
  ),
  b: tree('b', 'Work', [
    summary('b-orders', 'Orders', 'csv'),
    summary('leads', "Bob's leads", 'csv')
  ])
}

const pool = pagePool(trees)

function envFor(from = sourcePage(pool, 'script', 'a'), ready = true): Env {
  const store = new PageDataStore(
    async () => ({ type: 'csv' as const, content: '' }),
    (work) => work()
  )
  return buildEnv({ pool, from, store, secrets: ['API_KEY'], ready, version: 1 })
}

function specs(env: Env, mode: SpecMode): string[] {
  return env.options(mode).map((option) => option.spec)
}

describe('page options', () => {
  it('completes same-space titles bare and other spaces with the space name', () => {
    const csv = specs(envFor(), 'csv')
    expect(csv).toContain('Orders')
    expect(csv).toContain('Work/Orders')
    expect(csv).toContain("Work/Bob's leads")
    expect(csv.indexOf('Orders')).toBeLessThan(csv.indexOf('Work/Orders'))
  })

  it('uses the full path when a title repeats in the space', () => {
    const csv = specs(envFor(), 'csv')
    expect(csv).toContain('Home/X/Log')
    expect(csv).toContain('Home/Y/Log')
  })

  it('adds the extension when only the type tells pages apart', () => {
    const env = envFor()
    expect(specs(env, 'csv')).toContain('Data')
    expect(specs(env, 'json')).toContain('Data')
    expect(specs(env, 'module')).toEqual(expect.arrayContaining(['Data.csv', 'Data.json']))
  })

  it('prefers the bare title for the one in the script’s own folder', () => {
    const csv = specs(envFor(sourcePage(pool, 'new', 'a', 'x')), 'csv')
    expect(csv).toContain('Log')
    expect(csv).toContain('Home/Y/Log')
  })

  it('leaves the script itself out and lists scripts only for import', () => {
    const env = envFor()
    expect(specs(env, 'module')).not.toContain('report')
    expect(specs(env, 'csv').every((spec) => !spec.includes('report'))).toBe(true)
  })

  it('offers longer paths that reach the same page', () => {
    const env = envFor()
    const orders = env.options('csv').find((option) => option.spec === 'Orders')
    expect(orders?.paths()).toEqual(['Home/Orders'])
    const log = env.options('csv').find((option) => option.spec === 'Home/X/Log')
    expect(log?.paths()).toEqual([])
  })
})

describe('resolve', () => {
  it('finds pages with the run-time rules and messages', () => {
    const env = envFor()
    expect(env.resolve('Orders', 'csv', 'script')).toMatchObject({
      status: 'ok',
      page: { id: 'orders', where: 'Home' }
    })
    expect(env.resolve('Work/Orders', 'csv', 'script')).toMatchObject({
      status: 'ok',
      page: { id: 'b-orders', where: 'Work' }
    })
    expect(env.resolve('Home/X/Log', 'csv', 'script')).toMatchObject({
      status: 'ok',
      page: { where: 'Home/X' }
    })
    expect(env.resolve('nope', 'csv', 'script')).toEqual({
      status: 'missing',
      message: 'Cannot find CSV "nope"'
    })
    expect(env.resolve('Orders', 'json', 'script').status).toBe('missing')
    const twice = env.resolve('Log', 'csv', 'script')
    expect(twice.status).toBe('ambiguous')
    expect(twice.status === 'ambiguous' && twice.message).toContain('Home/X/Log')
  })

  it('knows nothing until the page list has loaded', () => {
    expect(envFor(undefined, false).resolve('nope', 'csv', 'script')).toEqual({ status: 'unknown' })
  })
})
