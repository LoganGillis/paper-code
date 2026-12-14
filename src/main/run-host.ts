// Entry for the isolated script process (Electron utilityProcess). It only runs scripts; it has
// no database, window, or IPC access, and user code runs in QuickJS, not in this Node.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import prelude from 'virtual:sandbox-prelude'
import type { RunReply } from '../shared/run-limits'
import { runInSandbox } from './sandbox/host'
import type { RunRequest } from './sandbox/protocol'

type Reply = { ok: true; result: RunReply } | { ok: false; error: string }

/**
 * The run happens on a worker thread so it can have a large native stack: QuickJS's wasm frames
 * need many times its own stack limit, and the main thread's stack is fixed at about 1 MB.
 */
const STACK_MB = 64
const HEAP_MB = 512

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

if (isMainThread) {
  const port = process.parentPort
  port.once('message', (event: { data: RunRequest }) => {
    let replied = false
    const reply = (message: Reply): void => {
      if (replied) return
      replied = true
      port.postMessage(message)
    }
    let worker: Worker
    try {
      worker = new Worker(__filename, {
        workerData: event.data,
        resourceLimits: { stackSizeMb: STACK_MB, maxOldGenerationSizeMb: HEAP_MB }
      })
    } catch (cause) {
      reply({ ok: false, error: `The script runner could not start (${describe(cause)})` })
      return
    }
    worker.once('message', (message: Reply) => reply(message))
    worker.once('error', (cause) => {
      reply({ ok: false, error: `The script runner crashed (${describe(cause)})` })
    })
    worker.once('exit', (code) => {
      reply({ ok: false, error: `The script runner stopped unexpectedly (exit code ${code})` })
    })
  })
} else {
  const send = (message: Reply): void => {
    try {
      parentPort?.postMessage(message)
    } catch (cause) {
      parentPort?.postMessage({
        ok: false,
        error: `Could not send the result back (${describe(cause)})`
      } satisfies Reply)
    }
  }
  void runInSandbox(workerData as RunRequest, prelude).then(
    (result) => send({ ok: true, result }),
    (cause: unknown) => send({ ok: false, error: describe(cause) })
  )
}
