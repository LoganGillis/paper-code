import { describe, expect, it } from 'vitest'
import { formatJsonText, jsonErrorAt } from './json-text'

const codes = (raw: string): string[] => formatJsonText(raw).warnings.map((warning) => warning.code)

describe('formatJsonText', () => {
  it('is exact for plain JSON, including surrounding whitespace', () => {
    expect(formatJsonText('  {"a":[1,2,{"b":null}]}\n')).toEqual({
      value: '{\n  "a": [\n    1,\n    2,\n    {\n      "b": null\n    }\n  ]\n}\n',
      exact: true,
      warnings: []
    })
  })

  it('warns when text around the JSON is trimmed', () => {
    expect(codes('response: {"ok":true} (200)')).toEqual(['trimmed'])
    expect(formatJsonText('```json\n{"ok":true}\n```').exact).toBe(false)
  })

  it('warns when a JSON string is unwrapped or unescaped', () => {
    expect(codes('"{\\"a\\":1}"')).toEqual(['unwrapped-string'])
    expect(codes('{\\"a\\":1}')).toEqual(['unwrapped-string'])
  })

  it('warns about integers past 2^53', () => {
    const result = formatJsonText('{"id":12345678901234567890,"ok":9007199254740991}')
    expect(result.warnings).toEqual([
      { code: 'unsafe-integer', message: 'Large numbers lose precision: 12345678901234567890.' }
    ])
  })

  it('warns about numbers that overflow, underflow, or lose digits', () => {
    expect(formatJsonText('{"big": 1e400}')).toEqual({
      value: '{\n  "big": null\n}\n',
      exact: false,
      warnings: [{ code: 'lossy-number', message: 'Numbers change when read: 1e400 becomes null.' }]
    })
    expect(formatJsonText('[1e-400]').warnings).toEqual([
      { code: 'lossy-number', message: 'Numbers change when read: 1e-400 becomes 0.' }
    ])
    expect(codes('{"pi": 3.14159265358979323846264}')).toEqual(['lossy-number'])
    expect(codes('{"amount": 12345678901234567890.5}')).toEqual(['lossy-number'])
    expect(codes('[-1e400, -1e-400, 4e-324, 0.30000000000000000001]')).toEqual(['lossy-number'])
  })

  it('stays exact for numbers that read back the same', () => {
    const same =
      '[0.1, 1.5e3, 1E2, 0.10, 1e21, 5e-324, -1.5e-7, 123456789012.345, 1.7976931348623157e308]'
    expect(formatJsonText(same).exact).toBe(true)
    expect(formatJsonText('[9007199254740991, -9007199254740991, 0.000001, 100.000]').exact).toBe(
      true
    )
  })

  it('flags exactly the number literals that do not survive a double', () => {
    const rational = (literal: string): [bigint, bigint] => {
      const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(literal)
      if (!match) throw new Error(literal)
      const fraction = match[3] ?? ''
      const digits = BigInt(`${match[2]}${fraction}`) * (match[1] ? -1n : 1n)
      const exponent = Number(match[4] ?? 0) - fraction.length
      return exponent >= 0
        ? [digits * 10n ** BigInt(exponent), 1n]
        : [digits, 10n ** BigInt(-exponent)]
    }
    let seed = 11
    const random = (limit: number): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed % limit
    }
    for (let round = 0; round < 3000; round += 1) {
      let digits = String(1 + random(9))
      for (let k = random(24); k > 0; k -= 1) digits += String(random(10))
      const point = random(digits.length + 1)
      const mantissa =
        point > 0 && point < digits.length
          ? `${digits.slice(0, point)}.${digits.slice(point)}`
          : digits
      const exponent = random(3) === 0 ? '' : `e${random(660) - 330}`
      const literal = `${random(4) === 0 ? '-' : ''}${mantissa}${exponent}`
      const value = Number(literal)
      const [a, b] = rational(literal)
      const [c, d] = Number.isFinite(value) ? rational(String(value)) : [0n, 0n]
      const kept = Number.isFinite(value) && a * d === c * b
      const unsafe = /^-?\d+$/.test(literal) && !Number.isSafeInteger(value)
      expect({ literal, exact: formatJsonText(`[${literal}]`).exact }).toEqual({
        literal,
        exact: kept && !unsafe
      })
    }
  })

  it('warns about -0', () => {
    expect(codes('[-0, 0, -0.0, -0e5, -1]')).toEqual(['negative-zero'])
    expect(codes('[0, -1, 0.5]')).toEqual([])
  })

  it('warns about duplicate keys, at any depth', () => {
    const result = formatJsonText('{"a":1,"b":{"c":1,"c":2},"a":3}')
    expect(result.value).toBe('{\n  "a": 3,\n  "b": {\n    "c": 2\n  }\n}\n')
    expect(result.warnings).toEqual([
      { code: 'duplicate-key', message: 'Duplicate keys keep only the last value: "c", "a".' }
    ])
  })

  it('does not mistake keys in different objects or strings for duplicates', () => {
    expect(codes('[{"a":1},{"a":2},"{\\"a\\":1,\\"a\\":2}x"]')).toEqual([])
  })

  it('scans JSON that was unwrapped from a string', () => {
    expect(codes('"{\\"a\\":1,\\"a\\":2}"')).toEqual(['unwrapped-string', 'duplicate-key'])
  })

  it('throws when nothing is JSON', () => {
    expect(() => formatJsonText('name,qty\ntea,3')).toThrow()
  })
})

describe('jsonErrorAt', () => {
  it('returns null for valid or empty text', () => {
    expect(jsonErrorAt('{"a":1}')).toBeNull()
    expect(jsonErrorAt('  ')).toBeNull()
  })

  it('finds where parsing stopped', () => {
    const text = '{\n  "a": 1,\n  "b": ]\n}'
    expect(jsonErrorAt(text)?.offset).toBe(text.indexOf(']'))
    expect(jsonErrorAt('{"a":')?.offset).toBe(5)
  })
})

describe('jsonErrorAt agrees with JSON.parse', () => {
  it.each([
    '{"a":1,}',
    '[1 2]',
    '{"a" 1}',
    '"tab\there"',
    '01',
    '[1]x',
    '{"a":"\\q"}',
    'nul',
    '[1,2]'
  ])('%s', (text) => {
    let valid = true
    try {
      JSON.parse(text)
    } catch {
      valid = false
    }
    expect(jsonErrorAt(text) === null).toBe(valid)
  })
})
