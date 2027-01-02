// What the Share window says of a node's private link, under Everyone else (docs/plans/network-2-links.md, 2b, What
// step 5 does): what the press does, who came by the link and who stays, what the link gives and what it waits for,
// and the ways to copy it, open it and put a new one in its place. `useShareLink` holds what it shows.
//
//   opening    what the link will let people do, Copy link, and who may still have a link from before
//   closing    that it stops opening the node, and a switch for each person who came by it
//   open       what it gives, Copy link, Open in browser and Reset link
//   behind     what the link's readers don't have yet, or that they have the latest, with Release changes
//   new link   that the one sent stops working, with a way back
//   waiting    the relay or the instance that hasn't heard yet, or why the instance holds no version to read
//
// A line that arrives after the window fades in over `quick`, as the window's other lines do.

import type { ShareEveryone } from '../hooks/useShareEveryone.js'
import { isByLink, type ShareLink } from '../hooks/useShareLink.js'
import { CAME, LINK_GIVES, LINK_RELEASE, RESET, linkCloses, linkOpens, raisedLine, waitsLine } from '../lib/link-words.js'
import { BUTTONS, EVERYONE } from '../lib/published-words.js'
import { Button } from './buttons/Button.js'
import { Switch } from './buttons/Switch.js'

/** Who came by the link, each with the choice to keep them. */
function Came({ link, disabled }: { link: ShareLink; disabled: boolean }) {
  if (link.came.length === 0) return null
  return (
    <div className="share-inside">
      <p>{CAME.lead(link.came.length)}</p>
      {link.came.map(({ person, name, stays }) => (
        <label key={person} className="share-inside-offer">
          <span>{CAME.keep(name)}</span>
          <Switch
            checked={stays}
            label={CAME.keep(name)}
            disabled={disabled}
            onChange={(next) => {
              link.keep(person, next)
            }}
          />
        </label>
      ))}
    </div>
  )
}

const Line = ({ children }: { children: string | null }) =>
  children === null ? null : (
    <p key={children} className="share-line">
      {children}
    </p>
  )

/** What those who read by the link have, and the press that gives them the rest. */
function Readers({ everyone, disabled }: { everyone: ShareEveryone; disabled: boolean }) {
  const { behind, waits } = everyone.link
  if (everyone.busy)
    return (
      <p className="share-line" role="status">
        {LINK_RELEASE.sending}
      </p>
    )
  const latest = behind !== null && behind.fresh + behind.changed + behind.gone === 0
  const offered = waits === 'too-long' || (waits === null && behind !== null && !latest)
  return (
    <>
      {waits === null && behind === null && <Line>{LINK_RELEASE.unknown}</Line>}
      {behind !== null && <Line>{latest ? EVERYONE.inStep : LINK_RELEASE.behind(behind)}</Line>}
      {offered && (
        <div className="share-release">
          <Button disabled={disabled} onClick={everyone.releaseToLink}>
            {BUTTONS.release}
          </Button>
        </div>
      )}
    </>
  )
}

/** The ways to copy the link, open it and put a new one in its place. */
function LinkPresses({ everyone, disabled, copy, open }: { everyone: ShareEveryone; disabled: boolean; copy: () => void; open: () => void }) {
  const { link, pending } = everyone
  return (
    <div className="publish-links">
      {!link.reset && (
        <Button variant="text" disabled={disabled} onClick={copy}>
          {BUTTONS.copyLink}
        </Button>
      )}
      {!pending && (
        <Button variant="text" disabled={disabled} onClick={open}>
          {BUTTONS.openInBrowser}
        </Button>
      )}
      {(link.held !== 'people' || link.left.length > 0) && (
        <Button
          variant="text"
          disabled={disabled}
          onClick={() => {
            link.setReset(!link.reset)
          }}
        >
          {link.reset ? RESET.undo : RESET.button}
        </Button>
      )}
    </div>
  )
}

/** `button` is the word on the window's button, and `copy` and `open` are the presses that read the link. */
export function ShareLinkPart({
  everyone,
  button,
  disabled,
  copy,
  open,
}: {
  everyone: ShareEveryone
  button: string
  disabled: boolean
  copy: () => void
  open: () => void
}) {
  const { to, link, pending } = everyone
  const held = disabled || everyone.busy
  const waits = link.waits === null || pending || everyone.busy ? null : waitsLine(link.waits, link.held !== 'people')
  if (!isByLink(to))
    return (
      <>
        {to === 'people' && link.held !== 'people' && <Line>{linkCloses(button)}</Line>}
        {link.held === 'link-edit' && <Came link={link} disabled={held} />}
        <Line>{waits}</Line>
      </>
    )
  const moves = to !== link.held
  return (
    <>
      <Line>{moves ? linkOpens(to, button) : LINK_GIVES[to]}</Line>
      {to === 'link-edit' && link.raised.length > 0 && <Line>{raisedLine(link.raised)}</Line>}
      {to === 'link-view' && link.held === 'link-edit' && <Came link={link} disabled={held} />}
      <Line>{waits}</Line>
      <Line>{link.reset ? RESET.press(button) : link.left.length > 0 ? RESET.left(link.left) : null}</Line>
      <LinkPresses everyone={everyone} disabled={held} copy={copy} open={open} />
      {to === 'link-view' && !pending && <Readers everyone={everyone} disabled={held} />}
    </>
  )
}
