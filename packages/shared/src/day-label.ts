// A calendar day's name, one format everywhere: "Friday, 25 September". The
// day block's own content is its datetree heading (`2026-09-25 Friday`,
// calendar-names.ts), so every surface that shows a day, in the renderer or
// the main process, names it through this.

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export function formatDayLabel(dayNum: number, monthName: string, year: number): string {
  const monthIndex = MONTH_NAMES.indexOf(monthName)
  if (monthIndex === -1) return String(dayNum)
  const date = new Date(year, monthIndex, dayNum)
  const weekday = DAY_NAMES[date.getDay()]
  return `${weekday}, ${dayNum} ${monthName}`
}
