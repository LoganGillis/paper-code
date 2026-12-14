import {
  Archive,
  ArchiveRestore,
  ArrowLeftRight,
  ArrowUpLeft,
  Code,
  Columns2,
  Copy,
  CopyPlus,
  FileDown,
  FolderInput,
  History,
  Info,
  Lock,
  LockOpen,
  Route,
  SpellCheck,
  SquareArrowOutUpRight,
  SquareTerminal,
  Trash2,
  Undo2,
  type LucideIcon
} from 'lucide-react'
import type { ToolIcon } from '@/lib/page-tools'

/** The icon each page tool shows in menus and the palette. */
export const TOOL_ICONS: Record<ToolIcon, LucideIcon> = {
  'open-tab': SquareArrowOutUpRight,
  'open-beside': Columns2,
  'open-parent': ArrowUpLeft,
  duplicate: CopyPlus,
  convert: ArrowLeftRight,
  copy: Copy,
  path: Route,
  import: Code,
  export: FileDown,
  move: FolderInput,
  info: Info,
  history: History,
  runs: SquareTerminal,
  lock: Lock,
  unlock: LockOpen,
  spellcheck: SpellCheck,
  archive: Archive,
  unarchive: ArchiveRestore,
  restore: Undo2,
  trash: Trash2
}
