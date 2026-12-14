// `$fmt`: number and text formatting without Intl, which the script engine does not have.

function toNumber(value: unknown, method: string): number {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value.replace(/[,_\s]/g, ''))
        : NaN
  if (!Number.isFinite(n)) {
    throw new Error(
      `$fmt.${method} takes a number, and got ${JSON.stringify(value) ?? String(value)}`
    )
  }
  return n
}

function digits(value: unknown, method: string, fallback: number): number {
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 20) {
    throw new Error(`$fmt.${method} takes a number of decimals from 0 to 20`)
  }
  return value
}

/** Rounds half away from zero, avoiding binary float misses like 1.005 → 1.00. */
export function round(value: unknown, decimals?: unknown): number {
  const n = toNumber(value, 'round')
  const places = digits(decimals, 'round', 0)
  const shifted = Number(`${Math.abs(n)}e${places}`)
  const rounded = Number(`${Math.round(shifted)}e-${places}`)
  return (n < 0 ? -rounded : rounded) || 0
}

function group(whole: string, separator: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, separator)
}

/** 1234567.891 → "1,234,567.89". Without decimals, keeps up to 2 and drops trailing zeros. */
export function number(value: unknown, decimals?: unknown, separator: unknown = ','): string {
  const n = toNumber(value, 'number')
  const fixed = decimals === undefined
  const places = digits(decimals, 'number', 2)
  let text = Math.abs(round(n, places)).toFixed(places)
  if (fixed) text = text.replace(/\.?0+$/, '')
  const [whole, fraction] = text.split('.')
  const sign = n < 0 && Number(text) !== 0 ? '-' : ''
  return `${sign}${group(whole, String(separator))}${fraction ? `.${fraction}` : ''}`
}

/** 1234.5 → "$1,234.50"; money(-3, "€") → "-€3.00". */
export function money(value: unknown, symbol: unknown = '$', decimals?: unknown): string {
  const n = toNumber(value, 'money')
  const text = number(Math.abs(n), digits(decimals, 'money', 2))
  return `${n < 0 && Number(text.replace(/,/g, '')) !== 0 ? '-' : ''}${String(symbol)}${text}`
}

/** 0.125 → "13%"; percent(0.125, 1) → "12.5%". */
export function percent(value: unknown, decimals?: unknown): string {
  return `${number(toNumber(value, 'percent') * 100, digits(decimals, 'percent', 0))}%`
}

const COMPACT = [
  { size: 1e12, suffix: 'T' },
  { size: 1e9, suffix: 'B' },
  { size: 1e6, suffix: 'M' },
  { size: 1e3, suffix: 'K' }
]

/** 1520 → "1.5K", 2300000 → "2.3M". */
export function compact(value: unknown, decimals?: unknown): string {
  const n = toNumber(value, 'compact')
  const places = digits(decimals, 'compact', 1)
  for (const { size, suffix } of COMPACT) {
    if (Math.abs(n) >= size * 0.9995) {
      return `${String(round(n / size, places))}${suffix}`
    }
  }
  return String(round(n, places))
}

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']

/** 1536 → "1.5 KB" (1 KB is 1,024 bytes). */
export function bytes(value: unknown, decimals?: unknown): string {
  const n = toNumber(value, 'bytes')
  const places = digits(decimals, 'bytes', 1)
  let size = Math.abs(n)
  let unit = 0
  while (size >= 1024 && unit < BYTE_UNITS.length - 1) {
    size /= 1024
    unit += 1
  }
  return `${n < 0 ? '-' : ''}${unit === 0 ? size : round(size, places)} ${BYTE_UNITS[unit]}`
}

const SPANS = [
  { ms: 86_400_000, unit: 'd' },
  { ms: 3_600_000, unit: 'h' },
  { ms: 60_000, unit: 'm' },
  { ms: 1000, unit: 's' }
]

/** Milliseconds as "2h 5m", "3.2s", or "450ms"; the two largest parts are shown. */
export function duration(value: unknown): string {
  const n = toNumber(value, 'duration')
  const sign = n < 0 ? '-' : ''
  let left = Math.abs(n)
  if (left < 1000) return `${sign}${round(left, 0)}ms`
  if (left < 60_000) return `${sign}${round(left / 1000, 1)}s`
  const parts: string[] = []
  let first = -1
  SPANS.forEach(({ ms, unit }, index) => {
    const count = Math.floor(left / ms)
    left -= count * ms
    if (first < 0 && count > 0) first = index
    if (first >= 0 && index <= first + 1 && count > 0) parts.push(`${count}${unit}`)
  })
  return `${sign}${parts.join(' ')}`
}

/** plural(3, "order") → "3 orders"; plural(1, "box", "boxes") → "1 box". */
export function plural(count: unknown, word: unknown, many?: unknown): string {
  const n = toNumber(count, 'plural')
  if (typeof word !== 'string') throw new Error('$fmt.plural takes a count and a word')
  const form =
    Math.abs(n) === 1
      ? word
      : typeof many === 'string'
        ? many
        : /(s|x|z|ch|sh)$/i.test(word)
          ? `${word}es`
          : /[^aeiou]y$/i.test(word)
            ? `${word.slice(0, -1)}ies`
            : `${word}s`
  return `${number(n)} ${form}`
}

/** 1 → "1st", 22 → "22nd", 113 → "113th". */
export function ordinal(value: unknown): string {
  const n = Math.trunc(toNumber(value, 'ordinal'))
  const last2 = Math.abs(n) % 100
  const last = Math.abs(n) % 10
  const suffix =
    last2 >= 11 && last2 <= 13
      ? 'th'
      : last === 1
        ? 'st'
        : last === 2
          ? 'nd'
          : last === 3
            ? 'rd'
            : 'th'
  return `${n}${suffix}`
}

/** pad(7, 3, "0") → "007". Pads on the left to `width` characters. */
export function pad(value: unknown, width: unknown, fill: unknown = ' '): string {
  if (typeof width !== 'number' || !Number.isInteger(width) || width < 0 || width > 10_000) {
    throw new Error('$fmt.pad takes a width, like pad(7, 3, "0")')
  }
  const text = value == null ? '' : String(value)
  const filler = String(fill) || ' '
  if (/^-\d/.test(text) && filler === '0') return `-${text.slice(1).padStart(width - 1, '0')}`
  return text.padStart(width, filler)
}

/** Shortens text to `length` characters, ending in "…". */
export function truncate(value: unknown, length: unknown = 40, end: unknown = '…'): string {
  if (typeof length !== 'number' || !Number.isInteger(length) || length < 1) {
    throw new Error('$fmt.truncate takes a length of 1 or more')
  }
  const text = value == null ? '' : String(value)
  const tail = String(end)
  return text.length <= length ? text : `${text.slice(0, Math.max(0, length - tail.length))}${tail}`
}

/** ["a", "b", "c"] → "a, b and c"; list(items, "or") → "a, b or c". */
export function list(items: unknown, word: unknown = 'and'): string {
  if (!Array.isArray(items)) throw new Error('$fmt.list takes a list, like list(["a", "b"])')
  const texts = items.map((item) => (item == null ? '' : String(item)))
  if (texts.length <= 1) return texts.join('')
  return `${texts.slice(0, -1).join(', ')} ${String(word)} ${texts[texts.length - 1]}`
}

/** "Hello, World!" → "hello-world", for file names and keys. */
export function slug(value: unknown): string {
  return (value == null ? '' : String(value))
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** "big red dog" → "Big Red Dog". */
export function title(value: unknown): string {
  return (value == null ? '' : String(value)).replace(
    /(^|[\s\-_/(])(\p{L})/gu,
    (_match, before: string, letter: string) => `${before}${letter.toUpperCase()}`
  )
}

export const formatHelpers = {
  number,
  money,
  percent,
  compact,
  bytes,
  duration,
  round,
  plural,
  ordinal,
  pad,
  truncate,
  list,
  slug,
  title
}
