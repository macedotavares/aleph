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

/** A year of the Calendar with its days, as the main process keeps them (`days-kept.ts`): its place's position among the years, and its days in the order the whole read gives. */
export interface CalendarYear {
  id: string
  position: string
  days: CalendarDay[]
}
