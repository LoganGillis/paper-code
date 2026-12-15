import type { AppApi, RpcResult } from '@shared/api'

async function invoke<T>(path: string, input?: unknown): Promise<T> {
  if (!window.api?.invoke) {
    throw new Error('Preload RPC bridge is missing. Is the BrowserWindow preload script loaded?')
  }

  const result = (await window.api.invoke(path, input)) as RpcResult<T>
  if (!result.ok) {
    throw new Error(result.error.message)
  }
  return result.data
}

export const api: AppApi = {
  app: {
    getConfig: () => invoke('app.getConfig'),
    pickCsv: () => invoke('app.pickCsv'),
    pickFiles: () => invoke('app.pickFiles'),
    exportPage: (input) => invoke('app.exportPage', input),
    getUpdateStatus: () => invoke('app.getUpdateStatus'),
    checkForUpdates: () => invoke('app.checkForUpdates'),
    quitAndInstall: () => invoke('app.quitAndInstall'),
    addToDictionary: (input) => invoke('app.addToDictionary', input)
  },
  spaces: {
    list: () => invoke('spaces.list'),
    create: (input) => invoke('spaces.create', input),
    update: (input) => invoke('spaces.update', input),
    delete: (input) => invoke('spaces.delete', input),
    duplicate: (input) => invoke('spaces.duplicate', input),
    getTree: (input) => invoke('spaces.getTree', input),
    exportToFolder: (input) => invoke('spaces.exportToFolder', input),
    importFromFolder: () => invoke('spaces.importFromFolder'),
    exportBackup: () => invoke('spaces.exportBackup'),
    importBackup: () => invoke('spaces.importBackup')
  },
  folders: {
    create: (input) => invoke('folders.create', input),
    update: (input) => invoke('folders.update', input),
    delete: (input) => invoke('folders.delete', input),
    restore: (input) => invoke('folders.restore', input),
    duplicate: (input) => invoke('folders.duplicate', input),
    move: (input) => invoke('folders.move', input)
  },
  pages: {
    get: (input) => invoke('pages.get', input),
    create: (input) => invoke('pages.create', input),
    update: (input) => invoke('pages.update', input),
    delete: (input) => invoke('pages.delete', input),
    restore: (input) => invoke('pages.restore', input),
    purge: (input) => invoke('pages.purge', input),
    duplicate: (input) => invoke('pages.duplicate', input),
    convert: (input) => invoke('pages.convert', input),
    move: (input) => invoke('pages.move', input),
    listVersions: (input) => invoke('pages.listVersions', input),
    getVersion: (input) => invoke('pages.getVersion', input),
    restoreVersion: (input) => invoke('pages.restoreVersion', input),
    snapshot: (input) => invoke('pages.snapshot', input),
    listRuns: (input) => invoke('pages.listRuns', input)
  },
  run: {
    execute: (input) => invoke('run.execute', input)
  },
  secrets: {
    encryptionAvailable: () => invoke('secrets.encryptionAvailable'),
    list: (input) => invoke('secrets.list', input),
    create: (input) => invoke('secrets.create', input),
    update: (input) => invoke('secrets.update', input),
    delete: (input) => invoke('secrets.delete', input)
  }
}
