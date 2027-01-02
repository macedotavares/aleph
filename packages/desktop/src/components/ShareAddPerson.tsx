// The Share window's way to name someone (docs/plans/network.md, rule 25;
// backlog #2182): the field for their handle, and under it, in the picker's
// list (backlog #2473), the people it could mean, each whole, with their full
// handle and whether it is the first time. A click or Enter puts them in the
// window's list, where they wait for Share.
//
// A row is highlighted where Enter would add that person: whom the words
// already mean, or the one the arrows or the pointer went to. With none
// highlighted, Enter looks the words up. Escape closes the list and leaves the
// window; typing, ↓, ↑ or a click on the field opens it again.

import { useState, type KeyboardEvent } from 'react'
import type { PublicKeyHex } from '@aleph/shared'
import type { SharePerson } from '../hooks/useSharePerson.js'
import { stepAround } from '../lib/keys.js'
import { FIRST_TIME, HANDLE_LABEL, HANDLE_PLACEHOLDER, OFFERS_LABEL, fullHandle, personName } from '../lib/network-words.js'
import { PersonLine } from './PersonLine.js'
import { PickerUnderInput } from './picker/PickerUnderInput.js'
import { WordsField } from './settings/PassphraseDialog.js'

/** `onDone`: Enter in the empty field, which presses the window's own button. */
export function ShareAddPerson({ add, disabled, autoFocus, onDone }: { add: SharePerson; disabled: boolean; autoFocus: boolean; onDone: () => void }) {
  const [field, setField] = useState<HTMLDivElement | null>(null)
  const [closed, setClosed] = useState(false)
  /** Whom the arrows or the pointer went to, for the words now typed. */
  const [moved, setMoved] = useState<PublicKeyHex | null>(null)
  const { offers } = add
  const open = !disabled && !closed && offers.length > 0
  const at = (person: PublicKeyHex | undefined) => offers.findIndex((offer) => offer.person === person)
  const active = moved !== null && at(moved) !== -1 ? at(moved) : at(add.meant?.person)
  const pick = (index: number) => {
    const person = offers[index]
    if (person !== undefined) add.pick(person)
  }

  // The list's keys, taken before the field's own Enter hears them.
  const onListKey = (e: KeyboardEvent) => {
    if (disabled || offers.length === 0 || e.nativeEvent.isComposing) return
    if (e.key === 'Tab') setClosed(true)
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (open) setMoved(offers[stepAround(active, e.key === 'ArrowDown', offers.length)]?.person ?? null)
      else setClosed(false)
    } else if (e.key === 'Enter' && open && active !== -1) {
      e.preventDefault()
      e.stopPropagation()
      pick(active)
    }
  }

  return (
    <>
      <div
        ref={setField}
        className="share-add"
        onKeyDownCapture={onListKey}
        onClick={() => {
          setClosed(false)
        }}
      >
        <WordsField
          label={HANDLE_LABEL}
          placeholder={HANDLE_PLACEHOLDER}
          value={add.typed}
          onChange={(value) => {
            setClosed(false)
            setMoved(null)
            add.type(value)
          }}
          onEnter={add.typed.trim() === '' ? onDone : add.enter}
          disabled={disabled}
          autoFocus={autoFocus}
        />
      </div>
      {open && field !== null && (
        <PickerUnderInput
          anchorEl={field}
          label={OFFERS_LABEL}
          className="share-offers"
          items={offers.map((person) => ({
            id: person.person,
            label: personName(person),
            content: (
              <span className="share-offer">
                <PersonLine name={personName(person)} handle={fullHandle(person)} />
                {!person.known && <span className="share-standing">{FIRST_TIME}</span>}
              </span>
            ),
          }))}
          active={active}
          onActive={(index) => {
            setMoved(offers[index]?.person ?? null)
          }}
          onPick={(item) => {
            pick(at(item.id))
          }}
          onClose={() => {
            setClosed(true)
          }}
        />
      )}
      {add.problem !== null && (
        <p key={add.problem} className="share-line" role="status">
          {add.problem}
        </p>
      )}
    </>
  )
}
