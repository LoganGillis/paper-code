# Shipping Paper

Installers, identity, and in-app updates. Drop the final icon in `build/` when you have it (`icon.png` 1024×1024, plus `icon.icns` / `icon.ico`). Until then the placeholders there are used.

## Identity

| Field | Value |
| --- | --- |
| App name | Paper |
| App id | `com.logangillis.paper` |
| Version | `package.json` → `version` |
| Menu / dock (even in `pnpm dev`) | `app.setName('Paper')` |

Dev still runs the Electron binary, but the menu bar should say **Paper**, not Electron.

## Build locally (no publish)

```bash
pnpm dist
```

Outputs land in `dist/`. macOS gets a `.dmg` and a `.zip` (the zip is what the updater needs). Windows gets `Paper-<version>-setup.exe`.

## Publish a release

GitHub will not create a **published** release unless the git tag already exists. Tag first, then publish.

1. Commit and push the code you are shipping.
2. Bump `version` in `package.json` if needed (keep it in sync with the tag).
3. Create and push the tag:

```bash
git tag v0.1.0
git push origin v0.1.0
```

4. Export a GitHub token that can create releases (`GH_TOKEN` or `GITHUB_TOKEN`).
5. `pnpm release` (macOS **and** Windows NSIS, then upload). This deletes `dist/` first so an old `latest.yml` cannot be published again.

If packaging already succeeded and only the GitHub upload failed, skip the rebuild:

```bash
npx electron-builder --mac --win --publish always
```

`better-sqlite3` is a native addon. Local `pnpm release` on this Mac now downloads the official **Windows** Electron prebuild before packing the `.exe` (it will refuse to ship a macOS `.node`). Prefer the **Release** GitHub Action for Windows when you can — it compiles on `windows-latest`.

That uploads to [LoganGillis/paper-code](https://github.com/LoganGillis/paper-code) via electron-builder’s GitHub provider. The repo must be **public** for other people’s installs to see updates.

Windows reads `latest.yml` from the release GitHub serves for the tag (`/releases/latest` and `/releases/download/vX/latest.yml`). A second release with the same tag leaves one of the feeds 404. The Release workflow builds macOS and Windows without publishing, then uploads every file onto one release. Mac arm64 and x64 must not publish on their own; doing that created two `v0.1.6` and `v0.1.7` releases.

The build jobs only get `contents: read`: they run `pnpm install` and every dependency's install scripts, so they must not hold a token that can edit releases. Only the publish job gets `contents: write`, and it runs nothing from the repo except `gh`. Checkouts use `persist-credentials: false`; `gh` authenticates with `GH_TOKEN` and finds the repo through `GH_REPO`.

## Updates

Packaged apps check that repo a few seconds after launch (`electron-updater`). Settings → Updates, and **Paper → Check for Updates…**, share the same status. When a download finishes, **Restart to update** first asks the window to save pending edits, then calls `quitAndInstall`.

Updates are skipped in `pnpm dev` (check reports “latest”).

**Windows** installs unsigned updates. `electron-updater` only checks the installer’s Authenticode signature when `app-update.yml` has a `publisherName`, which electron-builder writes only for signed builds. The download is checked against the sha512 in `latest.yml`, fetched over HTTPS from GitHub.

**macOS** cannot update an unsigned build. `MacUpdater` hands the zip to Squirrel.Mac (Electron’s native `autoUpdater`), which only installs a bundle that satisfies the running app’s designated requirement. For an ad-hoc or unsigned app that requirement is the app’s own hash, so every new version fails with “Code signature … did not pass validation” after the whole zip has downloaded. `updates.ts` reads the code signature embedded in the running executable (`mac-signature.ts`). When it is ad-hoc or missing, the app still checks for updates but does not download them. Instead it shows “Paper X is available … Download it from github.com/LoganGillis/paper-code/releases.” Once releases are signed with a Developer ID, downloads turn back on by themselves. People on an unsigned build still have to install the first signed release by hand.

## Hardening

`electronFuses` in `electron-builder.yml` flips these in packaged builds:

| Fuse | Setting | Why |
| --- | --- | --- |
| `runAsNode` | off | `ELECTRON_RUN_AS_NODE` would turn Paper into a plain Node that can call `safeStorage` and unseal every secret. The script runner is a `utilityProcess`, which does not need this fuse. |
| `enableNodeOptionsEnvironmentVariable` | off | No `NODE_OPTIONS` / `NODE_EXTRA_CA_CERTS` injection. |
| `enableNodeCliInspectArguments` | off | `--inspect*` and `SIGUSR1` no longer open a debugger in main. |
| `enableEmbeddedAsarIntegrityValidation` | on | `app.asar` must match the hash in `Info.plist` (macOS) or the exe resource (Windows). |
| `onlyLoadAppFromAsar` | on | No loading an `app/` folder next to the asar. |
| `enableCookieEncryption` | off | Paper keeps no cookies. When on, Chromium reads the “Paper Safe Storage” keychain item at every launch, so each unsigned release (new hash) would show a keychain prompt at startup. Turn it on once builds are Developer ID signed. |
| `resetAdHocDarwinSignature` | on | Flipping fuses changes Electron Framework. Unsigned arm64 apps must be re-signed ad-hoc or they fail to launch. A Developer ID signature replaces this one later in the build. |

Packaged builds also exit at startup when launched with `--remote-debugging-port`, `--remote-debugging-pipe` or `--inspect*` (see `src/main/index.ts`). Chromium’s remote debugging is not covered by a fuse.

Check a build:

```bash
npx @electron/fuses read --app dist/mac-arm64/Paper.app
codesign --verify --deep --strict dist/mac-arm64/Paper.app
```

`ELECTRON_RUN_AS_NODE=1 Paper.app/Contents/MacOS/Paper -e '…'` should start the app instead of running the script. The hardened runtime in `mac:` only takes effect once the app is signed with a real identity.

## Icon

Replace these, then rebuild:

- `build/icon.png`
- `build/icon.icns`
- `build/icon.ico`
- `resources/icon.png` (window / Linux fallback)

## Signing (certification)

Unsigned builds work, but Gatekeeper (Mac) and SmartScreen (Windows) will warn. There is no single “app store cert” — each OS has its own publisher identity.

### macOS — Apple Developer ID + notarize

1. Enroll in the [Apple Developer Program](https://developer.apple.com/programs/) ($99/year).
2. In Certificates, Identifiers & Profiles, create a **Developer ID Application** certificate (this is what Gatekeeper wants — not an Apple Development / Mac App Store cert).
3. Install the cert in Keychain on the Mac that builds, or export a `.p12` and set `CSC_LINK` + `CSC_KEY_PASSWORD`.
4. Create an [app-specific password](https://appleid.apple.com) for notarization.
5. Install the Developer ID cert in Keychain. The next `pnpm release` signs automatically when a **Developer ID Application** identity is present (no extra config).
6. In `electron-builder.yml` set `mac.notarize: true`, then publish with:

```bash
APPLE_ID=you@apple.com
APPLE_APP_SPECIFIC_PASSWORD=xxxx-xxxx-xxxx-xxxx
APPLE_TEAM_ID=XXXXXXXXXX
```

After that, first-open should not show the unidentified-developer block, and in-app updates on macOS start downloading again (see Updates).

### Windows — Authenticode

Microsoft does not notarize apps. You buy a **code signing certificate** from a public CA and sign the `.exe`. SmartScreen reputation then builds with downloads; an **EV** cert is trusted sooner.

Since 2023 the private key cannot just be a file on disk. Typical options:

| Path | Who it’s for | Notes |
| --- | --- | --- |
| [Azure Trusted Signing](https://learn.microsoft.com/en-us/azure/trusted-signing/) | CI, cheapest for an individual | Cloud HSM, identity check, signs from GitHub Actions |
| SSL.com / DigiCert / Sectigo **OV** | Small org | USB token or their cloud signer (~a few hundred USD/year) |
| Same vendors **EV** | If SmartScreen must be quiet on day one | Stricter identity check, more expensive |

electron-builder signs when it sees `CSC_LINK` + `CSC_KEY_PASSWORD`, or Azure Trusted Signing env vars in CI. Leave them unset to keep shipping unsigned.
