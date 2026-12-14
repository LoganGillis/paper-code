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
| Script process | `src/main/run-pool.ts`, `src/main/run-host.ts` |
| Script sandbox + prelude | `src/main/sandbox/host.ts`, `sandbox/prelude.ts`, `sandbox/build-prelude.ts` |
| Page resolution (`import`, `$csv`, `$json`) | `src/shared/helpers/csv.ts` |
| Seal / unseal | `src/main/secrets.ts` |
| `$secret` / `$secrets`, redaction | `src/shared/helpers/secret-bag.ts`, `src/shared/redact.ts` |
| Pop-out output window | `src/main/output-window.ts`, `lib/output-popout.ts`, `output-app.tsx` |
| Space export/import, backup | `src/main/transfer.ts`, `src/main/backup-schema.ts`, `src/main/safe-path.ts` |
| Startup migrations | `src/main/migrate.ts`, `src/main/db.ts` |
| Seed + helper demos | `src/main/seed.ts`, `src/main/helper-demos.ts` |
| Workspace state, tabs, virtual pages | `src/renderer/src/lib/workspace.tsx` |
| Guide content | `src/renderer/src/lib/guide.ts` |
| Desk / daily notes | `src/renderer/src/lib/desk.ts`, `desk-blotter.tsx` |
| Markdown + slash | `markdown-editor.tsx` |
| Custom MD nodes | `md-run-block.tsx`, `md-script-run.tsx`, `md-csv-embed.tsx`, `md-chart-embed.tsx`, `md-page-link.tsx` |
| JSON page actions | `lib/json-actions.ts`, `json-preview-dialog.tsx`, `shared/json-text.ts` |
| CSV grid / chart | `csv-editor.tsx`, `csv-chart.tsx`, `lib/chart-data.ts` |
| Completions | `lib/paper-completions.ts`, `shared/helpers/docs.ts` |
| Secrets UI | `secrets-dialog.tsx`, space `ItemMenu` |
| Title bar / tabs | `tab-bar.tsx`, `sidebar.tsx` header (`app-drag`), `titleBarStyle: hiddenInset` |

## Virtual page IDs

- `paper:guide` — built-in Guide, Markdown, read-only, BookOpen / slate
- `paper:desk` — one root Desk, House / slate, always first in the tab strip

`selectPage` must branch on these **before** any database fetch. `validTabs` may keep a guide tab even if its host space is gone. The desk tab is always pinned via `pinDesk`.

## Runner

`run.execute` (main) loads pages and the secrets bag, then `run-pool.ts` forks a short-lived `utilityProcess` per run. Inside it, `sandbox/host.ts` compiles with `sucrase` and runs the code in a fresh `vm` context with no Node built-ins. The process is killed at 8s plus a 500ms grace period, even if it is stuck in async work.

- Helpers come from `sandbox/prelude.ts`, bundled by esbuild into `virtual:sandbox-prelude` at build time. The prelude builds everything from the context's own built-ins.
- The sandbox talks to the host only through one bridge function, and only JSON strings cross it (`sandbox/protocol.ts`). Do not pass host objects or functions into the context.
- Timers are scheduled by the host and fired back into the context.
- `import` / `require` / `$csv` / `$json` resolve by title in the same space. `Space/Title` reaches another space, `Space/Folder/Title` a folder, `Space//Title` the space root. When a bare title matches several pages, the single match in the script's own folder wins; otherwise it throws with the full paths. CSV → `$Table`, JSON → parsed value.
- Injected: `console`, timers, date helpers, `$csv`, `$json`, `$Table`, `$secret` / `$secrets`.
- Secret values are redacted from logs, results, and errors in the sandbox and again in main, and from run history when it is listed.

`$Table` is a **wrapper + Proxy**, not an `Array` subclass (`sort` / `fill` / `concat` clash).

## Completions

- `DATE_ROOTS` / `TABLE_ROOTS` / `SECRET_ROOTS` are separate. Do not treat every `$` as a date.
- `$csv("…")` path completions cannot live behind `ifNotIn(String)` or quotes will block them.

## Native / Prisma

- Prisma 7 client output: `src/generated/prisma` (gitignored).
- SQLite via `better-sqlite3`. Must be rebuilt for the **Electron** ABI, not system Node (`pnpm rebuild:native`). Packaged apps load `resources/better_sqlite3.node` (`nativeBinding` in `db.ts`) — asar stores a 0-byte stub. `before-pack.cjs` rebuilds for the host OS or downloads a matching prebuild when cross-packing Windows from macOS; `after-pack.cjs` copies the binary next to the app resources.
- Electron is ABI 140 as of this writing; a stale Prisma client looks like missing models/fields.
- The app does not run `prisma migrate`. On startup `migrate.ts` applies the SQL in `prisma/migrations`, so every schema change needs a committed migration folder.

## Checks

- `pnpm typecheck` — main and renderer
- `pnpm test:unit` — `tsx --test` plus vitest
- `pnpm test` — the same, plus migration and folder-trash tests run under Electron's Node (`scripts/test-migrate.mjs`)
- `pnpm lint`

## Main-process menu

- Close Tab: `CmdOrCtrl+W` (also `before-input-event` + `paper:close-tab`)
- Close Window: `CmdOrCtrl+Shift+W`
- When sending to `webContents`, check `instanceof BrowserWindow` — `BaseWindow` has no `webContents`.
