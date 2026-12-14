// Import first in a spec: a window just big enough to mount providers that render no DOM nodes.
type Node = Record<string, unknown>

const store = new Map<string, string>()

export const fakeStorage = {
  getItem: (key: string): string | null => store.get(key) ?? null,
  setItem: (key: string, value: string): void => {
    store.set(key, String(value))
  },
  removeItem: (key: string): void => {
    store.delete(key)
  },
  clear: (): void => store.clear(),
  key: (index: number): string | null => [...store.keys()][index] ?? null,
  get length(): number {
    return store.size
  }
}

function element(doc: Node, tag: string): Node {
  const children: unknown[] = []
  return {
    nodeType: 1,
    nodeName: tag.toUpperCase(),
    tagName: tag.toUpperCase(),
    ownerDocument: doc,
    childNodes: children,
    style: {},
    textContent: '',
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    appendChild: (child: unknown) => {
      children.push(child)
      return child
    },
    insertBefore: (child: unknown) => {
      children.push(child)
      return child
    },
    removeChild: (child: unknown) => {
      children.splice(children.indexOf(child), 1)
      return child
    },
    setAttribute: () => undefined,
    removeAttribute: () => undefined,
    getAttribute: () => null,
    contains: () => false
  }
}

const g = globalThis as unknown as Node
const doc: Node = {
  nodeType: 9,
  nodeName: '#document',
  activeElement: null,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  querySelectorAll: () => [],
  createTextNode: (text: string) => ({ nodeType: 3, nodeValue: text })
}
doc.createElement = (tag: string) => element(doc, tag)
doc.documentElement = element(doc, 'html')
doc.body = element(doc, 'body')
doc.defaultView = g
g.window = g
g.document = doc
Object.defineProperty(g, 'localStorage', { value: fakeStorage, configurable: true, writable: true })
g.HTMLElement = class {}
g.HTMLInputElement = class {}
g.HTMLIFrameElement = class {}
g.IS_REACT_ACT_ENVIRONMENT = true

/** A detached element to mount a React root into. */
export function makeContainer(): Element {
  return element(doc, 'div') as unknown as Element
}
