import { isValidDate } from './assessment-data.mjs'
import { ASSESSMENT_TYPES } from './assessment-types.mjs'
import {
  getPerformanceIndicator,
  PERFORMANCE_DISCLAIMER,
  PERFORMANCE_THRESHOLDS,
} from './performance-config.mjs'
import { evaluateResultEntry, matchesDateRange } from './report-data.mjs'
import { isEligibleForProgressTracking } from './student-data.mjs'
import { HttpError } from './students-handler.mjs'

const ALLOWED_QUERY_PARAMS = new Set([
  'from',
  'to',
  'courseName',
  'batchId',
  'assessmentType',
  'reportingWeek',
  'instructorUid',
])
const TREND_THRESHOLD_POINTS = 5

function roundTwo(value) {
  return Number(value.toFixed(2))
}

function normalizeParam(value) {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') throw new HttpError(400, 'Query parameter values must be strings.')
  const trimmed = value.trim()
  return trimmed.length === 0 ? null : trimmed
}

function parseWeekKey(value) {
  if (!value) return null
  const parts = value.split('|')
  if (parts.length !== 2 || !isValidDate(parts[0]) || !isValidDate(parts[1]) || parts[0] > parts[1]) {
    throw new HttpError(400, 'Reporting week filter must use valid YYYY-MM-DD|YYYY-MM-DD format.')
  }
  return { weekStartDate: parts[0], weekEndDate: parts[1] }
}

export function parseAnalyticsQuery(queryStringParameters = {}, user) {
  const params = queryStringParameters || {}
  for (const key of Object.keys(params)) {
    if (!ALLOWED_QUERY_PARAMS.has(key)) {
      throw new HttpError(400, `Unsupported query parameter: ${key}.`)
    }
  }

  const from = normalizeParam(params.from)
  const to = normalizeParam(params.to)
  const courseName = normalizeParam(params.courseName)
  const batchId = normalizeParam(params.batchId)
  const assessmentType = normalizeParam(params.assessmentType)
  const reportingWeek = normalizeParam(params.reportingWeek)
  const instructorUid = normalizeParam(params.instructorUid)

  if (from && !isValidDate(from)) throw new HttpError(400, 'Enter a valid start date (YYYY-MM-DD).')
  if (to && !isValidDate(to)) throw new HttpError(400, 'Enter a valid end date (YYYY-MM-DD).')
  if (from && to && from > to) throw new HttpError(400, 'Start date cannot be after end date.')
  if (assessmentType && !ASSESSMENT_TYPES.includes(assessmentType)) {
    throw new HttpError(400, 'Select a supported assessment type filter.')
  }
  const parsedWeek = parseWeekKey(reportingWeek)

  if (instructorUid && user?.role !== 'admin' && instructorUid !== user?.uid) {
    throw new HttpError(403, 'Instructors cannot view analytics for another instructor.')
  }

  return {
    from,
    to,
    courseName,
    batchId,
    assessmentType,
    reportingWeek: parsedWeek ? `${parsedWeek.weekStartDate}|${parsedWeek.weekEndDate}` : null,
    parsedWeek,
    instructorUid,
  }
}

function meanOf(values) {
  if (values.length === 0) return null
  return roundTwo(values.reduce((sum, value) => sum + value, 0) / values.length)
}

function reportMatchesFilters(report, filters, user) {
  if (user.role === 'instructor' && report.createdBy !== user.uid) return false
  if (filters.instructorUid && report.createdBy !== filters.instructorUid) return false
  if (filters.courseName && report.courseName !== filters.courseName) return false
  if (filters.batchId && report.batchId !== filters.batchId) return false
  if (filters.parsedWeek) {
    if (report.weekStartDate !== filters.parsedWeek.weekStartDate
      || report.weekEndDate !== filters.parsedWeek.weekEndDate) return false
  }
  if (filters.from && report.weekEndDate < filters.from) return false
  if (filters.to && report.weekStartDate > filters.to) return false
  return true
}

function assessmentMatchesFilters(assessment, filters, user) {
  if (user.role === 'instructor' && assessment.createdBy !== user.uid) return false
  if (filters.instructorUid && assessment.createdBy !== filters.instructorUid) return false
  if (filters.courseName && assessment.courseName !== filters.courseName) return false
  if (filters.batchId && assessment.batchId !== filters.batchId) return false
  if (filters.assessmentType && assessment.assessmentType !== filters.assessmentType) return false
  if (!matchesDateRange(assessment.assessmentDate, { from: filters.from, to: filters.to })) return false
  if (filters.parsedWeek && !matchesDateRange(assessment.assessmentDate, {
    from: filters.parsedWeek.weekStartDate,
    to: filters.parsedWeek.weekEndDate,
  })) return false
  return true
}

export function computeStudentTrend(chronologicalPresentPercentages, threshold = TREND_THRESHOLD_POINTS) {
  if (chronologicalPresentPercentages.length < 2) return 'insufficient'
  const midpoint = Math.floor(chronologicalPresentPercentages.length / 2)
  const earlier = chronologicalPresentPercentages.slice(0, midpoint)
  const recent = chronologicalPresentPercentages.slice(midpoint)
  const delta = meanOf(recent) - meanOf(earlier)
  if (delta >= threshold) return 'improving'
  if (delta <= -threshold) return 'declining'
  return 'steady'
}

export function buildAnalyticsPayload({
  courses = [],
  batches = [],
  students = [],
  assessments = [],
  results = [],
  unifiedEntries = [],
  reports = [],
  deliveries = [],
  instructors = [],
  filters = {},
  user,
  thresholds = PERFORMANCE_THRESHOLDS,
}) {
  if (!user || !['admin', 'instructor'].includes(user.role)) {
    throw new HttpError(403, 'An active authorized Pulse profile is required.')
  }
  const isAdmin = user.role === 'admin'

  // Filter unified daily progress entries according to role & active filters.
  const filteredUnifiedEntries = unifiedEntries.filter((entry) => {
    if (!entry) return false
    if (user.role === 'instructor' && entry.createdBy !== user.uid) return false
    if (filters.instructorUid && entry.createdBy !== filters.instructorUid) return false
    if (filters.courseName && entry.courseName !== filters.courseName) return false
    if (filters.batchId && entry.batchId !== filters.batchId) return false
    if (!matchesDateRange(entry.progressDate, { from: filters.from, to: filters.to })) return false
    if (filters.parsedWeek && !matchesDateRange(entry.progressDate, {
      from: filters.parsedWeek.weekStartDate,
      to: filters.parsedWeek.weekEndDate,
    })) return false
    return true
  })

  const dailyAttendance = { present: 0, absent: 0, late: 0 }
  let learningActivitiesLogged = 0
  let homeworkLogged = 0
  let participationLogged = 0
  const dailyTrendMap = new Map()
  for (const entry of filteredUnifiedEntries) {
    if (entry.attendanceStatus === 'absent') dailyAttendance.absent += 1
    else if (entry.attendanceStatus === 'late') dailyAttendance.late += 1
    else dailyAttendance.present += 1
    if (entry.learningActivity) learningActivitiesLogged += 1
    if (entry.homeworkDetails) homeworkLogged += 1
    if (entry.participationDetails) participationLogged += 1
    if (entry.progressDate) {
      const bucket = dailyTrendMap.get(entry.progressDate) || {
        date: entry.progressDate,
        entries: 0,
        present: 0,
        absent: 0,
        late: 0,
      }
      bucket.entries += 1
      if (entry.attendanceStatus === 'absent') bucket.absent += 1
      else if (entry.attendanceStatus === 'late') bucket.late += 1
      else bucket.present += 1
      dailyTrendMap.set(entry.progressDate, bucket)
    }
  }
  const progressAnalytics = {
    totalDailyEntries: filteredUnifiedEntries.length,
    learningActivitiesLogged,
    homeworkLogged,
    participationLogged,
    attendance: dailyAttendance,
    byDate: [...dailyTrendMap.values()].sort((left, right) => left.date.localeCompare(right.date)),
  }

  // Filter source assessments/reports/deliveries according to role & active filters.
  const filteredAssessments = assessments.filter((assessment) => assessmentMatchesFilters(assessment, filters, user))
  const assessmentById = new Map(filteredAssessments.map((assessment) => [assessment.id, assessment]))
  const filteredReports = reports.filter((report) => reportMatchesFilters(report, filters, user))
  const reportById = new Map(filteredReports.map((report) => [report.reportId, report]))

  const deliveriesByReportId = new Map()
  for (const delivery of deliveries) {
    if (user.role === 'instructor' && delivery.createdBy !== user.uid) continue
    if (!reportById.has(delivery.reportId)) continue
    deliveriesByReportId.set(delivery.reportId, delivery)
  }

  // Evaluate matched assessment results once for all downstream breakdowns.
  const evaluatedResults = []
  for (const result of results) {
    const assessment = assessmentById.get(result.assessmentId)
    if (!assessment) continue
    const evaluated = evaluateResultEntry(result, assessment)
    evaluatedResults.push({
      ...evaluated,
      sourceStudentKey: result.sourceStudentKey,
      sourceEnrollmentKey: result.sourceEnrollmentKey,
      studentId: result.studentId || null,
      courseName: assessment.courseName,
      timeslot: assessment.timeslot,
      batchId: assessment.batchId,
      createdBy: assessment.createdBy,
    })
  }

  // Distinct active student counts vs active enrollment counts.
  const studentsByKey = new Map(students.map((student) => [student.sourceStudentKey, student]))
  let scopedStudents = students
  if (!isAdmin) {
    const assessedKeys = new Set([
      ...evaluatedResults.map((entry) => entry.sourceStudentKey),
      ...filteredReports.map((report) => report.sourceStudentKey),
    ])
    scopedStudents = students.filter((student) => assessedKeys.has(student.sourceStudentKey))
  }

  const activeStudents = scopedStudents.filter((student) => student.status?.toLowerCase() === 'active').length
  let activeEnrollments = 0
  const courseStudentCounts = new Map()
  const batchStudentCounts = new Map()
  for (const student of scopedStudents) {
    for (const enrollment of student.enrollments || []) {
      const eligible = isEligibleForProgressTracking(student, enrollment)
      if (!eligible) continue
      if (filters.courseName && enrollment.courseName !== filters.courseName) continue
      const batchId = enrollment.courseName && enrollment.timeslot
        ? JSON.stringify([enrollment.courseName, enrollment.timeslot])
        : null
      if (filters.batchId && batchId !== filters.batchId) continue
      activeEnrollments += 1

      if (enrollment.courseName) {
        const cSet = courseStudentCounts.get(enrollment.courseName) || new Set()
        cSet.add(student.sourceStudentKey)
        courseStudentCounts.set(enrollment.courseName, cSet)
      }
      if (batchId) {
        const bSet = batchStudentCounts.get(batchId) || new Set()
        bSet.add(student.sourceStudentKey)
        batchStudentCounts.set(batchId, bSet)
      }
    }
  }

  // Report & WhatsApp summary counts.
  const draftReports = filteredReports.filter((report) => report.status === 'draft').length
  const generatedReports = filteredReports.filter((report) => report.status === 'generated').length
  const approvedOnlyReports = filteredReports.filter((report) => report.status === 'approved').length
  const sentReports = filteredReports.filter((report) => report.status === 'sent').length
  const approvedAndSentReports = filteredReports.filter((report) => ['approved', 'sent'].includes(report.status))

  let waPending = 0
  let waPdfGenerated = 0
  let waOpened = 0
  let waManuallyConfirmed = 0
  let waFailed = 0
  for (const report of approvedAndSentReports) {
    const delivery = deliveriesByReportId.get(report.reportId)
    const status = delivery?.status || 'pending'
    if (status === 'pdf_generated') waPdfGenerated += 1
    else if (status === 'whatsapp_opened') waOpened += 1
    else if (status === 'manually_confirmed') waManuallyConfirmed += 1
    else if (status === 'failed') waFailed += 1
    else waPending += 1
  }
  const pendingWhatsAppConfirmations = waPending + waPdfGenerated + waOpened + waFailed
  const manualConfirmationRate = approvedAndSentReports.length > 0
    ? roundTwo((waManuallyConfirmed / approvedAndSentReports.length) * 100)
    : null

  // Course performance analytics.
  const courseStats = new Map()
  const ensureCourse = (name) => {
    if (!courseStats.has(name)) {
      courseStats.set(name, {
        courseName: name,
        activeStudents: courseStudentCounts.get(name)?.size || 0,
        assessmentCount: 0,
        presentResults: 0,
        absentResults: 0,
        percentages: [],
      })
    }
    return courseStats.get(name)
  }
  for (const course of courses) {
    if (!course?.name) continue
    if (filters.courseName && course.name !== filters.courseName) continue
    if (!isAdmin && !courseStudentCounts.has(course.name)
      && !filteredAssessments.some((assessment) => assessment.courseName === course.name)) continue
    ensureCourse(course.name)
  }
  for (const assessment of filteredAssessments) {
    if (!assessment.courseName) continue
    ensureCourse(assessment.courseName).assessmentCount += 1
  }
  for (const entry of evaluatedResults) {
    if (!entry.courseName) continue
    const stats = ensureCourse(entry.courseName)
    if (entry.resultStatus === 'present') {
      stats.presentResults += 1
      if (entry.valid && typeof entry.percentage === 'number') stats.percentages.push(entry.percentage)
    } else if (entry.resultStatus === 'absent') {
      stats.absentResults += 1
    }
  }
  const coursePerformance = [...courseStats.values()]
    .map((stats) => ({
      courseName: stats.courseName,
      activeStudents: stats.activeStudents,
      assessmentCount: stats.assessmentCount,
      presentResults: stats.presentResults,
      absentResults: stats.absentResults,
      averagePercentage: meanOf(stats.percentages),
      indicator: getPerformanceIndicator(meanOf(stats.percentages), thresholds),
    }))
    .sort((left, right) => left.courseName.localeCompare(right.courseName))

  // Batch performance analytics.
  const batchStats = new Map()
  const ensureBatch = (batchId, courseName, timeslot) => {
    if (!batchStats.has(batchId)) {
      batchStats.set(batchId, {
        batchId,
        courseName,
        timeslot,
        activeStudents: batchStudentCounts.get(batchId)?.size || 0,
        assessmentCount: 0,
        expectedResults: 0,
        recordedResults: 0,
        presentResults: 0,
        absentResults: 0,
        percentages: [],
      })
    }
    return batchStats.get(batchId)
  }
  for (const batch of batches) {
    const id = JSON.stringify([batch.courseName, batch.timeslot])
    if (filters.courseName && batch.courseName !== filters.courseName) continue
    if (filters.batchId && id !== filters.batchId) continue
    if (!isAdmin && !batchStudentCounts.has(id)
      && !filteredAssessments.some((assessment) => assessment.batchId === id)) continue
    ensureBatch(id, batch.courseName, batch.timeslot)
  }
  for (const assessment of filteredAssessments) {
    if (!assessment.batchId) continue
    const stats = ensureBatch(assessment.batchId, assessment.courseName, assessment.timeslot)
    stats.assessmentCount += 1
    if (typeof assessment.resultCount === 'number' && Number.isFinite(assessment.resultCount)) {
      stats.expectedResults += assessment.resultCount
    }
  }
  for (const entry of evaluatedResults) {
    if (!entry.batchId) continue
    const stats = ensureBatch(entry.batchId, entry.courseName, entry.timeslot)
    stats.recordedResults += 1
    if (entry.resultStatus === 'present') {
      stats.presentResults += 1
      if (entry.valid && typeof entry.percentage === 'number') stats.percentages.push(entry.percentage)
    } else if (entry.resultStatus === 'absent') {
      stats.absentResults += 1
    }
  }
  const batchPerformance = [...batchStats.values()]
    .map((stats) => ({
      batchId: stats.batchId,
      courseName: stats.courseName,
      timeslot: stats.timeslot,
      activeStudents: stats.activeStudents,
      assessmentCount: stats.assessmentCount,
      presentResults: stats.presentResults,
      absentResults: stats.absentResults,
      completionRate: stats.expectedResults > 0
        ? roundTwo((stats.recordedResults / stats.expectedResults) * 100)
        : null,
      averagePercentage: meanOf(stats.percentages),
      indicator: getPerformanceIndicator(meanOf(stats.percentages), thresholds),
    }))
    .sort((left, right) => (
      String(left.courseName || '').localeCompare(String(right.courseName || ''))
      || String(left.timeslot || '').localeCompare(String(right.timeslot || ''))
    ))

  // Assessment analytics: by type, over time, attendance & marks totals.
  const typeMap = new Map()
  const timelineMap = new Map()
  for (const assessment of filteredAssessments) {
    const type = assessment.assessmentType || 'Other'
    const tStats = typeMap.get(type) || { type, assessmentCount: 0, presentCount: 0, absentCount: 0, percentages: [] }
    tStats.assessmentCount += 1
    typeMap.set(type, tStats)

    if (assessment.assessmentDate) {
      const dStats = timelineMap.get(assessment.assessmentDate) || {
        date: assessment.assessmentDate,
        assessmentCount: 0,
        presentCount: 0,
        absentCount: 0,
        percentages: [],
      }
      dStats.assessmentCount += 1
      timelineMap.set(assessment.assessmentDate, dStats)
    }
  }

  let totalPresent = 0
  let totalAbsent = 0
  let totalInvalid = 0
  const allValidPercentages = []
  const allValidMarks = []
  let totalMarksObtained = 0
  let totalPossibleMarks = 0

  for (const entry of evaluatedResults) {
    if (!entry.valid) totalInvalid += 1
    const tStats = typeMap.get(entry.assessmentType || 'Other')
    const dStats = entry.assessmentDate ? timelineMap.get(entry.assessmentDate) : null

    if (entry.resultStatus === 'present') {
      totalPresent += 1
      if (tStats) tStats.presentCount += 1
      if (dStats) dStats.presentCount += 1
      if (entry.valid && typeof entry.percentage === 'number') {
        allValidPercentages.push(entry.percentage)
        allValidMarks.push(entry.obtainedMarks)
        totalMarksObtained += entry.obtainedMarks
        totalPossibleMarks += entry.totalMarks
        if (tStats) tStats.percentages.push(entry.percentage)
        if (dStats) dStats.percentages.push(entry.percentage)
      }
    } else if (entry.resultStatus === 'absent') {
      totalAbsent += 1
      if (tStats) tStats.absentCount += 1
      if (dStats) dStats.absentCount += 1
    }
  }

  const assessmentAnalytics = {
    totalAssessments: filteredAssessments.length,
    presentCount: totalPresent,
    absentCount: totalAbsent,
    invalidCount: totalInvalid,
    averagePercentage: meanOf(allValidPercentages),
    averageMarks: meanOf(allValidMarks),
    totalMarksObtained: allValidPercentages.length > 0 ? roundTwo(totalMarksObtained) : null,
    totalPossibleMarks: allValidPercentages.length > 0 ? roundTwo(totalPossibleMarks) : null,
    byType: [...typeMap.values()]
      .map((stats) => ({
        type: stats.type,
        assessmentCount: stats.assessmentCount,
        presentCount: stats.presentCount,
        absentCount: stats.absentCount,
        averagePercentage: meanOf(stats.percentages),
      }))
      .sort((left, right) => right.assessmentCount - left.assessmentCount || left.type.localeCompare(right.type)),
    overTime: [...timelineMap.values()]
      .map((stats) => ({
        date: stats.date,
        assessmentCount: stats.assessmentCount,
        presentCount: stats.presentCount,
        absentCount: stats.absentCount,
        averagePercentage: meanOf(stats.percentages),
      }))
      .sort((left, right) => left.date.localeCompare(right.date)),
  }

  // Student performance distribution & trends.
  const studentPerfMap = new Map()
  for (const entry of evaluatedResults) {
    if (!entry.valid || entry.resultStatus !== 'present' || typeof entry.percentage !== 'number') continue
    const bucket = studentPerfMap.get(entry.sourceStudentKey) || []
    bucket.push(entry)
    studentPerfMap.set(entry.sourceStudentKey, bucket)
  }

  const distribution = {
    excellent: 0,
    good: 0,
    satisfactory: 0,
    'needs-improvement': 0,
    'no-data': 0,
  }
  const trends = {
    improving: 0,
    steady: 0,
    declining: 0,
    insufficient: 0,
  }
  const studentSummaries = []

  for (const [studentKey, entries] of studentPerfMap.entries()) {
    const sorted = [...entries].sort((left, right) => (
      String(left.assessmentDate || '').localeCompare(String(right.assessmentDate || ''))
      || String(left.createdAt || '').localeCompare(String(right.createdAt || ''))
    ))
    const percentages = sorted.map((item) => item.percentage)
    const average = meanOf(percentages)
    const indicator = getPerformanceIndicator(average, thresholds)
    distribution[indicator.key] = (distribution[indicator.key] || 0) + 1
    const trend = computeStudentTrend(percentages)
    trends[trend] += 1

    const liveStudent = studentsByKey.get(studentKey)
    studentSummaries.push({
      sourceStudentKey: studentKey,
      studentName: liveStudent?.name || sorted[0]?.studentId || 'Student',
      studentId: liveStudent?.studentId || sorted[0]?.studentId || '—',
      assessmentCount: sorted.length,
      averagePercentage: average,
      indicator,
      trend,
    })
  }

  const assessedKeys = new Set(studentPerfMap.keys())
  distribution['no-data'] = scopedStudents.filter((student) => (
    student.status?.toLowerCase() === 'active' && !assessedKeys.has(student.sourceStudentKey)
  )).length

  const strongPerformers = [...studentSummaries]
    .filter((item) => item.indicator.key === 'excellent' || item.indicator.key === 'good')
    .sort((left, right) => right.averagePercentage - left.averagePercentage)
    .slice(0, 8)
  const needsImprovement = [...studentSummaries]
    .filter((item) => item.indicator.key === 'needs-improvement')
    .sort((left, right) => left.averagePercentage - right.averagePercentage)
    .slice(0, 8)

  // Weekly reporting analytics grouped by week.
  const weekMap = new Map()
  for (const report of filteredReports) {
    const key = `${report.weekStartDate}|${report.weekEndDate}`
    const bucket = weekMap.get(key) || {
      weekStartDate: report.weekStartDate,
      weekEndDate: report.weekEndDate,
      total: 0,
      draft: 0,
      generated: 0,
      approved: 0,
      sent: 0,
    }
    bucket.total += 1
    if (['draft', 'generated', 'approved', 'sent'].includes(report.status)) {
      bucket[report.status] += 1
    }
    weekMap.set(key, bucket)
  }
  const weeklyReportingAnalytics = {
    totalReports: filteredReports.length,
    draftReports,
    generatedReports,
    approvedReports: approvedOnlyReports + sentReports,
    approvedAwaitingSend: approvedOnlyReports,
    sentReports,
    awaitingWhatsApp: pendingWhatsAppConfirmations,
    byWeek: [...weekMap.values()].sort((left, right) => right.weekStartDate.localeCompare(left.weekStartDate)),
  }

  // Admin-only instructor analytics (never exposes emails, contacts, or credentials).
  let instructorAnalytics = null
  if (isAdmin) {
    const instructorStats = new Map()
    const ensureInstructor = (uid) => {
      if (!instructorStats.has(uid)) {
        const profile = instructors.find((item) => item.uid === uid)
        instructorStats.set(uid, {
          uid,
          name: profile?.name || 'Unknown user',
          role: profile?.role || 'instructor',
          assessmentsCreated: 0,
          studentsAssessed: new Set(),
          reportsGenerated: 0,
          reportsApproved: 0,
          manuallyConfirmed: 0,
        })
      }
      return instructorStats.get(uid)
    }

    for (const profile of instructors) {
      if (filters.instructorUid && profile.uid !== filters.instructorUid) continue
      ensureInstructor(profile.uid)
    }
    for (const assessment of filteredAssessments) {
      if (!assessment.createdBy) continue
      ensureInstructor(assessment.createdBy).assessmentsCreated += 1
    }
    for (const entry of evaluatedResults) {
      if (!entry.createdBy) continue
      ensureInstructor(entry.createdBy).studentsAssessed.add(entry.sourceStudentKey)
    }
    for (const report of filteredReports) {
      if (!report.createdBy) continue
      const stats = ensureInstructor(report.createdBy)
      stats.reportsGenerated += 1
      if (['approved', 'sent'].includes(report.status)) stats.reportsApproved += 1
      if (deliveriesByReportId.get(report.reportId)?.status === 'manually_confirmed') {
        stats.manuallyConfirmed += 1
      }
    }

    instructorAnalytics = [...instructorStats.values()]
      .map((stats) => ({
        uid: stats.uid,
        name: stats.name,
        role: stats.role,
        assessmentsCreated: stats.assessmentsCreated,
        studentsAssessed: stats.studentsAssessed.size,
        reportsGenerated: stats.reportsGenerated,
        reportsApproved: stats.reportsApproved,
        manuallyConfirmed: stats.manuallyConfirmed,
      }))
      .sort((left, right) => right.assessmentsCreated - left.assessmentsCreated || left.name.localeCompare(right.name))
  }

  // Real recent activity (zero demo items).
  const activityItems = [
    ...filteredAssessments.map((assessment) => ({
      id: `a-${assessment.id}`,
      kind: 'assessment',
      title: assessment.title || 'Assessment saved',
      detail: `${assessment.courseName || 'Course'} · ${assessment.timeslot || 'Batch'}`,
      timestamp: assessment.createdAt || assessment.assessmentDate || '',
    })),
    ...filteredReports.map((report) => ({
      id: `r-${report.reportId}`,
      kind: 'report',
      title: `Weekly report (${report.status})`,
      detail: `${report.studentName || 'Student'} · ${report.weekStartDate} → ${report.weekEndDate}`,
      timestamp: report.updatedAt || report.createdAt || '',
    })),
    ...[...deliveriesByReportId.values()]
      .filter((delivery) => delivery.status === 'manually_confirmed' || delivery.status === 'failed')
      .map((delivery) => ({
        id: `d-${delivery.deliveryId}`,
        kind: delivery.status === 'manually_confirmed' ? 'confirmed' : 'failed',
        title: delivery.status === 'manually_confirmed'
          ? 'WhatsApp manually confirmed'
          : 'WhatsApp delivery failed',
        detail: `${delivery.studentName || 'Student'} · ${delivery.weekStartDate}`,
        timestamp: delivery.updatedAt || delivery.manuallyConfirmedAt || '',
      })),
  ]
    .sort((left, right) => String(right.timestamp || '').localeCompare(String(left.timestamp || '')))
    .slice(0, 8)

  // Filter options scoped strictly to caller visibility.
  const allVisibleWeeks = [...new Set(
    reports
      .filter((report) => isAdmin || report.createdBy === user.uid)
      .map((report) => `${report.weekStartDate}|${report.weekEndDate}`),
  )]
    .sort((left, right) => right.localeCompare(left))
    .map((key) => {
      const [weekStartDate, weekEndDate] = key.split('|')
      return { weekStartDate, weekEndDate }
    })

  const visibleCourses = [...new Set(courses.map((course) => course.name).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right))
  const visibleBatches = batches
    .map((batch) => ({
      batchId: JSON.stringify([batch.courseName, batch.timeslot]),
      courseName: batch.courseName,
      timeslot: batch.timeslot,
    }))
    .sort((left, right) => left.courseName.localeCompare(right.courseName) || left.timeslot.localeCompare(right.timeslot))

  return {
    scope: {
      role: user.role,
      mode: isAdmin ? 'institute-wide' : 'instructor-scoped',
    },
    overview: {
      activeStudents,
      activeEnrollments,
      totalCourses: isAdmin ? courses.length : coursePerformance.length,
      totalBatches: isAdmin ? batches.length : batchPerformance.length,
      totalAssessments: filteredAssessments.length,
      totalDailyEntries: filteredUnifiedEntries.length,
      totalWeeklyReports: filteredReports.length,
      approvedReports: approvedOnlyReports + sentReports,
      pendingWhatsAppConfirmations,
      manuallyConfirmedReports: waManuallyConfirmed,
      failedDeliveries: waFailed,
    },
    coursePerformance,
    batchPerformance,
    assessmentAnalytics,
    progressAnalytics,
    studentPerformance: {
      distribution,
      trends,
      trendThresholdPoints: TREND_THRESHOLD_POINTS,
      strongPerformers,
      needsImprovement,
    },
    weeklyReportingAnalytics,
    whatsAppAnalytics: {
      totalEligible: approvedAndSentReports.length,
      pending: waPending,
      pdfGenerated: waPdfGenerated,
      whatsappOpened: waOpened,
      manuallyConfirmed: waManuallyConfirmed,
      failed: waFailed,
      manualConfirmationRate,
    },
    instructorAnalytics,
    recentActivity: activityItems,
    filterOptions: {
      courses: visibleCourses,
      batches: visibleBatches,
      assessmentTypes: [...ASSESSMENT_TYPES],
      weeks: allVisibleWeeks,
      instructors: isAdmin ? instructors.map((item) => ({ uid: item.uid, name: item.name })) : [],
    },
    performanceThresholds: thresholds,
    performanceDisclaimer: PERFORMANCE_DISCLAIMER,
  }
}
