import {
  buildUnifiedTimeline,
  buildWeeklyLearningSummary,
} from './progress-aggregation.mjs'
import { HttpError } from './students-handler.mjs'
import { isValidDate } from './assessment-data.mjs'
import {
  getPerformanceIndicator,
  PERFORMANCE_DISCLAIMER,
  PERFORMANCE_THRESHOLDS,
} from './performance-config.mjs'

const ALLOWED_QUERY_PARAMS = new Set([
  'sourceStudentKey',
  'sourceEnrollmentKey',
  'from',
  'to',
])
const MAX_KEY_LENGTH = 768

function addWarning(warnings, entity, count = 1) {
  const existing = warnings.find((warning) => warning.entity === entity)
  if (existing) {
    existing.count += count
  } else {
    warnings.push({ entity, count })
  }
}

function roundTwo(value) {
  return Number(value.toFixed(2))
}

function normalizeParam(value) {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') throw new HttpError(400, 'Query parameter values must be strings.')
  const trimmed = value.trim()
  return trimmed.length === 0 ? null : trimmed
}

function buildBatchId(courseName, timeslot) {
  if (typeof courseName !== 'string' || !courseName.trim()) return null
  if (typeof timeslot !== 'string' || !timeslot.trim()) return null
  return JSON.stringify([courseName, timeslot])
}

function pairKey(sourceStudentKey, sourceEnrollmentKey) {
  return JSON.stringify([sourceStudentKey, sourceEnrollmentKey])
}

export function parseReportQuery(queryStringParameters = {}) {
  const params = queryStringParameters || {}
  for (const key of Object.keys(params)) {
    if (!ALLOWED_QUERY_PARAMS.has(key)) {
      throw new HttpError(400, `Unsupported query parameter: ${key}.`)
    }
  }

  const sourceStudentKey = normalizeParam(params.sourceStudentKey)
  const sourceEnrollmentKey = normalizeParam(params.sourceEnrollmentKey)
  const from = normalizeParam(params.from)
  const to = normalizeParam(params.to)

  if ((sourceStudentKey && !sourceEnrollmentKey) || (!sourceStudentKey && sourceEnrollmentKey)) {
    throw new HttpError(400, 'Both student and enrollment references are required for an individual report.')
  }
  if (sourceStudentKey && sourceStudentKey.length > MAX_KEY_LENGTH) {
    throw new HttpError(400, 'Student reference is invalid.')
  }
  if (sourceEnrollmentKey && sourceEnrollmentKey.length > MAX_KEY_LENGTH) {
    throw new HttpError(400, 'Enrollment reference is invalid.')
  }
  if (from && !isValidDate(from)) {
    throw new HttpError(400, 'Enter a valid start date (YYYY-MM-DD).')
  }
  if (to && !isValidDate(to)) {
    throw new HttpError(400, 'Enter a valid end date (YYYY-MM-DD).')
  }
  if (from && to && from > to) {
    throw new HttpError(400, 'Start date cannot be after end date.')
  }

  return {
    mode: sourceStudentKey && sourceEnrollmentKey ? 'detail' : 'listing',
    sourceStudentKey,
    sourceEnrollmentKey,
    dateRange: { from, to },
  }
}

export function matchesDateRange(assessmentDate, dateRange = {}) {
  const { from = null, to = null } = dateRange || {}
  if (!from && !to) return true
  if (!isValidDate(assessmentDate)) return false
  if (from && assessmentDate < from) return false
  if (to && assessmentDate > to) return false
  return true
}

export function resolveStudentEnrollment(students, sourceStudentKey, sourceEnrollmentKey) {
  if (!Array.isArray(students)) return null
  const student = students.find((candidate) => candidate?.sourceStudentKey === sourceStudentKey)
  if (!student || !Array.isArray(student.enrollments)) return null
  const enrollment = student.enrollments.find((candidate) => candidate?.sourceEnrollmentKey === sourceEnrollmentKey)
  if (!enrollment) return null
  return { student, enrollment }
}

export function evaluateResultEntry(result, assessment, warnings = null) {
  const base = {
    resultId: result?.id || null,
    assessmentId: assessment?.id || result?.assessmentId || null,
    title: typeof assessment?.title === 'string' && assessment.title.trim() ? assessment.title : 'Untitled assessment',
    assessmentType: typeof assessment?.assessmentType === 'string' ? assessment.assessmentType : null,
    assessmentDate: typeof assessment?.assessmentDate === 'string' ? assessment.assessmentDate : null,
    courseName: typeof assessment?.courseName === 'string' ? assessment.courseName : null,
    timeslot: typeof assessment?.timeslot === 'string' ? assessment.timeslot : null,
    batchId: typeof assessment?.batchId === 'string' ? assessment.batchId : null,
    totalMarks: typeof assessment?.totalMarks === 'number' && Number.isFinite(assessment.totalMarks) && assessment.totalMarks > 0
      ? assessment.totalMarks
      : null,
    resultStatus: result?.resultStatus === 'present' || result?.resultStatus === 'absent'
      ? result.resultStatus
      : null,
    remarks: typeof result?.remarks === 'string' ? result.remarks : '',
    createdAt: typeof assessment?.createdAt === 'string' ? assessment.createdAt : null,
  }

  if (base.totalMarks === null) {
    if (warnings) addWarning(warnings, 'invalid assessment total marks')
    return {
      ...base,
      obtainedMarks: null,
      percentage: null,
      valid: false,
      invalidReason: 'Assessment total marks are missing or invalid.',
    }
  }

  if (base.resultStatus === 'absent') {
    if (result?.obtainedMarks !== null && result?.obtainedMarks !== undefined) {
      if (warnings) addWarning(warnings, 'absent result with marks')
    }
    return {
      ...base,
      obtainedMarks: null,
      percentage: null,
      valid: true,
      invalidReason: null,
    }
  }

  if (base.resultStatus === 'present') {
    const obtained = result?.obtainedMarks
    if (typeof obtained !== 'number' || !Number.isFinite(obtained) || obtained < 0 || obtained > base.totalMarks) {
      if (warnings) addWarning(warnings, 'invalid obtained marks')
      return {
        ...base,
        obtainedMarks: null,
        percentage: null,
        valid: false,
        invalidReason: 'Obtained marks are missing or out of range.',
      }
    }

    return {
      ...base,
      obtainedMarks: obtained,
      percentage: roundTwo((obtained / base.totalMarks) * 100),
      valid: true,
      invalidReason: null,
    }
  }

  if (warnings) addWarning(warnings, 'invalid result status')
  return {
    ...base,
    obtainedMarks: null,
    percentage: null,
    valid: false,
    invalidReason: 'Attendance status is missing or invalid.',
  }
}

export function sortHistoryNewestFirst(rows) {
  return [...rows].sort((left, right) => (
    String(right.assessmentDate || '').localeCompare(String(left.assessmentDate || ''))
    || String(right.createdAt || '').localeCompare(String(left.createdAt || ''))
    || String(left.title || '').localeCompare(String(right.title || ''))
    || String(left.assessmentId || '').localeCompare(String(right.assessmentId || ''))
  ))
}

export function calculatePerformanceSummary(historyRows, thresholds = PERFORMANCE_THRESHOLDS) {
  const sorted = sortHistoryNewestFirst(historyRows)
  const presentRows = sorted.filter((row) => row.resultStatus === 'present')
  const absentRows = sorted.filter((row) => row.resultStatus === 'absent')
  const invalidRows = sorted.filter((row) => !row.valid)
  const gradedRows = sorted.filter((row) => (
    row.valid
    && row.resultStatus === 'present'
    && typeof row.percentage === 'number'
    && Number.isFinite(row.percentage)
    && typeof row.obtainedMarks === 'number'
    && Number.isFinite(row.obtainedMarks)
    && typeof row.totalMarks === 'number'
    && Number.isFinite(row.totalMarks)
  ))

  const averagePercentage = gradedRows.length > 0
    ? roundTwo(gradedRows.reduce((sum, row) => sum + row.percentage, 0) / gradedRows.length)
    : null
  const highestPercentage = gradedRows.length > 0
    ? Math.max(...gradedRows.map((row) => row.percentage))
    : null
  const lowestPercentage = gradedRows.length > 0
    ? Math.min(...gradedRows.map((row) => row.percentage))
    : null
  const totalMarksObtained = gradedRows.length > 0
    ? roundTwo(gradedRows.reduce((sum, row) => sum + row.obtainedMarks, 0))
    : null
  const totalPossibleMarks = gradedRows.length > 0
    ? roundTwo(gradedRows.reduce((sum, row) => sum + row.totalMarks, 0))
    : null

  const newest = sorted[0] || null
  const latestAssessment = newest ? {
    assessmentId: newest.assessmentId,
    title: newest.title,
    assessmentType: newest.assessmentType,
    assessmentDate: newest.assessmentDate,
    resultStatus: newest.resultStatus,
    obtainedMarks: newest.obtainedMarks,
    totalMarks: newest.totalMarks,
    percentage: newest.percentage,
    valid: newest.valid,
  } : null

  return {
    totalAssessments: sorted.length,
    presentAssessments: presentRows.length,
    absentAssessments: absentRows.length,
    invalidAssessments: invalidRows.length,
    averagePercentage,
    highestPercentage,
    lowestPercentage,
    totalMarksObtained,
    totalPossibleMarks,
    latestAssessment,
    performanceIndicator: getPerformanceIndicator(averagePercentage, thresholds),
  }
}

export function buildStudentProgressListings({
  students = [],
  assessments = [],
  results = [],
  unifiedEntries = [],
  dateRange = { from: null, to: null },
  user,
  sharedView = false,
  statusWarnings = [],
  dataWarnings = [],
  thresholds = PERFORMANCE_THRESHOLDS,
}) {
  if (!user || !['admin', 'instructor'].includes(user.role)) {
    throw new HttpError(403, 'An active authorized Pulse profile is required.')
  }

  const combinedWarnings = [...dataWarnings]
  const canViewAll = user.role === 'admin' || sharedView
  const permittedAssessments = canViewAll
    ? assessments
    : assessments.filter((assessment) => assessment?.createdBy === user.uid)
  const filteredAssessments = permittedAssessments.filter((assessment) => (
    matchesDateRange(assessment?.assessmentDate, dateRange)
  ))
  const assessmentsById = new Map(filteredAssessments.map((assessment) => [assessment.id, assessment]))

  const enrollmentLookup = new Map()
  let studentsWithoutEnrollments = 0
  for (const student of students) {
    if (!Array.isArray(student?.enrollments) || student.enrollments.length === 0) {
      studentsWithoutEnrollments += 1
      continue
    }
    for (const enrollment of student.enrollments) {
      enrollmentLookup.set(pairKey(student.sourceStudentKey, enrollment.sourceEnrollmentKey), {
        student,
        enrollment,
      })
    }
  }
  if (user.role === 'admin' && studentsWithoutEnrollments > 0) {
    addWarning(combinedWarnings, 'student without enrollment', studentsWithoutEnrollments)
  }

  const historyByPair = new Map()
  const matchedAssessmentIds = new Set()
  for (const result of results) {
    const assessment = assessmentsById.get(result?.assessmentId)
    if (!assessment) continue
    if (!result?.sourceStudentKey || !result?.sourceEnrollmentKey) {
      addWarning(combinedWarnings, 'assessment result missing source reference')
      continue
    }
    const key = pairKey(result.sourceStudentKey, result.sourceEnrollmentKey)
    if (!enrollmentLookup.has(key)) {
      addWarning(combinedWarnings, 'assessment result unmatched source record')
      continue
    }
    const entry = evaluateResultEntry(result, assessment, combinedWarnings)
    const bucket = historyByPair.get(key)
    if (bucket) {
      bucket.push(entry)
    } else {
      historyByPair.set(key, [entry])
    }
    matchedAssessmentIds.add(assessment.id)
  }

  const permittedUnifiedEntries = canViewAll
    ? unifiedEntries
    : unifiedEntries.filter((entry) => entry?.createdBy === user.uid)
  const unifiedCountByPair = new Map()
  for (const entry of permittedUnifiedEntries) {
    if (!entry || !matchesDateRange(entry.progressDate, dateRange)) continue
    if (!entry.sourceStudentKey || !entry.sourceEnrollmentKey) continue
    const key = pairKey(entry.sourceStudentKey, entry.sourceEnrollmentKey)
    if (!enrollmentLookup.has(key)) continue
    unifiedCountByPair.set(key, (unifiedCountByPair.get(key) || 0) + 1)
  }

  const entriesToList = canViewAll
    ? [...enrollmentLookup.entries()]
    : [...new Set([...historyByPair.keys(), ...unifiedCountByPair.keys()])]
      .map((key) => [key, enrollmentLookup.get(key)])

  const rows = entriesToList.map(([key, { student, enrollment }]) => {
    const history = historyByPair.get(key) || []
    const summary = calculatePerformanceSummary(history, thresholds)
    const batchId = buildBatchId(enrollment.courseName, enrollment.timeslot)
    return {
      sourceStudentKey: student.sourceStudentKey,
      sourceEnrollmentKey: enrollment.sourceEnrollmentKey,
      studentId: student.studentId,
      name: student.name,
      studentStatus: student.status,
      courseName: enrollment.courseName,
      timeslot: enrollment.timeslot,
      batchId,
      courseStatus: enrollment.courseStatus,
      totalAssessments: summary.totalAssessments,
      presentAssessments: summary.presentAssessments,
      absentAssessments: summary.absentAssessments,
      progressEntriesCount: unifiedCountByPair.get(key) || 0,
      averagePercentage: summary.averagePercentage,
      latestAssessment: summary.latestAssessment,
      performanceIndicator: summary.performanceIndicator,
    }
  })

  rows.sort((left, right) => (
    String(left.name || '').localeCompare(String(right.name || ''))
    || String(left.studentId || '').localeCompare(String(right.studentId || ''))
    || String(left.courseName || '').localeCompare(String(right.courseName || ''))
    || String(left.timeslot || '').localeCompare(String(right.timeslot || ''))
  ))

  const courses = [...new Set(rows.map((row) => row.courseName).filter((value) => typeof value === 'string' && value.trim()))]
    .sort((left, right) => left.localeCompare(right))
  const batchMap = new Map()
  for (const row of rows) {
    if (!row.batchId) continue
    if (!batchMap.has(row.batchId)) {
      batchMap.set(row.batchId, {
        batchId: row.batchId,
        courseName: row.courseName,
        timeslot: row.timeslot,
      })
    }
  }
  const batches = [...batchMap.values()].sort((left, right) => (
    left.courseName.localeCompare(right.courseName) || left.timeslot.localeCompare(right.timeslot)
  ))

  const uniqueStudents = new Set(rows.map((row) => row.sourceStudentKey))
  const studentsWithAssessments = new Set(
    rows.filter((row) => row.totalAssessments > 0).map((row) => row.sourceStudentKey),
  )

  return {
    rows,
    filterOptions: { courses, batches },
    scope: {
      role: user.role,
      mode: canViewAll ? (sharedView && user.role === 'instructor' ? 'shared' : 'all') : 'owned-assessments',
    },
    summary: {
      totalStudents: uniqueStudents.size,
      totalEnrollments: rows.length,
      studentsWithAssessments: studentsWithAssessments.size,
      totalAssessments: matchedAssessmentIds.size,
    },
    dateRange: {
      from: dateRange?.from || null,
      to: dateRange?.to || null,
    },
    performanceThresholds: thresholds,
    performanceDisclaimer: PERFORMANCE_DISCLAIMER,
    statusWarnings,
    dataWarnings: combinedWarnings,
  }
}

export function buildIndividualStudentReport({
  students = [],
  sourceStudentKey,
  sourceEnrollmentKey,
  assessments = [],
  results = [],
  unifiedEntries = [],
  dateRange = { from: null, to: null },
  user,
  sharedView = false,
  statusWarnings = [],
  dataWarnings = [],
  thresholds = PERFORMANCE_THRESHOLDS,
}) {
  if (!user || !['admin', 'instructor'].includes(user.role)) {
    throw new HttpError(403, 'An active authorized Pulse profile is required.')
  }

  const canViewAll = user.role === 'admin' || sharedView
  const matched = resolveStudentEnrollment(students, sourceStudentKey, sourceEnrollmentKey)
  if (!matched) {
    throw new HttpError(404, 'The requested student or enrollment record was not found.')
  }

  const combinedWarnings = [...dataWarnings]
  const assessmentsById = new Map(
    assessments.filter((assessment) => assessment && typeof assessment.id === 'string')
      .map((assessment) => [assessment.id, assessment]),
  )

  const matchingResults = results.filter((result) => (
    result?.sourceStudentKey === sourceStudentKey
    && result?.sourceEnrollmentKey === sourceEnrollmentKey
  ))

  const authorizedPairs = []
  for (const result of matchingResults) {
    const assessment = assessmentsById.get(result?.assessmentId)
    if (!assessment) {
      addWarning(combinedWarnings, 'result referencing missing assessment')
      continue
    }
    if (!canViewAll && assessment.createdBy !== user.uid) continue
    authorizedPairs.push({ result, assessment })
  }

  const authorizedUnifiedEntries = unifiedEntries.filter((entry) => (
    entry?.sourceStudentKey === sourceStudentKey
    && entry?.sourceEnrollmentKey === sourceEnrollmentKey
    && (canViewAll || entry.createdBy === user.uid)
  ))

  if (!canViewAll && authorizedPairs.length === 0 && authorizedUnifiedEntries.length === 0) {
    throw new HttpError(403, 'You do not have permission to view this student progress report.')
  }

  const dateFilteredPairs = authorizedPairs.filter(({ assessment }) => (
    matchesDateRange(assessment.assessmentDate, dateRange)
  ))
  const dateFilteredUnified = authorizedUnifiedEntries.filter((entry) => (
    matchesDateRange(entry.progressDate, dateRange)
  ))
  const assessmentHistory = sortHistoryNewestFirst(
    dateFilteredPairs.map(({ result, assessment }) => evaluateResultEntry(result, assessment, combinedWarnings)),
  )
  const performance = calculatePerformanceSummary(assessmentHistory, thresholds)
  const learningSummary = buildWeeklyLearningSummary(dateFilteredUnified, assessmentHistory)
  const timeline = buildUnifiedTimeline({ entries: dateFilteredUnified, assessmentHistory })
  const { student, enrollment } = matched

  return {
    student: {
      sourceStudentKey: student.sourceStudentKey,
      studentId: student.studentId,
      name: student.name,
      studentStatus: student.status,
      enrollment: {
        sourceEnrollmentKey: enrollment.sourceEnrollmentKey,
        courseName: enrollment.courseName,
        timeslot: enrollment.timeslot,
        batchId: buildBatchId(enrollment.courseName, enrollment.timeslot),
        courseStatus: enrollment.courseStatus,
        classType: enrollment.classType,
        enrolledAt: enrollment.enrolledAt,
        duration: enrollment.duration,
      },
    },
    performance,
    assessmentHistory,
    learningSummary,
    timeline,
    scope: {
      role: user.role,
      mode: canViewAll ? (sharedView && user.role === 'instructor' ? 'shared' : 'all') : 'owned-assessments',
    },
    dateRange: {
      from: dateRange?.from || null,
      to: dateRange?.to || null,
    },
    performanceThresholds: thresholds,
    performanceDisclaimer: PERFORMANCE_DISCLAIMER,
    statusWarnings,
    dataWarnings: combinedWarnings,
  }
}
