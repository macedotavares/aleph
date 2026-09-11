// A1.0 spike — does uniorg-parse recover everything Aleph's org format encodes?
//
// Ground truth is derived from the raw text by line-oriented scanning, then
// compared against uniorg's AST. Any divergence is a reason to abort the
// library-based read path and hand-port instead (plan D2 / A1.0).
//
// Division of labour this spike establishes and enforces:
//   * uniorg owns STRUCTURE — heading levels, heading tags, drawer key/value
//     pairs, and links that appear in content (headings, paragraphs).
//   * Aleph owns DRAWER-VALUE MICRO-SYNTAX — a property drawer's value is a
//     raw string per the org spec, so `[[id:...][label]]` inside one is never
//     an AST link node. The Rust reader already parses these itself
//     (`parse_property_values` / `extract_inline_links`); the TS reader must
//     too. Counting them as uniorg's job is a measurement error, not a bug.
//
// Usage: node scripts/spike-parse.mjs <file.org> [...]

import { unified } from 'unified'
import parse from 'uniorg-parse'
import fs from 'node:fs'

const LINK_RE = /\[\[id:([^\]]+)\]\[([^\]]*)\]\]/g

function groundTruth(src) {
  const lines = src.split('\n')
  const headings = []
  const drawerProps = []
  const contentLinks = []
  const drawerLinks = []
  let inDrawer = false
  let currentHeading = -1

  for (const line of lines) {
    if (/^\s*:PROPERTIES:\s*$/.test(line)) { inDrawer = true; continue }
    if (/^\s*:END:\s*$/.test(line)) { inDrawer = false; continue }

    if (inDrawer) {
      const p = /^\s*:([^:]+):\s?(.*)$/.exec(line)
      if (p) {
        drawerProps.push({ headingIndex: currentHeading, key: p[1], value: p[2].trim() })
        for (const m of p[2].matchAll(LINK_RE)) drawerLinks.push({ id: m[1], label: m[2] })
      }
      continue
    }

    const h = /^(\*+)\s+(.*)$/.exec(line)
    if (h) {
      let text = h[2]
      let tags = []
      const t = /\s+(:(?:[^\s:]+:)+)\s*$/.exec(text)
      if (t) { tags = t[1].split(':').filter(Boolean); text = text.slice(0, t.index) }
      currentHeading = headings.length
      headings.push({ level: h[1].length, text: text.trim(), tags })
    }
    for (const m of line.matchAll(LINK_RE)) contentLinks.push({ id: m[1], label: m[2] })
  }
  return { headings, drawerProps, contentLinks, drawerLinks }
}

function fromUniorg(src) {
  const ast = unified().use(parse).parse(src)
  const headings = []
  const drawerProps = []
  const contentLinks = []
  const drawerLinks = []

  function walk(node) {
    if (node.type === 'headline') {
      headings.push({ level: node.level, text: (node.rawValue || '').trim(), tags: [...(node.tags || [])] })
    }
    if (node.type === 'property-drawer') {
      for (const c of node.children || []) {
        if (c.type === 'node-property') {
          drawerProps.push({ headingIndex: headings.length - 1, key: c.key, value: (c.value ?? '').trim() })
        }
      }
      return // drawer values are raw text, not AST links
    }
    if (node.type === 'link' && node.linkType === 'id') {
      contentLinks.push({ id: node.path, label: (node.children || []).map(c => c.value ?? '').join('') })
    }
    ;(node.children || []).forEach(walk)
  }
  walk(ast)

  // Aleph's own parse of drawer-value micro-syntax.
  for (const p of drawerProps) {
    for (const m of (p.value || '').matchAll(LINK_RE)) drawerLinks.push({ id: m[1], label: m[2] })
  }
  return { headings, drawerProps, contentLinks, drawerLinks }
}

function cmp(name, a, b, keyFn) {
  const kb = new Map()
  for (const k of b.map(keyFn)) kb.set(k, (kb.get(k) || 0) + 1)
  const missing = []
  for (const k of a.map(keyFn)) {
    const n = kb.get(k) || 0
    if (n === 0) missing.push(k); else kb.set(k, n - 1)
  }
  const extra = [...kb.entries()].filter(([, n]) => n > 0).flatMap(([k, n]) => Array(n).fill(k))
  const ok = !missing.length && !extra.length
  console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${name}: truth=${a.length} uniorg=${b.length}`)
  if (missing.length) console.log(`       missing (${missing.length}):`, missing.slice(0, 5))
  if (extra.length) console.log(`       extra   (${extra.length}):`, extra.slice(0, 5))
  return ok
}

let allOk = true
for (const file of process.argv.slice(2)) {
  const src = fs.readFileSync(file, 'utf8')
  console.log(`\n=== ${file.split('/').pop()} (${src.split('\n').length} lines) ===`)
  const t = groundTruth(src)
  const u = fromUniorg(src)
  allOk = cmp('headings', t.headings, u.headings, h => `L${h.level}|${h.text}`) && allOk
  allOk = cmp('heading tags', t.headings.filter(h => h.tags.length), u.headings.filter(h => h.tags.length),
              h => `${h.text}|${h.tags.join(',')}`) && allOk
  allOk = cmp('drawer props (key=value, case-sensitive)', t.drawerProps, u.drawerProps, p => `${p.key}=${p.value}`) && allOk
  allOk = cmp('content links (uniorg AST)', t.contentLinks, u.contentLinks, l => `${l.id}|${l.label}`) && allOk
  allOk = cmp('drawer-value links (Aleph parse)', t.drawerLinks, u.drawerLinks, l => `${l.id}|${l.label}`) && allOk
  const upper = u.drawerProps.filter(p => /^[A-Z_]+$/.test(p.key)).length
  const lower = u.drawerProps.filter(p => /[a-z]/.test(p.key)).length
  console.log(`  key case preserved: ${upper} uppercase, ${lower} with lowercase`)
}
console.log(`\n${allOk ? 'SPIKE PASS' : 'SPIKE FAIL'}`)
process.exit(allOk ? 0 : 1)
