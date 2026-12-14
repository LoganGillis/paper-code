import { AsyncLocalStorage } from 'node:async_hooks'
import type { Prisma, PrismaClient } from '../generated/prisma/client'

export type Tx = Prisma.TransactionClient

type Hold = { released: boolean }

const holds = new AsyncLocalStorage<Hold>()
let tail: Promise<void> = Promise.resolve()

/**
 * Runs `fn` while holding the process-wide database lock. Paper has one SQLite connection, so a
 * query that runs while an interactive transaction awaits lands inside that transaction and is
 * lost if it rolls back. Queries `fn` makes (in its own async context) pass straight through.
 * Never hold the lock across a script run or a dialog.
 */
export async function withDbLock<T>(fn: () => Promise<T>): Promise<T> {
  const held = holds.getStore()
  if (held && !held.released) return fn()
  const previous = tail
  let release = (): void => {}
  tail = new Promise<void>((resolve) => {
    release = resolve
  })
  try {
    await previous
    const hold: Hold = { released: false }
    try {
      return await holds.run(hold, fn)
    } finally {
      // Async work that outlives `fn` must queue like everyone else.
      hold.released = true
    }
  } finally {
    release()
  }
}

type TransactionOptions = { timeout?: number }

/** Runs `fn` in one interactive transaction on `client` while holding the lock. Do not nest. */
export function runTransaction<T>(
  client: PrismaClient,
  fn: (tx: Tx) => Promise<T>,
  options?: TransactionOptions
): Promise<T> {
  return withDbLock(() =>
    client.$transaction(fn, { maxWait: 10_000, timeout: options?.timeout ?? 60_000 })
  )
}

export type LockedDatabase = {
  /** Every operation waits for the lock; calls from the lock holder pass through. */
  client: PrismaClient
  transaction: <T>(fn: (tx: Tx) => Promise<T>, options?: TransactionOptions) => Promise<T>
}

export function lockDatabase(base: PrismaClient): LockedDatabase {
  const client = base.$extends({
    query: {
      $allOperations({ args, query }) {
        return withDbLock(() => query(args))
      }
    }
  }) as unknown as PrismaClient
  return {
    client,
    // The base client's transaction skips the hook: the lock is held for all of it already.
    transaction: (fn, options) => runTransaction(base, fn, options)
  }
}
