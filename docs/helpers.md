# `$` helpers

Injected into every script and Markdown run block. Completions and the Guide should stay in sync with `src/shared/helpers/docs.ts`.

Weeks start **Monday**. `$Date` is not a native `Date`. `$Table` is not an `Array` subclass.

## Dates

Lazy: each read hits the clock.

| Name | Kind |
| --- | --- |
| `$today` `$yesterday` `$tomorrow` | calendar day |
| `$now` | date and time |
| `$startOfWeek` `$endOfWeek` `$startOfMonth` `$endOfMonth` `$startOfYear` `$endOfYear` | bounds |
| `$monday` … `$sunday` | this week |
| `$date(...)` | build a date: `()`, `"2026-08-18"`, or `(2026, 8, 18)` — month is 1-based; impossible dates (`2026-02-30`, `25:00`) throw |
| `$time(...)` / `$datetime(...)` | date-time (alias) |
| `$Date` | class; `instanceof $Date` |

Chain (copy, never mutate):

- Move: `addDays` / `subDays`, `addWeeks` / `subWeeks`, `addMonths` / `subMonths` (clamp day), `addYears` / `subYears`, hours/minutes/seconds/ms (real elapsed time, so `addHours(24)` across DST is 24 hours), `add(n, unit)` / `sub`
- Units: `year` `month` `week` `day` `hour` `minute` `second` `millisecond`, singular or plural (`"days"`); anything else throws `Unknown unit`
- Snap: `startOf` / `endOf`, `startOfDay` / `endOfDay`, week/month/year variants
- `next("friday")` / `previous("monday")` — never today
- `at(h, m?, s?)` — promotes a date to a date-time
- `toDate` / `toTime` / `toNative`
- Compare: `isSame` `isBefore` `isAfter` `isSameOrBefore` `isSameOrAfter` `isToday` `isYesterday` `isTomorrow` `diff(other, unit?)` — also `<` `>` via `valueOf`
- `diff` returns whole units rounded toward zero. `day` / `week` count calendar days (a DST day is still one day); `month` / `year` count whole months the way `addMonths` steps; `hour` and smaller are elapsed time.
- Format: `format("YYYY MMMM dddd HH:mm")`, `toISO`, `toJSON`, `toString` (what `console.log` prints). Text in `[brackets]` is literal: `format("MMMM D [at] h:mm a")`
- Fields: `kind` (`"date"` \| `"time"`), `year` `month` `day` `hour` `minute` `second` `millisecond`, `weekday` (0 = Sunday), `weekdayName`, `isoWeekday` (1 = Monday), `isWeekend` `isWeekday`

## Tables

A CSV page loads as a `$Table` of objects. Numbers (`12`, `-3.5`, `1e3`) and `true` / `false` in any case are coerced; values with a leading zero (`02134`) and integers too large to hold exactly stay strings. Repeated or blank headers become `name_2`, `col3`, … so no column is lost. A page whose header line has tabs and no commas reads as tab-separated.

```js
import orders from 'orders'                 // same space only
import sales from 'Workshop/orders'         // [space]/[page]
const also = $csv('orders')
const other = $csv('Workshop/orders')
```

Names match titles in the same space. `Space/Title` reaches another space, `Space/Folder/Title` a folder, `Space//Title` the space root. When a bare title matches several pages, the one in the script's own folder wins; otherwise the error lists each full path. A title with a slash (`Q1/Q2 sales`) still resolves when the split finds nothing.

`$Table` / `$Table.fromCsv` / `$Table.fromRows`. Iterable, indexable (`table[0]`), not a real Array: use `.rows` or `[...table]` for `.map` and friends.

| | |
| --- | --- |
| Shape | `.rows` `.columns` `.shape` `.length` `.head` `.tail` |
| Columns | `.select` `.drop` `.rename` `.assign` |
| Rows | `.where` `.sort` `.unique` `.fill` `.dropNull` `.sample` `.concat` |
| Numbers | `.sum` `.mean` `.min` `.max` `.median` `.count` |
| Groups | `.groupBy("region").agg({ qty: "sum" })` `.count()` `.sum` `.mean` |
| Joins | `.leftJoin(other, "sku")` `.innerJoin` — `on` is a name or `{ left, right }` |
| Out | `.toObjects()` `.toCsv()` |

`.where` accepts `("col", value)`, `({ col: value })`, or `(row) => boolean`. `.unique()` drops duplicate rows; `.unique("customer")` keeps one row per customer and only that column. `.sort` puts numbers and dates in value order, text case-insensitively with digits as numbers (`a2` before `a10`), and empty cells last in both directions.

## JSON

A JSON page loads as its parsed value. Names resolve like CSV pages.

```js
import settings from 'settings'
const same = $json('settings')
const data = $json('Data.json') // the JSON page when a CSV is also titled "Data"
```

Empty or invalid JSON throws with the line and column.

## Secrets

```js
$secret("API_KEY")
$secrets.API_KEY
```

Missing name throws. `console.log($secrets)` prints names, not values. See product docs for sealing and expose.

## Intellisense notes

- Date members complete after a date root or an alias assigned from one.
- Table members complete after `$csv(...)` or `import x from "csvTitle"`.
- Do not put `$csv` / `$Table` / `$secret` in `DATE_ROOTS`.
