import { guidePagePath } from '@shared/guide-data'
import type { DocJson } from '@/lib/doc-build'
import { dataPage } from '@/lib/guide/pages/data'
import { helperDates } from '@/lib/guide/pages/helper-dates'
import { helperFormatting } from '@/lib/guide/pages/helper-formatting'
import { helperJson } from '@/lib/guide/pages/helper-json'
import { helperSaving } from '@/lib/guide/pages/helper-saving'
import { helperSecrets } from '@/lib/guide/pages/helper-secrets'
import { helperTables } from '@/lib/guide/pages/helper-tables'
import { helpersPage } from '@/lib/guide/pages/helpers'
import { homePage } from '@/lib/guide/pages/home'
import { jsonPage } from '@/lib/guide/pages/json'
import { keyboardPage } from '@/lib/guide/pages/keyboard'
import { scriptImports } from '@/lib/guide/pages/script-imports'
import { scriptOutput } from '@/lib/guide/pages/script-output'
import { scriptsPage } from '@/lib/guide/pages/scripts'
import { startPage } from '@/lib/guide/pages/start'
import { tableCharts } from '@/lib/guide/pages/table-charts'
import { tablesPage } from '@/lib/guide/pages/tables'
import { toolsPage } from '@/lib/guide/pages/tools'
import { writingBlocks } from '@/lib/guide/pages/writing-blocks'
import { writingFormatting } from '@/lib/guide/pages/writing-formatting'
import { writingLinks } from '@/lib/guide/pages/writing-links'
import { writingPage } from '@/lib/guide/pages/writing'

/** Each Guide page's doc builder, by path. Builders run only when their page is opened. */
export const GUIDE_CONTENT: Record<string, () => DocJson> = {
  '': homePage,
  start: startPage,
  writing: writingPage,
  'writing/blocks': writingBlocks,
  'writing/links': writingLinks,
  'writing/formatting': writingFormatting,
  tables: tablesPage,
  'tables/charts': tableCharts,
  json: jsonPage,
  scripts: scriptsPage,
  'scripts/imports': scriptImports,
  'scripts/output': scriptOutput,
  helpers: helpersPage,
  'helpers/dates': helperDates,
  'helpers/tables': helperTables,
  'helpers/json': helperJson,
  'helpers/saving': helperSaving,
  'helpers/formatting': helperFormatting,
  'helpers/secrets': helperSecrets,
  tools: toolsPage,
  keyboard: keyboardPage,
  data: dataPage
}

export function guideContent(id: string): (() => DocJson) | undefined {
  const path = guidePagePath(id)
  return path === null ? undefined : GUIDE_CONTENT[path]
}
