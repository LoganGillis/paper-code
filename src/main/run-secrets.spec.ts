import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    decryptString: (value: Buffer) => {
      const text = value.toString()
      if (!text.startsWith('ok:')) throw new Error('Error while decrypting the ciphertext')
      return text.slice(3)
    }
  }
}))

const { allSecretValues, buildRunSecrets, explainLockedSecrets, redactAll, redactStoredRun } =
  await import('./run-secrets')

const sealed = (value: string): string => `enc:${Buffer.from(`ok:${value}`).toString('base64')}`
const broken = `enc:${Buffer.from('garbage').toString('base64')}`

const spaces = [
  {
    id: 'home',
    secretsExposed: false,
    secrets: [
      { key: 'API_KEY', valueEnc: sealed('home-key-123') },
      { key: 'BROKEN', valueEnc: broken }
    ]
  },
  {
    id: 'shared',
    secretsExposed: true,
    secrets: [
      { key: 'API_KEY', valueEnc: sealed('shared-key-456') },
      { key: 'TOKEN', valueEnc: sealed('shared-token') }
    ]
  },
  { id: 'private', secretsExposed: false, secrets: [{ key: 'P', valueEnc: sealed('private') }] }
]

describe('buildRunSecrets', () => {
  it('prefers the run space, adds exposed spaces, and skips what cannot be unsealed', () => {
    const { bag, locked } = buildRunSecrets(spaces, 'home')
    expect({ ...bag }).toEqual({ API_KEY: 'home-key-123', TOKEN: 'shared-token' })
    expect(locked).toEqual(['BROKEN'])
  })

  it('never takes a locked name from another space', () => {
    const exposedBroken = [
      { id: 'a', secretsExposed: false, secrets: [{ key: 'X', valueEnc: broken }] },
      { id: 'b', secretsExposed: true, secrets: [{ key: 'X', valueEnc: sealed('other') }] }
    ]
    const { bag, locked } = buildRunSecrets(exposedBroken, 'a')
    expect({ ...bag }).toEqual({})
    expect(locked).toEqual(['X'])
  })
})

describe('allSecretValues and redactAll', () => {
  it('masks every space, even when two spaces use the same name', () => {
    const secrets = allSecretValues(spaces)
    expect(secrets.map((secret) => secret.value).sort()).toEqual([
      'home-key-123',
      'private',
      'shared-key-456',
      'shared-token'
    ])
    const out = redactAll(
      { logs: [{ message: 'home-key-123 shared-key-456 private' }], error: 'shared-token' },
      secrets
    )
    expect(out).toEqual({
      logs: [{ message: '$secret(API_KEY) $secret(API_KEY) $secret(P)' }],
      error: '$secret(TOKEN)'
    })
  })

  it('redacts stored rows: logs as JSON, result and error as text', () => {
    const secrets = allSecretValues(spaces)
    const row = {
      id: 'r',
      logs: JSON.stringify([{ level: 'log', message: 'key "home-key-123"' }]),
      result: 'private',
      error: null
    }
    const clean = redactStoredRun(row, secrets)
    expect(JSON.parse(clean.logs)).toEqual([{ level: 'log', message: 'key "$secret(API_KEY)"' }])
    expect(clean).toMatchObject({ id: 'r', result: '$secret(P)', error: null })
    expect(redactStoredRun({ ...row, logs: 'not json private' }, secrets).logs).toBe(
      'not json $secret(P)'
    )
  })
})

describe('explainLockedSecrets', () => {
  it('says a secret could not be unlocked instead of calling it missing', () => {
    const result = explainLockedSecrets(
      {
        logs: [{ level: 'error', message: 'No secret named "BROKEN" in this space' }],
        error: 'No secret named "BROKEN" in this space'
      },
      ['BROKEN']
    )
    expect(result.error).toBe(
      'Secret "BROKEN" could not be unlocked on this computer. Replace it from the space menu.'
    )
    expect(result.logs[0].message).toBe(result.error)
    const missing = explainLockedSecrets(
      { logs: [], error: 'No secret named "OTHER" in this space' },
      ['BROKEN']
    )
    expect(missing.error).toBe('No secret named "OTHER" in this space')
  })
})
