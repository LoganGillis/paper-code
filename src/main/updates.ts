import { createRequire } from 'node:module'
import { BrowserWindow, app } from 'electron'
import { is } from '@electron-toolkit/utils'
import type { UpdateStatus } from '../shared/api'
import { readMacSignature } from './mac-signature'

const { autoUpdater } = createRequire(import.meta.url)('electron-updater') as {
  autoUpdater: typeof import('electron-updater').autoUpdater
}

const RELEASES = 'github.com/LoganGillis/paper-code/releases'

let status: UpdateStatus = {
  state: 'idle',
  currentVersion: app.getVersion()
}

let beforeInstall: () => Promise<void> = async () => undefined

function emit(): void {
  status = { ...status, currentVersion: app.getVersion() }
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send('paper:update-status', status)
  }
}

/**
 * Squirrel.Mac only installs an update signed to satisfy the running app's designated
 * requirement. For an ad-hoc or unsigned build that is its own hash, so no update can pass.
 */
function canInstallUpdates(): boolean {
  if (process.platform !== 'darwin') return true
  const signature = readMacSignature(process.execPath)
  return signature !== 'adhoc' && signature !== 'none'
}

function check(): void {
  // Failures also arrive as the `error` event.
  autoUpdater.checkForUpdates().catch(() => undefined)
}

export function getUpdateStatus(): UpdateStatus {
  return { ...status, currentVersion: app.getVersion() }
}

export function checkForUpdates(): void {
  if (is.dev) {
    status = {
      state: 'not-available',
      currentVersion: app.getVersion()
    }
    emit()
    return
  }
  check()
}

export function quitAndInstall(): void {
  if (is.dev || status.state !== 'ready') return
  void beforeInstall().then(() => autoUpdater.quitAndInstall())
}

/** `flushSaves` runs before an update restarts the app. */
export function initUpdates(flushSaves: () => Promise<void>): void {
  beforeInstall = flushSaves
  status.currentVersion = app.getVersion()
  const selfUpdate = is.dev || canInstallUpdates()
  autoUpdater.autoDownload = selfUpdate
  autoUpdater.autoInstallOnAppQuit = selfUpdate

  autoUpdater.on('checking-for-update', () => {
    status = { ...status, state: 'checking', error: undefined }
    emit()
  })
  autoUpdater.on('update-available', (info) => {
    status = selfUpdate
      ? { ...status, state: 'available', availableVersion: info.version, error: undefined }
      : {
          ...status,
          state: 'error',
          availableVersion: info.version,
          error: `Paper ${info.version} is available. This Mac build is not signed, so it cannot install updates itself. Download it from ${RELEASES}.`
        }
    emit()
  })
  autoUpdater.on('update-not-available', () => {
    status = { ...status, state: 'not-available', error: undefined }
    emit()
  })
  autoUpdater.on('download-progress', (progress) => {
    status = {
      ...status,
      state: 'downloading',
      percent: progress.percent
    }
    emit()
  })
  autoUpdater.on('update-downloaded', (info) => {
    status = {
      ...status,
      state: 'ready',
      availableVersion: info.version,
      percent: 100,
      error: undefined
    }
    emit()
  })
  autoUpdater.on('error', (error) => {
    status = {
      ...status,
      state: 'error',
      error: error instanceof Error ? error.message : String(error)
    }
    emit()
  })

  if (!is.dev) {
    setTimeout(check, 4000)
  }
}
