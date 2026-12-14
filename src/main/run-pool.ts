import { join } from 'node:path'
import { utilityProcess, type UtilityProcess } from 'electron'
import type { RunResult } from '../shared/api'
import { clip, limitRunResult } from '../shared/run-limits'
import { RUN_TIMEOUT_MS, type RunContext } from './sandbox/protocol'

/** Extra time the process gets to report its own timeout before it is killed. */
const KILL_GRACE_MS = 1500
const START_TIMEOUT_MS = 10_000
/** Script processes at once. Runs past this wait in a short queue; past the queue they fail. */
export const MAX_RUNNING = 3
export const MAX_WAITING = 6
/** Main re-limits the reply at twice the runner's limits, so it only trims a misbehaving runner. */
const REPLY_SCALE = 2

export const TOO_MANY_RUNS =
  'Too many scripts are running. Wait for one to finish, then run it again.'

type HostReply = { ok?: unknown; result?: unknown; error?: unknown }

let running = 0
const waiting: Array<() => void> = []

function failure(error: string): RunResult {
  return { logs: [], error }
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

/** The runner's environment. An empty object would mean the full environment, so it never is. */
function runnerEnv(): Record<string, string> {
  const env: Record<string, string> = { PAPER_SCRIPT_RUNNER: '1' }
  for (const key of ['TZ', 'SystemRoot', 'windir', 'LD_LIBRARY_PATH']) {
    const value = process.env[key]
    if (value) env[key] = value
  }
  return env
}

function runInProcess(
  language: 'javascript' | 'typescript',
  source: string,
  context: RunContext
): Promise<RunResult> {
  return new Promise((resolve) => {
    let child: UtilityProcess
    try {
      child = utilityProcess.fork(join(__dirname, 'run-host.js'), [], {
        serviceName: 'Paper script runner',
        stdio: 'ignore',
        env: runnerEnv()
      })
    } catch (cause) {
      console.error('Script process failed to start', cause)
      resolve(failure(`The script runner could not start (${describe(cause)})`))
      return
    }

    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const finish = (result: RunResult): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      child.kill()
      resolve(result)
    }

    timer = setTimeout(() => {
      finish(failure('The script runner did not start in time'))
    }, START_TIMEOUT_MS)

    child.once('spawn', () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        finish(failure(`Timed out after ${RUN_TIMEOUT_MS}ms`))
      }, RUN_TIMEOUT_MS + KILL_GRACE_MS)
      try {
        child.postMessage({ language, source, context })
      } catch (cause) {
        finish(failure(`The script could not be sent to the runner (${describe(cause)})`))
      }
    })
    child.once('message', (message: unknown) => {
      const reply = (message ?? {}) as HostReply
      if (reply.ok === true && reply.result) finish(limitRunResult(reply.result, REPLY_SCALE))
      else finish(failure(typeof reply.error === 'string' ? clip(reply.error) : 'Script failed'))
    })
    child.once('error', (type: string) => {
      console.error('Script process error', type)
      finish(failure(`The script runner crashed (${type})`))
    })
    child.once('exit', (code) => {
      finish(failure(`The script runner stopped unexpectedly (exit code ${code})`))
    })
  })
}

/**
 * Runs a snippet in its own short-lived utility process. Scripts never run in the main process:
 * if the process cannot start, crashes, or exits early, the run fails with an error. The process
 * is killed after the run timeout even when the script is stuck in async work. At most
 * {@link MAX_RUNNING} processes run at once.
 */
export function executeSnippetAsync(
  language: 'javascript' | 'typescript',
  source: string,
  context: RunContext
): Promise<RunResult> {
  if (running >= MAX_RUNNING && waiting.length >= MAX_WAITING) {
    return Promise.resolve(failure(TOO_MANY_RUNS))
  }
  return new Promise((resolve) => {
    const start = (): void => {
      running++
      const done = (result: RunResult): void => {
        running--
        waiting.shift()?.()
        resolve(result)
      }
      runInProcess(language, source, context).then(done, (cause: unknown) =>
        done(failure(describe(cause)))
      )
    }
    if (running < MAX_RUNNING) start()
    else waiting.push(start)
  })
}
