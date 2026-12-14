# Architecture

## Processes

```
┌─────────────┐   IPC RPC    ┌──────────────────┐  fork per run  ┌──────────────────┐
│  Renderer   │ ───────────► │  Main            │ ─────────────► │  Script process  │
│  React      │  desktop:rpc │  procedures.ts   │                │  utilityProcess  │
│  TipTap /   │              │  Prisma + SQLite │                │  sucrase+QuickJS │
│  CodeMirror │ ◄─────────── │  safeStorage     │ ◄───────────── │  $ prelude       │
└─────────────┘   results    └──────────────────┘   RunResult    └──────────────────┘
        preload: window.api.invoke, close-tab, output-window IPC
```

- **electron-vite**: `src/main`, `src/preload`, `src/renderer`. Main builds two entries: `index` and `run-host` (the script process).
- Renderer HMR is live. **Main and preload rebuild on file change but the running Electron process keeps the old main until restart.**
- `titleBarStyle: 'hiddenInset'` (macOS), `trafficLightPosition: { x: 16, y: 16 }`. Windows/Linux: hidden + `titleBarOverlay`.
- `⌘W` is intercepted in `before-input-event` and the File menu so the window does not close. Debounce ~80ms because menu + keydown can both fire.

## RPC

`src/shared/api.ts` defines `AppApi`. `src/main/rpc.ts` checks the sender, then `rpc-dispatch.ts` looks up `procedures[namespace][method]`. Unknown methods return `Unknown procedure: …` — usually a **stale main process**.

- Only paths in `RPC_PATHS` (`src/shared/rpc-paths.ts`) resolve, and only as own properties, so `__proto__` and friends never do.
- Only windows registered with `trustRpcWindow` may call, and only from their top frame. Pop-out output windows are never trusted; they get their own output IPC (`output-window.ts`).

Renderer wrapper: `src/renderer/src/lib/rpc.ts`.

When adding a method: the `AppApi` type, the procedure, the `RPC_PATHS` entry, and the `api` wrapper must all exist (typecheck fails if `RPC_PATHS` misses one). Then restart the app.

## Data

Prisma 7 + SQLite (`better-sqlite3`). Client generated to `src/generated/prisma` (gitignored). The packaged app must pass `nativeBinding` to the unpacked `better_sqlite3.node` — electron-builder leaves a 0-byte stub inside the asar.

| Model | Role |
| --- | --- |
| Space | Workspace, icon, `secretsExposed` |
| Folder | Nested, `onDelete: Cascade` |
| Page | `markdown` \| `javascript` \| `typescript` \| `csv` \| `json`; `archived`, `locked`, `deletedAt` (trash) |
| PageVersion | Snapshots for version history |
| RunRecord | Past runs of a script page (redacted) |
| Secret | `valueEnc`, unique `(spaceId, key)` |

Dev DB: `prisma/dev.db`. App config path from `app.getConfig()`.

Migrations: the app never runs `prisma migrate`. `getPrisma` calls `applySqlMigrations` (`migrate.ts`), which applies each SQL folder in `prisma/migrations` the database has not recorded yet, one transaction per folder. Packaged apps check both `resources/prisma/migrations` and the copy bundled with main, because an NSIS update can leave old extra resources behind.

`PageSummary` includes `updatedAt` so the desk can sort recent pages. Serializers live in `procedures.ts`.

Locking: there is one SQLite connection, so every Prisma call waits on one first-in, first-out lock (`db-lock.ts`). `withTransaction` (`db.ts`) holds it for a whole transaction; never call `$transaction` directly. Version history is thinned after each snapshot (newest 200, then hourly for a week, then daily) and each page keeps its newest 50 runs. The trash purge runs at startup and daily (`maintenance.ts`).

First launch: `seedIfEmpty` (`src/main/seed.ts`). Reset the dev database with `pnpm seed`. Do not leave a trailing expression in example scripts.

## Workspace (renderer)

`WorkspaceProvider` is the source of truth for spaces, trees, tabs, the active page, and running ids.

Persistence (`localStorage`):

- `paper.spaceId`
- `paper.activePageId`
- `paper.tabs`
- `paper.openSpaces`
- `paper.consoleHeight`
- `paper.beside`
- `paper.besideWidth`
- `paper.pinnedTabs`
- `paper.theme`
- `paper.csvView.${pageId}`
- `paper.chart.${pageId}`

Bootstrap loads those **once** (`booted` ref) and always `pinDesk` so `paper:desk` is first. Closing real tabs never removes it.

`selectPage` / `openGuide` / `openDesk` / `closeTab` / `openBeside` are the only ways tabs should change. `closeTab` no-ops on the desk. The beside page is not its own tab.

Keep-alive: `PageView` renders a pane per tab (`hidden` when inactive) so CodeMirror/TipTap do not remount. The beside page is rendered only in the right pane.

## Markdown

TipTap StarterKit + Typography + Placeholder + custom nodes. Document is stored as **JSON** (`JSON.stringify(editor.getJSON())`), not markdown text. Empty leftover strings are parsed as a paragraph.

`setRunContext(editor, pageId, spaceId)` is a WeakMap so run blocks know where they are without mutating `editor.storage` (lint).

Space export (`shared/markdown-transfer.ts`) writes each Markdown page as a `.md` file and reads it back to an equivalent doc. Custom blocks are directives with quoted values (`:::paper-run{language="typescript" id="b1"}`, `paper-csv`, `paper-chart`, `paper-script`); inline page links are `[Title](paper://page/<id>)`; underline and colours are inline HTML. Older exports (unquoted directives, `paper://<id>`) still import. `paper.json` carries each page's id, title and order so links and order survive.

## Code editor

CodeMirror 6 + `@codemirror/lang-javascript`. Height 100%, scroller overflow, `requestMeasure` after layout.

### Completions

`src/renderer/src/lib/intellisense/` is a small static type engine over the Lezer syntax tree. It has no DOM and no editor view, so every module is tested in plain vitest.

| Module | Job |
| --- | --- |
| `shapes.ts` | The types: table (columns with kind and distinct values), row, grouped, `$Date`, JSON shapes, arrays, functions |
| `page-data.ts` | Reads a page into a shape (CSV with the run-time header and cell rules, JSON, a script's source) and caches it by `updatedAt`. Content past 1.5 MB is cut. Reads are deferred, never on the typing path |
| `env.ts` | Page lookup for one script, using the run-time `requirePage` and its messages |
| `infer.ts` | `Analysis`: scopes, then `typeOf(node)` memoised per tree. Imports, `$csv` / `$json` / `require`, destructuring, method chains, callbacks, same-file functions, imported script exports. Bounded by step and depth limits; it returns `unknown`, it never throws |
| `complete.ts`, `signatures.ts`, `hover.ts`, `lint.ts` | What to offer, show, or flag at a position |
| `native-docs.ts` | Native JS members and globals that exist in the sandbox |

`paper-completions.ts` adapts those to CodeMirror (completion source, signature tooltip field, `hoverTooltip`, `linter`) and keeps one `Analysis` per syntax tree in a `WeakMap`. `use-intellisense.ts` builds the environment from the workspace: the page pool from `trees`, content from `pagesById` and unsaved run drafts, a lazy `pages.get` for the rest, and secret names from `secrets.list`. When a page finishes loading it swaps the environment and re-lints; an open list that was waiting on that page is rebuilt.

Helper return types and argument roles live on the entries in `shared/helpers/docs.ts`; `columns.spec.ts` checks the column tracking against the real `$Table`.

Do not let CM’s default search panel show; use `FindBar`.

## Runner

Scripts never run in main or the renderer.

1. `run.execute` (`procedures.ts`) loads live pages from every space, folders, and the secrets bag. Guide runs also get the hidden sample CSVs (`paper:guide:orders`, `paper:guide:products`). Markdown run blocks run as their parent page. If `pageId` is not a saved page in the space (the Guide), it synthesizes a stand-in page. Only a JS/TS page whose saved content matches the source gets a `RunRecord`.
2. `run-pool.ts` forks `run-host.js` as an Electron `utilityProcess`, one per run, with a minimal environment, and posts the request. At most 3 run at once and 6 wait; more are refused. If the process cannot start, crashes, or exits early, the run fails with an error.
3. `sandbox/host.ts` compiles with Sucrase (`typescript` + `imports`, or just `imports`) and runs the code in QuickJS (`quickjs-emscripten`, WebAssembly) on a worker thread. The engine has no Node realm, so there are no Node built-ins, no host `require`, no dynamic `import()`, and no `Intl`. Memory is limited to 256 MB.
4. The prelude (`sandbox/prelude.ts`, bundled by esbuild into `virtual:sandbox-prelude`, strict mode) runs first in that context and installs `console`, timers, `require` (cached per run), `$csv`, `$json`, `$Table`, the date helpers, and `$secret` / `$secrets`, all built from the context's own built-ins.
5. The prelude reaches the host through one bridge function, and only strings cross it (`sandbox/protocol.ts`): load a page, log, set or clear a timer, finish. Timers live on the host and fire back into the context.
6. An interrupt handler stops the run at 8s, including loops in promise jobs and timers, and the logs so far are kept. `run-pool.ts` kills the process 1.5s later if it has not answered.
7. Output is capped (`shared/run-limits.ts`): 2000 log lines, 1 MB in total, 10 KB per message, 1000 table rows. The host rebuilds the result field by field, and main applies `limitRunResult` again to whatever the process sends back.

Known gap: an unhandled promise rejection is not reported (the QuickJS binding does not expose its rejection tracker).

The result is the last expression, else `module.exports.default`, else the exports, awaited if it is a thenable. `console.log` of a `$Table` or an object also sends a table or a plain tree for the output panel.

Resolution (`shared/helpers/csv.ts`): `import` / `require` / `$csv` / `$json` match titles in the **same space**. `Space/Title` reaches another space, `Space/Folder/Title` a folder, `Space//Title` the space root. A bare title that matches several pages resolves to the one in the script's own folder; otherwise it throws with each full path. CSV → `$Table`, JSON → parsed value, JS/TS → `module.exports`.

Secrets bag: current space always; other spaces only if `secretsExposed`. Current space wins key collisions. `$secrets` inspect/toJSON shows names only. Secret values (3+ characters) are replaced with `$secret(NAME)` in logs, results, and errors, in the script process and again in main, before a run is stored or shown. Transformed values (sliced, encoded) cannot be caught.

Script output can pop out into its own window (`output-window.ts`, `?paper=output`). That window only receives snapshots of a run; it cannot call RPC.

## Secrets storage

`src/main/secrets.ts`

- `enc:` + `safeStorage.encryptString` (base64).
- Refuse to seal if encryption is unavailable.
- Legacy `plain:` can still be unsealed (old rows) but must not be written.

List/create/update **never** return values. Unique key → friendly error.

## Charts

No chart library. SVG in `csv-chart.tsx`, data in `lib/chart-data.ts`.

- Infer column kinds (number / date / text).
- Default X = date or first text, Y = first number, kind = line if X is a date else bar.
- `buildPoints` groups by X and **sums** Y.

Embed attrs: `pageId`, `kind`, `x`, `y`.

## Icons

Allow-list in `src/shared/icons.ts` (`ICON_NAMES`, `ICON_COLOR_IDS`, `ICON_ACCENT`). Lucide map: `lib/lucide-icons.tsx`. Unknown DB values are normalized.

## Theming

CSS variables in `main.css`. Light paper / dark ink. `icon-chip-*` for the ten accent colors. `.accent-select` sets `--page-accent` for selection and charts.

## Layout files

- `App.tsx` — sidebar + paper column (tab strip + page)
- Sidebar header is `h-11` to line up with the tab strip
- Page Markdown column: `max-w-3xl px-10` (title `text-[2.2rem]`)
- Code/CSV toolbars: `border-t`, mono label, accent actions
