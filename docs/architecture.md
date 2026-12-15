# Architecture

## Processes

```
┌─────────────┐   IPC RPC    ┌──────────────────┐  fork per run  ┌──────────────────┐
│  Renderer   │ ───────────► │  Main            │ ─────────────► │  Script process  │
│  React      │  desktop:rpc │  procedures.ts   │                │  utilityProcess  │
│  TipTap /   │              │  Prisma + SQLite │                │  sucrase+QuickJS │
│  CodeMirror │ ◄─────────── │  safeStorage     │ ◄───────────── │  $ prelude       │
└─────────────┘   results    └──────────────────┘   RunResult    └──────────────────┘
        preload: window.api.invoke, close-tab, flush-saves, output-window IPC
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
| ImageBlob | One image data URL by SHA-256, shared by versions |
| VersionImage | Links a version to the images it uses |
| RunRecord | Past runs of a script page (redacted) |
| Secret | `valueEnc`, unique `(spaceId, key)` |

Dev DB: `prisma/dev.db`. App config path from `app.getConfig()`.

Migrations: the app never runs `prisma migrate`. `getPrisma` calls `applySqlMigrations` (`migrate.ts`), which applies each SQL folder in `prisma/migrations` the database has not recorded yet, one transaction per folder. Packaged apps check both `resources/prisma/migrations` and the copy bundled with main, because an NSIS update can leave old extra resources behind.

`PageSummary` includes `updatedAt` so the desk can sort recent pages. Serializers live in `procedures.ts`.

Version images: before a snapshot is stored, `version-store.ts` swaps each large image data URL for `paper-image:<sha256>` and keeps the data once in `ImageBlob`. Reading a version puts the data back. Blobs no version uses are deleted. `pages.listVersions` returns metadata only; `pages.getVersion` loads one. `user_version` bit 4 marks that older versions were moved over.

Locking: there is one SQLite connection, so every Prisma call waits on one first-in, first-out lock (`db-lock.ts`). `withTransaction` (`db.ts`) holds it for a whole transaction; never call `$transaction` directly. Version history is thinned after each snapshot (newest 200, then hourly for a week, then daily) and each page keeps its newest 50 runs. The trash purge runs at startup and daily (`maintenance.ts`).

First launch: `seedIfEmpty` (`src/main/seed.ts`). Reset the dev database with `pnpm seed`. Do not leave a trailing expression in example scripts.

## Workspace (renderer)

`WorkspaceProvider` is the source of truth for spaces, trees, tabs, the active page, and running ids.

Persistence (`localStorage`):

- `paper.spaceId`
- `paper.activePageId`
- `paper.tabs`
- `paper.openSpaces`
- `paper.beside`
- `paper.besideWidth`
- `paper.pinnedTabs`
- `paper.theme`
- `paper.recentPages`
- `paper.collapsedFolders`
- `paper.csvView.${pageId}`, `paper.chart.${pageId}`, `paper.csvWidths.${pageId}`
- `paper.jsonView.${pageId}`, `paper.jsonIndent`
- `paper.outputDock`, `paper.consoleHeight` (bottom dock height), `paper.outputWidth`, `paper.outputCollapsed`, `paper.outputWrap`, `paper.outputFollow`
- `paper.guideRail`

Bootstrap loads those **once** (`booted` ref) and always `pinDesk` so `paper:desk` is first. Closing real tabs never removes it.

`selectPage` / `openGuide` / `openDesk` / `closeTab` / `openBeside` are the only ways tabs should change. `closeTab` no-ops on the desk. The beside page is not its own tab.

Keep-alive: `PageView` renders a pane per tab so CodeMirror/TipTap do not remount. Inactive panes use `content-visibility: hidden`, so they stay laid out. The beside page is rendered only in the right pane.

### Page tools

`pageTools()` (`lib/page-tools.ts`) is a pure function from a page and a place (`page`, `sidebar`, `tab`, `palette`) to a list of actions. Menus render that list (`page-tool-items.tsx`, `tree-tool-items.tsx`) and the palette searches it; `usePageTools()` runs an action. Dialogs (move, info, convert) open through `openToolDialog()` and are mounted once in `App.tsx`. Actions that read a page call `flushPage(id)` first so pending edits are saved. File work is in main: `app.pickFiles` and `app.exportPage` (`page-files.ts`), `pages.convert` (`shared/page-convert.ts`).

### Tree undo

`lib/tree-history.ts` keeps two stacks of `TreeAction` (`label`, `undo`, `redo`, `spaceId`, `row`), capped at 100. Workspace actions call `record(...)` after the change lands; `undo` and `redo` call RPCs directly so they do not record again. Main supports the reverse steps: `folders.delete` returns what it removed and `folders.restore` puts it back (`tree-undo.ts` validates that input); `pages.restore` takes `archived` and `updatedAt`. The Edit menu's Undo / Redo go through `edit-menu.ts`, which asks the renderer whether the tree has focus and falls back to the native edit.

### Guide pages

The Guide is not in the database. `paper:guide` is the home and `paper:guide/<section>[/<page>]` are subpages (`shared/guide-data.ts`, `isGuidePageId`). The renderer builds each page's doc from `lib/guide/pages/*.ts` and lists them in `lib/guide/nav.ts`; `guide-pane.tsx` adds breadcrumbs, the contents rail, cards, and Previous / Next. Because Guide ids hold slashes, `parseBlockPageId` splits `paper:block/…` on the last `/`.

## Markdown

TipTap StarterKit + Typography + Placeholder + custom nodes. Document is stored as **JSON** (`JSON.stringify(editor.getJSON())`), not markdown text. Empty leftover strings are parsed as a paragraph.

`setRunContext(editor, pageId, spaceId)` is a WeakMap so run blocks know where they are without mutating `editor.storage` (lint).

Rich blocks are defined in `lib/md-schema.ts`, with typed builders in `lib/doc-build.ts` and shared attrs in `shared/markdown-attrs.ts`. Images are data URLs inside the doc; the CSP (`img-src 'self' data: blob:`) keeps remote images from loading.

Space export (`shared/markdown-transfer.ts`) writes each Markdown page as a `.md` file and reads it back to an equivalent doc. Custom blocks are directives with quoted values (`:::paper-run{language="typescript" id="b1"}`, `paper-csv`, `paper-chart`, `paper-script`); inline page links are `[Title](paper://page/<id>)`; underline and colours are inline HTML. Rich blocks use GitHub Markdown where it exists (task lists, tables, `> [!NOTE]` callouts, `$` math) and HTML or `paper-columns` / `paper-toc` directives where it does not. Older exports (unquoted directives, `paper://<id>`) still import. `paper.json` carries each page's id, title and order so links and order survive.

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
4. The prelude (`sandbox/prelude.ts`, bundled by esbuild into `virtual:sandbox-prelude`, strict mode) runs first in that context and installs `console`, timers, `require` (cached per run), `$csv`, `$json`, `$Table`, `$fmt`, the date helpers, and `$secret` / `$secrets`, all built from the context's own built-ins.
5. The prelude reaches the host through one bridge function, and only strings cross it (`sandbox/protocol.ts`): load a page, log, save a page, set or clear a timer, finish. Timers live on the host and fire back into the context.
6. An interrupt handler stops the run at 8s, including loops in promise jobs and timers, and the logs so far are kept. `run-pool.ts` kills the process 1.5s later if it has not answered.
7. Output is capped (`shared/run-limits.ts`): 2000 log lines, 1 MB in total, 10 KB per message, 1000 table rows. The host rebuilds the result field by field, and main applies `limitRunResult` again to whatever the process sends back.

Saving pages: `$csv.save` / `$json.save` send a `save` op. The sandbox checks it (`checkSave`, `SaveSink`) and returns the saves with the result. Main checks and redacts them again (`run-saves.ts`) and, only after a run without an error, writes them in one `withTransaction` into the script's space and folder: a live, unlocked page with the same title and type is replaced (its old text kept as a version), otherwise a page is created. Limits: 20 pages, 2M characters a page, 8M a run, titles 1–120 characters. Guide runs log what they would save instead. The renderer then calls `reloadSavedPages`, which refreshes the tree and cached pages and bumps `pageReloads`; open panes reload only on that bump, so the echo guard still holds.

Known gap: an unhandled promise rejection is not reported (the QuickJS binding does not expose its rejection tracker).

The result is the last expression, else `module.exports.default`, else the exports, awaited if it is a thenable. `console.log` of a `$Table` or an object also sends a table or a plain tree for the output panel.

Resolution (`shared/helpers/csv.ts`): `import` / `require` / `$csv` / `$json` match titles in the **same space**. `Space/Title` reaches another space, `Space/Folder/Title` a folder, `Space//Title` the space root. A bare title that matches several pages resolves to the one in the script's own folder; otherwise it throws with each full path. CSV → `$Table`, JSON → parsed value, JS/TS → `module.exports`.

Secrets bag: current space always; other spaces only if `secretsExposed`. Current space wins key collisions. `$secrets` inspect/toJSON shows names only. Secret values (3+ characters) are replaced with `$secret(NAME)` in logs, results, and errors, in the script process and again in main, before a run is stored or shown. Transformed values (sliced, encoded) cannot be caught.

Script output docks bottom, left, or right in the pane (`output-panel.tsx`, `lib/output-dock.ts`), or pops out into its own window (`output-window.ts`, `?paper=output`). That window only receives snapshots of a run; it cannot call RPC. Its dock menu sends `paper:output-dock-side` to main, which checks the side with `isDockSide` (`shared/output-dock.ts`) and forwards it to the owner window.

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
- `buildSeries` groups by X and combines each Y column by `aggregate` (default **sum**).
- `aggregate` can be `sum`, `count`, `avg`, `min`, or `max`; several series are allowed. Kinds: bar, line, area, pie, donut, scatter, with `stacked` and `horizontal` for bars.
- Copy image draws the SVG to a canvas through a data URL (`lib/chart-image.ts`) so the image policy allows it.

Embed attrs: `pageId`, `kind`, `x`, `y`, `series` (JSON list), `aggregate`, `stacked`, `horizontal` (`'true'` or empty).

## Icons

Allow-list in `src/shared/icons.ts` (`ICON_NAMES`, `ICON_COLOR_IDS`, `ICON_ACCENT`). Lucide map: `lib/lucide-icons.tsx`. Unknown DB values are normalized.

## Theming

CSS variables in `main.css`. Light paper / dark ink. `icon-chip-*` for the ten accent colors. `.accent-select` sets `--page-accent` for selection and charts.

## Layout files

- `App.tsx` — sidebar + paper column (tab strip + page)
- Sidebar header is `h-11` to line up with the tab strip
- Page Markdown column: `max-w-3xl px-10` (title `text-[2.2rem]`)
- Code/CSV toolbars: `border-t`, mono label, accent actions
