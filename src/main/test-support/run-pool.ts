import type { RunReply } from '../../shared/run-limits'
import type { RunContext } from '../sandbox/protocol'

type Runner = (
  language: 'javascript' | 'typescript',
  source: string,
  context: RunContext
) => Promise<RunReply>

let runner: Runner = async () => ({ logs: [] })

/** Replaces the script process for the tests that follow. */
export function setRunner(next: Runner): void {
  runner = next
}

export function executeSnippetAsync(
  language: 'javascript' | 'typescript',
  source: string,
  context: RunContext
): Promise<RunReply> {
  return runner(language, source, context)
}
