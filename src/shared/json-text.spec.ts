import { describe, expect, it } from 'vitest'
import {
  accessorPath,
  appendPath,
  escapeJsonSelection,
  escapeJsonText,
  formatJsonText,
  formatJsonValue,
  isRawJson,
  jsonCursorAt,
  jsonErrorAt,
  jsonPathAt,
  lineColumnAt,
  numberReadsExactly,
  parseJsonExact,
  rawNumbersAsText,
  sortKeysDeep,
  unescapeJsonSelection,
  unescapeJsonText
} from './json-text'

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

describe('formatJsonText options', () => {
  const raw = '{"b":1,"a":[2,{"d":null,"c":"x"}]}'

  it('indents with four spaces or tabs', () => {
    expect(formatJsonText('{"a":[1]}', { indent: 4 }).value).toBe(
      '{\n    "a": [\n        1\n    ]\n}\n'
    )
    expect(formatJsonText('{"a":[1]}', { indent: 'tab' }).value).toBe(
      '{\n\t"a": [\n\t\t1\n\t]\n}\n'
    )
    expect(formatJsonText('{"a":[1]}', { indent: 2 })).toEqual(formatJsonText('{"a":[1]}'))
  })

  it('minifies to one line that ends in a newline', () => {
    expect(formatJsonText('{\n  "a": [1, 2],\n  "b": "x y"\n}\n', { minify: true })).toEqual({
      value: '{"a":[1,2],"b":"x y"}\n',
      exact: true,
      warnings: []
    })
    expect(formatJsonText(raw, { minify: true, indent: 4 }).value).toBe(`${raw}\n`)
  })

  it('sorts keys at every depth and leaves lists in order', () => {
    expect(formatJsonText(raw, { sortKeys: true, minify: true }).value).toBe(
      '{"a":[2,{"c":"x","d":null}],"b":1}\n'
    )
    expect(formatJsonText('{"b":1,"a":2}', { sortKeys: true, indent: 4 }).value).toBe(
      '{\n    "a": 2,\n    "b": 1\n}\n'
    )
  })

  it('sorts by code unit, with whole-number keys first as objects hold them', () => {
    const sorted = formatJsonText('{"b":1,"B":2,"é":3,"_":4,"10":5,"9":6,"a":7}', {
      sortKeys: true,
      minify: true
    })
    expect(sorted.value).toBe('{"9":6,"10":5,"B":2,"_":4,"a":7,"b":1,"é":3}\n')
  })

  it('keeps a __proto__ key when sorting', () => {
    const sorted = formatJsonText('{"b":1,"__proto__":{"z":1,"y":2},"a":2}', {
      sortKeys: true,
      minify: true
    })
    expect(sorted.value).toBe('{"__proto__":{"y":2,"z":1},"a":2,"b":1}\n')
  })

  it('warns the same way whatever the output looks like', () => {
    for (const options of [{ minify: true }, { sortKeys: true }, { indent: 'tab' as const }]) {
      const result = formatJsonText('{"id":12345678901234567890,"id":-0}', options)
      expect(result.exact).toBe(false)
      expect(result.warnings.map((warning) => warning.code)).toEqual([
        'unsafe-integer',
        'negative-zero',
        'duplicate-key'
      ])
    }
    expect(codes('note: {"a":1}')).toEqual(['trimmed'])
    expect(formatJsonText('note: {"b":1,"a":2}', { sortKeys: true, minify: true })).toEqual({
      value: '{"a":2,"b":1}\n',
      exact: false,
      warnings: [{ code: 'trimmed', message: 'Text around the JSON was removed.' }]
    })
  })
})

describe('sortKeysDeep and formatJsonValue', () => {
  it('does not change the value it is given', () => {
    const value = { b: [{ d: 1, c: 2 }], a: 1 }
    expect(JSON.stringify(sortKeysDeep(value))).toBe('{"a":1,"b":[{"c":2,"d":1}]}')
    expect(JSON.stringify(value)).toBe('{"b":[{"d":1,"c":2}],"a":1}')
  })

  it('writes plain values and applies the options', () => {
    expect(formatJsonValue({ b: 1, a: [true, null] })).toBe(
      '{\n  "b": 1,\n  "a": [\n    true,\n    null\n  ]\n}\n'
    )
    expect(formatJsonValue({ b: 1, a: 2 }, { sortKeys: true, minify: true })).toBe(
      '{"a":2,"b":1}\n'
    )
    expect(formatJsonValue('text')).toBe('"text"\n')
  })
})

describe('numberReadsExactly', () => {
  it.each([
    '0',
    '1',
    '-1',
    '0.1',
    '-0.5',
    '100.000',
    '1E2',
    '1e21',
    '5e-324',
    '9007199254740991',
    '-9007199254740991',
    '1234567890123456',
    '123456789012.345',
    '1.7976931348623157e308'
  ])('%s reads back the same', (literal) => {
    expect(numberReadsExactly(literal)).toBe(true)
  })

  it.each([
    '-0',
    '-0.0',
    '-0e5',
    '9007199254740993',
    '12345678901234567890',
    '-12345678901234567890',
    '1e400',
    '1e-400',
    '0.30000000000000000001',
    '3.14159265358979323846264',
    '12345678901234567890.5'
  ])('%s does not', (literal) => {
    expect(numberReadsExactly(literal)).toBe(false)
  })

  it('agrees with the warnings formatting gives', () => {
    for (const literal of ['1e21', '4e-324', '0.1e1', '10000000000000000000000', '1.10e2', '-0']) {
      expect({ literal, exact: numberReadsExactly(literal) }).toEqual({
        literal,
        exact: formatJsonText(`[${literal}]`).exact
      })
    }
  })
})

const sourceAccess = typeof (JSON as { rawJSON?: unknown }).rawJSON === 'function'

describe.runIf(sourceAccess)('parseJsonExact', () => {
  const text =
    '{"id": 12345678901234567890, "pi": 3.14159265358979323846264, "zero": -0, "ok": 1.5,' +
    ' "text": "12345678901234567890", "list": [1e400, 1e21, 0.1, {"deep": -12345678901234567890}]}'

  it('keeps the digits of numbers a double cannot hold', () => {
    const { value, raw } = parseJsonExact(text)
    expect(raw).toBe(true)
    expect(JSON.stringify(value)).toBe(
      '{"id":12345678901234567890,"pi":3.14159265358979323846264,"zero":-0,"ok":1.5,' +
        '"text":"12345678901234567890","list":[1e400,1e+21,0.1,{"deep":-12345678901234567890}]}'
    )
    const record = value as Record<string, unknown>
    expect(isRawJson(record.id)).toBe(true)
    expect(isRawJson(record.zero)).toBe(true)
    expect(record.ok).toBe(1.5)
    expect(record.text).toBe('12345678901234567890')
    expect(isRawJson(record.ok)).toBe(false)
    expect(isRawJson(record)).toBe(false)
  })

  it('is a plain parse when every number is safe', () => {
    const plain = '{"a": [1, -2.5, 1e3, 9007199254740991, 0.000001], "b": "1e400 -0", "c": -0.5}'
    expect(parseJsonExact(plain)).toEqual({ value: JSON.parse(plain), raw: false })
  })

  it('ignores number-looking text inside strings and keys', () => {
    const quoted = '{"12345678901234567890": "-0", "note": "1e400 \\" 9007199254740993"}'
    expect(parseJsonExact(quoted).raw).toBe(false)
  })

  it('throws on invalid JSON like JSON.parse does', () => {
    expect(() => parseJsonExact('{"a": 12345678901234567890,}')).toThrow(SyntaxError)
    expect(() => parseJsonExact('{"a": }')).toThrow(SyntaxError)
  })

  it('turns kept numbers into text for a table', () => {
    const { value } = parseJsonExact('{"id": 12345678901234567890, "list": [-0, 2], "s": "x"}')
    expect(rawNumbersAsText(value)).toEqual({ id: '12345678901234567890', list: ['-0', 2], s: 'x' })
  })

  it('sorts keys without touching a kept number', () => {
    const { value } = parseJsonExact('{"b": 12345678901234567890, "a": 1}')
    expect(formatJsonValue(value, { sortKeys: true, minify: true })).toBe(
      '{"a":1,"b":12345678901234567890}\n'
    )
  })

  it('falls back to a plain parse without source access', () => {
    const json = JSON as { rawJSON?: unknown }
    const original = json.rawJSON
    json.rawJSON = undefined
    try {
      expect(parseJsonExact('[12345678901234567890]')).toEqual({
        value: [12345678901234567000],
        raw: false
      })
    } finally {
      json.rawJSON = original
    }
  })
})

describe('accessorPath', () => {
  it('writes names, indexes, and keys that are not names', () => {
    expect(accessorPath([])).toBe('')
    expect(accessorPath(['items', 3, 'address', 'city'])).toBe('items[3].address.city')
    expect(accessorPath(['first name'])).toBe('["first name"]')
    expect(accessorPath([0, 'a-b', '$ok', '_x', '1st', ''])).toBe('[0]["a-b"].$ok._x["1st"][""]')
    expect(accessorPath(['a', 'say "hi"', 2])).toBe('a["say \\"hi\\""][2]')
    expect(appendPath('a', 'b')).toBe('a.b')
    expect(appendPath('', 'b')).toBe('b')
    expect(appendPath('a', 0)).toBe('a[0]')
  })
})

/** The path at the `|` in `marked`. */
function pathAt(marked: string): string {
  const offset = marked.indexOf('|')
  return jsonPathAt(marked.replace('|', ''), offset)
}

describe('jsonPathAt', () => {
  it('is empty outside any value and at the root', () => {
    expect(pathAt('|{"a": 1}')).toBe('')
    expect(pathAt('{"a": 1}|')).toBe('')
    expect(pathAt('{"a": 1,| "b": 2}')).toBe('')
    expect(pathAt('[|]')).toBe('')
    expect(pathAt('"top|"')).toBe('')
    expect(pathAt('4|2')).toBe('')
    expect(pathAt('|')).toBe('')
  })

  it('names the key the cursor is in or touching', () => {
    expect(pathAt('{|"a": 1}')).toBe('a')
    expect(pathAt('{"|a": 1}')).toBe('a')
    expect(pathAt('{"a|": 1}')).toBe('a')
    expect(pathAt('{"a"|: 1}')).toBe('a')
    expect(pathAt('{"a": 1, |"b": 2}')).toBe('b')
    expect(pathAt('{"a": 1, "b|": 2}')).toBe('b')
  })

  it('names the key of the value the cursor is in', () => {
    expect(pathAt('{"a":| 1}')).toBe('a')
    expect(pathAt('{"a": |1}')).toBe('a')
    expect(pathAt('{"a": 1|}')).toBe('a')
    expect(pathAt('{"a": tr|ue}')).toBe('a')
    expect(pathAt('{"a": 1, "b": "x|y"}')).toBe('b')
  })

  it('counts list items', () => {
    expect(pathAt('[|1]')).toBe('[0]')
    expect(pathAt('[1|]')).toBe('[0]')
    expect(pathAt('[1, |2]')).toBe('[1]')
    expect(pathAt('[1,| 2]')).toBe('')
    expect(pathAt('[true, fal|se]')).toBe('[1]')
    expect(pathAt('["a", "b|"]')).toBe('[1]')
    expect(pathAt('[[1, 2], [3, |4]]')).toBe('[1][1]')
  })

  it('follows nesting in and back out', () => {
    expect(pathAt('{"a": {"b": [1, |2]}}')).toBe('a.b[1]')
    expect(pathAt('{"a": {"b": [1, 2]|}}')).toBe('a.b')
    expect(pathAt('{"a": {"b": [1, 2]}|}')).toBe('a')
    expect(pathAt('[{"a": 1}, {"b|": 2}]')).toBe('[1].b')
    expect(pathAt('[{"a": 1}, |{"b": 2}]')).toBe('[1]')
    expect(pathAt('{"a": 1, "b": {"c": [10, 20, {"d": "x"}|]}}')).toBe('b.c[2]')
    expect(pathAt('{"items": [{"address": {"city": "Os|lo"}}]}')).toBe('items[0].address.city')
    expect(pathAt('{\n  "a": [\n    1,\n    |2\n  ]\n}')).toBe('a[1]')
  })

  it('quotes keys that are not names and reads their escapes', () => {
    expect(pathAt('{"first name": "A|da"}')).toBe('["first name"]')
    expect(pathAt('{"a.b": |1}')).toBe('["a.b"]')
    expect(pathAt('{"": |1}')).toBe('[""]')
    expect(pathAt('{"k\\"q": |1}')).toBe('["k\\"q"]')
    expect(pathAt('{"caf\\u00e9": |1}')).toBe('["café"]')
  })

  it('is not fooled by brackets, commas, and colons inside strings', () => {
    expect(pathAt('{"a": "x, y: [z] {w}", "b": |1}')).toBe('b')
    expect(pathAt('{"a": "say \\"hi\\", ok", "b": [1, "]", |3]}')).toBe('b[2]')
    expect(pathAt('{"a": "he said \\"hi|\\" ok"}')).toBe('a')
  })

  it('works while the rest is still being typed', () => {
    expect(pathAt('{"a": "x|')).toBe('a')
    expect(pathAt('{"a": [1, 2, {"b": |')).toBe('a[2].b')
    expect(pathAt('{"a": [1, 2, {"b|')).toBe('a[2].b')
    expect(pathAt('{"a": {"b": 1}, "c": [|')).toBe('c')
    expect(pathAt('{"a": |, "b": ]]]] nonsense')).toBe('a')
    expect(pathAt('{"a": [1, |2 "b": }} {{')).toBe('a[1]')
  })

  it('ends an unclosed string at its line', () => {
    expect(pathAt('{"a": "line\n"b": |1}')).toBe('a')
    expect(pathAt('{\n  "a": "open,\n  "b": |1\n}')).toBe('a')
  })

  it('clamps offsets outside the text', () => {
    expect(jsonPathAt('{"a": [1, 2', 999)).toBe('a[1]')
    expect(jsonPathAt('{"a": 1}', -5)).toBe('')
  })
})

describe('jsonCursorAt', () => {
  it('reports the string the cursor is inside', () => {
    const text = '{"a": "xyz", "b": 1}'
    expect(jsonCursorAt(text, 8).string).toEqual({ from: 6, to: 10 })
    expect(jsonCursorAt(text, 7).string).toEqual({ from: 6, to: 10 })
    expect(jsonCursorAt(text, 10).string).toEqual({ from: 6, to: 10 })
    expect(jsonCursorAt(text, 6).string).toBeNull()
    expect(jsonCursorAt(text, 11).string).toBeNull()
    expect(jsonCursorAt(text, 2).string).toEqual({ from: 1, to: 3 })
    expect(jsonCursorAt(text, 18).string).toBeNull()
  })

  it('gives the segments unjoined', () => {
    expect(jsonCursorAt('{"a b": [0, {"c": 1}]}', 18).segments).toEqual(['a b', 1, 'c'])
  })

  it('ends an open string at the end of its line or of the text', () => {
    expect(jsonCursorAt('["ab', 4).string).toEqual({ from: 1, to: 4 })
    expect(jsonCursorAt('["ab\n, 1]', 3).string).toEqual({ from: 1, to: 4 })
    expect(jsonCursorAt('["ab\n, 1]', 6).string).toBeNull()
  })
})

describe('lineColumnAt', () => {
  it('counts lines and columns from 1', () => {
    const text = '{\n  "a": 1,\n  "b": ]\n}'
    expect(lineColumnAt(text, 0)).toEqual({ line: 1, column: 1 })
    expect(lineColumnAt(text, 1)).toEqual({ line: 1, column: 2 })
    expect(lineColumnAt(text, 2)).toEqual({ line: 2, column: 1 })
    expect(lineColumnAt(text, text.indexOf(']'))).toEqual({ line: 3, column: 8 })
    expect(lineColumnAt(text, 999)).toEqual({ line: 4, column: 2 })
    expect(lineColumnAt('', 0)).toEqual({ line: 1, column: 1 })
  })
})

describe('escapeJsonText and unescapeJsonText', () => {
  it('escapes what a JSON string cannot hold raw', () => {
    expect(escapeJsonText('say "hi"\n\tC:\\dir')).toBe('say \\"hi\\"\\n\\tC:\\\\dir')
    expect(escapeJsonText('plain / text é')).toBe('plain / text é')
    expect(escapeJsonText('\u0001')).toBe('\\u0001')
    expect(escapeJsonText('')).toBe('')
  })

  it('reads every JSON escape', () => {
    expect(unescapeJsonText('a\\"b\\\\c\\/d\\be\\ff\\ng\\rh\\ti')).toBe('a"b\\c/d\be\ff\ng\rh\ti')
    expect(unescapeJsonText('\\u00e9\\u0041\\uD83D\\uDE00')).toBe('éA😀')
    expect(unescapeJsonText('no escapes')).toBe('no escapes')
  })

  it('leaves bare quotes and line breaks alone', () => {
    expect(unescapeJsonText('he said "hi"\nbye')).toBe('he said "hi"\nbye')
  })

  it('round-trips', () => {
    for (const raw of ['', 'a "b" \\ c', 'tab\there\nnew', '{"a": "\\n"}', '\u0000\u001f é😀']) {
      expect(unescapeJsonText(escapeJsonText(raw))).toBe(raw)
    }
  })

  it('throws on escapes JSON does not have', () => {
    expect(() => unescapeJsonText('bad \\q')).toThrow('"\\q" is not a JSON escape.')
    expect(() => unescapeJsonText('bad \\u12')).toThrow('"\\u12" is not a JSON escape.')
    expect(() => unescapeJsonText('bad \\uZZZZ')).toThrow('"\\uZZZZ" is not a JSON escape.')
    expect(() => unescapeJsonText('tail\\')).toThrow('The text ends with a lone backslash.')
    expect(() => unescapeJsonText("it\\'s")).toThrow()
  })
})

type Edit = { text: string; selected: string }

/** Applies `change` to the text between `«` and `»`, and reports what is selected afterwards. */
function edit(marked: string, change: typeof escapeJsonSelection): Edit {
  const from = marked.indexOf('«')
  const to = marked.indexOf('»') - 1
  const result = change(marked.replace('«', '').replace('»', ''), from, to)
  return { text: result.text, selected: result.text.slice(result.from, result.to) }
}

describe('escapeJsonSelection', () => {
  it('escapes in place inside a string', () => {
    expect(edit('{"a": "x«\ty\n»z"}', escapeJsonSelection)).toEqual({
      text: '{"a": "x\\ty\\nz"}',
      selected: '\\ty\\n'
    })
  })

  it('repairs a string whose own quotes broke it', () => {
    expect(edit('{"a": "«He said "hi"»"}', escapeJsonSelection)).toEqual({
      text: '{"a": "He said \\"hi\\""}',
      selected: 'He said \\"hi\\"'
    })
    expect(edit('{"a": "He «said "hi" to» me"}', escapeJsonSelection).text).toBe(
      '{"a": "He said \\"hi\\" to me"}'
    )
  })

  it('makes a string literal outside a string', () => {
    expect(edit('{"a": «plain text»}', escapeJsonSelection)).toEqual({
      text: '{"a": "plain text"}',
      selected: '"plain text"'
    })
    expect(edit('«{"a": 1}»', escapeJsonSelection).text).toBe('"{\\"a\\": 1}"')
    expect(edit('{"a": «"abc"»}', escapeJsonSelection).text).toBe('{"a": "\\"abc\\""}')
    expect(edit('«line 1\nline 2»', escapeJsonSelection).text).toBe('"line 1\\nline 2"')
  })

  it('treats text between two strings as outside', () => {
    expect(edit('["a"«, »"b"]', escapeJsonSelection).text).toBe('["a"", ""b"]')
  })
})

describe('unescapeJsonSelection', () => {
  it('unescapes in place inside a string', () => {
    expect(edit('{"a": "«He said \\"hi\\"»"}', unescapeJsonSelection)).toEqual({
      text: '{"a": "He said "hi""}',
      selected: 'He said "hi"'
    })
    expect(edit('{"a": "«\\u00e9\\u0041»"}', unescapeJsonSelection).text).toBe('{"a": "éA"}')
  })

  it('replaces a whole string literal with the text it holds', () => {
    expect(edit('{"a": «"line\\nbreak"»}', unescapeJsonSelection)).toEqual({
      text: '{"a": line\nbreak}',
      selected: 'line\nbreak'
    })
    expect(edit('«"{\\"a\\": 1}"»', unescapeJsonSelection).text).toBe('{"a": 1}')
  })

  it('keeps the space around a selected literal', () => {
    expect(edit('{"a":«  "abc" »}', unescapeJsonSelection)).toEqual({
      text: '{"a":  abc }',
      selected: 'abc'
    })
  })

  it('reads anything else as escaped content', () => {
    expect(edit('«{\\"a\\": 1}»', unescapeJsonSelection).text).toBe('{"a": 1}')
    expect(edit('«"a", "b\\n"»', unescapeJsonSelection).text).toBe('"a", "b\n"')
  })

  it('undoes escapeJsonSelection', () => {
    for (const marked of ['{"a": "x«\ty "q" \\ \n»z"}', '{"a": «some "text"\n»}', '«»']) {
      const from = marked.indexOf('«')
      const to = marked.indexOf('»') - 1
      const text = marked.replace('«', '').replace('»', '')
      const escaped = escapeJsonSelection(text, from, to)
      expect(unescapeJsonSelection(escaped.text, escaped.from, escaped.to).text).toBe(text)
    }
  })

  it('throws on a bad escape', () => {
    expect(() => edit('{"a": "«bad \\q»"}', unescapeJsonSelection)).toThrow(
      '"\\q" is not a JSON escape.'
    )
    expect(() => edit('{"a": "«tail\\»"}', unescapeJsonSelection)).toThrow(
      'The text ends with a lone backslash.'
    )
  })
})
