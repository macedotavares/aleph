import { useEffect, useId, useState, type ComponentProps, type ReactNode } from 'react'
import { HANDLE_NAME, type InstanceLimits, type PublishingResult } from '@aleph/shared'
import { publishedCalls } from '../hooks/usePublished.js'
import { failureLine as identityFailureLine, keyInFours } from '../lib/identity-words.js'
import { BUTTONS, NAME_RULE, SETUP, SHARE_SETUP, failureLine, identityLine } from '../lib/published-words.js'
import { shareByLinkAlone } from '../lib/share-by-link.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import { Button, type ButtonProps } from './buttons/Button.js'
import { TextInput } from './buttons/TextInput.js'

// The set-up of publishing (docs/plans/n4-publish.md, 4.7 and 4.12): where
// the person publishes, and their handle there. On ConfirmDialog as N1's
// `IdentitySetup` is, each step in a wrapper that cross-fades the same way
// (`identity-step`: the old step leaves with its dialog's content and the new
// one arrives over `base`, nothing travels):
//
//   instance  the instance's address, filled in; Continue looks at it
//   handle    the handle, with `@` before it and `@domain` after it, and the name beside it
//   already   this identity holds a handle there already, from another computer perhaps
//   closed    the instance gives handles only to the keys its operator listed: the whole key, to send
//
// A refusal is one line under the field it concerns, announced as an alert,
// arriving over `base`. Nothing moves while a field is typed in (motion rule
// 1): a handle that doesn't fit the pattern is told when the field is left or
// the claim is asked. The name becomes a card before the claim, so both are
// ready for the first write.

type Step =
  | { step: 'instance' }
  | { step: 'handle'; domain: string; limits: InstanceLimits }
  | { step: 'already'; domain: string; handle: string }
  | { step: 'closed'; domain: string; limits: InstanceLimits }

/** How long "Copied" stands in a copy button's place. */
const COPIED_MS = 2000

/** A step's title and body, which arrive together over the last as `IdentitySetup`'s do. */
export function StepFade({ step, children }: { step: string; children: ReactNode }) {
  return (
    <div key={step} className="identity-step">
      {children}
    </div>
  )
}

/** A refusal's line, under the field or the sentences it concerns: announced as an alert, arriving over `base`. */
export function RefusalLine({ text }: { text: string | null }) {
  if (text === null) return null
  return (
    <p key={text} className="publish-refusal" role="alert">
      {text}
    </p>
  )
}

/** A button that copies `text`, and reads "Copied" for two seconds after. */
export function CopyButton({ text, label, ...button }: { text: string; label: string } & Omit<ButtonProps, 'onClick' | 'children'>) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => {
      setCopied(false)
    }, COPIED_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [copied])
  return (
    <Button
      {...button}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true)
        })
      }}
    >
      {copied ? BUTTONS.copied : label}
    </Button>
  )
}

/**
 * A labelled field of the set-up, with its help and its refusal under it. The
 * label names the field alone (`htmlFor`), so the affixes around the handle
 * and the help under it stay out of its name; the help describes it.
 */
function Field({ label, help, error, children }: { label: string; help?: string; error: string | null; children: (field: FieldIds) => ReactNode }) {
  const id = useId()
  const helpId = `${id}-help`
  return (
    <div className="identity-field">
      <label className="identity-field-label" htmlFor={id}>
        {label}
      </label>
      {children({ id, 'aria-describedby': help === undefined ? undefined : helpId })}
      {help !== undefined && (
        <span id={helpId} className="identity-hint">
          {help}
        </span>
      )}
      <RefusalLine text={error} />
    </div>
  )
}

interface FieldIds {
  id: string
  'aria-describedby': string | undefined
}

/** A refusal's line, or none for one that has no line of its own. */
const lineOf = (refused: Extract<PublishingResult<unknown>, { ok: false }>, extra: { handle?: string; limits?: InstanceLimits } = {}): string | null =>
  failureLine({ ...refused, ...(extra.handle === undefined ? {} : { handle: extra.handle }) }, extra.limits)

/** Presses Enter as the step's own button. */
const onEnter = (run: () => void) => (e: React.KeyboardEvent) => {
  if (e.key !== 'Enter') return
  e.preventDefault()
  run()
}

function useSetupSteps({ domain, name, sharing, onDone }: { domain: string; name: string | null; sharing: boolean; onDone: () => void }) {
  const words = sharing ? SHARE_SETUP : SETUP
  const [step, setStep] = useState<Step>({ step: 'instance' })
  const [typed, setTyped] = useState(domain)
  const [handle, setHandle] = useState('')
  const [nameDraft, setNameDraft] = useState(name ?? '')
  const [errors, setErrors] = useState<{ instance: string | null; handle: string | null; name: string | null }>({ instance: null, handle: null, name: null })
  const [busy, setBusy] = useState(false)
  const tell = (field: keyof typeof errors, text: string | null) => {
    setErrors((now) => ({ ...now, [field]: text }))
  }
  const go = (next: Step) => {
    setErrors({ instance: null, handle: null, name: null })
    setStep(next)
  }
  const run = (work: () => Promise<void>) => async () => {
    if (busy) return
    setBusy(true)
    try {
      await work()
    } finally {
      setBusy(false)
    }
  }
  /** The name's card, signed when the field holds another name than the latest card's. False when the name was refused. */
  const saveName = async (): Promise<boolean> => {
    const next = nameDraft.trim()
    if (next === (name ?? '')) return true
    const saved = await publishedCalls.setName(next === '' ? null : next)
    if (saved.ok) return true
    tell('name', saved.reason === 'bad-name' ? NAME_RULE : identityFailureLine(saved.reason))
    return false
  }
  const checkHandle = (): boolean => {
    const fits = HANDLE_NAME.test(handle)
    tell('handle', fits ? null : words.handleRule)
    return fits
  }
  const look = run(async () => {
    tell('instance', null)
    const seen = await publishedCalls.look(typed)
    if (!seen.ok) {
      tell('instance', lineOf(seen))
      return
    }
    const { domain: at, held, limits } = seen.value
    go(held === null ? { step: 'handle', domain: at, limits } : { step: 'already', domain: at, handle: held })
  })
  const claim = run(async () => {
    if (step.step !== 'handle' || !checkHandle()) return
    tell('name', null)
    if (!(await saveName())) return
    const claimed = await publishedCalls.claim(step.domain, handle)
    if (claimed.ok) {
      // Whoever types the handle is shown the name beside it, so the card goes to the instance now that there is an account
      // to carry it to (`carryName`, published/service.ts). For publishing it waits for the first publish.
      if (sharing && nameDraft.trim() !== '') await publishedCalls.setName(nameDraft.trim())
      onDone()
    } else if (claimed.reason === 'registration-closed') go({ step: 'closed', domain: step.domain, limits: step.limits })
    else tell('handle', lineOf(claimed, { handle, limits: step.limits }))
  })
  const keep = run(async () => {
    tell('name', null)
    if (await saveName()) onDone()
  })
  /** On with no handle, by link alone: chosen on a closed instance's step. */
  const byLink = () => {
    if (step.step === 'closed') shareByLinkAlone(domain)
    onDone()
  }
  return { words, sharing, byLink, step, go, typed, setTyped, handle, setHandle, nameDraft, setNameDraft, errors, busy, look, claim, keep, checkHandle }
}

type Steps = ReturnType<typeof useSetupSteps>

/** The Name field, filled from the latest card. */
function NameField({ s }: { s: Steps }) {
  return (
    <Field label={s.words.nameLabel} help={s.words.nameHelp} error={s.errors.name}>
      {(ids) => (
        <TextInput
          {...ids}
          autoComplete="off"
          spellCheck={false}
          readOnly={s.busy}
          value={s.nameDraft}
          onChange={(e) => {
            s.setNameDraft(e.target.value)
          }}
        />
      )}
    </Field>
  )
}

/** The handle step's fields: the handle between `@` and `@domain`, the name, and both as readers will see them. */
function HandleFields({ s, domain }: { s: Steps; domain: string }) {
  return (
    <div className="identity-fields">
      <Field label={s.words.handleLabel} error={s.errors.handle}>
        {(ids) => (
          <span className="publish-handle-row">
            <span className="publish-handle-affix">{s.words.handlePrefix}</span>
            <TextInput
              {...ids}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              readOnly={s.busy}
              value={s.handle}
              onChange={(e) => {
                s.setHandle(e.target.value)
              }}
              onBlur={() => {
                if (s.handle !== '') s.checkHandle()
              }}
              onKeyDown={onEnter(() => void s.claim())}
            />
            <span className="publish-handle-affix">{s.words.handleSuffix(domain)}</span>
          </span>
        )}
      </Field>
      <NameField s={s} />
      {s.handle !== '' && <p className="publish-handle-preview">{identityLine(s.nameDraft.trim() === '' ? null : s.nameDraft.trim(), s.handle, domain)}</p>}
    </div>
  )
}

type DialogProps = Omit<ComponentProps<typeof ConfirmDialog>, 'onCancel'> & { onCancel?: () => void }

/** Where the person publishes: the instance's address, filled in. */
function instanceDialog(s: Steps): DialogProps {
  return {
    title: <StepFade step="instance">{s.words.instanceTitle}</StepFade>,
    body: (
      <StepFade step="instance">
        <p>{s.words.instanceBody}</p>
        <div className="identity-fields">
          <Field label={s.words.instanceLabel} error={s.errors.instance}>
            {(ids) => (
              <TextInput
                {...ids}
                autoFocus
                autoComplete="off"
                spellCheck={false}
                readOnly={s.busy}
                value={s.typed}
                onChange={(e) => {
                  s.setTyped(e.target.value)
                }}
                onKeyDown={onEnter(() => void s.look())}
              />
            )}
          </Field>
        </div>
      </StepFade>
    ),
    confirmLabel: s.busy ? BUTTONS.checking : BUTTONS.continue,
    confirmDisabled: s.busy || s.typed.trim() === '',
    focusConfirm: false,
    onConfirm: () => void s.look(),
  }
}

/** The handle to claim on `domain`; its Back returns to the instance step, and waits while the claim runs. */
function handleDialog(s: Steps, domain: string): DialogProps {
  return {
    title: <StepFade step="handle">{s.words.handleTitle}</StepFade>,
    body: (
      <StepFade step="handle">
        <p>{s.words.handleBody(domain)}</p>
        <HandleFields s={s} domain={domain} />
      </StepFade>
    ),
    confirmLabel: s.busy ? BUTTONS.claiming : BUTTONS.claim,
    confirmDisabled: s.busy || s.handle === '',
    cancelLabel: BUTTONS.back,
    cancelDisabled: s.busy,
    focusConfirm: false,
    onConfirm: () => void s.claim(),
    onCancel: () => {
      if (!s.busy) s.go({ step: 'instance' })
    },
  }
}

/** The handle this identity holds on `domain` already, with the name to keep or change. */
function alreadyDialog(s: Steps, domain: string, handle: string): DialogProps {
  return {
    title: <StepFade step="already">{s.words.alreadyTitle(handle, domain)}</StepFade>,
    body: (
      <StepFade step="already">
        <p>{s.words.alreadyBody(domain)}</p>
        <div className="identity-fields">
          <NameField s={s} />
        </div>
      </StepFade>
    ),
    confirmLabel: BUTTONS.continue,
    confirmDisabled: s.busy,
    onConfirm: () => void s.keep(),
  }
}

/** An instance that gives handles only to listed keys: the whole key, to send its operator, and Try again once they listed it. */
function closedDialog(s: Steps, person: string, domain: string, limits: InstanceLimits): DialogProps {
  return {
    title: <StepFade step="closed">{s.words.closedTitle(domain)}</StepFade>,
    body: (
      <StepFade step="closed">
        <p>{failureLine({ reason: 'registration-closed', domain })}</p>
        <div className="publish-key-row">
          <span className="identity-key-value publish-key-text">{keyInFours(person, true)}</span>
          <span className="publish-key-action">
            <CopyButton text={person} label={BUTTONS.copyKey} />
          </span>
        </div>
      </StepFade>
    ),
    confirmLabel: BUTTONS.tryAgain,
    cancelLabel: BUTTONS.close,
    // Sharing by an invitation link needs no handle, so nobody is stopped here (Miguel's word, 2026-12-29).
    other: s.sharing ? <Button onClick={s.byLink}>{BUTTONS.byLink}</Button> : undefined,
    onConfirm: () => {
      s.go({ step: 'handle', domain, limits })
    },
  }
}

/** The step's dialog. One `ConfirmDialog` for every step, so a step cross-fades inside it as `IdentitySetup`'s do. */
function dialogOf(s: Steps, person: string): DialogProps {
  const { step } = s
  if (step.step === 'instance') return instanceDialog(s)
  if (step.step === 'handle') return handleDialog(s, step.domain)
  if (step.step === 'already') return alreadyDialog(s, step.domain, step.handle)
  return closedDialog(s, person, step.domain, step.limits)
}

export function InstanceSetup({
  domain,
  person,
  name,
  sharing,
  onDone,
  onClose,
}: {
  /** The address the Instance field starts with. */
  domain: string
  /** The person's key, which a closed instance's step shows whole. */
  person: string
  /** The display name on the latest card, which the Name field starts with. */
  name: string | null
  /** A first Share… opened the flow, so its words are about sharing. */
  sharing: boolean
  /** A handle is held on the instance: the flow goes on. */
  onDone: () => void
  onClose: () => void
}) {
  const s = useSetupSteps({ domain, name, sharing, onDone })
  const { onCancel = onClose, ...dialog } = dialogOf(s, person)
  return <ConfirmDialog wide {...dialog} onCancel={onCancel} />
}
