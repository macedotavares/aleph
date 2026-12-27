# Roadmap

_See what already shipped in the [changelog](https://alephweb.org/changelog)._

## The aim

Aleph is meant to become an open, free tool for thought, where a note written in one workspace can be linked to and shared from any other. I want Aleph to start as the best tool one person can use on their own, and then grow outward from there in five phases.

## Now

**Phase 1: Aleph for one person, on one computer.** Every feature planned for this phase is built. What remains is making the app dependable for daily use. I want to be absolutely sure that nothing you write can be lost or misplaced, that the gestures you use every day always work, and that it stays fast with 100,000+ nodes. I’ll only move on when two weeks of daily use turn up nothing new.

- **Dependable.** I'm fixing the bugs and rough edges that daily use turns up, starting with anything that could lose a note or move it by accident.
- **Formulas that read further.** Since [0.1.78](https://alephweb.org/changelog), formulas can give a list, read the nodes around a node and build a node's text from its properties. Next, I'll teach them the dates in a node's life (when it was made, changed, done or scheduled) and a spreadsheet's date functions, and after that a node's value on a past day, read from History.
- **The first public release.** Version 1.0 will add a guided first run for people who start from an empty workspace. The signed Mac download and automatic updates already arrived in [0.1.77](https://alephweb.org/changelog).
- **Windows and Linux.** Builds for both exist. A contributor has tried the Linux one, and I've installed and started the Windows one. They're unsigned, and they [need people to test them](https://alephweb.org/open-source#how-to-contribute) before anyone relies on them.

## Next

**Phase 2: Launching the iPhone companion.** The phone app reads your whole workspace, searches it and captures into today's page. It will soon be able to edit, and every change will sync between devices.

**Phase 3: publishing.** Choose a node and publish it under your name. Everything is cryptographically signed, so people can tell it’s yours. It gets a public address where anyone can read it, and later other Aleph users will be able to embed it. The server that keeps what you publish is built, and so is the Publish action, which sends a node together with everything under it. I'm trying both in a test version of Aleph, so the version you download can't publish yet. Files and images come next, and after them reading other people's published nodes inside Aleph. Publishing arrives after the first public release.

## Later

**Phase 4: working together.** You'll be able to share a node with another person and edit it with them at the same time. The node appears in both of your outlines, and each of you sees where the other is typing.

**Phase 5: the Aleph Federation Network.** Workspaces will join an open network in which every node has its own address. You'll be able to link to nodes in other people's workspaces, and browse and search them. No single company runs the network.

## Follow along

Aleph is open source. Watch the [repository](https://github.com/macedotavares/aleph) on GitHub to see what I'm working on, and open an issue to tell me what you'd like to see.
