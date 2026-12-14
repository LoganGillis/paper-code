import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import type { RunResult } from '@shared/api'
import { CsvEditor } from '@/components/csv-editor'
import { RunOutput } from '@/components/run-output'

describe('RunOutput', () => {
  it('renders a forged result whose message is an object', () => {
    const run = {
      logs: [
        { level: 'log', message: { nested: true } },
        { level: 'warn', message: 'plain' }
      ]
    } as unknown as RunResult
    const html = renderToString(createElement(RunOutput, { run }))
    expect(html).toContain('{&quot;nested&quot;:true}')
    expect(html).toContain('plain')
  })

  it('says how many lines it left out', () => {
    const logs = Array.from({ length: 1200 }, (_, index) => ({
      level: 'log',
      message: `l${index}`
    }))
    const html = renderToString(createElement(RunOutput, { run: { logs } as RunResult }))
    expect(html).toContain('200')
    expect(html).not.toContain('l1100')
  })
})

describe('CsvEditor', () => {
  const content = 'a,b\n1,2'

  it('has no fill handle or edit toolbar when read-only', () => {
    const html = renderToString(
      createElement(CsvEditor, { content, onChange: () => undefined, readOnly: true })
    )
    expect(html).not.toContain('data-handle')
    expect(html).not.toContain('Insert row')
  })

  it('has both when editable', () => {
    const html = renderToString(createElement(CsvEditor, { content, onChange: () => undefined }))
    expect(html).toContain('data-handle')
    expect(html).toContain('Insert row')
  })
})

describe('RunOutput saved pages', () => {
  it('shows saved pages as text outside the workspace', () => {
    const run = {
      logs: [],
      saved: [{ id: 'p1', spaceId: 's1', title: 'orders copy', type: 'json', action: 'created' }],
      unsaved: [{ title: 'Frozen', type: 'csv', reason: 'locked' }]
    } as unknown as RunResult
    const html = renderToString(createElement(RunOutput, { run }))
    expect(html).toContain('orders copy')
    expect(html).toContain('Created')
    expect(html).toContain('Not saved')
    expect(html).not.toContain('<button')
  })
})
