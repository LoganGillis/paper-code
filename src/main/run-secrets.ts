import type { RunResult } from '../shared/api'
import { redactSecrets } from '../shared/redact'
import { unsealSecret } from './secrets'

type SpaceSecrets = {
  id: string
  secretsExposed: boolean
  secrets: Array<{ key: string; valueEnc: string }>
}

export type NamedSecret = { name: string; value: string }

function unseal(valueEnc: string): string | null {
  try {
    return unsealSecret(valueEnc)
  } catch {
    return null
  }
}

/**
 * The secrets a script in `spaceId` sees: its own space's, plus those of spaces that expose
 * theirs (its own space wins a name clash, then the first exposed space). A secret that cannot be
 * unsealed is left out of `bag` and named in `locked`, so one bad secret does not stop every run.
 */
export function buildRunSecrets(
  spaces: SpaceSecrets[],
  spaceId: string
): { bag: Record<string, string>; locked: string[] } {
  const bag = Object.create(null) as Record<string, string>
  const claimed = new Set<string>()
  const locked: string[] = []
  const current = spaces.filter((space) => space.id === spaceId)
  const exposed = spaces.filter((space) => space.id !== spaceId && space.secretsExposed)
  for (const space of [...current, ...exposed]) {
    for (const secret of space.secrets) {
      if (claimed.has(secret.key)) continue
      claimed.add(secret.key)
      const value = unseal(secret.valueEnc)
      if (value === null) locked.push(secret.key)
      else bag[secret.key] = value
    }
  }
  return { bag, locked }
}

/** Every secret value in every space that can be unsealed, for redacting stored run history. */
export function allSecretValues(spaces: SpaceSecrets[]): NamedSecret[] {
  const seen = new Set<string>()
  const out: NamedSecret[] = []
  for (const space of spaces) {
    for (const secret of space.secrets) {
      const value = unseal(secret.valueEnc)
      if (value === null || seen.has(value)) continue
      seen.add(value)
      out.push({ name: secret.key, value })
    }
  }
  return out
}

/** Masks every value in `secrets` the way {@link redactSecrets} does, even when names repeat. */
export function redactAll<T>(value: T, secrets: NamedSecret[]): T {
  // redactSecrets takes one value per name, so clashing names go in later passes, longest first.
  const sorted = [...secrets].sort((a, b) => b.value.length - a.value.length)
  const passes: Array<Record<string, string>> = []
  let pass = Object.create(null) as Record<string, string>
  for (const secret of sorted) {
    if (Object.hasOwn(pass, secret.name)) {
      passes.push(pass)
      pass = Object.create(null) as Record<string, string>
    }
    pass[secret.name] = secret.value
  }
  passes.push(pass)
  return passes.reduce((out, next) => redactSecrets(out, next), value)
}

/** Redacts a stored run row: `logs` is a JSON array, `result` and `error` plain text. */
export function redactStoredRun<
  T extends { logs: string; result: string | null; error: string | null }
>(row: T, secrets: NamedSecret[]): T {
  if (secrets.length === 0) return row
  let logs: string
  try {
    logs = JSON.stringify(redactAll(JSON.parse(row.logs) as unknown, secrets))
  } catch {
    logs = redactAll(row.logs, secrets)
  }
  return {
    ...row,
    logs,
    result: row.result === null ? null : redactAll(row.result, secrets),
    error: row.error === null ? null : redactAll(row.error, secrets)
  }
}

const MISSING = (name: string): string => `No secret named "${name}" in this space`

/**
 * The script process reports a secret left out of the bag as missing. When it exists but could
 * not be unsealed, say so instead.
 */
export function explainLockedSecrets(result: RunResult, locked: string[]): RunResult {
  if (locked.length === 0) return result
  const explain = (text: string): string =>
    locked.reduce(
      (out, name) =>
        out
          .split(MISSING(name))
          .join(
            `Secret "${name}" could not be unlocked on this computer. Replace it from the space menu.`
          ),
      text
    )
  return {
    ...result,
    logs: result.logs.map((log) => ({ ...log, message: explain(log.message) })),
    ...(result.error !== undefined ? { error: explain(result.error) } : {})
  }
}
