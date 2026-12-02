// The one progress bar (EA15d, docs/plans/ea15d-waiting-screens.md, §3;
// design-system D145): how far a wait has got, drawn the same in the opening
// card, Settings' line for search by meaning and the pill at the bottom of
// the window. A track in `--rule` and a fill in `--accent`, so both themes
// follow; 4px, or 2px along a pill's lower edge (`thin`).
//
// States and motion: it arrives by fading in over `base` (motion rule 4;
// `quick` under reduced motion, which the token gives); its fill steps at
// once to each report, with no tween (the plan's decision 6: a tween on every
// report would trail the truth, and the reports come at most ten a second);
// it leaves with what holds it. It is determinate only: nothing loops
// (motion rule 2).

export interface ProgressBarProps {
  done: number
  total: number
  /** The status line it measures, for a screen reader. */
  label: string
  /** 2px along a pill's lower edge, where 4px stands under a line. */
  thin?: boolean
  /** Layout only: the look is the bar's own (primitives.css). */
  className?: string
}

export function ProgressBar({ done, total, label, thin = false, className }: ProgressBarProps) {
  const of = Math.max(total, 0)
  const now = Math.min(Math.max(done, 0), of)
  const share = of === 0 ? 0 : now / of
  return (
    <div
      className={['progress-bar', thin && 'progress-bar--thin', className].filter(Boolean).join(' ')}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={of}
      aria-valuenow={now}
      aria-label={label}
    >
      <div className="progress-bar-fill" style={{ width: `${String(share * 100)}%` }} />
    </div>
  )
}
