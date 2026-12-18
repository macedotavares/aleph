// The strings Aleph could show a person (docs/plans/copy-rewrite.md): every
// string literal, template and JSX text in the desktop app and @aleph/shared,
// tests left out, with the ones shaped like code dropped (keys, class names,
// CSS, SQL, log lines, ids). What's left is a list to sort by hand: labels,
// copy, and strings no person sees.
//
//   node scripts/copy-strings.cjs                 every candidate, as file:line<TAB>where<TAB>string
//   node scripts/copy-strings.cjs --since <rev>   only those whose text no file held at <rev>:
//                                                 the strings added since then, to sort into the audit
//
// docs/copy-audit.md was gathered at 3b6b0e34.
//
// The phone's Swift files and electron/main/first-run.org are read by hand.

const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')
const repo = path.resolve(__dirname, '../../..')
const ts = require(path.join(repo, 'node_modules/typescript'))

const ROOTS = ['packages/desktop/src', 'packages/desktop/electron', 'packages/shared/src']
const skipFile = (f) => /\.(test|spec)\.tsx?$/.test(f) || f.endsWith('.d.ts') || /\/(e2e|__tests__)\/|test-setup|test-support/.test(f)

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p, out) }
    else if (/\.tsx?$/.test(e.name) && !skipFile(p)) out.push(p)
  }
  return out
}

function looksLikeCode(s) {
  if (!/[A-Za-z]{2,}/.test(s)) return true
  if (/^[a-z0-9_.:/\-#@$]+$/.test(s)) return true // keys, paths, kebab-case
  if (/^[a-z]+[A-Z][A-Za-z0-9]*$/.test(s)) return true // camelCase
  if (/^[A-Z0-9_]+$/.test(s) && s.length > 1) return true // CONSTANTS
  if (/^(SELECT|INSERT|UPDATE|DELETE|CREATE|WITH|DROP|ALTER|PRAGMA)\b/i.test(s)) return true
  if (/\b(var\(--|rgba?\(|calc\()|\dpx\b|cubic-bezier|#version/.test(s)) return true
  if (/^[\w-]+(\s+[\w-]+)*$/.test(s) && /[-_]/.test(s) && !/[A-Z]/.test(s)) return true // class lists
  if (/^(https?:|file:|aleph:|data:)/.test(s)) return true
  if (/^\s*</.test(s)) return true // markup
  return false
}

// Calls whose strings are code: logs, SQL, selectors, events, topics.
const CODE_CALL = /^(console\.|.*prepare|statement|rawAll|rawGet|pluckGet|pluckAll|countOr|.*pragma|.*\.exec$|useShownCheck|useTopicVersion|useShowBlocks|topics\.add|bump|landed|subscribe|getVersion|.*closest|.*querySelector(All)?|.*matchMedia|RegExp|Set|Map|.*\.(includes|startsWith|endsWith|split|replace|indexOf|test|match|get|has|set|delete|on|once|handle|send|emit)$|.*(Sync|Worker)$|.*(addEventListener|removeEventListener|setAttribute|getAttribute|createElement|getPropertyValue|setProperty)|require|import|eventMatches|ensureExpanded|recordMorphOrigin|morphOrigin|rekeyMorphOrigin|useRememberedState|rememberedSet|historyStore\.batch|Error)$/
const CODE_ATTR = /^(className|key|transform|d|viewBox|style|id|role|type|href|src|fill|stroke|points|name|rememberAs|value|layoutId|morphKey|collapseKey|stopKey|allow|emojibaseUrl)$|^data-(?!tip)/
const CODE_PROP = /^(group|keys|id|key|kind|type|icon|easing|transformOrigin|topics|left|top|width|height|__html)$/

function where(node) {
  let p = node.parent
  while (p && (ts.isParenthesizedExpression(p) || ts.isConditionalExpression(p) || ts.isBinaryExpression(p) ||
    ts.isJsxExpression(p) || ts.isAsExpression(p) || ts.isArrayLiteralExpression(p))) p = p.parent
  if (!p) return ''
  if (ts.isJsxAttribute(p)) return '@' + p.name.getText()
  if (ts.isPropertyAssignment(p)) return '.' + p.name.getText()
  if (ts.isCallExpression(p) || ts.isNewExpression(p)) return p.expression.getText().replace(/\s+/g, '') + '()'
  if (ts.isVariableDeclaration(p)) return '=' + p.name.getText()
  if (ts.isReturnStatement(p) || ts.isArrowFunction(p)) return 'return'
  if (ts.isJsxElement(p) || ts.isJsxFragment(p)) return 'jsx'
  return ts.SyntaxKind[p.kind]
}

function collect(files) {
  const rows = []
  for (const { rel, text } of files) {
    const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, rel.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const push = (node, raw) => {
      const s = raw.replace(/\s+/g, ' ').trim()
      if (!s || looksLikeCode(s)) return
      const w = where(node)
      if (w.endsWith('()') && CODE_CALL.test(w.slice(0, -2))) return
      if (w.startsWith('@') && CODE_ATTR.test(w.slice(1))) return
      if (w.startsWith('.') && CODE_PROP.test(w.slice(1))) return
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
      rows.push({ at: `${rel}:${line}`, w, s })
    }
    const visit = (node) => {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isLiteralTypeNode(node)) return
      if (ts.isJsxText(node)) push(node, node.getText())
      else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        const p = node.parent
        if (ts.isElementAccessExpression(p) || ts.isCaseClause(p) || (ts.isPropertyAssignment(p) && p.name === node)) return
        if (ts.isBinaryExpression(p) && /^[!=]==?$/.test(p.operatorToken.getText())) return
        push(node, node.text)
      } else if (ts.isTemplateExpression(node)) { push(node, node.getText().slice(1, -1)); return }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  return rows
}

const now = collect(ROOTS.flatMap((root) => walk(path.join(repo, root)))
  .map((file) => ({ rel: path.relative(repo, file), text: fs.readFileSync(file, 'utf8') })))

let shown = now
const since = process.argv.indexOf('--since')
if (since !== -1) {
  const rev = process.argv[since + 1]
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 })
  const old = git('ls-tree', '-r', '--name-only', rev, '--', ...ROOTS).split('\n')
    .filter((f) => /\.tsx?$/.test(f) && !skipFile(f))
    .map((rel) => ({ rel, text: git('show', `${rev}:${rel}`) }))
  const held = new Set(collect(old).map((r) => r.s))
  shown = now.filter((r) => !held.has(r.s))
}
for (const r of shown) console.log(`${r.at}\t${r.w}\t${r.s}`)
console.error(`${shown.length} strings`)
