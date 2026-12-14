import {
  bulletList,
  callout,
  code,
  doc,
  example,
  heading,
  paragraph,
  table,
  tableOfContents,
  toggle,
  type DocJson
} from '@/lib/guide/kit'

export function helperDates(): DocJson {
  return doc(
    paragraph(
      'Date helpers read the clock each time you use them, so ',
      code('$today'),
      ' is always today. Every value is a ',
      code('$Date'),
      ': either a calendar day or a date with a time. Weeks start on Monday.'
    ),
    tableOfContents(),
    heading(2, 'Ready-made dates'),
    table(
      [
        ['Name', 'Is'],
        [[code('$today'), ' ', code('$yesterday'), ' ', code('$tomorrow')], 'Calendar days'],
        [[code('$now')], 'This moment, with the time'],
        [[code('$startOfWeek'), ' ', code('$endOfWeek')], 'Monday and Sunday of this week'],
        [[code('$startOfMonth'), ' ', code('$endOfMonth')], 'First and last day of this month'],
        [[code('$startOfYear'), ' ', code('$endOfYear')], 'First and last day of this year'],
        [[code('$monday'), ' … ', code('$sunday')], 'The days of this week']
      ],
      { widths: [300, null] }
    ),
    example(
      'today',
      `console.log($today, $today.weekdayName)
console.log("week", $startOfWeek, "to", $endOfWeek)
console.log("Friday is", $friday.format("D MMMM"))
$today.subDays(1).isSame($yesterday)`
    ),
    heading(2, 'Making a date'),
    paragraph(
      code('$date()'),
      ' is today. ',
      code('$date("2026-08-18")'),
      ' and ',
      code('$date(2026, 8, 18)'),
      ' make a day; months count from 1. ',
      code('$datetime'),
      ' (or ',
      code('$time'),
      ') adds a time. Impossible dates such as February 30 throw instead of rolling over.'
    ),
    example(
      'make',
      `const launch = $date(2026, 8, 18)
console.log(launch, launch.weekdayName)
console.log($datetime("2026-08-18T09:30"))
console.log($date.parse("02/03/2026", "DD/MM/YYYY"))
try {
  $date(2026, 2, 30)
} catch (error) {
  console.log("Refused:", error.message)
}`
    ),
    heading(2, 'Moving'),
    paragraph(
      code('addDays'),
      ', ',
      code('addWeeks'),
      ', ',
      code('addMonths'),
      ', ',
      code('addYears'),
      ', and their ',
      code('sub'),
      ' twins move a date. Adding a month clamps the day, so January 31 plus a month is the end of February. ',
      code('next("friday")'),
      ' and ',
      code('previous("monday")'),
      ' never return today. ',
      code('at(9, 30)'),
      ' gives a day a time.'
    ),
    example(
      'move',
      `console.log($date(2026, 1, 31).addMonths(1))
console.log("next Friday", $today.next("friday"))
console.log("ten business days on", $today.addBusinessDays(10).format("ddd D MMM"))
console.log("nine thirty", $today.at(9, 30))
$today.add(1, "quarter").startOf("quarter")`
    ),
    heading(2, 'Comparing'),
    paragraph(
      code('isSame'),
      ', ',
      code('isBefore'),
      ', ',
      code('isAfter'),
      ', and ',
      code('diff(other, "day")'),
      ' compare dates; ',
      code('<'),
      ' and ',
      code('>'),
      ' work too. ',
      code('businessDiff'),
      ' counts weekdays and ',
      code('fromNow'),
      ' puts the gap in words.'
    ),
    example(
      'compare',
      `const end = $endOfYear
console.log("days left this year:", end.diff($today, "day"))
console.log("weekdays left:", $today.businessDiff(end))
console.log("in words:", end.relativeTo($today))
$yesterday < $today`
    ),
    heading(2, 'Ranges'),
    paragraph(
      code('$date.range(start, end)'),
      ' lists every day from start to end, both included. Add a step and a unit for weeks or months.'
    ),
    example(
      'range',
      `const days = $date.range($today.startOf("month"), $today.endOf("month"))
const weekdays = days.filter((d) => d.isWeekday).length
console.log(\`\${weekdays} weekdays this month\`)
$date.range($startOfYear, $endOfYear, 1, "month").map((d) => d.format("MMM"))`
    ),
    heading(2, 'Formatting'),
    paragraph(code('format'), ' takes tokens. Text in square brackets is kept as written.'),
    table(
      [
        ['Token', 'Gives', 'Token', 'Gives'],
        [[code('YYYY')], '2026', [code('HH:mm')], '09:05'],
        [[code('MMMM')], 'March', [code('h:mm a')], '9:05 am'],
        [[code('MMM')], 'Mar', [code('dddd')], 'Monday'],
        [[code('MM')], '03', [code('ddd')], 'Mon'],
        [[code('D')], '2', [code('[at]')], 'at']
      ],
      { widths: [100, null, 100, null] }
    ),
    example(
      'format',
      `const meeting = $date(2026, 3, 2).at(9, 5)
console.log(meeting.format("dddd D MMMM YYYY"))
console.log(meeting.format("MMM D [at] h:mm a"))
meeting.toISO()`
    ),
    heading(2, 'Fields'),
    toggle('Every field on a $Date', [
      bulletList(
        {
          text: [
            code('year'),
            ' ',
            code('month'),
            ' ',
            code('day'),
            ' ',
            code('hour'),
            ' ',
            code('minute'),
            ' ',
            code('second')
          ]
        },
        {
          text: [
            code('weekday'),
            ' (0 is Sunday), ',
            code('isoWeekday'),
            ' (1 is Monday), ',
            code('weekdayName')
          ]
        },
        {
          text: [
            code('isWeekend'),
            ' ',
            code('isWeekday'),
            ' ',
            code('isToday'),
            ' ',
            code('isYesterday'),
            ' ',
            code('isTomorrow')
          ]
        },
        {
          text: [
            code('quarter'),
            ' ',
            code('isoWeek'),
            ' ',
            code('dayOfYear'),
            ' ',
            code('daysInMonth')
          ]
        },
        { text: [code('kind'), ' is "date" or "time"'] }
      )
    ]),
    heading(2, 'Dates in tables'),
    paragraph(
      'CSV cells arrive as text. ',
      code('cast'),
      ' turns a column into dates so you can group by month or week.'
    ),
    example(
      'table',
      `$csv("orders")
  .cast({ date: "date" })
  .assign({ weekday: (row) => row.date.format("dddd") })
  .countBy("weekday")`
    ),
    callout(
      'note',
      paragraph(
        'Units are ',
        code('year'),
        ', ',
        code('quarter'),
        ', ',
        code('month'),
        ', ',
        code('week'),
        ', ',
        code('day'),
        ', ',
        code('hour'),
        ', ',
        code('minute'),
        ', ',
        code('second'),
        ', and ',
        code('millisecond'),
        ', singular or plural. Anything else throws.'
      )
    )
  )
}
