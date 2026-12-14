import { describe, expect, it } from 'vitest'
import { docToMarkdown, markdownToDoc } from './markdown-transfer'

const chart = (attrs: Record<string, string>): string =>
  JSON.stringify({ type: 'doc', content: [{ type: 'chartEmbed', attrs }] })

describe('chart embeds in Markdown', () => {
  it('keeps the newer chart options through an export', () => {
    const attrs = {
      pageId: 'p1',
      kind: 'bar',
      x: 'region',
      y: 'qty',
      series: '["price","total, net"]',
      aggregate: 'avg',
      stacked: 'true',
      horizontal: 'true'
    }
    const back = JSON.parse(markdownToDoc(docToMarkdown(chart(attrs))))
    expect(back.content[0].attrs).toEqual(attrs)
  })

  it('writes older charts as before', () => {
    const markdown = docToMarkdown(
      chart({ pageId: 'p1', kind: 'line', x: 'd', y: 'v', series: '', aggregate: '' })
    )
    expect(markdown).toContain('paper-chart{pageId="p1" kind="line" x="d" y="v"}')
    expect(JSON.parse(markdownToDoc(markdown)).content[0].attrs).toEqual({
      pageId: 'p1',
      kind: 'line',
      x: 'd',
      y: 'v'
    })
  })
})
