// The Share window's way to name someone (docs/plans/network.md, rule 25): the
// field for their handle, the people it could mean, and someone new shown
// whole before anything is shared with them.

import type { SharePerson } from '../hooks/useSharePerson.js'
import { FIRST_TIME, HANDLE_LABEL, HANDLE_PLACEHOLDER, OFFERS_LABEL, fullHandle, personName } from '../lib/network-words.js'
import { Button } from './buttons/Button.js'
import { PersonLine } from './PersonLine.js'
import { SharingField } from './SharingField.js'

export function ShareAddPerson({ add, disabled, autoFocus }: { add: SharePerson; disabled: boolean; autoFocus: boolean }) {
  return (
    <>
      <div className="share-add">
        <SharingField
          label={HANDLE_LABEL}
          placeholder={HANDLE_PLACEHOLDER}
          value={add.typed}
          onChange={add.type}
          onEnter={add.add}
          disabled={disabled}
          autoFocus={autoFocus}
        />
        <Button disabled={disabled || add.busy || add.typed.trim() === ''} onClick={add.add}>
          Share
        </Button>
      </div>
      {add.offers.length > 0 && (
        <ul className="share-offers" aria-label={OFFERS_LABEL}>
          {add.offers.map((person) => (
            <li key={person.person}>
              <button
                type="button"
                className="picker-item share-offer"
                disabled={disabled || add.busy}
                onClick={() => {
                  add.pick(person)
                }}
              >
                <PersonLine name={personName(person)} handle={fullHandle(person)} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {add.found !== null && (
        <div className="share-found" role="status">
          <PersonLine name={personName(add.found)} handle={fullHandle(add.found)} />
          <p>{FIRST_TIME}</p>
        </div>
      )}
      {add.problem !== null && (
        <p key={add.problem} className="identity-error" role="alert">
          {add.problem}
        </p>
      )}
    </>
  )
}
