// The lint gate (docs/plans/code-health.md, CH1 step 1). `pnpm lint` runs it
// over `packages/`. A violation that already existed when the gate went in
// is frozen in `eslint-suppressions.json` (ESLint's own bulk suppressions:
// file, rule, count), so a clean run passes today and a new violation fails
// the first time. `eslint --prune-suppressions` lowers the file when the
// debt falls. The suppressions file and this one are protected from edits by
// a session (step 7, the Claude Code hooks): a change to them goes through
// the user.
//
// The presets are typescript-eslint's `strictTypeChecked` and
// `stylisticTypeChecked`, with the project service reading the nearest
// tsconfig.json of each file. The desktop package has a program per folder
// (src for the renderer, electron for the main process, e2e, audit, scripts,
// test-support), each a small tsconfig.json beside the folder's code.
//
// Rules for Aleph's own risks live in scripts/quality/eslint-rules. Each
// rule a gate relies on has a seeded violation in that folder's fixtures, and
// `aleph-rules.test.ts` holds that this config reports it.
//
// Each rule is an error: a warning is no gate, and the suppressions freeze
// errors alone.
import js from '@eslint/js'
import comments from '@eslint-community/eslint-plugin-eslint-comments'
import vitest from '@vitest/eslint-plugin'
import { defineConfig } from 'eslint/config'
import noUnsanitized from 'eslint-plugin-no-unsanitized'
import reactHooks from 'eslint-plugin-react-hooks'
import sonarjs from 'eslint-plugin-sonarjs'
import unicorn from 'eslint-plugin-unicorn'
import tseslint from 'typescript-eslint'
import aleph from './scripts/quality/eslint-rules/index.mjs'

/** What the gate lints: the packages, and the seeded fixtures its own test reads. */
const CODE = ['packages/**/*.{ts,tsx}', 'scripts/quality/eslint-rules/fixtures/**/*.{ts,tsx}']

/** Tests and the harnesses that run the app: long by nature, free to log, free to repeat themselves. */
const TESTS = ['**/*.test.{ts,tsx}', '**/*.spec.ts', 'packages/desktop/{e2e,audit,test-support}/**', 'packages/site/{e2e,test}/**']

/** Scripts a person runs: their output is the console. */
const SCRIPTS = ['packages/*/scripts/**', 'packages/desktop/{e2e,audit,test-support}/**', ...TESTS]

export default defineConfig([
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/out/**',
      '**/release/**',
      '**/build/**',
      '**/test-results/**',
      '**/eval-results/**',
      '**/playwright-report/**',
      '**/.astro/**',
      '**/*.d.ts',
      // Data the tests read; no program holds them.
      'packages/*/fixtures/**',
      // Tool configs no program holds: the one nearest tsconfig.json does not name them.
      'packages/*/vitest.config.ts',
      'packages/*/playwright.config.ts',
      'packages/*/electron.vite.config.ts',
    ],
  },

  {
    files: CODE,
    extends: [js.configs.recommended, tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: {
      sonarjs,
      unicorn,
      'react-hooks': reactHooks,
      'no-unsanitized': noUnsanitized,
      '@eslint-community/eslint-comments': comments,
      aleph,
    },
    rules: {
      // Size and shape: a file, a function and a branch a session can hold in its context.
      'max-lines': ['error', { max: 1000, skipBlankLines: false, skipComments: false }],
      'max-lines-per-function': ['error', { max: 100, skipBlankLines: false, skipComments: false, IIFEs: false }],
      complexity: ['error', 20],
      'max-depth': ['error', 4],
      'max-params': ['error', 5],
      'sonarjs/cognitive-complexity': ['error', 15],

      // The presets' style rules, tuned to the code's own conventions where they would freeze thousands of findings:
      // `Array<{ … }>` for an element that is not a plain name, `row['id']` on a type with an index signature,
      // and `() => {}` as a no-op callback.
      '@typescript-eslint/array-type': ['error', { default: 'array-simple' }],
      '@typescript-eslint/dot-notation': ['error', { allowIndexSignaturePropertyAccess: true }],
      '@typescript-eslint/no-empty-function': ['error', { allow: ['arrowFunctions'] }],
      // A rest sibling (`const { x: _x, ...rest } = row`) drops a field on purpose, and a leading underscore marks a value taken only to be skipped (a drained generator, a positional argument).
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true, varsIgnorePattern: '^_', argsIgnorePattern: '^_', caughtErrors: 'all' }],
      // `document.execCommand('insertText')` keeps the browser's undo stack, `navigator.platform` is read where `userAgentData` is missing, and `caretRangeFromPoint` has no engine-wide replacement.
      '@typescript-eslint/no-deprecated': ['error', { allow: [{ from: 'lib', name: ['execCommand', 'platform', 'caretRangeFromPoint'] }] }],
      // Rejecting a promise with a caught `unknown` re-raises what was thrown; `as Error` would claim a type nothing checked.
      '@typescript-eslint/prefer-promise-reject-errors': ['error', { allowThrowingUnknown: true }],
      // A number in a template prints its decimal text; the preset's ban is aimed at `${NaN}`, and none of the 1,765 sites it froze held that bug.
      // Nullish, boolean, any and object values stay banned: they print a missing value into a path, a query or a file.
      '@typescript-eslint/restrict-template-expressions': ['error', { allowAny: false, allowBoolean: false, allowNever: false, allowNullish: false, allowNumber: true, allowRegExp: false }],

      // Swallowed errors. Aleph has no logger module: console.error and console.warn are its logging channels.
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'no-empty': ['error', { allowEmptyCatch: false }],
      'aleph/catch-explains': 'error',

      // Code that runs a string.
      'no-eval': 'error',
      'no-new-func': 'error',

      // Duplication and conditions that say nothing.
      'sonarjs/no-identical-functions': 'error',
      'sonarjs/no-duplicate-string': ['error', { threshold: 5 }],
      'sonarjs/no-identical-expressions': 'error',
      'sonarjs/no-identical-conditions': 'error',
      'sonarjs/no-duplicated-branches': 'error',
      'sonarjs/no-all-duplicated-branches': 'error',
      'sonarjs/no-collapsible-if': 'error',
      'sonarjs/no-redundant-boolean': 'error',
      'sonarjs/no-commented-code': 'error',

      // Old Node idioms and a promise to come back.
      'unicorn/prefer-node-protocol': 'error',
      'unicorn/no-new-buffer': 'error',
      'unicorn/prefer-structured-clone': 'error',
      'unicorn/throw-new-error': 'error',
      'unicorn/error-message': 'error',
      // A date in a TODO is checked in a pull request too: the gate runs on the Mac and in a cloud session.
      'unicorn/expiring-todo-comments': ['error', { checkDates: true, checkDatesOnPullRequests: true }],

      // React.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',

      // Text reaching the page or the database as code.
      'no-unsanitized/property': 'error',
      'no-unsanitized/method': 'error',
      'aleph/no-dangerously-set-inner-html': 'error',
      'aleph/no-sql-interpolation': 'error',
      'aleph/no-prepare-in-loop': 'error',
      'aleph/no-open-external': 'error',

      // A suppression names its rule and says why.
      '@eslint-community/eslint-comments/require-description': 'error',
      '@eslint-community/eslint-comments/no-unlimited-disable': 'error',
      '@eslint-community/eslint-comments/disable-enable-pair': 'error',
    },
  },

  {
    // The one helper that hands an address to the operating system, after checking its scheme.
    files: ['packages/desktop/electron/main/workspace.ts'],
    rules: { 'aleph/no-open-external': 'off' },
  },

  {
    files: TESTS,
    rules: {
      'max-lines-per-function': 'off',
      complexity: 'off',
      'max-depth': 'off',
      'max-params': 'off',
      'sonarjs/cognitive-complexity': 'off',
      'sonarjs/no-duplicate-string': 'off',
      'sonarjs/no-identical-functions': 'off',
      'aleph/catch-explains': 'off',
      'aleph/no-sql-interpolation': 'off',
      'aleph/no-prepare-in-loop': 'off',
      'aleph/no-open-external': 'off',
      // A stub that implements an async interface, an `act(async …)` callback and a helper awaited by its caller keep `async` for the promise they return.
      '@typescript-eslint/require-await': 'off',
      // Tests capture a method to spy on it or to compare it.
      '@typescript-eslint/unbound-method': 'off',
    },
  },

  {
    files: SCRIPTS,
    rules: { 'no-console': 'off' },
  },

  {
    // The main process and the server have no logger module: `console.log` and `console.info` carry their startup and progress lines, and tests and the audit read that stream.
    files: ['packages/desktop/electron/main/**', 'packages/api/**'],
    rules: { 'no-console': ['error', { allow: ['log', 'info', 'warn', 'error'] }] },
  },

  {
    files: ['**/*.test.{ts,tsx}'],
    plugins: { '@vitest': vitest },
    rules: {
      '@vitest/expect-expect': 'error',
      '@vitest/no-focused-tests': 'error',
      '@vitest/no-disabled-tests': 'error',
      // maxArgs 2 takes vitest's expect(value, message) form (test audit MA6).
      '@vitest/valid-expect': ['error', { maxArgs: 2 }],
      '@vitest/no-conditional-expect': 'error',
      '@vitest/require-to-throw-message': 'error',
      '@vitest/no-identical-title': 'error',
    },
  },

  {
    // A Playwright spec imports its own `test`, which the vitest plugin does not read. A focused test stops the rest of its file all the same.
    files: ['**/*.spec.ts'],
    rules: {
      'no-restricted-syntax': ['error', { selector: "CallExpression > MemberExpression.callee[property.name='only']", message: 'A focused test (.only) stops the rest of its file from running.' }],
    },
  },
])
