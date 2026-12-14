import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { toast } from 'sonner'
import type { JsonPreview, JsonPreviewChoice } from '@/lib/json-preview'
import {
  jsonFileContent,
  loadJsonIndent,
  resolveJsonEscape,
  resolveJsonFormat,
  resolveJsonRewrite,
  saveJsonIndent
} from './json-actions'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))

beforeEach(() => {
  vi.mocked(toast.error).mockClear()
})

function previewReturning(choice: JsonPreviewChoice): Mock<JsonPreview> {
  return vi.fn<JsonPreview>(async () => choice)
}

describe('jsonFileContent', () => {
  it('formats exact JSON without asking', async () => {
    const preview = previewReturning('json')
    expect(await jsonFileContent('{"a":1}', preview)).toBe('{\n  "a": 1\n}\n')
    expect(preview).not.toHaveBeenCalled()
  })

  it('keeps invalid JSON as it is', async () => {
    const preview = previewReturning('json')
    expect(await jsonFileContent('{oops', preview)).toBe('{oops')
    expect(preview).not.toHaveBeenCalled()
  })

  const inexact = [
    ['a big integer', '{"id": 12345678901234567890}'],
    ['a duplicate key', '{"a": 1, "a": 2}'],
    ['surrounding text', 'result: {"a": 1} done']
  ]

  for (const [label, raw] of inexact) {
    it(`asks before rewriting ${label}, and keeps the original on "text"`, async () => {
      const preview = previewReturning('text')
      expect(await jsonFileContent(raw, preview)).toBe(raw)
      expect(preview).toHaveBeenCalledTimes(1)
      expect(preview.mock.calls[0][0].result.exact).toBe(false)
    })
  }

  it('uses the formatted JSON when picked, and nothing on cancel', async () => {
    const raw = '{"a": 1, "a": 2}'
    expect(await jsonFileContent(raw, previewReturning('json'))).not.toBe(raw)
    expect(await jsonFileContent(raw, previewReturning(null))).toBeNull()
  })
})

describe('resolveJsonRewrite', () => {
  it('formats with the chosen indent without asking', async () => {
    const preview = previewReturning('json')
    expect(await resolveJsonRewrite('{"a":[1]}', preview, { indent: 4 })).toEqual({
      status: 'changed',
      text: '{\n    "a": [\n        1\n    ]\n}\n',
      message: 'Formatted JSON'
    })
    expect(await resolveJsonRewrite('{"a":1}', preview, { indent: 'tab' })).toEqual({
      status: 'changed',
      text: '{\n\t"a": 1\n}\n',
      message: 'Formatted JSON'
    })
    expect(preview).not.toHaveBeenCalled()
  })

  it('minifies and sorts keys', async () => {
    const preview = previewReturning('json')
    const source = '{\n  "b": 1,\n  "a": {\n    "d": [2, 1],\n    "c": null\n  }\n}\n'
    expect(await resolveJsonRewrite(source, preview, { minify: true })).toEqual({
      status: 'changed',
      text: '{"b":1,"a":{"d":[2,1],"c":null}}\n',
      message: 'Minified JSON'
    })
    expect(await resolveJsonRewrite(source, preview, { sortKeys: true, indent: 2 })).toEqual({
      status: 'changed',
      text: '{\n  "a": {\n    "c": null,\n    "d": [\n      2,\n      1\n    ]\n  },\n  "b": 1\n}\n',
      message: 'Sorted keys'
    })
    expect(preview).not.toHaveBeenCalled()
  })

  it('says when the text is already in that shape', async () => {
    const preview = previewReturning('json')
    expect(await resolveJsonRewrite('{\n  "a": 1\n}\n', preview)).toEqual({
      status: 'same',
      message: 'Already formatted'
    })
    expect(await resolveJsonRewrite('{"a":1}\n', preview, { minify: true })).toEqual({
      status: 'same',
      message: 'Already minified'
    })
    expect(
      await resolveJsonRewrite('{\n  "a": 1,\n  "b": 2\n}\n', preview, { sortKeys: true })
    ).toEqual({ status: 'same', message: 'Keys already sorted' })
    expect(preview).not.toHaveBeenCalled()
  })

  const guarded = [
    ['a big integer', '{"id": 12345678901234567890}'],
    ['a lossy number', '{"pi": 3.14159265358979323846264}'],
    ['-0', '[-0]'],
    ['a duplicate key', '{"a": 1, "a": 2}'],
    ['surrounding text', 'result: {"a": 1} done'],
    ['a wrapped string', '"{\\"a\\":1}"']
  ]
  const shapes = [
    [{}, 'Format this JSON?', 'Format'],
    [{ minify: true }, 'Minify this JSON?', 'Minify'],
    [{ sortKeys: true }, 'Sort the keys of this JSON?', 'Sort keys']
  ] as const

  for (const [label, source] of guarded) {
    for (const [options, title, jsonLabel] of shapes) {
      it(`asks before "${jsonLabel}" rewrites ${label}`, async () => {
        const keep = previewReturning('text')
        expect(await resolveJsonRewrite(source, keep, options)).toEqual({ status: 'stopped' })
        expect(keep).toHaveBeenCalledTimes(1)
        const request = keep.mock.calls[0][0]
        expect(request.title).toBe(title)
        expect(request.jsonLabel).toBe(jsonLabel)
        expect(request.textLabel).toBe('Keep as is')
        expect(request.result.exact).toBe(false)
        expect(request.result.warnings.length).toBeGreaterThan(0)

        expect(await resolveJsonRewrite(source, previewReturning(null), options)).toEqual({
          status: 'stopped'
        })
        const go = await resolveJsonRewrite(source, previewReturning('json'), options)
        expect(go).toMatchObject({ status: 'changed', text: request.result.value })
      })
    }
  }

  it('toasts and reports the offset when the text is not JSON', async () => {
    const preview = previewReturning('json')
    const onError = vi.fn()
    const source = '{\n  "a": 1,\n  "b": ]\n}'
    for (const options of [{}, { minify: true }, { sortKeys: true }]) {
      expect(await resolveJsonRewrite(source, preview, options, onError)).toEqual({
        status: 'stopped'
      })
    }
    expect(onError).toHaveBeenCalledTimes(3)
    expect(onError).toHaveBeenLastCalledWith(source.indexOf(']'))
    expect(toast.error).toHaveBeenLastCalledWith('Not valid JSON: Expected a value but found "]"')
    expect(preview).not.toHaveBeenCalled()
  })
})

describe('resolveJsonFormat', () => {
  it('formats with two spaces when given no options', async () => {
    const preview = previewReturning('json')
    expect(await resolveJsonFormat('{"a":1}', preview)).toBe('{\n  "a": 1\n}\n')
    expect(await resolveJsonFormat('{\n  "a": 1\n}\n', preview)).toBeNull()
    expect(preview).not.toHaveBeenCalled()
  })

  it('takes the same options as a rewrite', async () => {
    const preview = previewReturning('json')
    expect(await resolveJsonFormat('{"b":1,"a":2}', preview, undefined, { minify: true })).toBe(
      '{"b":1,"a":2}\n'
    )
    expect(
      await resolveJsonFormat('{"b":1,"a":2}', preview, undefined, { sortKeys: true, minify: true })
    ).toBe('{"a":2,"b":1}\n')
  })

  it('asks first, and returns null unless the JSON is picked', async () => {
    const source = '{"a": 1, "a": 2}'
    expect(await resolveJsonFormat(source, previewReturning('json'))).toBe('{\n  "a": 2\n}\n')
    expect(await resolveJsonFormat(source, previewReturning('text'))).toBeNull()
    expect(await resolveJsonFormat(source, previewReturning(null))).toBeNull()
  })

  it('jumps to the error', async () => {
    const onError = vi.fn()
    expect(await resolveJsonFormat('{"a":', previewReturning('json'), onError)).toBeNull()
    expect(onError).toHaveBeenCalledWith(5)
    expect(toast.error).toHaveBeenCalledTimes(1)
  })
})

describe('resolveJsonEscape', () => {
  it('escapes a selection and says where the new text is', () => {
    const text = '{"a": "say "hi""}'
    const from = text.indexOf('say')
    expect(resolveJsonEscape(text, from, text.lastIndexOf('"'), 'escape')).toEqual({
      status: 'changed',
      edit: { text: '{"a": "say \\"hi\\""}', from, to: from + 10 },
      message: 'Escaped the selection'
    })
  })

  it('unescapes a selection', () => {
    const text = '["a\\nb"]'
    expect(resolveJsonEscape(text, 1, text.length - 1, 'unescape')).toEqual({
      status: 'changed',
      edit: { text: '[a\nb]', from: 1, to: 4 },
      message: 'Unescaped the selection'
    })
  })

  it('says when there is nothing to do', () => {
    expect(resolveJsonEscape('{"a": "plain"}', 7, 12, 'escape')).toEqual({
      status: 'same',
      message: 'Nothing to escape'
    })
    expect(resolveJsonEscape('{"a": "plain"}', 7, 12, 'unescape')).toEqual({
      status: 'same',
      message: 'Nothing to unescape'
    })
  })

  it('stops without a selection', () => {
    expect(resolveJsonEscape('{"a": 1}', 3, 3, 'escape')).toEqual({ status: 'stopped' })
    expect(resolveJsonEscape('{"a": 1}', 5, 2, 'unescape')).toEqual({ status: 'stopped' })
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('toasts a bad escape', () => {
    const text = '{"a": "bad \\q"}'
    expect(resolveJsonEscape(text, 7, 13, 'unescape')).toEqual({ status: 'stopped' })
    expect(toast.error).toHaveBeenCalledWith('Could not unescape: "\\q" is not a JSON escape.')
  })
})

describe('the indent preference', () => {
  const stored = new Map<string, string>()

  beforeEach(() => {
    stored.clear()
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => stored.set(key, value)
      }
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('is two spaces until one is picked', () => {
    expect(loadJsonIndent()).toBe(2)
  })

  it('remembers 2, 4, and tabs under paper.jsonIndent', () => {
    for (const [indent, text] of [
      [4, '4'],
      ['tab', 'tab'],
      [2, '2']
    ] as const) {
      saveJsonIndent(indent)
      expect(stored.get('paper.jsonIndent')).toBe(text)
      expect(loadJsonIndent()).toBe(indent)
    }
  })

  it('reads anything else as two spaces', () => {
    stored.set('paper.jsonIndent', '8')
    expect(loadJsonIndent()).toBe(2)
  })
})
