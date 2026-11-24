# Runs in the cloud

What Claude Code sessions in the cloud ran, newest first, so the Mac's session
can join their results to its own (`docs/testing.md`, In the cloud). A run
holds for its commit: after a merge or a change, run it again. Times here are
the cloud's and say nothing of the Mac's; counts and pass or fail carry over.

Each run: the date, the branch and commit, the machine, what ran, how long it
took, and every failure sorted three ways:

- **Any machine.** It fails on the Mac too: the test or the code is wrong.
  These are the run's findings.
- **The cloud's.** It fails for a reason only the container has (a timing on
  a slower machine, root, no model, Linux's key names or drawing). Nothing to
  change; the Mac's run covers it.
- **To check on the Mac.** Linux behaves otherwise and the cause isn't known.
  Run the spec on the Mac before changing anything for it.

## 2026-11-24, the first run

Branch `claude/laughing-faraday-ckuyyi`. The code under test is main's
b5cb7da: the branch's commits change specs, docs and the build script, not
the app. The machine: 4 cores of a 2.1 GHz Xeon, 16 GB, Linux, as root.

### Unit tests and type checks

| Run | Took | Result |
|---|---|---|
| Desktop, `pnpm test:guarded --full`, Node 22 | 37 min, one worker | 3,144 passed, 51 failed, 18 skipped, of 3,213 |
| The 9 failing files again, Node 24 | | 113 passed, 11 failed |
| `@aleph/org` | 7 s | 264 passed |
| `@aleph/shared` | 9 s | 278 passed |
| `@aleph/api` | 1 s | 1 passed |
| `@aleph/embeddings` | | no test files (vitest exits 1 when it finds none) |
| `@aleph/site` | 9 s | 79 passed, 1 failed |
| `pnpm typecheck`, every package | 24 s for the desktop | clean |

40 of the desktop's 51 failures were Node 22's: it has no `Float16Array`,
which the semantic store uses (`indexer.test.ts`, `vector-store.test.ts`).
Under Node 24, the Node Electron 44 runs, they pass. The setup script says
so. The other 11:

**Any machine (2):**

- `services/take-away.test.ts`, "reads every table of the index it must":
  `list_rows`, added by a13d682 (2026-11-22), is in none of the test's three
  lists of tables (owned, kept from those, elsewhere).
- `packages/site`, `test/glyphs.test.ts`, "draws the halo as the app does":
  928e1ad made the app's halo a `<span>` with a conic gradient, and the test
  still reads an SVG circle from `BulletShape.tsx`. The site's halo follows
  the app's, or the test goes.

**The cloud's (9):**

- Timings on a slower machine, with the e2e suite running beside them:
  `services/value-labels.test.ts` (a step under 50 ms: 85 and 99 ms here),
  `services/place-pins.test.ts` and `src/lib/map/clusters.test.ts` (seeds 1
  to 3; walks past vitest's 5 s). A unit test that asserts milliseconds is
  the Mac's.
- Root: `workspace-trash.test.ts`, "replaces an unreadable file", and
  `open-workspace.test.ts`, "unreadable: the index stands". Both make a file
  unreadable with `chmod 000`, which root reads anyway.
- x86: `semantic/kernel.test.ts`, "the relaxed build", and two of
  `semantic/vector-store.test.ts` (the index's rows, a search ranked as a
  float search). The kernel's relaxed SIMD dot product is one the standard
  lets differ by processor, and on x86 it gives other sums (-63,314 for
  -7,762). On Apple silicon it's right. **For a port:** search by meaning on
  an Intel or AMD machine would rank wrongly until the kernel picks the
  standard build there.

### E2E

Running.
