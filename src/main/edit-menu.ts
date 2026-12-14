import type { MenuItemConstructorOptions, WebContents } from 'electron'

export type EditCommand = 'undo' | 'redo'

/** The renderer's hook; it answers true when the sidebar tree took the command. */
const TREE_HOOK = 'paperTreeEdit'

/**
 * Sends Undo or Redo to the sidebar tree when it has focus, else does the native edit, so text
 * fields keep the undo they had under the `undo` / `redo` roles.
 */
export async function routeEdit(contents: WebContents, command: EditCommand): Promise<void> {
  let taken = false
  try {
    taken =
      (await contents.executeJavaScript(
        `typeof window.${TREE_HOOK} === 'function' && window.${TREE_HOOK}(${JSON.stringify(command)}) === true`,
        true
      )) === true
  } catch {
    taken = false
  }
  if (taken || contents.isDestroyed()) return
  if (command === 'undo') contents.undo()
  else contents.redo()
}

/** The Edit menu: the platform's roles, with Undo and Redo going through `run`. */
export function editMenu(
  isMac: boolean,
  run: (command: EditCommand) => void
): MenuItemConstructorOptions {
  return {
    label: 'Edit',
    submenu: [
      { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: () => run('undo') },
      {
        label: 'Redo',
        accelerator: isMac ? 'Shift+CmdOrCtrl+Z' : 'CmdOrCtrl+Y',
        click: () => run('redo')
      },
      { type: 'separator' },
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      ...(isMac
        ? ([
            { role: 'pasteAndMatchStyle' },
            { role: 'delete' },
            { role: 'selectAll' },
            { type: 'separator' },
            {
              label: 'Speech',
              submenu: [{ role: 'startSpeaking' }, { role: 'stopSpeaking' }]
            }
          ] satisfies MenuItemConstructorOptions[])
        : ([
            { role: 'delete' },
            { type: 'separator' },
            { role: 'selectAll' }
          ] satisfies MenuItemConstructorOptions[]))
    ]
  }
}
