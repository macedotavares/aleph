import { describe, expect, it } from 'vitest'
import { ACTION_CATALOG } from './action-catalog.js'
import { DIGIT_SECTIONS, SECTION_LABELS, SIDEBAR_SECTIONS, sectionKeys } from './sections.js'
import { ANCHOR_LABELS, FEATURES_DEFAULT, HOME_BLOCK_ID } from '@aleph/shared'

const ALL_ON = FEATURES_DEFAULT

describe('the sidebar sections', () => {
  it('open on the Calendar, with the Notebook second', () => {
    expect(SIDEBAR_SECTIONS.slice(0, 2)).toEqual(['calendar', 'home'])
    expect(DIGIT_SECTIONS.slice(0, 2)).toEqual(['calendar', 'home'])
    expect(SECTION_LABELS.home).toBe('Notebook')
  })

  it('give the Calendar Cmd+1 and the Notebook Cmd+2', () => {
    expect(sectionKeys('calendar', ALL_ON)).toBe('Mod+1')
    expect(sectionKeys('home', ALL_ON)).toBe('Mod+2')
  })

  it('give Today Cmd+Shift+1, beside the Calendar\'s Cmd+1', () => {
    expect(ACTION_CATALOG.find((a) => a.id === 'go.today')?.keys).toBe('Mod+Shift+1')
  })

  it('keep the action catalogue in step with the digit keys', () => {
    for (const s of DIGIT_SECTIONS) {
      const entry = ACTION_CATALOG.find((a) => a.id === `go.${s}`)
      expect(entry?.keys, s).toBe(sectionKeys(s, ALL_ON))
      expect(entry?.name, s).toBe(SECTION_LABELS[s])
    }
  })

  it('name the Notebook the same in a path', () => {
    expect(ANCHOR_LABELS[HOME_BLOCK_ID]).toBe('Notebook')
  })
})
