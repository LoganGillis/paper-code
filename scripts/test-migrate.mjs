import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const electron = require('electron')
const result = spawnSync(
  electron,
  [
    './node_modules/tsx/dist/cli.mjs',
    '--test',
    'src/main/migrate.test.ts',
    'src/main/folder-trash.test.ts',
    'src/main/tree-undo.test.ts',
    'src/main/db-lock.test.ts',
    'src/main/procedures.test.ts',
    'src/main/transfer.test.ts',
    'src/main/page-files.test.ts',
    'src/main/rich-transfer.test.ts',
    'src/main/seed.test.ts',
    'src/main/run-saves.test.ts',
    'src/main/version-images.test.ts'
  ],
  {
    stdio: 'inherit',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
  }
)

process.exit(result.status ?? 1)
