import { beforeAll, describe, expect, it } from 'vitest'
import { buildGuideDataPages } from '@shared/guide-data'
import { buildPrelude } from '../../../../main/sandbox/build-prelude'
import { runInSandbox } from '../../../../main/sandbox/host'
import { buildGuideDoc } from '@/lib/guide'
import { GUIDE_ENTRIES } from '@/lib/guide/nav'

type Node = { type: string; attrs?: Record<string, unknown>; content?: Node[]; text?: string }

function examples(
  node: Node,
  found: Array<{ id: string; source: string }> = []
): Array<{ id: string; source: string }> {
  if (node.type === 'runnableCode') {
    found.push({ id: String(node.attrs?.blockId), source: node.content?.[0]?.text ?? '' })
  }
  for (const child of node.content ?? []) examples(child, found)
  return found
}

const spaces = [{ id: 'ws', name: 'Workshop' }]

describe('Guide examples', () => {
  let prelude = ''
  beforeAll(async () => {
    prelude = (await buildPrelude()).code
  })

  for (const entry of GUIDE_ENTRIES) {
    for (const example of examples(buildGuideDoc(entry.id) as unknown as Node)) {
      it(`${entry.path || 'home'} ${example.id} runs against the sample tables`, async () => {
        const out = await runInSandbox(
          {
            language: 'javascript',
            source: example.source,
            context: {
              page: {
                ...buildGuideDataPages('ws')[0],
                id: entry.id,
                title: 'Guide',
                type: 'javascript',
                content: example.source
              },
              pages: buildGuideDataPages('ws'),
              spaces,
              folders: [],
              secrets: {}
            }
          },
          prelude
        )
        expect(out.error).toBeUndefined()
        expect(out.logs.filter((log) => log.level === 'error')).toEqual([])
      })
    }
  }
})
