# Contributing to Aleph

Thank you for reading the code. This page says how to build it, how to test a change, and what to expect.

## Start with an issue

For a bug, open an issue with the bug form. For an idea, use the idea form, or start a discussion if you want to talk it over first. For anything large, such as a new feature or a change to the file format, open an issue before you write code. Aleph's design follows a roadmap and a set of rules in [CLAUDE.md](CLAUDE.md), and a change that meets them is easier to accept when its shape is agreed first.

## Build and run

Follow the steps in the [README](README.md). Then, in `packages/desktop`, `pnpm dev` runs the app with live reload.

## Test a change

[docs/testing.md](docs/testing.md) is the routine. In short:

- A change lands with the tests that hold it. A bug fix comes with a test that fails before the fix. Behaviour a person sees comes with an end-to-end spec in `packages/desktop/e2e/`.
- Run the unit tests for the files you changed, in `packages/desktop`: `pnpm test:guarded <test files>`. The script limits memory, because the suite can take most of a laptop's RAM. Run the whole suite once at the end with `pnpm test:guarded --full`, and never plain `pnpm test`.
- End-to-end specs run against a build you keep outside `release/`, as testing.md describes.
- Before you push, run `pnpm private-scan` in `packages/desktop`. It needs a workspace of the maker's, so contributors can skip it.

## Send the change

Keep a change to one concern. Fill in the pull request template: what changed, why, and which tests hold it. Write any text a person reads to [docs/voice-and-words.md](docs/voice-and-words.md).

## Your contribution's licence

What you contribute is licensed under the licence of the part you change: GPL-3.0-or-later, or AGPL-3.0 for `packages/api`. There is no contributor agreement.

## Made with Claude Code

Most of Aleph's code is written by Claude Code, working from [CLAUDE.md](CLAUDE.md): a brief of the architecture's rules, and the checks that hold them. Read it before a larger change. It is also the shortest tour of how the project fits together, and [docs/architecture-in-a-page.md](docs/architecture-in-a-page.md) is the shortest one after it.

A pull request written with an AI assistant is welcome. Its author has read the change, run it, and can answer questions about it.

## Conduct

[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) says what to expect.
