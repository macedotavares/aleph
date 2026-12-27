# Download

## Mac

[Download for Mac](https://github.com/macedotavares/aleph/releases/latest/download/Aleph.dmg) [All releases](https://github.com/macedotavares/aleph/releases)

Aleph is in beta, so keep a backup of your notes. [What that means](#what-beta-means)

Aleph runs on Macs with Apple silicon (M1 or later), and Intel Macs aren't supported. The download is about 300 MB.

1. Open the disk image you downloaded.
2. Drag Aleph into your Applications folder.
3. Open Aleph. It's signed and has been checked by Apple (notarized), so macOS opens it without a warning.

## What beta means

Aleph works, and I use it every day, but it isn't finished. I make it on my own, and it changes often.

- **You may meet bugs.** A few recent ones could lose something you had typed. I always fix those first.
- **Keep a backup of your notes.** They're plain text files in a folder, so copying the folder is enough, and you can read them without Aleph.
- **Tell me what breaks.** [Open an issue](https://github.com/macedotavares/aleph/issues) on GitHub.

Beta ends with version 1.0. The [roadmap](https://alephweb.org/roadmap) says what's left before then.

## Windows and Linux

Installers for both are on the [releases page](https://github.com/macedotavares/aleph/releases). They're unsigned. A contributor has installed and started Aleph on Linux, and I've done the same on a Windows PC. I use the Mac version myself every day, so on the other two some things may not work.

- **Windows:** download [Aleph-Setup.exe](https://github.com/macedotavares/aleph/releases/latest/download/Aleph-Setup.exe). Windows shows a SmartScreen warning at the first install. Choose More info, then Run anyway.
- **Linux:** download the AppImage or the `.deb` package.

If you try one and something breaks, [please tell me](https://github.com/macedotavares/aleph/issues).

## iPhone

There's no download for the iPhone companion yet. For now, the only way to get it is to build it onto your phone with Xcode, from the [repository](https://github.com/macedotavares/aleph).

## Updates

On the Mac, Aleph checks for new versions in the background, downloads them, and installs each one the next time you quit and reopen Aleph. You can turn automatic updates off and choose when to download. See [what changed in each release](https://alephweb.org/changelog).

## Your notes are safe if you uninstall

Your notes live in a folder, as plain text files. Uninstalling Aleph leaves that folder alone, and you can open the files in any text editor.

## Build it yourself

Aleph is open source, so you can build it from the code. You need an Apple silicon Mac, Node 22.23 or later, and pnpm 9.

```
git clone https://github.com/macedotavares/aleph.git
cd aleph
pnpm install
cd packages/desktop
pnpm package
```

The app lands in `packages/desktop/release/mac-arm64/Aleph.app`. macOS opens it without a warning, because it only checks apps that arrive from the internet. If you copy the app to another Mac, macOS will block it there the first time. To open it, go to System Settings › Privacy & Security and choose Open Anyway beside Aleph.
