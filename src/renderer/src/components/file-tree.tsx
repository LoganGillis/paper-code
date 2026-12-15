import { useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronRight,
  Copy,
  CopyPlus,
  Download,
  Folder,
  KeyRound,
  Pencil,
  Plus,
  Columns2,
  SquareArrowOutUpRight,
  Trash2,
  Upload
} from 'lucide-react'
import type { FolderNode, PageSummary, SpaceTree } from '@shared/api'
import { defaultPageTitle, displayTitle } from '@shared/titles'
import { TypeBadge } from '@/components/type-badge'
import { cn } from '@/lib/utils'
import { EditableLabel } from '@/components/editable-label'
import { IconBadge, IconPicker } from '@/components/icon-picker'
import { ItemMenu } from '@/components/item-menu'
import { NewMenuItems } from '@/components/new-menu-items'
import { useConfirm } from '@/lib/confirm'
import { LockHint } from '@/components/lock-hint'
import { firstLockedPage } from '@/lib/tree-locks'
import { DELETE_SPACE_LABEL, deleteSpaceConfirm } from '@/lib/space-delete'
import { lockHint } from '@shared/locks'
import { SecretsDialog } from '@/components/secrets-dialog'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { api } from '@/lib/rpc'
import { errorText, showError } from '@/lib/notify'
import { dragFromSpace, readTreeDrop, writeTreeDrag } from '@/lib/tree-drag'
import { isMac, wantsNewTab } from '@/lib/platform'
import { useWorkspace } from '@/lib/workspace'
import { EmptyState } from '@/components/empty-state'
import { FolderToolItems, SidebarPageTools } from '@/components/tree-tool-items'
import { nativeFormat, pageAs } from '@shared/page-formats'
import { useTreeFocus, useTreeItem } from '@/lib/tree-focus'
import { shortcutLabel, type TreeCommand } from '@/lib/tree-keys'
import { rowKey } from '@/lib/tree-nav'

function Shortcut({ command }: { command: TreeCommand }): React.JSX.Element | null {
  const label = shortcutLabel(command, isMac())
  return label ? <ContextMenuShortcut>{label}</ContextMenuShortcut> : null
}

function copyText(value: string): void {
  navigator.clipboard
    .writeText(value)
    .catch((cause) => showError(errorText(cause, 'Could not copy to the clipboard')))
}

function copyPage(id: string): void {
  void api.pages
    .get({ id })
    .then((full) => copyText(pageAs(full.type, full.content, nativeFormat(full.type).id)))
    .catch((cause) => showError(errorText(cause, 'Could not copy the page')))
}

function PageRow({
  page,
  spaceId,
  depth
}: {
  page: PageSummary
  spaceId: string
  depth: number
}): React.JSX.Element {
  const {
    page: selected,
    selectPage,
    renamePage,
    deletePage,
    archivePage,
    unarchivePage,
    selectFolder,
    updatePageAppearance,
    duplicatePage,
    openBeside,
    movePage,
    restorePage,
    purgePage,
    showTrash,
    runningPageIds
  } = useWorkspace()
  const confirm = useConfirm()
  const purge = async (): Promise<void> => {
    const ok = await confirm({
      title: 'Delete this page forever?',
      description: `${displayTitle(page.title)} will be removed for good. This cannot be undone.`,
      confirmLabel: 'Delete forever'
    })
    if (ok) await purgePage(page.id)
  }
  const active = selected?.id === page.id
  const [dropEdge, setDropEdge] = useState<'before' | 'after' | null>(null)
  const item = useTreeItem(rowKey('page', page.id), {
    level: depth + 2,
    selected: active,
    label: displayTitle(page.title)
  })

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          {...item.props}
          draggable={!page.locked}
          title={page.locked ? lockHint('move') : undefined}
          onDragStart={(event) => {
            writeTreeDrag(event.dataTransfer, { kind: 'page', id: page.id, spaceId })
            event.dataTransfer.effectAllowed = 'move'
            const ghost = event.currentTarget.cloneNode(true) as HTMLElement
            ghost.style.position = 'absolute'
            ghost.style.top = '-9999px'
            ghost.style.width = `${event.currentTarget.offsetWidth}px`
            ghost.style.opacity = '0.92'
            ghost.style.background = 'var(--paper)'
            document.body.appendChild(ghost)
            event.dataTransfer.setDragImage(ghost, 16, 16)
            requestAnimationFrame(() => ghost.remove())
            event.currentTarget.classList.add('opacity-40')
          }}
          onDragEnd={(event) => {
            event.currentTarget.classList.remove('opacity-40')
            setDropEdge(null)
          }}
          onDragOver={(event) => {
            // Pages and folders stay in their space; leaving this unhandled refuses the drop.
            if (!dragFromSpace(event.dataTransfer, spaceId)) return
            event.preventDefault()
            event.dataTransfer.dropEffect = 'move'
            const rect = event.currentTarget.getBoundingClientRect()
            setDropEdge(event.clientY < rect.top + rect.height / 2 ? 'before' : 'after')
          }}
          onDragLeave={() => setDropEdge(null)}
          onDrop={(event) => {
            event.preventDefault()
            event.stopPropagation()
            const edge = dropEdge
            setDropEdge(null)
            const payload = readTreeDrop(event.dataTransfer, spaceId)
            if (payload?.kind === 'page' && payload.id !== page.id) {
              void movePage({
                id: payload.id,
                folderId: page.folderId,
                beforeId: edge === 'after' ? null : page.id
              })
            }
          }}
          className={cn(
            'tree-row group relative flex h-9 items-center gap-1 rounded-md pr-1 text-[13px] transition-colors duration-150',
            page.locked && 'select-none',
            active ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/70',
            dropEdge === 'before' &&
              'before:absolute before:inset-x-2 before:top-0 before:h-0.5 before:bg-foreground/50 before:content-[""]',
            dropEdge === 'after' &&
              'after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-foreground/50 after:content-[""]'
          )}
          style={{ paddingLeft: 10 + depth * 12 }}
        >
          {runningPageIds.includes(page.id) ? (
            <span className="inline-flex size-6 items-center justify-center">
              <Spinner className="size-3.5" />
            </span>
          ) : page.locked ? (
            <span title={lockHint('change')}>
              <IconBadge icon={page.icon} color={page.iconColor} className="size-6" />
            </span>
          ) : (
            <IconPicker
              icon={page.icon}
              color={page.iconColor}
              tabIndex={-1}
              onChange={(appearance) => void updatePageAppearance(page.id, appearance)}
            />
          )}
          <button
            type="button"
            tabIndex={-1}
            className="flex min-w-0 flex-1 items-center text-left"
            onClick={(event) => {
              selectFolder(spaceId, page.folderId)
              void selectPage(page.id, spaceId, { newTab: wantsNewTab(event) })
            }}
            onAuxClick={(event) => {
              if (event.button !== 1) return
              event.preventDefault()
              event.stopPropagation()
              selectFolder(spaceId, page.folderId)
              void selectPage(page.id, spaceId, { newTab: true })
            }}
          >
            <EditableLabel
              value={displayTitle(page.title)}
              className="min-w-0 flex-1"
              disabled={page.locked || Boolean(page.deletedAt)}
              maxLength={120}
              editing={item.renaming}
              onEditingChange={item.setRenaming}
              onCommit={(title) => void renamePage(page.id, title)}
            />
          </button>
          <div className="relative flex size-6 shrink-0 items-center justify-center">
            <TypeBadge
              type={page.type}
              className="pointer-events-none transition-opacity duration-150 group-hover:opacity-0 group-focus-within:opacity-0 group-has-[[data-state=open]]:opacity-0"
            />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-has-[[data-state=open]]:pointer-events-auto group-has-[[data-state=open]]:opacity-100">
              <ItemMenu
                className="opacity-100"
                tabIndex={-1}
                onDuplicate={() => void duplicatePage(page.id)}
                onCopy={() => copyPage(page.id)}
                extra={<SidebarPageTools menu="dropdown" page={page} spaceId={spaceId} />}
                onArchive={
                  page.archived || page.deletedAt ? undefined : () => void archivePage(page.id)
                }
                onUnarchive={
                  page.archived && !page.deletedAt ? () => void unarchivePage(page.id) : undefined
                }
                onRestore={page.deletedAt ? () => void restorePage(page.id) : undefined}
                onDelete={() => (showTrash ? void purge() : void deletePage(page.id))}
                deleteHint={page.locked ? lockHint(showTrash ? 'purge' : 'delete') : undefined}
                archiveHint={
                  page.locked ? lockHint(page.archived ? 'unarchive' : 'archive') : undefined
                }
              />
            </div>
          </div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent onCloseAutoFocus={item.menuCloseFocus}>
        <ContextMenuItem
          onSelect={() => {
            selectFolder(spaceId, page.folderId)
            void selectPage(page.id, spaceId, { newTab: true })
          }}
        >
          <SquareArrowOutUpRight className="size-3.5" />
          Open in new tab
          <Shortcut command="openNewTab" />
        </ContextMenuItem>
        <ContextMenuItem
          onSelect={() => {
            void openBeside(page.id, spaceId)
          }}
        >
          <Columns2 className="size-3.5" />
          Open beside
          <Shortcut command="openBeside" />
        </ContextMenuItem>
        {page.deletedAt ? null : (
          <ContextMenuItem disabled={page.locked} onSelect={() => item.setRenaming(true)}>
            <Pencil className="size-3.5" />
            Rename
            {page.locked ? (
              <LockHint>{lockHint('change')}</LockHint>
            ) : (
              <Shortcut command="rename" />
            )}
          </ContextMenuItem>
        )}
        <ContextMenuItem onSelect={() => void duplicatePage(page.id)}>
          <CopyPlus className="size-3.5" />
          Duplicate
          <Shortcut command="duplicate" />
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => copyPage(page.id)}>
          <Copy className="size-3.5" />
          Copy
        </ContextMenuItem>
        <SidebarPageTools menu="context" page={page} spaceId={spaceId} />
        <ContextMenuSeparator />
        {page.deletedAt ? (
          <ContextMenuItem onSelect={() => void restorePage(page.id)}>
            <ArchiveRestore className="size-3.5" />
            Restore
          </ContextMenuItem>
        ) : page.archived ? (
          <ContextMenuItem disabled={page.locked} onSelect={() => void unarchivePage(page.id)}>
            <ArchiveRestore className="size-3.5" />
            Unarchive
            {page.locked ? <LockHint>{lockHint('unarchive')}</LockHint> : null}
          </ContextMenuItem>
        ) : (
          <ContextMenuItem disabled={page.locked} onSelect={() => void archivePage(page.id)}>
            <Archive className="size-3.5" />
            Archive
            {page.locked ? <LockHint>{lockHint('archive')}</LockHint> : null}
          </ContextMenuItem>
        )}
        <ContextMenuItem
          className="text-destructive focus:text-destructive"
          disabled={page.locked}
          onSelect={() => (showTrash ? void purge() : void deletePage(page.id))}
        >
          <Trash2 className="size-3.5" />
          {showTrash ? 'Delete forever' : 'Move to trash'}
          {page.locked ? (
            <LockHint>{lockHint(showTrash ? 'purge' : 'delete')}</LockHint>
          ) : (
            <Shortcut command="trash" />
          )}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

function FolderRow({
  folder,
  spaceId,
  depth
}: {
  folder: FolderNode
  spaceId: string
  depth: number
}): React.JSX.Element {
  const {
    activeFolderId,
    selectFolder,
    renameFolder,
    deleteFolder,
    updateFolderAppearance,
    duplicateFolder,
    moveFolder,
    movePage,
    createPage,
    createFolder,
    importCsv,
    pasteJsonFromClipboard
  } = useWorkspace()
  const lockedInside = firstLockedPage(folder)
  const into = { folderId: folder.id }
  // It goes straight to the trash: Undo on the toast, or ⌘Z, puts all of it back.
  const removeFolder = async (): Promise<void> => {
    await deleteFolder(folder.id)
  }
  const { collapsed, setFolderOpen, renameNew } = useTreeFocus()
  const renameFolderRow = (id: string | null): void => {
    if (!id) return
    setFolderOpen(folder.id, true)
    renameNew(rowKey('folder', id))
  }
  const open = !collapsed.has(folder.id)
  const setOpen = (next: boolean): void => setFolderOpen(folder.id, next)
  const active = activeFolderId === folder.id
  const item = useTreeItem(rowKey('folder', folder.id), {
    level: depth + 2,
    expanded: open,
    label: folder.name
  })

  return (
    <div className={cn('flex flex-col', open && 'gap-1')} data-folder-id={folder.id}>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            {...item.props}
            draggable={!lockedInside}
            title={lockedInside ? lockHint('move') : undefined}
            onDragStart={(event) => {
              writeTreeDrag(event.dataTransfer, { kind: 'folder', id: folder.id, spaceId })
              event.dataTransfer.effectAllowed = 'move'
            }}
            onDragOver={(event) => {
              if (!dragFromSpace(event.dataTransfer, spaceId)) return
              event.preventDefault()
              event.dataTransfer.dropEffect = 'move'
            }}
            onDrop={(event) => {
              event.preventDefault()
              event.stopPropagation()
              const payload = readTreeDrop(event.dataTransfer, spaceId)
              if (payload?.kind === 'page') {
                void movePage({ id: payload.id, folderId: folder.id, beforeId: null })
              }
              if (payload?.kind === 'folder' && payload.id !== folder.id) {
                void moveFolder({ id: payload.id, parentId: folder.id, beforeId: null })
              }
            }}
            className={cn(
              'tree-row group flex h-9 items-center gap-1 rounded-md pr-1 text-[13px] transition-colors duration-150',
              active ? 'bg-accent/80' : 'hover:bg-accent/70'
            )}
            style={{ paddingLeft: 10 + depth * 12 }}
          >
            <button
              type="button"
              tabIndex={-1}
              className="flex size-5 items-center justify-center text-muted-foreground"
              aria-label={open ? 'Collapse folder' : 'Expand folder'}
              onClick={() => setOpen(!open)}
            >
              {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
            </button>
            <IconPicker
              icon={folder.icon}
              color={folder.iconColor}
              variant="plain"
              tabIndex={-1}
              onChange={(appearance) => void updateFolderAppearance(folder.id, appearance)}
            />
            <button
              type="button"
              tabIndex={-1}
              className="flex min-w-0 flex-1 items-center text-left"
              onClick={() => selectFolder(spaceId, folder.id)}
            >
              <EditableLabel
                value={folder.name}
                maxLength={80}
                editing={item.renaming}
                onEditingChange={item.setRenaming}
                onCommit={(name) => void renameFolder(folder.id, name)}
              />
            </button>
            <div className="relative flex size-6 shrink-0 items-center justify-center">
              <Folder className="size-3.5 text-muted-foreground transition-opacity duration-150 group-hover:opacity-0 group-focus-within:opacity-0 group-has-[[data-state=open]]:opacity-0" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-has-[[data-state=open]]:pointer-events-auto group-has-[[data-state=open]]:opacity-100">
                <ItemMenu
                  className="opacity-100"
                  tabIndex={-1}
                  onDuplicate={() => void duplicateFolder(folder.id)}
                  onCopy={() => copyText(folder.name)}
                  extra={<FolderToolItems menu="dropdown" folder={folder} spaceId={spaceId} />}
                  onDelete={() => void removeFolder()}
                  deleteHint={lockedInside ? lockHint('delete') : undefined}
                />
              </div>
            </div>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent onCloseAutoFocus={item.menuCloseFocus}>
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <Plus className="size-3.5" />
              New
            </ContextMenuSubTrigger>
            <ContextMenuSubContent className="w-48">
              <NewMenuItems
                menu="context"
                onCreate={(type) =>
                  void createPage(spaceId, type, defaultPageTitle(type), undefined, into)
                }
                onPasteJson={() => void pasteJsonFromClipboard(spaceId, into)}
                onOpenFile={() => void importCsv(spaceId, into)}
                onNewFolder={() =>
                  void createFolder(spaceId, 'Untitled folder', folder.id).then(renameFolderRow)
                }
                target={{ spaceId, folderId: folder.id }}
              />
            </ContextMenuSubContent>
          </ContextMenuSub>
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={() => item.setRenaming(true)}>
            <Pencil className="size-3.5" />
            Rename
            <Shortcut command="rename" />
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => void duplicateFolder(folder.id)}>
            <CopyPlus className="size-3.5" />
            Duplicate
            <Shortcut command="duplicate" />
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => copyText(folder.name)}>
            <Copy className="size-3.5" />
            Copy
          </ContextMenuItem>
          <FolderToolItems menu="context" folder={folder} spaceId={spaceId} />
          <ContextMenuSeparator />
          <ContextMenuItem
            className="text-destructive focus:text-destructive"
            disabled={Boolean(lockedInside)}
            onSelect={() => void removeFolder()}
          >
            <Trash2 className="size-3.5" />
            Move to trash
            {lockedInside ? (
              <LockHint>{lockHint('delete')}</LockHint>
            ) : (
              <Shortcut command="trash" />
            )}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      <div
        className={cn(
          'grid transition-[grid-template-rows] duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)]',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
        )}
      >
        <div className="overflow-hidden" inert={!open}>
          <div className="flex flex-col gap-1">
            {folder.folders.map((child) => (
              <FolderRow key={child.id} folder={child} spaceId={spaceId} depth={depth + 1} />
            ))}
            {folder.pages.map((page) => (
              <PageRow key={page.id} page={page} spaceId={spaceId} depth={depth + 1} />
            ))}
            {folder.folders.length === 0 && folder.pages.length === 0 ? (
              <EmptyState
                size="xs"
                className="items-start py-1.5 text-left"
                style={{ paddingLeft: 10 + (depth + 1) * 12 + 8 }}
              >
                Empty folder
              </EmptyState>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}

export function SpaceTreeView({ tree }: { tree: SpaceTree }): React.JSX.Element {
  const { showArchived, showTrash } = useWorkspace()
  const archived = tree.archivedPages ?? []
  const trashed = tree.trashedPages ?? []

  if (showTrash) {
    return (
      <div className="flex min-h-[8rem] flex-col gap-1 pb-2">
        {trashed.length === 0 ? (
          <EmptyState size="xs" icon={Trash2}>
            Nothing in the trash.
          </EmptyState>
        ) : (
          trashed.map((page) => (
            <PageRow key={page.id} page={page} spaceId={tree.space.id} depth={0} />
          ))
        )}
      </div>
    )
  }

  if (showArchived) {
    return (
      <div className="flex min-h-[8rem] flex-col gap-1 pb-2">
        {archived.length === 0 ? (
          <EmptyState size="xs" icon={Archive}>
            Nothing archived here.
          </EmptyState>
        ) : (
          archived.map((page) => (
            <PageRow key={page.id} page={page} spaceId={tree.space.id} depth={0} />
          ))
        )}
      </div>
    )
  }

  const empty = tree.folders.length === 0 && tree.pages.length === 0
  return (
    <div className="flex min-h-[8rem] flex-col gap-1 pb-2">
      {empty ? (
        <EmptyState size="xs">Create a page to get started.</EmptyState>
      ) : (
        <>
          {tree.folders.map((folder) => (
            <FolderRow key={folder.id} folder={folder} spaceId={tree.space.id} depth={0} />
          ))}
          {tree.pages.map((page) => (
            <PageRow key={page.id} page={page} spaceId={tree.space.id} depth={0} />
          ))}
        </>
      )}
    </div>
  )
}

export function SpaceSection({ tree }: { tree: SpaceTree }): React.JSX.Element {
  const {
    openSpaceIds,
    toggleSpace,
    renameSpace,
    updateSpaceAppearance,
    duplicateSpace,
    deleteSpace,
    createPage,
    createFolder,
    importCsv,
    pasteJsonFromClipboard,
    exportSpace,
    importSpace,
    movePage,
    moveFolder
  } = useWorkspace()
  const confirm = useConfirm()
  const removeSpace = async (): Promise<void> => {
    const ok = await confirm(deleteSpaceConfirm(tree))
    if (ok) await deleteSpace(tree.space.id)
  }
  const [secretsOpen, setSecretsOpen] = useState(false)
  const open = openSpaceIds.includes(tree.space.id)
  const { renameNew } = useTreeFocus()
  const renameFolderRow = (id: string | null): void => {
    if (id) renameNew(rowKey('folder', id))
  }
  const item = useTreeItem(rowKey('space', tree.space.id), {
    level: 1,
    expanded: open,
    label: tree.space.name
  })

  return (
    <section className="flex flex-col gap-1 px-1.5">
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            {...item.props}
            className="tree-row group flex h-10 items-center gap-1 rounded-lg px-1.5 transition-colors duration-150 hover:bg-accent/60"
          >
            <button
              type="button"
              tabIndex={-1}
              className="flex size-5 items-center justify-center text-muted-foreground"
              aria-label={open ? 'Collapse space' : 'Expand space'}
              onClick={() => toggleSpace(tree.space.id)}
            >
              {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
            </button>
            <IconPicker
              icon={tree.space.icon}
              color={tree.space.iconColor}
              variant="plain"
              tabIndex={-1}
              onChange={(appearance) => void updateSpaceAppearance(tree.space.id, appearance)}
            />
            <button
              type="button"
              tabIndex={-1}
              className="flex min-w-0 flex-1 items-center text-left"
              onClick={() => toggleSpace(tree.space.id)}
            >
              <EditableLabel
                value={tree.space.name}
                className="text-[13px] font-medium"
                maxLength={80}
                editing={item.renaming}
                onEditingChange={item.setRenaming}
                onCommit={(name) => void renameSpace(tree.space.id, name)}
              />
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  tabIndex={-1}
                  className="size-6 opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100"
                  aria-label="New in this space"
                >
                  <Plus className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <NewMenuItems
                  menu="dropdown"
                  onCreate={(type) => void createPage(tree.space.id, type, defaultPageTitle(type))}
                  onPasteJson={() => void pasteJsonFromClipboard(tree.space.id)}
                  onOpenFile={() => void importCsv(tree.space.id)}
                  onNewFolder={() =>
                    void createFolder(tree.space.id, 'Untitled folder').then(renameFolderRow)
                  }
                  target={{ spaceId: tree.space.id }}
                />
              </DropdownMenuContent>
            </DropdownMenu>
            <ItemMenu
              tabIndex={-1}
              onSecrets={() => setSecretsOpen(true)}
              onDuplicate={() => void duplicateSpace(tree.space.id)}
              onCopy={() => copyText(tree.space.name)}
              onDelete={() => void removeSpace()}
              deleteLabel={DELETE_SPACE_LABEL}
            />
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-48" onCloseAutoFocus={item.menuCloseFocus}>
          <NewMenuItems
            menu="context"
            onCreate={(type) => void createPage(tree.space.id, type, defaultPageTitle(type))}
            onPasteJson={() => void pasteJsonFromClipboard(tree.space.id)}
            onOpenFile={() => void importCsv(tree.space.id)}
            onNewFolder={() =>
              void createFolder(tree.space.id, 'Untitled folder').then(renameFolderRow)
            }
            target={{ spaceId: tree.space.id }}
          />
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={() => setSecretsOpen(true)}>
            <KeyRound className="size-3.5" />
            Secrets
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => void exportSpace(tree.space.id)}>
            <Download className="size-3.5" />
            Export space
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => void importSpace()}>
            <Upload className="size-3.5" />
            Import space
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={() => item.setRenaming(true)}>
            <Pencil className="size-3.5" />
            Rename
            <Shortcut command="rename" />
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => void duplicateSpace(tree.space.id)}>
            <CopyPlus className="size-3.5" />
            Duplicate
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => copyText(tree.space.name)}>
            <Copy className="size-3.5" />
            Copy
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={() => void removeSpace()}
          >
            <Trash2 className="size-3.5" />
            {DELETE_SPACE_LABEL}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      <div
        className={cn(
          'grid transition-[grid-template-rows] duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)]',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
        )}
      >
        <div
          className="overflow-hidden"
          inert={!open}
          onDragOver={(event) => {
            if (!dragFromSpace(event.dataTransfer, tree.space.id)) return
            event.preventDefault()
            event.dataTransfer.dropEffect = 'move'
          }}
          onDrop={(event) => {
            event.preventDefault()
            const payload = readTreeDrop(event.dataTransfer, tree.space.id)
            if (payload?.kind === 'page') {
              void movePage({ id: payload.id, folderId: null, beforeId: null })
            }
            if (payload?.kind === 'folder') {
              void moveFolder({ id: payload.id, parentId: null, beforeId: null })
            }
          }}
        >
          <SpaceTreeView tree={tree} />
        </div>
      </div>

      <SecretsDialog space={tree.space} open={secretsOpen} onOpenChange={setSecretsOpen} />
    </section>
  )
}
