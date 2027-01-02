import { auth } from './firebase'
import { fetchPulseFunction } from './pulseFunctionClient'

export async function fetchProgressReportListings({ from = '', to = '' } = {}) {
  const result = await fetchPulseFunction(
    'reports',
    auth?.currentUser,
    'progress report data',
    fetch,
    { query: { from, to } },
  )

  if (!Array.isArray(result.rows)
    || !result.filterOptions
    || !Array.isArray(result.filterOptions.courses)
    || !Array.isArray(result.filterOptions.batches)
    || !result.summary) {
    throw new Error('The progress report service returned an invalid response.')
  }

  return result
}

export async function fetchStudentProgressReport({
  sourceStudentKey,
  sourceEnrollmentKey,
  from = '',
  to = '',
}) {
  if (!sourceStudentKey || !sourceEnrollmentKey) {
    throw new Error('Student and enrollment references are required.')
  }

  const result = await fetchPulseFunction(
    'reports',
    auth?.currentUser,
    'student progress report',
    fetch,
    {
      query: {
        sourceStudentKey,
        sourceEnrollmentKey,
        from,
        to,
      },
    },
  )

  if (!result.student
    || !result.student.enrollment
    || !result.performance
    || !Array.isArray(result.assessmentHistory)) {
    throw new Error('The progress report service returned an invalid response.')
  }

  return result
}
