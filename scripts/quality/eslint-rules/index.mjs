// Aleph's own lint rules (docs/plans/code-health.md, decision 5): the risks
// the shared presets do not name. Each is a rule of its own, so the bulk
// suppressions (eslint-suppressions.json) count each one apart: a new
// violation of one rule cannot hide in the count of another. The fixtures
// beside this file seed a violation of each, and `aleph-rules.test.ts` holds
// that the root config reports them.
import catchExplains from './catch-explains.mjs'
import noDangerouslySetInnerHtml from './no-dangerously-set-inner-html.mjs'
import noOpenExternal from './no-open-external.mjs'
import noPrepareInLoop from './no-prepare-in-loop.mjs'
import noSqlInterpolation from './no-sql-interpolation.mjs'

export default {
  meta: { name: 'eslint-plugin-aleph' },
  rules: {
    'catch-explains': catchExplains,
    'no-dangerously-set-inner-html': noDangerouslySetInnerHtml,
    'no-open-external': noOpenExternal,
    'no-prepare-in-loop': noPrepareInLoop,
    'no-sql-interpolation': noSqlInterpolation,
  },
}
