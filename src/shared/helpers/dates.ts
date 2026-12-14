import { inspect } from 'node:util'

export type DateUnit =
  'year' | 'month' | 'week' | 'day' | 'hour' | 'minute' | 'second' | 'millisecond'

/** A unit as scripts may write it: singular or plural, any case. */
export type DateUnitInput = DateUnit | `${DateUnit}s` | 'isoWeek'

export type WeekdayName =
  'sunday' | 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday'

type Clock = () => Date

const WEEKDAYS: WeekdayName[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday'
]

const WEEKDAY_LABELS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday'
]

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_LABELS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
]
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
]

const UNITS: Record<string, DateUnit> = {
  year: 'year',
  month: 'month',
  week: 'week',
  isoweek: 'week',
  day: 'day',
  hour: 'hour',
  minute: 'minute',
  second: 'second',
  millisecond: 'millisecond'
}

const UNIT_MS: Partial<Record<DateUnit, number>> = {
  week: 604_800_000,
  day: 86_400_000,
  hour: 3_600_000,
  minute: 60_000,
  second: 1000,
  millisecond: 1
}

function toUnit(unit: unknown): DateUnit {
  const key = typeof unit === 'string' ? unit.trim().toLowerCase() : ''
  for (const name of [key, key.replace(/s$/, '')]) {
    if (Object.prototype.hasOwnProperty.call(UNITS, name)) return UNITS[name]
  }
  throw new Error(`Unknown unit: ${String(unit)}`)
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0')
}

function copy(date: Date): Date {
  return new Date(date.getTime())
}

/** Like `new Date(y, m, d, …)` (overflow rolls over), but years 0–99 stay as written. */
function local(
  year: number,
  monthIndex: number,
  day = 1,
  hour = 0,
  minute = 0,
  second = 0,
  millisecond = 0
): Date {
  const date = new Date(2000, 0, 1, 12)
  date.setFullYear(year, monthIndex, day)
  date.setHours(hour, minute, second, millisecond)
  return date
}

function localDateTime(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  millisecond = 0
): Date {
  return local(year, month - 1, day, hour, minute, second, millisecond)
}

/** Builds a local date from fields, or null when a field is out of range (Feb 30, 25:00). */
function validDateTime(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  millisecond = 0
): Date | null {
  const fields = [year, month, day, hour, minute, second, millisecond]
  if (!fields.every((field) => Number.isInteger(field))) return null
  if (month < 1 || month > 12 || day < 1 || day > lastDayOfMonth(year, month)) return null
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null
  if (second < 0 || second > 59 || millisecond < 0 || millisecond > 999) return null
  return localDateTime(year, month, day, hour, minute, second, millisecond)
}

/** Truncates toward zero without producing -0. */
function whole(value: number): number {
  return Math.trunc(value) || 0
}

function startOfLocalDay(date: Date): Date {
  return local(date.getFullYear(), date.getMonth(), date.getDate())
}

function startOfIsoWeek(date: Date): Date {
  const day = startOfLocalDay(date)
  const weekday = day.getDay()
  const iso = weekday === 0 ? 7 : weekday
  day.setDate(day.getDate() - (iso - 1))
  return day
}

function lastDayOfMonth(year: number, month: number): number {
  return local(year, month, 0).getDate()
}

function addMonths(date: Date, amount: number): Date {
  const year = date.getFullYear()
  const monthIndex = date.getMonth() + amount
  const day = date.getDate()
  const hour = date.getHours()
  const minute = date.getMinutes()
  const second = date.getSeconds()
  const millisecond = date.getMilliseconds()
  const cursor = local(year, monthIndex, 1, hour, minute, second, millisecond)
  cursor.setDate(Math.min(day, lastDayOfMonth(cursor.getFullYear(), cursor.getMonth() + 1)))
  return cursor
}

function parseWeekday(input: number | string): number {
  if (typeof input === 'number') {
    if (input >= 1 && input <= 7 && Number.isInteger(input)) {
      return input === 7 ? 0 : input
    }
    if (input >= 0 && input <= 6 && Number.isInteger(input)) return input
    throw new Error(`Unknown weekday number: ${input}`)
  }
  const key = input.trim().toLowerCase()
  const full = WEEKDAYS.indexOf(key as WeekdayName)
  if (full >= 0) return full
  const short = WEEKDAY_SHORT.findIndex((name) => name.toLowerCase() === key)
  if (short >= 0) return short
  throw new Error(`Unknown weekday: ${input}`)
}

function parseIsoDate(value: string): Date | null {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/.exec(
      value.trim()
    )
  if (!match) return null
  return validDateTime(
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    Number(match[4] ?? 0),
    Number(match[5] ?? 0),
    Number(match[6] ?? 0),
    Number((match[7] ?? '0').padEnd(3, '0'))
  )
}

function fromNative(value: Date, kind: 'date' | 'time'): $Date {
  if (Number.isNaN(value.getTime())) throw new Error('Invalid date')
  return $Date.from(value, kind)
}

function fieldText(fields: unknown[]): string {
  return fields.map((field) => String(field)).join(', ')
}

/** The date's fields as if they were UTC, so every calendar day is 24 hours long. */
function wallTime(date: $Date): number {
  const day = new Date(0)
  day.setUTCFullYear(date.year, date.month - 1, date.day)
  const seconds = (date.hour * 60 + date.minute) * 60 + date.second
  return day.getTime() + seconds * 1000 + date.millisecond
}

/** Whole months from `from` to a later `to`, matching addMonths' day clamping. */
function wholeMonths(from: $Date, to: $Date): number {
  let months = (to.year - from.year) * 12 + (to.month - from.month)
  if (wallTime(from.addMonths(months)) > wallTime(to)) months -= 1
  return months
}

export class $Date {
  readonly #value: Date
  readonly #kind: 'date' | 'time'

  constructor(value: Date, kind: 'date' | 'time') {
    this.#value = kind === 'date' ? startOfLocalDay(value) : copy(value)
    this.#kind = kind
  }

  static from(value: Date, kind: 'date' | 'time' = 'date'): $Date {
    return new $Date(value, kind)
  }

  get kind(): 'date' | 'time' {
    return this.#kind
  }

  get year(): number {
    return this.#value.getFullYear()
  }

  get month(): number {
    return this.#value.getMonth() + 1
  }

  get day(): number {
    return this.#value.getDate()
  }

  get hour(): number {
    return this.#kind === 'date' ? 0 : this.#value.getHours()
  }

  get minute(): number {
    return this.#kind === 'date' ? 0 : this.#value.getMinutes()
  }

  get second(): number {
    return this.#kind === 'date' ? 0 : this.#value.getSeconds()
  }

  get millisecond(): number {
    return this.#kind === 'date' ? 0 : this.#value.getMilliseconds()
  }

  get weekday(): number {
    return this.#value.getDay()
  }

  get weekdayName(): string {
    return WEEKDAY_LABELS[this.weekday] ?? 'Sunday'
  }

  get isoWeekday(): number {
    return this.weekday === 0 ? 7 : this.weekday
  }

  get isWeekend(): boolean {
    return this.weekday === 0 || this.weekday === 6
  }

  get isWeekday(): boolean {
    return !this.isWeekend
  }

  addDays(amount: number): $Date {
    const next = copy(this.#value)
    next.setDate(next.getDate() + amount)
    return new $Date(next, this.#kind)
  }

  subDays(amount: number): $Date {
    return this.addDays(-amount)
  }

  addWeeks(amount: number): $Date {
    return this.addDays(amount * 7)
  }

  subWeeks(amount: number): $Date {
    return this.addWeeks(-amount)
  }

  addMonths(amount: number): $Date {
    return new $Date(addMonths(this.#value, amount), this.#kind)
  }

  subMonths(amount: number): $Date {
    return this.addMonths(-amount)
  }

  addYears(amount: number): $Date {
    return this.addMonths(amount * 12)
  }

  subYears(amount: number): $Date {
    return this.addYears(-amount)
  }

  addHours(amount: number): $Date {
    return this.#elapse(amount * 3_600_000)
  }

  subHours(amount: number): $Date {
    return this.addHours(-amount)
  }

  addMinutes(amount: number): $Date {
    return this.#elapse(amount * 60_000)
  }

  subMinutes(amount: number): $Date {
    return this.addMinutes(-amount)
  }

  addSeconds(amount: number): $Date {
    return this.#elapse(amount * 1000)
  }

  subSeconds(amount: number): $Date {
    return this.addSeconds(-amount)
  }

  addMilliseconds(amount: number): $Date {
    return this.#elapse(amount)
  }

  subMilliseconds(amount: number): $Date {
    return this.addMilliseconds(-amount)
  }

  add(amount: number, unit: DateUnitInput): $Date {
    const key = toUnit(unit)
    if (key === 'year') return this.addYears(amount)
    if (key === 'month') return this.addMonths(amount)
    if (key === 'week') return this.addWeeks(amount)
    if (key === 'day') return this.addDays(amount)
    return this.#elapse(amount * (UNIT_MS[key] ?? 1))
  }

  sub(amount: number, unit: DateUnitInput): $Date {
    return this.add(-amount, unit)
  }

  /** Real elapsed time, so 24 hours across a DST change is still 24 hours. */
  #elapse(ms: number): $Date {
    return new $Date(new Date(this.#value.getTime() + ms), 'time')
  }

  startOf(unit: DateUnitInput = 'day'): $Date {
    const key = toUnit(unit)
    const value = this.#value
    const year = value.getFullYear()
    const month = value.getMonth()
    const day = value.getDate()
    if (key === 'year') return new $Date(local(year, 0, 1), 'date')
    if (key === 'month') return new $Date(local(year, month, 1), 'date')
    if (key === 'week') return new $Date(startOfIsoWeek(value), 'date')
    if (key === 'day') return new $Date(startOfLocalDay(value), this.#kind)
    if (key === 'hour') return new $Date(local(year, month, day, value.getHours()), 'time')
    if (key === 'minute') {
      return new $Date(local(year, month, day, value.getHours(), value.getMinutes()), 'time')
    }
    if (key === 'second') {
      return new $Date(
        local(year, month, day, value.getHours(), value.getMinutes(), value.getSeconds()),
        'time'
      )
    }
    return new $Date(value, this.#kind)
  }

  endOf(unit: DateUnitInput = 'day'): $Date {
    const key = toUnit(unit)
    const { year, month, day, hour, minute, second } = this
    if (key === 'year') return new $Date(local(year, 11, 31, 23, 59, 59, 999), 'time')
    if (key === 'month') return new $Date(local(year, month, 0, 23, 59, 59, 999), 'time')
    if (key === 'week') return this.startOf('week').addDays(6).endOf('day')
    if (key === 'day') return new $Date(local(year, month - 1, day, 23, 59, 59, 999), 'time')
    if (key === 'hour') return new $Date(local(year, month - 1, day, hour, 59, 59, 999), 'time')
    if (key === 'minute') {
      return new $Date(local(year, month - 1, day, hour, minute, 59, 999), 'time')
    }
    if (key === 'second') {
      return new $Date(local(year, month - 1, day, hour, minute, second, 999), 'time')
    }
    return new $Date(this.#value, this.#kind)
  }

  startOfDay(): $Date {
    return this.startOf('day')
  }

  endOfDay(): $Date {
    return this.endOf('day')
  }

  startOfWeek(): $Date {
    return this.startOf('week')
  }

  endOfWeek(): $Date {
    return this.startOf('week').addDays(6)
  }

  startOfMonth(): $Date {
    return this.startOf('month')
  }

  endOfMonth(): $Date {
    return new $Date(local(this.year, this.month, 0), 'date')
  }

  startOfYear(): $Date {
    return this.startOf('year')
  }

  endOfYear(): $Date {
    return new $Date(local(this.year, 11, 31), 'date')
  }

  next(weekday: number | string): $Date {
    const target = parseWeekday(weekday)
    const delta = (target - this.weekday + 7) % 7
    return this.addDays(delta === 0 ? 7 : delta)
  }

  previous(weekday: number | string): $Date {
    const target = parseWeekday(weekday)
    const delta = (this.weekday - target + 7) % 7
    return this.subDays(delta === 0 ? 7 : delta)
  }

  at(hour: number, minute = 0, second = 0, millisecond = 0): $Date {
    return new $Date(
      localDateTime(this.year, this.month, this.day, hour, minute, second, millisecond),
      'time'
    )
  }

  toDate(): $Date {
    return new $Date(this.#value, 'date')
  }

  toTime(): $Date {
    return new $Date(this.#kind === 'date' ? startOfLocalDay(this.#value) : this.#value, 'time')
  }

  toNative(): Date {
    return copy(this.#value)
  }

  isSame(other: $Date, unit?: DateUnitInput): boolean {
    const key =
      unit === undefined
        ? this.#kind === 'date' || other.#kind === 'date'
          ? 'day'
          : 'millisecond'
        : toUnit(unit)
    if (key === 'year') return this.year === other.year
    if (key === 'month') return this.year === other.year && this.month === other.month
    if (key === 'week') return this.startOf('week').isSame(other.startOf('week'), 'day')
    if (key === 'day') {
      return this.year === other.year && this.month === other.month && this.day === other.day
    }
    if (key === 'hour') return this.isSame(other, 'day') && this.hour === other.hour
    if (key === 'minute') return this.isSame(other, 'hour') && this.minute === other.minute
    if (key === 'second') return this.isSame(other, 'minute') && this.second === other.second
    return this.toNative().getTime() === other.toNative().getTime()
  }

  isBefore(other: $Date): boolean {
    return this.valueOf() < other.valueOf()
  }

  isAfter(other: $Date): boolean {
    return this.valueOf() > other.valueOf()
  }

  isSameOrBefore(other: $Date): boolean {
    return this.isSame(other) || this.isBefore(other)
  }

  isSameOrAfter(other: $Date): boolean {
    return this.isSame(other) || this.isAfter(other)
  }

  isToday(clock: Clock = () => new Date()): boolean {
    return this.isSame($Date.from(clock(), 'date'), 'day')
  }

  isYesterday(clock: Clock = () => new Date()): boolean {
    return this.isSame($Date.from(clock(), 'date').subDays(1), 'day')
  }

  isTomorrow(clock: Clock = () => new Date()): boolean {
    return this.isSame($Date.from(clock(), 'date').addDays(1), 'day')
  }

  /**
   * Signed whole units from other to this, rounded toward zero. Days and weeks count calendar
   * days (a DST day is still one day); hours and smaller count elapsed time.
   */
  diff(other: $Date | Date, unit: DateUnitInput = 'day'): number {
    const key = toUnit(unit)
    const that = other instanceof Date ? $Date.from(other, 'time') : other
    if (key === 'year' || key === 'month') {
      const forward = wallTime(this) >= wallTime(that)
      const months = forward ? wholeMonths(that, this) : -wholeMonths(this, that)
      return whole(key === 'year' ? months / 12 : months)
    }
    const ms =
      key === 'day' || key === 'week'
        ? wallTime(this) - wallTime(that)
        : this.valueOf() - that.valueOf()
    return whole(ms / (UNIT_MS[key] ?? 1))
  }

  /** Tokens like YYYY, MMMM, HH; text in `[brackets]` is printed as is. */
  format(pattern?: string): string {
    const token = pattern ?? (this.#kind === 'date' ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:mm:ss')
    const hour = this.hour
    const meridiem = hour >= 12 ? 'PM' : 'AM'
    const hour12 = hour % 12 === 0 ? 12 : hour % 12
    return token.replace(
      /\[([^\]]*)]|YYYY|MMMM|dddd|MMM|ddd|YY|MM|DD|HH|hh|mm|ss|SSS|A|a|M|D|H|h|m|s/g,
      (match, literal: string | undefined) => {
        if (literal !== undefined) return literal
        if (match === 'YYYY') return this.year >= 0 ? pad(this.year, 4) : String(this.year)
        if (match === 'YY') return pad(this.year % 100)
        if (match === 'MMMM') return MONTH_LABELS[this.month - 1] ?? ''
        if (match === 'MMM') return MONTH_SHORT[this.month - 1] ?? ''
        if (match === 'MM') return pad(this.month)
        if (match === 'M') return String(this.month)
        if (match === 'DD') return pad(this.day)
        if (match === 'D') return String(this.day)
        if (match === 'dddd') return this.weekdayName
        if (match === 'ddd') return WEEKDAY_SHORT[this.weekday] ?? ''
        if (match === 'HH') return pad(hour)
        if (match === 'H') return String(hour)
        if (match === 'hh') return pad(hour12)
        if (match === 'h') return String(hour12)
        if (match === 'mm') return pad(this.minute)
        if (match === 'm') return String(this.minute)
        if (match === 'ss') return pad(this.second)
        if (match === 's') return String(this.second)
        if (match === 'SSS') return pad(this.millisecond, 3)
        if (match === 'A') return meridiem
        return meridiem.toLowerCase()
      }
    )
  }

  toISO(): string {
    if (this.#kind === 'date') return this.format('YYYY-MM-DD')
    return `${this.format('YYYY-MM-DD')}T${this.format('HH:mm:ss')}`
  }

  toJSON(): string {
    return this.toISO()
  }

  toString(): string {
    return this.#kind === 'date' ? this.format('YYYY-MM-DD') : this.format('YYYY-MM-DD HH:mm:ss')
  }

  valueOf(): number {
    return this.#value.getTime()
  }

  [Symbol.toPrimitive](hint: string): number | string {
    return hint === 'string' ? this.toString() : this.valueOf()
  }

  [inspect.custom](): string {
    return this.toString()
  }
}

export function $date(...args: unknown[]): $Date {
  if (args.length === 0) return $Date.from(new Date(), 'date')
  if (args[0] instanceof $Date) return args[0].toDate()
  if (args[0] instanceof Date) return fromNative(args[0], 'date')
  if (typeof args[0] === 'string') {
    const parsed = parseIsoDate(args[0])
    if (!parsed) throw new Error(`Cannot parse date: ${args[0]}`)
    return $Date.from(parsed, 'date')
  }
  if (typeof args[0] === 'number' && typeof args[1] === 'number' && typeof args[2] === 'number') {
    const built = validDateTime(args[0], args[1], args[2])
    if (!built) throw new Error(`Invalid date: ${fieldText(args.slice(0, 3))}`)
    return $Date.from(built, 'date')
  }
  throw new Error('Use $date(), $date("YYYY-MM-DD"), or $date(year, month, day)')
}

export function $time(...args: unknown[]): $Date {
  if (args.length === 0) return $Date.from(new Date(), 'time')
  if (args[0] instanceof $Date) return args[0].toTime()
  if (args[0] instanceof Date) return fromNative(args[0], 'time')
  if (typeof args[0] === 'string') {
    const parsed = parseIsoDate(args[0])
    if (!parsed) throw new Error(`Cannot parse time: ${args[0]}`)
    return $Date.from(parsed, 'time')
  }
  if (typeof args[0] === 'number' && typeof args[1] === 'number' && typeof args[2] === 'number') {
    const fields = args.slice(0, 7).map((field) => (typeof field === 'number' ? field : 0))
    const built = validDateTime(fields[0], fields[1], fields[2], ...fields.slice(3))
    if (!built) throw new Error(`Invalid date: ${fieldText(args.slice(0, 7))}`)
    return $Date.from(built, 'time')
  }
  throw new Error(
    'Use $time(), $time("YYYY-MM-DD HH:mm:ss"), or $time(year, month, day, hour, minute, second)'
  )
}

function weekdayThisWeek(clock: Clock, weekday: number): $Date {
  return $Date.from(startOfIsoWeek(clock()), 'date').addDays(weekday === 0 ? 6 : weekday - 1)
}

export function installDateHelpers(
  target: Record<string, unknown>,
  clock: Clock = () => new Date()
): void {
  const lazy = (create: (now: Date) => $Date): PropertyDescriptor => ({
    configurable: true,
    enumerable: true,
    get: () => create(clock())
  })

  Object.defineProperties(target, {
    $Date: { configurable: true, enumerable: true, value: $Date },
    $date: {
      configurable: true,
      enumerable: true,
      value: (...args: unknown[]) =>
        args.length === 0 ? $Date.from(clock(), 'date') : $date(...args)
    },
    $time: {
      configurable: true,
      enumerable: true,
      value: (...args: unknown[]) =>
        args.length === 0 ? $Date.from(clock(), 'time') : $time(...args)
    },
    $datetime: {
      configurable: true,
      enumerable: true,
      value: (...args: unknown[]) =>
        args.length === 0 ? $Date.from(clock(), 'time') : $time(...args)
    },
    $today: lazy((now) => $Date.from(now, 'date')),
    $yesterday: lazy((now) => $Date.from(now, 'date').subDays(1)),
    $tomorrow: lazy((now) => $Date.from(now, 'date').addDays(1)),
    $now: lazy((now) => $Date.from(now, 'time')),
    $startOfWeek: lazy((now) => $Date.from(startOfIsoWeek(now), 'date')),
    $endOfWeek: lazy((now) => $Date.from(startOfIsoWeek(now), 'date').addDays(6)),
    $startOfMonth: lazy((now) => $Date.from(local(now.getFullYear(), now.getMonth(), 1), 'date')),
    $endOfMonth: lazy((now) => $Date.from(local(now.getFullYear(), now.getMonth() + 1, 0), 'date')),
    $startOfYear: lazy((now) => $Date.from(local(now.getFullYear(), 0, 1), 'date')),
    $endOfYear: lazy((now) => $Date.from(local(now.getFullYear(), 11, 31), 'date')),
    $monday: lazy((now) => weekdayThisWeek(() => now, 1)),
    $tuesday: lazy((now) => weekdayThisWeek(() => now, 2)),
    $wednesday: lazy((now) => weekdayThisWeek(() => now, 3)),
    $thursday: lazy((now) => weekdayThisWeek(() => now, 4)),
    $friday: lazy((now) => weekdayThisWeek(() => now, 5)),
    $saturday: lazy((now) => weekdayThisWeek(() => now, 6)),
    $sunday: lazy((now) => weekdayThisWeek(() => now, 0))
  })
}
