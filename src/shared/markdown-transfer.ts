type Mark = { type: string; attrs?: Record<string, unknown> }

type DocNode = {
  type?: string
  attrs?: Record<string, unknown>
  content?: DocNode[]
  text?: string
  marks?: Mark[]
}

export type MarkdownOptions = {
  /** Label for an inline page link; the link itself carries the page id. */
  pageTitle?: (pageId: string) => string | undefined
}

/** Inline page links are written as `[Title](paper://page/<id>)`; older exports used `paper://<id>`. */
const PAGE_HREF = 'paper://page/'
const SAFE_COLOR = /^[\w #().,%-]+$/
const ENTITY_LIKE = /&(?:#\d+|#[xX][\da-fA-F]+|[A-Za-z][A-Za-z\d]*);/
const PUNCT = /[\p{P}\p{S}]/u
const SPACE = /\s/u

const isWord = (ch: string | undefined): boolean =>
  ch !== undefined && !SPACE.test(ch) && !PUNCT.test(ch)
const isAlnum = (ch: string | undefined): boolean => ch !== undefined && /[\p{L}\p{N}]/u.test(ch)
const sameMark = (a: Mark, b: Mark): boolean =>
  a.type === b.type && JSON.stringify(a.attrs ?? null) === JSON.stringify(b.attrs ?? null)

const MARK_RANK = [
  'code',
  'link',
  'bold',
  'italic',
  'strike',
  'underline',
  'textColor',
  'highlightColor'
]
const byRank = (a: Mark, b: Mark): number => MARK_RANK.indexOf(a.type) - MARK_RANK.indexOf(b.type)

function children(node: DocNode): DocNode[] {
  return Array.isArray(node.content)
    ? node.content.filter((child): child is DocNode => !!child && typeof child === 'object')
    : []
}

function textOf(node: DocNode): string {
  if (typeof node.text === 'string') return node.text
  return children(node).map(textOf).join('')
}

const isInline = (node: DocNode): boolean =>
  node.type === 'text' || node.type === 'hardBreak' || node.type === 'pageLink'
const isEmptyParagraph = (node: DocNode): boolean =>
  node.type === 'paragraph' && !children(node).some((child) => child.type !== 'text' || child.text)

/** Marks that survive export, in the order they open when several start together. */
function exportMarks(node: DocNode): Mark[] {
  const out: Mark[] = []
  for (const mark of node.marks ?? []) {
    if (!mark || typeof mark.type !== 'string' || out.some((kept) => kept.type === mark.type)) {
      continue
    }
    if (mark.type === 'link') {
      const href = mark.attrs?.href
      const title = mark.attrs?.title
      if (typeof href === 'string') {
        out.push({ type: 'link', attrs: { href, title: typeof title === 'string' ? title : null } })
      }
    } else if (mark.type === 'textColor' || mark.type === 'highlightColor') {
      const color = mark.attrs?.color
      if (typeof color === 'string' && SAFE_COLOR.test(color)) {
        out.push({ type: mark.type, attrs: { color } })
      }
    } else if (['bold', 'italic', 'strike', 'underline'].includes(mark.type)) {
      out.push({ type: mark.type })
    }
  }
  return out
}

function escapeText(text: string): string {
  let out = ''
  for (let k = 0; k < text.length; k += 1) {
    const ch = text[k]
    if ('\\*`[]~'.includes(ch)) out += `\\${ch}`
    else if (ch === '_' && !(isAlnum(text[k - 1]) && isAlnum(text[k + 1]))) out += '\\_'
    else if (ch === '<' && /[A-Za-z/!?]/.test(text[k + 1] ?? '')) out += '\\<'
    else if (ch === '&' && text.slice(k, k + 40).search(ENTITY_LIKE) === 0) {
      out += '\\&'
    } else if (ch === '\n') out += '&#10;'
    else if (ch === '\r') out += '&#13;'
    else out += ch
  }
  return out
}

function codeSpan(text: string): string {
  // A code span cannot hold a line break, so one is written as plain text between spans.
  if (/[\r\n]/.test(text)) {
    return text
      .split(/([\r\n])/)
      .map((part) => (part === '\n' ? '&#10;' : part === '\r' ? '&#13;' : part && codeSpan(part)))
      .join('')
  }
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length))
  const fence = '`'.repeat(longest + 1)
  const pad =
    text.startsWith('`') ||
    text.endsWith('`') ||
    (text.startsWith(' ') && text.endsWith(' ') && /[^ ]/.test(text))
  return pad ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`
}

function linkDestination(href: string): string {
  const clean = href.replace(/\n/g, '%0A').replace(/\r/g, '%0D')
  if (/^[^\s<>()\\]+$/.test(clean) && !ENTITY_LIKE.test(clean)) return clean
  return `<${clean.replace(/[\\<>&]/g, '\\$&')}>`
}

/** Escapes text that is read back with backslash escapes and entities. */
const escapeAttr = (text: string): string =>
  text
    .replace(/[\\"&]/g, '\\$&')
    .replace(/\n/g, '&#10;')
    .replace(/\r/g, '&#13;')

type Item =
  | { kind: 'text'; text: string; code: boolean; marks: Mark[] }
  | { kind: 'page'; pageId: string; marks: Mark[] }
  | { kind: 'break'; marks: Mark[] }

type Event =
  | { kind: 'open'; mark: Mark; close: number; delim?: string }
  | { kind: 'close'; mark: Mark; open: number }
  | { kind: 'item'; item: Item }

const DELIMS: Record<string, string> = { bold: '**', italic: '*', strike: '~~' }
const TAGS: Record<string, string> = { bold: 'strong', italic: 'em', strike: 's', underline: 'u' }
function inlineItems(nodes: DocNode[]): Item[] {
  const items: Item[] = []
  for (const node of nodes) {
    if (node.type === 'text' && typeof node.text === 'string') {
      if (!node.text) continue
      const code = (node.marks ?? []).some((mark) => mark?.type === 'code')
      const marks = exportMarks(node)
      const last = items[items.length - 1]
      if (
        last?.kind === 'text' &&
        last.code === code &&
        last.marks.length === marks.length &&
        last.marks.every((mark) => marks.some((other) => sameMark(mark, other)))
      ) {
        last.text += node.text
        continue
      }
      items.push({ kind: 'text', text: node.text, code, marks })
    } else if (node.type === 'hardBreak') {
      items.push({ kind: 'break', marks: [] })
    } else if (node.type === 'pageLink') {
      items.push({
        kind: 'page',
        pageId: String(node.attrs?.pageId ?? ''),
        marks: exportMarks(node)
      })
    } else if (node.content) {
      items.push(...inlineItems(children(node)))
    } else if (typeof node.text === 'string' && node.text) {
      items.push({ kind: 'text', text: node.text, code: false, marks: [] })
    }
  }
  // A break keeps the marks around it open so runs are not split.
  items.forEach((item, k) => {
    if (item.kind !== 'break') return
    const before = items[k - 1]?.marks ?? []
    const after = items[k + 1]?.marks ?? []
    item.marks = before.filter((mark) => after.some((other) => sameMark(mark, other)))
  })
  return items
}

/** Opens and closes marks around inline items so that every mark nests cleanly. */
function inlineEvents(items: Item[]): Event[] {
  const events: Event[] = []
  const stack: Array<{ mark: Mark; event: number }> = []
  const closeTo = (depth: number): void => {
    while (stack.length > depth) {
      const top = stack.pop()!
      const open = events[top.event] as Extract<Event, { kind: 'open' }>
      open.close = events.length
      events.push({ kind: 'close', mark: top.mark, open: top.event })
    }
  }
  const runLength = (mark: Mark, from: number): number => {
    let k = from
    while (k < items.length && items[k].marks.some((other) => sameMark(other, mark))) k += 1
    return k - from
  }
  items.forEach((item, index) => {
    let keep = 0
    while (keep < stack.length && item.marks.some((mark) => sameMark(mark, stack[keep].mark))) {
      keep += 1
    }
    closeTo(keep)
    const opening = item.marks
      .filter((mark) => !stack.some((open) => sameMark(open.mark, mark)))
      .map((mark) => ({ mark, length: runLength(mark, index) }))
      .sort((a, b) => b.length - a.length || byRank(a.mark, b.mark))
    for (const { mark } of opening) {
      stack.push({ mark, event: events.length })
      events.push({ kind: 'open', mark, close: -1 })
    }
    events.push({ kind: 'item', item })
  })
  closeTo(0)
  return events
}

/**
 * Uses `**`, `*`, and `~~` only where they are sure to read back the same way: word
 * characters just inside, and no same-character delimiter just outside. Elsewhere it uses
 * HTML tags.
 */
function chooseDelimiters(events: Event[]): void {
  events.forEach((event, index) => {
    if (event.kind !== 'open') return
    const delim = DELIMS[event.mark.type]
    if (!delim) return
    const first = events[index + 1]
    const last = events[event.close - 1]
    const before = events[index - 1]
    const inside =
      first?.kind === 'item' &&
      last?.kind === 'item' &&
      first.item.kind === 'text' &&
      last.item.kind === 'text' &&
      !first.item.code &&
      !last.item.code &&
      isWord(first.item.text[0]) &&
      isWord(last.item.text[last.item.text.length - 1])
    const clash =
      before?.kind === 'close' &&
      (events[before.open] as Extract<Event, { kind: 'open' }>).delim?.[0] === delim[0]
    if (inside && !clash) event.delim = delim
  })
}

function openMark(event: Extract<Event, { kind: 'open' }>): string {
  const { mark } = event
  if (event.delim) return event.delim
  if (mark.type === 'link') return '['
  if (mark.type === 'textColor') return `<span style="color: ${String(mark.attrs?.color)}">`
  if (mark.type === 'highlightColor') {
    return `<span style="background-color: ${String(mark.attrs?.color)}">`
  }
  return `<${TAGS[mark.type]}>`
}

function closeMark(open: Extract<Event, { kind: 'open' }>): string {
  const { mark } = open
  if (open.delim) return open.delim
  if (mark.type === 'link') {
    const title = mark.attrs?.title
    const suffix = typeof title === 'string' ? ` "${escapeAttr(title)}"` : ''
    return `](${linkDestination(String(mark.attrs?.href ?? ''))}${suffix})`
  }
  if (mark.type === 'textColor' || mark.type === 'highlightColor') return '</span>'
  return `</${TAGS[mark.type]}>`
}

function inlineMarkdown(nodes: DocNode[], options: MarkdownOptions, breakText: string): string {
  const events = inlineEvents(inlineItems(nodes))
  chooseDelimiters(events)
  let out = ''
  for (const event of events) {
    if (event.kind === 'open') out += openMark(event)
    else if (event.kind === 'close') {
      out += closeMark(events[event.open] as Extract<Event, { kind: 'open' }>)
    } else if (event.item.kind === 'text') {
      out += event.item.code ? codeSpan(event.item.text) : escapeText(event.item.text)
    } else if (event.item.kind === 'break') {
      out += breakText
    } else {
      const label = escapeText(options.pageTitle?.(event.item.pageId) || 'page')
      out += `[${label}](${linkDestination(PAGE_HREF + encodeURIComponent(event.item.pageId))})`
    }
  }
  return out
}

/** Keeps a line from being read as block syntax or losing its edge whitespace. */
function guardLine(line: string): string {
  let out = line
  if (/^[#>+=-]/.test(out) || /^:::/.test(out)) out = `\\${out}`
  else out = out.replace(/^(\d{1,9})([.)])/, '$1\\$2')
  out = out.replace(/^[ \t]/, (ch) => (ch === ' ' ? '&#32;' : '&#9;'))
  return out.replace(/[ \t]$/, (ch) => (ch === ' ' ? '&#32;' : '&#9;'))
}

function paragraphLines(node: DocNode, options: MarkdownOptions): string[] {
  if (isEmptyParagraph(node)) return ['<br>']
  const lines = inlineMarkdown(children(node), options, '\\\n').split('\n')
  if (lines.length > 1 && lines[lines.length - 1] === '') {
    lines.pop()
    // Other readers show a final `\` as is; a lone `<br>` line would mean an empty paragraph.
    const last = lines.length - 1
    if (last > 0 || lines[0] !== '\\') lines[last] = `${lines[last].slice(0, -1)}<br>`
  }
  return lines.map((line) => (line === '\\' ? line : guardLine(line)))
}

function headingLine(node: DocNode, options: MarkdownOptions): string {
  const level = Math.min(3, Math.max(1, Number(node.attrs?.level) || 1))
  let body = inlineMarkdown(children(node), options, '<br>')
  body = body.replace(/^[ \t]/, (ch) => (ch === ' ' ? '&#32;' : '&#9;'))
  body = body.replace(/[ \t]$/, (ch) => (ch === ' ' ? '&#32;' : '&#9;'))
  body = body.replace(/(^|[ \t])(#+)$/, '$1\\$2')
  return body ? `${'#'.repeat(level)} ${body}` : '#'.repeat(level)
}

function fencedLines(fenceChar: string, minimum: number, head: string, text: string): string[] {
  const body = text ? text.split('\n') : []
  const runs =
    fenceChar === '`'
      ? (text.match(/`+/g) ?? [])
      : body.filter((line) => /^\s*:+\s*$/.test(line)).map((line) => line.trim())
  const length = Math.max(minimum, ...runs.map((run) => run.length + 1))
  const fence = fenceChar.repeat(length)
  return [`${fence}${head}`, ...body, fence]
}

/** Chart embed options written only when set, so older exports read the same. */
const CHART_OPTIONS = ['series', 'aggregate', 'stacked', 'horizontal'] as const

function directive(kind: string, attrs: Array<[string, unknown]>, text = ''): string[] {
  const list = attrs
    .filter(([, value]) => value !== null && value !== undefined)
    .map(([key, value]) => `${key}=${JSON.stringify(String(value))}`)
    .join(' ')
  return fencedLines(':', 3, `paper-${kind}{${list}}`, text)
}

function listLines(node: DocNode, marker: string, options: MarkdownOptions): string[] {
  const ordered = node.type === 'orderedList'
  const startAttr = Number(node.attrs?.start)
  const start = Number.isInteger(startAttr) ? Math.min(Math.max(startAttr, 0), 999999990) : 1
  const out: string[] = []
  children(node).forEach((item, index) => {
    const bullet = ordered ? `${start + index}${marker}` : marker
    const lines = itemLines(item, options)
    if (lines.length === 0) {
      out.push(bullet)
      return
    }
    const indent = ' '.repeat(bullet.length + 1)
    out.push(`${bullet} ${lines[0]}`)
    for (const line of lines.slice(1)) out.push(line ? `${indent}${line}` : '')
  })
  return out
}

function itemLines(item: DocNode, options: MarkdownOptions): string[] {
  const blocks = item.type === 'listItem' ? children(item) : [item]
  if (blocks.length === 0 || (blocks.length === 1 && isEmptyParagraph(blocks[0]))) return []
  return blocksLines(blocks, options, true)
}

/** Lines for a run of blocks, separated by blank lines. */
function blocksLines(blocks: DocNode[], options: MarkdownOptions, inItem = false): string[] {
  const out: string[] = []
  let previous: { type?: string; marker: string } | null = null
  // Stray inline nodes (old docs kept page links at the top level) go in a paragraph.
  const grouped: DocNode[] = []
  let run: DocNode[] | null = null
  for (const node of blocks) {
    if (isInline(node)) {
      if (!run) {
        run = []
        grouped.push({ type: 'paragraph', content: run })
      }
      run.push(node)
    } else {
      run = null
      grouped.push(node)
    }
  }
  grouped.forEach((node, index) => {
    let marker = ''
    if (node.type === 'bulletList') marker = previous?.marker === '-' ? '*' : '-'
    if (node.type === 'orderedList') marker = previous?.marker === '.' ? ')' : '.'
    const lines = blockLines(node, marker, options)
    if (lines.length === 0) return
    if (out.length > 0) {
      const firstItem = children(node)[0]
      const tight =
        inItem &&
        index === 1 &&
        grouped[0].type === 'paragraph' &&
        (node.type === 'bulletList' ||
          (node.type === 'orderedList' && (node.attrs?.start ?? 1) === 1)) &&
        firstItem !== undefined &&
        itemLines(firstItem, options).length > 0
      if (!tight) out.push('')
    }
    out.push(...lines)
    previous = { type: node.type, marker }
  })
  return out
}

function blockLines(node: DocNode, marker: string, options: MarkdownOptions): string[] {
  switch (node.type) {
    case 'paragraph':
      return paragraphLines(node, options)
    case 'heading':
      return [headingLine(node, options)]
    case 'blockquote': {
      const inner = blocksLines(children(node), options)
      return (inner.length ? inner : ['<br>']).map((line) => (line ? `> ${line}` : '>'))
    }
    case 'bulletList':
    case 'orderedList':
      return listLines(node, marker, options)
    case 'listItem':
      return listLines({ type: 'bulletList', content: [node] }, marker || '-', options)
    case 'horizontalRule':
      return ['---']
    case 'codeBlock': {
      const language = node.attrs?.language
      const info =
        typeof language === 'string'
          ? language.replace(/[\\&]/g, '\\$&').replace(/[\s`]/g, (ch) => `&#${ch.codePointAt(0)};`)
          : ''
      return fencedLines('`', 3, info, textOf(node))
    }
    case 'runnableCode':
      return directive(
        'run',
        [
          ['language', node.attrs?.language ?? 'javascript'],
          ['id', node.attrs?.blockId || null]
        ],
        textOf(node)
      )
    case 'csvEmbed':
      return directive('csv', [['pageId', node.attrs?.pageId ?? '']])
    case 'scriptRun':
      return directive('script', [['pageId', node.attrs?.pageId ?? '']])
    case 'chartEmbed':
      return directive('chart', [
        ['pageId', node.attrs?.pageId ?? ''],
        ['kind', node.attrs?.kind ?? 'bar'],
        ['x', node.attrs?.x ?? ''],
        ['y', node.attrs?.y ?? ''],
        ...CHART_OPTIONS.map((key): [string, unknown] => [key, node.attrs?.[key] || null])
      ])
  }
  const content = children(node)
  if (!content.length) return []
  return content.some(isInline)
    ? paragraphLines({ type: 'paragraph', content }, options)
    : blocksLines(content, options)
}

export function docToMarkdown(content: string, options: MarkdownOptions = {}): string {
  let doc: DocNode
  try {
    doc = JSON.parse(content) as DocNode
  } catch {
    return content
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return content
  const blocks = children(doc)
  // The editor keeps an empty paragraph at the end of a doc and adds it back on load.
  while (blocks.length > 0 && isEmptyParagraph(blocks[blocks.length - 1])) blocks.pop()
  return `${blocksLines(blocks, options).join('\n')}\n`
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
}

function decodeEntity(source: string, at: number): { text: string; end: number } | null {
  const match = /^&(?:#(\d{1,7})|#[xX]([\da-fA-F]{1,6})|([A-Za-z][A-Za-z\d]*));/.exec(
    source.slice(at, at + 12)
  )
  if (!match) return null
  if (match[3]) {
    const named = ENTITIES[match[3]]
    return named ? { text: named, end: at + match[0].length } : null
  }
  const code = match[1] ? Number(match[1]) : parseInt(match[2], 16)
  const valid = code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
  return { text: String.fromCodePoint(valid ? code : 0xfffd), end: at + match[0].length }
}

function unescape(value: string): string {
  let out = ''
  for (let k = 0; k < value.length; k += 1) {
    if (value[k] === '\\' && /[!-/:-@[-`{-~]/.test(value[k + 1] ?? '')) {
      out += value[k + 1]
      k += 1
      continue
    }
    if (value[k] === '&') {
      const entity = decodeEntity(value, k)
      if (entity) {
        out += entity.text
        k = entity.end - 1
        continue
      }
    }
    out += value[k]
  }
  return out
}

type Piece =
  | { kind: 'text'; text: string }
  | { kind: 'nodes'; nodes: DocNode[] }
  | {
      kind: 'delim'
      char: string
      count: number
      length: number
      canOpen: boolean
      canClose: boolean
    }
  | { kind: 'tag'; name: string; close: boolean; mark: Mark | null; source: string }

const TAG_NAMES: Record<string, string> = {
  strong: 'bold',
  b: 'bold',
  em: 'italic',
  i: 'italic',
  s: 'strike',
  del: 'strike',
  strike: 'strike',
  u: 'underline',
  ins: 'underline',
  span: 'span'
}

function addMark(node: DocNode, mark: Mark): void {
  if (node.type !== 'text' && node.type !== 'hardBreak' && node.type !== 'pageLink') return
  const marks = node.marks ?? []
  if (marks.some((existing) => existing.type === mark.type || existing.type === 'code')) return
  node.marks = [...marks, mark]
}

function spanMark(style: string): Mark | null {
  const background = /(?:^|;)\s*background-color\s*:\s*([^;]+)/i.exec(style)
  if (background) return { type: 'highlightColor', attrs: { color: background[1].trim() } }
  const color = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(style)
  return color ? { type: 'textColor', attrs: { color: color[1].trim() } } : null
}

function runLength(source: string, at: number): number {
  let end = at
  while (source[end] === source[at]) end += 1
  return end - at
}

/** Code spans by opening index: where the matching backtick run starts. */
function codeSpans(source: string): Map<number, number> {
  const runs = new Map<number, number[]>()
  for (let k = 0; k < source.length; k += 1) {
    if (source[k] !== '`' || source[k - 1] === '`') continue
    const length = runLength(source, k)
    const list = runs.get(length)
    if (list) list.push(k)
    else runs.set(length, [k])
  }
  const spans = new Map<number, number>()
  const used = new Map<number, number>()
  for (let k = 0; k < source.length;) {
    if (source[k] === '\\') {
      k += 2
      continue
    }
    if (source[k] !== '`') {
      k += 1
      continue
    }
    const length = runLength(source, k)
    const candidates = runs.get(length) ?? []
    let at = used.get(length) ?? 0
    while (at < candidates.length && candidates[at] < k + length) at += 1
    used.set(length, at)
    if (at < candidates.length) {
      spans.set(k, candidates[at])
      k = candidates[at] + length
    } else {
      k += length
    }
  }
  return spans
}

/** Pairs each `[` with its `]`, skipping escapes and code spans. */
function bracketPairs(source: string, code: Map<number, number>): Map<number, number> {
  const pairs = new Map<number, number>()
  const stack: number[] = []
  for (let k = 0; k < source.length; k += 1) {
    const ch = source[k]
    if (ch === '\\') {
      k += 1
    } else if (ch === '`') {
      const end = code.get(k)
      k = end === undefined ? k + runLength(source, k) - 1 : end + runLength(source, end) - 1
    } else if (ch === '[') {
      stack.push(k)
    } else if (ch === ']') {
      const open = stack.pop()
      if (open !== undefined) pairs.set(open, k)
    }
  }
  return pairs
}

/** Parses `(destination "title")` at `start`; returns the link and the index after it. */
function linkTail(
  source: string,
  start: number
): { href: string; title: string | null; end: number } | null {
  if (source[start] !== '(') return null
  let k = start + 1
  const skip = (): void => {
    while (k < source.length && /[ \t\n]/.test(source[k])) k += 1
  }
  skip()
  let href: string
  if (source[k] === '<') {
    const from = k + 1
    k = from
    while (k < source.length && !'<>\n'.includes(source[k])) k += source[k] === '\\' ? 2 : 1
    if (source[k] !== '>') return null
    href = unescape(source.slice(from, k))
    k += 1
  } else {
    const from = k
    let depth = 0
    while (k < source.length && !/\s/.test(source[k])) {
      if (source[k] === '\\') {
        k += 2
        continue
      }
      if (source[k] === '(' && ++depth > 32) return null
      if (source[k] === ')') {
        if (depth === 0) break
        depth -= 1
      }
      k += 1
    }
    k = Math.min(k, source.length)
    href = unescape(source.slice(from, k))
  }
  skip()
  let title: string | null = null
  const quote = source[k]
  if (k > start + 1 && (quote === '"' || quote === "'" || quote === '(')) {
    const close = quote === '(' ? ')' : quote
    const from = k + 1
    k = from
    while (k < source.length && source[k] !== close && !(quote === '(' && source[k] === '(')) {
      k += source[k] === '\\' ? 2 : 1
    }
    if (source[k] !== close) return null
    title = unescape(source.slice(from, k))
    k += 1
    skip()
  }
  if (source[k] !== ')') return null
  return { href, title, end: k + 1 }
}

function pageIdFrom(href: string): string | null {
  if (!href.startsWith('paper://')) return null
  const raw = href.startsWith(PAGE_HREF) ? href.slice(PAGE_HREF.length) : href.slice(8)
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

const ESCAPABLE = /[!-/:-@[-`{-~]/

function scanInline(source: string, depth: number): Piece[] {
  const pieces: Piece[] = []
  const code = codeSpans(source)
  const brackets = bracketPairs(source, code)
  let text = ''
  const push = (piece: Piece): void => {
    if (text) pieces.push({ kind: 'text', text })
    text = ''
    pieces.push(piece)
  }
  let k = 0
  while (k < source.length) {
    const ch = source[k]
    if (ch === '\\') {
      const next = source[k + 1]
      if (next === '\n' || next === undefined) {
        push({ kind: 'nodes', nodes: [{ type: 'hardBreak' }] })
        k += 2
      } else if (ESCAPABLE.test(next)) {
        text += next
        k += 2
      } else {
        text += ch
        k += 1
      }
      continue
    }
    if (ch === '\n') {
      text += ' '
      k += 1
      continue
    }
    if (ch === '`') {
      const length = runLength(source, k)
      const end = code.get(k)
      if (end === undefined) {
        text += source.slice(k, k + length)
        k += length
        continue
      }
      let body = source.slice(k + length, end).replace(/\n/g, ' ')
      if (body.startsWith(' ') && body.endsWith(' ') && /[^ ]/.test(body)) body = body.slice(1, -1)
      if (body) {
        push({ kind: 'nodes', nodes: [{ type: 'text', text: body, marks: [{ type: 'code' }] }] })
      }
      k = end + length
      continue
    }
    if (ch === '*' || ch === '_' || ch === '~') {
      const length = runLength(source, k)
      const end = k + length
      if (ch === '~' && length !== 2) {
        text += source.slice(k, end)
        k = end
        continue
      }
      const before = k > 0 ? source[k - 1] : ' '
      const after = end < source.length ? source[end] : ' '
      const left =
        !SPACE.test(after) && (!PUNCT.test(after) || SPACE.test(before) || PUNCT.test(before))
      const right =
        !SPACE.test(before) && (!PUNCT.test(before) || SPACE.test(after) || PUNCT.test(after))
      push({
        kind: 'delim',
        char: ch,
        count: length,
        length,
        canOpen: ch === '_' ? left && (!right || PUNCT.test(before)) : left,
        canClose: ch === '_' ? right && (!left || PUNCT.test(after)) : right
      })
      k = end
      continue
    }
    if (ch === '[' && depth < 8) {
      const close = brackets.get(k)
      const tail = close === undefined ? null : linkTail(source, close + 1)
      if (close !== undefined && tail) {
        const pageId = pageIdFrom(tail.href)
        if (pageId !== null) {
          push({ kind: 'nodes', nodes: [{ type: 'pageLink', attrs: { pageId } }] })
        } else {
          const inner = parseInline(source.slice(k + 1, close), depth + 1)
          const mark: Mark = { type: 'link', attrs: { href: tail.href, title: tail.title } }
          for (const node of inner) addMark(node, mark)
          push({ kind: 'nodes', nodes: inner })
        }
        k = tail.end
        continue
      }
    }
    if (ch === '<') {
      const rest = source.slice(k, k + 200)
      const br = /^<br\s*\/?>/i.exec(rest)
      if (br) {
        push({ kind: 'nodes', nodes: [{ type: 'hardBreak' }] })
        k += br[0].length
        continue
      }
      const tag = /^<(\/?)([A-Za-z]+)((?:\s+style\s*=\s*"[^"]*")?)\s*>/.exec(rest)
      const name = tag ? TAG_NAMES[tag[2].toLowerCase()] : undefined
      if (tag && name && !(tag[1] && tag[3])) {
        const style = /"([^"]*)"/.exec(tag[3])?.[1] ?? ''
        const mark = name === 'span' ? spanMark(style) : { type: name }
        push({ kind: 'tag', name: tag[2].toLowerCase(), close: !!tag[1], mark, source: tag[0] })
        k += tag[0].length
        continue
      }
      const auto = /^<([A-Za-z][A-Za-z\d+.-]{1,31}:[^\s<>]*)>/.exec(rest)
      if (auto) {
        const mark: Mark = { type: 'link', attrs: { href: auto[1], title: null } }
        push({ kind: 'nodes', nodes: [{ type: 'text', text: auto[1], marks: [mark] }] })
        k += auto[0].length
        continue
      }
    }
    if (ch === '&') {
      const entity = decodeEntity(source, k)
      if (entity) {
        text += entity.text
        k = entity.end
        continue
      }
    }
    text += ch
    k += 1
  }
  if (text) pieces.push({ kind: 'text', text })
  return pieces
}

type Span = { from: number; to: number; mark: Mark }
type Delim = Extract<Piece, { kind: 'delim' }>

/** CommonMark's emphasis matching over one inline run. */
function emphasisSpans(pieces: Piece[]): Span[] {
  const spans: Span[] = []
  const openers: number[] = []
  const bottom = new Map<string, number>()
  pieces.forEach((piece, index) => {
    if (piece.kind !== 'delim') return
    const closer = piece
    const key = `${closer.char}${closer.canOpen ? 1 : 0}${closer.length % 3}`
    while (closer.canClose && closer.count > 0) {
      let found = -1
      for (let at = openers.length - 1; at >= 0 && openers[at] > (bottom.get(key) ?? -1); at -= 1) {
        const opener = pieces[openers[at]] as Delim
        if (opener.char !== closer.char) continue
        const both = opener.canClose || closer.canOpen
        const sum = opener.length + closer.length
        if (
          closer.char !== '~' &&
          both &&
          sum % 3 === 0 &&
          (opener.length % 3 || closer.length % 3)
        ) {
          continue
        }
        found = at
        break
      }
      if (found < 0) {
        bottom.set(key, index - 1)
        break
      }
      const opener = pieces[openers[found]] as Delim
      const use = closer.char === '~' ? 2 : opener.count >= 2 && closer.count >= 2 ? 2 : 1
      const type = closer.char === '~' ? 'strike' : use === 2 ? 'bold' : 'italic'
      spans.push({ from: openers[found], to: index, mark: { type } })
      opener.count -= use
      closer.count -= use
      openers.length = opener.count > 0 ? found + 1 : found
    }
    if (closer.canOpen && closer.count > 0) openers.push(index)
  })
  return spans
}

function tagSpans(pieces: Piece[]): Span[] {
  const spans: Span[] = []
  const open: Array<Extract<Piece, { kind: 'tag' }>> = []
  const at: number[] = []
  const waiting = new Map<string, number>()
  pieces.forEach((piece, index) => {
    if (piece.kind !== 'tag') return
    if (!piece.close) {
      open.push(piece)
      at.push(index)
      waiting.set(piece.name, (waiting.get(piece.name) ?? 0) + 1)
      return
    }
    if (!waiting.get(piece.name)) return
    // Tags left open inside a matched pair are dropped, so each is popped once.
    while (open.length > 0) {
      const opener = open.pop()!
      const from = at.pop()!
      waiting.set(opener.name, waiting.get(opener.name)! - 1)
      if (opener.name !== piece.name) continue
      if (opener.mark) spans.push({ from, to: index, mark: opener.mark })
      opener.source = ''
      piece.source = ''
      return
    }
  })
  return spans
}

function parseInline(source: string, depth = 0): DocNode[] {
  const pieces = scanInline(source, depth)
  const spans = [...emphasisSpans(pieces), ...tagSpans(pieces)]
  const covering: Mark[][] = pieces.map(() => [])
  for (const span of spans) {
    for (let k = span.from + 1; k < span.to; k += 1) {
      if (!covering[k].some((mark) => mark.type === span.mark.type)) covering[k].push(span.mark)
    }
  }
  const out: DocNode[] = []
  const pushText = (text: string, marks: Mark[]): void => {
    if (!text) return
    const sorted = [...marks].sort(byRank)
    const last = out[out.length - 1]
    const lastMarks = last?.marks ?? []
    if (
      last?.type === 'text' &&
      lastMarks.length === sorted.length &&
      lastMarks.every((mark, k) => sameMark(mark, sorted[k]))
    ) {
      last.text += text
      return
    }
    out.push(sorted.length ? { type: 'text', text, marks: sorted } : { type: 'text', text })
  }
  pieces.forEach((piece, index) => {
    const marks = covering[index]
    if (piece.kind === 'text') pushText(piece.text, marks)
    else if (piece.kind === 'delim') pushText(piece.char.repeat(piece.count), marks)
    else if (piece.kind === 'tag') pushText(piece.source, marks)
    else {
      for (const node of piece.nodes) {
        for (const mark of marks) addMark(node, mark)
        if (node.type === 'text') pushText(node.text ?? '', node.marks ?? [])
        else out.push(node.marks ? { ...node, marks: [...node.marks].sort(byRank) } : node)
      }
    }
  })
  return out
}

const FENCE = /^( {0,3})(`{3,}|~{3,})(.*)$/
const fenceAt = (line: string): RegExpExecArray | null => {
  const fence = FENCE.exec(line)
  return fence && !(fence[2][0] === '`' && fence[3].includes('`')) ? fence : null
}
const DIRECTIVE = /^ {0,3}(:{3,})paper-(run|csv|chart|script)\{(.*)\}\s*$/
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/
const QUOTE = /^ {0,3}>/
const BULLET = /^( {0,3})([-+*])(?:([ \t]+)(.*))?$/
const ORDERED = /^( {0,3})(\d{1,9})([.)])(?:([ \t]+)(.*))?$/
const BLANK = /^[ \t]*$/

function attrsFrom(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  // Older exports left values unquoted, so one runs until the next `key=`.
  const pattern = /([A-Za-z][\w-]*)\s*=(\s*"(?:[^"\\]|\\.)*"|.*?)(?=\s+[A-Za-z][\w-]*\s*=|\s*$)/g
  for (const match of raw.matchAll(pattern)) {
    let value = match[2].trim()
    if (value.startsWith('"')) {
      try {
        value = JSON.parse(value) as string
      } catch {
        value = value.slice(1, -1)
      }
    }
    attrs[match[1]] = value
  }
  return attrs
}

function startsBlock(line: string, inParagraph: boolean): boolean {
  if (fenceAt(line) || DIRECTIVE.test(line) || RULE.test(line) || QUOTE.test(line)) return true
  if (HEADING.test(line)) return true
  const bullet = BULLET.exec(line)
  if (bullet) return !inParagraph || /[^ \t]/.test(bullet[4] ?? '')
  const ordered = ORDERED.exec(line)
  if (ordered) return !inParagraph || (ordered[2] === '1' && /[^ \t]/.test(ordered[5] ?? ''))
  return false
}

/** Removes `width` columns of indentation, counting a tab as reaching the next multiple of 4. */
function dedent(line: string, width: number): string {
  if (line.startsWith(' '.repeat(width))) return line.slice(width)
  let column = 0
  let k = 0
  while (k < line.length && column < width && (line[k] === ' ' || line[k] === '\t')) {
    column = line[k] === '\t' ? column + 4 - (column % 4) : column + 1
    k += 1
  }
  return ' '.repeat(Math.max(0, column - width)) + line.slice(k)
}

function indentOf(line: string): number {
  let column = 0
  for (const ch of line) {
    if (ch === ' ') column += 1
    else if (ch === '\t') column += 4 - (column % 4)
    else break
  }
  return column
}

const paragraph = (content: DocNode[]): DocNode =>
  content.length ? { type: 'paragraph', content } : { type: 'paragraph' }
const textContent = (text: string): DocNode[] => (text ? [{ type: 'text', text }] : [])

/** Length of `text` without trailing spaces and tabs. */
function contentEnd(text: string): number {
  let end = text.length
  while (end > 0 && (text[end - 1] === ' ' || text[end - 1] === '\t')) end -= 1
  return end
}

const trailing = (text: string, ch: string, end = text.length): number => {
  let count = 0
  while (count < end && text[end - 1 - count] === ch) count += 1
  return count
}

/** Joins paragraph lines, turning trailing-space line breaks into `\` + newline. */
function paragraphSource(lines: string[]): string {
  return lines
    .map((line, index) => {
      const trimmed = line.replace(/^[ \t]+/, '')
      const body = trimmed.slice(0, contentEnd(trimmed))
      if (index === lines.length - 1 || body.length === trimmed.length) return body
      if (trailing(trimmed, ' ') < 2) return body
      // Two trailing spaces break the line; a lone backslash before them stays literal.
      return trailing(body, '\\') % 2 === 1 ? `${body}\\\\` : `${body}\\`
    })
    .join('\n')
}

/** Heading text without its optional closing `#` sequence. */
function headingText(raw: string): string {
  let end = contentEnd(raw)
  const hashes = trailing(raw, '#', end)
  if (
    hashes > 0 &&
    (hashes === end || raw[end - hashes - 1] === ' ' || raw[end - hashes - 1] === '\t')
  ) {
    end = contentEnd(raw.slice(0, end - hashes))
  }
  return raw.slice(0, end).replace(/^[ \t]+/, '')
}

function parseBlocks(lines: string[], depth = 0): DocNode[] {
  const out: DocNode[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (BLANK.test(line)) {
      i += 1
      continue
    }

    const fence = fenceAt(line)
    if (fence) {
      const indent = fence[1].length
      const closing = new RegExp(`^ {0,3}${fence[2][0]}{${fence[2].length},}[ \\t]*$`)
      const body: string[] = []
      i += 1
      while (i < lines.length && !closing.test(lines[i])) {
        body.push(dedent(lines[i], Math.min(indent, indentOf(lines[i]))))
        i += 1
      }
      i += 1
      const language = fence[3].trim().split(/\s+/)[0]
      out.push({
        type: 'codeBlock',
        attrs: { language: language ? unescape(language) : null },
        content: textContent(body.join('\n'))
      })
      continue
    }

    const found = DIRECTIVE.exec(line)
    if (found) {
      const kind = found[2]
      const attrs = attrsFrom(found[3])
      const closing = new RegExp(`^ {0,3}:{${found[1].length},}[ \\t]*$`)
      i += 1
      if (kind === 'run') {
        const body: string[] = []
        while (i < lines.length && !closing.test(lines[i])) {
          body.push(lines[i])
          i += 1
        }
        i += 1
        out.push({
          type: 'runnableCode',
          attrs: {
            language: attrs.language === 'typescript' ? 'typescript' : 'javascript',
            blockId: attrs.id ?? null
          },
          content: textContent(body.join('\n'))
        })
        continue
      }
      if (i < lines.length && closing.test(lines[i])) i += 1
      if (kind === 'chart') {
        out.push({
          type: 'chartEmbed',
          attrs: {
            pageId: attrs.pageId ?? '',
            kind: attrs.kind ?? 'bar',
            x: attrs.x ?? '',
            y: attrs.y ?? '',
            ...Object.fromEntries(
              CHART_OPTIONS.filter((key) => attrs[key]).map((key) => [key, attrs[key]])
            )
          }
        })
      } else {
        out.push({
          type: kind === 'csv' ? 'csvEmbed' : 'scriptRun',
          attrs: { pageId: attrs.pageId ?? '' }
        })
      }
      continue
    }

    const heading = HEADING.exec(line)
    if (heading) {
      const body = headingText(heading[2] ?? '')
      out.push({
        type: 'heading',
        attrs: { level: Math.min(3, heading[1].length) },
        content: parseInline(body)
      })
      i += 1
      continue
    }

    if (RULE.test(line)) {
      out.push({ type: 'horizontalRule' })
      i += 1
      continue
    }

    if (QUOTE.test(line)) {
      const inner: string[] = []
      while (i < lines.length && QUOTE.test(lines[i])) {
        inner.push(lines[i].replace(/^ {0,3}> ?/, ''))
        i += 1
      }
      const content =
        depth < 64 ? parseBlocks(inner, depth + 1) : [paragraph(textContent(inner.join(' ')))]
      out.push({ type: 'blockquote', content: content.length ? content : [paragraph([])] })
      continue
    }

    const bullet = BULLET.exec(line)
    const ordered = bullet ? null : ORDERED.exec(line)
    if (bullet || ordered) {
      const items: DocNode[] = []
      const kind = bullet ? bullet[2] : ordered![3]
      const start = ordered ? Number(ordered[2]) : 1
      const itemStart = (text: string): RegExpExecArray | null => {
        const match = (bullet ? BULLET : ORDERED).exec(text)
        return match && (bullet ? match[2] : match[3]) === kind && !RULE.test(text) ? match : null
      }
      while (i < lines.length) {
        const match = itemStart(lines[i])
        if (!match) break
        const spaces = (bullet ? match[3] : match[4]) ?? ''
        const rest = (bullet ? match[4] : match[5]) ?? ''
        const markerWidth = match[1].length + (bullet ? 1 : match[2].length + 1)
        const width = !rest || spaces.length > 4 ? markerWidth + 1 : markerWidth + spaces.length
        const body: string[] = rest ? [spaces.length > 4 ? spaces.slice(1) + rest : rest] : []
        i += 1
        while (i < lines.length) {
          const next = lines[i]
          if (BLANK.test(next)) {
            body.push(dedent(next, Math.min(width, indentOf(next))))
          } else if (indentOf(next) >= width) {
            body.push(dedent(next, width))
          } else if (
            body.length > 0 &&
            !BLANK.test(body[body.length - 1]) &&
            !startsBlock(next, true) &&
            !itemStart(next) &&
            !fenceAt(body[0])
          ) {
            body.push(next.replace(/^[ \t]+/, ''))
          } else {
            break
          }
          i += 1
        }
        while (body.length > 0 && BLANK.test(body[body.length - 1])) body.pop()
        const blocks =
          depth < 64 ? parseBlocks(body, depth + 1) : [paragraph(textContent(body.join(' ')))]
        if (blocks[0]?.type !== 'paragraph') blocks.unshift(paragraph([]))
        items.push({ type: 'listItem', content: blocks })
        let gap = i
        while (gap < lines.length && BLANK.test(lines[gap])) gap += 1
        if (gap >= lines.length || !itemStart(lines[gap])) break
        i = gap
      }
      out.push(
        bullet
          ? { type: 'bulletList', content: items }
          : { type: 'orderedList', attrs: { start }, content: items }
      )
      continue
    }

    const collected = [line]
    i += 1
    let level = 0
    while (i < lines.length && !BLANK.test(lines[i])) {
      if (/^ {0,3}=+[ \t]*$/.test(lines[i])) level = 1
      else if (/^ {0,3}-+[ \t]*$/.test(lines[i])) level = 2
      if (level) {
        i += 1
        break
      }
      if (startsBlock(lines[i], true)) break
      collected.push(lines[i])
      i += 1
    }
    const source = paragraphSource(collected)
    if (level) {
      out.push({ type: 'heading', attrs: { level }, content: parseInline(source) })
    } else if (/^<br\s*\/?>$/i.test(source)) {
      out.push(paragraph([]))
    } else {
      out.push(paragraph(parseInline(source)))
    }
  }
  return out
}

export function markdownToDoc(markdown: string): string {
  const lines = markdown
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
  const content = parseBlocks(lines)
  return JSON.stringify({ type: 'doc', content: content.length ? content : [paragraph([])] })
}
