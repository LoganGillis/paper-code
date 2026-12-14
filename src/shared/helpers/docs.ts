/** What a helper evaluates to. The editor's type inference reads this. */
export type HelperReturn =
  | 'date'
  | 'nativeDate'
  | 'table'
  | 'grouped'
  | 'rows'
  | 'row'
  | 'list'
  | 'tables'
  | 'object'
  | 'dates'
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
  | 'how'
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
  },
  {
    label: 'quarter',
    kind: 'property',
    detail: 'number',
    info: 'The quarter, 1 to 4.',
    returns: 'number'
  },
  {
    label: 'isoWeek',
    kind: 'property',
    detail: 'number',
    info: 'The ISO week number, 1 to 53. Week 1 holds the year’s first Thursday.',
    returns: 'number'
  },
  {
    label: 'isoWeekYear',
    kind: 'property',
    detail: 'number',
    info: 'The year the ISO week belongs to; differs from year around New Year.',
    returns: 'number'
  },
  {
    label: 'dayOfYear',
    kind: 'property',
    detail: 'number',
    info: '1 for January 1.',
    returns: 'number'
  },
  {
    label: 'daysInMonth',
    kind: 'property',
    detail: 'number',
    info: 'Days in this date’s month: 28 to 31.',
    returns: 'number'
  },
  {
    label: 'startOfQuarter',
    kind: 'method',
    detail: '() → $Date',
    info: 'The first day of this quarter.',
    snippet: 'startOfQuarter()',
    returns: 'date'
  },
  {
    label: 'endOfQuarter',
    kind: 'method',
    detail: '() → $Date',
    info: 'The last day of this quarter.',
    snippet: 'endOfQuarter()',
    returns: 'date'
  },
  {
    label: 'addBusinessDays',
    kind: 'method',
    detail: '(n) → $Date',
    info: 'Move by weekdays, skipping Saturdays and Sundays. Negative goes back.',
    snippet: 'addBusinessDays(${n})',
    returns: 'date'
  },
  {
    label: 'businessDiff',
    kind: 'method',
    detail: '(other) → number',
    info: 'Weekdays from other to this: Monday to Friday of one week is 4.',
    snippet: 'businessDiff(${other})',
    returns: 'number'
  },
  {
    label: 'relativeTo',
    kind: 'method',
    detail: '(other) → string',
    info: 'How far this is from other, in words: "in 3 days", "2 hours ago", "yesterday".',
    snippet: 'relativeTo(${other})',
    returns: 'string'
  },
  {
    label: 'fromNow',
    kind: 'method',
    detail: '() → string',
    info: 'How far this is from now, in words: "in 3 days", "5 minutes ago".',
    snippet: 'fromNow()',
    returns: 'string'
  }
]

/** Methods on `$date`. */
export const DATE_STATICS: HelperDoc[] = [
  {
    label: 'parse',
    kind: 'method',
    detail: '(text, format?) → $Date',
    info: 'Read text in a format: $date.parse("02/03/2026", "DD/MM/YYYY"). Same tokens as format. Without a format, ISO text.',
    snippet: 'parse("${text}", "${format}")',
    args: ['any', 'format'],
    returns: 'date'
  },
  {
    label: 'range',
    kind: 'method',
    detail: '(start, end, step=1, unit="day") → $Date[]',
    info: 'Every date from start to end, both included: $date.range($startOfMonth, $endOfMonth).',
    snippet: 'range(${start}, ${end})',
    args: ['any', 'any', 'any', 'unit'],
    returns: 'dates'
  }
]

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

/** Globals whose methods are listed after a dot: `$csv.save`, `$fmt.money`, `$Table.from`. */
export function helperStatics(name: string): HelperDoc[] | null {
  switch (name) {
    case '$csv':
      return CSV_STATICS
    case '$json':
      return JSON_STATICS
    case '$date':
      return DATE_STATICS
    case '$fmt':
      return FORMAT_MEMBERS
    case '$Table':
      return TABLE_STATICS
    default:
      return null
  }
}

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

/** Methods on `$csv`. */
export const CSV_STATICS: HelperDoc[] = [
  {
    label: 'save',
    kind: 'method',
    detail: '(name, data) → $Table',
    info: 'Save a CSV page next to this script after the run: a $Table, a list of objects, table-shaped JSON, or CSV text. A page of the same name here is replaced (its old text is kept in history). Returns what was saved.',
    snippet: 'save("${name}", ${data})',
    returns: 'table'
  },
  {
    label: 'parse',
    kind: 'method',
    detail: '(text) → $Table',
    info: 'CSV text as a table, read like a CSV page.',
    snippet: 'parse(${text})',
    returns: 'table'
  },
  {
    label: 'stringify',
    kind: 'method',
    detail: '(data) → string',
    info: 'CSV text for a table, a list of objects, or table-shaped JSON.',
    snippet: 'stringify(${data})',
    returns: 'string'
  }
]

/** Methods on `$json`. */
export const JSON_STATICS: HelperDoc[] = [
  {
    label: 'save',
    kind: 'method',
    detail: '(name, value) → value',
    info: 'Save a JSON page next to this script after the run. Tables are written as their rows. A page of the same name here is replaced (its old text is kept in history).',
    snippet: 'save("${name}", ${value})',
    returns: 'json'
  },
  {
    label: 'parse',
    kind: 'method',
    detail: '(text) → value',
    info: 'JSON text as a value. Forgiving: comments, trailing commas, and single quotes are fine. Errors give the line and column.',
    snippet: 'parse(${text})',
    returns: 'json'
  },
  {
    label: 'stringify',
    kind: 'method',
    detail: '(value, indent=2) → string',
    info: 'A value as JSON text. Tables become their rows, dates ISO text.',
    snippet: 'stringify(${value})',
    returns: 'string'
  },
  {
    label: 'toTable',
    kind: 'method',
    detail: '(value) → $Table',
    info: 'A parsed JSON value as a table: a list of objects, a list of lists, or an object holding a list.',
    snippet: 'toTable(${value})',
    returns: 'table'
  },
  {
    label: 'get',
    kind: 'method',
    detail: '(value, path, fallback?) → value',
    info: 'Read by path: get(config, "user.address.city") or "items[0].name". Missing steps give the fallback.',
    snippet: 'get(${value}, "${path}")',
    returns: 'json'
  },
  {
    label: 'set',
    kind: 'method',
    detail: '(value, path, next) → value',
    info: 'A copy with the value at a path set; missing steps are created.',
    snippet: 'set(${value}, "${path}", ${next})',
    returns: 'json'
  },
  {
    label: 'pick',
    kind: 'method',
    detail: '(object, ...keys) → object',
    info: 'A copy with only these keys.',
    snippet: 'pick(${object}, "${key}")',
    returns: 'object'
  },
  {
    label: 'omit',
    kind: 'method',
    detail: '(object, ...keys) → object',
    info: 'A copy without these keys.',
    snippet: 'omit(${object}, "${key}")',
    returns: 'object'
  },
  {
    label: 'merge',
    kind: 'method',
    detail: '(...objects) → object',
    info: 'Objects merged deeply, later ones winning. Lists are replaced, not merged.',
    snippet: 'merge(${a}, ${b})',
    returns: 'json'
  },
  {
    label: 'clone',
    kind: 'method',
    detail: '(value) → value',
    info: 'A deep copy of plain data.',
    snippet: 'clone(${value})',
    returns: 'json'
  },
  {
    label: 'equal',
    kind: 'method',
    detail: '(a, b) → boolean',
    info: 'True when two values hold the same data; key order does not matter.',
    snippet: 'equal(${a}, ${b})',
    returns: 'boolean'
  },
  {
    label: 'diff',
    kind: 'method',
    detail: '(a, b) → change[]',
    info: 'Every difference from a to b: { path, change, from, to }, change being added, removed, or changed.',
    snippet: 'diff(${a}, ${b})',
    returns: 'rows'
  },
  {
    label: 'flatten',
    kind: 'method',
    detail: '(value) → object',
    info: 'Nested objects and lists as one level of "a.b" and "a[0]" keys.',
    snippet: 'flatten(${value})',
    returns: 'object'
  },
  {
    label: 'unflatten',
    kind: 'method',
    detail: '(object) → value',
    info: 'The opposite of flatten: "a.b" keys become nested objects.',
    snippet: 'unflatten(${object})',
    returns: 'json'
  },
  {
    label: 'sortKeys',
    kind: 'method',
    detail: '(value) → value',
    info: 'A copy with every object’s keys in A to Z order, at every depth.',
    snippet: 'sortKeys(${value})',
    returns: 'json'
  },
  {
    label: 'paths',
    kind: 'method',
    detail: '(value) → string[]',
    info: 'The path of every leaf value, like "items[0].name".',
    snippet: 'paths(${value})',
    returns: 'strings'
  }
]

export const FORMAT_GLOBALS: HelperDoc[] = [
  {
    label: '$fmt',
    kind: 'constant',
    detail: 'formatting',
    info: 'Number and text formatting: $fmt.number(1234.5) → "1,234.5", $fmt.money, $fmt.percent, $fmt.bytes, $fmt.duration, $fmt.plural, and more.'
  }
]

/** Methods on `$fmt`: formatting without Intl. */
export const FORMAT_MEMBERS: HelperDoc[] = [
  {
    label: 'number',
    kind: 'method',
    detail: '(n, decimals?, separator=",") → string',
    info: '1234567.891 → "1,234,567.89". With decimals, always that many.',
    snippet: 'number(${n})',
    returns: 'string'
  },
  {
    label: 'money',
    kind: 'method',
    detail: '(n, symbol="$", decimals=2) → string',
    info: '1234.5 → "$1,234.50"; money(-3, "€") → "-€3.00".',
    snippet: 'money(${n})',
    returns: 'string'
  },
  {
    label: 'percent',
    kind: 'method',
    detail: '(n, decimals=0) → string',
    info: '0.125 → "13%"; percent(0.125, 1) → "12.5%".',
    snippet: 'percent(${n})',
    returns: 'string'
  },
  {
    label: 'compact',
    kind: 'method',
    detail: '(n, decimals=1) → string',
    info: '1520 → "1.5K", 2300000 → "2.3M".',
    snippet: 'compact(${n})',
    returns: 'string'
  },
  {
    label: 'bytes',
    kind: 'method',
    detail: '(n, decimals=1) → string',
    info: '1536 → "1.5 KB" (1 KB is 1,024 bytes).',
    snippet: 'bytes(${n})',
    returns: 'string'
  },
  {
    label: 'duration',
    kind: 'method',
    detail: '(ms) → string',
    info: 'Milliseconds in words: "450ms", "3.2s", "1h 5m", "2d 3h".',
    snippet: 'duration(${ms})',
    returns: 'string'
  },
  {
    label: 'round',
    kind: 'method',
    detail: '(n, decimals=0) → number',
    info: 'Round half away from zero without float slips: round(1.005, 2) → 1.01.',
    snippet: 'round(${n}, ${decimals})',
    returns: 'number'
  },
  {
    label: 'plural',
    kind: 'method',
    detail: '(count, word, plural?) → string',
    info: 'plural(3, "order") → "3 orders"; plural(2, "person", "people") → "2 people".',
    snippet: 'plural(${count}, "${word}")',
    returns: 'string'
  },
  {
    label: 'ordinal',
    kind: 'method',
    detail: '(n) → string',
    info: '1 → "1st", 22 → "22nd", 113 → "113th".',
    snippet: 'ordinal(${n})',
    returns: 'string'
  },
  {
    label: 'pad',
    kind: 'method',
    detail: '(value, width, fill=" ") → string',
    info: 'Pad on the left: pad(7, 3, "0") → "007".',
    snippet: 'pad(${value}, ${width}, "${fill}")',
    returns: 'string'
  },
  {
    label: 'truncate',
    kind: 'method',
    detail: '(text, length=40, end="…") → string',
    info: 'Shorten text to length characters, ending in "…".',
    snippet: 'truncate(${text}, ${length})',
    returns: 'string'
  },
  {
    label: 'list',
    kind: 'method',
    detail: '(items, word="and") → string',
    info: '["a", "b", "c"] → "a, b and c".',
    snippet: 'list(${items})',
    returns: 'string'
  },
  {
    label: 'slug',
    kind: 'method',
    detail: '(text) → string',
    info: '"Hello, World!" → "hello-world", for names and keys.',
    snippet: 'slug(${text})',
    returns: 'string'
  },
  {
    label: 'title',
    kind: 'method',
    detail: '(text) → string',
    info: '"big red dog" → "Big Red Dog".',
    snippet: 'title(${text})',
    returns: 'string'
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
  },
  {
    label: 'slice',
    kind: 'method',
    detail: '(start, end?) → $Table',
    info: 'Rows from start up to (not including) end, like Array slice.',
    snippet: 'slice(${start}, ${end})',
    returns: 'table'
  },
  {
    label: 'skip',
    kind: 'method',
    detail: '(n=1) → $Table',
    info: 'Every row after the first n.',
    snippet: 'skip(${n})',
    returns: 'table'
  },
  {
    label: 'first',
    kind: 'method',
    detail: '() → row',
    info: 'The first row, or undefined for an empty table.',
    snippet: 'first()',
    returns: 'row'
  },
  {
    label: 'last',
    kind: 'method',
    detail: '() → row',
    info: 'The last row, or undefined for an empty table.',
    snippet: 'last()',
    returns: 'row'
  },
  {
    label: 'find',
    kind: 'method',
    detail: '(col | match | test, value?) → row',
    info: 'The first row that passes, like where: find("sku", "SKU-TEA"), find({ region: "East" }), or find(row => …). Undefined when none does.',
    snippet: 'find("${col}", ${value})',
    args: ['column', 'value'],
    returns: 'row'
  },
  {
    label: 'some',
    kind: 'method',
    detail: '(col | match | test, value?) → boolean',
    info: 'True when any row passes: some("status", "refunded").',
    snippet: 'some("${col}", ${value})',
    args: ['column', 'value'],
    returns: 'boolean'
  },
  {
    label: 'every',
    kind: 'method',
    detail: '(col | match | test, value?) → boolean',
    info: 'True when every row passes: every(row => row.qty > 0).',
    snippet: 'every((row) => ${test})',
    args: ['column', 'value'],
    returns: 'boolean'
  },
  {
    label: 'map',
    kind: 'method',
    detail: '(fn) → any[]',
    info: 'One value per row: map(row => row.qty * 2). Returns a plain Array.',
    snippet: 'map((row) => ${value})',
    returns: 'list'
  },
  {
    label: 'reduce',
    kind: 'method',
    detail: '(fn, start) → any',
    info: 'Fold the rows into one value: reduce((total, row) => total + row.qty, 0).',
    snippet: 'reduce((total, row) => ${total}, ${start})'
  },
  {
    label: 'partition',
    kind: 'method',
    detail: '(col | match | test, value?) → [$Table, $Table]',
    info: 'Split into [rows that pass, rows that do not]: const [paid, rest] = orders.partition("status", "paid").',
    snippet: 'partition("${col}", ${value})',
    args: ['column', 'value'],
    returns: 'tables'
  },
  {
    label: 'chunk',
    kind: 'method',
    detail: '(size) → $Table[]',
    info: 'Tables of size rows each; the last may be shorter.',
    snippet: 'chunk(${size})',
    returns: 'tables'
  },
  {
    label: 'top',
    kind: 'method',
    detail: '(col, n=5) → $Table',
    info: 'The n rows with the largest values in a column.',
    snippet: 'top("${col}", ${n})',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'bottom',
    kind: 'method',
    detail: '(col, n=5) → $Table',
    info: 'The n rows with the smallest values in a column.',
    snippet: 'bottom("${col}", ${n})',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'rank',
    kind: 'method',
    detail: '(col, dir="desc", into="rank") → $Table',
    info: 'Add a rank column: 1 is the largest (or smallest with "asc"), ties share a rank. Rows keep their order.',
    snippet: 'rank("${col}")',
    args: ['column', 'direction', 'any'],
    returns: 'table'
  },
  {
    label: 'cumsum',
    kind: 'method',
    detail: '(col, into?) → $Table',
    info: 'Add a running total of a column, named col_total unless you name it.',
    snippet: 'cumsum("${col}")',
    args: ['column', 'any'],
    returns: 'table'
  },
  {
    label: 'fillDown',
    kind: 'method',
    detail: '(...cols?) → $Table',
    info: 'Fill blank cells with the last value above them, in these columns or all.',
    snippet: 'fillDown("${col}")',
    args: ['columns'],
    returns: 'table'
  },
  {
    label: 'pluck',
    kind: 'method',
    detail: '(col) → any[]',
    info: 'One column’s cells as a plain Array.',
    snippet: 'pluck("${col}")',
    args: ['column'],
    returns: 'list'
  },
  {
    label: 'distinct',
    kind: 'method',
    detail: '(col) → any[]',
    info: 'A column’s distinct values, blanks left out, in first-seen order.',
    snippet: 'distinct("${col}")',
    args: ['column'],
    returns: 'list'
  },
  {
    label: 'countBy',
    kind: 'method',
    detail: '(col) → $Table',
    info: 'How many rows hold each value of a column, most common first. Columns: col, count.',
    snippet: 'countBy("${col}")',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'describe',
    kind: 'method',
    detail: '() → $Table',
    info: 'Summary of every number column: count, mean, std, min, q1, median, q3, max.',
    snippet: 'describe()',
    returns: 'table'
  },
  {
    label: 'std',
    kind: 'method',
    detail: '(col) → number',
    info: 'Standard deviation (sample) of a number column; null with fewer than two numbers.',
    snippet: 'std("${col}")',
    args: ['column'],
    returns: 'number'
  },
  {
    label: 'variance',
    kind: 'method',
    detail: '(col) → number',
    info: 'Variance (sample) of a number column.',
    snippet: 'variance("${col}")',
    args: ['column'],
    returns: 'number'
  },
  {
    label: 'mode',
    kind: 'method',
    detail: '(col) → value',
    info: 'The most common value in a column.',
    snippet: 'mode("${col}")',
    args: ['column'],
    returns: 'cell'
  },
  {
    label: 'quantile',
    kind: 'method',
    detail: '(col, q) → number',
    info: 'The value below which a share q (0 to 1) of the numbers fall: quantile("qty", 0.9).',
    snippet: 'quantile("${col}", ${q})',
    args: ['column'],
    returns: 'number'
  },
  {
    label: 'bins',
    kind: 'method',
    detail: '(col, width?) → $Table',
    info: 'A histogram: how many numbers fall in each range. Columns: from, to, count. Ten even ranges unless you give a width.',
    snippet: 'bins("${col}")',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'pivot',
    kind: 'method',
    detail: '(rows, cols, values, how="sum") → $Table',
    info: 'Summary table: one row per value of rows, one column per value of cols, each cell values combined with how. pivot("region", "status", "qty").',
    snippet: 'pivot("${rows}", "${cols}", "${values}")',
    args: ['column', 'column', 'column', 'how'],
    returns: 'table'
  },
  {
    label: 'melt',
    kind: 'method',
    detail: '(keep, name="column", value="value") → $Table',
    info: 'Wide to long: keep these columns and turn every other column into name / value rows.',
    snippet: 'melt("${keep}")',
    args: ['column', 'any', 'any'],
    returns: 'table'
  },
  {
    label: 'transpose',
    kind: 'method',
    detail: '(col?) → $Table',
    info: 'Columns become rows. With a column, its values name the new columns.',
    snippet: 'transpose("${col}")',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'explode',
    kind: 'method',
    detail: '(col, separator?) → $Table',
    info: 'One row per item of a list cell, or per part of text split by separator: explode("tags", ",").',
    snippet: 'explode("${col}", "${separator}")',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'split',
    kind: 'method',
    detail: '(col, separator, into?) → $Table',
    info: 'Split text in a column into new columns: split("name", " ", ["first", "last"]). The last one gets the rest.',
    snippet: 'split("${col}", "${separator}", ["${first}", "${second}"])',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'combine',
    kind: 'method',
    detail: '(cols, into, separator=" ") → $Table',
    info: 'Join columns into a new one, skipping blanks: combine(["first", "last"], "name").',
    snippet: 'combine(["${a}", "${b}"], "${into}")',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'reorder',
    kind: 'method',
    detail: '(...cols) → $Table',
    info: 'Move these columns to the front, in this order; the rest follow.',
    snippet: 'reorder("${col}")',
    args: ['columns'],
    returns: 'table'
  },
  {
    label: 'cast',
    kind: 'method',
    detail: '(types) → $Table',
    info: 'Convert columns: cast({ qty: "number", day: "date", paid: "boolean" }). Types: number, integer, string, boolean, date, or "date DD/MM/YYYY". A cell that cannot convert becomes blank.',
    snippet: 'cast({ ${col}: "${type}" })',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'trim',
    kind: 'method',
    detail: '(...cols?) → $Table',
    info: 'Trim spaces around text in these columns, or every column.',
    snippet: 'trim()',
    args: ['columns'],
    returns: 'table'
  },
  {
    label: 'replace',
    kind: 'method',
    detail: '(col, find, with) → $Table',
    info: 'Replace text in a column’s cells: every match of a string, or what a RegExp matches.',
    snippet: 'replace("${col}", "${find}", "${with}")',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'rightJoin',
    kind: 'method',
    detail: '(other, on) → $Table',
    info: 'Right join: keeps every row of the other table, in its order.',
    snippet: 'rightJoin(${other}, "${on}")',
    args: ['table', 'on'],
    returns: 'table'
  },
  {
    label: 'fullJoin',
    kind: 'method',
    detail: '(other, on) → $Table',
    info: 'Full join: every row of both tables, matched where the keys agree.',
    snippet: 'fullJoin(${other}, "${on}")',
    args: ['table', 'on'],
    returns: 'table'
  },
  {
    label: 'crossJoin',
    kind: 'method',
    detail: '(other) → $Table',
    info: 'Every row of this table paired with every row of the other.',
    snippet: 'crossJoin(${other})',
    args: ['table'],
    returns: 'table'
  },
  {
    label: 'lookup',
    kind: 'method',
    detail: '(other, on, ...cols) → $Table',
    info: 'Add columns from the first matching row of another table, like a spreadsheet lookup: lookup(products, "sku", "unit_price"). Rows never repeat.',
    snippet: 'lookup(${other}, "${on}", "${col}")',
    args: ['table', 'on', 'any'],
    returns: 'table'
  },
  {
    label: 'union',
    kind: 'method',
    detail: '(other) → $Table',
    info: 'Rows of both tables, each distinct row once.',
    snippet: 'union(${other})',
    args: ['table'],
    returns: 'table'
  },
  {
    label: 'intersect',
    kind: 'method',
    detail: '(other, ...cols?) → $Table',
    info: 'Rows of this table that also appear in the other, compared on these columns or all.',
    snippet: 'intersect(${other}, "${col}")',
    args: ['table', 'columns'],
    returns: 'table'
  },
  {
    label: 'except',
    kind: 'method',
    detail: '(other, ...cols?) → $Table',
    info: 'Rows of this table that do not appear in the other, compared on these columns or all.',
    snippet: 'except(${other}, "${col}")',
    args: ['table', 'columns'],
    returns: 'table'
  },
  {
    label: 'diff',
    kind: 'method',
    detail: '(other, key) → $Table',
    info: 'What changed from this table to another, matched on a key column: one row per key added, removed, or changed. Columns: key, change, columns.',
    snippet: 'diff(${other}, "${key}")',
    args: ['table', 'column'],
    returns: 'table'
  },
  {
    label: 'toJson',
    kind: 'method',
    detail: '(indent=2) → string',
    info: 'The rows as JSON text.',
    snippet: 'toJson()',
    returns: 'string'
  },
  {
    label: 'toMarkdown',
    kind: 'method',
    detail: '() → string',
    info: 'A Markdown table, header first.',
    snippet: 'toMarkdown()',
    returns: 'string'
  },
  {
    label: 'toTsv',
    kind: 'method',
    detail: '() → string',
    info: 'Tab-separated text, header first, ready to paste into a spreadsheet.',
    snippet: 'toTsv()',
    returns: 'string'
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
  },
  {
    label: 'from',
    kind: 'method',
    detail: '(data) → $Table',
    info: 'A table from anything that holds one: a table, CSV text, a list of objects (nested objects become a.b columns), a list of lists, or an object holding a list.',
    snippet: 'from(${data})',
    returns: 'table'
  },
  {
    label: 'fromJson',
    kind: 'method',
    detail: '(value) → $Table',
    info: 'A table from a parsed JSON value, read the way converting a JSON page reads it.',
    snippet: 'fromJson(${value})',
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
  },
  {
    label: 'min',
    kind: 'method',
    detail: '(col) → $Table',
    info: 'One row per group with the smallest value of this column.',
    snippet: 'min("${col}")',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'max',
    kind: 'method',
    detail: '(col) → $Table',
    info: 'One row per group with the largest value of this column.',
    snippet: 'max("${col}")',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'median',
    kind: 'method',
    detail: '(col) → $Table',
    info: 'One row per group with the median of this column.',
    snippet: 'median("${col}")',
    args: ['column'],
    returns: 'table'
  },
  {
    label: 'each',
    kind: 'method',
    detail: '(fn) → undefined',
    info: 'Call fn(rows, key) for each group: rows is a $Table, key holds the group’s values.',
    snippet: 'each((rows, key) => ${body})'
  },
  {
    label: 'map',
    kind: 'method',
    detail: '(fn) → any[]',
    info: 'One result per group: map((rows, key) => …).',
    snippet: 'map((rows, key) => ${value})',
    returns: 'list'
  },
  {
    label: 'get',
    kind: 'method',
    detail: '(...values) → $Table',
    info: 'The rows of one group by its key values: groupBy("region").get("East").',
    snippet: 'get("${value}")',
    returns: 'table'
  },
  {
    label: 'having',
    kind: 'method',
    detail: '(test) → $Table',
    info: 'The rows of the groups that pass: having(rows => rows.length > 2).',
    snippet: 'having((rows) => ${test})',
    returns: 'table'
  }
]

/** A word a string argument accepts, with what it means. */
export type WordDoc = { label: string; info: string }

export const DATE_UNITS: WordDoc[] = [
  { label: 'year', info: 'Calendar years.' },
  { label: 'quarter', info: 'Quarters of three calendar months.' },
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
  { label: 'median', info: 'Median of the numeric cells.' },
  { label: 'std', info: 'Standard deviation of the numeric cells.' },
  { label: 'variance', info: 'Variance of the numeric cells.' },
  { label: 'mode', info: 'The most common value.' },
  { label: 'distinct', info: 'How many different values.' },
  { label: 'list', info: 'Every value, as a list.' }
]

export const SORT_DIRECTIONS: WordDoc[] = [
  { label: 'asc', info: 'Smallest first.' },
  { label: 'desc', info: 'Largest first.' }
]
