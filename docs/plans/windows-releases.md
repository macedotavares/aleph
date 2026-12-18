# Windows releases: an unsigned installer from the same releases page

Decided 2026-12-18, at the author's word, after the Mac's test releases shipped
(`test-releases.md`). Question: "Now, what would the process for windows be
like? I won't buy another developer license." Then: "I have a windows pc I can
test on, but not build." Backlog #1685.

**Status: planned, waiting on the author's approval and the one question under
Decide first.**

## Decided

- **Unsigned, from `aleph-releases`.** No certificate is bought. At the first
  install, SmartScreen shows "Windows protected your PC" once, and a person goes
  on with More info › Run anyway. A PC with Windows 11's Smart App Control on,
  and many work PCs, block an unsigned app outright. Set aside for now:
  - **The Microsoft Store.** Free for individuals since September 2025, and
    Microsoft signs what it ships. But each release is reviewed, and the Store
    updates the app in place of Aleph's own updater.
  - **Azure Artifact Signing.** Paid, and open to individuals only in the US and
    Canada.

  Either can follow if a tester's PC blocks the installer, or when Aleph goes
  public.
- **Updates as on the Mac.** The same update service, the same "Restart to
  update" button and the same About › Updates (`test-releases.md`).
  - electron-updater 6.8 installs an unsigned update when the app names no
    publisher. `win.verifyUpdateCodeSignature: false` says so in the config, so
    the build keeps working under electron-builder 27, which refuses an unsigned
    build's update file without it.
  - No signature says who made an update. What guards it is the release
    repository: HTTPS, the sha512 in `latest.yml`, and the author's GitHub
    account, with two-factor sign-in on.
  - An update downloaded by the updater carries no mark of the web, so
    SmartScreen asks only at the first install.
- **Built on GitHub's Windows machines, in the public `aleph-releases`.** The
  author's PC tests but doesn't build. A Windows build made on the Mac can't be
  run there to check it, and it would need Windows' git fetched by hand.
  - GitHub Actions is free for a public repository, so the build neither waits
    on the private repository's allowance (board #1457) nor spends it.
  - The workflow checks out the private source at the release's tag with a
    read-only key. Its file and its logs are public; the source is not.
  - The Ports workflow (`.github/workflows/ports.yml`) built Windows in 4½
    minutes on 2026-12-01, so the toolchain already works there.
- **x64 first**, which covers nearly every Windows PC. ARM64 follows when a
  tester needs it: dugite and onnxruntime-node both ship it.
- **The release channel only.** Windows gets "Aleph", with its data in
  `%APPDATA%\Aleph` (`electron/main/channel.ts`). No dev channel is built for
  Windows; the Ports workflow stays the everyday check that nothing Mac-only
  slipped in (roadmap, Cross-roadmap conventions).
- **One download link.** The installer is always `Aleph-Setup.exe`
  (`nsis.artifactName`), so
  `https://github.com/macedotavares/aleph-releases/releases/latest/download/Aleph-Setup.exe`
  fetches the newest build. `latest.yml` and the `.blockmap` keep their names:
  the updater reads them.
- **One version and one tag.** A release's Windows build is made from the Mac
  release's tagged commit and carries its version.
- **Copyleft source travels with it**, as on the Mac. Windows' FFmpeg comes
  from the same source as the Mac's. Windows' git is a different build:
  dugite-native's windows-x64 download, built from Git for Windows' MinGit,
  which holds more copyleft parts than the Mac's single executable.

## How a release runs

1. **On the Mac**, `pnpm release` builds, signs and notarizes as now, but makes
   the GitHub release a draft with the Mac's files and sources.
2. It starts the Windows workflow in `aleph-releases` for that tag and draft
   (`gh workflow run`) and waits for it (`gh run watch`).
3. **The workflow** runs on `windows-latest`:
   1. It checks out `macedotavares/aleph` at the tag, with full history:
      `scripts/aleph-version.mjs` counts the commits.
   2. It runs `pnpm install` and `pnpm release:windows`.
   3. It uploads `Aleph-Setup.exe`, its `.blockmap`, `latest.yml` and the
      Windows sources to the draft.
4. **On the Mac**, `pnpm release` checks that the draft holds both platforms'
   files, then publishes it. A draft is invisible to the updater and to
   `releases/latest`, so neither platform sees a half-made release.
5. **If the Windows build fails**, the draft waits for a rerun (the
   recommendation; see Decide first).

The workflow stays thin: checkout, install, one script, upload. The build's
steps live in this repository, beside the source they build, so the public
repository holds no build logic to keep in step.

## What the author does

1. **A read-only key for the build.**
   1. On GitHub, go to Settings › Developer settings › Personal access tokens ›
      Fine-grained tokens › Generate new token.
   2. Set Repository access to only `macedotavares/aleph`, and Permissions ›
      Contents to Read-only. Give it an expiry of up to a year; GitHub emails
      before it ends.
   3. In `aleph-releases`, go to Settings › Secrets and variables › Actions ›
      New repository secret, and save it as `ALEPH_SOURCE_TOKEN`.

   The key is never pasted into a chat.
2. **The first test round, on the PC.** Install the first Windows build, go
   through the checklist under Tests, and send what looks wrong. Aleph has never
   run on Windows, so expect a few rounds of a fix and a new build.
3. **Each release after that:** install it on the PC before telling anyone.
4. **Answer Decide first.**

## What Claude builds

1. **The installer** (`electron-builder.release.yml`):
   - `win.target` nsis, x64.
   - `nsis`: one-click and per-user, so it asks for no administrator.
     `artifactName: Aleph-Setup.exe`. `deleteAppDataOnUninstall` stays false,
     so removing Aleph leaves the person's settings and index. The workspace
     folder is never Aleph's to remove.
   - `win.verifyUpdateCodeSignature: false`.
   - `win.files`: the same list as the Mac's, keeping onnxruntime-node's
     Windows binaries and dropping the Mac's and Linux's.
   - The `aleph://` scheme is registered at run time on Windows too
     (`setAsDefaultProtocolClient`, `electron/main/url-scheme.ts`), and a link
     arrives through `second-instance` (`electron/main/index.ts`), which exists
     already.
2. **Windows' git.** Today a Windows build looks for the Mac's path
   (`git/bin/git`), finds nothing and keeps no History, with only a console
   warning. dugite's Windows git is `git/cmd/git.exe`, which runs from the
   folder beside it, so the Windows bundle carries the whole folder. The
   path per platform moves into `electron/main/platform.ts`, which the History
   code and `index.ts` read.
3. **`scripts/release-windows.ts`** (`pnpm release:windows`). It refuses to run
   anywhere but Windows. It fetches the model, builds the map's world, runs
   electron-vite, and runs electron-builder with the release config, the
   version arguments and `--publish never`. It then checks that
   `Aleph-Setup.exe` and `latest.yml` are there.
4. **The Windows sources** (`scripts/release-sources.ts`). It gains the
   win32-x64 parts:
   - Git for Windows' source at the tag the MinGit build names.
   - The source of each copyleft package MinGit holds, read from the package
     list in the download. To confirm on the first build: that list is
     `etc/package-versions.txt`, as in Git for Windows' own builds.
   - FFmpeg, as for the Mac.

   `SOURCES.md` lists both platforms' parts.
5. **The workflow**, `.github/workflows/windows.yml` in `aleph-releases`, run by
   hand only (`workflow_dispatch`, with the tag and the draft as inputs). Its
   permissions are `contents: write` on `aleph-releases` alone. This plan,
   approved, is the author's word to add it to that repository.
6. **`scripts/release.ts`**: the draft, the workflow and its wait, the check
   that both platforms are in the draft, and the publish. `--check` also
   confirms that the workflow exists and that the secret is set.
7. **The README of `aleph-releases`** gains a Windows section: the link, what
   SmartScreen shows and the two clicks past it, and that updates arrive on
   their own. Its words follow `docs/voice-and-words.md` and its UX copy skill.
8. **The fixes the first test round finds**, each a commit with its test.

## States and motion

No new UI. The installer is NSIS's one-click window: a bar while it copies,
then Aleph opens. The update button and Settings › About › Updates are the
Mac's, with their states (`test-releases.md`, States and motion). The window's
own controls on Windows are drawn already (spec §13.3, The Window).

## Tests

- **Unit**, beside the code:
  - Which built files belong to each platform's release, and the check that a
    draft holds both, as pure functions in the release scripts.
  - The git path per platform, in `platform.ts`'s test.
- **The workflow's own run.** A failed build publishes nothing.
- **Screenshots before an install.** The Ports workflow's screenshots of the
  Windows build (`scripts/ports-screenshots.mjs`) show the first window before
  the author installs anything.
- **The author's PC, at the first test round:**
  1. Install from the link, past SmartScreen.
  2. Make a workspace.
  3. Write, quit and reopen: the rows are there and in the `.org` files.
  4. Search by meaning: the model loads.
  5. History: git runs.
  6. The Map.
  7. An `aleph://` link from another app.
  8. The MCP connection.
  9. Uninstall: the workspace stays.
- **The update path**, proven as the Mac's was: install release N, publish
  N+1, see "Restart to update", and come back on N+1.
- No e2e spec runs on Windows. The specs run on the Mac and in the cloud
  (Linux).

When it ships, `docs/engine.md`, Updates, gains the Windows lines, and the
spec's Packaging row says what Windows ships.

## Decide first

1. **When the Windows build fails, does the release wait, or go out for the Mac
   alone?**
   - **Wait (recommended):** the draft stays unpublished until a rerun
     succeeds. Mac users get the release a little later, and neither download
     link ever breaks.
   - **Mac alone:** the Mac's release publishes at once. Until a Windows build
     lands in it, the newest release holds no `Aleph-Setup.exe` or
     `latest.yml`: the Windows download link fails, and installed Windows
     copies report a failed check.

   Asked on backlog #1685.
