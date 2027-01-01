import { useEffect, useRef, useState } from 'react'
import type { PublishAccount, PublishedEntry, PublishedList } from '@aleph/shared'
import { useNavigationContext } from '../../contexts/NavigationContext.js'
import { publishedCalls, usePublishedView } from '../../hooks/usePublished.js'
import { usePublishedList } from '../../hooks/usePublishedList.js'
import { useSaveOnLeave } from '../../hooks/useSaveOnLeave.js'
import { failureLine as identityFailureLine } from '../../lib/identity-words.js'
import { openPublish } from '../../lib/publish-open.js'
import { BUTTONS, NAME_RULE, SETTINGS_WORDS, failureLine } from '../../lib/published-words.js'
import { openShare } from '../../lib/sharing-dialogs.js'
import { showToast } from '../../lib/toast.js'
import { RefusalLine } from '../InstanceSetup.js'
import { Button } from '../buttons/Button.js'
import { TextInput } from '../buttons/TextInput.js'
import { SettingsEmpty, SettingsGroup, SettingsRow } from './SettingsLayout.js'

// What sharing with everyone adds to Settings › Identity
// (docs/plans/n4-publish.md, 4.12; docs/plans/network-2-links.md, 2a step 4),
// under "Your devices" where the published layer is on: the display name,
// saved when its field is left; how to start, until something is public or an
// account is made (the handle and instance are facts, in Settings › About,
// backlog #2299); and "Public nodes", once one is, a page at a time. A node in
// the notes opens its Share window from here, and one that isn't has the
// question that takes it down. Motion: none of its own; a refused name's line
// fades in as the set-up's refusals do, and the window and the question take
// ConfirmDialog's.

/** The display name's row. The field holds a draft only while the person has typed one, else the latest card's name. */
function NameRow({ name }: { name: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const save = async (next: string) => {
    const saved = await publishedCalls.setName(next === '' ? null : next)
    if (saved.ok) {
      setDraft(null)
      setError(null)
    } else setError(saved.reason === 'bad-name' ? NAME_RULE : identityFailureLine(saved.reason))
    return saved.ok
  }
  const commit = useSaveOnLeave({ draft: draft ?? name, stored: name, save })
  const leave = () => {
    // A refused name is asked again; one typed back to the card's drops the draft.
    const back = (draft ?? name).trim() === name
    if (commit(error !== null && !back) === null && back) {
      setDraft(null)
      setError(null)
    }
  }
  // Settings closed by Escape leaves the field with no blur.
  const gone = useRef(commit)
  gone.current = commit
  useEffect(
    () => () => {
      void gone.current()
    },
    [],
  )
  return (
    <SettingsRow label={SETTINGS_WORDS.nameTitle} description={SETTINGS_WORDS.nameHelp} stacked>
      <div className="publish-name">
        <TextInput
          aria-label={SETTINGS_WORDS.nameTitle}
          autoComplete="off"
          spellCheck={false}
          value={draft ?? name}
          onChange={(e) => {
            setDraft(e.target.value)
          }}
          onBlur={leave}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
        <RefusalLine text={error} />
      </div>
    </SettingsRow>
  )
}

/** How to start, while there is no account and nothing is public. */
function StartGroup({ accounts, published }: { accounts: readonly PublishAccount[]; published: number }) {
  // An instance that doesn't answer leaves no account to show, and the nodes below say what is public.
  if (accounts.length > 0 || published > 0) return null
  return (
    <SettingsGroup title={SETTINGS_WORDS.list}>
      <SettingsEmpty>{SETTINGS_WORDS.empty}</SettingsEmpty>
    </SettingsGroup>
  )
}

async function keepPublic(root: string): Promise<void> {
  const kept = await publishedCalls.keep(root)
  if (kept.ok) return
  const line = failureLine(kept)
  if (line !== null) showToast(line, [], { failed: true })
}

/** A public node: its title, which opens it while it is in the notes, its state, and its Share window, or the question that takes it down where it has none. */
function NodeRow({ node, onOpen }: { node: PublishedEntry; onOpen: (root: string) => void }) {
  const title = node.title === '' ? 'Untitled' : node.title
  const live = node.state !== 'in-trash' && node.state !== 'gone'
  const windowed = live && node.state !== 'unmarked'
  return (
    <SettingsRow
      label={
        live ? (
          <Button
            variant="text"
            className="publish-node-title"
            onClick={() => {
              onOpen(node.root)
            }}
          >
            {title}
          </Button>
        ) : (
          title
        )
      }
      description={SETTINGS_WORDS.state[node.state]}
    >
      {node.state === 'unmarked' && <Button onClick={() => void keepPublic(node.root)}>{BUTTONS.keepPublic}</Button>}
      <Button
        onClick={() => {
          if (windowed) openShare(node.root, node.domain)
          else openPublish(node.root, 'take-down', { domain: node.domain })
        }}
      >
        {windowed ? BUTTONS.share : BUTTONS.takeDownAsk}
      </Button>
    </SettingsRow>
  )
}

function NodesGroup({ list, onMore, onOpen }: { list: PublishedList; onMore: () => void; onOpen: (root: string) => void }) {
  return (
    <SettingsGroup
      title={SETTINGS_WORDS.list}
      actions={
        list.entries.length < list.total ? (
          <Button variant="text" onClick={onMore}>
            {BUTTONS.showMore}
          </Button>
        ) : undefined
      }
    >
      {list.entries.map((node) => (
        <NodeRow key={node.root} node={node} onOpen={onOpen} />
      ))}
    </SettingsGroup>
  )
}

function Groups({ name, accounts, onClose }: { name: string; accounts: readonly PublishAccount[]; onClose: () => void }) {
  const { jumpToBlock } = useNavigationContext()
  const { list, more } = usePublishedList()
  const open = (root: string) => {
    void jumpToBlock(root, 'link')
    onClose()
  }
  return (
    <>
      <SettingsGroup>
        <NameRow name={name} />
      </SettingsGroup>
      {list !== null && <StartGroup accounts={accounts} published={list.total} />}
      {list !== null && list.total > 0 && <NodesGroup list={list} onMore={more} onOpen={open} />}
    </>
  )
}

/** Nothing where publishing is off. */
export function PublishingGroups({ onClose }: { onClose: () => void }) {
  const view = usePublishedView()
  if (!view.on) return null
  return <Groups name={view.name ?? ''} accounts={view.accounts} onClose={onClose} />
}
