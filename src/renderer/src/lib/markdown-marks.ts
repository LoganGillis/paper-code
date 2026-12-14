import { Mark } from '@tiptap/core'
import { knownHighlight, knownTextColor } from '@/lib/markdown-doc'

// Only Paper's own palette reaches `style`; anything else (pasted or stored) renders plain.
export const TextColor = Mark.create({
  name: 'textColor',
  addAttributes() {
    return {
      color: { default: null }
    }
  },
  parseHTML() {
    return [
      {
        style: 'color',
        getAttrs: (value) => {
          const color = knownTextColor(value)
          return color ? { color } : false
        }
      }
    ]
  },
  renderHTML({ HTMLAttributes }) {
    const color = knownTextColor(HTMLAttributes.color)
    if (!color) return ['span', 0]
    return ['span', { style: `color: ${color}` }, 0]
  }
})

export const HighlightColor = Mark.create({
  name: 'highlightColor',
  addAttributes() {
    return {
      color: { default: null }
    }
  },
  parseHTML() {
    return [
      {
        style: 'background-color',
        getAttrs: (value) => {
          const color = knownHighlight(value)
          return color ? { color } : false
        }
      }
    ]
  },
  renderHTML({ HTMLAttributes }) {
    const color = knownHighlight(HTMLAttributes.color)
    if (!color) return ['span', 0]
    return ['span', { style: `background-color: ${color}` }, 0]
  }
})

export const UnderlineMark = Mark.create({
  name: 'underline',
  parseHTML() {
    return [
      { tag: 'u' },
      { style: 'text-decoration', getAttrs: (value) => value === 'underline' && null }
    ]
  },
  renderHTML() {
    return ['u', 0]
  }
})
