// Every Settings section is built from SettingsLayout's primitives, or this
// test fails (design-system D92).
//
// The pane's sections each laid out their own rows from loose classes, so
// each new one invented a layout: Previews put a site's name, a Show/Don't
// show segmented control and a "Forget" link in a column, all centred.
// A prose rule
// in a doc is easy to miss when adding a section, so the rule lives here too.
//
// If you are here because the test failed: build the section as
// <SettingsPage> › <SettingsGroup> › <SettingsRow>, with the control as the
// row's child; a yes-or-no is a <Switch>, never a two-option
// SegmentedControl.
//
// A row you can't act on is a fact, and only Settings › About holds facts
// (backlog #2299, the user's words: "*anything* a user can't change shouldn't
// be cluttering the settings sections"). Move such a row to `AboutFacts.tsx`,
// or make the fact the description of the control it explains.
//
// A row's state is its `status` (backlog #2302): a section says the tone and
// the words, and SettingsLayout alone draws the tag.

import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const DIR = dirname(fileURLToPath(import.meta.url))
const sections = readdirSync(DIR).filter((f) => f.endsWith('Section.tsx'))

/**
 * The layout's own classes, which only SettingsLayout.tsx writes, its fold
 * among them (`SettingsFold`, test audit RA5).
 */
const LAYOUT_CLASS = /className="[^"]*\bsettings-(page|group|item|empty|field|control-row|storage)(?![-\w]*(value|actions-gap))/

/** A status tag's markup: its own class, or a chip in one of its tones. */
const STATUS_TAG = /\bsettings-(status|item-heading)\b|\bchip--(success|warning|danger|muted)\b/

const components = readdirSync(DIR).filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx'))
const read = (file: string): string => readFileSync(join(DIR, file), 'utf8')

/** The other components in this folder that `file` imports. */
const importsOf = (file: string): string[] =>
  Array.from(read(file).matchAll(/from '\.\/(\w+)\.js'/g), (m) => `${m[1] ?? ''}.tsx`).filter((f) => components.includes(f) && f !== 'SettingsLayout.tsx')

/** `AboutSection.tsx` and what it draws from this folder, at any depth. */
function aboutFiles(): Set<string> {
  const files = new Set(['AboutSection.tsx'])
  for (const file of files) for (const child of importsOf(file)) files.add(child)
  return files
}

/**
 * What a row is acted on through: the app's controls and HTML's. A span that
 * shows a value is none of them.
 */
const CONTROLS = new Set([
  'Button',
  'CopyButton',
  'RemoveButton',
  'Switch',
  'SegmentedControl',
  'ColorStrip',
  'TextInput',
  'button',
  'input',
  'select',
  'textarea',
])

/**
 * The one row with no control on a page you change things on: a warning that
 * a rename of the folder asks something of you outside Aleph (backlog #2216).
 */
const WARNINGS: ReadonlyArray<{ file: string; label: string }> = [{ file: 'WorkspaceSettingsSection.tsx', label: 'The folder is now called' }]

const holdsControl = (node: ts.Node): boolean =>
  ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && CONTROLS.has(node.tagName.getText())) || (ts.forEachChild(node, holdsControl) ?? false)

/** Each `<SettingsRow>` in `source` whose children hold no control, as "file:line label". */
function rowsWithoutControl(file: string, source: string): string[] {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const found: string[] = []
  const visit = (node: ts.Node): void => {
    const element = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null
    if (element !== null && element.tagName.getText() === 'SettingsRow') {
      // Its children only: a button in a label or a description is no control of the row's.
      const controlled = ts.isJsxElement(node) && node.children.some(holdsControl)
      const label = element.attributes.properties.find((a) => ts.isJsxAttribute(a) && a.name.getText() === 'label')
      const words = label?.getText() ?? ''
      const warned = WARNINGS.some((w) => w.file === file && words.includes(w.label))
      if (!controlled && !warned) found.push(`${file}:${tree.getLineAndCharacterOfPosition(element.getStart()).line + 1} ${words}`)
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return found
}

describe('Settings holds only what you can change; every fact is in About (backlog #2299)', () => {
  const about = aboutFiles()

  it('draws About’s facts in files no other page uses', () => {
    expect([...about]).toEqual(expect.arrayContaining(['AboutSection.tsx', 'AboutFacts.tsx', 'SemanticIndexGroup.tsx']))
    // The pane draws About's page itself.
    const shared = components
      .filter((f) => !about.has(f))
      .flatMap((f) =>
        importsOf(f)
          .filter((i) => about.has(i) && !(f === 'SettingsPane.tsx' && i === 'AboutSection.tsx'))
          .map((i) => `${f} imports ${i}`),
      )
    expect(shared).toEqual([])
  })

  it('sees a row with no control, a value beside it or not', () => {
    const rows = [
      '<SettingsRow label="Bare" />',
      '<SettingsRow label="Value"><span className="settings-item-value">12</span></SettingsRow>',
      '<SettingsRow label={<Button>Title</Button>} description="A title that opens." />',
      '<SettingsRow label="Switch"><Switch /></SettingsRow>',
      '<SettingsRow label="Later">{ready && <div><Button>Go</Button></div>}</SettingsRow>',
    ]
    expect(rowsWithoutControl('Made.tsx', `const page = <>${rows.join('\n')}</>`)).toEqual([
      'Made.tsx:1 label="Bare"',
      'Made.tsx:2 label="Value"',
      'Made.tsx:3 label={<Button>Title</Button>}',
    ])
  })

  it('finds no row without a control outside About', () => {
    const found = components.filter((f) => !about.has(f) && f !== 'SettingsLayout.tsx').flatMap((f) => rowsWithoutControl(f, read(f)))
    expect(found, 'A fact moves to AboutFacts.tsx; one that explains a control is that control’s description.').toEqual([])
  })
})

describe('a settings row’s status tag (backlog #2302)', () => {
  it('sees a tag a component draws for itself', () => {
    expect('<span className="chip chip--success">Connected</span>').toMatch(STATUS_TAG)
    expect('<span className="settings-status">Connected</span>').toMatch(STATUS_TAG)
    expect('<SettingsRow status={row.status}>').not.toMatch(STATUS_TAG)
  })

  it('is drawn by SettingsLayout alone', () => {
    expect(components.filter((file) => file !== 'SettingsLayout.tsx' && STATUS_TAG.test(read(file)))).toEqual([])
    expect(read('SettingsLayout.tsx')).toMatch(STATUS_TAG)
  })
})

describe('Settings sections', () => {
  it('finds the sections', () => {
    expect(sections).toEqual(
      expect.arrayContaining(['AppearanceSection.tsx', 'PdfsSection.tsx', 'PreviewsSection.tsx', 'ShortcutsSection.tsx', 'StorageSection.tsx']),
    )
  })

  it('builds the shared default-tag row from SettingsRow', () => {
    expect(readFileSync(join(DIR, 'DefaultTagRow.tsx'), 'utf8')).toMatch(/<SettingsRow\b/)
  })

  it('builds Settings › Workspace’s Numbers group from the layout, the separator in a fold that shows with a point mark (FX2 step 8)', () => {
    const source = readFileSync(join(DIR, 'WorkspaceSettingsSection.tsx'), 'utf8')
    expect(source).toMatch(/<SettingsGroup title="Numbers">/)
    expect(source).toMatch(/<SettingsFold open=\{numbers\.decimalMark === '\.'\}>/)
  })

  for (const file of sections) {
    const source = readFileSync(join(DIR, file), 'utf8')

    it(`${file} is a SettingsPage of groups and rows`, () => {
      expect(source).toMatch(/from '\.\/SettingsLayout\.js'/)
      expect(source).toMatch(/<SettingsPage\b/)
      // A row of its own, or a shared row built on it (`DefaultTagRow`).
      expect(source).toMatch(/<(SettingsRow|DefaultTagRow)\b/)
    })

    it(`${file} draws no row, label or note of its own`, () => {
      expect(source).not.toMatch(LAYOUT_CLASS)
    })

    it(`${file} asks a yes-or-no with a Switch`, () => {
      // A two-option segmented control over on/off or show/hide is a switch.
      expect(source).not.toMatch(/id: '(on|off|show|hide|yes|no)'/)
    })
  }
})
