import { useState } from 'react'
import { HEX_64, type Admission, type KeyList, type ListedKey, type OperatorAnswer, type OperatorOrder, type RuleName } from '@aleph/shared'
import { useIdentity } from '../../hooks/useIdentity.js'
import { useSaveOnLeave } from '../../hooks/useSaveOnLeave.js'
import { INSTANCE, LISTS, removeLabel, underWho, whoOf } from '../../lib/operator-words.js'
import { Button } from '../buttons/Button.js'
import { SegmentedControl } from '../buttons/SegmentedControl.js'
import { TextInput } from '../buttons/TextInput.js'
import { Icon } from '../Icon.js'
import { RefusalLine } from '../InstanceSetup.js'
import { SettingsEmpty, SettingsFold, SettingsGroup, SettingsRow } from './SettingsLayout.js'

// The groups of Settings › Instance (docs/plans/operator.md): who may take a
// handle, who may share, the limits and who is blocked. Each change is one
// order, and the rows then show what the instance answered. A refused one says
// why under its own control and leaves the rest as it was.

/** How many keys a list shows at first, and how many each ask adds. */
const PAGE = 50
const MB = 1024 * 1024

interface Groups {
  held: OperatorAnswer
  order: (order: OperatorOrder) => Promise<string | null>
  /** While an order is on its way, or the instance is away. */
  disabled: boolean
}

/** A field that adds a key to a list. */
function AddKey({ list, held, order, disabled }: Groups & { list: KeyList }) {
  const words = LISTS[list]
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const add = async () => {
    const subject = typed.replace(/\s/g, '').toLowerCase()
    if (subject === '' || disabled) return
    if (!HEX_64.test(subject)) setError(INSTANCE.keyRule)
    else if (held.lists[list].some((listed) => listed.subject === subject)) setError(INSTANCE.alreadyListed)
    else {
      const refused = await order({ do: 'list', list, subject })
      setError(refused)
      if (refused === null) setTyped('')
    }
  }
  return (
    <SettingsRow label={words.add} description={words.addHelp} stacked>
      <div className="publish-name">
        <div className="instance-add">
          <TextInput
            aria-label={words.add}
            placeholder={INSTANCE.keyHint}
            autoComplete="off"
            spellCheck={false}
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void add()
            }}
          />
          <Button disabled={disabled || typed.trim() === ''} onClick={() => void add()}>
            {INSTANCE.add}
          </Button>
        </div>
        <RefusalLine text={error} />
      </div>
    </SettingsRow>
  )
}

/** One key of a list, with the button that takes it off. */
function KeyRow({ list, listed, order, disabled }: Omit<Groups, 'held'> & { list: KeyList; listed: ListedKey }) {
  const identity = useIdentity()
  const person = 'person' in identity ? identity.person : null
  const [error, setError] = useState<string | null>(null)
  const label = removeLabel(whoOf(listed), list)
  return (
    <SettingsRow label={whoOf(listed)} description={error === null ? underWho(listed, list, person) : <RefusalLine text={error} />}>
      <Button
        variant="ghost"
        iconOnly
        disabled={disabled}
        aria-label={label}
        title={label}
        onClick={() => {
          void order({ do: 'unlist', list, subject: listed.subject }).then(setError)
        }}
      >
        <Icon name="delete" size={16} />
      </Button>
    </SettingsRow>
  )
}

/** A list's field and its keys, the newest first and a page at a time. */
function Keys(props: Groups & { list: KeyList }) {
  const { list, held, order, disabled } = props
  const [shown, setShown] = useState(PAGE)
  const keys = [...held.lists[list]].reverse()
  return (
    <>
      <AddKey {...props} />
      {keys.length === 0 && <SettingsEmpty>{LISTS[list].empty}</SettingsEmpty>}
      {keys.slice(0, shown).map((listed) => (
        <KeyRow key={listed.subject} list={list} listed={listed} order={order} disabled={disabled} />
      ))}
      {keys.length > shown && (
        <SettingsRow>
          <Button
            variant="text"
            onClick={() => {
              setShown(shown + PAGE)
            }}
          >
            {INSTANCE.more}
          </Button>
        </SettingsRow>
      )}
    </>
  )
}

/** Who may do a thing: the choice, and the list under it while the choice is the list. */
function AdmissionGroup(props: Groups & { rule: 'handles' | 'rooms'; label: string; names: Record<Admission, string>; help: Record<Admission, string> }) {
  const { rule, label, names, help, held, order, disabled } = props
  const [error, setError] = useState<string | null>(null)
  const value = held.rules[rule]
  const words = LISTS[rule]
  return (
    <SettingsGroup title={words.title} note={value === 'listed' ? words.note : undefined}>
      <SettingsRow label={label} description={error === null ? help[value] : <RefusalLine text={error} />}>
        <SegmentedControl
          label={label}
          value={value}
          segments={[
            { id: 'listed', label: names.listed },
            { id: 'open', label: names.open },
          ]}
          onChange={(next) => {
            if (!disabled) void order({ do: 'set', rule, value: next }).then(setError)
          }}
        />
      </SettingsRow>
      <SettingsFold open={value === 'listed'}>
        <Keys held={held} order={order} disabled={disabled} list={rule} />
      </SettingsFold>
    </SettingsGroup>
  )
}

interface Limit {
  rule: Exclude<RuleName, 'handles' | 'rooms'>
  label: string
  help: string
  /** How many of the rule's own unit one of the field's is. */
  unit: number
  refusal: string
}

const LIMITS: readonly Limit[] = [
  { rule: 'blocks_per_author', label: INSTANCE.blocks, help: INSTANCE.blocksHelp, unit: 1, refusal: INSTANCE.countRule },
  { rule: 'bytes_per_author', label: INSTANCE.storage, help: INSTANCE.storageHelp, unit: MB, refusal: INSTANCE.storageRule },
  { rule: 'rooms_per_person', label: INSTANCE.rooms_per_person, help: INSTANCE.roomsPerPersonHelp, unit: 1, refusal: INSTANCE.countRule },
]

/** A limit's field, saved when it is left. A refused number stays in it, under the line that says why. */
function LimitRow({ limit, held, order }: Groups & { limit: Limit }) {
  const { rule, label, help, unit, refusal } = limit
  const stored = String(Math.round((held.rules[rule] / unit) * 100) / 100)
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const save = async (text: string) => {
    // Thousands may come grouped, by a comma or a space.
    const bare = text.replace(/[,\s]/g, '')
    const value = /^\d+(\.\d+)?$/.test(bare) ? Number(bare) * unit : Number.NaN
    const whole = unit === 1 ? value : Math.round(value)
    const refused = Number.isSafeInteger(whole) && whole >= 1 ? await order({ do: 'set', rule, value: whole }) : refusal
    setError(refused)
    if (refused === null) setDraft(null)
    return refused === null
  }
  const commit = useSaveOnLeave({ draft: draft ?? stored, stored, save })
  return (
    <SettingsRow label={label} description={error === null ? help : <RefusalLine text={error} />}>
      <TextInput
        className="instance-limit"
        aria-label={label}
        inputMode="numeric"
        autoComplete="off"
        value={draft ?? stored}
        onChange={(e) => {
          setDraft(e.target.value)
        }}
        onBlur={() => {
          const back = (draft ?? stored).trim() === stored
          if (back) {
            setDraft(null)
            setError(null)
          }
          void commit(error !== null && !back)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
    </SettingsRow>
  )
}

export function InstanceGroups(props: Groups) {
  return (
    <>
      <AdmissionGroup {...props} rule="handles" label={INSTANCE.handlesLabel} names={INSTANCE.handles} help={INSTANCE.handlesHelp} />
      <AdmissionGroup {...props} rule="rooms" label={INSTANCE.roomsLabel} names={INSTANCE.rooms} help={INSTANCE.roomsHelp} />
      <SettingsGroup title={INSTANCE.limits} note={INSTANCE.limitsNote}>
        {LIMITS.map((limit) => (
          <LimitRow key={limit.rule} {...props} limit={limit} />
        ))}
      </SettingsGroup>
      <SettingsGroup title={LISTS.barred.title} note={LISTS.barred.note}>
        <Keys {...props} list="barred" />
      </SettingsGroup>
    </>
  )
}
