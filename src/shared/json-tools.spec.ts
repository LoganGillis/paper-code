import { describe, expect, it } from 'vitest'
import {
  accessorPath,
  escapeJsonSelection,
  escapeJsonText,
  formatJsonText,
  formatJsonValue,
  isRawJson,
  jsonCursorAt,
  jsonPathAt,
  lineColumnAt,
  numberReadsExactly,
  parseJsonExact,
  rawNumbersAsText,
  sortKeysDeep,
  unescapeJsonSelection,
  unescapeJsonText
} from './json-text'

describe('formatJsonValue options', () => {
  const value = { b: [3, { d: 1, c: 2 }], a: true }

  it('indents with 2, 4, or tabs, or minifies', () => {
    expect(formatJsonValue({ a: [1] }, { indent: 4 })).toBe('{\n    "a": [\n        1\n    ]\n}\n')
    expect(formatJsonValue({ a: 1 }, { indent: 'tab' })).toBe('{\n\t"a": 1\n}\n')
    expect(formatJsonValue(value, { minify: true, indent: 4 })).toBe(
      '{"b":[3,{"d":1,"c":2}],"a":true}\n'
    )
  })

  it('sorts keys at every depth and keeps list order', () => {
    expect(formatJsonValue(value, { minify: true, sortKeys: true })).toBe(
      '{"a":true,"b":[3,{"c":2,"d":1}]}\n'
    )
    expect(Object.keys(sortKeysDeep({ __proto__x: 1, Z: 1, a: 1 }) as object)).toEqual([
      'Z',
      '__proto__x',
      'a'
    ])
  })

  it('keeps a __proto__ key as data when sorting', () => {
    const parsed: unknown = JSON.parse('{"z":1,"__proto__":{"x":1}}')
    const sorted = sortKeysDeep(parsed) as Record<string, unknown>
    expect(Object.keys(sorted)).toEqual(['__proto__', 'z'])
    expect(Object.getPrototypeOf(sorted)).toBe(Object.prototype)
  })

  it('still warns when a rewrite would change meaning', () => {
    const result = formatJsonText('{"a":1,"a":2,"n":12345678901234567890}', { minify: true })
    expect(result.exact).toBe(false)
    expect(result.value).toBe('{"a":2,"n":12345678901234567000}\n')
  })
})

describe('exact numbers', () => {
  it('knows which literals survive a double', () => {
    expect(numberReadsExactly('12')).toBe(true)
    expect(numberReadsExactly('9007199254740993')).toBe(false)
    expect(numberReadsExactly('-0')).toBe(false)
    expect(numberReadsExactly('1e400')).toBe(false)
    expect(numberReadsExactly('0.1')).toBe(true)
  })

  it('keeps digits a double cannot hold', () => {
    const { value, raw } = parseJsonExact('{"id":9007199254740993,"n":1.5}')
    const record = value as Record<string, unknown>
    if (typeof (JSON as unknown as { rawJSON?: unknown }).rawJSON === 'function') {
      expect(raw).toBe(true)
      expect(isRawJson(record.id)).toBe(true)
      expect(JSON.stringify(value)).toBe('{"id":9007199254740993,"n":1.5}')
      expect(rawNumbersAsText(value)).toEqual({ id: '9007199254740993', n: 1.5 })
    } else {
      expect(raw).toBe(false)
    }
    expect(parseJsonExact('[1,2]')).toEqual({ value: [1, 2], raw: false })
  })
})

describe('paths', () => {
  it('writes accessors', () => {
    expect(accessorPath([])).toBe('')
    expect(accessorPath(['items', 3, 'first name', 'ok'])).toBe('items[3]["first name"].ok')
  })

  const text = '{\n  "a": [1, {"b c": "x"}],\n  "d": {"e": null}\n}'

  it('finds the path at an offset', () => {
    expect(jsonPathAt(text, text.indexOf('1'))).toBe('a[0]')
    expect(jsonPathAt(text, text.indexOf('"x"') + 1)).toBe('a[1]["b c"]')
    expect(jsonPathAt(text, text.indexOf('null'))).toBe('d.e')
    expect(jsonPathAt(text, 0)).toBe('')
    expect(jsonPathAt(text, text.indexOf('"d"'))).toBe('d')
  })

  it('works on text still being typed', () => {
    expect(jsonPathAt('{"a": [1, 2, ', 13)).toBe('a')
    expect(jsonCursorAt('{"a": "unterminated', 10).string).toEqual({ from: 6, to: 19 })
  })

  it('reports line and column', () => {
    expect(lineColumnAt('ab\ncd', 4)).toEqual({ line: 2, column: 2 })
    expect(lineColumnAt('ab', 0)).toEqual({ line: 1, column: 1 })
  })
})

describe('escape and unescape', () => {
  it('round-trips text', () => {
    const raw = 'line\n"q" \\ tab\t é'
    expect(unescapeJsonText(escapeJsonText(raw))).toBe(raw)
    expect(unescapeJsonText('\\u00e9\\/')).toBe('é/')
    expect(() => unescapeJsonText('\\x')).toThrow()
    expect(() => unescapeJsonText('a\\')).toThrow()
  })

  it('escapes inside a string, quotes outside one', () => {
    const inside = '{"a": "say "hi""}'
    const from = inside.indexOf('say')
    const to = inside.lastIndexOf('"')
    expect(escapeJsonSelection(inside, from, to).text).toBe('{"a": "say \\"hi\\""}')
    const outside = '[x]'
    expect(escapeJsonSelection(outside, 1, 2).text).toBe('["x"]')
  })

  it('unescapes a whole literal or its content', () => {
    const literal = '["a\\nb"]'
    expect(unescapeJsonSelection(literal, 1, literal.length - 1).text).toBe('[a\nb]')
    const content = '{"k": "a\\tb"}'
    const from = content.indexOf('a\\t')
    expect(unescapeJsonSelection(content, from, from + 4).text).toBe('{"k": "a\tb"}')
  })
})
