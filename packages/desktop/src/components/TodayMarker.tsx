// Today's mark, beside its date: after today's page title and after its
// heading in the Calendar (your answer of 2026-10-28). The date is the day's
// name alone, as its links and breadcrumbs show it; the mark says it is
// today, in the accent the date picker marks today with. Design system D109.

export function TodayMarker() {
  return <span className="chip chip--marker today-marker">Today</span>
}
