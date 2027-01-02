import {
  computeReportingPeriod,
  DEFAULT_REPORTING_CONFIG,
} from '../../netlify/functions-shared/weekly-report-config.mjs'

const MONDAY_SUNDAY_CONFIG = Object.freeze({
  ...DEFAULT_REPORTING_CONFIG,
  weekStartDay: 1,
  periodLengthDays: 7,
})

export function formatLocalDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getMondaySundayWeek(anchor = new Date()) {
  const dateString = anchor instanceof Date ? formatLocalDate(anchor) : anchor
  return computeReportingPeriod(dateString, MONDAY_SUNDAY_CONFIG)
}

export function shiftReportingWeek(weekStartDate, weekDelta = 0) {
  const parsed = new Date(`${weekStartDate}T00:00:00.000Z`)
  if (Number.isNaN(parsed.getTime())) {
    return getMondaySundayWeek(new Date())
  }
  parsed.setUTCDate(parsed.getUTCDate() + weekDelta * 7)
  return computeReportingPeriod(parsed, MONDAY_SUNDAY_CONFIG)
}
