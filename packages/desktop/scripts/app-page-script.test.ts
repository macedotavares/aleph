// Backlog #2317: the script the app's window starts with is minified, keeps
// its names and holds no pdf.js. The build check (`appPageScriptGuard`, in the
// renderer's plugins) reads the bundle the production build writes; these cases
// hold what it reads in it.
import { describe, expect, it } from 'vitest'
import { appPageScriptGuard, appPageScriptProblem, declaredNames, startupChunks, type BuiltChunk } from './app-page-script'

const BEFORE = [
  'function OutlineItem(props) {',
  '  const rows = props.rows;',
  '  return rows;',
  '}',
  'class HeldList {',
  '  take() {',
  '    return this.rows;',
  '  }',
  '}',
  'function useRows() {',
  '  return new HeldList();',
  '}',
].join('\n')

const MINIFIED = 'function OutlineItem(props){return props.rows}class HeldList{take(){return this.rows}}function useRows(){return new HeldList}'

function chunk(fields: Partial<BuiltChunk>): BuiltChunk {
  return { fileName: 'assets/index-a1.js', isEntry: false, imports: [], moduleIds: ['/repo/src/main.tsx'], code: MINIFIED, ...fields }
}

const entry = (fields: Partial<BuiltChunk> = {}) => chunk({ isEntry: true, ...fields })
const PDF_MODULE = '/repo/node_modules/.pnpm/pdfjs-dist@6.4.299/node_modules/pdfjs-dist/build/pdf.mjs'
const lazy = chunk({ fileName: 'assets/pdf-b2.js', moduleIds: [PDF_MODULE] })

describe("the app page's startup script", () => {
  it('is the entry chunk and every chunk it imports statically, however far down', () => {
    const chunks = [entry({ imports: ['b.js'] }), chunk({ fileName: 'b.js', imports: ['c.js'] }), chunk({ fileName: 'c.js' }), lazy]
    expect(startupChunks(chunks).map((c) => c.fileName)).toEqual(['assets/index-a1.js', 'b.js', 'c.js'])
  })

  it('reads the names a script declares, as written and as minified', () => {
    expect([...declaredNames(BEFORE)]).toEqual(['OutlineItem', 'HeldList', 'useRows'])
    expect([...declaredNames(MINIFIED)]).toEqual(['OutlineItem', 'HeldList', 'useRows'])
  })

  it('finds no problem in a minified script that keeps its names, with pdf.js in a chunk it imports on demand', () => {
    expect(appPageScriptProblem([entry(), lazy], BEFORE, ['index.html', 'assets/index-a1.js'])).toBeNull()
  })

  it('names pdf.js in the entry chunk, or in one the entry imports statically', () => {
    for (const chunks of [[entry({ moduleIds: [PDF_MODULE] })], [entry({ imports: [lazy.fileName] }), lazy]]) {
      expect(appPageScriptProblem(chunks, BEFORE, [])).toContain('holds pdf.js (node_modules/pdfjs-dist/build/pdf.mjs)')
    }
  })

  it('takes a script as long as it was before minification for one not minified', () => {
    expect(appPageScriptProblem([entry({ code: BEFORE })], BEFORE, [])).toContain('is not minified')
  })

  it('names what a script with mangled names lost', () => {
    const mangled = 'function a(b){return b.rows}class c{take(){return this.rows}}function d(){return new c}'
    expect(appPageScriptProblem([entry({ code: mangled })], BEFORE, [])).toContain(
      "lost 3 of the startup script's 3 function and class names (OutlineItem, HeldList, useRows",
    )
  })

  it('names a wrapped component whose function lost its name, though nearly every other name stays', () => {
    const others = Array.from({ length: 100 }, (_, i) => `function helper${i}() {\n  return ${i};\n}`).join('\n')
    const wrapped = `${others}\nconst Button = React.forwardRef(function Button2(props, ref) {\n  return ref;\n});`
    const written = `${others.replaceAll(/\n\s*/g, '')}const Button=React.forwardRef(function(props,ref){return ref});`
    expect(appPageScriptProblem([entry({ code: written })], wrapped, [])).toContain('dropped the name of 1 wrapped components (Button2)')
    const kept = written.replace('forwardRef(function(', 'forwardRef(function Button2(')
    expect(appPageScriptProblem([entry({ code: kept })], wrapped, [])).toBeNull()
  })

  it('takes a source map, beside the script or linked from it, for a problem', () => {
    expect(appPageScriptProblem([entry()], BEFORE, ['assets/index-a1.js.map'])).toContain('a source map (assets/index-a1.js.map)')
    const linked = entry({ code: `${MINIFIED}\n//# sourceMappingURL=index-a1.js.map\n` })
    expect(appPageScriptProblem([linked], BEFORE.repeat(2), [])).toContain('a source map (assets/index-a1.js)')
  })

  it('takes a build with no entry chunk for a problem too', () => {
    expect(appPageScriptProblem([lazy], BEFORE, [])).toContain('wrote no entry chunk')
  })

  it('runs for a production build alone', () => {
    expect(appPageScriptGuard().apply).toBe('build')
  })
})
