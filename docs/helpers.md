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
- Fields: `kind` (`"date"` \| `"time"`), `year` `month` `day` `hour` `minute` `second` `millisecond`, `weekday` (0 = Sunday), `weekdayName`, `isoWeekday` (1 = Monday), `isWeekend` `isWeekday`, `quarter`, `isoWeek` / `isoWeekYear`, `dayOfYear`, `daysInMonth`
- `quarter` is a unit too (`add(1, "quarter")`, `startOf("quarter")`); `startOfQuarter` / `endOfQuarter`
- Business days: `addBusinessDays(n)` skips weekends; `businessDiff(other)` counts weekdays (Monday to Friday is 4)
- Words: `relativeTo(other)` / `fromNow()` → `"in 3 days"`, `"2 hours ago"`, `"yesterday"`
- `$date.parse("02/03/2026", "DD/MM/YYYY")` reads text with the `format` tokens; impossible dates throw. `$date.range(start, end, step = 1, unit = "day")` lists every date, both ends included (at most 10,000)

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
| Groups | `.groupBy("region").agg({ qty: "sum" })` `.count()` `.sum` `.mean` `.min` `.max` `.median` `.map((rows, key) => …)` `.each` `.get("East")` `.having(test)` |
| Joins | `.leftJoin(other, "sku")` `.innerJoin` — `on` is a name or `{ left, right }` |
| Out | `.toObjects()` `.toCsv()` `.toJson(indent?)` `.toMarkdown()` `.toTsv()` |
| Pick rows | `.slice` `.skip` `.first` `.last` `.find` `.some` `.every` `.top(col, n)` `.bottom` `.partition` → `[pass, rest]` `.chunk(n)` |
| Per row | `.map(fn)` `.reduce(fn, start)` `.pluck(col)` `.distinct(col)` |
| Reshape | `.pivot(rows, cols, values, how?)` `.melt(keep, name?, value?)` `.transpose(col?)` `.explode(col, sep?)` `.split(col, sep, into)` `.combine(cols, into, sep?)` `.reorder(...cols)` `.cast({ col: type })` `.trim(...cols?)` `.replace(col, find, with)` `.fillDown(...cols?)` |
| Add a column | `.rank(col, dir?, into?)` `.cumsum(col, into?)` |
| Stats | `.describe()` `.std` `.variance` `.mode` `.quantile(col, q)` `.countBy(col)` `.bins(col, width?)` |
| Sets | `.rightJoin` `.fullJoin` `.crossJoin` `.lookup(other, on, ...cols)` `.union` `.intersect(other, ...cols?)` `.except` `.diff(other, key)` |
| Make one | `$Table.from(data)` (table, CSV text, rows, list of lists, object holding a list) `$Table.fromJson(value)` |

`.where`, `.find`, `.some`, `.every`, and `.partition` accept `("col", value)`, `({ col: value })`, or `(row) => boolean`. Aggregates: `sum` `mean` `min` `max` `count` `first` `last` `median` `std` `variance` `mode` `distinct` (how many) `list`; an unknown one throws. `.cast` types: `number` `integer` `string` `boolean` `date` `"date DD/MM/YYYY"`; a cell that cannot convert becomes `null`. Pivot cells with no rows are `null` (`0` for `count`). A method that names a column throws when the table has columns and that one is not among them. `.unique()` drops duplicate rows; `.unique("customer")` keeps one row per customer and only that column. `.sort` puts numbers and dates in value order, text case-insensitively with digits as numbers (`a2` before `a10`), and empty cells last in both directions.

## JSON

A JSON page loads as its parsed value. Names resolve like CSV pages.

```js
import settings from 'settings'
const same = $json('settings')
const data = $json('Data.json') // the JSON page when a CSV is also titled "Data"
```

Empty or invalid JSON throws with the line and column.

Tools on `$json` (pure, never change their input): `parse(text)` (forgiving: comments, trailing commas, single quotes), `stringify(value, indent = 2)` (tables as rows, dates as ISO), `toTable(value)`, `get(value, "a.b[0]", fallback?)`, `set(value, path, next)` → copy, `pick` / `omit(object, ...keys)`, `merge(...objects)` (deep; lists replaced), `clone`, `equal(a, b)`, `diff(a, b)` → `{ path, change, from, to }[]`, `flatten` / `unflatten` (`a.b`, `a[0]` keys), `sortKeys`, `paths`.

CSV text: `$csv.parse(text)` → `$Table`, `$csv.stringify(data)` → text.

## Saving pages

`$csv.save(name, data)` and `$json.save(name, value)` save a page **next to the running page** (same space and folder; for a Markdown run block, next to its note). One line converts either way:

```js
$json.save("orders", $csv("orders"))          // CSV → JSON page
$csv.save("orders", $json("orders"))          // JSON → CSV page
```

- `$csv.save` takes a `$Table`, a list of objects, table-shaped JSON (what `$Table.from` reads), or CSV text. `$json.save` takes any JSON value; a table is written as its rows. Both return what a later read gives.
- The name is a bare title (`"summary"`, or `"summary.csv"`), 1–120 characters, no slash.
- A live page here with the same title and type is **replaced**, and its old text is kept as a version. A locked page is not replaced, and a title two pages share is refused; the run says which. Otherwise a page is created.
- Pages are written by main **after** the run, in one transaction, and only if it finished without an error or timeout. A failed run saves nothing and lists what it did not save.
- Later saves of the same title and type win; reads later in the same run (`$csv`, `$json`, `import`) see the saved data.
- Limits: 20 pages a run, 2,000,000 characters a page, 8,000,000 in all. Secret values are masked in saved pages like in logs.
- The Guide never saves; its output says what would have been saved.
- The output shows a chip per saved page (opens it); the pop-out window shows plain text.

## Formatting

`$fmt` formats numbers and text without `Intl`: `number(n, decimals?)` → `1,234.5`, `money(n, "$", 2)`, `percent(0.125, 1)` → `12.5%`, `compact(1520)` → `1.5K`, `bytes(1536)` → `1.5 KB`, `duration(ms)` → `1h 5m`, `round(n, decimals)` (no float slips), `plural(3, "order")`, `ordinal(22)` → `22nd`, `pad(7, 3, "0")`, `truncate(text, 40)`, `list(["a", "b", "c"])` → `a, b and c`, `slug`, `title`.

## Secrets

```js
$secret("API_KEY")
$secrets.API_KEY
```

Missing name throws. `console.log($secrets)` prints names, not values. See product docs for sealing and expose.

## Editor help

The script editor knows the data a script loads. It reads the CSV, JSON, and script pages a script names (unsaved edits in open pages included) and follows values through the code.

- **Page names.** Inside `$csv("…")`, `$json("…")`, `import … from "…"`, and `require("…")`: the pages that can be loaded there, nearest first, with a preview of the columns or keys. Typing `Space/` or `Space/Folder/` steps through the path.
- **Columns.** Wherever a method takes a column (`where`, `sort`, `groupBy`, `select`, `sum`, joins, the keys of `rename` / `agg` / `where({…})`), and on a row (`row.` and `row["…"]`). Columns follow `select`, `drop`, `rename`, `assign`, `groupBy(…).agg`, every join, `concat`, `union`, `cast`, `split`, `combine`, `reorder`, `rank`, `cumsum`, `melt`, `lookup`, `describe`, `countBy`, `bins`, `diff`, `$Table.from`, and `$csv.save`, so a derived table offers its own columns. After `pivot` and `transpose` the new columns come from the data, so they are offered but a missing one is never flagged.
- **Values.** The distinct values of a column in `where("status", "…")`, `row.status === "…"`, `case`, and `includes`.
- **JSON keys, script exports, `$Date` chains, the methods of `$csv`, `$json`, `$date`, `$fmt`, and `$Table`, and native JavaScript**, by the type of what is before the dot. `$json.get(value, "a.b")` knows the type at a literal path. `import { … } from "utils"` lists the exports.
- **Fixed words.** Date units, weekday names, `format` tokens, aggregate names, `"asc"` / `"desc"`.
- **Secrets.** `$secret("…")` and `$secrets.` offer the names in this space and in spaces that expose theirs. Values never reach the editor.
- **Auto-import.** Typing a page's name offers it; accepting adds `import name from "page"` under the other imports.
- **Signature help** while typing a call, with the current argument marked. **Hover** shows a value's type, a column's values, a helper's doc, or the page a name loads.
- **Warnings** for a page name that does not resolve or is ambiguous, a column a table does not have, an unknown secret, and an unknown date unit. Only when certain: nothing is flagged while a page is still loading or when a type is not known.

Where the type is not known (a function's parameter that is never called in the file, a value built at run time), the editor offers nothing rather than guessing.

A helper's completion, signature, and type all come from its entry in `src/shared/helpers/docs.ts` (`detail`, `info`, `snippet`, `args`, `returns`).
