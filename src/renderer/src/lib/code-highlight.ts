import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state'
import { AttrStep } from '@tiptap/pm/transform'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { grammarFor, lowlight } from '@/lib/code-languages'

type Token = { from: number; to: number; className: string }
type HastNode = {
  type: string
  value?: string
  children?: HastNode[]
  properties?: { className?: string[] }
}

const tokenCache = new WeakMap<PMNode, Token[]>()

function flatten(nodes: HastNode[], classes: string[], out: Token[], at: { pos: number }): void {
  for (const node of nodes) {
    if (node.type === 'text') {
      const length = node.value?.length ?? 0
      if (length && classes.length) {
        out.push({ from: at.pos, to: at.pos + length, className: classes.join(' ') })
      }
      at.pos += length
    } else if (node.children) {
      flatten(node.children, [...classes, ...(node.properties?.className ?? [])], out, at)
    }
  }
}

/** Highlight spans for a code block, relative to its content start. Cached per node. */
export function codeTokens(node: PMNode): Token[] {
  const cached = tokenCache.get(node)
  if (cached) return cached
  const grammar = grammarFor(node.attrs.language)
  const tokens: Token[] = []
  if (grammar && node.textContent) {
    const tree = lowlight.highlight(grammar, node.textContent) as unknown as {
      children: HastNode[]
    }
    flatten(tree.children, [], tokens, { pos: 0 })
  }
  tokenCache.set(node, tokens)
  return tokens
}

function blockDecorations(node: PMNode, pos: number): Decoration[] {
  return codeTokens(node).map((token) =>
    Decoration.inline(pos + 1 + token.from, pos + 1 + token.to, { class: token.className })
  )
}

function allDecorations(doc: PMNode, name: string): DecorationSet {
  const found: Decoration[] = []
  doc.descendants((node, pos) => {
    if (node.type.name === name) {
      found.push(...blockDecorations(node, pos))
      return false
    }
    return !node.isTextblock && !node.isAtom
  })
  return DecorationSet.create(doc, found)
}

/** Ranges in the new doc that a transaction touched. */
function touchedRanges(tr: Transaction): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  tr.steps.forEach((step, index) => {
    const after = tr.mapping.slice(index + 1)
    if (step instanceof AttrStep) {
      const pos = after.map(step.pos)
      ranges.push([pos, pos + 1])
      return
    }
    step.getMap().forEach((_oldStart, _oldEnd, newStart, newEnd) => {
      ranges.push([after.map(newStart, -1), after.map(newEnd, 1)])
    })
  })
  return ranges
}

/**
 * Syntax highlighting for code blocks that only re-highlights the blocks a change touched, so
 * typing elsewhere in a long page costs nothing here.
 */
export function codeHighlightPlugin(name = 'codeBlock'): Plugin<DecorationSet> {
  const key = new PluginKey<DecorationSet>('paperCodeHighlight')
  return new Plugin<DecorationSet>({
    key,
    state: {
      init: (_config, state) => allDecorations(state.doc, name),
      apply: (tr, set) => {
        if (!tr.docChanged) return set
        let next = set.map(tr.mapping, tr.doc)
        const seen = new Set<number>()
        for (const [from, to] of touchedRanges(tr)) {
          const start = Math.max(0, Math.min(from, tr.doc.content.size))
          const end = Math.max(start, Math.min(to, tr.doc.content.size))
          tr.doc.nodesBetween(start, end, (node, pos) => {
            if (!node.isTextblock) return true
            if (seen.has(pos)) return false
            seen.add(pos)
            // Blocks merged or turned into other blocks keep no stale colours.
            const inside = pos + 1
            const stale = next.find(inside, inside + node.content.size)
            if (stale.length) next = next.remove(stale)
            if (node.type.name === name) next = next.add(tr.doc, blockDecorations(node, pos))
            return false
          })
        }
        return next
      }
    },
    props: {
      decorations: (state) => key.getState(state)
    }
  })
}
