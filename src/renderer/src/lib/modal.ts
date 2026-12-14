const OPEN_DIALOG = '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'

/** True while a modal dialog (Settings, Secrets, search, a confirm) covers the window. */
export function modalOpen(root: Pick<Document, 'querySelectorAll'> = document): boolean {
  // Popovers are dialogs too, but they sit in a popper wrapper and do not cover the tabs.
  return Array.from(root.querySelectorAll(OPEN_DIALOG)).some(
    (element) => !element.closest('[data-radix-popper-content-wrapper]')
  )
}
