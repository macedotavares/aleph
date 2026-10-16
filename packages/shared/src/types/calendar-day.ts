/**
 * A calendar day: its block, its date as `YYYY-MM-DD`, and the month and
 * year it sits under, whose children hold its row (the continuous
 * calendar, VZ2, docs/plans/virtualization.md).
 */
export interface CalendarDay {
  blockId: string
  /** The day's place under its month: its row's key in the outline. */
  placementId: string
  iso: string
  monthId: string
  yearId: string
}
