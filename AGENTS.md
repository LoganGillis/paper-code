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
- Do not invent extra `$` categories or Guide sections unless asked.
- Do not put secrets back in Settings. They belong on the **space** menu.
- Do not store secret values in the renderer, logs, or localStorage.
- Do not fall back to plaintext if `safeStorage` is unavailable.
- Never run user scripts in main or the renderer. If the script process cannot start, the run fails.
- Only windows passed to `trustRpcWindow` may call RPC. Output windows are never trusted.
- A page's `folderId` and a folder's `parentId` must be in the same space. Main rejects anything else.
- Editors must not reset to their own save coming back. Panes keep their own text (`page-view.tsx`); the editors skip content they emitted (`lib/echo-guard.ts`).
- Grid and menu key handlers act only while their own editor has focus. No window-wide key handling in editors or embeds.
- Windows never navigate. Before a main window closes, main asks the renderer to flush pending saves (`close-flow.ts`, `window.api.onFlushSaves`).
- Virtual pages (`paper:guide`, `paper:desk`, `paper:guide:orders`, `paper:guide:products`, `paper:block/…`) are not in the user tree. Guide sample CSVs are hidden and must keep working after the user deletes seed data. Fullscreen markdown run blocks are `paper:block/{pageId}/{blockId}` and write back into the parent doc.
- The desk is a single **pinned** root tab (icon only, cannot close). Do not create a desk per space.
- Opening a page replaces the current tab unless the user middle-clicks or chooses **Open in new tab**. `⌘1`–`⌘9` skip the desk.
- **Open beside** splits the current tab (one tab, two panes). Drag-reorder uses `pages.move` / `folders.move`. Space export writes `paper.json` plus files; Settings backup is the full app (no secret values). Page **delete** goes to trash (`deletedAt`, 30-day purge). Do not invent `$vars` / `{{}}` until 0.2.
- Renderer HMR does not reload main. After changes to RPC, preload, the sandbox or its prelude, sealing, or window options, restart `pnpm dev`.
- After Prisma schema changes: migrate, `pnpm db:generate`, rebuild native if the client ABI shifted.

## Do not re-introduce

A click-drag **multi-block Markdown selection** (including custom nodes) was added and explicitly reverted. Leave selection as TipTap/ProseMirror default unless the user asks again.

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
| Space export/import, backup | `src/main/transfer.ts`, `src/main/backup-schema.ts`, `src/main/safe-path.ts` |
| Startup migrations, DB lock | `src/main/migrate.ts`, `src/main/db.ts`, `src/main/db-lock.ts` |
| Trash purge, version/run pruning | `src/main/maintenance.ts`, `src/main/page-rules.ts` |
| Close/quit flush | `src/main/close-flow.ts`, preload `onFlushSaves` |
| Page-link remapping (duplicate, import) | `src/main/page-links.ts` |
| Markdown ↔ doc (space export) | `src/shared/markdown-transfer.ts` |
| Fuses, unsigned-Mac updates | `electron-builder.yml`, `src/main/mac-signature.ts`, `docs/release.md` |
| Seed + helper demos | `src/main/seed.ts`, `src/main/helper-demos.ts` |
| Workspace state, tabs, virtual pages | `src/renderer/src/lib/workspace.tsx` |
| Guide content | `src/renderer/src/lib/guide.ts` |
| Desk / daily notes | `src/renderer/src/lib/desk.ts`, `desk-blotter.tsx` |
| Markdown + slash | `markdown-editor.tsx` |
| Custom MD nodes | `md-run-block.tsx`, `md-script-run.tsx`, `md-csv-embed.tsx`, `md-chart-embed.tsx`, `md-page-link.tsx` |
| JSON page actions | `lib/json-actions.ts`, `json-preview-dialog.tsx`, `shared/json-text.ts` |
| CSV grid / chart | `csv-editor.tsx`, `csv-chart.tsx`, `lib/chart-data.ts` |
| Completions, hover, warnings | `lib/intellisense/`, `lib/paper-completions.ts`, `shared/helpers/docs.ts` |
| Secrets UI | `secrets-dialog.tsx`, space `ItemMenu` |
| Title bar / tabs | `tab-bar.tsx`, `sidebar.tsx` header (`app-drag`), `titleBarStyle: hiddenInset` |

## Virtual page IDs

- `paper:guide` — built-in Guide, Markdown, read-only, BookOpen / slate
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
- Injected: `console`, timers, date helpers, `$csv`, `$json`, `$Table`, `$secret` / `$secrets`.
- Secret values, and their JSON-escaped and quoted forms, are redacted from logs, results, and errors in the sandbox and again in main, and from run history when it is listed. A secret that cannot be unsealed is skipped; `$secret` reports it as locked.

`$Table` is a **wrapper + Proxy**, not an `Array` subclass (`sort` / `fill` / `concat` clash).

## Completions

- The engine is `src/renderer/src/lib/intellisense/`: pure modules with no DOM and no CodeMirror view, each with a vitest spec. `lib/paper-completions.ts` only wires them into CodeMirror; `use-intellisense.ts` feeds them the workspace.
- A helper's type comes from `returns` and `args` on its entry in `shared/helpers/docs.ts`. Add a helper there, not in a second list. `columns.spec.ts` runs the real `$Table` to check the column tracking, so a change to `table.ts` that changes columns fails there.
- Native JavaScript comes from `intellisense/native-docs.ts`, which lists only what the sandbox really has.
- Page names resolve with the run-time resolver (`requirePage`), so the editor and a run agree, messages included.
- Only secret **names** reach the editor (`secrets.list`). Never values.
- Warnings are for certain mistakes only. If a type is unknown, or a page is still being read, say nothing.
- `basicSetup`'s own `autocompletion` is off: two configurations cannot both set `override`. Keep every prop of `<CodeMirror>` stable, or the wrapper reconfigures the editor and drops snippet tab stops.

## Native / Prisma

- Prisma 7 client output: `src/generated/prisma` (gitignored).
- SQLite via `better-sqlite3`. Must be rebuilt for the **Electron** ABI, not system Node (`pnpm rebuild:native`). Packaged apps load `resources/better_sqlite3.node` (`nativeBinding` in `db.ts`) — asar stores a 0-byte stub. `before-pack.cjs` rebuilds for the host OS or downloads a matching prebuild when cross-packing Windows from macOS; `after-pack.cjs` copies the binary next to the app resources.
- Electron is ABI 140 as of this writing; a stale Prisma client looks like missing models/fields.
- All database access goes through one lock (`src/main/db-lock.ts`). Use `withTransaction` from `db.ts`, never `$transaction`: a direct call bypasses the lock, and other handlers' writes can land inside it and be rolled back. Inside the callback use `tx`, not `getPrisma()`. Never await a script run or a dialog inside one.
- `PRAGMA user_version` bits: 1 = seeded, 2 = run history scrubbed.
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
