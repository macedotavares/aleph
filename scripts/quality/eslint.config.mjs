// The ESLint setups the baseline measures with (docs/plans/code-health.md,
// measures 1, 2 and 4). The plugins are installed outside the repo, in the
// directory QUALITY_TOOLS names, and loaded from there. Two modes:
//
//   QUALITY_ESLINT_MODE=metrics   no type information: function length,
//                                 cyclomatic and cognitive complexity of every
//                                 function, as numbers.
//   QUALITY_ESLINT_MODE=typed     typescript-eslint's strict-type-checked set
//                                 over one tsconfig program (QUALITY_TSCONFIG).
//
// Inline `eslint-disable` comments are ignored (noInlineConfig), so a count
// holds whatever the code suppresses; the baseline counts suppressions apart.
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import path from 'node:path'

const tools = process.env.QUALITY_TOOLS
if (!tools) throw new Error('QUALITY_TOOLS names the directory holding the measuring tools')
const toolRequire = createRequire(path.join(tools, 'noop.js'))
const load = async (name) => {
  const mod = await import(pathToFileURL(toolRequire.resolve(name)).href)
  return mod.default ?? mod
}

const tseslint = await load('typescript-eslint')
const mode = process.env.QUALITY_ESLINT_MODE ?? 'metrics'
const linterOptions = { noInlineConfig: true, reportUnusedDisableDirectives: 'off' }

let config
if (mode === 'metrics') {
  const sonarjs = await load('eslint-plugin-sonarjs')
  config = [
    {
      files: ['**/*.{ts,tsx,mts,cts}'],
      languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
      plugins: { sonarjs },
      linterOptions,
      rules: {
        complexity: ['warn', { max: 1 }],
        'max-lines-per-function': ['warn', { max: 100, skipBlankLines: false, skipComments: false, IIFEs: false }],
        'sonarjs/cognitive-complexity': ['warn', 15],
      },
    },
  ]
} else if (mode === 'typed') {
  const js = await load('@eslint/js')
  const tsconfig = process.env.QUALITY_TSCONFIG
  if (!tsconfig) throw new Error('QUALITY_TSCONFIG names the program a typed run reads')
  config = [
    js.configs.recommended,
    ...tseslint.configs.strictTypeChecked,
    {
      files: ['**/*.{ts,tsx,mts,cts}'],
      languageOptions: {
        parserOptions: { project: [tsconfig], tsconfigRootDir: process.cwd(), ecmaFeatures: { jsx: true } },
      },
      linterOptions,
    },
  ]
} else {
  throw new Error(`Unknown QUALITY_ESLINT_MODE ${mode}`)
}

export default config
