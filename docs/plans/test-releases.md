# Test releases: signed downloads and an update button


> **Amended 2026-12-18.** The releases moved into the one public repository, `macedotavares/aleph`, which holds the source and the releases (`public-repository.md`). Where this plan says a downloads-only repository, read the source repository's Releases page. The 0.1.75 and 0.1.76 builds checked a repository that no longer ships updates.
Decided 2026-12-17, at the author's word. A colleague, and perhaps a couple
more, want to test Aleph. Question: "How can I make it as easy as possible for
them to download (and get updates to) Aleph? ... an update check, so that when
a new build is published it is automatically downloaded and a button appears
(then the app restarts and the update is installed, like in other apps)."

**Status: shipped 2026-12-18.** Signing, notarization, the release script, the
update service, the button and About › Updates are built and proven on real
builds: `v0.1.75` and `v0.1.76` are published at `aleph`, and a copy of
0.1.75 installed from `Aleph.dmg` updated itself to 0.1.76 through "Restart to
update". The everyday build is the dev channel (Two channels, below).

## Decided

- **Signing: the full design.** The Apple Developer Program ($99 a year), a
  Developer ID Application certificate, hardened runtime and notarization.
  Ad-hoc signing ends. Notify-only updates were set aside: macOS's updater
  accepts only a build signed by the same Apple identity as the one running,
  so the ad-hoc route would be rebuilt later.
- **Hosting: a public releases repository**, `macedotavares/aleph`,
  holding downloads only. The source stays in the private repository until the
  website goes public (roadmap, 2026-11-21). The updater reads the public
  repository, so no token sits inside the app. Aleph is GPL-3.0-or-later:
  anyone who receives a build may ask for its source. The author checks what
  that asks of him before the first build leaves.
- **The bundle id stays `com.aleph.desktop`** (the author, 2026-12-18). It needs
  no domain, a later domain or product name leaves it unchanged, and it matches
  the phone's `com.aleph.mobile`. The updater's signature check names it, so it
  can't change once a signed build is out.
- **One download link.** The disk image is always `Aleph.dmg`
  (`electron-builder.yml`, `dmg.artifactName`), so
  `https://github.com/macedotavares/aleph/releases/latest/download/Aleph.dmg`
  fetches the newest build. The zip and `latest-mac.yml` keep their names: the
  updater reads them.
- **Copyleft source travels with every release.** The bundle holds git
  (GPL-2.0-only, dugite-native's build) and Electron's FFmpeg (LGPL-2.1+).
  `scripts/release-sources.ts` downloads their exact source from the pins in
  `node_modules` and `pnpm release` attaches it, with `SOURCES.md`, to the
  release. `aleph` opens with a README for the people the link goes to.
- **A release is made when the author says so**, tagged `v0.phase.stage`'s
  next patch, never per commit.
- This moves the signing, notarization and auto-update of R1 (roadmap, phase 3)
  ahead of the rest of R1. Onboarding, the empty first run and the public
  announcement stay in R1.

## Two channels

Decided 2026-12-18, at the author's word. The author dogfoods the dev build
daily and needs the view a colleague has: first run, the starter content, the
update button. Both live on one Mac:

| | Dev | Release |
|---|---|---|
| Shown as | Aleph Dev | Aleph |
| Bundle id | `com.aleph.desktop.dev` | `com.aleph.desktop` |
| Data | `Application Support/Aleph Dev` | `Application Support/Aleph` |
| Built by | `pnpm package`, `pnpm dev`, the e2e runs (`electron-builder.yml`) | `pnpm release` (`electron-builder.release.yml`, which extends it) |
| Updater, `aleph://` links | off | on |

Both bundles are still `Aleph.app` with `Contents/MacOS/Aleph`, so build
recipes keep their paths. The release bundle's `package.json` carries
`alephChannel: release` (`extraMetadata`), which `electron/main/channel.ts`
reads before anything asks for the data folder. `channel.test.ts` holds it.
A release copy never opens the dev build's data, so it can't migrate it
(migrations are forward-only, rule 6), and the update test runs on it with no
effect on the everyday Aleph.

## What the author does

1. Enrol in the Apple Developer Program as an individual (usually a day or two).
2. In developer.apple.com, create a Developer ID Application certificate and
   install it in the Mac's keychain (Xcode › Settings › Accounts › Manage
   Certificates).
3. Create an App Store Connect API key (Users and Access › Integrations) for
   notarization and give the session its key id, issuer id and the `.p8`
   file's path. The session stores them in the Mac's keychain, never in the repo.
4. Create the empty public repository `aleph`.

## What Claude builds

1. **Signing.** `electron-builder.yml`: `identity` is the Developer ID,
   `hardenedRuntime: true`, an entitlements file (library validation off for
   the unpacked native modules, JIT for V8), `notarize: true`. The ad-hoc
   comments are removed in the same commit. The packaged-app spec's fuses and
   signature checks stay.
2. **The release script**, `pnpm release` in `packages/desktop`: refuses a
   dirty tree or an untagged commit, builds, signs, notarizes, checks the
   result with `spctl` and `stapler validate`, publishes DMG, zip and
   `latest-mac.yml` to a GitHub Release of `aleph`. The same steps
   become a workflow when Actions is back.
3. **The updater**, a service in `electron/main/services/` (rule 1: no logic in
   components): `electron-updater` against the releases repository, a check at
   launch and every 6 hours, a download in the background, an IPC channel for
   its state, and `quitAndInstall` on the button. Settings gains a "Check for
   updates" row and an "Update automatically" switch (on).
4. **The button**, in the title bar's right end, beside the existing controls:
   it shows only when an update is downloaded. Its states, motion and words
   (`docs/design-system.md`, `docs/voice-and-words.md`, the UX copy skill) are
   drawn in this plan before the code.
5. **Guards.** A build whose signature fails never publishes. An update whose
   download fails shows nothing and tries at the next check. An update that
   fails to install leaves the old app running. Migrations stay forward-only
   (rule 6): a colleague's workspace opened by a newer build opens in an older
   one only by reinstalling, so the updater never offers an older version.

## States and motion (to fill before code)

| State | What the person sees | Motion |
|---|---|---|
| No update | Nothing | none |
| Downloading | Nothing | none |
| Downloaded | "Restart to update" button appears at the title bar's right end | fades in at `quick` |
| Restarting | The window closes and reopens on the new version | the OS's |
| Check fails | Settings' row says when it last checked and why it could not | none |

## Tests

A unit test holds the updater service's state machine (checking, downloading,
downloaded, failed) with a fake feed. An e2e spec holds the button's presence
once the service reports "downloaded". The signature and notarization are
checked by the release script on the real build: no test can stand in for
Apple.

## Decide first

Nothing open. The enrolment, the certificate and the API key come from the
author before step 1 can run.
