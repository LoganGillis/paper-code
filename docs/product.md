# Product

Paper is a local notebook: spaces, folders, pages. The metaphor is a **desk**, not a browser.

## Spaces and tree

- A **space** is a workspace (icon + color, its own secrets).
- Folders nest. Pages live in a folder or at the space root.
- Sidebar: search (`⌘K`), create space, tree, Guide book (bottom-left), Settings (bottom-right).
- Space **•••** and right-click: new page types, **Secrets**, duplicate, copy, delete.
- Hover a row: type badge swaps for the item menu / close control.
- Type badges stay muted. Icon chips use the item’s color.
- Drag pages and folders to reorder or move them. Drop files on the sidebar to import them.
- Folder open state persists (`paper.collapsedFolders`).

### Sidebar keyboard

Keys act only while a tree row, or a menu opened from one, has focus.

- Arrows move. Left/Right collapse, expand, or go to the parent or first child. Home/End, type-ahead.
- Enter opens, `⌘↩` opens in a new tab, `⌥↩` opens beside.
- F2 (or `⇧↩` on Mac) renames, Esc cancels.
- Delete / `⌘⌫` moves to trash. In the trash view it deletes forever, after a confirm.
- `⌘D` duplicates and keeps focus in the tree. `⌘C` / `⌘X` / `⌘V` copy, cut, and paste within a space.
- `⌥↑` / `⌥↓` reorder. Shift+F10 or the Menu key opens the context menu.

### Undo

- `⌘Z` / Ctrl+Z undoes the last sidebar change; `⌘⇧Z`, Ctrl+Y, or Ctrl+Shift+Z redoes. 100 steps. A toast says "Undone: …".
- Covers create, rename, move, reorder, drag, trash and restore (folders with their contents), duplicate, paste, archive, icon and color, lock, convert, Move to…, and import.
- Undoing a create, duplicate, or paste moves the new item to trash.
- Not undoable: delete forever, delete space, secrets.
- Trashing a folder does not ask first; the Undo toast is the way back.
- Edit → Undo / Redo reaches the tree when it has focus.

## Window chrome

- Native title bar is hidden (`titleBarStyle: hiddenInset` on macOS).
- Traffic lights sit in the sidebar header. Search is padded so it does not crowd them (`pl-[92px]` on Mac).
- Tabs live in that same top strip on the paper side — compact pills, not hanging folders.
- The strip is `-webkit-app-region: drag`; tabs and buttons are `no-drag`.
- The tab strip stays visible with no pages open so the desk does not jump.
- Double-click empty chrome zooms the window (macOS).

## Tabs and pages

- Multi-space tabs. Keep-alive panes (no remount flicker). Preserve editor focus when switching with the keyboard. Background tabs stay laid out (`content-visibility: hidden`), not `display: none`.
- Clicking a page **replaces** the current tab. Right-click **Open in new tab**, middle-click, or `⌘`-click to add one. Middle-click a tab to close it.
- `⌘1`–`⌘9` switch **user** tabs (desk is skipped). `⌘W` closes a **tab**, not the window.
- The desk is a permanently pinned icon tab on the left of the strip. It cannot be closed.
- Right-click a tab: pin or unpin (a pinned tab is not replaced by a later click), open beside, close, close other tabs, close tabs to the right, close all tabs.
- **Open beside** splits the current tab: one tab, two panes. The tab shows both titles; click a half to focus that pane. Tab **X** closes the pair. `⌘W` unsplits first, then closes the remaining page.
- Pages can be **archived**. Sidebar archive icon (next to Guide) toggles that view. **Delete** moves a page to trash (30 days, then gone). Trash is the bin icon next to Archive.
- Settings → Data exports a full Paper backup (`paper-backup.json`) with no secret values. Space-level export still writes a folder of files.
- Selection color is a translucent wash of the **page** accent (`--page-accent`).
- Find/replace on code pages uses the custom FindBar, not CodeMirror’s default panel. Markdown pages support ⌘F / Ctrl+F.
- `⌘S` snapshots and flashes Saved.

## Command palette

- `⌘K` searches pages and commands. `⌘⇧P`, or a leading `>`, lists commands only.
- `↩` opens a page in the current tab, `⌘↩` in a new tab.
- Guide pages are listed as "Guide: …".

## Page tools

One list of actions per page, shown in the page **•••** menu, the sidebar row menu, the tab menu, and the palette. Each place leaves out what it already offers.

- Open: in new tab, beside, the page it is in.
- Duplicate. **Convert to** another type: a copy titled "<title> copy", numbered when that is taken.
- **Copy as**: Markdown, plain text, CSV, TSV, JSON, Markdown table, path, or an import line, depending on the type.
- **Export as**: a save dialog; main writes the file.
- **Move to…**, **Page info**, version history, run history (scripts), lock, spellcheck, archive, trash, restore, delete forever.
- New pages: **Open CSV or JSON** from the new-page menu, import many files at once (`.csv .tsv .json .md .markdown .txt .js .mjs .cjs .ts`) by picker or drop on the sidebar, or a page from the clipboard. Up to 25 MB a file and 256 MB a batch.
- A Shortcuts sheet lists the main keys.

## Desk

One root desk for the whole app. Pinned as an icon-only House tab (slate). Not in the sidebar tree.

- Today’s date as the page title, weekday and clock underneath.
- Week stamps (Monday start). Today has a border. Days are not buttons.
- Ruled capture line: Enter creates a Markdown page in the current space.
- Recent list: last-updated pages across all spaces.

Virtual id `paper:desk`. Not in the DB. Cannot be closed (`⌘W` is a no-op on it).

## Guide

Book button, bottom-left of the sidebar. It opens the Guide home, or focuses a Guide tab that is already open. Guide pages are read-only Markdown.

- A handbook of the whole app in 22 pages: Getting started; Writing (Blocks, Links and sub-pages, Formatting); Tables (Charts); JSON pages; Scripts (Loading pages, Output and history); `$` helpers (Dates, Tables, JSON, Saving pages, Formatting, Secrets); Page tools; Keyboard; Data and privacy.
- Each page has breadcrumbs, Previous / Next links, and cards for its child pages. A contents rail shows when the pane is at least 960px wide, otherwise a contents popover. The rail can be hidden (`paper.guideRail`).
- Links: click opens in the same tab, `⌘`-click or middle-click in a new tab, right-click to open beside. Guide pages can open beside.
- Ids: `paper:guide` home, `paper:guide/<section>[/<page>]` subpages. Sample tables are hidden Guide CSVs (`paper:guide:orders`, `paper:guide:products`) so examples still run after the user deletes seed pages.
- Runnable examples run against those tables. A Guide run that saves pages only logs what it would save.

## Markdown

TipTap. Live, like Notion.

### Page header

Breadcrumbs, an optional cover (a palette color, stored on the doc), a large icon, the title, and "Edited … · N words". Title and icon are locked on the Guide.

### Blocks

- Text, headings, quote, divider, bulleted / numbered / to-do lists, toggles (`details`, also as toggle headings), callouts (note, tip, warning, danger), tables, code blocks with a language picker and highlighting (26 languages), images, 2–4 columns, inline and block math, table of contents, inline dates, sub- and superscript.
- Images are stored in the doc: scaled to 1600px on the long edge and re-encoded as WebP under about 350 KB. Files over 25 MB and SVG are refused. Remote images never load.
- Paper blocks:

| Node | File | Notes |
| --- | --- | --- |
| `runnableCode` | `md-run-block.tsx` | JS/TS, CodeMirror, Run with page accent. Maximize opens it as a virtual code page (`paper:block/…`) with a back link. Inline output has copy, clear, and collapse. |
| `scriptRun` | `md-script-run.tsx` | Runs a JS/TS page (a play control, not inline source) |
| `csvEmbed` | `md-csv-embed.tsx` | Full CSV editor (same as the page) |
| `chartEmbed` | `md-chart-embed.tsx` | Chart a CSV page (`kind`, `x`, `y`, `series`, `aggregate`, `stacked`, `horizontal`) |
| `pageLink` | `md-page-link.tsx` | Inline link chip |

### Slash menu

`/` opens a grouped menu that scrolls in place and opens upward near the bottom of the pane.

- **Basic**: text, headings 1–3, quote, callout, code block, divider, block and inline equation, date.
- **Lists**: bulleted, numbered, to-do, toggle list, toggle headings 1–3.
- **Media**: image, table.
- **Layout**: 2, 3, or 4 columns, table of contents.
- **Paper**: runnable script, run a page, CSV preview, chart, page link, sub-page. Sub-page creates "Untitled" next to the page and links it.

Also: `[[` wiki page picker. Input rules: `[] ` makes a to-do, `$$x$$` inline math, `$$$x$$$` block math, plus the usual Markdown shortcuts.

### Block handle and selection

- Hovering a block shows a handle (`⋮⋮`) and `+`. Drag the handle to move that one block. Click it for the block menu: turn into, color, duplicate, move, delete.
- Selecting text shows a formatting toolbar above the selection, or below it when the pane would cut it off. Right-click selected text for formatting, colors, and spell suggestions.
- Empty blocks show their own placeholder.
- Block-level click-drag multi-select was tried and **removed**. Single-block drag by the handle is not that.

### Markdown export

Space export writes GitHub Markdown: `- [ ]` tasks, GFM tables (with a `<!-- paper-table … -->` comment when needed), `> [!NOTE]` style callouts, `<details>`, images as data URLs with caption and size, `$…$` / `$$` math, `<time>`, `<sub>` / `<sup>`, `::::paper-columns`, `:::paper-toc`. Covers are lost in Markdown export.

Compact TipTap is used for code/CSV **descriptions** only (no custom nodes).

## Code pages

CodeMirror 6. Each run gets its own isolated script process (Sucrase + QuickJS), never main.

- Run button uses `RUN_ACCENT[page.iconColor]`.
- Output is selectable. `console.log` prints `$Date` as a readable string, not `$time(…)`.
- Completions follow the data: page names, a table's columns and their values, JSON keys, a script's exports, secret names, `$` helpers, and standard JS, each with a short description. Typing a page's name offers to import it. Signature help, hover, and quiet warnings (unknown page, column, secret, or date unit) use the same types. See `docs/helpers.md`. Script font is slightly small.
- `$csv.save` / `$json.save` write pages after a clean run, next to the script. The output lists the saved pages with their icons.

### Output panel

- Docks bottom, left, or right, or pops out into its own window. The choice and sizes are app-wide (`paper.outputDock`, `paper.consoleHeight`, `paper.outputWidth`). A pane too narrow for a side dock (under 587px) shows it at the bottom without changing the choice.
- `⌘J` / Ctrl+J collapses or expands it, only while focus is in that page's editor or output.
- Header: status (start, duration, counts), level filter, wrap, stick to bottom, copy all, save as a page ("<script> result" or "<script> output"), clear. Wrap, follow, and collapsed persist (`paper.outputWrap`, `paper.outputFollow`, `paper.outputCollapsed`).
- The pop-out window has the same tools except save, and a dock menu to bring it back.

## CSV pages

Virtualised grid. Toolbar: **Table / Chart**.

- Column menu (sort, insert, delete, and more), resize and auto-fit (`paper.csvWidths.<id>`), row operations, a row gutter, selection stats, and grid undo.
- Tools menu: use first row as header and back, transpose, trim spaces, remove duplicate rows, remove empty rows and columns, add row numbers.
- `⌘F` find and replace, `⇧⌘L` filter row.
- Keys act only while the grid has focus: Alt+↓ column menu, Shift+F10 context menu, Alt+Shift+arrows move rows or columns, Shift+Space selects rows, Ctrl+Space columns, Enter / F2 edit, `⌘Z` / `⌘⇧Z` / `⌘Y`.

Charts: bar, stacked, horizontal, line, area, pie, donut, scatter. Several series, an aggregate (sum, count, average, min, max), and **Copy image**. Dates default to line. Accent follows the page. Last view and settings persist in `localStorage` (`paper.csvView.*`, `paper.chart.*`).

Markdown `/chart` embeds the same renderer, pointing at a CSV page in the space.

Sample data (seeded if missing): `Data/{orders,products,employees}` and `Helpers/{dates,csv,…}`. Helper demos are ensured at startup — if you do not see them, an old Electron process may still be running.

## JSON pages

Three views: **Text**, **Tree**, **Table** (`paper.jsonView.<id>`). A status line shows whether the JSON is valid and the path at the cursor or selected node, with a copy button.

- **Paste** reads the clipboard. Valid JSON goes in formatted. JSON that only parses loosely opens a preview first. Table-shaped text can become a new CSV page instead. Anything else offers **Paste as text**.
- **Format** (indent 2, 4, or tabs) jumps to where invalid JSON breaks, and asks first when formatting would change the meaning.
- Tools: minify, sort keys, escape, unescape. `⌥⇧F` format, `⌥⇧M` minify, `⌥⇧S` sort keys, while the text or tree has focus.
- Paste and Format show an **Undo** toast that only applies while the text is still what they wrote.
- Scripts read a JSON page with `$json("name")` or `import data from "name"`.

## Secrets

Space **••• → Secrets**, not Settings.

- Names only in the UI. Values sealed with `safeStorage` (OS keychain). No plaintext fallback.
- Peek only the value you are about to save. Replace never shows the old value.
- Scripts: `$secret("API_KEY")` or `$secrets.API_KEY`. Logging `$secrets` prints **names**.
- **Expose to other spaces** is off by default. If on, other spaces can read these keys; the current space wins collisions.

## Settings

- **Appearance**: system / light / dark.
- **Data**: export or import a full Paper backup (no secret values).
- **Updates**: current version, check for updates, restart to update.

No secrets here; they live on the space menu.

## Shortcuts

`⌘` is Ctrl on Windows and Linux. Editor and grid keys act only while that editor has focus.

### Anywhere

| Keys | Action |
| --- | --- |
| `⌘K` | Search pages and commands (in Markdown with text selected: link) |
| `⌘⇧P` | Commands only |
| `⌘S` | Snapshot save |
| `⌘F` | Find in the page |

### Tabs

| Keys | Action |
| --- | --- |
| `⌘W` | Close tab (unsplits a split tab first) |
| `⌘⇧W` | Close window |
| `⌘0` | Desk |
| `⌘1`–`⌘8` | Switch tab (desk skipped) |
| `⌘9` | Last tab |
| `⌘`-click, middle-click | Open in a new tab |

### Palette

| Keys | Action |
| --- | --- |
| `>` first | Commands only |
| `⌘↩` | Open the page in a new tab |

### Sidebar tree

| Keys | Action |
| --- | --- |
| Arrows, Home, End, letters | Move, collapse/expand, type-ahead |
| `↩` / `⌘↩` / `⌥↩` | Open / in new tab / beside |
| F2, `⇧↩` (Mac) | Rename |
| Delete, `⌘⌫` | Move to trash (delete forever in trash view) |
| `⌘D` | Duplicate |
| `⌘C` / `⌘X` / `⌘V` | Copy / cut / paste within a space |
| `⌥↑` / `⌥↓` | Reorder |
| `⌘Z` / `⌘⇧Z`, Ctrl+Y | Undo / redo |
| Shift+F10, Menu | Context menu |

### Markdown

| Keys | Action |
| --- | --- |
| `/` | Slash menu |
| `[[` | Page link picker |
| `⌘K` | Link the selection, or edit the link at the caret |
| `⌘`-click | Open a link |
| `⌘,` / `⌘.` | Subscript / superscript |
| `⌘⇧↑` / `⌘⇧↓` | Move block |
| `⌘/` | Block menu |
| `⌘D` | Duplicate block |
| Tab / `⇧Tab` | Indent or outdent a list item, move between table cells |
| Backspace at a heading's start | Turn it into text |
| `⌘↩` | Run a run block |

### Scripts

| Keys | Action |
| --- | --- |
| `⌘↩` | Run |
| `⌘H` | Find and replace |
| `⌘J` | Collapse or expand output |

### CSV grid

| Keys | Action |
| --- | --- |
| `⌘F` | Find and replace |
| `⇧⌘L` | Filter row |
| Alt+↓ | Column menu |
| Shift+F10 | Context menu |
| Alt+Shift+arrows | Move rows or columns |
| Shift+Space / Ctrl+Space | Select rows / columns |
| `↩`, F2 | Edit cell |
| `⌘Z` / `⌘⇧Z`, `⌘Y` | Undo / redo |

### JSON

| Keys | Action |
| --- | --- |
| `⌥⇧F` | Format |
| `⌥⇧M` | Minify |
| `⌥⇧S` | Sort keys |

## UX decisions that should stick

- Quiet type badges; color lives on the icon chip.
- Inactive tabs sit slightly up (`mb-1` was for the old hanging tabs; current tabs are pills in the title bar).
- Sidebar depth is **inset** shadow, not a drop shadow outside the rail.
- Inactive tab / paper used to match too well — the rail is a mix of paper and sidebar.
- Extra newline on run was caused by both a keymap and a keydown handler; run is `Prec.highest` Mod-Enter plus capture.
- Page flicker on file change: keep-alive panes + cache, no fade remount.

## Seed voice

First launch (`seedIfEmpty`) creates **Workshop** with Welcome, Notes/Scratch, Scripts/{hello,today,sales}, and Data/{orders,products,employees}, then opens **Welcome**. Scripts use `console.log` only — a leftover expression at the end of a file errors. Reset with `pnpm seed`. Helper test pages are not installed automatically.
