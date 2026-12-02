// The ledger's section on the gates that hold these numbers (stage CH1). It is
// text the baseline script writes into docs/code-health-audit.md whole, so the
// ledger stays a file no one edits by hand. The gates themselves are described
// in docs/quality/gates.md.
export const GATES_SECTION: string[] = [
  '## The gates that hold these numbers',
  '',
  'Stage CH1 (`docs/plans/code-health.md`) put a command behind each measure. They are described in `docs/quality/gates.md`; this section says which number each one holds.',
  '',
  "- **The ratchet** (`pnpm check:ratchet`): the counters of measure 3, 10 and 11 (`as any`, `as unknown as`, `@ts-ignore`, `eslint-disable`, skipped and focused tests, TODO, FIXME) against ceilings in `docs/quality/ratchet.json`; every file over 1,000 lines against its ceiling in `docs/quality/file-size-ceilings.json` (measure 1; ESLint's own freeze of `max-lines` lets a frozen file grow, the ceiling does not); and the numbers of this baseline, of the suppressions and of the other gates' frozen lists against the last commit. A number rises only in a commit whose message starts with `ratchet:`.",
  '',
  '- **The commit hook** (`lefthook.yml`, installed by `pnpm install`): on each commit the changed files go through ESLint (the frozen suppressions held), a Prettier check that rewrites nothing and spares a file that did not match at HEAD, the type check of their packages, and the whole-repo checks of dead code, architecture and duplication, a secrets scan and the ratchet; the commit message is read for the `ratchet:` marker. It takes 4 to 17 seconds on commits of 1 to 200 files, against a budget of 30.',
  '',
  "- **The Claude Code hooks** (`.claude/settings.json`): after each edit of a TypeScript file ESLint, the Prettier check and the size ceiling run on that file; a session may not edit a gate's configuration, the suppressions, the baseline or the ratchet, skip the commit hooks, freeze new violations or make a `ratchet:` commit (the user can allow an edit for one session with `ALEPH_GATES_OVERRIDE`); and a session that is about to end runs the ratchet and the commit hook's checks on what it changed, and goes on until they pass, within 50 seconds and three tries at one failure.",
  '',
  "- **The supply chain**: a dependency a `package.json` gains needs a line in `docs/dependencies.md` with its reason, checked by `pnpm check:dependencies`, which also reads the lockfile's hosts and hashes (measure 8); `pnpm audit:deps` and `pnpm audit:osv` fail on an advisory that is not on `docs/quality/advisories-known.json`, the list of the day the gates went in. The packaged-app spec (`packages/desktop/e2e/packaged-app.spec.ts`, measure 9) reads the build's window settings, page policy and fuses and holds each no weaker than it was.",
  '',
]
