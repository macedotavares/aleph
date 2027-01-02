// "Everyone else" in the Share window (docs/plans/network-2-links.md, 2a step
// 4): one choice of who can open the node beside the people named, and, for a
// node everyone can view, what its readers have and what a release would show
// them. `useShareEveryone` reads and does what it shows.
//
//   no one      what that means; for a node that was public, what goes with the press
//   waiting     how many nodes become public, where, signed by whom, and what readers don't get
//   in step     the address, Copy link, Open in browser, and that readers have the latest
//   behind      what is new, changed and gone, and which mentions became links or lead nowhere,
//               with Release changes and Release quietly
//   by its link what `ShareLinkPart.tsx` says of it
//   taken down  who took it down and when, what its operator wrote, and that it waits for them
//   going out   "Releasing 12 of 40 nodes…" and the bar; the window's Stop ends it
//   refused     the line of the refusal, under any of these
//
// Motion: a line that arrives after the window fades in over `quick`, as the
// window's other lines do (`.share-line`); nothing else moves.

import type { NodeAudience, PublishPlan, UnpublishPlan } from '@aleph/shared'
import type { ShareEveryone as Everyone } from '../hooks/useShareEveryone.js'
import type { OpenTo } from '../hooks/useShareLink.js'
import { publishedCalls } from '../hooks/usePublished.js'
import { LINK_CHOICE, LINK_OPEN_TO } from '../lib/link-words.js'
import { BUTTONS, EVERYONE, TAKE_DOWN, takenDownLines } from '../lib/published-words.js'
import { Button } from './buttons/Button.js'
import { Select } from './buttons/Select.js'
import { CopyButton } from './InstanceSetup.js'
import { ProgressBar } from './ProgressBar.js'
import { ShareLinkPart } from './ShareLinkPart.js'

const CHOICES: ReadonlyArray<{ to: NodeAudience; label: string }> = [
  { to: 'people', label: EVERYONE.noOne },
  { to: 'link-view', label: LINK_CHOICE['link-view'] },
  { to: 'link-edit', label: LINK_CHOICE['link-edit'] },
  { to: 'everyone', label: EVERYONE.canView },
]

/** The lines that hold something, each a paragraph. */
function Lines({ of }: { of: ReadonlyArray<string | null> }) {
  return of.map(
    (line) =>
      line !== null && (
        <p key={line} className="share-line">
          {line}
        </p>
      ),
  )
}

/** What a first release would do, while the choice waits. */
const opening = (plan: PublishPlan, name: string | null): Array<string | null> => [
  `${EVERYONE.opens(plan.nodes)}${plan.address === null ? '' : ` ${EVERYONE.readAt(plan.nodes, plan.address)}`}`,
  EVERYONE.parts,
  plan.account === null ? null : EVERYONE.signedBy(name, plan.account.handle, plan.account.domain),
]

/** What a release shows of the private notes, and what it leaves out (docs/plans/network.md, rule 7). */
const leftOut = (plan: PublishPlan): Array<string | null> => [EVERYONE.apart(plan.apart), EVERYONE.mentions(plan.mentions), EVERYONE.files(plan.files)]

/** For someone in the node who isn't its owner: that everyone can view it, and where, or what anyone with its link can do (docs/plans/network.md, rule 4). */
export function OpenToOthers({ open }: { open: OpenTo }) {
  if (open.link !== undefined)
    return (
      <section className="share-everyone" aria-label={EVERYONE.heading}>
        <p className="share-line">{LINK_OPEN_TO[open.link]}</p>
      </section>
    )
  const { address } = open.everyone
  return (
    <section className="share-everyone" aria-label={EVERYONE.heading}>
      <p className="share-line">{EVERYONE.openToAll}</p>
      {address !== null && <Address address={address} />}
    </section>
  )
}

function Address({ address }: { address: string }) {
  return (
    <>
      <p className="publish-address">{address}</p>
      <div className="publish-links">
        <CopyButton variant="text" text={address} label={BUTTONS.copyLink} />
        <Button variant="text" onClick={() => void publishedCalls.openInBrowser(address)}>
          {BUTTONS.openInBrowser}
        </Button>
      </div>
    </>
  )
}

/** What the readers of a public node have, and the two ways to give them the rest. */
function Released({ everyone, plan, disabled }: { everyone: Everyone; plan: PublishPlan; disabled: boolean }) {
  const behind = plan.state === 'changed'
  return (
    <>
      {plan.address !== null && <Address address={plan.address} />}
      <Lines
        of={[
          behind ? EVERYONE.changes({ ...plan, changed: plan.changed - plan.byMention.rows }) : plan.state === 'in-step' ? EVERYONE.inStep : null,
          behind ? EVERYONE.opened(plan.byMention.opened) : null,
          behind ? EVERYONE.closed(plan.byMention.closed) : null,
          plan.reachable ? null : EVERYONE.outOfDate(plan.account?.domain ?? everyone.view.accounts[0]?.domain ?? everyone.view.defaultInstance),
          ...(behind ? leftOut(plan) : []),
          behind ? EVERYONE.quietly : null,
        ]}
      />
      {behind && (
        <div className="share-release">
          <Button
            disabled={disabled}
            onClick={() => {
              everyone.release(false)
            }}
          >
            {BUTTONS.release}
          </Button>
          <Button
            disabled={disabled}
            onClick={() => {
              everyone.release(true)
            }}
          >
            {BUTTONS.releaseQuietly}
          </Button>
        </div>
      )}
    </>
  )
}

function GoingOut({ everyone, plan }: { everyone: Everyone; plan: PublishPlan }) {
  const { progress } = everyone
  const planned = plan.state === 'new' ? plan.nodes : plan.changed + plan.fresh + plan.gone
  const { done, total } = progress?.phase === 'sending' ? progress : { done: 0, total: planned }
  const status = EVERYONE.sending(done, total)
  return (
    <>
      <p className="share-line" role="status">
        {status}
      </p>
      <ProgressBar done={done} total={total} label={status} />
    </>
  )
}

const closingLines = (closing: UnpublishPlan, button: string): Array<string | null> =>
  closing.takenDownBy === null ? [TAKE_DOWN.press(closing.nodes, button), TAKE_DOWN.kept(closing)] : [TAKE_DOWN.pressDown(closing.takenDownBy, button)]

function Detail({ everyone, button, disabled }: { everyone: Everyone; button: string; disabled: boolean }) {
  const { open, shuts, plan, closing, busy, failure, pending } = everyone
  if (!open) {
    if (!shuts) return null
    return <Lines of={closing === null ? [failure === null ? EVERYONE.reading : null] : closingLines(closing, button)} />
  }
  if (plan === null) return failure === null ? <Lines of={[EVERYONE.reading]} /> : null
  if (plan.takenDown !== null) return <Lines of={takenDownLines(plan.takenDown)} />
  if (busy) return <GoingOut everyone={everyone} plan={plan} />
  if (!pending) return <Released everyone={everyone} plan={plan} disabled={disabled} />
  return <Lines of={[...opening(plan, everyone.view.name), ...leftOut(plan), plan.within === null ? null : EVERYONE.within(plan.within.title)]} />
}

interface Part {
  everyone: Everyone
  /** Nobody can be named in the node, a day of the Calendar, so there are no people for the rest to be beside, and no link. */
  alone: boolean
  /** The word on the window's button, which what waits is told by. */
  button: string
  disabled: boolean
  /** Copies the node's link, or opens it, once what is chosen holds. */
  copyLink: () => void
  openLink: () => void
}

export function ShareEveryone({ everyone, alone, button, disabled, copyLink, openLink }: Part) {
  const heading = alone ? EVERYONE.headingAlone : EVERYONE.heading
  return (
    <section className="share-everyone" aria-label={heading}>
      <div className="share-everyone-choice">
        <span>{heading}</span>
        <Select
          aria-label={heading}
          value={everyone.to}
          disabled={disabled || everyone.busy}
          onChange={(e) => {
            const chosen = CHOICES.find(({ to }) => to === e.target.value)
            if (chosen !== undefined) everyone.choose(chosen.to)
          }}
        >
          {CHOICES.filter(({ to }) => !alone || to === 'people' || to === 'everyone').map(({ to, label }) => (
            <option key={to} value={to}>
              {label}
            </option>
          ))}
        </Select>
      </div>
      <Detail everyone={everyone} button={button} disabled={disabled} />
      {!alone && <ShareLinkPart everyone={everyone} button={button} disabled={disabled} copy={copyLink} open={openLink} />}
      {everyone.failure !== null && (
        <p key={everyone.failure} className="publish-refusal" role="alert">
          {everyone.failure}
        </p>
      )}
    </section>
  )
}
