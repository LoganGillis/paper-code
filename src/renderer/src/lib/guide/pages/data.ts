import {
  bold,
  bulletList,
  callout,
  code,
  doc,
  guideLink,
  heading,
  paragraph,
  table,
  tableOfContents,
  toggle,
  type DocJson
} from '@/lib/guide/kit'

export function dataPage(): DocJson {
  return doc(
    paragraph(
      'Paper keeps everything on this computer. There is no account, no sync, and no server that holds your pages.'
    ),
    tableOfContents(),
    heading(2, 'Where pages live'),
    paragraph(
      'Every space, folder, page, version, and run is stored in one database file, ',
      code('app.db'),
      ', in Paper’s folder in your user data. Pages save as you type, and the app saves anything pending before a window closes or the app quits.'
    ),
    heading(2, 'What goes online'),
    bulletList(
      'Paper checks for updates a few seconds after it starts. Settings → Updates shows the result and can check again.',
      'Links you click open in your browser.',
      'Nothing else. Images in notes are kept inside the page and never loaded from the web, and scripts cannot reach the network.'
    ),
    heading(2, 'Backups'),
    table(
      [
        ['What', 'Where', 'Holds'],
        [
          'Full backup',
          'Settings → Data → Export everything',
          'Every space, folder, page, archive, trash, and history, in paper-backup.json'
        ],
        [
          'Space export',
          'Space menu → Export space',
          'A folder with a file per page and a paper.json'
        ],
        ['One page', 'Page menu → Export as', 'A single file: .md, .csv, .json, .js, or .ts']
      ],
      { widths: [130, 230, null] }
    ),
    paragraph(
      bold('Import backup'),
      ' in Settings → Data restores a backup as new spaces, all or nothing, next to what you have. ',
      bold('Import space'),
      ' reads an exported folder back.'
    ),
    callout(
      'warning',
      paragraph(
        'Backups and exports never include secret values, only their names. Store your keys somewhere safe as well.'
      )
    ),
    heading(2, 'Secrets'),
    bulletList(
      'Values are sealed with the system keychain before they are stored. If the keychain cannot seal them, Paper will not store them at all.',
      'Once saved, a value is never shown again. You can replace it or delete it.',
      'Secrets belong to a space. Share with other spaces is off until you turn it on.',
      'Scripts read them by name, and every value is masked in output and run history.'
    ),
    paragraph('How to use them: ', guideLink('helpers/secrets'), '.'),
    heading(2, 'Trash, versions, and runs'),
    table(
      [
        ['Kept', 'For how long'],
        ['Pages in the trash', '30 days, then deleted for good. Locked pages are kept.'],
        ['Versions of a page', 'The newest 200, then one an hour for a week, then one a day'],
        ['Runs of a script', 'The newest 50']
      ],
      { widths: [200, null] }
    ),
    paragraph('The trash is emptied of old pages when Paper starts and once a day after.'),
    heading(2, 'Scripts are kept apart'),
    paragraph(
      'Each run happens in its own short-lived process with a small JavaScript engine. A script can read your pages and save CSV and JSON pages next to it, and nothing else: no files, no network, and no access to the app. It stops after 8 seconds.'
    ),
    toggle('Why does the Guide keep its own sample tables?', [
      paragraph(
        'So its examples always run. The Guide’s orders and products tables are not in your sidebar, cannot be edited, and do not go away when you delete the sample pages Paper made on first launch.'
      )
    ])
  )
}
