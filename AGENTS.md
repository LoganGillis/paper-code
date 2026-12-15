# Agent notes

Read this before changing Paper. Longer product and architecture notes live in `docs/`.

## What this is

An Electron desktop notebook (`electron-vite`). Not Next.js. Not a web SaaS.

- **Main** (`src/main`) — window, menu, Prisma/SQLite, RPC, secret sealing, script process pool
- **Script process** (`src/main/run-host.ts` + `src/main/sandbox/`) — Electron `utilityProcess`, one per run
- **Preload** (`src/preload`) — `window.api.invoke` plus output-window IPC
- **Renderer** (`src/renderer`) — React UI; the same bundle serves the pop-out output window (`?paper=output`)
- **Shared** (`src/shared`) — types, page types, CSV parse, page resolution, `$` helpers, icons

Page types: `markdown`, `javascript`, `typescript`, `csv`, `json` (`src/shared/page-types.ts`).

Adding an RPC method takes four edits: the type on `AppApi` (`src/shared/api.ts`), the handler in `src/main/procedures.ts`, the path in `RPC_PATHS` (`src/shared/rpc-paths.ts`), and the `api.*` wrapper in `src/renderer/src/lib/rpc.ts`. Typecheck fails if `RPC_PATHS` misses one.

## Rules of the house

- Match existing UI: quiet paper chrome, shadcn/Radix, space/page **icon accent**, official `Button` / `Kbd` / `KbdGroup`.
- Keep comments short and only for non-obvious constraints. No narrative comments.
- Do not invent extra `$` categories or Guide sections unless asked. `$fmt` and the current Guide sections (`lib/guide/nav.ts`) exist; add to them, do not add new ones.
- Do not put secrets back in Settings. They belong on the **space** menu.
- Do not store secret values in the renderer, logs, or localStorage.
- Do not fall back to plaintext if `safeStorage` is unavailable.
- Never run user scripts in main or the renderer. If the script process cannot start, the run fails.
- Only windows passed to `trustRpcWindow` may call RPC. Output windows are never trusted.
- A page's `folderId` and a folder's `parentId` must be in the same space. Main rejects anything else.
- Editors must not reset to their own save coming back. Panes keep their own text (`page-view.tsx`); the editors skip content they emitted (`lib/echo-guard.ts`).
- Grid and menu key handlers act only while their own editor has focus. No window-wide key handling in editors or embeds.
- Windows never navigate. Before a main window closes, main asks the renderer to flush pending saves (`close-flow.ts`, `window.api.onFlushSaves`).
- Virtual pages (`paper:guide`, `paper:guide/…`, `paper:desk`, `paper:guide:orders`, `paper:guide:products`, `paper:block/…`) are not in the user tree. Guide sample CSVs are hidden and must keep working after the user deletes seed data. Fullscreen markdown run blocks are `paper:block/{pageId}/{blockId}` and write back into the parent doc.
- The desk is a single **pinned** root tab (icon only, cannot close). Do not create a desk per space.
- Opening a page replaces the current tab unless the user middle-clicks or chooses **Open in new tab**. `⌘1`–`⌘9` skip the desk.
- **Open beside** splits the current tab (one tab, two panes). Drag-reorder uses `pages.move` / `folders.move`. Space export writes `paper.json` plus files; Settings backup is the full app (no secret values). Page **delete** goes to trash (`deletedAt`, 30-day purge). Do not invent `$vars` / `{{}}` until 0.2.
- Renderer HMR does not reload main. After changes to RPC, preload, the sandbox or its prelude, sealing, or window options, restart `pnpm dev`.
- Every page action comes from `pageTools()` (`lib/page-tools.ts`), run through `usePageTools()`. Add actions there, not in a menu. Tool dialogs open with `openToolDialog()` (`lib/tool-dialogs.ts`), mounted once in `App.tsx`. An action that reads a page calls `flushPage(id)` (`lib/page-panes.ts`) first.
- A sidebar change records undo with `record({ label, undo, redo, spaceId, row })` from `useWorkspace()` after the change lands. `undo` / `redo` call RPCs directly, not workspace actions (those record again). Helpers in `lib/tree-actions.ts`. Delete forever, delete space, and secrets are not undoable.
- Trashing a folder does not confirm; the Undo toast replaces the dialog. Delete forever still confirms.
- Images never load from the network (CSP `img-src 'self' data: blob:`). Image blocks hold data URLs.
- After Prisma schema changes: migrate, `pnpm db:generate`, rebuild native if the client ABI shifted.

## Do not re-introduce

A click-drag **multi-block Markdown selection** (including custom nodes) was added and explicitly reverted. Leave selection as TipTap/ProseMirror default unless the user asks again. Dragging one block by its handle (`md-block-handle.tsx`) is allowed and is not that.

## Where things live

| Concern | Start here |
| --- | --- |
| Window, menu, Cmd+W, app name | `src/main/index.ts` |
| Auto-update | `src/main/updates.ts`, Settings → Updates |
| Installers / identity | `electron-builder.yml`, `docs/release.md` |
| RPC handlers | `src/main/procedures.ts` |
| RPC allow-list, sender trust | `src/shared/rpc-paths.ts`, `src/main/rpc.ts`, `src/main/rpc-dispatch.ts` |
| Lock / trash / move rules | `src/main/page-rules.ts`, `src/shared/locks.ts` |
| Script process | `src/main/run-pool.ts`, `src/main/run-host.ts`, `src/shared/run-limits.ts` |
| Script sandbox + prelude | `src/main/sandbox/host.ts`, `sandbox/prelude.ts`, `sandbox/build-prelude.ts` |
| Page resolution (`import`, `$csv`, `$json`) | `src/shared/helpers/csv.ts` |
| Seal / unseal | `src/main/secrets.ts` |
| `$secret` / `$secrets`, redaction | `src/shared/helpers/secret-bag.ts`, `src/shared/redact.ts` |
| Pop-out output window | `src/main/output-window.ts`, `lib/output-popout.ts`, `output-app.tsx` |
| Output panel, docks, header tools | `output-panel.tsx`, `output-tools.tsx`, `output-inline.tsx`, `lib/output-dock.ts`, `lib/output-prefs.ts`, `src/shared/output-dock.ts` |
| Pages a run saves | `src/main/run-saves.ts`, `src/shared/helpers/pages.ts` |
| Page tools, menus, dialogs | `lib/page-tools.ts`, `lib/use-page-tools.ts`, `page-tool-items.tsx`, `tree-tool-items.tsx`, `page-tool-dialogs.tsx` |
| Convert, export, import files | `src/shared/page-convert.ts`, `src/shared/page-formats.ts`, `src/shared/import-files.ts`, `src/main/page-files.ts` |
| Command palette | `search-dialog.tsx`, `lib/palette.ts` |
| Sidebar keyboard, undo | `tree-focus.tsx`, `lib/tree-keys.ts`, `lib/tree-nav.ts`, `lib/tree-history.ts`, `lib/tree-actions.ts`, `src/main/tree-undo.ts`, `src/main/edit-menu.ts` |
| Shortcuts sheet | `lib/shortcuts.ts` |
| Space export/import, backup | `src/main/transfer.ts`, `src/main/backup-schema.ts`, `src/main/safe-path.ts` |
| Startup migrations, DB lock | `src/main/migrate.ts`, `src/main/db.ts`, `src/main/db-lock.ts` |
| Trash purge, version/run pruning | `src/main/maintenance.ts`, `src/main/page-rules.ts` |
| Close/quit flush | `src/main/close-flow.ts`, preload `onFlushSaves` |
| Page-link remapping (duplicate, import) | `src/main/page-links.ts` |
| Markdown ↔ doc (space export) | `src/shared/markdown-transfer.ts` |
| Fuses, unsigned-Mac updates | `electron-builder.yml`, `src/main/mac-signature.ts`, `docs/release.md` |
| Seed + helper demos | `src/main/seed.ts`, `src/main/helper-demos.ts` |
| Workspace state, tabs, virtual pages | `src/renderer/src/lib/workspace.tsx` |
| Guide | `src/renderer/src/lib/guide/` (`nav.ts`, `content.ts`, `pages/*.ts`), `guide-pane.tsx`, `guide-nav.tsx`, `src/shared/guide-data.ts` |
| Desk / daily notes | `src/renderer/src/lib/desk.ts`, `desk-blotter.tsx` |
| Markdown + slash | `markdown-editor.tsx`, `lib/slash-items.ts`, `lib/md-schema.ts`, `lib/doc-build.ts` |
| Block handle, block keys, selection toolbar | `md-block-handle.tsx`, `lib/block-actions.ts`, `lib/block-shortcuts.ts`, `md-selection-bubble.tsx` |
| Page header (breadcrumbs, cover, meta) | `page-breadcrumbs.tsx`, `page-cover.tsx`, `lib/page-meta.ts`, `lib/page-cover.ts` |
| Images in docs, version image store | `lib/image-data.ts`, `lib/image-insert.ts`, `src/main/version-store.ts` |
| Custom MD nodes | `md-run-block.tsx`, `md-script-run.tsx`, `md-csv-embed.tsx`, `md-chart-embed.tsx`, `md-page-link.tsx` |
| JSON page | `json-pane.tsx`, `json-tree.tsx`, `json-tools.tsx`, `lib/json-actions.ts`, `lib/json-tree.ts`, `shared/json-text.ts` |
| CSV grid / chart | `csv-pane.tsx`, `csv-editor.tsx`, `csv-tools.tsx`, `grid-menu.tsx`, `lib/csv-ops.ts`, `csv-chart.tsx`, `lib/chart-data.ts`, `lib/chart-image.ts` |
| Completions, hover, warnings | `lib/intellisense/`, `lib/paper-completions.ts`, `lib/intellisense/use-intellisense.ts`, `shared/helpers/docs.ts` |
| Secrets UI | `secrets-dialog.tsx`, space `ItemMenu` |
| Title bar / tabs | `tab-bar.tsx`, `sidebar.tsx` header (`app-drag`), `titleBarStyle: hiddenInset` |

## Virtual page IDs

- `paper:guide` — built-in Guide home, read-only, BookOpen / slate
- `paper:guide/<section>[/<page>]` — Guide subpages, lowercase hyphenated slugs. `isGuidePageId` covers the home and subpages; the sample tables `paper:guide:orders` / `paper:guide:products` (colon) are not Guide pages. Guide pages may open beside.
- `paper:block/{pageId}/{blockId}` — split on the **last** `/` (`parseBlockPageId`), since Guide ids hold slashes
- `paper:desk` — one root Desk, House / slate, always first in the tab strip

`selectPage` must branch on these **before** any database fetch. `validTabs` may keep a guide tab even if its host space is gone. The desk tab is always pinned via `pinDesk`.

## Runner

`run.execute` (main) loads pages and the secrets bag, then `run-pool.ts` forks a short-lived `utilityProcess` per run (at most 3 at once, 6 queued, minimal env). Inside it, `sandbox/host.ts` compiles with `sucrase` and runs the code in **QuickJS** (`quickjs-emscripten`, WebAssembly) on a worker thread: no Node realm, no `Intl`. The run is interrupted at 8s, even inside promise jobs and timers, and the process is killed 1.5s later if it has not answered.

- Do not move scripts back to `node:vm`: host-realm errors (dynamic `import()`, stack formatting) leak the host `Function` and escape it.
- Helpers in `src/shared/helpers` run inside QuickJS. Do not use `Intl`, locale options, or Node APIs there.
- Output is capped (`src/shared/run-limits.ts`) in the script process and again in main with `limitRunResult`. Main never trusts the reply's shape.

- Helpers come from `sandbox/prelude.ts`, bundled by esbuild into `virtual:sandbox-prelude` at build time. The prelude builds everything from the context's own built-ins.
- The sandbox talks to the host only through one bridge function, and only JSON strings cross it (`sandbox/protocol.ts`). Do not pass host objects or functions into the context.
- Timers are scheduled by the host and fired back into the context.
- `require` caches each page per run; a cycle sees partial exports.
- `import` / `require` / `$csv` / `$json` resolve by title in the same space. `Space/Title` reaches another space, `Space/Folder/Title` a folder, `Space//Title` the space root. When a bare title matches several pages, the single match in the script's own folder wins; otherwise it throws with the full paths. CSV → `$Table`, JSON → parsed value.
- Injected: `console`, timers, date helpers, `$csv`, `$json`, `$Table`, `$fmt`, `$secret` / `$secrets`.
- `$csv.save(name, data)` / `$json.save(name, value)` use the bridge op `save`. Checked in the sandbox (`checkSave`, `SaveSink`), checked and redacted again in main (`run-saves.ts`), and written in one `withTransaction` only after a clean run. Same space and folder as the script; a live, unlocked page of the same title and type is replaced (old text kept as a version), else created. Limits (`run-limits.ts`): 20 pages, 2M characters a page, 8M a run, titles 1–120. Guide runs only log what they would save.
- After a saving run the renderer calls `reloadSavedPages`, which bumps `pageReloads`. Panes reload saved text only on that bump.
- Secret values, and their JSON-escaped and quoted forms, are redacted from logs, results, and errors in the sandbox and again in main, and from run history when it is listed. A secret that cannot be unsealed is skipped; `$secret` reports it as locked.

`$Table` is a **wrapper + Proxy**, not an `Array` subclass (`sort` / `fill` / `concat` clash).

## Completions

- The engine is `src/renderer/src/lib/intellisense/`: pure modules with no DOM and no CodeMirror view, each with a vitest spec. `lib/paper-completions.ts` only wires them into CodeMirror; `use-intellisense.ts` feeds them the workspace.
- A helper's type comes from `returns` and `args` on its entry in `shared/helpers/docs.ts`. Add a helper there, not in a second list. `columns.spec.ts` runs the real `$Table` to check the column tracking, so a change to `table.ts` that changes columns fails there.
- Native JavaScript comes from `intellisense/native-docs.ts`, which lists only what the sandbox really has.
- Page names resolve with the run-time resolver (`requirePage`), so the editor and a run agree, messages included.
- Members after a dot (`$csv.save`, `$fmt.money`, `$Table.from`) come from `helperStatics()` in `docs.ts`. `$fmt` is its own list (`FORMAT_GLOBALS`), apart from the date, table, and secret helpers.
- Only secret **names** reach the editor (`secrets.list`). Never values.
- Warnings are for certain mistakes only. If a type is unknown, or a page is still being read, say nothing.
- `basicSetup`'s own `autocompletion` is off: two configurations cannot both set `override`. Keep every prop of `<CodeMirror>` stable, or the wrapper reconfigures the editor and drops snippet tab stops.

## Native / Prisma

- Prisma 7 client output: `src/generated/prisma` (gitignored).
- SQLite via `better-sqlite3`. Must be rebuilt for the **Electron** ABI, not system Node (`pnpm rebuild:native`). Packaged apps load `resources/better_sqlite3.node` (`nativeBinding` in `db.ts`) — asar stores a 0-byte stub. `before-pack.cjs` rebuilds for the host OS or downloads a matching prebuild when cross-packing Windows from macOS; `after-pack.cjs` copies the binary next to the app resources.
- Electron is ABI 140 as of this writing; a stale Prisma client looks like missing models/fields.
- All database access goes through one lock (`src/main/db-lock.ts`). Use `withTransaction` from `db.ts`, never `$transaction`: a direct call bypasses the lock, and other handlers' writes can land inside it and be rolled back. Inside the callback use `tx`, not `getPrisma()`. Never await a script run or a dialog inside one.
- `PRAGMA user_version` bits (`db-flags.ts`): 1 = seeded, 2 = run history scrubbed, 4 = version images moved to `ImageBlob`.
- Version text stores large images as `paper-image:<sha256>`; the data lives once in `ImageBlob`, linked by `VersionImage` (`version-store.ts`). `pages.listVersions` returns metadata only; load one with `pages.getVersion`.
- The app does not run `prisma migrate`. On startup `migrate.ts` applies the SQL in `prisma/migrations`, so every schema change needs a committed migration folder.

## Checks

- `pnpm typecheck` — main and renderer
- `pnpm test:unit` — `tsx --test` plus vitest
- `pnpm test` — the same, plus the database tests (`src/main/*.test.ts`) run under Electron's Node (`scripts/test-migrate.mjs`, stubs in `src/main/test-support/`)
- `pnpm lint`

## Main-process menu

- Close Tab: `CmdOrCtrl+W` (also `before-input-event` + `paper:close-tab`)
- Close Window: `CmdOrCtrl+Shift+W`
- When sending to `webContents`, check `instanceof BrowserWindow` — `BaseWindow` has no `webContents`.
