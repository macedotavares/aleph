# Hardening a large AI-written TypeScript/Electron monorepo: research report

Date: 2026-11-30. Method: web search plus recall. Items marked **[UNVERIFIED]** I could not confirm from a source in this session; items marked **[RECALL]** come from prior knowledge and should be checked with `npm view <pkg> version time` before adoption.

Key finding up front: ESLint v9 reached end-of-life on 2026-08-06 and ESLint v10 (released Feb 2026, flat config only) is current ([ESLint v10 release](https://eslint.org/blog/2026/02/eslint-v10.0.0-released/), [InfoQ](https://infoq.com/news/2026/04/eslint-10-release)). A new setup for Aleph should target v10 and check each plugin's peer range first.

---

## PART A. Catalogue of AI-code pitfalls

Evidence-strength note: most quantitative studies come from vendors (GitClear, Veracode) or are older (Stanford used codex-davinci-002). They show direction. They do not give Aleph-specific rates. Aleph's own baseline (Part C) is the real evidence.

### A1. Duplication and copy-paste drift
- **Looks like:** the same helper (path normaliser, id check, debounce, row-to-block mapper) written 5 times in different packages with small differences; near-identical React components with a changed prop; two SQL statements that differ by one column.
- **Evidence:** GitClear's 2025 report (211M changed lines) found blocks of 5+ duplicated lines rose about 8x during 2024 and moved (refactored) lines fell 39.9% ([DevClass summary](https://www.devclass.com/ai-ml/2025/02/20/ai-is-eroding-code-quality-states-new-in-depth-report/1626250), [The New Stack](https://thenewstack.io/ai-coding-duplication-rose/)). A later GitClear report (623M changes, 2023-2026) reports block duplication up 81% and legacy refactoring down 74% (via search summary; primary page not opened **[UNVERIFIED]**). GitClear sells analytics; DORA 2024 reported a contrary small quality gain, so the finding is contested.
- **Detector:** `jscpd` with a threshold; `sonarjs/no-identical-functions`, `sonarjs/no-duplicate-string`, `sonarjs/no-identical-expressions`; ts-morph script comparing function body hashes.

### A2. Dead and orphaned code
- **Looks like:** exports nothing imports, IPC channels registered but never invoked from the renderer, migrations or services for removed features, old versions of a component left beside the new one, unused dependencies. Aleph's CLAUDE.md already has a "No Orphaned Code" rule, which no tool currently enforces.
- **Evidence:** the same GitClear decline in moved/deleted code is consistent with additive-only edits. No dedicated study found.
- **Detector:** `knip` (files, exports, types, dependencies, unlisted dependencies, unresolved imports); `tsc --noUnusedLocals --noUnusedParameters`; `typescript-eslint/no-unused-vars`; `ts-prune` is superseded by knip.

### A3. Oversized files/functions, low cohesion
- **Looks like:** 3,000-4,500 line files, functions with deep nesting, a "services" file that mixes SQL, IPC and business rules. Agents append to the file in front of them and rarely split it, since editing one open file is cheap in their context.
- **Evidence:** indirect only (GitClear refactoring decline; DORA 2025 notes AI encourages larger changesets, [DORA 2025](https://dora.dev/dora-report-2025/)). **[UNVERIFIED]** that anyone has measured file-size growth specifically.
- **Detector:** ESLint `max-lines`, `max-lines-per-function`, `complexity`, `sonarjs/cognitive-complexity`, `max-depth`, `max-params`; a 10-line shell/`wc -l` ratchet script.

### A4. Hallucinated dependencies and slopsquatting
- **Looks like:** an `import` or a `package.json` entry for a package that does not exist, or one an attacker registered after models began suggesting the name.
- **Evidence:** Spracklen et al., "We Have a Package for You!" (USENIX Security 2025): 16 models, 576,000 samples; commercial models hallucinated under 5% of the time, open models up to over 20-25%; 205,474 unique hallucinated names ([arXiv 2406.10279](https://arxiv.org/html/2406.10279v3)). The 19.7% headline figure appears only in a secondary source **[UNVERIFIED]**. Term and risk summary: [Socket](https://socket.dev/blog/slopsquatting-how-ai-hallucinations-are-fueling-a-new-class-of-supply-chain-attacks), [Kaspersky](https://www.kaspersky.com/blog/ai-slopsquatting-supply-chain-risk/53327/).
- **Risk for Aleph:** low in practice, because Claude Code usually runs `pnpm add` and sees a 404 for a fake name. The residual risk is a name that is real but malicious, or a lookalike.
- **Detector:** Socket (GitHub app or CLI) on every PR that touches `package.json` or the lockfile; `lockfile-lint` for registry host and integrity; `pnpm audit`/`osv-scanner`; a rule that new dependencies need a line in a `docs/dependencies.md` with reason (checked by a script that diffs `package.json` against that file).

### A5. Outdated or deprecated API use
- **Looks like:** `ipcRenderer.sendSync`, `remote` module patterns, the old `new-window` event where `setWindowOpenHandler` now applies, old `better-sqlite3` APIs, React class lifecycles, `new Buffer()`, `fs.exists`, `url.parse`, `useEffect` data fetching where a library or newer pattern exists, TypeScript `namespace`/`enum` habits.
- **Evidence:** models trained on older code; no single authoritative study found **[UNVERIFIED]**.
- **Detector:** `typescript-eslint/no-deprecated` (type-aware, strict-type-checked includes it in recent versions **[RECALL]**); `eslint-plugin-n` `no-deprecated-api`; `eslint-plugin-unicorn` rules (`no-new-buffer`, `prefer-node-protocol`); Electron deprecation warnings captured in e2e logs (`--trace-deprecation`).

### A6. Security flaws (general)
- **Evidence:** Veracode 2025 GenAI Code Security Report: about 45% of samples across 100+ models and 80 tasks contained OWASP Top 10 flaws; XSS defended in only 14% of relevant samples, log injection 12%; newer/larger models were not more secure ([Veracode](https://www.veracode.com/press-release/ai-generated-code-poses-major-security-risks-in-nearly-half-of-all-development-tasks-veracode-research-reveals/), [Help Net Security](https://www.helpnetsecurity.com/2025/08/07/create-ai-code-security-risks/)). Georgetown CSET (Nov 2024): nearly half of snippets from five models had exploitable bugs ([CSET](https://cset.georgetown.edu/publication/cybersecurity-risks-of-ai-generated-code/)). Stanford (Perry et al., CCS 2023): users with an assistant wrote less secure code and were more confident in it ([arXiv 2211.03622](https://arxiv.org/html/2211.03622)).
- **Looks like in Aleph:** SQL built by string concatenation in better-sqlite3 (`db.prepare(\`... ${x}\`)`), `dangerouslySetInnerHTML` or `innerHTML` on org/markdown content, path traversal when joining a user-supplied or file-supplied path onto the workspace folder (high relevance: org files can contain `file:` links and ids that become paths), `child_process.exec` with interpolated strings, `eval`/`new Function`, secrets in `.env.example` or fixtures, unsafe `JSON.parse` of untrusted sync data without schema validation, missing signature verification on the published-graph API (CLAUDE.md rule 5).
- **Detector:** `eslint-plugin-security` (noisy, many false positives on object-injection), `eslint-plugin-no-unsanitized`, `eslint-plugin-sql` or custom `no-restricted-syntax` selector banning template literals in `.prepare()`/`.exec()` calls; semgrep OSS rulesets (`p/typescript`, `p/nodejs`, `p/owasp-top-ten`, `p/javascript`); CodeQL; `gitleaks`; zod/valibot schema at every IPC and tRPC boundary, checked by a script that lists every `ipcMain.handle` without a schema call.

### A7. Electron-specific security
Authoritative checklist: [Electron Security](https://www.electronjs.org/docs/latest/tutorial/security) (items: load only secure content, no Node in renderers that load remote content, context isolation, sandbox, handle session permission requests, CSP, no `allowRunningInsecureContent`, no `experimentalFeatures`, no `enableBlinkFeatures`, no `allowpopups` on webview, verify webview options, limit navigation, limit new windows, do not use `shell.openExternal` with untrusted content, validate IPC sender, avoid `protocol.handle` file-serving of arbitrary paths, up-to-date Electron). Also [OWASP-style guide by Doyensec](https://blog.doyensec.com/2019/01/24/electronegativity.html).
- **Looks like:** `nodeIntegration: true`, `contextIsolation: false`, `sandbox: false`, a preload that exposes `ipcRenderer` whole or a generic `invoke(channel, ...args)` bridge (Aleph's "one bridge" design is a risk if channel names are not allow-listed), IPC handlers that trust `event.sender` without `validateSender`, a custom `protocol.handle` serving `file://` paths without normalising, `shell.openExternal(url)` on a link from a note (must allow-list `https:`/`mailto:`), `webContents.setWindowOpenHandler` missing, no CSP meta or header, `webSecurity: false` in dev leaking into prod. Rendering user content (org text, imported pages, a "kept page" copy from the web) in the renderer makes XSS equal to local code execution if the above is lax.
- **Evidence:** the Electron checklist and published Electron CVE classes; no AI-specific study **[UNVERIFIED]**.
- **Detector:** `electronegativity` (see B), Electron's own `@electron/fuses` check (`npx @electron/fuses read`) in the packaged build, Semgrep Electron rules, and a custom ~50-line Playwright e2e test that launches the packaged app and asserts `webPreferences` (via `app.evaluate`), CSP header present, and that `window.require` is undefined in the renderer. That last one is deterministic and fits Aleph's existing Playwright harness.

### A8. Weak or tautological tests
- **Looks like:** tests that mock the unit under test, assert `toBeDefined()`, snapshot everything, copy the implementation's logic into the expected value, tests that pass when the feature is deleted, `expect(...).resolves` never awaited, `.only`/`.skip` left in.
- **Evidence:** surveys and practitioner reports; mutation testing literature shows coverage and fault detection correlate weakly. Meta's ACH work on LLM-generated mutants is relevant background **[UNVERIFIED, not opened]**.
- **Detector:** Stryker mutation score with per-directory floors; `vitest --coverage` thresholds as ratchet; `eslint-plugin-vitest` (`expect-expect`, `no-focused-tests`, `no-disabled-tests`, `valid-expect`, `no-conditional-expect`, `require-to-throw-message`); `@typescript-eslint/no-floating-promises` catches un-awaited assertions.

### A9. Swallowed errors, over-broad try/catch
- **Looks like:** `catch {}` or `catch (e) { console.log(e) }`, `.catch(() => undefined)`, fallback values hiding failures, `try` around 80 lines. In Aleph this matters most in the save/load path where org files are the source of truth: a swallowed write error equals silent data loss.
- **Detector:** ESLint `no-empty` (with `allowEmptyCatch: false`), `@typescript-eslint/only-throw-error`, `@typescript-eslint/use-unknown-in-catch-callback-variable`, `no-console` (forces a logger), `sonarjs/no-ignored-exceptions` **[RECALL]**, `@typescript-eslint/no-floating-promises`, `@typescript-eslint/no-misused-promises`. A custom rule: catch blocks must rethrow, log through the project logger, or carry a `// why:` comment.

### A10. `any`, assertions, ts-ignore escapes
- **Looks like:** `as unknown as X`, `as any`, `// @ts-ignore`, non-null `!` on values from SQLite rows (better-sqlite3 returns `unknown`), `Record<string, any>`, generics defaulting to `any`.
- **Detector:** typescript-eslint strict-type-checked: `no-explicit-any`, `no-unsafe-assignment/-call/-member-access/-return/-argument`, `ban-ts-comment` (require description, prefer `@ts-expect-error`), `no-non-null-assertion`, `no-unnecessary-type-assertion`; `type-coverage --at-least N --strict` as a ratchet; a grep count script for `as any|@ts-ignore|as unknown as`.

### A11. Style and naming drift between sessions
- **Looks like:** `getBlock`/`fetchBlock`/`loadBlock` for the same idea, mixed `type` vs `interface`, default vs named exports, inconsistent file naming, different error idioms per area.
- **Detector:** Prettier `--check`; ESLint `@typescript-eslint/naming-convention`, `consistent-type-definitions`, `consistent-type-imports`, `unicorn/filename-case`, `import/no-default-export`; `dependency-cruiser` rules on folder naming. Vocabulary drift (synonyms) has no tool; a glossary in docs plus a `no-restricted-syntax`/`no-restricted-imports` list for banned synonyms is the nearest deterministic approach.

### A12. Comment rot, missing why-comments
- **Looks like:** comments that restate code, comments describing a previous implementation, long banner comments with session or date history, TODOs that never resolve, doc comments with wrong `@param` names.
- **Detector:** `eslint-plugin-jsdoc` (`check-param-names`, `no-types` for TS), `no-warning-comments` (TODO/FIXME ratchet), `eslint-plugin-unicorn/expiring-todo-comments` (fails a TODO after a date or version), `sonarjs/no-commented-code`. A "why" comment cannot be machine-verified; require it only on `eslint-disable`/`@ts-expect-error` via `eslint-comments/require-description` and `ban-ts-comment` with `minimumDescriptionLength`.

### A13. Dependency bloat
- **Looks like:** a new library for a 10-line need, two libraries for the same job (two date libraries, two state stores), dev tools in `dependencies`, transitive duplicates in the lockfile.
- **Detector:** `knip` (unused and unlisted dependencies), `depcheck` (older), `pnpm dedupe --check`, `pnpm why`, `npm-check-updates` report, `bundlephobia`/`size-limit` for the renderer bundle, `pnpm audit`, the new-dependency-needs-a-reason script from A4.

### A14. Architectural-rule erosion
- **Looks like:** a component importing `electron/main/services`, a service importing from `src/`, an API package importing desktop code, business logic in a hook, circular imports between services, a parallel renderer for a block kind (CLAUDE.md rule 10). DORA 2025 says AI amplifies existing structure: tightly coupled systems see little benefit and more instability ([DORA 2025](https://dora.dev/dora-report-2025/)); the stability finding comes via secondary coverage, primary PDF not opened **[UNVERIFIED]**.
- **Detector:** `dependency-cruiser` forbidden rules (component -> data layer; renderer -> main; package direction `shared <- org <- desktop/api`), cycle detection, `eslint-plugin-boundaries` or `no-restricted-imports` patterns, TypeScript project references to make package boundaries compile-time facts. Rules that name concepts (rule 10, "decorate don't duplicate") cannot be fully automated; approximate with a rule banning new files in `components/` whose names match a list of known kinds, and with jscpd on `src/components`.

### A15. Performance footguns
- **Looks like:** SQL in a loop (N+1) through better-sqlite3 in the main process, un-prepared statements inside loops, synchronous better-sqlite3 calls that block the main thread and freeze all windows, missing indexes, rendering large lists without virtualisation, effects that recompute per row, `JSON.parse(JSON.stringify())` clones, large IPC payloads, `useEffect` with unstable dependencies. Aleph already has an efficiency audit and budgets, which is the right detector class.
- **Detector:** the existing `pnpm efficiency` and budget tests; `eslint-plugin-react-hooks` (`exhaustive-deps`), `eslint-plugin-react-perf` **[RECALL]**, a custom ESLint selector banning `.prepare(` inside loops; `EXPLAIN QUERY PLAN` assertions in unit tests for hot queries (fails on `SCAN` of a big table); the React Compiler lint rules in `eslint-plugin-react-hooks` v6+ **[RECALL]**.

### A16. Concurrency and async mistakes
- **Looks like:** floating promises, `await` in a loop where order matters or does not, check-then-act races between save and reload (Aleph has "settle" and "writing" guards, a sign of known hazard), timers that fire during a write, `async` event handlers whose errors vanish, missing `AbortController`, state read after an await while stale.
- **Detector:** `no-floating-promises`, `no-misused-promises`, `require-atomic-updates`, `no-await-in-loop` (warn), `@typescript-eslint/promise-function-async`, `await-thenable`; targeted tests with fake timers; Playwright e2e repeats (`--repeat-each`) to expose flakes.

### A17. Over-engineering and speculative abstraction
- **Looks like:** factories and registries with one implementation, options objects no caller sets, "provider" interfaces with one provider (note: CLAUDE.md rule 8 deliberately requires an AI provider interface), generic type gymnastics, config flags never turned on.
- **Detector:** weak. `knip` flags unused exports and unused class/enum members; `sonarjs/no-redundant-boolean`, `sonarjs/no-collapsible-if`, `sonarjs/prefer-single-boolean-return`; cognitive-complexity ceilings; counting interfaces with exactly one implementer via a ts-morph script. Human review needed for the remainder, which conflicts with the no-judgment constraint, so keep this to metrics with a ratchet.

### A18. Context-window blindness (re-implementing what exists)
- **Looks like:** a new util that duplicates `@aleph/shared`; a parallel code path beside an existing gesture rule; a new table or trigger when one exists. This is the main source of A1 and A14 at scale. Aleph's CLAUDE.md names many "joins X" rules that exist because of it.
- **Detector:** jscpd across packages with a low token threshold; ts-morph script that hashes normalised function ASTs (finds renamed copies jscpd misses); `knip` for the leftover original; a repo map and "search before write" hook (Part B).

### A19. Other items worth tracking
- **Secrets and personal data in the repo** (Aleph forbids user notes in tests and docs): `gitleaks` plus a custom deny-list regexp file of personal names/places run over diffs.
- **Prompt/instruction drift**: the instructions file grows past what a session reads; a test that CLAUDE.md is under N lines and links resolve (lychee or a script).
- **Generated-file and lockfile churn**: `lockfile-lint`, `pnpm install --frozen-lockfile` in CI.

---

## PART B. Toolchain table

Status column: C = current and maintained to my knowledge as of late 2026; V = verified in this session; U = unverified.

| Tool | Catches | Runs as | Noise | Setup cost | Status |
|---|---|---|---|---|---|
| ESLint v10 flat config (`eslint.config.ts`) | Everything below that is an ESLint plugin | CLI, CI, hook, editor | Depends on rule set | Medium; no config exists today | V: v9 EOL 2026-08-06, v10 current, flat-only ([notes](https://eslint.org/blog/2026/02/eslint-v10.0.0-released/)). TS config needs jiti >= 2.2 |
| typescript-eslint `strictTypeChecked` + `stylisticTypeChecked` | `any` escapes, unsafe-*, floating promises, deprecated API, unnecessary assertions, misused promises | ESLint | High on first run for AI code (thousands in `no-unsafe-*`); fine under a baseline | Medium; needs `projectService` and per-package tsconfig; slow on 310k lines (minutes) | C. Peer range including ESLint 10 reported by a blog, unconfirmed against its docs **[U]** |
| ESLint core limits: `complexity`, `max-lines`, `max-lines-per-function`, `max-depth`, `max-params`, `no-console`, `no-empty`, `no-restricted-imports/syntax` | Size, complexity, swallowed errors, boundary rules | ESLint | Low to medium | Low | C |
| `eslint-plugin-sonarjs` | Cognitive complexity, duplicate functions/strings, identical branches, commented code, many bug patterns | ESLint | Medium; `no-duplicate-string` noisy | Low | C [RECALL]; check ESLint 10 peer **[U]** |
| `eslint-plugin-unicorn` | Modern API use, node: prefixes, filename case, expiring TODOs, many deprecations | ESLint | Medium-high; opinionated; use cherry-picked rules | Low-medium | C [RECALL]; ESM-only, flat-friendly |
| `eslint-plugin-security` | `eval`, child_process, regex DoS, fs with variable path | ESLint | High; `detect-object-injection` produces mostly false positives | Low | Low maintenance cadence **[U]**; use selectively |
| `eslint-plugin-no-secrets` | High-entropy strings | ESLint | Medium | Low | C **[U]**; gitleaks is stronger |
| `eslint-plugin-no-unsanitized` | `innerHTML`, `insertAdjacentHTML` | ESLint | Low | Low | C [RECALL] (Mozilla) |
| `eslint-plugin-react-hooks` | `exhaustive-deps`, rules of hooks; recent versions add React Compiler rules | ESLint | Low-medium | Low | C [RECALL]; check v10 peer **[U]** |
| `eslint-plugin-vitest` | Weak or focused tests | ESLint | Low | Low | C [RECALL] |
| `eslint-plugin-jsdoc`, `eslint-comments` | Doc/param rot, undocumented suppressions | ESLint | Medium | Low | C [RECALL] |
| ESLint bulk suppressions (built in, `eslint --suppress-all`, `eslint-suppressions.json`) | Ratchet for any rule | ESLint CLI | None | Low | V: built in since ESLint 9.24 ([blog](https://eslint.org/blog/2025/04/introducing-bulk-suppressions/), [docs](https://eslint.org/docs/v9.x/use/suppressions)); v10 presence **[U]**, likely retained |
| Biome v2 | Formatter plus linter in one Rust binary; type-aware rules via own inference (`noFloatingPromises`) without tsc; `biome.json` | CLI, CI, hook | Low | Low; but covers only a subset of typescript-eslint's type-aware rules and has no plugin ecosystem for sonarjs/react-hooks parity | V: v2 launched with type-aware linting ([Biome v2](https://biomejs.dev/blog/biome-v2/)); 2.4.x current per changelog **[U exact version]**. Verdict: a good fast second gate. It does not replace typescript-eslint's `no-unsafe-*` family. Do not run both formatters; Prettier already installed, keep it |
| Prettier | Formatting drift | CLI, hook | None | Already installed | C |
| `knip` | Unused files, exports, types, class members, deps, unlisted deps, unresolved imports; workspace-aware; plugins for Electron, Vitest, Playwright, Astro | CLI, CI | Medium at first (entry detection for Electron main/preload/renderer needs config) | Medium | V: maintained, docs on gradual adoption and `rules` severity ([adopt gradually](https://knip.dev/guides/adopt-gradually), [config](https://knip.dev/reference/configuration)). No built-in baseline flag found; `knip-guard` is a third-party baseline wrapper **[U]** |
| `ts-prune` | Unused exports | CLI | Low | Low | In maintenance mode; knip supersedes it **[RECALL]** |
| `type-coverage` | % of identifiers typed non-`any`; `--at-least`, `--strict`, `--detail` | CLI, CI | None | Low | C **[U]** release cadence |
| `jscpd` | Duplicated blocks across files; `--threshold`, JSON/HTML report; supports TS/TSX | CLI, CI | Medium; tune `--min-tokens` (e.g. 70-100) and ignore tests, generated files, migrations | Low | C [RECALL]; check last release **[U]** |
| `dependency-cruiser` | Forbidden imports by folder/package, cycles, orphans, dependencies not in package.json, known-violations baseline file | CLI, CI, report as SVG | Low once rules are set | Medium (rules take thought, but suit Aleph's rules 1-2) | C [RECALL]; `--init`, `--output-type baseline` produces `.dependency-cruiser-known-violations.json` |
| `madge` | Circular imports, graph images | CLI | Low | Low | Lightly maintained **[U]**; dependency-cruiser covers cycles |
| `eslint-plugin-import` / `import-x`, `eslint-plugin-boundaries` | `import/no-cycle`, `no-restricted-paths`, element-type boundaries | ESLint | Low-medium; `no-cycle` slow on big repos | Low-medium | C [RECALL]. Prefer one boundary tool; dependency-cruiser is the stronger fit |
| `electronegativity` (Doyensec) | Electron misconfig: nodeIntegration, contextIsolation, webview, CSP, openExternal, protocol handlers, permission handlers | CLI, GitHub Action | Medium; many "informational" findings; JS/TS source scan | Low | Maintenance doubtful: npm shows 1.10.x, a README note says no longer actively maintained **[U, conflicting sources]**. Still useful as a one-off scan. Pair with the packaged-app e2e assertions and `@electron/fuses` |
| `semgrep` (OSS CLI, community rules) | Injection, XSS, path traversal, Electron and Node rules, custom rules in YAML | CLI, CI | Medium; tunable | Medium | C [RECALL]; some registry rules moved to non-OSS licence terms **[U]** |
| `gitleaks` | Secrets in files and history; also a deny-list via custom regex rules | CLI, hook, CI | Low | Low | C [RECALL] |
| `osv-scanner`, `pnpm audit` | Known vulnerable dependencies | CLI, CI | Medium (dev-only transitive advisories) | Low | C [RECALL] |
| Socket (socket.dev) | Malicious, typosquatted or newly published packages; install scripts; PR comments | GitHub app, CLI | Low | Low (free tier exists **[U]**) | V: active, focuses on slopsquatting ([Socket](https://socket.dev/blog/slopsquatting-how-ai-hallucinations-are-fueling-a-new-class-of-supply-chain-attacks)) |
| `lockfile-lint` | Lockfile points to unexpected hosts, integrity missing | CLI, CI | None | Low | C **[U]** cadence; pnpm lockfile support **[U]** |
| CodeQL | Dataflow security queries for JS/TS | GitHub Actions | Low-medium | Low on GitHub (default setup); free for public repos, paid (GitHub Advanced Security) for private **[U]** | C |
| SonarQube Community Build | Bugs, smells, duplication, hotspots, quality gate on new code | Server + scanner | Medium | High (server to host) | C [RECALL]; much overlaps with ESLint+jscpd; skip unless a dashboard is wanted |
| Stryker (`@stryker-mutator/vitest-runner`) | Surviving mutants = weak tests | CLI, CI (incremental mode) | Low | Medium; very slow on 310k lines, so scope per package and per changed file | C [RECALL]; vitest runner exists |
| `@electron/fuses` + `electron-builder` checks | Packaged-app fuse flags (RunAsNode, node CLI inspect, asar integrity) | CLI on built app | None | Low | C [RECALL] |
| `lefthook` vs `husky` | Run checks on commit/push | git hooks | n/a | Low | Both maintained. Lefthook: one YAML, parallel, Go binary, no Node dependency, staged-file globs built in. Husky: shell scripts, needs lint-staged for staged-only. Recommend lefthook **[my recommendation; unmeasured]** |
| GitHub Actions | The deterministic gate that cannot be skipped | CI | n/a | Low-medium | C. Run lint, typecheck, knip, jscpd, depcruise, unit tests on every PR; make them required checks. Note: the repo owner's rule is that tests do not block merges unless he asks; he must opt in |
| Claude Code hooks | Run linter after each edit and block a stop on failure | Local, per session | n/a | Low | See below |

### Claude Code hooks
Claude Code supports `PreToolUse`, `PostToolUse`, `Stop`, and other events configured in `settings.json`; a hook command's exit code 2 feeds stderr back to the model ([hooks docs](https://docs.claude.com/en/docs/claude-code/hooks)) **[RECALL; page not opened this session]**. Useful deterministic uses for Aleph:
1. `PostToolUse` on `Edit|Write` for `*.ts|*.tsx`: run `eslint --fix` and `prettier --write` on that file only (fast, with type info off for speed), report remaining errors back.
2. `PostToolUse` on the same: run `wc -l` and fail with a message when a file crosses the size ceiling or grew while already over it.
3. `PreToolUse` on `Edit|Write`: deny writes to `eslint.config.*`, `eslint-suppressions.json`, `.dependency-cruiser*.js`, `knip.json`, budgets, and CI workflows unless the user allows it. This stops an agent from loosening a gate to pass it, a known failure mode.
4. `PreToolUse` on `Bash`: deny `--no-verify`, `eslint-disable` bulk insertion, `git push`.
5. `Stop`: run `tsc -b` plus the ratchet checks (`pnpm check:ratchet`); on failure exit 2 so the session continues until clean. Keep it under about a minute or it will be painful; use `tsc --incremental` and changed-file scope.
6. `SessionStart`: print the repo map and the ratchet scoreboard (already used for stale branches in Aleph).

### Code-navigation aids for an LLM in a huge repo
- **Aider-style repo map** (tree-sitter tags ranked by PageRank over the reference graph): [Aider repo map](https://aider.chat/docs/repomap.html) **[RECALL; not opened]**. Can be generated by `aider --show-repo-map` or by a short script and written to `docs/repo-map.md`, regenerated by a hook.
- **ctags / universal-ctags**: cheap symbol index; coarse for TS.
- **LSP and ts-morph scripts**: precise "who calls this", "is there already a function with this signature". A script `pnpm find-similar <name or signature>` that searches exported function names and hashed bodies directly addresses A18. Claude Code has LSP integrations via plugins **[U]**.
- **Module-level `README.md`/`index.ts` barrels**: one-paragraph purpose and public surface per directory; enforce existence with a script. Barrels can hurt bundling and create cycles; prefer README files plus dependency-cruiser rules over barrels.
- **Codegraph MCP servers**: several exist (tree-sitter or LSIF-based code graph servers, Sourcegraph MCP). I could not verify which are current in late 2026 **[U]**; treat as optional, try one in a branch.
- **Search-before-write hook**: `UserPromptSubmit` or CLAUDE.md rule to grep for existing helpers; the rule is judgment-based, so back it with jscpd after the fact.

---

## PART C. Assessment method

### C1. Baseline pass: metrics to collect (one script, one JSON, committed under `docs/quality/baseline.json`)
Collect, per package and per top-level directory, so trends are visible:
1. **Size:** files, lines, files over 500/1000/2000 lines, top 20 largest files, functions over 100 lines (ESLint `max-lines-per-function` or ts-morph count).
2. **Complexity:** count of functions over cognitive complexity 15 and over cyclomatic 20; top 30 offenders.
3. **Type safety:** type-coverage %; counts of `as any`, `as unknown as`, `@ts-ignore`, `@ts-expect-error`, `!` non-null, `eslint-disable`.
4. **Lint:** typescript-eslint strict-type-checked violations by rule and package (`eslint -f json`).
5. **Duplication:** jscpd percentage and clone count, cross-package clones listed separately.
6. **Dead code:** knip counts by issue type (files, exports, types, dependencies, unlisted).
7. **Architecture:** dependency-cruiser violation count by rule, cycle count, orphan modules.
8. **Dependencies:** direct dependency count per package, duplicates, `pnpm audit` / osv counts, install scripts present, packages younger than 30 days.
9. **Security:** semgrep and (optionally) CodeQL findings by severity; gitleaks findings; Electron checks (webPreferences, fuses, CSP, IPC handlers without schema, `shell.openExternal` call sites).
10. **Tests:** vitest coverage per package; count of `.skip`/`.only`; Stryker mutation score on 3-5 critical modules (CLAUDE.md's critical paths list: promotion/demotion, org sync, signing, versions).
11. **Comments:** TODO/FIXME count; comment-to-code ratio outliers.
12. **Change hot spots:** `git log --format= --name-only | sort | uniq -c | sort -rn` joined with complexity. A big, complex, frequently changed file is where refactoring pays first. This is the "hotspot" method popularised by Adam Tornhill ("Your Code as a Crime Scene") **[RECALL]**.

### C2. Ratchets: freeze the old, fail the new
Principle: every metric gets a committed number; CI and the Stop hook fail when a number rises, and a script lowers the committed number when it falls ("tighten on improve"). The owner never judges; the command passes or fails.

Concrete forms:
- **ESLint bulk suppressions.** Enable the strict rule set, then run `eslint --suppress-all` (ESLint >= 9.24) to write `eslint-suppressions.json`, mapping file -> rule -> count. New violations fail; fixing old ones leaves stale entries, which ESLint reports and `--prune-suppressions` removes. Details: [introducing bulk suppressions](https://eslint.org/blog/2025/04/introducing-bulk-suppressions/). The alternative is `@rushstack/eslint-bulk` with `.eslint-bulk-suppressions.json` and `eslint-bulk suppress --all ./src` / `eslint-bulk prune` ([npm](https://www.npmjs.com/package/@rushstack/eslint-bulk)); its flat-config behaviour I could not confirm **[U]**. Caveat: counts per file mean an agent can move a violation within a file without being caught; accept this.
- **knip.** No native baseline found **[U]**. Options: (a) per-issue-type `rules` severity in `knip.json` and turn each type to `error` once its count reaches zero (the documented gradual route, [adopt gradually](https://knip.dev/guides/adopt-gradually)); (b) run `knip --reporter json`, commit counts per type and per workspace, and compare in a 20-line script; (c) the third-party `knip-guard` baseline **[U]**. Use `ignoreIssues`/`ignore` globs only with a reason.
- **jscpd.** `jscpd --threshold <current %>` exits non-zero above the threshold; commit `.jscpd.json` with `threshold` set to the current value rounded up, then lower it each time it improves. Also run it only over changed files in the hook with `--min-tokens` tuned. Store the JSON report to see which clones are cross-package.
- **dependency-cruiser.** `depcruise src --output-type baseline > .dependency-cruiser-known-violations.json` then `depcruise --ignore-known` (or `--known-violations`) so only new violations fail ([docs](https://github.com/sverweij/dependency-cruiser/blob/main/doc/cli.md#--ignore-known-ignore-known-violations)) **[RECALL]**. Burn down by deleting entries.
- **type-coverage.** `type-coverage --at-least <current>` plus `--strict`.
- **File-size ratchet.** A script with a committed `docs/quality/file-size-ceilings.json`: each file over the global limit gets a ceiling equal to its current length; a file may only shrink; new files must be under the limit. Same shape for function length via ESLint bulk suppression of `max-lines-per-function`.
- **Counters** (`as any`, `@ts-ignore`, `eslint-disable`, `.skip`, TODO): grep count per package committed in the baseline; fail on increase.
- **Coverage and mutation:** vitest coverage thresholds in `vitest.config` set to current per package; Stryker `thresholds.break` per scoped run, incremental mode (`--incremental`) in CI.

Anti-gaming guard: the PreToolUse hook and a CI check that the baseline and config files change only in commits whose message carries an explicit marker (for example `ratchet:`), so loosening is visible in the history. A script can verify that the baseline numbers never rose compared with `origin/main`, without anyone reading a diff.

### C3. Triage of thousands of findings
1. **Rank by consequence class.** Order: (a) data loss and security (swallowed write errors in org-sync and save paths, path traversal, IPC validation, Electron flags, SQL concatenation, `shell.openExternal`); (b) correctness bugs flagged by type-aware rules (`no-floating-promises`, `no-misused-promises`, `no-unnecessary-condition`, `require-atomic-updates`); (c) dead code (cheap, safe to delete, shrinks everything else); (d) duplication in hot spots; (e) type-safety debt; (f) style.
2. **Bucket by rule and directory, then freeze everything outside the top buckets.** Bulk-suppress all; work only the buckets chosen. Typical shape: 80% of findings sit in 5-10 rules and 20 files.
3. **Auto-fix first.** `eslint --fix`, `knip --fix` (removes unused exports and deps; review the diff via tests), Prettier, codemods through ts-morph. Run auto-fixes in separate commits per rule so they can be reverted.
4. **Use hotspots to pick refactors:** complexity times change frequency (C1 item 12).
5. **Tests as the safety net.** Before refactoring a large file, check it is covered; add characterisation tests where a critical-path list says so. Aleph's existing guarded test routine applies.
6. **Do not triage by hand.** Have a sub-agent classify each semgrep/CodeQL finding as true/false positive, but treat the output as a suggestion and keep a suppression file with the reason, because the owner cannot review them. Use only the deterministic exit code as the gate; use agent classification only to reduce noise before the baseline is frozen.

### C4. Sizing the work
Use counts from the baseline, then estimate by class (Claude-Code pace, per the owner's rule):
- **Setup (tools, configs, baselines, hooks, CI, ratchet script):** roughly 1-3 sessions: ESLint v10 config with type-aware rules across 5 packages and tsconfig project wiring is the longest part; knip's Electron entry configuration is second.
- **Auto-fixable findings:** minutes each batch; cost is test runs and review of diffs.
- **Dead-code removal:** one session per package after knip is tuned; low risk.
- **Large-file splits:** one session per file of 3,000-4,500 lines, each needing tests as a net; start with the highest hotspot score. These are the real cost; number them from C1 item 1.
- **Security items:** the Electron and IPC audit is small (dozens of call sites) and has the highest value; do it before anything else.
- **Type-safety debt:** the largest long tail; ratchet it and let normal feature work pay it down via a "touch a file, clean its suppressions" rule, enforced by a script that rejects a commit that touches a file while raising its suppression count.
- **Performance of the gates themselves:** type-aware ESLint on 310k lines can take minutes; measure it in the baseline and use `--cache`, per-package runs in Turborepo, and changed-file scope in hooks. Stryker needs scoping to changed files in CI.

### C5. Suggested first sequence (deterministic gates ordered by value for cost)
1. Electron security check (e2e assertions on `webPreferences`, CSP, fuses; electronegativity one-off scan; list of IPC handlers lacking validation).
2. ESLint v10 + typescript-eslint strict-type-checked + bulk suppressions (baseline frozen) + the custom `no-restricted-syntax` rules (SQL template literals, `shell.openExternal`, `eval`).
3. knip with workspace config and rules-by-severity; dead-code sweep.
4. dependency-cruiser with Aleph's rules 1, 2, 3, 10 encoded plus known-violations file.
5. jscpd threshold and a cross-package clone report.
6. Counters and file-size ceilings script (`pnpm check:ratchet`).
7. Claude Code hooks (PostToolUse lint, PreToolUse protecting config, Stop running ratchet).
8. GitHub Actions: required checks on PRs (subject to the owner's rule about not blocking merges), gitleaks, osv-scanner, Socket, CodeQL if available.
9. Stryker on critical paths, scoped, nightly.

### Things I could not verify
- Primary text of the GitClear 2026 report, DORA 2025 stability numbers, the 19.7% hallucination figure.
- Current release status of electronegativity, jscpd, madge, type-coverage, lockfile-lint, eslint-plugin-security, and ESLint 10 compatibility of sonarjs, unicorn, react-hooks, vitest plugin.
- Whether ESLint 10 keeps `--suppress-all` unchanged and whether Rush's bulk tool supports flat config.
- Whether knip has gained a native baseline.
- Exact Claude Code hook event list and current codegraph MCP servers.
- CodeQL and Socket pricing tiers for a private repo.

### Sources consulted
- [ESLint v10.0.0 released](https://eslint.org/blog/2026/02/eslint-v10.0.0-released/) and [InfoQ on ESLint 10](https://infoq.com/news/2026/04/eslint-10-release)
- [ESLint bulk suppressions](https://eslint.org/blog/2025/04/introducing-bulk-suppressions/), [docs](https://eslint.org/docs/v9.x/use/suppressions)
- [Biome v2](https://biomejs.dev/blog/biome-v2/)
- [Knip: adopt gradually](https://knip.dev/guides/adopt-gradually), [config](https://knip.dev/reference/configuration)
- [GitClear coverage, DevClass](https://www.devclass.com/ai-ml/2025/02/20/ai-is-eroding-code-quality-states-new-in-depth-report/1626250), [The New Stack](https://thenewstack.io/ai-coding-duplication-rose/)
- [Veracode 2025 GenAI report](https://www.veracode.com/press-release/ai-generated-code-poses-major-security-risks-in-nearly-half-of-all-development-tasks-veracode-research-reveals/), [Help Net Security](https://www.helpnetsecurity.com/2025/08/07/create-ai-code-security-risks/)
- [Georgetown CSET](https://cset.georgetown.edu/publication/cybersecurity-risks-of-ai-generated-code/)
- [Stanford, Perry et al.](https://arxiv.org/html/2211.03622)
- [Package hallucinations, Spracklen et al.](https://arxiv.org/html/2406.10279v3), [Socket on slopsquatting](https://socket.dev/blog/slopsquatting-how-ai-hallucinations-are-fueling-a-new-class-of-supply-chain-attacks), [Kaspersky](https://www.kaspersky.com/blog/ai-slopsquatting-supply-chain-risk/53327/)
- [DORA 2025](https://dora.dev/dora-report-2025/), [Google blog](https://blog.google/technology/developers/dora-report-2025/)
- [Electron security tutorial](https://www.electronjs.org/docs/latest/tutorial/security), [Doyensec Electronegativity](https://blog.doyensec.com/2019/01/24/electronegativity.html), [repo](https://www.github.com/doyensec/electronegativity)
