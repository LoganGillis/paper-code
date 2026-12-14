/** Stand-in for the parts of `electron` that main-process modules touch in Electron-run tests. */

const picks: string[][] = []
let encryption = true

/** Queues the paths the next open dialog returns. With nothing queued, the dialog is cancelled. */
export function pickNext(...paths: string[]): void {
  picks.push(paths)
}

export function setEncryptionAvailable(value: boolean): void {
  encryption = value
}

export const app = {
  isPackaged: false,
  getName: (): string => 'Paper',
  getVersion: (): string => '0.0.0-test',
  getPath: (): string => {
    const dir = process.env.PAPER_TEST_USER_DATA
    if (!dir) throw new Error('PAPER_TEST_USER_DATA is not set')
    return dir
  }
}

export const BrowserWindow = {
  getFocusedWindow: (): null => null,
  getAllWindows: (): [] => []
}

export const dialog = {
  showOpenDialog: async (): Promise<{ canceled: boolean; filePaths: string[] }> => {
    const next = picks.shift()
    return next ? { canceled: false, filePaths: next } : { canceled: true, filePaths: [] }
  }
}

const SEALED = 'sealed:'

export const safeStorage = {
  isEncryptionAvailable: (): boolean => encryption,
  encryptString: (value: string): Buffer => Buffer.from(SEALED + value),
  decryptString: (value: Buffer): string => {
    const text = value.toString()
    if (!text.startsWith(SEALED)) throw new Error('Error while decrypting the ciphertext')
    return text.slice(SEALED.length)
  }
}

export const utilityProcess = {}

export default { app, BrowserWindow, dialog, safeStorage, utilityProcess }
