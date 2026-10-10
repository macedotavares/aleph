import { useDayYearCss } from '../hooks/useDayYearCss.js'

/** The stylesheet that draws a year after each link to a day outside this year (D76). */
export function DayYears() {
  const css = useDayYearCss()
  return <style data-day-years="">{css}</style>
}
