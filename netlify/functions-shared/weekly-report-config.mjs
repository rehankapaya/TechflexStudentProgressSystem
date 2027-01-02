export const DEFAULT_REPORTING_CONFIG = Object.freeze({
  // Day of week to align reporting periods: 0 = Sunday, 1 = Monday, ..., 6 = Saturday.
  // Configurable so no weekday is hardcoded inside calculation logic.
  weekStartDay: 1,
  periodLengthDays: 7,
  maxPeriodLengthDays: 31,
})

export const INSTITUTE_NAME = 'TechFlex Institute'
export const WEEKLY_REPORT_TITLE = 'Weekly Student Progress Report'
export const INSUFFICIENT_DATA_LABEL = 'Not enough assessment data'

export const REPORT_STATUSES = Object.freeze(['draft', 'generated', 'approved', 'sent'])
export const EDITABLE_REPORT_STATUSES = Object.freeze(['draft', 'generated'])
export const PROTECTED_REPORT_STATUSES = Object.freeze(['approved', 'sent'])
export const GENERATABLE_REPORT_STATUSES = Object.freeze(['draft', 'generated'])

export const ALLOWED_STATUS_TRANSITIONS = Object.freeze({
  draft: Object.freeze(['draft', 'generated', 'approved']),
  generated: Object.freeze(['draft', 'generated', 'approved']),
  approved: Object.freeze([]),
  sent: Object.freeze([]),
})

export const REPORT_STATUS_META = Object.freeze({
  draft: Object.freeze({ label: 'Draft', tone: 'neutral', description: 'Saved draft; editable and can be regenerated.' }),
  generated: Object.freeze({ label: 'Generated', tone: 'blue', description: 'Ready for review and approval; editable.' }),
  approved: Object.freeze({ label: 'Approved', tone: 'active', description: 'Approved and locked from ordinary editing.' }),
  sent: Object.freeze({ label: 'Sent', tone: 'purple', description: 'Reserved for Phase 2.6 WhatsApp delivery.' }),
})

function formatUtcDate(date) {
  return date.toISOString().slice(0, 10)
}

function parseUtcDate(dateString) {
  const parsed = new Date(`${dateString}T00:00:00.000Z`)
  if (Number.isNaN(parsed.getTime()) || formatUtcDate(parsed) !== dateString) return null
  return parsed
}

export function diffDaysInclusive(weekStartDate, weekEndDate) {
  const start = parseUtcDate(weekStartDate)
  const end = parseUtcDate(weekEndDate)
  if (!start || !end) return null
  return Math.round((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)) + 1
}

export function computeReportingPeriod(anchorDate, config = DEFAULT_REPORTING_CONFIG) {
  const startDay = Number.isInteger(config?.weekStartDay) && config.weekStartDay >= 0 && config.weekStartDay <= 6
    ? config.weekStartDay
    : DEFAULT_REPORTING_CONFIG.weekStartDay
  const lengthDays = Number.isInteger(config?.periodLengthDays) && config.periodLengthDays >= 1
    ? config.periodLengthDays
    : DEFAULT_REPORTING_CONFIG.periodLengthDays

  let baseDate
  if (anchorDate instanceof Date) {
    baseDate = new Date(Date.UTC(anchorDate.getUTCFullYear(), anchorDate.getUTCMonth(), anchorDate.getUTCDate()))
  } else if (typeof anchorDate === 'string') {
    baseDate = parseUtcDate(anchorDate)
  } else {
    throw new TypeError('Anchor date must be a valid YYYY-MM-DD string or Date instance.')
  }
  if (!baseDate || Number.isNaN(baseDate.getTime())) {
    throw new TypeError('Anchor date must be a valid YYYY-MM-DD string or Date instance.')
  }

  const offset = (baseDate.getUTCDay() - startDay + 7) % 7
  const periodStart = new Date(baseDate.getTime() - offset * 24 * 60 * 60 * 1000)
  const periodEnd = new Date(periodStart.getTime() + (lengthDays - 1) * 24 * 60 * 60 * 1000)

  return {
    weekStartDate: formatUtcDate(periodStart),
    weekEndDate: formatUtcDate(periodEnd),
  }
}

export function getDefaultReportingPeriod(referenceDate = new Date(), config = DEFAULT_REPORTING_CONFIG) {
  return computeReportingPeriod(referenceDate, config)
}

export function canEditReportStatus(status) {
  return EDITABLE_REPORT_STATUSES.includes(status)
}

export function isProtectedReportStatus(status) {
  return PROTECTED_REPORT_STATUSES.includes(status)
}

export function canTransitionReportStatus(currentStatus, nextStatus) {
  if (!REPORT_STATUSES.includes(currentStatus) || !REPORT_STATUSES.includes(nextStatus)) return false
  if (nextStatus === 'sent') return false
  return ALLOWED_STATUS_TRANSITIONS[currentStatus]?.includes(nextStatus) === true
}
