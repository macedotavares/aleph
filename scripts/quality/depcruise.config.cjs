// dependency-cruiser's rules for the baseline (docs/plans/code-health.md,
// measure 7). They state CLAUDE.md's architectural rules 1 to 3 and the
// package direction as imports that may not exist. CH1 refines them into the
// gate; the baseline counts what they find today.
const pkg = (name) => `^packages/${name}/`

module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'warn',
      comment: 'A cycle of imports.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'renderer-not-main',
      severity: 'error',
      comment: 'Rule 1 and 2: the renderer (src) reaches the main process only through the preload bridge, never by import.',
      from: { path: '^packages/desktop/src/' },
      to: { path: '^packages/desktop/electron/' },
    },
    {
      name: 'main-not-renderer',
      severity: 'error',
      comment: 'Rule 2: the main process (electron) never imports the renderer.',
      from: { path: '^packages/desktop/electron/' },
      to: { path: '^packages/desktop/src/' },
    },
    {
      name: 'components-not-services',
      severity: 'error',
      comment: 'Rule 1 and 2: a component calls hooks. The renderer data service (src/services) is reached by hooks.',
      from: { path: '^packages/desktop/src/components/', pathNot: '\\.test\\.tsx?$' },
      to: { path: '^packages/desktop/src/services/', pathNot: '\\.test\\.tsx?$' },
    },
    {
      name: 'shared-imports-no-package',
      severity: 'error',
      comment: 'Package direction: shared is the root and imports no other package.',
      from: { path: pkg('shared') },
      to: { path: [pkg('org'), pkg('desktop'), pkg('api'), pkg('embeddings'), pkg('site')] },
    },
    {
      name: 'org-imports-only-shared',
      severity: 'error',
      comment: 'Package direction: org imports shared and nothing else.',
      from: { path: pkg('org') },
      to: { path: [pkg('desktop'), pkg('api'), pkg('embeddings'), pkg('site')] },
    },
    {
      name: 'embeddings-imports-only-shared',
      severity: 'error',
      comment: 'Package direction: embeddings imports no app package.',
      from: { path: pkg('embeddings') },
      to: { path: [pkg('desktop'), pkg('api'), pkg('site'), pkg('org')] },
    },
    {
      name: 'api-desktop-apart',
      severity: 'error',
      comment: 'Two layers: the server and the client never import each other.',
      from: { path: pkg('api') },
      to: { path: [pkg('desktop'), pkg('site')] },
    },
    {
      name: 'desktop-not-api',
      severity: 'error',
      comment: 'Two layers: the client reaches the server through tRPC, never by import.',
      from: { path: pkg('desktop') },
      to: { path: [pkg('api'), pkg('site')] },
    },
    {
      name: 'source-not-test',
      severity: 'error',
      comment: 'Shipped code never imports a test or a test helper.',
      from: { path: '^packages/[^/]+/(src|electron)/', pathNot: '(\\.test\\.tsx?$|/test-)' },
      to: { path: '(\\.test\\.tsx?$|/test-support/|\\.spec\\.ts$)' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(node_modules|dist|out|release|build|test-results|eval-results|\\.astro)/' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'packages/desktop/tsconfig.node.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types'],
    },
    skipAnalysisNotInRules: true,
  },
}
