import { mkdtempSync, rmSync } from 'node:fs'
import { register } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const here = new URL('./', import.meta.url).href

// Swaps Electron, the toolkit, the updater, and the script process for the stubs beside this file.
const hooks = `
const stubs = new Map([
  ['electron', ${JSON.stringify(`${here}electron.ts`)}],
  ['@electron-toolkit/utils', ${JSON.stringify(`${here}toolkit.ts`)}]
])
const replaced = [
  ['/src/main/updates.ts', ${JSON.stringify(`${here}updates.ts`)}],
  ['/src/main/run-pool.ts', ${JSON.stringify(`${here}run-pool.ts`)}]
]
export async function resolve(specifier, context, next) {
  if (stubs.has(specifier)) return { url: stubs.get(specifier), shortCircuit: true }
  const resolved = await next(specifier, context)
  for (const [suffix, url] of replaced) {
    if (resolved.url.endsWith(suffix)) return { url, shortCircuit: true }
  }
  return resolved
}
`

/**
 * Loads the main process against stubbed Electron and a new database in a temp folder. Import
 * main-process modules only through this (or dynamically after it), never statically.
 */
export async function openTestApp(): Promise<{
  procedures: typeof import('../procedures').procedures
  prisma: ReturnType<typeof import('../db').getPrisma>
  db: typeof import('../db')
  electron: typeof import('./electron')
  runPool: typeof import('./run-pool')
  dir: string
  close: () => Promise<void>
}> {
  const dir = mkdtempSync(join(tmpdir(), 'paper-main-test-'))
  process.env.PAPER_TEST_USER_DATA = dir
  register(`data:text/javascript,${encodeURIComponent(hooks)}`)
  const db = await import('../db')
  const { procedures } = await import('../procedures')
  const electron = await import('./electron')
  const runPool = await import('./run-pool')
  const prisma = db.getPrisma()
  return {
    procedures,
    prisma,
    db,
    electron,
    runPool,
    dir,
    close: async () => {
      await prisma.$disconnect()
      rmSync(dir, { recursive: true, force: true })
    }
  }
}
