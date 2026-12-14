import {
  newQuickJSWASMModule,
  type QuickJSContext,
  type QuickJSHandle,
  type QuickJSRuntime,
  type QuickJSWASMModule
} from 'quickjs-emscripten'
import { transform } from 'sucrase'
import { isGuideDataPageId, isGuidePageId } from '../../shared/guide-data'
import { pageLoadOptions, requirePage, savedPageTargets } from '../../shared/helpers/csv'
import { PAGE_TYPES } from '../../shared/page-types'
import { redactSave, secretRedactor } from '../../shared/redact'
import {
  LogSink,
  SaveSink,
  checkSave,
  limitOutcome,
  type RunReply
} from '../../shared/run-limits'
import type { Page } from '../../shared/api'
import {
  BRIDGE_GLOBAL,
  HOOKS_GLOBAL,
  PRELUDE_FILE,
  RUN_TIMEOUT_MS,
  type Bridge,
  type BridgeCall,
  type LoadedPage,
  type MainInfo,
  type RunRequest,
  type SavedReply
} from './protocol'

const MEMORY_LIMIT_BYTES = 256 * 1024 * 1024
/**
 * QuickJS's own stack limit, about 12,000 plain calls. Wasm frames use far more of the thread's
 * native stack than this, so the thread needs a large stack (see run-host.ts). If the native stack
 * runs out first, the run fails and the engine is discarded.
 */
const STACK_LIMIT_BYTES = 2 * 1024 * 1024
const MAX_TIMERS = 10_000
/** Longest message the sandbox may send; the prelude stays well under it. */
const MAX_CALL_CHARS = 8 * 1024 * 1024
/** Why a run that ended in an error wrote none of the pages it saved. */
export const NOT_SAVED_AFTER_ERROR = 'The script failed, so nothing was saved.'

let engine: Promise<QuickJSWASMModule> | undefined

/** One QuickJS wasm instance per process, replaced if a run leaves it in a bad state. */
function loadEngine(): Promise<QuickJSWASMModule> {
  engine ??= newQuickJSWASMModule()
  return engine
}

function describe(error: unknown): string {
  try {
    const message = (error as { message?: unknown } | null)?.message
    return typeof message === 'string' ? message : String(error)
  } catch {
    return 'Script failed'
  }
}

function compile(source: string, language: 'javascript' | 'typescript'): string {
  return transform(source, {
    transforms: language === 'typescript' ? ['typescript', 'imports'] : ['imports']
  }).code
}

/** The message of an error that escaped a call into the VM. */
function vmErrorText(vm: QuickJSContext, error: QuickJSHandle): string {
  try {
    if (vm.typeof(error) === 'string') return vm.getString(error)
    if (vm.typeof(error) !== 'object') return 'Script failed'
    const message = vm.getProp(error, 'message')
    try {
      return vm.typeof(message) === 'string' ? vm.getString(message) : 'Script failed'
    } finally {
      message.dispose()
    }
  } catch {
    return 'Script failed'
  }
}

/**
 * Runs one snippet in a fresh QuickJS runtime that holds only the prelude's helpers. The script
 * cannot reach this process: the only host function it sees takes and returns strings, timers
 * live here and fire back into the VM, and an interrupt handler stops it at the deadline even in
 * a loop inside a promise job or a timer.
 *
 * Pages the script saves are only collected here, checked and with secrets masked. The reply
 * carries them when the script finished without an error; main writes them.
 */
export async function runInSandbox(
  request: RunRequest,
  prelude: string,
  timeoutMs = RUN_TIMEOUT_MS,
  stackBytes = STACK_LIMIT_BYTES
): Promise<RunReply> {
  const started = Date.now()
  const { language, source, context } = request
  const secrets = context.secrets ?? {}
  const redact = secretRedactor(secrets)
  const sink = new LogSink()
  const saves = new SaveSink()
  const failed = (error: string): RunReply => redact({ logs: [], error })

  let code: string
  try {
    code = compile(source, language)
  } catch (error) {
    return failed(describe(error))
  }

  let quickjs: QuickJSWASMModule
  try {
    quickjs = await loadEngine()
  } catch (error) {
    engine = undefined
    return failed(`The script engine could not start (${describe(error)})`)
  }

  const current: Page = { ...context.page, content: source, type: language }
  // The Guide never writes pages, so its saves only have to read back within the run.
  const dryRun = isGuidePageId(current.id)
  /** The pages reads resolve against: the context's, with this run's saves laid over them. */
  let pages = context.pages
  let savedCount = 0
  const spaces = context.spaces ?? []
  const folders = context.folders ?? []
  const deadlineAt = started + timeoutMs
  const timedOutText = `Timed out after ${timeoutMs}ms`
  const timers = new Map<number, ReturnType<typeof setTimeout>>()
  const compiled = new Map<string, string>()

  let done = false
  let runtime: QuickJSRuntime
  let vm: QuickJSContext
  try {
    runtime = quickjs.newRuntime()
    runtime.setMemoryLimit(MEMORY_LIMIT_BYTES)
    runtime.setMaxStackSize(stackBytes)
    runtime.setInterruptHandler(() => done || Date.now() >= deadlineAt)
    vm = runtime.newContext()
  } catch (error) {
    engine = undefined
    return failed(`The script engine could not start (${describe(error)})`)
  }

  return new Promise((resolve) => {
    /** Set when a host error escaped the VM; the engine may be broken, so it is not reused. */
    let broken = false
    /** How many VM calls are on the stack. The VM is only torn down at zero. */
    let depth = 0
    let outcome: unknown = {}
    const hooks: QuickJSHandle[] = []

    const close = (): void => {
      if (broken) {
        engine = undefined
      } else {
        try {
          for (const hook of hooks) hook.dispose()
          vm.dispose()
          runtime.dispose()
        } catch {
          engine = undefined
        }
      }
      const result = limitOutcome(redact(outcome))
      const kept = saves.saves
      const pending =
        kept.length === 0
          ? {}
          : result.error === undefined
            ? { saves: kept }
            : {
                unsaved: kept.map(({ title, type }) => ({
                  title,
                  type,
                  reason: NOT_SAVED_AFTER_ERROR
                }))
              }
      resolve({ logs: sink.logs, ...result, ...pending })
    }

    const settle = (result: unknown): void => {
      if (done) return
      done = true
      clearTimeout(deadline)
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
      outcome = result
      if (depth === 0) close()
    }

    const deadline = setTimeout(
      () => settle({ error: timedOutText }),
      Math.max(0, deadlineAt - Date.now())
    )

    const late = (): boolean => Date.now() >= deadlineAt

    /** Handles an error that escaped a VM call: an interrupt, running out of memory or stack. */
    const failedInVm = (error: QuickJSHandle): void => {
      const text = done || late() ? timedOutText : vmErrorText(vm, error)
      error.dispose()
      settle({ error: text })
    }

    /**
     * Makes one call into the VM, then runs the promise jobs it queued. QuickJS turns an interrupt
     * inside a job into a rejection, so the deadline is also checked here.
     */
    const enter = (step: () => void): void => {
      if (done) return
      depth++
      try {
        step()
        while (!done && runtime.hasPendingJob() && !late()) {
          const jobs = runtime.executePendingJobs()
          if (jobs.error) failedInVm(jobs.error)
          else jobs.dispose()
        }
        if (late()) settle({ error: timedOutText })
      } catch (error) {
        broken = true
        settle({
          error:
            error instanceof RangeError
              ? 'Maximum call stack size exceeded'
              : `The script engine failed (${describe(error)})`
        })
      } finally {
        depth--
      }
      if (done && depth === 0) close()
    }

    const callHook = (hook: QuickJSHandle, arg?: number): void =>
      enter(() => {
        const args = arg === undefined ? [] : [vm.newNumber(arg)]
        const result = vm.callFunction(hook, vm.undefined, args)
        for (const handle of args) handle.dispose()
        if (result.error) failedInVm(result.error)
        else result.value.dispose()
      })

    const pageFor = (id: string): Page =>
      id === current.id ? current : (pages.find((page) => page.id === id) ?? current)

    const load = (call: Extract<BridgeCall, { op: 'page' }>): LoadedPage => {
      const from = pageFor(String(call.from))
      const spec = String(call.spec)
      const options = pageLoadOptions(call.kind, spec)
      const page = requirePage(spec, from, pages, spaces, { ...options, folders })
      let content = page.content
      if (page.type === 'javascript' || page.type === 'typescript') {
        content = compiled.get(page.id) ?? compile(page.content, page.type)
        compiled.set(page.id, content)
      }
      return { id: page.id, title: page.title, type: page.type, content }
    }

    /**
     * Keeps a page the script saves and lays it over the pages later reads see. It goes next to
     * the running page, whichever module called. Throws what main would refuse: a locked page, or
     * several pages the save could mean.
     */
    const save = (call: Extract<BridgeCall, { op: 'save' }>): SavedReply => {
      if (done) return null
      const checked = redactSave(checkSave(call), redact)
      const label = PAGE_TYPES[checked.type].label
      let targets = savedPageTargets(pages, current, checked.type, checked.title)
      if (dryRun && targets.length > 1) {
        const samples = targets.filter((page) => isGuideDataPageId(page.id))
        if (samples.length > 0) targets = samples
      }
      if (targets.length > 1) {
        throw new Error(
          `${targets.length} ${label} pages here are titled "${checked.title}". Rename one so the save knows which to replace.`
        )
      }
      const target = targets[0]
      if (target?.locked && !dryRun) {
        throw new Error(
          `"${checked.title}" is locked, so it was not replaced. Unlock it, or save under another name.`
        )
      }
      const stored = saves.add(checked)
      if (target) {
        pages = pages.map((page) =>
          page.id === target.id ? { ...page, content: stored.content } : page
        )
        return { id: target.id }
      }
      savedCount += 1
      const id = `paper:saved/${savedCount}`
      pages = [
        ...pages,
        {
          ...current,
          id,
          title: stored.title,
          type: stored.type,
          content: stored.content,
          locked: false,
          archived: false,
          deletedAt: null
        }
      ]
      return { id }
    }

    const handle = (call: BridgeCall): unknown => {
      switch (call.op) {
        case 'main':
          return { code, pageId: current.id, secrets } satisfies MainInfo
        case 'page':
          return load(call)
        case 'save':
          return save(call)
        case 'log':
          return !done && sink.push(redact(call.log))
        case 'timer': {
          const id = Number(call.id)
          if (!timers.has(id) && timers.size >= MAX_TIMERS) throw new Error('Too many timers')
          clearTimeout(timers.get(id))
          const fire = (): void => {
            timers.delete(id)
            callHook(hooks[2], id)
          }
          timers.set(id, setTimeout(fire, Math.max(0, Number(call.ms) || 0)))
          return null
        }
        case 'clearTimer':
          clearTimeout(timers.get(Number(call.id)))
          timers.delete(Number(call.id))
          return null
        case 'done':
          // Past the deadline the script may only have finished because it was interrupted.
          settle(late() ? { error: timedOutText } : call.result)
          return null
        default:
          throw new Error('Unknown script host call')
      }
    }

    const bridge: Bridge = (raw) => {
      try {
        if (raw.length > MAX_CALL_CHARS) throw new Error('Too much data for one call')
        return JSON.stringify({ value: handle(JSON.parse(raw) as BridgeCall) ?? null })
      } catch (error) {
        try {
          return JSON.stringify({ error: describe(error) })
        } catch {
          return '{"error":"Script host error"}'
        }
      }
    }

    enter(() => {
      const fn = vm.newFunction('bridge', (arg) => {
        const raw = arg !== undefined && vm.typeof(arg) === 'string' ? vm.getString(arg) : ''
        return vm.newString(bridge(raw))
      })
      vm.setProp(vm.global, BRIDGE_GLOBAL, fn)
      fn.dispose()
      const loaded = vm.evalCode(prelude, PRELUDE_FILE)
      if (loaded.error) {
        const text = late() ? timedOutText : vmErrorText(vm, loaded.error)
        loaded.error.dispose()
        settle({ error: `The script helpers failed to load (${text})` })
        return
      }
      loaded.value.dispose()
      const box = vm.getProp(vm.global, HOOKS_GLOBAL)
      for (const name of ['main', 'flush', 'fire']) hooks.push(vm.getProp(box, name))
      box.dispose()
      vm.unwrapResult(vm.evalCode(`delete globalThis.${HOOKS_GLOBAL}`)).dispose()
    })
    if (done) return
    callHook(hooks[0])
    if (!done) callHook(hooks[1])
  })
}
