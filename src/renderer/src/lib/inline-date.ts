import { isoDate } from '@shared/markdown-attrs'

/** Today as `YYYY-MM-DD` in local time. */
export function todayIso(now = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

const formatter = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC'
})

export function dateLabel(value: unknown): string {
  const iso = isoDate(value)
  if (!iso) return 'No date'
  return formatter.format(new Date(`${iso}T00:00:00Z`))
}
