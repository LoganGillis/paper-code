import {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  type MenuItemConstructorOptions
} from 'electron'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { createCloseFlow } from './close-flow'
import { editMenu, routeEdit } from './edit-menu'
import { getPrisma } from './db'
import { startMaintenance } from './maintenance'
import { registerOutputWindows } from './output-window'
import { registerRpc, trustRpcWindow } from './rpc'
import { repairSeededScripts, seedIfEmpty } from './seed'
import { checkForUpdates, initUpdates } from './updates'
import { createPaperWindow, loadRenderer } from './window'

// The fuses already ignore Node's inspector flags; Chromium's debugging switches need this.
const DEBUG_SWITCHES = [
  'remote-debugging-port',
  'remote-debugging-pipe',
  'inspect',
  'inspect-brk',
  'inspect-port',
  'inspect-wait'
]
if (app.isPackaged && DEBUG_SWITCHES.some((name) => app.commandLine.hasSwitch(name))) {
  app.exit(1)
}

app.setName('Paper')

ipcMain.on('paper:set-title', (event, title: string) => {
  const win = BrowserWindow.fromWebContents(event.sender)
  if (win) win.setTitle(typeof title === 'string' && title.trim() ? title : 'Paper')
})

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

const closeFlow = createCloseFlow({ app, ipc: ipcMain })
let mainWindow: BrowserWindow | null = null

function createWindow(): BrowserWindow {
  const win = createPaperWindow({
    title: 'Paper',
    width: 1120,
    height: 760,
    minWidth: 880,
    minHeight: 600
  })
  trustRpcWindow(win)
  closeFlow.guard(win)
  mainWindow = win
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
  })

  win.webContents.on('before-input-event', (event, input) => {
    const mod = process.platform === 'darwin' ? input.meta : input.control
    if (mod && !input.alt && !input.shift && input.key.toLowerCase() === 'w') {
      event.preventDefault()
      win.webContents.send('paper:close-tab')
    }
  })

  loadRenderer(win)
  return win
}

function showMainWindow(): void {
  if (!mainWindow) {
    createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function databaseProblem(): string | null {
  try {
    getPrisma()
    return null
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

function installMenu(): void {
  const isMac = process.platform === 'darwin'
  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: 'Paper',
            submenu: [
              { role: 'about' as const, label: 'About Paper' },
              { type: 'separator' as const },
              {
                label: 'Check for Updates…',
                click: () => checkForUpdates()
              },
              { type: 'separator' as const },
              { role: 'services' as const },
              { type: 'separator' as const },
              { role: 'hide' as const, label: 'Hide Paper' },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const, label: 'Quit Paper' }
            ]
          }
        ]
      : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Close Tab',
          accelerator: 'CmdOrCtrl+W',
          click: (_item, window) => {
            if (window instanceof BrowserWindow) {
              window.webContents.send('paper:close-tab')
            }
          }
        },
        { label: 'Close Window', accelerator: 'CmdOrCtrl+Shift+W', role: 'close' },
        ...(!isMac
          ? [
              { type: 'separator' as const },
              { label: 'Check for Updates…', click: () => checkForUpdates() },
              { type: 'separator' as const },
              { role: 'quit' as const, label: 'Quit Paper' }
            ]
          : [])
      ]
    },
    editMenu(isMac, (command) => {
      const window = BrowserWindow.getFocusedWindow()
      if (window) void routeEdit(window.webContents, command)
    }),
    {
      label: 'View',
      submenu: [
        { role: 'togglefullscreen' as const },
        ...(is.dev
          ? [
              { type: 'separator' as const },
              { role: 'reload' as const },
              { role: 'forceReload' as const },
              { role: 'toggleDevTools' as const }
            ]
          : [])
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac
          ? [{ type: 'separator' as const }, { role: 'front' as const }]
          : [{ type: 'separator' as const }, { role: 'close' as const }])
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

app.whenReady().then(async () => {
  if (process.platform === 'darwin' && app.dock) {
    app.dock.setIcon(icon)
  }
  electronApp.setAppUserModelId('com.logangillis.paper')
  app.setAboutPanelOptions({
    applicationName: 'Paper',
    applicationVersion: app.getVersion(),
    version: app.getVersion(),
    copyright: 'Copyright © 2026 Logan Gillis'
  })
  installMenu()
  initUpdates(() => closeFlow.flushAll())

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  registerRpc()
  registerOutputWindows()

  try {
    const prisma = getPrisma()
    await seedIfEmpty(prisma)
    await repairSeededScripts(prisma)
    startMaintenance(prisma)
  } catch (error) {
    console.error('Failed to initialize the database', error)
  }

  createWindow()
  const problem = databaseProblem()
  if (problem) {
    void dialog.showMessageBox({
      type: 'error',
      message: 'Paper could not open its database.',
      detail: `Pages will not load or save until this is fixed.\n\n${problem}`
    })
  }

  app.on('activate', () => {
    if (!mainWindow) createWindow()
  })
  app.on('second-instance', showMainWindow)
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
