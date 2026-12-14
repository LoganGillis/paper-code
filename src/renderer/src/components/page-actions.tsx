import { MoreHorizontal } from 'lucide-react'
import type { Page } from '@shared/api'
import { PageToolItems } from '@/components/page-tool-items'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { pageTools, toolPage } from '@/lib/page-tools'

/** The page's ••• menu: every page tool that fits it. */
export function PageActions({ page }: { page: Page }): React.JSX.Element | null {
  const subject = toolPage(page, page.spaceId)
  const options = { place: 'page' as const, current: true }
  if (pageTools(subject, options).length === 0) return null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Page">
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <PageToolItems menu="dropdown" page={subject} options={options} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
