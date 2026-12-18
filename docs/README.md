# The docs

Start with [`architecture-in-a-page.md`](architecture-in-a-page.md), then pick what you need.

## Current guidance

| File | Read it to learn |
|---|---|
| [`spec.md`](spec.md) | What Aleph does, feature by feature, as built. |
| [`roadmap.md`](roadmap.md) | The five phases, their stages, and why they run in that order. |
| [`engine.md`](engine.md) | How each area of the engine works, its rules and the tests that hold them. |
| [`repo-map.md`](repo-map.md) | Where each kind of code lives, and which helpers exist. |
| [`testing.md`](testing.md) | How to run unit tests, end-to-end specs and builds. |
| [`design-system.md`](design-system.md) | The visual primitives, tokens and motion. |
| [`voice-and-words.md`](voice-and-words.md) | How every string a person reads is written. |
| [`dependencies.md`](dependencies.md) | Each dependency and why it is there. |
| [`quality/gates.md`](quality/gates.md) | The automated checks, and the numbers they hold. |
| [`backlog.md`](backlog.md) | How the maintainer's private backlog is kept. |

## The ledgers

These list what drifts from the rules and what remains to fix: [`architecture-audit.md`](architecture-audit.md), [`efficiency-audit.md`](efficiency-audit.md), [`code-health-audit.md`](code-health-audit.md), [`copy-audit.md`](copy-audit.md), [`test-audit.md`](test-audit.md).

## Plans are history

[`plans/`](plans/) holds one file for each stage or item, written before its code. A plan states its status in a line near the top. A plan marked shipped records what was decided and why at the time. It can lag behind the code: when a plan and `engine.md` disagree, `engine.md` is current.

To find the plan behind a feature, search the folder for the feature's name, or follow the link from the area's section in `engine.md`.

## The archive

[`archive/`](archive/) is frozen history: shipped roadmap write-ups and old task lists. It is never current guidance.
