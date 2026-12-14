/** What a helper evaluates to. The editor's type inference reads this. */
export type HelperReturn =
  | 'date'
  | 'nativeDate'
  | 'table'
  | 'grouped'
  | 'rows'
  | 'strings'
  | 'shape'
  | 'cell'
  | 'json'
  | 'secrets'
  | 'number'
  | 'string'
  | 'boolean'

/**
 * What an argument names, by position. `columns` repeats for every later argument. A `column`
 * slot also takes a list of names or an object keyed by them.
 */
export type ArgRole =
  | 'column'
  | 'columns'
  | 'value'
  | 'direction'
  | 'on'
  | 'assign'
  | 'agg'
  | 'table'
  | 'unit'
  | 'format'
  | 'weekday'
  | 'csv'
  | 'json'
  | 'secret'
  | 'page'
  | 'any'

export type HelperDoc = {
  label: string
  kind: 'constant' | 'function' | 'class' | 'method' | 'property'
  /** The signature, `(a, b?) → result`, or the type of a value. Signature help reads it. */
  detail: string
  info: string
  snippet?: string
  args?: ArgRole[]
  returns?: HelperReturn
}

export const DATE_ROOTS = [
  '$today',
  '$yesterday',
  '$tomorrow',
  '$now',
  '$startOfWeek',
  '$endOfWeek',
  '$startOfMonth',
  '$endOfMonth',
  '$startOfYear',
  '$endOfYear',
  '$monday',
  '$tuesday',
  '$wednesday',
  '$thursday',
  '$friday',
  '$saturday',
  '$sunday',
  '$date',
  '$time',
  '$datetime',
  '$Date'
] as const

export const DATE_GLOBALS: HelperDoc[] = [
  {
    label: '$today',
    kind: 'constant',
    detail: '$Date',
    info: 'Today as a calendar date in the local timezone. Recalculated each time you read it.',
    returns: 'date'
  },
  {
    label: '$yesterday',
    kind: 'constant',
    detail: '$Date',
    info: 'Yesterday’s calendar date.',
    returns: 'date'
  },
  {
    label: '$tomorrow',
    kind: 'constant',
    detail: '$Date',
    info: 'Tomorrow’s calendar date.',
    returns: 'date'
  },
  {
    label: '$now',
    kind: 'constant',
    detail: '$Date (time)',
    info: 'The current local date and time, down to the second.',
    returns: 'date'
  },
  {
    label: '$startOfWeek',
    kind: 'constant',
    detail: '$Date',
    info: 'Monday of this week (ISO week).',
    returns: 'date'
  },
  {
    label: '$endOfWeek',
    kind: 'constant',
    detail: '$Date',
    info: 'Sunday of this week (ISO week).',
    returns: 'date'
  },
  {
    label: '$startOfMonth',
    kind: 'constant',
    detail: '$Date',
    info: 'The first day of this month.',
    returns: 'date'
  },
  {
    label: '$endOfMonth',
    kind: 'constant',
    detail: '$Date',
    info: 'The last day of this month.',
    returns: 'date'
  },
  {
    label: '$startOfYear',
    kind: 'constant',
    detail: '$Date',
    info: 'January 1 of this year.',
    returns: 'date'
  },
  {
    label: '$endOfYear',
    kind: 'constant',
    detail: '$Date',
    info: 'December 31 of this year.',
    returns: 'date'
  },
  {
    label: '$monday',
    kind: 'constant',
    detail: '$Date',
    info: 'This week’s Monday.',
    returns: 'date'
  },
  {
    label: '$tuesday',
    kind: 'constant',
    detail: '$Date',
    info: 'This week’s Tuesday.',
    returns: 'date'
  },
  {
    label: '$wednesday',
    kind: 'constant',
    detail: '$Date',
    info: 'This week’s Wednesday.',
    returns: 'date'
  },
  {
    label: '$thursday',
    kind: 'constant',
    detail: '$Date',
    info: 'This week’s Thursday.',
    returns: 'date'
  },
  {
    label: '$friday',
    kind: 'constant',
    detail: '$Date',
    info: 'This week’s Friday.',
    returns: 'date'
  },
  {
    label: '$saturday',
    kind: 'constant',
    detail: '$Date',
    info: 'This week’s Saturday.',
    returns: 'date'
  },
  {
    label: '$sunday',
    kind: 'constant',
    detail: '$Date',
    info: 'This week’s Sunday.',
    returns: 'date'
  },
  {
    label: '$date',
    kind: 'function',
    detail: '(…args) → $Date',
    info: 'Build a calendar date. $date(), $date("2026-08-18"), or $date(2026, 8, 18). Month is 1-based. Impossible dates like 2026-02-30 throw.',
    snippet: '$date(${args})',
    returns: 'date'
  },
  {
    label: '$time',
    kind: 'function',
    detail: '(…args) → $Date',
    info: 'Build a local date-time. $time(), $time("2026-08-18 15:04:05"), or $time(y, m, d, h, min, s).',
    snippet: '$time(${args})',
    returns: 'date'
  },
  {
    label: '$datetime',
    kind: 'function',
    detail: 'alias of $time',
    info: 'Same as $time — a local date-time.',
    snippet: '$datetime(${args})',
    returns: 'date'
  },
  {
    label: '$Date',
    kind: 'class',
    detail: 'class',
    info: 'The Paper date/time object. Use instanceof $Date, or prefer $date / $time / $today.'
  }
]

export const DATE_MEMBERS: HelperDoc[] = [
  {
    label: 'addDays',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Return a copy this many days later. Does not change the original.',
    snippet: 'addDays(${n})',
    returns: 'date'
  },
  {
    label: 'subDays',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Return a copy this many days earlier.',
    snippet: 'subDays(${n})',
    returns: 'date'
  },
  {
    label: 'addWeeks',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Return a copy this many weeks later.',
    snippet: 'addWeeks(${n})',
    returns: 'date'
  },
  {
    label: 'subWeeks',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Return a copy this many weeks earlier.',
    snippet: 'subWeeks(${n})',
    returns: 'date'
  },
  {
    label: 'addMonths',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Add months, clamping the day (Jan 31 + 1 month → Feb 28/29).',
    snippet: 'addMonths(${n})',
    returns: 'date'
  },
  {
    label: 'subMonths',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Subtract months, clamping the day if needed.',
    snippet: 'subMonths(${n})',
    returns: 'date'
  },
  {
    label: 'addYears',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Return a copy this many years later.',
    snippet: 'addYears(${n})',
    returns: 'date'
  },
  {
    label: 'subYears',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Return a copy this many years earlier.',
    snippet: 'subYears(${n})',
    returns: 'date'
  },
  {
    label: 'addHours',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Add hours of real elapsed time, so 24 hours across a DST change is still 24 hours. A calendar date is promoted to a date-time at midnight first.',
    snippet: 'addHours(${n})',
    returns: 'date'
  },
  {
    label: 'subHours',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Subtract hours. Promotes a date to a date-time.',
    snippet: 'subHours(${n})',
    returns: 'date'
  },
  {
    label: 'addMinutes',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Add minutes. Promotes a date to a date-time.',
    snippet: 'addMinutes(${n})',
    returns: 'date'
  },
  {
    label: 'subMinutes',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Subtract minutes. Promotes a date to a date-time.',
    snippet: 'subMinutes(${n})',
    returns: 'date'
  },
  {
    label: 'addSeconds',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Add seconds. Promotes a date to a date-time.',
    snippet: 'addSeconds(${n})',
    returns: 'date'
  },
  {
    label: 'subSeconds',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Subtract seconds. Promotes a date to a date-time.',
    snippet: 'subSeconds(${n})',
    returns: 'date'
  },
  {
    label: 'addMilliseconds',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Add milliseconds. Promotes a date to a date-time.',
    snippet: 'addMilliseconds(${n})',
    returns: 'date'
  },
  {
    label: 'subMilliseconds',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Subtract milliseconds. Promotes a date to a date-time.',
    snippet: 'subMilliseconds(${n})',
    returns: 'date'
  },
  {
    label: 'add',
    kind: 'method',
    detail: '(n, unit) → $Date',
    info: 'Add an amount of year, month, week, day, hour, minute, second, or millisecond. Plurals ("days") work; any other unit throws.',
    snippet: 'add(${n}, "${unit}")',
    args: ['any', 'unit'],
    returns: 'date'
  },
  {
    label: 'sub',
    kind: 'method',
    detail: '(n, unit) → $Date',
    info: 'Subtract an amount of a given unit.',
    snippet: 'sub(${n}, "${unit}")',
    args: ['any', 'unit'],
    returns: 'date'
  },
  {
    label: 'startOf',
    kind: 'method',
    detail: '(unit) → $Date',
    info: 'Snap to the start of a year, month, week, day, hour, minute, or second.',
    snippet: 'startOf("${unit}")',
    args: ['unit'],
    returns: 'date'
  },
  {
    label: 'endOf',
    kind: 'method',
    detail: '(unit) → $Date',
    info: 'Snap to the end of a year, month, week, day, hour, minute, or second.',
    snippet: 'endOf("${unit}")',
    args: ['unit'],
    returns: 'date'
  },
  {
    label: 'startOfDay',
    kind: 'method',
    detail: '() → $Date',
    info: 'Midnight on this calendar day.',
    snippet: 'startOfDay()',
    returns: 'date'
  },
  {
    label: 'endOfDay',
    kind: 'method',
    detail: '() → $Date',
    info: '23:59:59.999 on this calendar day.',
    snippet: 'endOfDay()',
    returns: 'date'
  },
  {
    label: 'startOfWeek',
    kind: 'method',
    detail: '() → $Date',
    info: 'Monday of this value’s week.',
    snippet: 'startOfWeek()',
    returns: 'date'
  },
  {
    label: 'endOfWeek',
    kind: 'method',
    detail: '() → $Date',
    info: 'Sunday of this value’s week.',
    snippet: 'endOfWeek()',
    returns: 'date'
  },
  {
    label: 'startOfMonth',
    kind: 'method',
    detail: '() → $Date',
    info: 'The first day of this value’s month.',
    snippet: 'startOfMonth()',
    returns: 'date'
  },
  {
    label: 'endOfMonth',
    kind: 'method',
    detail: '() → $Date',
    info: 'The last day of this value’s month.',
    snippet: 'endOfMonth()',
    returns: 'date'
  },
  {
    label: 'startOfYear',
    kind: 'method',
    detail: '() → $Date',
    info: 'January 1 of this value’s year.',
    snippet: 'startOfYear()',
    returns: 'date'
  },
  {
    label: 'endOfYear',
    kind: 'method',
    detail: '() → $Date',
    info: 'December 31 of this value’s year.',
    snippet: 'endOfYear()',
    returns: 'date'
  },
  {
    label: 'next',
    kind: 'method',
    detail: '(weekday) → $Date',
    info: 'The next occurrence of a weekday, never today. Accepts "friday" or an ISO 1–7 number.',
    snippet: 'next("${weekday}")',
    args: ['weekday'],
    returns: 'date'
  },
  {
    label: 'previous',
    kind: 'method',
    detail: '(weekday) → $Date',
    info: 'The previous occurrence of a weekday, never today.',
    snippet: 'previous("${weekday}")',
    args: ['weekday'],
    returns: 'date'
  },
  {
    label: 'at',
    kind: 'method',
    detail: '(h, m?, s?) → $Date',
    info: 'This calendar day at a local time. Promotes a date to a date-time.',
    snippet: 'at(${hour}, ${minute})',
    returns: 'date'
  },
  {
    label: 'toDate',
    kind: 'method',
    detail: '() → $Date',
    info: 'Drop the time and keep the calendar day.',
    snippet: 'toDate()',
    returns: 'date'
  },
  {
    label: 'toTime',
    kind: 'method',
    detail: '() → $Date',
    info: 'Treat this as a date-time (midnight if it was only a date).',
    snippet: 'toTime()',
    returns: 'date'
  },
  {
    label: 'toNative',
    kind: 'method',
    detail: '() → Date',
    info: 'A native JavaScript Date in the local timezone.',
    snippet: 'toNative()',
    returns: 'nativeDate'
  },
  {
    label: 'isSame',
    kind: 'method',
    detail: '(other, unit?) → boolean',
    info: 'True if both values match at the given unit (default day for dates).',
    snippet: 'isSame(${other})',
    args: ['any', 'unit'],
    returns: 'boolean'
  },
  {
    label: 'isBefore',
    kind: 'method',
    detail: '(other) → boolean',
    info: 'True if this instant is earlier than other.',
    snippet: 'isBefore(${other})',
    returns: 'boolean'
  },
  {
    label: 'isAfter',
    kind: 'method',
    detail: '(other) → boolean',
    info: 'True if this instant is later than other.',
    snippet: 'isAfter(${other})',
    returns: 'boolean'
  },
  {
    label: 'isSameOrBefore',
    kind: 'method',
    detail: '(other) → boolean',
    info: 'True if this is the same as or earlier than other.',
    snippet: 'isSameOrBefore(${other})',
    returns: 'boolean'
  },
  {
    label: 'isSameOrAfter',
    kind: 'method',
    detail: '(other) → boolean',
    info: 'True if this is the same as or later than other.',
    snippet: 'isSameOrAfter(${other})',
    returns: 'boolean'
  },
  {
    label: 'isToday',
    kind: 'method',
    detail: '() → boolean',
    info: 'True if this falls on the current local calendar day.',
    snippet: 'isToday()',
    returns: 'boolean'
  },
  {
    label: 'isYesterday',
    kind: 'method',
    detail: '() → boolean',
    info: 'True if this falls on yesterday.',
    snippet: 'isYesterday()',
    returns: 'boolean'
  },
  {
    label: 'isTomorrow',
    kind: 'method',
    detail: '() → boolean',
    info: 'True if this falls on tomorrow.',
    snippet: 'isTomorrow()',
    returns: 'boolean'
  },
  {
    label: 'diff',
    kind: 'method',
    detail: '(other, unit?) → number',
    info: 'Signed whole units from other to this, rounded toward zero. Default unit is day. Days and weeks count calendar days, so a DST change does not shift them.',
    snippet: 'diff(${other}, "${unit}")',
    args: ['any', 'unit'],
    returns: 'number'
  },
  {
    label: 'format',
    kind: 'method',
    detail: '(pattern?) → string',
    info: 'Format with tokens like YYYY, MMMM, dddd, HH, mm, ss, h, a. Put literal text in [brackets]: "MMMM D [at] h:mm a". Default is ISO-like.',
    snippet: 'format("${pattern}")',
    args: ['format'],
    returns: 'string'
  },
  {
    label: 'toISO',
    kind: 'method',
    detail: '() → string',
    info: 'ISO date (YYYY-MM-DD) or local ISO date-time.',
    snippet: 'toISO()',
    returns: 'string'
  },
  {
    label: 'toJSON',
    kind: 'method',
    detail: '() → string',
    info: 'Same as toISO(), used by JSON.stringify.',
    snippet: 'toJSON()',
    returns: 'string'
  },
  {
    label: 'toString',
    kind: 'method',
    detail: '() → string',
    info: 'Readable local date or date-time. This is what console.log prints.',
    snippet: 'toString()',
    returns: 'string'
  },
  {
    label: 'valueOf',
    kind: 'method',
    detail: '() → number',
    info: 'Unix timestamp in milliseconds. Lets you compare with < and >.',
    snippet: 'valueOf()',
    returns: 'number'
  },
  {
    label: 'kind',
    kind: 'property',
    detail: '"date" | "time"',
    info: 'Whether this is a calendar date or a date-time.',
    returns: 'string'
  },
  {
    label: 'year',
    kind: 'property',
    detail: 'number',
    info: 'Full year, e.g. 2026.',
    returns: 'number'
  },
  {
    label: 'month',
    kind: 'property',
    detail: 'number',
    info: 'Month from 1 to 12.',
    returns: 'number'
  },
  {
    label: 'day',
    kind: 'property',
    detail: 'number',
    info: 'Day of the month, 1–31.',
    returns: 'number'
  },
  {
    label: 'hour',
    kind: 'property',
    detail: 'number',
    info: 'Hour 0–23. Always 0 on a calendar date.',
    returns: 'number'
  },
  {
    label: 'minute',
    kind: 'property',
    detail: 'number',
    info: 'Minute 0–59. Always 0 on a calendar date.',
    returns: 'number'
  },
  {
    label: 'second',
    kind: 'property',
    detail: 'number',
    info: 'Second 0–59. Always 0 on a calendar date.',
    returns: 'number'
  },
  {
    label: 'millisecond',
    kind: 'property',
    detail: 'number',
    info: 'Millisecond 0–999. Always 0 on a calendar date.',
    returns: 'number'
  },
  {
    label: 'weekday',
    kind: 'property',
    detail: 'number',
    info: 'Day of week: 0 is Sunday, 6 is Saturday.',
    returns: 'number'
  },
  {
    label: 'weekdayName',
    kind: 'property',
    detail: 'string',
    info: 'Full English weekday name, e.g. "Tuesday".',
    returns: 'string'
  },
  {
    label: 'isoWeekday',
    kind: 'property',
    detail: 'number',
    info: 'ISO weekday: 1 is Monday, 7 is Sunday.',
    returns: 'number'
  },
  {
    label: 'isWeekend',
    kind: 'property',
    detail: 'boolean',
    info: 'True for Saturday and Sunday.',
    returns: 'boolean'
  },
  {
    label: 'isWeekday',
    kind: 'property',
    detail: 'boolean',
    info: 'True for Monday through Friday.',
    returns: 'boolean'
  }
]

export const SECRET_ROOTS = ['$secret', '$secrets'] as const

export const SECRET_GLOBALS: HelperDoc[] = [
  {
    label: '$secret',
    kind: 'function',
    detail: '(name) → string',
    info: 'Read a sealed secret from this space. Values are never stored in the page.',
    snippet: '$secret("${name}")',
    args: ['secret'],
    returns: 'string'
  },
  {
    label: '$secrets',
    kind: 'constant',
    detail: 'Record<string, string>',
    info: 'This space’s secrets as properties, e.g. $secrets.API_KEY. Logging the object only prints names.',
    returns: 'secrets'
  }
]

export const JSON_ROOTS = ['$json'] as const

export const JSON_GLOBALS: HelperDoc[] = [
  {
    label: '$json',
    kind: 'function',
    detail: '(name) → unknown',
    info: 'Load a JSON page. Same value as importing that page. Prefers a file in the same folder.',
    snippet: '$json("${name}")',
    args: ['json'],
    returns: 'json'
  }
]

export const TABLE_ROOTS = ['$csv', '$Table'] as const

export const CSV_GLOBALS: HelperDoc[] = [
  {
    label: '$csv',
    kind: 'function',
    detail: '(name) → $Table',
    info: 'Load a CSV page as a table of objects. Numbers and true/false are coerced; IDs like 02134 stay text. Prefers a file in the same folder. Same as import name from "name".',
    snippet: '$csv("${name}")',
    args: ['csv'],
    returns: 'table'
  },
  {
    label: '$Table',
    kind: 'class',
    detail: 'class',
    info: 'Row objects with pandas-style helpers. Iterable and indexable (table[0]) but not an Array: use .rows or [...table] for .map and friends. import orders from "orders" returns a $Table.'
  }
]

export const TABLE_MEMBERS: HelperDoc[] = [
  {
    label: 'head',
    kind: 'method',
    detail: '(n=5) → $Table',
    info: 'First n rows.',
    snippet: 'head(${n})',
    returns: 'table'
  },
  {
    label: 'tail',
    kind: 'method',
    detail: '(n=5) → $Table',
    info: 'Last n rows.',
    snippet: 'tail(${n})',
    returns: 'table'
  },
  {
    label: 'select',
    kind: 'method',
    detail: '(...cols) → $Table',
    info: 'Keep only these columns.',
    snippet: 'select("${col}")',
    args: ['columns'],
    returns: 'table'
  },
  {
    label: 'drop',
    kind: 'method',
    detail: '(...cols) → $Table',
    info: 'Remove these columns.',
    snippet: 'drop("${col}")',
    args: ['columns'],
    returns: 'table'
  },
  {
    label: 'rename',
    kind: 'method',
    detail: '(map) → $Table',
    info: 'Rename columns with { oldName: "newName" }.',
    snippet: 'rename({ ${old}: "${new}" })',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'where',
    kind: 'method',
    detail: '(col | match | test, value?) → $Table',
    info: 'Filter rows. where("region", "East"), where({ status: "paid" }), or where(row => ...).',
    snippet: 'where("${col}", ${value})',
    args: ['column', 'value'],
    returns: 'table'
  },
  {
    label: 'sort',
    kind: 'method',
    detail: '(col, dir?) → $Table',
    info: 'Sort by a column. Direction is "asc" or "desc". Numbers and dates sort by value, text case-insensitively; empty cells go last.',
    snippet: 'sort("${col}")',
    args: ['column', 'direction'],
    returns: 'table'
  },
  {
    label: 'unique',
    kind: 'method',
    detail: '(...cols?) → $Table',
    info: 'Drop duplicate rows. With columns, keep one row per distinct combination and only those columns: unique("customer").',
    snippet: 'unique("${col}")',
    args: ['columns'],
    returns: 'table'
  },
  {
    label: 'assign',
    kind: 'method',
    detail: '(cols) → $Table',
    info: 'Add or replace columns. Values can be constants or (row) => value.',
    snippet: 'assign({ ${col}: (row) => ${expr} })',
    args: ['assign'],
    returns: 'table'
  },
  {
    label: 'fill',
    kind: 'method',
    detail: '(col, value) → $Table',
    info: 'Replace empty or null cells.',
    snippet: 'fill("${col}", ${value})',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'dropNull',
    kind: 'method',
    detail: '(...cols?) → $Table',
    info: 'Drop rows with empty values in the given columns (or any column).',
    snippet: 'dropNull()',
    args: ['columns'],
    returns: 'table'
  },
  {
    label: 'sample',
    kind: 'method',
    detail: '(n) → $Table',
    info: 'Random sample of n rows.',
    snippet: 'sample(${n})',
    returns: 'table'
  },
  {
    label: 'groupBy',
    kind: 'method',
    detail: '(...cols) → $Grouped',
    info: 'Group rows. Chain .agg({ sales: "sum" }), .count(), .sum("qty"), or .mean("price").',
    snippet: 'groupBy("${col}")',
    args: ['columns'],
    returns: 'grouped'
  },
  {
    label: 'sum',
    kind: 'method',
    detail: '(col) → number',
    info: 'Sum a numeric column. Non-numeric cells are skipped.',
    snippet: 'sum("${col}")',
    args: ['column'],
    returns: 'number'
  },
  {
    label: 'mean',
    kind: 'method',
    detail: '(col) → number',
    info: 'Average of a numeric column.',
    snippet: 'mean("${col}")',
    args: ['column'],
    returns: 'number'
  },
  {
    label: 'min',
    kind: 'method',
    detail: '(col) → value',
    info: 'Smallest value in a column.',
    snippet: 'min("${col}")',
    args: ['column'],
    returns: 'cell'
  },
  {
    label: 'max',
    kind: 'method',
    detail: '(col) → value',
    info: 'Largest value in a column.',
    snippet: 'max("${col}")',
    args: ['column'],
    returns: 'cell'
  },
  {
    label: 'median',
    kind: 'method',
    detail: '(col) → number',
    info: 'Median of a numeric column.',
    snippet: 'median("${col}")',
    args: ['column'],
    returns: 'number'
  },
  {
    label: 'count',
    kind: 'method',
    detail: '() → number',
    info: 'Number of rows. Same as .length.',
    snippet: 'count()',
    returns: 'number'
  },
  {
    label: 'innerJoin',
    kind: 'method',
    detail: '(other, on) → $Table',
    info: 'Inner join. on is a shared column name or { left, right }.',
    snippet: 'innerJoin(${other}, "${on}")',
    args: ['table', 'on'],
    returns: 'table'
  },
  {
    label: 'leftJoin',
    kind: 'method',
    detail: '(other, on) → $Table',
    info: 'Left join. Keeps every row from this table.',
    snippet: 'leftJoin(${other}, "${on}")',
    args: ['table', 'on'],
    returns: 'table'
  },
  {
    label: 'concat',
    kind: 'method',
    detail: '(other) → $Table',
    info: 'Stack another table (or array of rows) underneath.',
    snippet: 'concat(${other})',
    args: ['table'],
    returns: 'table'
  },
  {
    label: 'toObjects',
    kind: 'method',
    detail: '() → object[]',
    info: 'Plain array of row objects.',
    snippet: 'toObjects()',
    returns: 'rows'
  },
  {
    label: 'toCsv',
    kind: 'method',
    detail: '() → string',
    info: 'Serialize back to CSV text.',
    snippet: 'toCsv()',
    returns: 'string'
  },
  {
    label: 'rows',
    kind: 'property',
    detail: 'object[]',
    info: 'The row objects as a real Array, for .map, .filter, and the rest.',
    returns: 'rows'
  },
  {
    label: 'columns',
    kind: 'property',
    detail: 'string[]',
    info: 'Column names in header order, then any keys only rows have.',
    returns: 'strings'
  },
  {
    label: 'shape',
    kind: 'property',
    detail: '[rows, cols]',
    info: 'Row count and column count.',
    returns: 'shape'
  },
  {
    label: 'length',
    kind: 'property',
    detail: 'number',
    info: 'Number of rows.',
    returns: 'number'
  }
]

export const TABLE_STATICS: HelperDoc[] = [
  {
    label: 'fromCsv',
    kind: 'method',
    detail: '(text) → $Table',
    info: 'Parse CSV text into a table, with the same coercion as a CSV page.',
    snippet: 'fromCsv(${text})',
    returns: 'table'
  },
  {
    label: 'fromRows',
    kind: 'method',
    detail: '(rows) → $Table',
    info: 'A table from an array (or any iterable) of row objects.',
    snippet: 'fromRows(${rows})',
    returns: 'table'
  }
]

export const GROUPED_MEMBERS: HelperDoc[] = [
  {
    label: 'agg',
    kind: 'method',
    detail: '(spec) → $Table',
    info: 'One row per group. Each key is a column and its value is how to combine it: "sum", "mean", "min", "max", "count", "first", "last", "median", or (rows) => value.',
    snippet: 'agg({ ${col}: "${sum}" })',
    args: ['agg'],
    returns: 'table'
  },
  {
    label: 'count',
    kind: 'method',
    detail: '() → $Table',
    info: 'One row per group with a count column.',
    snippet: 'count()',
    returns: 'table'
  },
  {
    label: 'sum',
    kind: 'method',
    detail: '(col) → $Table',
    info: 'One row per group with this column summed.',
    snippet: 'sum("${col}")',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'mean',
    kind: 'method',
    detail: '(col) → $Table',
    info: 'One row per group with this column averaged.',
    snippet: 'mean("${col}")',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'keys',
    kind: 'property',
    detail: 'string[]',
    info: 'The columns the rows were grouped by.',
    returns: 'strings'
  },
  {
    label: 'groups',
    kind: 'property',
    detail: 'object[][]',
    info: 'The rows of each group, in first-seen order.'
  }
]

/** A word a string argument accepts, with what it means. */
export type WordDoc = { label: string; info: string }

export const DATE_UNITS: WordDoc[] = [
  { label: 'year', info: 'Calendar years.' },
  { label: 'month', info: 'Calendar months.' },
  { label: 'week', info: 'Weeks, Monday first.' },
  { label: 'day', info: 'Calendar days.' },
  { label: 'hour', info: 'Hours of elapsed time.' },
  { label: 'minute', info: 'Minutes of elapsed time.' },
  { label: 'second', info: 'Seconds of elapsed time.' },
  { label: 'millisecond', info: 'Milliseconds of elapsed time.' }
]

export const WEEKDAY_NAMES: WordDoc[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday'
].map((label) => ({
  label,
  info: 'A weekday. Short names like "fri" and ISO numbers 1–7 work too.'
}))

export const FORMAT_TOKENS: WordDoc[] = [
  { label: 'YYYY', info: 'Four-digit year: 2026.' },
  { label: 'YY', info: 'Two-digit year: 26.' },
  { label: 'MMMM', info: 'Month name: August.' },
  { label: 'MMM', info: 'Short month name: Aug.' },
  { label: 'MM', info: 'Month, two digits: 08.' },
  { label: 'M', info: 'Month: 8.' },
  { label: 'DD', info: 'Day of the month, two digits: 05.' },
  { label: 'D', info: 'Day of the month: 5.' },
  { label: 'dddd', info: 'Weekday name: Tuesday.' },
  { label: 'ddd', info: 'Short weekday name: Tue.' },
  { label: 'HH', info: 'Hour 00–23.' },
  { label: 'H', info: 'Hour 0–23.' },
  { label: 'hh', info: 'Hour 01–12.' },
  { label: 'h', info: 'Hour 1–12.' },
  { label: 'mm', info: 'Minute, two digits.' },
  { label: 'm', info: 'Minute.' },
  { label: 'ss', info: 'Second, two digits.' },
  { label: 's', info: 'Second.' },
  { label: 'SSS', info: 'Millisecond, three digits.' },
  { label: 'A', info: 'AM or PM.' },
  { label: 'a', info: 'am or pm.' }
]

/** Whole patterns offered in an empty `.format("")`. */
export const FORMAT_PATTERNS: WordDoc[] = [
  { label: 'YYYY-MM-DD', info: 'ISO date: 2026-08-18.' },
  { label: 'YYYY-MM-DD HH:mm', info: 'Date and 24-hour time.' },
  { label: 'MMMM D, YYYY', info: 'August 18, 2026.' },
  { label: 'MMM D', info: 'Aug 18.' },
  { label: 'dddd, MMMM D', info: 'Tuesday, August 18.' },
  { label: 'h:mm a', info: '3:04 pm.' },
  { label: 'HH:mm:ss', info: '15:04:05.' }
]

export const AGG_NAMES: WordDoc[] = [
  { label: 'sum', info: 'Total of the numeric cells.' },
  { label: 'mean', info: 'Average of the numeric cells.' },
  { label: 'min', info: 'Smallest value.' },
  { label: 'max', info: 'Largest value.' },
  { label: 'count', info: 'Number of rows in the group.' },
  { label: 'first', info: 'The value in the group’s first row.' },
  { label: 'last', info: 'The value in the group’s last row.' },
  { label: 'median', info: 'Median of the numeric cells.' }
]

export const SORT_DIRECTIONS: WordDoc[] = [
  { label: 'asc', info: 'Smallest first.' },
  { label: 'desc', info: 'Largest first.' }
]
