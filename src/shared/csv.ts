type Delimiter = ',' | '\t'

/**
 * Splits delimited text into rows. A `"` opens a quoted cell only at the start of a cell;
 * anywhere else it is literal. `\r\n`, `\n`, and a lone `\r` all end a row. With no delimiter,
 * each line is one cell.
 */
function parseDelimited(text: string, delimiter: Delimiter | null): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let atCellStart = true

  const endRow = (): void => {
    row.push(cell)
    rows.push(row)
    row = []
    cell = ''
    atCellStart = true
  }

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"'
        index += 1
      } else if (char === '"') quoted = false
      else cell += char
      continue
    }
    if (char === '"' && atCellStart) {
      quoted = true
      atCellStart = false
    } else if (char === delimiter) {
      row.push(cell)
      cell = ''
      atCellStart = true
    } else if (char === '\n') {
      endRow()
    } else if (char === '\r') {
      if (text[index + 1] === '\n') index += 1
      endRow()
    } else {
      cell += char
      atCellStart = false
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

/** Tab only when the header line has a tab and no comma outside quotes. */
function detectDelimiter(text: string): Delimiter {
  let index = 0
  while (text[index] === '\n' || text[index] === '\r') index += 1
  let tabs = false
  let quoted = false
  let atCellStart = true
  for (; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') index += 1
      else if (char === '"') quoted = false
      continue
    }
    if (char === '\n' || char === '\r') break
    if (char === ',') return ','
    if (char === '"' && atCellStart) {
      quoted = true
      atCellStart = false
    } else if (char === '\t') {
      tabs = true
      atCellStart = true
    } else {
      atCellStart = false
    }
  }
  return tabs ? '\t' : ','
}

/**
 * Reads CSV page text into a rectangular grid. Blank lines are dropped. Tab-separated text is
 * read as such when its header line has tabs and no commas.
 */
export function parseCsv(text: string): string[][] {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const rows = parseDelimited(source, detectDelimiter(source)).filter((row) =>
    row.some((value) => value.length > 0)
  )
  const width = rows.reduce((max, current) => Math.max(max, current.length), 0)
  return rows.map((current) => {
    const next = [...current]
    while (next.length < width) next.push('')
    return next
  })
}

/**
 * Like {@link parseCsv}, for the grid editor: a blank row under the header stays when it was
 * written with its delimiters (`,,`), so an inserted empty row is still there after a reload.
 * Empty lines, and blank rows above the header, are dropped as before.
 */
export function parseCsvGrid(text: string): string[][] {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const all = parseDelimited(source, detectDelimiter(source))
  const first = all.findIndex((row) => row.some((value) => value.length > 0))
  if (first < 0) return []
  const rows = all
    .slice(first)
    .filter((row, index) => index === 0 || row.length > 1 || row[0].length > 0)
  const width = rows.reduce((max, current) => Math.max(max, current.length), 0)
  return rows.map((current) => {
    const next = [...current]
    while (next.length < width) next.push('')
    return next
  })
}

export function serializeCsv(rows: string[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          if (/[",\n\r\t]/.test(cell)) {
            return `"${cell.replaceAll('"', '""')}"`
          }
          return cell
        })
        .join(',')
    )
    .join('\n')
}

/**
 * Column names for a header row: trimmed, blanks become `colN`, and repeats get `_2`, `_3`, …
 * Names written in the header keep priority over generated ones.
 */
export function headerNames(header: string[]): string[] {
  const names = header.map((name) => name.trim())
  const used = new Set<string>()
  const keep = names.map((name) => {
    if (!name || used.has(name)) return false
    used.add(name)
    return true
  })
  return names.map((name, index) => {
    if (keep[index]) return name
    const base = name || `col${index + 1}`
    let next = base
    for (let suffix = 2; used.has(next); suffix += 1) next = `${base}_${suffix}`
    used.add(next)
    return next
  })
}

export function csvToObjects(text: string): Record<string, string>[] {
  const rows = parseCsv(text)
  if (rows.length === 0) return []
  const [header, ...body] = rows
  const names = headerNames(header)
  return body.map((row) => {
    const record: Record<string, string> = {}
    names.forEach((key, index) => {
      Object.defineProperty(record, key, {
        configurable: true,
        enumerable: true,
        writable: true,
        value: row[index] ?? ''
      })
    })
    return record
  })
}

function clipboardRows(text: string, delimiter: Delimiter | null): string[][] {
  return parseDelimited(text.replace(/\r\n?/g, '\n').replace(/\n$/, ''), delimiter)
}

/**
 * Splits pasted text into grid cells. Text with a tab is read as tab-separated (what
 * spreadsheets copy). Commas separate cells only when the text reads as a table
 * ({@link looksLikeCsv}); otherwise each line is one cell, so `$1,234.50` stays whole.
 */
export function parseClipboardGrid(text: string): string[][] {
  if (text.includes('\t')) return clipboardRows(text, '\t')
  return clipboardRows(text, looksLikeCsv(text) ? ',' : null)
}

/**
 * True when text reads as a table: at least two lines, at least two columns, and the same
 * number of cells on every line.
 */
export function looksLikeCsv(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed || /^[[{]/.test(trimmed)) return false
  const rows = clipboardRows(trimmed, trimmed.includes('\t') ? '\t' : ',').filter((row) =>
    row.some((cell) => cell.trim())
  )
  if (rows.length < 2) return false
  const width = rows[0].length
  return width >= 2 && rows.every((row) => row.length === width)
}

/**
 * Clipboard text (comma- or tab-separated) as CSV for a new table page. Blank lines and the
 * whitespace around cells are dropped, so the first non-empty line becomes the header row, the
 * same way an opened CSV file reads.
 */
export function clipboardToCsv(text: string): string {
  const trimmed = text.trim()
  const rows = clipboardRows(trimmed, trimmed.includes('\t') ? '\t' : ',')
    .map((row) => row.map((cell) => cell.trim()))
    .filter((row) => row.some((cell) => cell))
  return `${serializeCsv(rows)}\n`
}

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i

/** The value a CSV cell stands for: numbers, `true` / `false`, and `null` are read as such. */
export function coerceCell(value: string): unknown {
  const trimmed = value.trim()
  if (trimmed === '') return ''
  const lower = trimmed.toLowerCase()
  if (lower === 'true') return true
  if (lower === 'false') return false
  if (trimmed === 'null') return null
  if (!NUMBER.test(trimmed)) return value
  // IDs like 02134 and integers past 2^53 would lose digits as numbers.
  if (/^[+-]?0\d/.test(trimmed)) return value
  const number = Number(trimmed)
  if (/^[+-]?\d+$/.test(trimmed) && !Number.isSafeInteger(number)) return value
  return number
}
