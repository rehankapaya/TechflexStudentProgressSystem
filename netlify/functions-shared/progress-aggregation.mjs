/**
 * Shared aggregation helpers that safely combine unified `student_progress_entries`
 * with legacy Phase 2.3 `assessments` / `assessment_results` without double-counting.
 */

export function extractAssessmentsFromUnifiedEntries(entries = []) {
  const assessments = []
  const results = []
  const linkedLegacyIds = new Set()

  for (const entry of entries) {
    if (entry.legacyAssessmentId) {
      linkedLegacyIds.add(entry.legacyAssessmentId)
    }
    const details = entry.assessmentDetails
    if (!details || typeof details !== 'object') continue

    const syntheticAssessmentId = `unified_${entry.progressEntryId}`
    assessments.push({
      id: syntheticAssessmentId,
      title: details.title || 'Assessment',
      sourceCourseKey: entry.sourceCourseKey || null,
      courseName: entry.courseName || null,
      batchId: entry.batchId || null,
      timeslot: entry.timeslot || null,
      assessmentDate: entry.progressDate,
      assessmentType: details.assessmentType || 'Quiz',
      totalMarks: details.totalMarks,
      description: entry.learningActivity?.topic || '',
      createdBy: entry.createdBy,
      createdAt: entry.createdAt || entry.progressDate || null,
      resultCount: 1,
      source: 'unified',
      progressEntryId: entry.progressEntryId,
    })

    results.push({
      id: `unified_res_${entry.progressEntryId}`,
      assessmentId: syntheticAssessmentId,
      sourceStudentKey: entry.sourceStudentKey,
      sourceEnrollmentKey: entry.sourceEnrollmentKey,
      studentId: entry.studentIdSnapshot || null,
      obtainedMarks: details.resultStatus === 'absent' ? null : details.obtainedMarks,
      percentage: details.resultStatus === 'absent' ? null : details.percentage,
      resultStatus: details.resultStatus === 'absent' ? 'absent' : 'present',
      remarks: details.remarks || '',
      source: 'unified',
    })
  }

  return { assessments, results, linkedLegacyIds }
}

/**
 * Merges legacy Phase 2.3 assessments/results with unified progress entry assessments,
 * skipping any legacy assessment explicitly linked from a unified entry to prevent
 * double-counting.
 */
export function mergeAssessmentsAndResults({
  legacyAssessments = [],
  legacyResults = [],
  unifiedEntries = [],
}) {
  const extracted = extractAssessmentsFromUnifiedEntries(unifiedEntries)
  const filteredLegacyAssessments = legacyAssessments
    .filter((assessment) => assessment && !extracted.linkedLegacyIds.has(assessment.id))
    .map((assessment) => ({ ...assessment, source: assessment.source || 'legacy' }))
  const allowedLegacyIds = new Set(filteredLegacyAssessments.map((assessment) => assessment.id))
  const filteredLegacyResults = legacyResults
    .filter((result) => result && allowedLegacyIds.has(result.assessmentId))
    .map((result) => ({ ...result, source: result.source || 'legacy' }))

  return {
    assessments: [...filteredLegacyAssessments, ...extracted.assessments],
    results: [...filteredLegacyResults, ...extracted.results],
  }
}

/**
 * Builds an automatic weekly learning & attendance summary from unified daily
 * progress entries. Qualitative observations are never treated as academic marks.
 */
export function buildWeeklyLearningSummary(entries = [], assessmentHistory = []) {
  const sorted = [...entries].sort((left, right) => (
    String(left.progressDate || '').localeCompare(String(right.progressDate || ''))
    || String(left.createdAt || '').localeCompare(String(right.createdAt || ''))
  ))

  const attendanceSummary = { present: 0, absent: 0, late: 0 }
  const topicsCovered = []
  const homeworkSummary = {
    total: 0,
    completed: 0,
    partiallyCompleted: 0,
    notCompleted: 0,
    notAssigned: 0,
    items: [],
  }
  const participationSummary = {
    total: 0,
    excellent: 0,
    good: 0,
    average: 0,
    needsImprovement: 0,
    items: [],
  }
  const strengths = []
  const areasForImprovement = []
  const seenStrengths = new Set()
  const seenAreas = new Set()
  const addUnique = (list, set, text) => {
    if (!text || set.has(text)) return
    set.add(text)
    list.push(text)
  }

  for (const entry of sorted) {
    if (entry.attendanceStatus === 'absent') attendanceSummary.absent += 1
    else if (entry.attendanceStatus === 'late') attendanceSummary.late += 1
    else attendanceSummary.present += 1

    if (entry.learningActivity) {
      topicsCovered.push({
        date: entry.progressDate,
        topic: entry.learningActivity.topic,
        description: entry.learningActivity.description || '',
        objectives: entry.learningActivity.objectives || '',
        understanding: entry.learningActivity.understanding,
        remarks: entry.learningActivity.remarks || '',
      })
      if (entry.learningActivity.understanding === 'Excellent') {
        addUnique(strengths, seenStrengths, `Strong understanding of "${entry.learningActivity.topic}"`)
      } else if (entry.learningActivity.understanding === 'Needs Support') {
        addUnique(areasForImprovement, seenAreas, `Additional support recommended on "${entry.learningActivity.topic}"`)
      }
    }

    if (entry.homeworkDetails) {
      homeworkSummary.total += 1
      const status = entry.homeworkDetails.completionStatus
      if (status === 'Completed') homeworkSummary.completed += 1
      else if (status === 'Partially Completed') homeworkSummary.partiallyCompleted += 1
      else if (status === 'Not Completed') {
        homeworkSummary.notCompleted += 1
        addUnique(areasForImprovement, seenAreas, `Follow up on homework: ${entry.homeworkDetails.description || 'pending task'}`)
      } else {
        homeworkSummary.notAssigned += 1
      }
      homeworkSummary.items.push({
        date: entry.progressDate,
        description: entry.homeworkDetails.description || '',
        completionStatus: status,
        remarks: entry.homeworkDetails.remarks || '',
      })
    }

    if (entry.participationDetails) {
      participationSummary.total += 1
      const level = entry.participationDetails.level
      if (level === 'Excellent') {
        participationSummary.excellent += 1
        addUnique(strengths, seenStrengths, 'Excellent classroom participation and engagement')
      } else if (level === 'Good') {
        participationSummary.good += 1
      } else if (level === 'Average') {
        participationSummary.average += 1
      } else if (level === 'Needs Improvement') {
        participationSummary.needsImprovement += 1
        addUnique(areasForImprovement, seenAreas, 'Needs more active classroom participation')
      }
      participationSummary.items.push({
        date: entry.progressDate,
        level,
        engagementNotes: entry.participationDetails.engagementNotes || '',
        remarks: entry.participationDetails.remarks || '',
      })
    }
  }

  for (const item of assessmentHistory) {
    if (item.valid && item.resultStatus === 'present' && typeof item.percentage === 'number') {
      if (item.percentage >= 85) {
        addUnique(strengths, seenStrengths, `High score on ${item.title} (${item.percentage.toFixed(2)}%)`)
      } else if (item.percentage < 50) {
        addUnique(areasForImprovement, seenAreas, `Review concepts from ${item.title} (${item.percentage.toFixed(2)}%)`)
      }
    }
  }

  if (homeworkSummary.total > 0 && homeworkSummary.completed === homeworkSummary.total) {
    addUnique(strengths, seenStrengths, 'Completed all assigned homework this week')
  }

  return {
    classesRecorded: sorted.length,
    attendanceSummary,
    topicsCovered,
    homeworkSummary,
    participationSummary,
    strengths: strengths.slice(0, 6),
    areasForImprovement: areasForImprovement.slice(0, 6),
  }
}

/**
 * Builds a unified chronological timeline combining daily progress entries and
 * legacy assessment records (newest first).
 */
export function buildUnifiedTimeline({ entries = [], assessmentHistory = [] }) {
  const items = []
  const unifiedAssessmentIds = new Set(
    entries
      .filter((entry) => entry.assessmentDetails)
      .map((entry) => `unified_${entry.progressEntryId}`),
  )

  for (const entry of entries) {
    items.push({
      id: entry.progressEntryId,
      date: entry.progressDate,
      createdAt: entry.createdAt || entry.progressDate || '',
      source: 'unified',
      attendanceStatus: entry.attendanceStatus,
      activityTypes: entry.activityTypes || [],
      learningActivity: entry.learningActivity || null,
      assessmentDetails: entry.assessmentDetails || null,
      homeworkDetails: entry.homeworkDetails || null,
      participationDetails: entry.participationDetails || null,
      teacherRemarks: entry.teacherRemarks || '',
    })
  }

  for (const row of assessmentHistory) {
    if (unifiedAssessmentIds.has(row.assessmentId)) continue
    items.push({
      id: row.resultId || row.assessmentId,
      date: row.assessmentDate,
      createdAt: row.createdAt || row.assessmentDate || '',
      source: 'legacy',
      attendanceStatus: row.resultStatus === 'absent' ? 'absent' : 'present',
      activityTypes: ['assessment'],
      learningActivity: null,
      assessmentDetails: {
        title: row.title,
        assessmentType: row.assessmentType,
        totalMarks: row.totalMarks,
        obtainedMarks: row.obtainedMarks,
        percentage: row.percentage,
        resultStatus: row.resultStatus,
        remarks: row.remarks || '',
      },
      homeworkDetails: null,
      participationDetails: null,
      teacherRemarks: row.remarks || '',
    })
  }

  return items.sort((left, right) => (
    String(right.date || '').localeCompare(String(left.date || ''))
    || String(right.createdAt || '').localeCompare(String(left.createdAt || ''))
  ))
}
