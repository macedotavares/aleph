// The search model inside a build (EA15c, decision 14; docs/testing.md).
//
// A run that doesn't wait for the semantic index (`AUDIT_INDEX_MINUTES=0`,
// and the budgets) measures a build with its model moved out of the bundle,
// so search by meaning stays off. A second build into the same folder can
// keep it: the move to a folder that already holds a model fails (E108).
// The semantic index then builds through the whole run, each pass's end is
// a change set the window answers, and no gesture's wait for quiet ends.

import { existsSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** Where the build `app` names holds the model, or null when it holds none. */
export function modelIn(app: string): string | null {
  const real = realpathSync(app)
  const bundle = /^(.*?\.app)\//.exec(real)?.[1]
  const models = bundle === undefined ? join(dirname(real), 'resources', 'models') : join(bundle, 'Contents', 'Resources', 'models')
  return existsSync(models) ? models : null
}
