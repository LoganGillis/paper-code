import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  assertInside,
  isInside,
  isMissingFile,
  readTextFile,
  resolveInside,
  safeSegment
} from './safe-path'

let root = ''
let outside = ''

beforeAll(async () => {
  const base = await mkdtemp(join(tmpdir(), 'paper-safe-path-'))
  root = join(base, 'export')
  outside = join(base, 'secret.txt')
  await mkdir(join(root, 'Notes'), { recursive: true })
  await writeFile(join(root, 'Notes', 'a.md'), 'a')
  await writeFile(outside, 'nope')
  await symlink(outside, join(root, 'link.md'))
})

describe('isInside', () => {
  it('compares resolved paths, not strings', () => {
    expect(isInside('/a/b', '/a/b/c')).toBe(true)
    expect(isInside('/a/b', '/a/b')).toBe(true)
    expect(isInside('/a/b', '/a/bc')).toBe(false)
    expect(isInside('/a/b', '/a')).toBe(false)
    expect(isInside('/a/b', '/a/b/..notes')).toBe(true)
  })
})

describe('resolveInside', () => {
  it('accepts files inside the export folder', async () => {
    await expect(resolveInside(root, 'Notes/a.md')).resolves.toBe(join(root, 'Notes', 'a.md'))
  })

  it('rejects traversal and absolute paths', async () => {
    await expect(resolveInside(root, '../secret.txt')).rejects.toThrow(/outside/)
    await expect(resolveInside(root, 'Notes/../../secret.txt')).rejects.toThrow(/outside/)
    await expect(resolveInside(root, outside)).rejects.toThrow(/outside/)
  })

  it('rejects a symlink that leaves the folder', async () => {
    await expect(resolveInside(root, 'link.md')).rejects.toThrow(/outside/)
  })
})

describe('safeSegment', () => {
  it('replaces separators and characters Windows rejects', () => {
    expect(safeSegment('sales: 2026')).toBe('sales- 2026')
    expect(safeSegment('a/b\\c')).toBe('a-b-c')
    expect(safeSegment('  ')).toBe('Untitled')
  })

  it('never yields a name that walks out of the folder', () => {
    expect(safeSegment('..')).toBe('_')
    expect(safeSegment('.')).toBe('_')
    expect(safeSegment(' ... ')).toBe('_')
    expect(safeSegment('../..')).toBe('..-_')
  })

  it('drops trailing dots and device names Windows cannot write', () => {
    expect(safeSegment('Notes.')).toBe('Notes_')
    expect(safeSegment('v2...')).toBe('v2_')
    expect(safeSegment('CON')).toBe('_CON')
    expect(safeSegment('nul.txt')).toBe('_nul.txt')
    expect(safeSegment('Console')).toBe('Console')
  })
})

describe('assertInside', () => {
  it('accepts only paths strictly below the root', () => {
    expect(() => assertInside('/a/b', '/a/b/c')).not.toThrow()
    expect(() => assertInside('/a/b', '/a/b')).toThrow(/outside/)
    expect(() => assertInside('/a/b', '/a/b/../c')).toThrow(/outside/)
    expect(() => assertInside('/a/b', '/a')).toThrow(/outside/)
  })
})

describe('readTextFile', () => {
  it('reads a file under the limit and refuses a larger one before reading it', async () => {
    const file = join(root, 'Notes', 'a.md')
    await expect(readTextFile(file, 10)).resolves.toBe('a')
    await writeFile(join(root, 'big.csv'), 'x'.repeat(3 * 1024 * 1024))
    await expect(readTextFile(join(root, 'big.csv'), 1024 * 1024)).rejects.toThrow(
      '"big.csv" is too large (3 MB). Paper opens files up to 1 MB.'
    )
  })

  it('reports a missing file as missing', async () => {
    const error = await readTextFile(join(root, 'nope.md'), 10).catch((cause: unknown) => cause)
    expect(isMissingFile(error)).toBe(true)
    await expect(readTextFile(join(root, 'Notes'), 10)).rejects.toThrow(/not a file/)
  })
})
