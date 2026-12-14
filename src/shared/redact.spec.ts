import { describe, expect, it } from 'vitest'
import { redactRunResult, redactSecrets } from './redact'

describe('redactSecrets', () => {
  const secrets = {
    API_KEY: 'sk-live-12345',
    SHORT: 'ab',
    PIN: 'abc',
    TOKEN: 'sk-live-12345-extra'
  }

  it('masks values in nested strings and keys, longest first', () => {
    const out = redactSecrets(
      {
        text: 'a sk-live-12345-extra b sk-live-12345',
        list: ['sk-live-12345'],
        'sk-live-12345': 1
      },
      secrets
    )
    expect(out).toEqual({
      text: 'a $secret(TOKEN) b $secret(API_KEY)',
      list: ['$secret(API_KEY)'],
      '$secret(API_KEY)': 1
    })
  })

  it('masks three-character values but leaves shorter ones alone', () => {
    expect(redactSecrets('abc ab', secrets)).toBe('$secret(PIN) ab')
  })

  it('masks a whole run result', () => {
    const out = redactRunResult(
      {
        logs: [
          { level: 'log', message: 'sk-live-12345', kind: 'table', table: [['sk-live-12345']] }
        ],
        result: 'sk-live-12345',
        error: 'bad sk-live-12345'
      },
      secrets
    )
    expect(JSON.stringify(out)).not.toContain('sk-live-12345')
  })
})

describe('redactSecrets with escaped values', () => {
  const secrets = {
    PEM: '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\n-----END PRIVATE KEY-----',
    WIN: 'C:\\Users\\svc\\token-abc123',
    QUOTED: `it's "quoted" pass`,
    TAB: 'tab\tsecret999'
  }
  const json = (text: string): string => JSON.stringify(text).slice(1, -1)
  const quote = (text: string, mark: string): string =>
    text
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\n')
      .replace(/\t/g, '\\t')
      .split(mark)
      .join(`\\${mark}`)

  for (const [name, value] of Object.entries(secrets)) {
    it(`masks ${name} raw, JSON-escaped, and console-quoted, once or twice`, () => {
      const forms = [
        value,
        json(value),
        quote(value, "'"),
        quote(value, '"'),
        json(json(value)),
        quote(json(value), "'"),
        json(quote(value, "'"))
      ]
      for (const form of forms) {
        expect(redactSecrets(`before ${form} after`, secrets)).toBe(`before $secret(${name}) after`)
      }
    })
  }

  it('masks escaped values inside a whole run result', () => {
    const out = redactRunResult(
      {
        logs: [{ level: 'log', message: `{ key: '${quote(secrets.PEM, "'")}' }` }],
        result: JSON.stringify({ k: secrets.WIN }),
        error: `config: ${JSON.stringify({ pass: secrets.QUOTED })}`
      },
      secrets
    )
    expect(out.logs[0].message).toBe("{ key: '$secret(PEM)' }")
    expect(out.result).toBe('{"k":"$secret(WIN)"}')
    expect(out.error).toBe('config: {"pass":"$secret(QUOTED)"}')
  })
})
