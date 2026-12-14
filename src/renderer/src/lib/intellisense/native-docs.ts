/** The value types that plain-JavaScript member completions know about. */
export type NativeType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'array'
  | 'object'
  | 'date'
  | 'promise'
  | 'map'
  | 'set'
  | 'regexp'
  | 'function'
  | 'unknown'

export type NativeMember = {
  label: string
  kind: 'method' | 'property'
  /** Signature shown beside the label, e.g. `(separator?: string): string`. */
  detail: string
  /** One or two plain sentences. */
  info: string
  /** What the member evaluates to; `element` is the array's item type, `self` the receiver's type. */
  returns?: NativeType | 'element' | 'self'
  /** CodeMirror snippet, e.g. `map((${item}) => ${})`. */
  snippet?: string
}

type Returns = NativeMember['returns']

function m(
  label: string,
  detail: string,
  info: string,
  returns?: Returns,
  snippet?: string
): NativeMember {
  return {
    label,
    kind: 'method',
    detail,
    info,
    ...(returns ? { returns } : {}),
    ...(snippet ? { snippet } : {})
  }
}

function p(label: string, detail: string, info: string, returns?: Returns): NativeMember {
  return { label, kind: 'property', detail, info, ...(returns ? { returns } : {}) }
}

const STRING_MEMBERS: NativeMember[] = [
  p('length', 'number', 'How many characters the text has.', 'number'),
  m(
    'at',
    '(index: number): string | undefined',
    'The character at a position. Negative numbers count back from the end, so at(-1) is the last character.',
    'string',
    'at(${index})'
  ),
  m(
    'charAt',
    '(index: number): string',
    'The character at a position, or an empty string when the position is out of range.',
    'string',
    'charAt(${index})'
  ),
  m(
    'charCodeAt',
    '(index: number): number',
    'The UTF-16 code (0–65535) of the character at a position, or NaN when out of range.',
    'number',
    'charCodeAt(${index})'
  ),
  m(
    'codePointAt',
    '(index: number): number | undefined',
    'The full Unicode code point at a position. Unlike charCodeAt, it reads emoji and other wide characters as one number.',
    'number',
    'codePointAt(${index})'
  ),
  m(
    'concat',
    '(...parts: string[]): string',
    'Join this text with other pieces and return the combined text. The + operator does the same.',
    'string',
    'concat(${text})'
  ),
  m(
    'endsWith',
    '(search: string, endPosition?: number): boolean',
    'True when the text ends with the given text. Upper and lower case must match.',
    'boolean',
    'endsWith(${search})'
  ),
  m(
    'includes',
    '(search: string, position?: number): boolean',
    'True when the given text appears anywhere inside. Upper and lower case must match.',
    'boolean',
    'includes(${search})'
  ),
  m(
    'indexOf',
    '(search: string, position?: number): number',
    'The position of the first place the given text appears, or -1 when it does not appear.',
    'number',
    'indexOf(${search})'
  ),
  m(
    'isWellFormed',
    '(): boolean',
    'True when the text has no broken halves of wide characters (lone surrogates).',
    'boolean'
  ),
  m(
    'lastIndexOf',
    '(search: string, position?: number): number',
    'The position of the last place the given text appears, or -1 when it does not appear.',
    'number',
    'lastIndexOf(${search})'
  ),
  m(
    'localeCompare',
    '(other: string): number',
    'Compare two texts for sorting: negative when this one comes first, positive when it comes after, 0 when equal. This engine has no locale options and compares by character code, so capitals sort before lower case.',
    'number',
    'localeCompare(${other})'
  ),
  m(
    'match',
    '(pattern: RegExp | string): string[] | null',
    'Search with a regular expression. Returns the first match with its groups, or every match when the pattern has the g flag; null when nothing matches.',
    'array',
    'match(${pattern})'
  ),
  m(
    'matchAll',
    '(pattern: RegExp): Iterator<string[]>',
    'Every match of a regular expression with its groups, one at a time. The pattern needs the g flag; use [...text.matchAll(pattern)] for an array.',
    undefined,
    'matchAll(${pattern})'
  ),
  m(
    'normalize',
    '(form?: "NFC" | "NFD" | "NFKC" | "NFKD"): string',
    'Return the text in a standard Unicode form, so accented letters typed in different ways compare as equal.',
    'string'
  ),
  m(
    'padEnd',
    '(length: number, fill?: string): string',
    'Add spaces (or the fill text) to the end until the text reaches the given length.',
    'string',
    'padEnd(${length}, ${fill})'
  ),
  m(
    'padStart',
    '(length: number, fill?: string): string',
    'Add spaces (or the fill text) to the start until the text reaches the given length. Handy for leading zeros.',
    'string',
    'padStart(${length}, ${fill})'
  ),
  m(
    'repeat',
    '(count: number): string',
    'Return the text repeated this many times.',
    'string',
    'repeat(${count})'
  ),
  m(
    'replace',
    '(pattern: string | RegExp, replacement: string | ((match: string) => string)): string',
    'Return a copy with a match replaced. A text pattern replaces only the first match; a regular expression with the g flag replaces all of them.',
    'string',
    'replace(${pattern}, ${replacement})'
  ),
  m(
    'replaceAll',
    '(pattern: string | RegExp, replacement: string | ((match: string) => string)): string',
    'Return a copy with every match replaced. A regular expression pattern must have the g flag.',
    'string',
    'replaceAll(${pattern}, ${replacement})'
  ),
  m(
    'search',
    '(pattern: RegExp | string): number',
    'The position of the first match of a regular expression, or -1 when nothing matches.',
    'number',
    'search(${pattern})'
  ),
  m(
    'slice',
    '(start?: number, end?: number): string',
    'Return the part from start up to (not including) end. Negative numbers count back from the end.',
    'string',
    'slice(${start}, ${end})'
  ),
  m(
    'split',
    '(separator: string | RegExp, limit?: number): string[]',
    'Cut the text into an array of pieces at each separator. An empty separator gives one piece per character.',
    'array',
    'split(${separator})'
  ),
  m(
    'startsWith',
    '(search: string, position?: number): boolean',
    'True when the text begins with the given text. Upper and lower case must match.',
    'boolean',
    'startsWith(${search})'
  ),
  m(
    'substring',
    '(start: number, end?: number): string',
    'Return the part between two positions. Unlike slice, negative numbers count as 0.',
    'string',
    'substring(${start}, ${end})'
  ),
  m('toLowerCase', '(): string', 'Return the text in lower case.', 'string'),
  m('toString', '(): string', 'Return the text itself.', 'string'),
  m('toUpperCase', '(): string', 'Return the text in upper case.', 'string'),
  m(
    'toWellFormed',
    '(): string',
    'Return a copy with any broken halves of wide characters replaced by the � character.',
    'string'
  ),
  m('trim', '(): string', 'Return the text without spaces and line breaks at both ends.', 'string'),
  m(
    'trimEnd',
    '(): string',
    'Return the text without spaces and line breaks at the end.',
    'string'
  ),
  m(
    'trimStart',
    '(): string',
    'Return the text without spaces and line breaks at the start.',
    'string'
  )
]

const NUMBER_MEMBERS: NativeMember[] = [
  m(
    'toExponential',
    '(digits?: number): string',
    'Write the number in scientific notation, such as 1.23e+4, with this many digits after the point.',
    'string',
    'toExponential(${digits})'
  ),
  m(
    'toFixed',
    '(digits?: number): string',
    'Write the number as text rounded to this many decimal places, such as "3.50". The result is text, not a number.',
    'string',
    'toFixed(${digits})'
  ),
  m(
    'toLocaleString',
    '(): string',
    'Write the number as text. This engine has no locale data, so it adds no thousands separators and gives the same text as toString().',
    'string'
  ),
  m(
    'toPrecision',
    '(digits?: number): string',
    'Write the number as text with this many significant digits in total.',
    'string',
    'toPrecision(${digits})'
  ),
  m(
    'toString',
    '(radix?: number): string',
    'Write the number as text. Pass a base from 2 to 36 for binary, hex and so on, such as toString(16).',
    'string'
  ),
  m('valueOf', '(): number', 'Return the plain number.', 'number')
]

const BOOLEAN_MEMBERS: NativeMember[] = [
  m('toString', '(): string', 'Return "true" or "false" as text.', 'string'),
  m('valueOf', '(): boolean', 'Return the plain true or false value.', 'boolean')
]

const ARRAY_MEMBERS: NativeMember[] = [
  p(
    'length',
    'number',
    'How many items the array has. Setting it to a smaller number cuts items off the end.',
    'number'
  ),
  m(
    'at',
    '(index: number): T | undefined',
    'The item at a position. Negative numbers count back from the end, so at(-1) is the last item.',
    'element',
    'at(${index})'
  ),
  m(
    'concat',
    '(...items: (T | T[])[]): T[]',
    'Return a new array with other arrays or items added to the end. The original is not changed.',
    'self',
    'concat(${items})'
  ),
  m(
    'copyWithin',
    '(target: number, start: number, end?: number): T[]',
    'Copy a run of items to another position inside the same array, overwriting what was there. Changes the array in place.',
    'self',
    'copyWithin(${target}, ${start}, ${end})'
  ),
  m(
    'entries',
    '(): Iterator<[number, T]>',
    'Pairs of [index, item], one at a time. Use it in a for…of loop.'
  ),
  m(
    'every',
    '(callback: (item: T, index: number) => boolean): boolean',
    'True when the callback returns true for every item. An empty array gives true.',
    'boolean',
    'every((${item}) => ${expr})'
  ),
  m(
    'fill',
    '(value: T, start?: number, end?: number): T[]',
    'Set every item (or the items from start up to end) to one value. Changes the array in place.',
    'self',
    'fill(${value})'
  ),
  m(
    'filter',
    '(callback: (item: T, index: number) => boolean): T[]',
    'Return a new array with only the items for which the callback returns true. The original is not changed.',
    'self',
    'filter((${item}) => ${expr})'
  ),
  m(
    'find',
    '(callback: (item: T, index: number) => boolean): T | undefined',
    'The first item for which the callback returns true, or undefined when there is none.',
    'element',
    'find((${item}) => ${expr})'
  ),
  m(
    'findIndex',
    '(callback: (item: T, index: number) => boolean): number',
    'The position of the first item for which the callback returns true, or -1 when there is none.',
    'number',
    'findIndex((${item}) => ${expr})'
  ),
  m(
    'findLast',
    '(callback: (item: T, index: number) => boolean): T | undefined',
    'The last item for which the callback returns true, or undefined when there is none.',
    'element',
    'findLast((${item}) => ${expr})'
  ),
  m(
    'findLastIndex',
    '(callback: (item: T, index: number) => boolean): number',
    'The position of the last item for which the callback returns true, or -1 when there is none.',
    'number',
    'findLastIndex((${item}) => ${expr})'
  ),
  m(
    'flat',
    '(depth?: number): any[]',
    'Return a new array with nested arrays unpacked into it, one level deep unless you pass a depth.',
    'array'
  ),
  m(
    'flatMap',
    '(callback: (item: T, index: number) => U | U[]): U[]',
    'Like map, but when the callback returns an array its items are added one by one. Returns a new array.',
    'array',
    'flatMap((${item}) => ${expr})'
  ),
  m(
    'forEach',
    '(callback: (item: T, index: number) => void): void',
    'Run the callback once for each item. Returns nothing; use map when you want the results.',
    undefined,
    'forEach((${item}) => ${expr})'
  ),
  m(
    'includes',
    '(value: T, fromIndex?: number): boolean',
    'True when the array contains the value. Objects only match when they are the very same object.',
    'boolean',
    'includes(${value})'
  ),
  m(
    'indexOf',
    '(value: T, fromIndex?: number): number',
    'The position of the first item equal to the value, or -1 when it is not there.',
    'number',
    'indexOf(${value})'
  ),
  m(
    'join',
    '(separator?: string): string',
    'Glue all items into one text with the separator between them. The separator is a comma when left out.',
    'string',
    'join(${separator})'
  ),
  m('keys', '(): Iterator<number>', 'The positions 0, 1, 2… one at a time.'),
  m(
    'lastIndexOf',
    '(value: T, fromIndex?: number): number',
    'The position of the last item equal to the value, or -1 when it is not there.',
    'number',
    'lastIndexOf(${value})'
  ),
  m(
    'map',
    '(callback: (item: T, index: number) => U): U[]',
    'Return a new array holding what the callback returns for each item. The original is not changed.',
    'array',
    'map((${item}) => ${expr})'
  ),
  m(
    'pop',
    '(): T | undefined',
    'Remove the last item and return it. Changes the array in place.',
    'element'
  ),
  m(
    'push',
    '(...items: T[]): number',
    'Add items to the end and return the new length. Changes the array in place.',
    'number',
    'push(${item})'
  ),
  m(
    'reduce',
    '(callback: (total: U, item: T, index: number) => U, initial?: U): U',
    'Fold the array into one value: the callback gets the running total and the next item and returns the new total. Pass a starting value, or an empty array throws.',
    undefined,
    'reduce((${total}, ${item}) => ${expr}, ${initial})'
  ),
  m(
    'reduceRight',
    '(callback: (total: U, item: T, index: number) => U, initial?: U): U',
    'Like reduce, but walks the items from last to first.',
    undefined,
    'reduceRight((${total}, ${item}) => ${expr}, ${initial})'
  ),
  m(
    'reverse',
    '(): T[]',
    'Reverse the order of the items. Changes the array in place; use toReversed for a copy.',
    'self'
  ),
  m(
    'shift',
    '(): T | undefined',
    'Remove the first item and return it. Changes the array in place.',
    'element'
  ),
  m(
    'slice',
    '(start?: number, end?: number): T[]',
    'Return a new array with the items from start up to (not including) end. Negative numbers count back from the end; the original is not changed.',
    'self',
    'slice(${start}, ${end})'
  ),
  m(
    'some',
    '(callback: (item: T, index: number) => boolean): boolean',
    'True when the callback returns true for at least one item. An empty array gives false.',
    'boolean',
    'some((${item}) => ${expr})'
  ),
  m(
    'sort',
    '(compare?: (a: T, b: T) => number): T[]',
    'Sort the items. Changes the array in place. Without a compare function items are sorted as text, so pass (a, b) => a - b for numbers.',
    'self',
    'sort((${a}, ${b}) => ${expr})'
  ),
  m(
    'splice',
    '(start: number, deleteCount?: number, ...items: T[]): T[]',
    'Remove items starting at a position, optionally putting new ones in their place, and return the removed items. Changes the array in place.',
    'self',
    'splice(${start}, ${deleteCount})'
  ),
  m(
    'toReversed',
    '(): T[]',
    'Return a new array with the items in reverse order. The original is not changed.',
    'self'
  ),
  m(
    'toSorted',
    '(compare?: (a: T, b: T) => number): T[]',
    'Return a new sorted array. The original is not changed. Without a compare function items are sorted as text, so pass (a, b) => a - b for numbers.',
    'self',
    'toSorted((${a}, ${b}) => ${expr})'
  ),
  m(
    'toSpliced',
    '(start: number, deleteCount?: number, ...items: T[]): T[]',
    'Return a new array with items removed or replaced from a position. The original is not changed.',
    'self',
    'toSpliced(${start}, ${deleteCount})'
  ),
  m(
    'toString',
    '(): string',
    'All items as one text separated by commas, the same as join().',
    'string'
  ),
  m(
    'unshift',
    '(...items: T[]): number',
    'Add items to the start and return the new length. Changes the array in place.',
    'number',
    'unshift(${item})'
  ),
  m('values', '(): Iterator<T>', 'The items one at a time. Use it in a for…of loop.'),
  m(
    'with',
    '(index: number, value: T): T[]',
    'Return a new array with the item at one position replaced. The original is not changed.',
    'self',
    'with(${index}, ${value})'
  )
]

const OBJECT_MEMBERS: NativeMember[] = [
  m(
    'hasOwnProperty',
    '(key: string): boolean',
    'True when the object itself has a property with this name. Object.hasOwn(object, key) is the safer modern form.',
    'boolean',
    'hasOwnProperty(${key})'
  ),
  m(
    'isPrototypeOf',
    '(value: object): boolean',
    'True when this object is in the chain of objects the value inherits from.',
    'boolean',
    'isPrototypeOf(${value})'
  ),
  m(
    'propertyIsEnumerable',
    '(key: string): boolean',
    'True when the object has its own property with this name and it shows up in loops and Object.keys.',
    'boolean',
    'propertyIsEnumerable(${key})'
  ),
  m(
    'toString',
    '(): string',
    'A text form of the value. Plain objects give "[object Object]"; use JSON.stringify to see the contents.',
    'string'
  ),
  m('valueOf', '(): object', 'The value itself. Rarely needed directly.', 'self')
]

const DATE_MEMBERS: NativeMember[] = [
  m('getDate', '(): number', 'The day of the month, 1–31, in the local timezone.', 'number'),
  m(
    'getDay',
    '(): number',
    'The day of the week in the local timezone: 0 is Sunday, 6 is Saturday.',
    'number'
  ),
  m('getFullYear', '(): number', 'The four-digit year in the local timezone.', 'number'),
  m('getHours', '(): number', 'The hour, 0–23, in the local timezone.', 'number'),
  m('getMilliseconds', '(): number', 'The milliseconds part, 0–999.', 'number'),
  m('getMinutes', '(): number', 'The minutes part, 0–59.', 'number'),
  m(
    'getMonth',
    '(): number',
    'The month in the local timezone, counted from 0: January is 0 and December is 11.',
    'number'
  ),
  m('getSeconds', '(): number', 'The seconds part, 0–59.', 'number'),
  m(
    'getTime',
    '(): number',
    'The moment as milliseconds since 1 January 1970 UTC. Subtract two of these to get a duration.',
    'number'
  ),
  m(
    'getTimezoneOffset',
    '(): number',
    'How many minutes the local time is behind UTC at this date. Places ahead of UTC give a negative number.',
    'number'
  ),
  m('getUTCDate', '(): number', 'The day of the month, 1–31, in UTC.', 'number'),
  m('getUTCDay', '(): number', 'The day of the week in UTC: 0 is Sunday, 6 is Saturday.', 'number'),
  m('getUTCFullYear', '(): number', 'The four-digit year in UTC.', 'number'),
  m('getUTCHours', '(): number', 'The hour, 0–23, in UTC.', 'number'),
  m('getUTCMilliseconds', '(): number', 'The milliseconds part, 0–999, in UTC.', 'number'),
  m('getUTCMinutes', '(): number', 'The minutes part, 0–59, in UTC.', 'number'),
  m(
    'getUTCMonth',
    '(): number',
    'The month in UTC, counted from 0: January is 0 and December is 11.',
    'number'
  ),
  m('getUTCSeconds', '(): number', 'The seconds part, 0–59, in UTC.', 'number'),
  m(
    'setDate',
    '(day: number): number',
    'Set the day of the month. Changes this date in place; values past the end of the month roll into the next one.',
    'number',
    'setDate(${day})'
  ),
  m(
    'setFullYear',
    '(year: number, month?: number, day?: number): number',
    'Set the year (and optionally month and day). Changes this date in place.',
    'number',
    'setFullYear(${year})'
  ),
  m(
    'setHours',
    '(hours: number, minutes?: number, seconds?: number, ms?: number): number',
    'Set the hour (and optionally the smaller parts) in the local timezone. Changes this date in place.',
    'number',
    'setHours(${hours})'
  ),
  m(
    'setMilliseconds',
    '(ms: number): number',
    'Set the milliseconds part. Changes this date in place.',
    'number',
    'setMilliseconds(${ms})'
  ),
  m(
    'setMinutes',
    '(minutes: number, seconds?: number, ms?: number): number',
    'Set the minutes (and optionally seconds and milliseconds). Changes this date in place.',
    'number',
    'setMinutes(${minutes})'
  ),
  m(
    'setMonth',
    '(month: number, day?: number): number',
    'Set the month, counted from 0 (January is 0). Changes this date in place.',
    'number',
    'setMonth(${month})'
  ),
  m(
    'setSeconds',
    '(seconds: number, ms?: number): number',
    'Set the seconds (and optionally milliseconds). Changes this date in place.',
    'number',
    'setSeconds(${seconds})'
  ),
  m(
    'setTime',
    '(ms: number): number',
    'Set the whole moment from milliseconds since 1 January 1970 UTC. Changes this date in place.',
    'number',
    'setTime(${ms})'
  ),
  m(
    'setUTCDate',
    '(day: number): number',
    'Set the day of the month in UTC. Changes this date in place.',
    'number',
    'setUTCDate(${day})'
  ),
  m(
    'setUTCFullYear',
    '(year: number, month?: number, day?: number): number',
    'Set the year in UTC. Changes this date in place.',
    'number',
    'setUTCFullYear(${year})'
  ),
  m(
    'setUTCHours',
    '(hours: number, minutes?: number, seconds?: number, ms?: number): number',
    'Set the hour in UTC. Changes this date in place.',
    'number',
    'setUTCHours(${hours})'
  ),
  m(
    'setUTCMilliseconds',
    '(ms: number): number',
    'Set the milliseconds part in UTC. Changes this date in place.',
    'number',
    'setUTCMilliseconds(${ms})'
  ),
  m(
    'setUTCMinutes',
    '(minutes: number, seconds?: number, ms?: number): number',
    'Set the minutes in UTC. Changes this date in place.',
    'number',
    'setUTCMinutes(${minutes})'
  ),
  m(
    'setUTCMonth',
    '(month: number, day?: number): number',
    'Set the month in UTC, counted from 0 (January is 0). Changes this date in place.',
    'number',
    'setUTCMonth(${month})'
  ),
  m(
    'setUTCSeconds',
    '(seconds: number, ms?: number): number',
    'Set the seconds in UTC. Changes this date in place.',
    'number',
    'setUTCSeconds(${seconds})'
  ),
  m(
    'toDateString',
    '(): string',
    'The date part as English text, such as "Tue Mar 05 2024".',
    'string'
  ),
  m(
    'toISOString',
    '(): string',
    'The moment in the standard UTC form, such as "2024-03-05T09:30:00.000Z". Throws for an invalid date.',
    'string'
  ),
  m(
    'toJSON',
    '(): string | null',
    'The same text as toISOString, or null for an invalid date. JSON.stringify uses it.',
    'string'
  ),
  m(
    'toLocaleDateString',
    '(): string',
    'The local date as text. This engine has no locale data, so it is always month/day/year, such as "03/05/2024", and options are ignored.',
    'string'
  ),
  m(
    'toLocaleString',
    '(): string',
    'The local date and time as text. This engine has no locale data, so it is always like "03/05/2024, 09:30:00 AM" and options are ignored.',
    'string'
  ),
  m(
    'toLocaleTimeString',
    '(): string',
    'The local time as text. This engine has no locale data, so it is always like "09:30:00 AM" and options are ignored.',
    'string'
  ),
  m(
    'toString',
    '(): string',
    'The local date and time as English text with the UTC offset, such as "Tue Mar 05 2024 09:30:00 GMT+0100".',
    'string'
  ),
  m(
    'toTimeString',
    '(): string',
    'The local time part as text with the UTC offset, such as "09:30:00 GMT+0100".',
    'string'
  ),
  m(
    'toUTCString',
    '(): string',
    'The moment in UTC as English text, such as "Tue, 05 Mar 2024 08:30:00 GMT".',
    'string'
  ),
  m(
    'valueOf',
    '(): number',
    'The moment as milliseconds since 1 January 1970 UTC, the same as getTime().',
    'number'
  )
]

const PROMISE_MEMBERS: NativeMember[] = [
  m(
    'then',
    '(onDone: (value: T) => U, onError?: (error: any) => U): Promise<U>',
    'Run a callback when the promise finishes and return a new promise for what the callback returns. Inside an async function, await is usually simpler.',
    'promise',
    'then((${value}) => ${expr})'
  ),
  m(
    'catch',
    '(onError: (error: any) => U): Promise<T | U>',
    'Run a callback when the promise fails, and return a new promise that continues with what the callback returns.',
    'promise',
    'catch((${error}) => ${expr})'
  ),
  m(
    'finally',
    '(callback: () => void): Promise<T>',
    'Run a callback when the promise finishes, whether it succeeded or failed. The result passes through unchanged.',
    'promise',
    'finally(() => ${expr})'
  )
]

const MAP_MEMBERS: NativeMember[] = [
  p('size', 'number', 'How many entries the map has.', 'number'),
  m('clear', '(): void', 'Remove every entry. Changes the map in place.'),
  m(
    'delete',
    '(key: K): boolean',
    'Remove the entry for a key. Returns true when there was one.',
    'boolean',
    'delete(${key})'
  ),
  m(
    'entries',
    '(): Iterator<[K, V]>',
    'Pairs of [key, value] in the order they were added, one at a time.'
  ),
  m(
    'forEach',
    '(callback: (value: V, key: K) => void): void',
    'Run the callback once for each entry. Note the value comes first, then the key.',
    undefined,
    'forEach((${value}, ${key}) => ${expr})'
  ),
  m(
    'get',
    '(key: K): V | undefined',
    'The value stored for a key, or undefined when the key is not in the map.',
    'element',
    'get(${key})'
  ),
  m(
    'getOrInsert',
    '(key: K, fallback: V): V',
    'The value stored for a key. When the key is missing, the fallback is stored first and then returned.',
    'element',
    'getOrInsert(${key}, ${fallback})'
  ),
  m(
    'getOrInsertComputed',
    '(key: K, callback: (key: K) => V): V',
    'The value stored for a key. When the key is missing, the callback makes a value, which is stored and returned.',
    'element',
    'getOrInsertComputed(${key}, (${key}) => ${expr})'
  ),
  m(
    'has',
    '(key: K): boolean',
    'True when the map has an entry for the key.',
    'boolean',
    'has(${key})'
  ),
  m('keys', '(): Iterator<K>', 'The keys in the order they were added, one at a time.'),
  m(
    'set',
    '(key: K, value: V): Map<K, V>',
    'Store a value under a key, replacing any earlier value. Changes the map in place and returns the same map.',
    'self',
    'set(${key}, ${value})'
  ),
  m('values', '(): Iterator<V>', 'The values in the order they were added, one at a time.')
]

const SET_MEMBERS: NativeMember[] = [
  p('size', 'number', 'How many values the set has.', 'number'),
  m(
    'add',
    '(value: T): Set<T>',
    'Add a value; adding one that is already there does nothing. Changes the set in place and returns the same set.',
    'self',
    'add(${value})'
  ),
  m('clear', '(): void', 'Remove every value. Changes the set in place.'),
  m(
    'delete',
    '(value: T): boolean',
    'Remove a value. Returns true when it was there.',
    'boolean',
    'delete(${value})'
  ),
  m(
    'difference',
    '(other: Set<T>): Set<T>',
    'Return a new set with the values that are in this set but not in the other.',
    'set',
    'difference(${other})'
  ),
  m(
    'entries',
    '(): Iterator<[T, T]>',
    'Pairs of [value, value], one at a time. It exists to match Map; values() is usually what you want.'
  ),
  m(
    'forEach',
    '(callback: (value: T) => void): void',
    'Run the callback once for each value, in the order they were added.',
    undefined,
    'forEach((${value}) => ${expr})'
  ),
  m(
    'has',
    '(value: T): boolean',
    'True when the set contains the value.',
    'boolean',
    'has(${value})'
  ),
  m(
    'intersection',
    '(other: Set<T>): Set<T>',
    'Return a new set with only the values that are in both sets.',
    'set',
    'intersection(${other})'
  ),
  m(
    'isDisjointFrom',
    '(other: Set<T>): boolean',
    'True when the two sets share no values.',
    'boolean',
    'isDisjointFrom(${other})'
  ),
  m(
    'isSubsetOf',
    '(other: Set<T>): boolean',
    'True when every value of this set is also in the other.',
    'boolean',
    'isSubsetOf(${other})'
  ),
  m(
    'isSupersetOf',
    '(other: Set<T>): boolean',
    'True when every value of the other set is also in this one.',
    'boolean',
    'isSupersetOf(${other})'
  ),
  m('keys', '(): Iterator<T>', 'The values one at a time; the same as values().'),
  m(
    'symmetricDifference',
    '(other: Set<T>): Set<T>',
    'Return a new set with the values that are in exactly one of the two sets.',
    'set',
    'symmetricDifference(${other})'
  ),
  m(
    'union',
    '(other: Set<T>): Set<T>',
    'Return a new set with the values of both sets.',
    'set',
    'union(${other})'
  ),
  m('values', '(): Iterator<T>', 'The values in the order they were added, one at a time.')
]

const REGEXP_MEMBERS: NativeMember[] = [
  p(
    'dotAll',
    'boolean',
    'True when the pattern has the s flag, so a dot also matches line breaks.',
    'boolean'
  ),
  p('flags', 'string', 'The flags of the pattern as text, such as "gi".', 'string'),
  p('global', 'boolean', 'True when the pattern has the g flag and finds every match.', 'boolean'),
  p(
    'hasIndices',
    'boolean',
    'True when the pattern has the d flag, so matches also report where each group starts and ends.',
    'boolean'
  ),
  p(
    'ignoreCase',
    'boolean',
    'True when the pattern has the i flag and ignores upper and lower case.',
    'boolean'
  ),
  p(
    'lastIndex',
    'number',
    'Where the next search starts for a pattern with the g or y flag. Set it to 0 to start over.',
    'number'
  ),
  p(
    'multiline',
    'boolean',
    'True when the pattern has the m flag, so ^ and $ match at every line.',
    'boolean'
  ),
  p('source', 'string', 'The pattern as text, without the slashes and flags.', 'string'),
  p(
    'sticky',
    'boolean',
    'True when the pattern has the y flag and only matches exactly at lastIndex.',
    'boolean'
  ),
  p(
    'unicode',
    'boolean',
    'True when the pattern has the u flag and reads wide characters as one.',
    'boolean'
  ),
  p(
    'unicodeSets',
    'boolean',
    'True when the pattern has the v flag, the extended Unicode mode.',
    'boolean'
  ),
  m(
    'exec',
    '(text: string): string[] | null',
    'Find the next match in a text. Returns the match with its groups and position, or null. With the g flag each call continues after the previous match.',
    'array',
    'exec(${text})'
  ),
  m(
    'test',
    '(text: string): boolean',
    'True when the pattern matches somewhere in the text. With the g flag each call continues after the previous match.',
    'boolean',
    'test(${text})'
  ),
  m(
    'toString',
    '(): string',
    'The pattern as text with its slashes and flags, such as "/ab+c/gi".',
    'string'
  )
]

const FUNCTION_MEMBERS: NativeMember[] = [
  p(
    'length',
    'number',
    'How many parameters the function declares, not counting optional or rest ones.',
    'number'
  ),
  p('name', 'string', 'The name of the function, or an empty string when it has none.', 'string'),
  m(
    'apply',
    '(thisArg: any, args?: any[]): any',
    'Call the function with a chosen "this" value and the arguments given as one array.',
    undefined,
    'apply(${thisArg}, ${args})'
  ),
  m(
    'bind',
    '(thisArg: any, ...args: any[]): Function',
    'Return a new function with "this" (and optionally the first arguments) fixed. The original is not changed.',
    'function',
    'bind(${thisArg})'
  ),
  m(
    'call',
    '(thisArg: any, ...args: any[]): any',
    'Call the function with a chosen "this" value, followed by the arguments one by one.',
    undefined,
    'call(${thisArg})'
  ),
  m('toString', '(): string', 'The source code of the function as text.', 'string')
]

/** Instance members by receiver type. */
export const NATIVE_MEMBERS: Partial<Record<NativeType, NativeMember[]>> = {
  string: STRING_MEMBERS,
  number: NUMBER_MEMBERS,
  boolean: BOOLEAN_MEMBERS,
  array: ARRAY_MEMBERS,
  object: OBJECT_MEMBERS,
  date: DATE_MEMBERS,
  promise: PROMISE_MEMBERS,
  map: MAP_MEMBERS,
  set: SET_MEMBERS,
  regexp: REGEXP_MEMBERS,
  function: FUNCTION_MEMBERS
}

/** A one-number Math function such as Math.floor. */
function math(label: string, info: string, arg = 'x'): NativeMember {
  return m(label, `(${arg}: number): number`, info, 'number', `${label}(\${${arg}})`)
}

const MATH_STATICS: NativeMember[] = [
  p('E', 'number', 'The base of natural logarithms, about 2.718.', 'number'),
  p('LN10', 'number', 'The natural logarithm of 10, about 2.303.', 'number'),
  p('LN2', 'number', 'The natural logarithm of 2, about 0.693.', 'number'),
  p('LOG10E', 'number', 'The base-10 logarithm of e, about 0.434.', 'number'),
  p('LOG2E', 'number', 'The base-2 logarithm of e, about 1.443.', 'number'),
  p(
    'PI',
    'number',
    'The ratio of a circle’s circumference to its diameter, about 3.14159.',
    'number'
  ),
  p('SQRT1_2', 'number', 'The square root of one half, about 0.707.', 'number'),
  p('SQRT2', 'number', 'The square root of 2, about 1.414.', 'number'),
  math('abs', 'The number without its sign, so -5 becomes 5.'),
  math('acos', 'The inverse cosine, in radians.'),
  math('acosh', 'The inverse hyperbolic cosine.'),
  math('asin', 'The inverse sine, in radians.'),
  math('asinh', 'The inverse hyperbolic sine.'),
  math('atan', 'The inverse tangent, in radians.'),
  m(
    'atan2',
    '(y: number, x: number): number',
    'The angle in radians from the x axis to the point (x, y). Note that y comes first.',
    'number',
    'atan2(${y}, ${x})'
  ),
  math('atanh', 'The inverse hyperbolic tangent.'),
  math('cbrt', 'The cube root.'),
  math('ceil', 'Round up to the next whole number, so 1.2 becomes 2 and -1.2 becomes -1.'),
  math('cos', 'The cosine of an angle given in radians.', 'radians'),
  math('cosh', 'The hyperbolic cosine.'),
  math('exp', 'e raised to the power of the number.'),
  math(
    'expm1',
    'e raised to the power of the number, minus 1. More exact than exp(x) - 1 for tiny values.'
  ),
  math('floor', 'Round down to the whole number below, so 1.8 becomes 1 and -1.2 becomes -2.'),
  m(
    'hypot',
    '(...values: number[]): number',
    'The square root of the sum of the squares, such as the length of a line from its width and height.',
    'number',
    'hypot(${a}, ${b})'
  ),
  math('log', 'The natural logarithm (base e).'),
  math('log10', 'The base-10 logarithm, so 1000 gives 3.'),
  math('log1p', 'The natural logarithm of 1 + x. More exact than log(1 + x) for tiny values.'),
  math('log2', 'The base-2 logarithm, so 8 gives 3.'),
  m(
    'max',
    '(...values: number[]): number',
    'The largest of the numbers. For an array, spread it: Math.max(...list).',
    'number',
    'max(${a}, ${b})'
  ),
  m(
    'min',
    '(...values: number[]): number',
    'The smallest of the numbers. For an array, spread it: Math.min(...list).',
    'number',
    'min(${a}, ${b})'
  ),
  m(
    'pow',
    '(base: number, exponent: number): number',
    'The base raised to a power. The ** operator does the same.',
    'number',
    'pow(${base}, ${exponent})'
  ),
  m(
    'random',
    '(): number',
    'A random number from 0 up to, but not including, 1. Not suitable for passwords or keys.',
    'number'
  ),
  math(
    'round',
    'Round to the nearest whole number; halves round up, so 2.5 becomes 3 and -2.5 becomes -2.'
  ),
  math('sign', 'Gives 1 for a positive number, -1 for a negative one and 0 for zero.'),
  math('sin', 'The sine of an angle given in radians.', 'radians'),
  math('sinh', 'The hyperbolic sine.'),
  math('sqrt', 'The square root. Negative numbers give NaN.'),
  m(
    'sumPrecise',
    '(values: Iterable<number>): number',
    'Add up a list of numbers without the tiny rounding errors of adding one by one, so [0.1, 0.2, 0.3] gives exactly 0.6.',
    'number',
    'sumPrecise(${values})'
  ),
  math('tan', 'The tangent of an angle given in radians.', 'radians'),
  math('tanh', 'The hyperbolic tangent.'),
  math('trunc', 'Drop the decimals, so 1.8 becomes 1 and -1.8 becomes -1.')
]

const JSON_STATICS: NativeMember[] = [
  m(
    'parse',
    '(text: string, reviver?: (key: string, value: any) => any): any',
    'Turn JSON text into a value (object, array, text, number…). Throws when the text is not valid JSON.',
    undefined,
    'parse(${text})'
  ),
  m(
    'stringify',
    '(value: any, replacer?: null | string[] | ((key: string, value: any) => any), space?: number | string): string',
    'Turn a value into JSON text. Pass null and 2 as the second and third arguments for readable, indented output.',
    'string',
    'stringify(${value})'
  )
]

const OBJECT_STATICS: NativeMember[] = [
  m(
    'assign',
    '(target: object, ...sources: object[]): object',
    'Copy the properties of the source objects onto the target and return the target. Changes the target in place.',
    'object',
    'assign(${target}, ${source})'
  ),
  m(
    'create',
    '(prototype: object | null, properties?: object): object',
    'Make a new object that inherits from the given one. Object.create(null) makes a bare object with no inherited members.',
    'object',
    'create(${prototype})'
  ),
  m(
    'defineProperty',
    '(object: object, key: string | symbol, descriptor: { value?: any; get?(): any; set?(v: any): void; writable?: boolean; enumerable?: boolean; configurable?: boolean }): object',
    'Add or change one property with fine control, such as making it read-only or hidden from loops. Changes the object in place.',
    'object',
    'defineProperty(${object}, ${key}, { value: ${value} })'
  ),
  m(
    'entries',
    '(object: object): [string, any][]',
    'An array of [key, value] pairs for the properties of an object.',
    'array',
    'entries(${object})'
  ),
  m(
    'freeze',
    '(object: T): T',
    'Make an object read-only: properties cannot be added, removed or changed. Nested objects are not frozen.',
    'object',
    'freeze(${object})'
  ),
  m(
    'fromEntries',
    '(entries: Iterable<[string, any]>): object',
    'Build an object from [key, value] pairs, such as a Map or the result of Object.entries.',
    'object',
    'fromEntries(${entries})'
  ),
  m(
    'getOwnPropertyDescriptor',
    '(object: object, key: string | symbol): object | undefined',
    'The settings of one property: its value or getter, and whether it is writable, enumerable and configurable.',
    'object',
    'getOwnPropertyDescriptor(${object}, ${key})'
  ),
  m(
    'getOwnPropertyNames',
    '(object: object): string[]',
    'The names of all properties of an object itself, including ones hidden from loops.',
    'array',
    'getOwnPropertyNames(${object})'
  ),
  m(
    'getPrototypeOf',
    '(object: object): object | null',
    'The object that this one inherits from, or null when there is none.',
    'object',
    'getPrototypeOf(${object})'
  ),
  m(
    'groupBy',
    '(items: Iterable<T>, callback: (item: T, index: number) => string): Record<string, T[]>',
    'Sort items into groups: the callback returns a group name for each item and the result is an object of arrays keyed by name.',
    'object',
    'groupBy(${items}, (${item}) => ${expr})'
  ),
  m(
    'hasOwn',
    '(object: object, key: string | symbol): boolean',
    'True when the object itself has a property with this name, not one it inherits.',
    'boolean',
    'hasOwn(${object}, ${key})'
  ),
  m(
    'is',
    '(a: any, b: any): boolean',
    'True when two values are the same. Like === except that NaN equals NaN and 0 differs from -0.',
    'boolean',
    'is(${a}, ${b})'
  ),
  m(
    'isFrozen',
    '(object: object): boolean',
    'True when the object has been frozen and cannot change.',
    'boolean',
    'isFrozen(${object})'
  ),
  m(
    'isSealed',
    '(object: object): boolean',
    'True when the object has been sealed, so properties cannot be added or removed.',
    'boolean',
    'isSealed(${object})'
  ),
  m(
    'keys',
    '(object: object): string[]',
    'An array of the property names of an object.',
    'array',
    'keys(${object})'
  ),
  m(
    'seal',
    '(object: T): T',
    'Stop properties from being added or removed. Existing properties can still be changed.',
    'object',
    'seal(${object})'
  ),
  m(
    'setPrototypeOf',
    '(object: object, prototype: object | null): object',
    'Change the object that this one inherits from. Changes the object in place; rarely needed.',
    'object',
    'setPrototypeOf(${object}, ${prototype})'
  ),
  m(
    'values',
    '(object: object): any[]',
    'An array of the property values of an object.',
    'array',
    'values(${object})'
  )
]

const ARRAY_STATICS: NativeMember[] = [
  m(
    'from',
    '(items: Iterable<T> | { length: number }, callback?: (item: T, index: number) => U): U[]',
    'Make a new array from anything you can loop over, such as a Set, a Map or text. Array.from({ length: 5 }, (_, i) => i) makes [0, 1, 2, 3, 4].',
    'array',
    'from(${items})'
  ),
  m(
    'isArray',
    '(value: any): boolean',
    'True when the value is an array.',
    'boolean',
    'isArray(${value})'
  ),
  m(
    'of',
    '(...items: T[]): T[]',
    'Make a new array from the arguments, so Array.of(7) is [7].',
    'array',
    'of(${items})'
  )
]

const NUMBER_STATICS: NativeMember[] = [
  p(
    'EPSILON',
    'number',
    'The smallest gap between 1 and the next larger number, about 2.2e-16.',
    'number'
  ),
  p(
    'MAX_SAFE_INTEGER',
    'number',
    'The largest whole number that is still exact: 9007199254740991.',
    'number'
  ),
  p('MAX_VALUE', 'number', 'The largest number that can be stored, about 1.8e308.', 'number'),
  p(
    'MIN_SAFE_INTEGER',
    'number',
    'The smallest whole number that is still exact: -9007199254740991.',
    'number'
  ),
  p(
    'MIN_VALUE',
    'number',
    'The smallest positive number that can be stored, about 5e-324.',
    'number'
  ),
  p('NaN', 'number', 'The "not a number" value, the same as the global NaN.', 'number'),
  p('NEGATIVE_INFINITY', 'number', 'Negative infinity, the same as -Infinity.', 'number'),
  p('POSITIVE_INFINITY', 'number', 'Infinity, the same as the global Infinity.', 'number'),
  m(
    'isFinite',
    '(value: any): boolean',
    'True when the value is a real number, not NaN or Infinity. Text is never converted, so "5" gives false.',
    'boolean',
    'isFinite(${value})'
  ),
  m(
    'isInteger',
    '(value: any): boolean',
    'True when the value is a whole number.',
    'boolean',
    'isInteger(${value})'
  ),
  m(
    'isNaN',
    '(value: any): boolean',
    'True only when the value is exactly NaN. Text is never converted, so "abc" gives false.',
    'boolean',
    'isNaN(${value})'
  ),
  m(
    'isSafeInteger',
    '(value: any): boolean',
    'True when the value is a whole number small enough to be exact.',
    'boolean',
    'isSafeInteger(${value})'
  ),
  m(
    'parseFloat',
    '(text: string): number',
    'Read a decimal number from the start of a text, ignoring what follows. Gives NaN when no number is found.',
    'number',
    'parseFloat(${text})'
  ),
  m(
    'parseInt',
    '(text: string, radix?: number): number',
    'Read a whole number from the start of a text, ignoring what follows. Pass 10 as the base to be safe.',
    'number',
    'parseInt(${text}, 10)'
  )
]

const STRING_STATICS: NativeMember[] = [
  m(
    'fromCharCode',
    '(...codes: number[]): string',
    'Make text from UTF-16 character codes, so String.fromCharCode(65) is "A".',
    'string',
    'fromCharCode(${code})'
  ),
  m(
    'fromCodePoint',
    '(...codes: number[]): string',
    'Make text from Unicode code points, including emoji and other wide characters.',
    'string',
    'fromCodePoint(${code})'
  ),
  m(
    'raw',
    '(strings: TemplateStringsArray, ...values: any[]): string',
    'A template tag that keeps backslashes as typed: String.raw`C:\\new` is not turned into a line break.',
    'string'
  )
]

const PROMISE_STATICS: NativeMember[] = [
  m(
    'all',
    '(promises: Iterable<Promise<T>>): Promise<T[]>',
    'Wait for every promise and get an array of their results. Fails as soon as any one of them fails.',
    'promise',
    'all(${promises})'
  ),
  m(
    'allSettled',
    '(promises: Iterable<Promise<T>>): Promise<{ status: "fulfilled" | "rejected"; value?: T; reason?: any }[]>',
    'Wait for every promise to finish, whether it succeeded or failed, and get an array describing each outcome. Never fails.',
    'promise',
    'allSettled(${promises})'
  ),
  m(
    'any',
    '(promises: Iterable<Promise<T>>): Promise<T>',
    'Get the result of the first promise that succeeds. Fails only when all of them fail.',
    'promise',
    'any(${promises})'
  ),
  m(
    'race',
    '(promises: Iterable<Promise<T>>): Promise<T>',
    'Get the outcome of whichever promise finishes first, whether it succeeds or fails.',
    'promise',
    'race(${promises})'
  ),
  m(
    'reject',
    '(reason: any): Promise<never>',
    'Make a promise that has already failed with the given error.',
    'promise',
    'reject(${reason})'
  ),
  m(
    'resolve',
    '(value?: T): Promise<T>',
    'Make a promise that has already succeeded with the given value.',
    'promise',
    'resolve(${value})'
  ),
  m(
    'try',
    '(callback: () => T | Promise<T>): Promise<T>',
    'Run a function and wrap its result in a promise. An error it throws becomes a failed promise instead of stopping the script.',
    'promise',
    'try(() => ${expr})'
  ),
  m(
    'withResolvers',
    '(): { promise: Promise<T>; resolve: (value: T) => void; reject: (reason: any) => void }',
    'Make a promise together with the two functions that finish it, for when you need to settle it from somewhere else.',
    'object'
  )
]

const DATE_STATICS: NativeMember[] = [
  m(
    'now',
    '(): number',
    'The current moment as milliseconds since 1 January 1970 UTC. Subtract two readings to time something.',
    'number'
  ),
  m(
    'parse',
    '(text: string): number',
    'Read a date from text and return it as milliseconds since 1 January 1970 UTC, or NaN when it cannot be read. ISO text such as "2024-03-05" is the reliable form.',
    'number',
    'parse(${text})'
  ),
  m(
    'UTC',
    '(year: number, month?: number, day?: number, hours?: number, minutes?: number, seconds?: number, ms?: number): number',
    'Milliseconds since 1 January 1970 for a date given in UTC parts. The month counts from 0 (January is 0).',
    'number',
    'UTC(${year}, ${month}, ${day})'
  )
]

const CONSOLE_STATICS: NativeMember[] = [
  m(
    'log',
    '(...values: any[]): void',
    'Print values to the run output. A single table or array of objects is shown as a table.',
    undefined,
    'log(${value})'
  ),
  m(
    'info',
    '(...values: any[]): void',
    'Print values to the run output as an informational line.',
    undefined,
    'info(${value})'
  ),
  m(
    'warn',
    '(...values: any[]): void',
    'Print values to the run output as a warning.',
    undefined,
    'warn(${value})'
  ),
  m(
    'error',
    '(...values: any[]): void',
    'Print values to the run output as an error. It does not stop the script.',
    undefined,
    'error(${value})'
  ),
  m(
    'debug',
    '(...values: any[]): void',
    'Print values to the run output; here it behaves the same as console.log.',
    undefined,
    'debug(${value})'
  )
]

const REFLECT_STATICS: NativeMember[] = [
  m(
    'apply',
    '(fn: Function, thisArg: any, args: any[]): any',
    'Call a function with a chosen "this" value and the arguments given as an array.',
    undefined,
    'apply(${fn}, ${thisArg}, ${args})'
  ),
  m(
    'construct',
    '(target: Function, args: any[]): object',
    'Create an object as "new target(...args)" would, with the arguments given as an array.',
    'object',
    'construct(${target}, ${args})'
  ),
  m(
    'defineProperty',
    '(object: object, key: string | symbol, descriptor: object): boolean',
    'Like Object.defineProperty, but returns true or false instead of throwing when it cannot be done.',
    'boolean',
    'defineProperty(${object}, ${key}, ${descriptor})'
  ),
  m(
    'deleteProperty',
    '(object: object, key: string | symbol): boolean',
    'Remove a property, like the delete operator. Returns true when it worked.',
    'boolean',
    'deleteProperty(${object}, ${key})'
  ),
  m(
    'get',
    '(object: object, key: string | symbol): any',
    'Read a property, like object[key].',
    undefined,
    'get(${object}, ${key})'
  ),
  m(
    'getOwnPropertyDescriptor',
    '(object: object, key: string | symbol): object | undefined',
    'The settings of one property, like Object.getOwnPropertyDescriptor.',
    'object',
    'getOwnPropertyDescriptor(${object}, ${key})'
  ),
  m(
    'getPrototypeOf',
    '(object: object): object | null',
    'The object that this one inherits from, or null when there is none.',
    'object',
    'getPrototypeOf(${object})'
  ),
  m(
    'has',
    '(object: object, key: string | symbol): boolean',
    'True when the object has the property, including inherited ones, like the "in" operator.',
    'boolean',
    'has(${object}, ${key})'
  ),
  m(
    'isExtensible',
    '(object: object): boolean',
    'True when new properties can still be added to the object.',
    'boolean',
    'isExtensible(${object})'
  ),
  m(
    'ownKeys',
    '(object: object): (string | symbol)[]',
    'All property keys of an object itself, including hidden ones and symbols.',
    'array',
    'ownKeys(${object})'
  ),
  m(
    'preventExtensions',
    '(object: object): boolean',
    'Stop new properties from being added to the object. Returns true when it worked.',
    'boolean',
    'preventExtensions(${object})'
  ),
  m(
    'set',
    '(object: object, key: string | symbol, value: any): boolean',
    'Write a property, like object[key] = value. Returns true when it worked.',
    'boolean',
    'set(${object}, ${key}, ${value})'
  ),
  m(
    'setPrototypeOf',
    '(object: object, prototype: object | null): boolean',
    'Change the object that this one inherits from. Returns true when it worked.',
    'boolean',
    'setPrototypeOf(${object}, ${prototype})'
  )
]

const SYMBOL_STATICS: NativeMember[] = [
  m(
    'for',
    '(key: string): symbol',
    'The shared symbol registered under a name, created the first time it is asked for.',
    undefined,
    'for(${key})'
  ),
  m(
    'keyFor',
    '(symbol: symbol): string | undefined',
    'The name a shared symbol was registered under with Symbol.for, or undefined for any other symbol.',
    'string',
    'keyFor(${symbol})'
  ),
  p(
    'asyncIterator',
    'symbol',
    'The key of the method that makes an object usable in a "for await…of" loop.'
  ),
  p(
    'hasInstance',
    'symbol',
    'The key of the method that decides what "instanceof" answers for a class.'
  ),
  p(
    'iterator',
    'symbol',
    'The key of the method that makes an object usable in a for…of loop and with the spread syntax.'
  ),
  p(
    'toPrimitive',
    'symbol',
    'The key of the method that turns an object into text or a number when one is needed.'
  ),
  p(
    'toStringTag',
    'symbol',
    'The key of the text shown in "[object Name]" when an object is converted to text.'
  )
]

const MAP_STATICS: NativeMember[] = [
  m(
    'groupBy',
    '(items: Iterable<T>, callback: (item: T, index: number) => K): Map<K, T[]>',
    'Sort items into groups: the callback returns a key for each item and the result is a Map of arrays. Unlike Object.groupBy, keys can be any value.',
    'map',
    'groupBy(${items}, (${item}) => ${expr})'
  )
]

const REGEXP_STATICS: NativeMember[] = [
  m(
    'escape',
    '(text: string): string',
    'Return the text with every special character escaped, so it can be put inside a regular expression and matched literally.',
    'string',
    'escape(${text})'
  )
]

const ERROR_STATICS: NativeMember[] = [
  m(
    'isError',
    '(value: any): boolean',
    'True when the value is a real Error object.',
    'boolean',
    'isError(${value})'
  )
]

const ITERATOR_STATICS: NativeMember[] = [
  m(
    'concat',
    '(...iterables: Iterable<T>[]): Iterator<T>',
    'Chain several lists into one sequence that gives the items of each in turn.',
    undefined,
    'concat(${iterables})'
  ),
  m(
    'from',
    '(source: Iterable<T> | Iterator<T>): Iterator<T>',
    'Wrap anything you can loop over as an iterator with helper methods such as map, filter, take and toArray.',
    undefined,
    'from(${source})'
  )
]

/** Static members by global name (`Math`, `JSON`, `Object`, `console`, …). */
export const NATIVE_STATICS: Record<string, NativeMember[]> = {
  Math: MATH_STATICS,
  JSON: JSON_STATICS,
  Object: OBJECT_STATICS,
  Array: ARRAY_STATICS,
  Number: NUMBER_STATICS,
  String: STRING_STATICS,
  Promise: PROMISE_STATICS,
  Date: DATE_STATICS,
  console: CONSOLE_STATICS,
  Reflect: REFLECT_STATICS,
  Symbol: SYMBOL_STATICS,
  Map: MAP_STATICS,
  RegExp: REGEXP_STATICS,
  Error: ERROR_STATICS,
  Iterator: ITERATOR_STATICS
}

/** An error constructor such as TypeError. */
function errorClass(label: string, info: string): NativeMember {
  return m(
    label,
    `(message?: string, options?: { cause?: any }): ${label}`,
    info,
    'object',
    `${label}(\${message})`
  )
}

/** A typed-array constructor such as Uint8Array. */
function typedArray(label: string, holds: string): NativeMember {
  return m(
    label,
    `(lengthOrItems: number | Iterable<${label.startsWith('Big') ? 'bigint' : 'number'}> | ArrayBuffer): ${label}`,
    `Create with new: a fixed-length list of ${holds}, stored compactly as raw bytes.`,
    undefined,
    `${label}(\${length})`
  )
}

/** Globals that exist in the script sandbox, with what they are. */
export const NATIVE_GLOBALS: NativeMember[] = [
  p('undefined', 'undefined', 'The value of something that has not been given a value.'),
  p(
    'NaN',
    'number',
    '"Not a number": the result of a calculation that has no numeric answer. Test for it with Number.isNaN, because NaN === NaN is false.',
    'number'
  ),
  p(
    'Infinity',
    'number',
    'A number larger than every other number. Dividing a positive number by 0 gives Infinity.',
    'number'
  ),
  p('globalThis', 'object', 'The object that holds every global name in the script.', 'object'),
  p(
    'Math',
    'object',
    'Number helpers and constants, such as Math.round, Math.max and Math.PI.',
    'object'
  ),
  p(
    'JSON',
    'object',
    'Convert between values and JSON text with JSON.parse and JSON.stringify.',
    'object'
  ),
  p(
    'Reflect',
    'object',
    'Low-level functions for reading, writing and inspecting object properties.',
    'object'
  ),
  p(
    'console',
    'object',
    'Print to the run output with console.log, info, warn, error and debug.',
    'object'
  ),
  m(
    'parseInt',
    '(text: string, radix?: number): number',
    'Read a whole number from the start of a text, ignoring what follows. Pass 10 as the base to be safe; gives NaN when no number is found.',
    'number',
    'parseInt(${text}, 10)'
  ),
  m(
    'parseFloat',
    '(text: string): number',
    'Read a decimal number from the start of a text, ignoring what follows. Gives NaN when no number is found.',
    'number',
    'parseFloat(${text})'
  ),
  m(
    'isNaN',
    '(value: any): boolean',
    'True when the value is NaN after being converted to a number, so "abc" gives true. Number.isNaN does not convert.',
    'boolean',
    'isNaN(${value})'
  ),
  m(
    'isFinite',
    '(value: any): boolean',
    'True when the value, converted to a number, is neither NaN nor Infinity. Number.isFinite does not convert.',
    'boolean',
    'isFinite(${value})'
  ),
  m(
    'encodeURIComponent',
    '(text: string): string',
    'Escape a piece of text so it is safe inside a URL, such as a query value. Turns spaces, &, / and ? into %-codes.',
    'string',
    'encodeURIComponent(${text})'
  ),
  m(
    'decodeURIComponent',
    '(text: string): string',
    'Turn the %-codes of a URL piece back into plain text. Throws when the text is malformed.',
    'string',
    'decodeURIComponent(${text})'
  ),
  m(
    'encodeURI',
    '(url: string): string',
    'Escape a whole URL, leaving the characters that have meaning in a URL (such as /, ?, & and #) alone.',
    'string',
    'encodeURI(${url})'
  ),
  m(
    'decodeURI',
    '(url: string): string',
    'Turn the %-codes of a whole URL back into plain text, except those that stand for URL punctuation.',
    'string',
    'decodeURI(${url})'
  ),
  m(
    'setTimeout',
    '(callback: (...args: any[]) => void, ms?: number, ...args: any[]): number',
    'Run a function once after a delay in milliseconds. Returns an id you can pass to clearTimeout. A run is stopped after about 8 seconds, waiting or not.',
    'number',
    'setTimeout(() => ${expr}, ${ms})'
  ),
  m(
    'setInterval',
    '(callback: (...args: any[]) => void, ms?: number, ...args: any[]): number',
    'Run a function again and again, every so many milliseconds, until clearInterval is called with the returned id.',
    'number',
    'setInterval(() => ${expr}, ${ms})'
  ),
  m(
    'clearTimeout',
    '(id: number): void',
    'Cancel a timer started with setTimeout.',
    undefined,
    'clearTimeout(${id})'
  ),
  m(
    'clearInterval',
    '(id: number): void',
    'Stop a timer started with setInterval.',
    undefined,
    'clearInterval(${id})'
  ),
  m(
    'queueMicrotask',
    '(callback: () => void): void',
    'Run a function as soon as the current code has finished, before any timer.',
    undefined,
    'queueMicrotask(() => ${expr})'
  ),
  m(
    'Object',
    '(value?: any): object',
    'The base of all objects. Its helpers, such as Object.keys and Object.entries, are what you usually want.',
    'object',
    'Object(${value})'
  ),
  m(
    'Array',
    '(length?: number): any[]',
    'Make an array; [] is the usual way. Its helpers Array.isArray and Array.from are more often useful.',
    'array',
    'Array(${length})'
  ),
  m('String', '(value?: any): string', 'Convert any value to text.', 'string', 'String(${value})'),
  m(
    'Number',
    '(value?: any): number',
    'Convert a value to a number. Text that is not entirely a number gives NaN.',
    'number',
    'Number(${value})'
  ),
  m(
    'Boolean',
    '(value?: any): boolean',
    'Convert a value to true or false. 0, "", null, undefined and NaN give false; everything else gives true.',
    'boolean',
    'Boolean(${value})'
  ),
  m(
    'BigInt',
    '(value: number | string): bigint',
    'Make a whole number of any size, beyond what ordinary numbers can hold exactly. Also written with an n, as in 10n.',
    undefined,
    'BigInt(${value})'
  ),
  m(
    'Symbol',
    '(description?: string): symbol',
    'Make a unique value, mostly used as a property key that cannot clash with any other.',
    undefined,
    'Symbol(${description})'
  ),
  m(
    'Function',
    '(...args: string[]): Function',
    'The base of all functions. Rarely used directly; write a function or an arrow function instead.',
    'function',
    'Function(${body})'
  ),
  m(
    'Date',
    '(value?: number | string): Date',
    'Create with new: a moment in time. new Date() is now; new Date("2024-03-05") reads ISO text. For calendar dates, $date and $today are easier.',
    'date',
    'Date(${value})'
  ),
  m(
    'RegExp',
    '(pattern: string | RegExp, flags?: string): RegExp',
    'Make a regular expression from text, for when the pattern is built while the script runs. Otherwise write /pattern/flags.',
    'regexp',
    'RegExp(${pattern}, ${flags})'
  ),
  m(
    'Promise',
    '(executor: (resolve: (value: T) => void, reject: (reason: any) => void) => void): Promise<T>',
    'Create with new: a value that arrives later. Call resolve with the result or reject with an error.',
    'promise',
    'Promise((${resolve}, ${reject}) => ${expr})'
  ),
  m(
    'Map',
    '(entries?: Iterable<[K, V]>): Map<K, V>',
    'Create with new: a collection of key and value pairs where keys can be any value and keep the order they were added.',
    'map',
    'Map(${entries})'
  ),
  m(
    'Set',
    '(values?: Iterable<T>): Set<T>',
    'Create with new: a collection where each value appears only once. [...new Set(list)] removes duplicates from an array.',
    'set',
    'Set(${values})'
  ),
  m(
    'WeakMap',
    '(entries?: Iterable<[object, V]>): WeakMap<object, V>',
    'Create with new: like a Map with objects as keys, where an entry disappears once nothing else uses its key.',
    undefined,
    'WeakMap(${entries})'
  ),
  m(
    'WeakSet',
    '(values?: Iterable<object>): WeakSet<object>',
    'Create with new: like a Set of objects, where an object disappears from it once nothing else uses it.',
    undefined,
    'WeakSet(${values})'
  ),
  m(
    'WeakRef',
    '(target: object): WeakRef<object>',
    'Create with new: a reference to an object that does not keep it alive. deref() gives the object, or undefined once it is gone.',
    undefined,
    'WeakRef(${target})'
  ),
  m(
    'FinalizationRegistry',
    '(callback: (heldValue: any) => void): FinalizationRegistry',
    'Create with new: asks for a callback after a registered object has been cleaned up. Runs are short, so it rarely fires.',
    undefined,
    'FinalizationRegistry((${heldValue}) => ${expr})'
  ),
  m(
    'Proxy',
    '(target: object, handler: object): object',
    'Create with new: a wrapper around an object that can intercept reading, writing and other operations on it.',
    'object',
    'Proxy(${target}, ${handler})'
  ),
  m(
    'Iterator',
    '(): Iterator',
    'The base of all iterators. Iterator.from(list) wraps a list so you can chain map, filter, take and toArray lazily.',
    undefined
  ),
  errorClass(
    'Error',
    'A general error. Use "throw new Error(message)" to stop the script with a message.'
  ),
  errorClass(
    'TypeError',
    'The error for a value of the wrong kind, such as calling something that is not a function.'
  ),
  errorClass(
    'RangeError',
    'The error for a number outside the allowed range, such as an invalid array length.'
  ),
  errorClass('SyntaxError', 'The error for code or JSON text that cannot be read.'),
  errorClass('ReferenceError', 'The error for using a name that does not exist.'),
  errorClass('EvalError', 'A legacy error type that the language itself no longer throws.'),
  errorClass(
    'URIError',
    'The error thrown by decodeURIComponent and its relatives for malformed text.'
  ),
  m(
    'AggregateError',
    '(errors: Iterable<any>, message?: string): AggregateError',
    'One error that wraps several, kept in its errors property. Promise.any fails with it when every promise fails.',
    'object',
    'AggregateError(${errors}, ${message})'
  ),
  m(
    'ArrayBuffer',
    '(byteLength: number): ArrayBuffer',
    'Create with new: a block of raw bytes. Read and write it through a typed array or a DataView.',
    undefined,
    'ArrayBuffer(${byteLength})'
  ),
  m(
    'SharedArrayBuffer',
    '(byteLength: number): SharedArrayBuffer',
    'Create with new: a block of raw bytes of the shareable kind. A script runs alone here, so ArrayBuffer does the same job.',
    undefined,
    'SharedArrayBuffer(${byteLength})'
  ),
  m(
    'DataView',
    '(buffer: ArrayBuffer, byteOffset?: number, byteLength?: number): DataView',
    'Create with new: reads and writes numbers of different sizes at any byte position of an ArrayBuffer.',
    undefined,
    'DataView(${buffer})'
  ),
  typedArray('Int8Array', 'whole numbers from -128 to 127'),
  typedArray('Uint8Array', 'bytes: whole numbers from 0 to 255'),
  typedArray(
    'Uint8ClampedArray',
    'whole numbers from 0 to 255, where out-of-range values are clamped instead of wrapping'
  ),
  typedArray('Int16Array', 'whole numbers from -32768 to 32767'),
  typedArray('Uint16Array', 'whole numbers from 0 to 65535'),
  typedArray('Int32Array', 'whole numbers from about -2.1 billion to 2.1 billion'),
  typedArray('Uint32Array', 'whole numbers from 0 to about 4.3 billion'),
  typedArray('Float16Array', '16-bit decimal numbers (low precision)'),
  typedArray('Float32Array', '32-bit decimal numbers (about 7 significant digits)'),
  typedArray('Float64Array', '64-bit decimal numbers, the same precision as ordinary numbers'),
  typedArray('BigInt64Array', '64-bit signed whole numbers as bigint values'),
  typedArray('BigUint64Array', '64-bit unsigned whole numbers as bigint values')
]
