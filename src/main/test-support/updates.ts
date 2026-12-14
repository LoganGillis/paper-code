import type { UpdateStatus } from '../../shared/api'

export function getUpdateStatus(): UpdateStatus {
  return { state: 'idle', currentVersion: '0.0.0-test' }
}

export const checkForUpdates = (): void => {}

export const quitAndInstall = (): void => {}
