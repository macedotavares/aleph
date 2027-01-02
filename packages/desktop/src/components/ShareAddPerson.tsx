// The Share window's way to name someone (docs/plans/network.md, rule 25;
// backlog #2182): the field for their handle, and under it the people it could
// mean, each whole, with their full handle and whether it is the first time.
// A click or Enter puts them in the window's list, where they wait for Share.

import type { SharePerson } from '../hooks/useSharePerson.js'
import { FIRST_TIME, HANDLE_LABEL, HANDLE_PLACEHOLDER, OFFERS_LABEL, fullHandle, personName } from '../lib/network-words.js'
import { PersonLine } from './PersonLine.js'
import { WordsField } from './settings/PassphraseDialog.js'

/** `onDone`: Enter in the empty field, which presses the window's own button. */
export function ShareAddPerson({ add, disabled, autoFocus, onDone }: { add: SharePerson; disabled: boolean; autoFocus: boolean; onDone: () => void }) {
  return (
    <>
      <div className="share-add">
        <WordsField
          label={HANDLE_LABEL}
          placeholder={HANDLE_PLACEHOLDER}
          value={add.typed}
          onChange={add.type}
          onEnter={add.typed.trim() === '' ? onDone : add.enter}
          disabled={disabled}
          autoFocus={autoFocus}
        />
      </div>
      {add.offers.length > 0 && (
        <ul className="share-offers" aria-label={OFFERS_LABEL}>
          {add.offers.map((person) => (
            <li key={person.person}>
              <button
                type="button"
                className="picker-item share-offer"
                disabled={disabled}
                // The caret stays in the field, ready for the next person.
                onMouseDown={(e) => {
                  e.preventDefault()
                }}
                onClick={() => {
                  add.pick(person)
                }}
              >
                <PersonLine name={personName(person)} handle={fullHandle(person)} />
                {!person.known && <span className="share-standing">{FIRST_TIME}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {add.problem !== null && (
        <p key={add.problem} className="share-line" role="status">
          {add.problem}
        </p>
      )}
    </>
  )
}
