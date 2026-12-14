import type { RunResult } from '../../shared/api'
import type { RunContext } from '../sandbox/protocol'

type Runner = (
  language: 'javascript' | 'typescript',
  source: string,
  context: RunContext
) => Promise<RunResult>

let runner: Runner = async () => ({ logs: [] })

/** Replaces the script process for the tests that follow. */
export function setRunner(next: Runner): void {
  runner = next
}

export function executeSnippetAsync(
  language: 'javascript' | 'typescript',
  source: string,
  context: RunContext
): Promise<RunResult> {
  return runner(language, source, context)
}
