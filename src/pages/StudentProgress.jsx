import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  ClipboardCheck,
  Edit3,
  History,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/common/PageHeader'
import Loading from '../components/common/Loading'
import { ASSESSMENT_TYPES } from '../../netlify/functions-shared/assessment-types.mjs'
import {
  ACTIVITY_TYPE_META,
  ACTIVITY_TYPES,
  ATTENDANCE_STATUSES,
  HOMEWORK_STATUSES,
  PARTICIPATION_LEVELS,
  UNDERSTANDING_LEVELS,
} from '../../netlify/functions-shared/student-progress-config.mjs'
import { fetchCoursesAndBatches } from '../services/catalogService'
import {
  deleteStudentProgressEntry,
  fetchStudentProgressEntries,
  saveStudentProgressEntries,
  updateStudentProgressEntry,
} from '../services/studentProgressService'
import {
  buildActiveStudentDirectory,
  filterActiveStudentDirectory,
  getDirectoryCourseOptions,
} from '../utils/activeStudentDirectory'

const ACTIVITY_ICONS = {
  learning_activity: BookOpen,
  assessment: ClipboardCheck,
  homework: Sparkles,
  participation: MessageSquare,
}

function emptyLearning() {
  return { topic: '', description: '', objectives: '', understanding: 'Good', remarks: '' }
}

function emptyAssessment() {
  return { title: '', assessmentType: ASSESSMENT_TYPES[0], totalMarks: '', obtainedMarks: '', resultStatus: 'present', remarks: '' }
}

function emptyHomework() {
  return { description: '', completionStatus: 'Completed', remarks: '' }
}

function emptyParticipation() {
  return { level: 'Good', engagementNotes: '', remarks: '' }
}

export default function StudentProgress() {
  const { user } = useAuth()
  const [catalog, setCatalog] = useState({ courses: [], batches: [] })
  const [savedEntries, setSavedEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState('')
  const [error, setError] = useState('')
  const [refreshTick, setRefreshTick] = useState(0)

  const [mode, setMode] = useState('individual') // 'individual' | 'course'

  // Simplified Individual Student Entry directory filters (preserved across saves!)
  const [directoryCourseFilter, setDirectoryCourseFilter] = useState('')
  const [directorySearch, setDirectorySearch] = useState('')
  const [activeIndividualTarget, setActiveIndividualTarget] = useState(null)

  // Shared entry date & dynamic activity state
  const [progressDate, setProgressDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [editingEntryId, setEditingEntryId] = useState('')
  const [attendanceStatus, setAttendanceStatus] = useState('present')
  const [activityTypes, setActivityTypes] = useState(['learning_activity'])
  const [learning, setLearning] = useState(emptyLearning)
  const [assessment, setAssessment] = useState(emptyAssessment)
  const [homework, setHomework] = useState(emptyHomework)
  const [participation, setParticipation] = useState(emptyParticipation)
  const [teacherRemarks, setTeacherRemarks] = useState('')
  const [formError, setFormError] = useState('')

  // Course entry workflow (common activity across all active students in a course)
  const [sourceCourseKey, setSourceCourseKey] = useState('')
  const [selectedBatchPairs, setSelectedBatchPairs] = useState([])
  const [batchStudentInputs, setBatchStudentInputs] = useState({})
  const [allowBatchUpdate, setAllowBatchUpdate] = useState(false)

  // History filter
  const [historySearch, setHistorySearch] = useState('')

  const reload = useCallback(() => {
    setRefreshTick((tick) => tick + 1)
  }, [])

  const refreshSavedEntries = useCallback(async () => {
    try {
      const res = await fetchStudentProgressEntries()
      setSavedEntries(res.entries)
    } catch {
      toast.error('Progress saved, but history could not refresh. Use Refresh to retry.')
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve()
      .then(() => {
        if (!active) return null
        setLoading(true)
        setError('')
        return Promise.all([fetchCoursesAndBatches(), fetchStudentProgressEntries()])
      })
      .then((res) => {
        if (!active || !res) return
        setCatalog(res[0])
        setSavedEntries(res[1].entries)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to load student progress workspace.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [refreshTick])

  // Active students directory for Individual Student Entry (all active enrollments by default).
  const activeDirectoryRows = useMemo(() => buildActiveStudentDirectory(catalog), [catalog])
  const directoryCourseOptions = useMemo(
    () => getDirectoryCourseOptions(catalog, activeDirectoryRows),
    [catalog, activeDirectoryRows],
  )
  const filteredDirectoryRows = useMemo(
    () => filterActiveStudentDirectory(activeDirectoryRows, {
      course: directoryCourseFilter,
      search: directorySearch,
    }),
    [activeDirectoryRows, directoryCourseFilter, directorySearch],
  )
  const uniqueActiveStudentCount = useMemo(
    () => new Set(activeDirectoryRows.map((row) => row.sourceStudentKey)).size,
    [activeDirectoryRows],
  )

  // Course Entry selector (all active students enrolled in the chosen course across all timeslots).
  const courses = useMemo(() => (catalog.courses || []).filter((course) => course.enrollmentCount !== null), [catalog.courses])
  const selectedCourse = courses.find((course) => course.sourceCourseKey === sourceCourseKey)
  const eligibleCourseStudents = useMemo(() => (
    selectedCourse
      ? activeDirectoryRows.filter((row) => row.courseName === selectedCourse.name)
      : []
  ), [activeDirectoryRows, selectedCourse])

  const existingIndividualEntry = useMemo(() => {
    if (!activeIndividualTarget || !progressDate) return null
    return savedEntries.find((entry) => (
      entry.sourceStudentKey === activeIndividualTarget.sourceStudentKey
      && entry.sourceEnrollmentKey === activeIndividualTarget.sourceEnrollmentKey
      && entry.progressDate === progressDate
    )) || null
  }, [activeIndividualTarget, progressDate, savedEntries])

  function toggleActivityType(type) {
    setActivityTypes((current) => (
      current.includes(type) ? current.filter((item) => item !== type) : [...current, type]
    ))
    setFormError('')
  }

  function resetActivityForm() {
    setEditingEntryId('')
    setAttendanceStatus('present')
    setActivityTypes(['learning_activity'])
    setLearning(emptyLearning())
    setAssessment(emptyAssessment())
    setHomework(emptyHomework())
    setParticipation(emptyParticipation())
    setTeacherRemarks('')
    setFormError('')
  }

  function openAddProgressForRow(row) {
    if (!row.sourceCourseKey) {
      toast.error('This course could not be uniquely matched in the source catalog.')
      return
    }
    resetActivityForm()
    setMode('individual')
    setActiveIndividualTarget(row)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function returnToDirectory() {
    setActiveIndividualTarget(null)
    resetActivityForm()
  }

  async function handleDeleteEntry(entry) {
    if (!entry?.progressEntryId) return
    const label = entry.studentNameSnapshot || entry.studentIdSnapshot || 'this student'
    const topicHint = entry.learningActivity?.topic || entry.assessmentDetails?.title
    const detail = topicHint ? ` (${topicHint})` : ''
    const confirmed = window.confirm(
      `Delete the progress entry for ${label} on ${entry.progressDate}${detail}?\n\nThis cannot be undone. Already-approved weekly parent report snapshots will not be affected.`,
    )
    if (!confirmed) return

    setDeletingId(entry.progressEntryId)
    try {
      await deleteStudentProgressEntry(entry.progressEntryId)
      setSavedEntries((current) => current.filter((item) => item.progressEntryId !== entry.progressEntryId))
      if (editingEntryId === entry.progressEntryId || existingIndividualEntry?.progressEntryId === entry.progressEntryId) {
        setActiveIndividualTarget(null)
        resetActivityForm()
      }
      toast.success(`Deleted progress entry for ${label} (${entry.progressDate}).`)
    } catch (deleteError) {
      toast.error(deleteError.message || 'Unable to delete progress entry.')
    } finally {
      setDeletingId('')
    }
  }

  function loadEntryIntoForm(entry) {
    const matchedRow = activeDirectoryRows.find((row) => (
      row.sourceStudentKey === entry.sourceStudentKey
      && row.sourceEnrollmentKey === entry.sourceEnrollmentKey
    ))
    const target = matchedRow || {
      pairKey: JSON.stringify([entry.sourceStudentKey, entry.sourceEnrollmentKey]),
      sourceStudentKey: entry.sourceStudentKey,
      sourceEnrollmentKey: entry.sourceEnrollmentKey,
      sourceCourseKey: entry.sourceCourseKey,
      studentId: entry.studentIdSnapshot || '',
      name: entry.studentNameSnapshot || '',
      courseName: entry.courseName || '',
      timeslot: entry.timeslot || '',
      batchId: entry.batchId || '',
    }

    setMode('individual')
    setActiveIndividualTarget(target)
    setProgressDate(entry.progressDate)
    setEditingEntryId(entry.progressEntryId)
    setAttendanceStatus(entry.attendanceStatus || 'present')
    setActivityTypes(Array.isArray(entry.activityTypes) ? entry.activityTypes : [])
    setLearning(entry.learningActivity ? { ...emptyLearning(), ...entry.learningActivity } : emptyLearning())
    setAssessment(entry.assessmentDetails ? {
      title: entry.assessmentDetails.title || '',
      assessmentType: entry.assessmentDetails.assessmentType || ASSESSMENT_TYPES[0],
      totalMarks: entry.assessmentDetails.totalMarks ?? '',
      obtainedMarks: entry.assessmentDetails.resultStatus === 'absent' ? '' : (entry.assessmentDetails.obtainedMarks ?? ''),
      resultStatus: entry.assessmentDetails.resultStatus || 'present',
      remarks: entry.assessmentDetails.remarks || '',
    } : emptyAssessment())
    setHomework(entry.homeworkDetails ? { ...emptyHomework(), ...entry.homeworkDetails } : emptyHomework())
    setParticipation(entry.participationDetails ? { ...emptyParticipation(), ...entry.participationDetails } : emptyParticipation())
    setTeacherRemarks(entry.teacherRemarks || '')
    setFormError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function updateBatchStudentInput(pairKey, field, value) {
    setBatchStudentInputs((current) => {
      const prev = current[pairKey] || { attendanceStatus: 'present', resultStatus: 'present', obtainedMarks: '', remarks: '' }
      const next = { ...prev, [field]: value }
      if (field === 'attendanceStatus' && value === 'absent') {
        next.resultStatus = 'absent'
        next.obtainedMarks = ''
      }
      if (field === 'resultStatus' && value === 'absent') {
        next.obtainedMarks = ''
      }
      return { ...current, [pairKey]: next }
    })
    setFormError('')
  }

  function validateActivityFields() {
    if (!progressDate) return 'Select a progress date.'
    if (activityTypes.includes('learning_activity') && !learning.topic.trim()) {
      return 'Enter the topic covered for Class Activity.'
    }
    if (activityTypes.includes('assessment')) {
      if (!assessment.title.trim()) return 'Enter an assessment title.'
      const total = Number(assessment.totalMarks)
      if (!Number.isFinite(total) || total <= 0) return 'Assessment total marks must be greater than zero.'
    }
    if (activityTypes.includes('homework')
      && homework.completionStatus !== 'Not Assigned'
      && !homework.description.trim()) {
      return 'Enter a homework / practice task description.'
    }
    return ''
  }

  async function handleSaveIndividual(event) {
    event.preventDefault()
    if (!activeIndividualTarget) return
    const baseErr = validateActivityFields()
    if (baseErr) { setFormError(baseErr); return }

    let assessmentPayload = null
    if (activityTypes.includes('assessment')) {
      const total = Number(assessment.totalMarks)
      const effectiveResultStatus = attendanceStatus === 'absent' ? 'absent' : assessment.resultStatus
      let obtained = null
      if (effectiveResultStatus === 'present') {
        if (assessment.obtainedMarks === '') {
          setFormError('Enter obtained marks for a present assessment result.')
          return
        }
        obtained = Number(assessment.obtainedMarks)
        if (!Number.isFinite(obtained) || obtained < 0 || obtained > total) {
          setFormError(`Obtained marks must be between 0 and ${total}.`)
          return
        }
      }
      assessmentPayload = {
        title: assessment.title.trim(),
        assessmentType: assessment.assessmentType,
        totalMarks: total,
        obtainedMarks: obtained,
        resultStatus: effectiveResultStatus,
        remarks: assessment.remarks.trim(),
      }
    }

    const entryData = {
      sourceStudentKey: activeIndividualTarget.sourceStudentKey,
      sourceEnrollmentKey: activeIndividualTarget.sourceEnrollmentKey,
      attendanceStatus,
      activityTypes,
      learningActivity: activityTypes.includes('learning_activity') ? learning : null,
      assessmentDetails: assessmentPayload,
      homeworkDetails: activityTypes.includes('homework') ? homework : null,
      participationDetails: activityTypes.includes('participation') ? participation : null,
      teacherRemarks: teacherRemarks.trim(),
    }

    setSaving(true)
    setFormError('')
    try {
      const targetEditId = editingEntryId || existingIndividualEntry?.progressEntryId || ''
      if (targetEditId) {
        await updateStudentProgressEntry({
          progressEntryId: targetEditId,
          ...entryData,
        })
        toast.success(`Updated progress for ${activeIndividualTarget.name || activeIndividualTarget.studentId}.`)
      } else {
        await saveStudentProgressEntries({
          sourceCourseKey: activeIndividualTarget.sourceCourseKey,
          courseName: activeIndividualTarget.courseName,
          timeslot: activeIndividualTarget.timeslot,
          batchId: activeIndividualTarget.batchId,
          progressDate,
          entries: [entryData],
          allowUpdate: false,
        })
        toast.success(`Saved progress for ${activeIndividualTarget.name || activeIndividualTarget.studentId}.`)
      }
      // Return to Active Students directory while preserving Course filter & search query!
      setActiveIndividualTarget(null)
      resetActivityForm()
      await refreshSavedEntries()
    } catch (saveError) {
      setFormError(saveError.message || 'Unable to save student progress.')
      toast.error(saveError.message || 'Unable to save student progress.')
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveCourse(event) {
    event.preventDefault()
    if (!selectedCourse) { setFormError('Select a course.'); return }
    const baseErr = validateActivityFields()
    if (baseErr) { setFormError(baseErr); return }
    const chosen = eligibleCourseStudents.filter((student) => selectedBatchPairs.includes(student.pairKey))
    if (chosen.length === 0) {
      setFormError('Select at least one active student in this course.')
      return
    }

    const groupedByBatch = new Map()
    for (const student of chosen) {
      const studentInput = batchStudentInputs[student.pairKey] || {
        attendanceStatus: 'present',
        resultStatus: 'present',
        obtainedMarks: '',
        remarks: '',
      }
      let assessmentPayload = null
      if (activityTypes.includes('assessment')) {
        const total = Number(assessment.totalMarks)
        const effectiveStatus = studentInput.attendanceStatus === 'absent' ? 'absent' : studentInput.resultStatus
        let obtained = null
        if (effectiveStatus === 'present') {
          if (studentInput.obtainedMarks === '') {
            setFormError(`Enter obtained marks for ${student.name || student.studentId}.`)
            return
          }
          obtained = Number(studentInput.obtainedMarks)
          if (!Number.isFinite(obtained) || obtained < 0 || obtained > total) {
            setFormError(`Marks for ${student.name || student.studentId} must be between 0 and ${total}.`)
            return
          }
        }
        assessmentPayload = {
          title: assessment.title.trim(),
          assessmentType: assessment.assessmentType,
          totalMarks: total,
          obtainedMarks: obtained,
          resultStatus: effectiveStatus,
          remarks: studentInput.remarks.trim(),
        }
      }

      const entry = {
        sourceStudentKey: student.sourceStudentKey,
        sourceEnrollmentKey: student.sourceEnrollmentKey,
        attendanceStatus: studentInput.attendanceStatus,
        activityTypes,
        learningActivity: activityTypes.includes('learning_activity') ? learning : null,
        assessmentDetails: assessmentPayload,
        homeworkDetails: activityTypes.includes('homework') ? homework : null,
        participationDetails: activityTypes.includes('participation') ? participation : null,
        teacherRemarks: teacherRemarks.trim(),
      }

      const existingGroup = groupedByBatch.get(student.batchId) || {
        timeslot: student.timeslot,
        batchId: student.batchId,
        entries: [],
      }
      existingGroup.entries.push(entry)
      groupedByBatch.set(student.batchId, existingGroup)
    }

    setSaving(true)
    setFormError('')
    try {
      let totalCreated = 0
      let totalUpdated = 0
      let totalSkipped = 0
      for (const group of groupedByBatch.values()) {
        const result = await saveStudentProgressEntries({
          sourceCourseKey: selectedCourse.sourceCourseKey,
          courseName: selectedCourse.name,
          timeslot: group.timeslot,
          batchId: group.batchId,
          progressDate,
          entries: group.entries,
          allowUpdate: allowBatchUpdate,
        })
        totalCreated += result.created
        totalUpdated += result.updated
        totalSkipped += result.skipped.length
      }
      toast.success(`Course progress saved: ${totalCreated} created, ${totalUpdated} updated, ${totalSkipped} skipped.`)
      setSelectedBatchPairs([])
      setBatchStudentInputs({})
      await refreshSavedEntries()
    } catch (saveError) {
      setFormError(saveError.message || 'Unable to save course progress.')
      toast.error(saveError.message || 'Unable to save course progress.')
    } finally {
      setSaving(false)
    }
  }

  const filteredHistory = useMemo(() => {
    const query = historySearch.trim().toLocaleLowerCase()
    return savedEntries.filter((entry) => {
      if (!query) return true
      return [
        entry.studentNameSnapshot,
        entry.studentIdSnapshot,
        entry.courseName,
        entry.timeslot,
        entry.progressDate,
        entry.learningActivity?.topic,
        entry.assessmentDetails?.title,
      ].some((value) => String(value || '').toLocaleLowerCase().includes(query))
    })
  }, [historySearch, savedEntries])

  const livePercentage = activityTypes.includes('assessment')
    && attendanceStatus !== 'absent'
    && assessment.resultStatus === 'present'
    && assessment.obtainedMarks !== ''
    && Number(assessment.totalMarks) > 0
    ? `${((Number(assessment.obtainedMarks) / Number(assessment.totalMarks)) * 100).toFixed(2)}%`
    : null

  const renderActivitySections = (isBatch) => <>
    <div className="activity-picker-block">
      <span className="activity-picker-title">Select activity types for this entry (choose one or multiple)</span>
      <div className="activity-cards-grid">
        {ACTIVITY_TYPES.map((type) => {
          const meta = ACTIVITY_TYPE_META[type]
          const Icon = ACTIVITY_ICONS[type]
          const checked = activityTypes.includes(type)
          return <button
            type="button"
            key={type}
            aria-pressed={checked}
            className={`activity-choice-card ${checked ? 'activity-choice-active' : ''}`}
            onClick={() => toggleActivityType(type)}
          >
            <span className="activity-choice-icon"><Icon size={18} /></span>
            <span className="activity-choice-copy">
              <b>{meta.label}</b>
              <small>{meta.description}</small>
            </span>
          </button>
        })}
      </div>
    </div>

    {activityTypes.includes('learning_activity') && (
      <fieldset className="progress-section-card">
        <legend>Class Activity / Learning Topic</legend>
        <div className="assessment-fields">
          <label className="field-block">
            <span>Topic covered</span>
            <input className="assessment-input" value={learning.topic} maxLength={160} placeholder="e.g. Excel VLOOKUP" onChange={(e) => setLearning((c) => ({ ...c, topic: e.target.value }))} />
          </label>
          <label className="field-block">
            <span>Student understanding</span>
            <select value={learning.understanding} onChange={(e) => setLearning((c) => ({ ...c, understanding: e.target.value }))}>
              {UNDERSTANDING_LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
            </select>
          </label>
        </div>
        <label className="field-block">
          <span>What was taught (description)</span>
          <textarea rows="2" maxLength={2000} value={learning.description} placeholder="Key formulas, concepts, or practical examples covered" onChange={(e) => setLearning((c) => ({ ...c, description: e.target.value }))} />
        </label>
        <div className="assessment-fields">
          <label className="field-block">
            <span>Learning objectives / skills (optional)</span>
            <input className="assessment-input" value={learning.objectives} maxLength={1000} onChange={(e) => setLearning((c) => ({ ...c, objectives: e.target.value }))} />
          </label>
          <label className="field-block">
            <span>Teacher remarks (optional)</span>
            <input className="assessment-input" value={learning.remarks} maxLength={1000} onChange={(e) => setLearning((c) => ({ ...c, remarks: e.target.value }))} />
          </label>
        </div>
      </fieldset>
    )}

    {activityTypes.includes('assessment') && (
      <fieldset className="progress-section-card">
        <legend>Assessment / Test</legend>
        <div className="weekly-gen-fields">
          <label className="field-block">
            <span>Assessment title</span>
            <input className="assessment-input" value={assessment.title} maxLength={120} placeholder="e.g. Excel VLOOKUP Practical" onChange={(e) => setAssessment((c) => ({ ...c, title: e.target.value }))} />
          </label>
          <label className="field-block">
            <span>Assessment type</span>
            <select value={assessment.assessmentType} onChange={(e) => setAssessment((c) => ({ ...c, assessmentType: e.target.value }))}>
              {ASSESSMENT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </label>
          <label className="field-block">
            <span>Total marks</span>
            <input className="assessment-input" type="number" min="0.01" step="any" value={assessment.totalMarks} onChange={(e) => setAssessment((c) => ({ ...c, totalMarks: e.target.value }))} />
          </label>
        </div>

        {!isBatch && (
          <div className="weekly-gen-fields">
            <label className="field-block">
              <span>Assessment attendance</span>
              <select
                value={attendanceStatus === 'absent' ? 'absent' : assessment.resultStatus}
                disabled={attendanceStatus === 'absent'}
                onChange={(e) => setAssessment((c) => ({
                  ...c,
                  resultStatus: e.target.value,
                  obtainedMarks: e.target.value === 'absent' ? '' : c.obtainedMarks,
                }))}
              >
                <option value="present">Present</option>
                <option value="absent">Absent (no marks stored)</option>
              </select>
            </label>
            <label className="field-block">
              <span>Obtained marks {livePercentage ? `(${livePercentage})` : ''}</span>
              <input
                className="assessment-input"
                type="number"
                min="0"
                step="any"
                disabled={attendanceStatus === 'absent' || assessment.resultStatus === 'absent'}
                value={assessment.obtainedMarks}
                onChange={(e) => setAssessment((c) => ({ ...c, obtainedMarks: e.target.value }))}
              />
            </label>
            <label className="field-block">
              <span>Assessment remarks (optional)</span>
              <input className="assessment-input" value={assessment.remarks} maxLength={1000} onChange={(e) => setAssessment((c) => ({ ...c, remarks: e.target.value }))} />
            </label>
          </div>
        )}
      </fieldset>
    )}

    {activityTypes.includes('homework') && (
      <fieldset className="progress-section-card">
        <legend>Homework / Practice</legend>
        <div className="assessment-fields">
          <label className="field-block">
            <span>Completion status</span>
            <select value={homework.completionStatus} onChange={(e) => setHomework((c) => ({ ...c, completionStatus: e.target.value }))}>
              {HOMEWORK_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </label>
          <label className="field-block">
            <span>Task / homework description</span>
            <input className="assessment-input" value={homework.description} maxLength={1000} placeholder="e.g. Complete VLOOKUP exercises" onChange={(e) => setHomework((c) => ({ ...c, description: e.target.value }))} />
          </label>
        </div>
        <label className="field-block">
          <span>Homework remarks (optional)</span>
          <input className="assessment-input" value={homework.remarks} maxLength={1000} onChange={(e) => setHomework((c) => ({ ...c, remarks: e.target.value }))} />
        </label>
      </fieldset>
    )}

    {activityTypes.includes('participation') && (
      <fieldset className="progress-section-card">
        <legend>Participation / Behaviour</legend>
        <div className="assessment-fields">
          <label className="field-block">
            <span>Participation level</span>
            <select value={participation.level} onChange={(e) => setParticipation((c) => ({ ...c, level: e.target.value }))}>
              {PARTICIPATION_LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
            </select>
          </label>
          <label className="field-block">
            <span>Engagement notes (optional)</span>
            <input className="assessment-input" value={participation.engagementNotes} maxLength={1000} onChange={(e) => setParticipation((c) => ({ ...c, engagementNotes: e.target.value }))} />
          </label>
        </div>
        <label className="field-block">
          <span>Teacher remarks (optional)</span>
          <input className="assessment-input" value={participation.remarks} maxLength={1000} onChange={(e) => setParticipation((c) => ({ ...c, remarks: e.target.value }))} />
        </label>
      </fieldset>
    )}
  </>

  return <>
    <PageHeader
      eyebrow="UNIFIED TEACHING WORKFLOW"
      title="Student Progress"
      description="Quickly find any active student to record learning topics, assessments, homework, participation, and attendance in one entry."
      actions={<>
        <Link className="button button-secondary" to="/assessments">
          <History size={14} /> Legacy assessments
        </Link>
        <button className="button button-secondary" type="button" onClick={reload} disabled={loading || saving}>
          <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
        </button>
      </>}
    />

    {error ? (
      <section className="panel student-error" role="alert">
        <div className="empty-illustration"><AlertTriangle size={25} /></div>
        <h2>Student Progress could not be loaded</h2>
        <p>{error}</p>
        <button className="button button-primary" type="button" onClick={reload}>Try again</button>
      </section>
    ) : loading ? (
      <Loading label="Loading active students and saved progress…" />
    ) : (
      <div className="unified-progress-stack">
        <div className="weekly-tabs" role="tablist" aria-label="Progress entry mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'individual'}
            className={`weekly-tab ${mode === 'individual' ? 'weekly-tab-active' : ''}`}
            onClick={() => { setMode('individual'); setFormError('') }}
          >
            <UserCheck size={15} /> Individual Student Entry
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'course'}
            className={`weekly-tab ${mode === 'course' ? 'weekly-tab-active' : ''}`}
            onClick={() => { setMode('course'); setFormError('') }}
          >
            <Users size={15} /> Course Entry (Common Activity)
          </button>
        </div>

        {mode === 'individual' ? (
          activeIndividualTarget ? (
            <form className="panel assessment-form" onSubmit={handleSaveIndividual} noValidate>
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">INDIVIDUAL STUDENT PROGRESS</span>
                  <h2>{editingEntryId || existingIndividualEntry ? 'Update progress entry' : 'Add progress entry'}</h2>
                </div>
                <button className="button button-secondary" type="button" onClick={returnToDirectory} disabled={saving}>
                  <ArrowLeft size={14} /> Back to Active Students
                </button>
              </div>

              <div className="preselected-student-card" aria-label="Selected student details">
                <div><small>Student ID</small><b>{activeIndividualTarget.studentId || '—'}</b></div>
                <div><small>Student name</small><b>{activeIndividualTarget.name || '—'}</b></div>
                <div><small>Course</small><b>{activeIndividualTarget.courseName || '—'}</b></div>
                <div><small>Batch / timeslot</small><b>{activeIndividualTarget.timeslot || '—'}</b></div>
              </div>

              <div className="assessment-fields">
                <label className="field-block">
                  <span>Progress date</span>
                  <input
                    className="assessment-input"
                    type="date"
                    value={progressDate}
                    onChange={(event) => { setProgressDate(event.target.value); setEditingEntryId('') }}
                    required
                  />
                </label>
                <label className="field-block">
                  <span>Daily attendance (independent of marks)</span>
                  <select
                    value={attendanceStatus}
                    onChange={(event) => {
                      const next = event.target.value
                      setAttendanceStatus(next)
                      if (next === 'absent') {
                        setAssessment((curr) => ({ ...curr, resultStatus: 'absent', obtainedMarks: '' }))
                      }
                    }}
                  >
                    {ATTENDANCE_STATUSES.map((status) => (
                      <option key={status} value={status}>{status.charAt(0).toUpperCase() + status.slice(1)}</option>
                    ))}
                  </select>
                </label>
              </div>

              {existingIndividualEntry && !editingEntryId && (() => {
                const ownedByOther = user?.role !== 'admin' && existingIndividualEntry.createdBy !== user?.uid
                const ownerName = existingIndividualEntry.createdByName || 'another instructor'
                return (
                  <div className="student-warning" role="status">
                    <AlertTriangle size={16} />
                    <div>
                      <b>An entry already exists for {activeIndividualTarget.name} on {progressDate} (logged by {ownerName})</b>
                      {ownedByOther ? (
                        <span> Only {ownerName} or an admin can edit or delete this entry. Pick another date or view it in the table below.</span>
                      ) : (
                        <>
                          <span> Saving will update the existing entry instead of creating a duplicate. </span>
                          <button type="button" className="text-button" onClick={() => loadEntryIntoForm(existingIndividualEntry)}>
                            Load existing details
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })()}

              {renderActivitySections(false)}

              <label className="field-block" style={{ marginTop: 14 }}>
                <span>Overall daily teacher remarks (optional)</span>
                <textarea rows="2" maxLength={1500} value={teacherRemarks} onChange={(e) => setTeacherRemarks(e.target.value)} placeholder="Any general observation for the student's day" />
              </label>

              {formError && <p className="form-error-message" role="alert">{formError}</p>}

              <div className="assessment-submit-row">
                <small>Saved to the selected enrollment. Returns to Active Students with your filters preserved.</small>
                <div className="wa-step-actions">
                  {(() => {
                    const entryToDelete = editingEntryId
                      ? (savedEntries.find((e) => e.progressEntryId === editingEntryId) || existingIndividualEntry)
                      : existingIndividualEntry
                    const canDeleteTarget = entryToDelete && (user?.role === 'admin' || entryToDelete.createdBy === user?.uid)
                    return canDeleteTarget ? (
                      <button
                        className="button button-secondary wa-danger-btn"
                        type="button"
                        disabled={saving || Boolean(deletingId)}
                        onClick={() => handleDeleteEntry(entryToDelete)}
                      >
                        <Trash2 size={14} /> {deletingId ? 'Deleting…' : 'Delete Entry'}
                      </button>
                    ) : null
                  })()}
                  <button className="button button-secondary" type="button" onClick={returnToDirectory} disabled={saving || Boolean(deletingId)}>
                    Cancel
                  </button>
                  <button
                    className="button button-primary"
                    type="submit"
                    disabled={saving || Boolean(deletingId) || Boolean(existingIndividualEntry && !editingEntryId && user?.role !== 'admin' && existingIndividualEntry.createdBy !== user?.uid)}
                  >
                    <Save size={15} /> {saving ? 'Saving…' : (editingEntryId || existingIndividualEntry ? 'Update Progress' : 'Save Progress')}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <section className="panel student-directory" aria-label="Active students directory">
              <div className="table-toolbar active-directory-header">
                <div>
                  <h2>Active Students</h2>
                  <small>
                    {uniqueActiveStudentCount} active student(s) · {activeDirectoryRows.length} active enrollment(s) across all courses &amp; batches
                  </small>
                </div>
                <span className="status-pill status-active">{filteredDirectoryRows.length} SHOWN</span>
              </div>

              <div className="active-directory-filters" aria-label="Filter active students">
                <label className="student-search">
                  <Search size={16} aria-hidden="true" />
                  <input
                    type="search"
                    value={directorySearch}
                    onChange={(event) => setDirectorySearch(event.target.value)}
                    placeholder="Search student name or ID..."
                    aria-label="Search student name or ID"
                  />
                </label>
                <label className="active-directory-course-filter">
                  <span className="sr-only">Filter by course</span>
                  <select
                    value={directoryCourseFilter}
                    onChange={(event) => setDirectoryCourseFilter(event.target.value)}
                    aria-label="Filter active students by course"
                  >
                    <option value="">All Courses</option>
                    {directoryCourseOptions.map((courseName) => (
                      <option key={courseName} value={courseName}>{courseName.trim()}</option>
                    ))}
                  </select>
                </label>
              </div>

              {activeDirectoryRows.length === 0 ? (
                <div className="empty-card weekly-inner-empty">
                  <div className="empty-illustration"><Users size={26} /></div>
                  <h2>No active students found</h2>
                  <p>Only students with both an active student status and an active course enrollment appear here.</p>
                </div>
              ) : filteredDirectoryRows.length === 0 ? (
                <div className="student-no-results">
                  No active students match your search or selected course filter.
                </div>
              ) : (
                <div className="table-scroll">
                  <table className="active-students-table">
                    <thead>
                      <tr>
                        <th>STUDENT ID</th>
                        <th>STUDENT NAME</th>
                        <th>COURSE</th>
                        <th>BATCH / TIMESLOT</th>
                        <th>ACTION</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDirectoryRows.map((row) => (
                        <tr key={row.pairKey}>
                          <td className="report-nowrap"><b>{row.studentId || '—'}</b></td>
                          <td><b>{row.name || '—'}</b></td>
                          <td>{row.courseName}</td>
                          <td>{row.timeslot}</td>
                          <td>
                            <button
                              className="button button-primary report-view-button"
                              type="button"
                              onClick={() => openAddProgressForRow(row)}
                            >
                              <Plus size={14} /> Add Progress
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )
        ) : (
          <form className="panel assessment-form" onSubmit={handleSaveCourse} noValidate>
            <div className="panel-heading">
              <div>
                <span className="eyebrow">COURSE ENTRY</span>
                <h2>Record common course activity</h2>
              </div>
              <span className="status-pill status-blue">MULTI-STUDENT</span>
            </div>

            <div className="assessment-fields">
              <label className="field-block">
                <span>Course</span>
                <select
                  value={sourceCourseKey}
                  onChange={(event) => {
                    setSourceCourseKey(event.target.value)
                    setSelectedBatchPairs([])
                  }}
                  required
                >
                  <option value="">Select a course</option>
                  {courses.map((course) => (
                    <option key={course.sourceCourseKey} value={course.sourceCourseKey}>
                      {course.name.trim()}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-block">
                <span>Progress date</span>
                <input
                  className="assessment-input"
                  type="date"
                  value={progressDate}
                  onChange={(event) => setProgressDate(event.target.value)}
                  required
                />
              </label>
            </div>

            {renderActivitySections(true)}

            <section className="progress-batch-box">
              <div className="assessment-results-heading">
                <div>
                  <b>Select active students in this course</b>
                  <small>Shows all active enrollments across timeslots; marks &amp; remarks stay individual per student.</small>
                </div>
                {eligibleCourseStudents.length > 0 && (
                  <div className="wa-step-actions">
                    <button type="button" className="button button-secondary report-view-button" onClick={() => setSelectedBatchPairs(eligibleCourseStudents.map((s) => s.pairKey))}>
                      Select all
                    </button>
                    <button type="button" className="button button-secondary report-view-button" onClick={() => setSelectedBatchPairs([])}>
                      Clear
                    </button>
                  </div>
                )}
              </div>

              {!selectedCourse ? (
                <div className="assessment-inline-empty">Select a course to load all active eligible students.</div>
              ) : eligibleCourseStudents.length === 0 ? (
                <div className="assessment-inline-empty">No active students with active enrollments were found in this course.</div>
              ) : (
                <div className="table-scroll assessment-results-scroll">
                  <table className="assessment-results-table">
                    <thead>
                      <tr>
                        <th>INCLUDE</th>
                        <th>STUDENT</th>
                        <th>BATCH / TIMESLOT</th>
                        <th>ATTENDANCE</th>
                        {activityTypes.includes('assessment') && <><th>RESULT</th><th>MARKS</th><th>ASSESSMENT REMARKS</th></>}
                      </tr>
                    </thead>
                    <tbody>
                      {eligibleCourseStudents.map((student) => {
                        const checked = selectedBatchPairs.includes(student.pairKey)
                        const input = batchStudentInputs[student.pairKey] || {
                          attendanceStatus: 'present',
                          resultStatus: 'present',
                          obtainedMarks: '',
                          remarks: '',
                        }
                        return <tr key={student.pairKey}>
                          <td>
                            <input
                              type="checkbox"
                              checked={checked}
                              aria-label={`Include ${student.name || student.studentId}`}
                              onChange={(e) => setSelectedBatchPairs((curr) => (
                                e.target.checked ? [...curr, student.pairKey] : curr.filter((key) => key !== student.pairKey)
                              ))}
                            />
                          </td>
                          <td><div className="student-identity"><b>{student.name || '—'}</b><small>{student.studentId || '—'}</small></div></td>
                          <td className="report-nowrap">{student.timeslot}</td>
                          <td>
                            <select value={input.attendanceStatus} onChange={(e) => updateBatchStudentInput(student.pairKey, 'attendanceStatus', e.target.value)}>
                              {ATTENDANCE_STATUSES.map((status) => <option key={status} value={status}>{status.charAt(0).toUpperCase() + status.slice(1)}</option>)}
                            </select>
                          </td>
                          {activityTypes.includes('assessment') && <>
                            <td>
                              <select
                                value={input.attendanceStatus === 'absent' ? 'absent' : input.resultStatus}
                                disabled={input.attendanceStatus === 'absent'}
                                onChange={(e) => updateBatchStudentInput(student.pairKey, 'resultStatus', e.target.value)}
                              >
                                <option value="present">Present</option>
                                <option value="absent">Absent</option>
                              </select>
                            </td>
                            <td>
                              <input
                                className="assessment-mark-input"
                                type="number"
                                min="0"
                                step="any"
                                disabled={input.attendanceStatus === 'absent' || input.resultStatus === 'absent'}
                                value={input.obtainedMarks}
                                onChange={(e) => updateBatchStudentInput(student.pairKey, 'obtainedMarks', e.target.value)}
                              />
                            </td>
                            <td>
                              <input
                                className="assessment-remarks-input"
                                value={input.remarks}
                                maxLength={1000}
                                onChange={(e) => updateBatchStudentInput(student.pairKey, 'remarks', e.target.value)}
                              />
                            </td>
                          </>}
                        </tr>
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <label className="weekly-checkbox-row" style={{ marginTop: 10 }}>
                <input type="checkbox" checked={allowBatchUpdate} onChange={(e) => setAllowBatchUpdate(e.target.checked)} />
                <span>Update existing entries for the same student and date (leave unchecked to skip duplicates)</span>
              </label>
            </section>

            <label className="field-block" style={{ marginTop: 14 }}>
              <span>Overall daily teacher remarks (optional)</span>
              <textarea rows="2" maxLength={1500} value={teacherRemarks} onChange={(e) => setTeacherRemarks(e.target.value)} placeholder="Any general observation for the course session" />
            </label>

            {formError && <p className="form-error-message" role="alert">{formError}</p>}

            <div className="assessment-submit-row">
              <small>All selected activities are saved together as one unified record per student, enrollment, and date.</small>
              <button className="button button-primary" type="submit" disabled={saving}>
                <Save size={15} /> {saving ? 'Saving…' : 'Save Course Progress'}
              </button>
            </div>
          </form>
        )}

        <section className="panel student-directory">
          <div className="table-toolbar weekly-history-toolbar">
            <div>
              <b>Saved unified progress entries</b>
              <small>{filteredHistory.length} of {savedEntries.length} daily record(s)</small>
            </div>
            <label className="table-search">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search student, topic, or date"
                aria-label="Search saved progress entries"
              />
            </label>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="history-empty">
              <ClipboardCheck size={24} />
              <b>No unified progress entries yet</b>
              <span>Click Add Progress beside any active student above to record daily learning, assessments, homework, participation, and attendance.</span>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="report-listing-table">
                <thead>
                  <tr>
                    <th>DATE</th>
                    <th>STUDENT</th>
                    <th>COURSE &amp; BATCH</th>
                    <th>ATTENDANCE</th>
                    <th>ACTIVITIES</th>
                    <th>ASSESSMENT</th>
                    <th>LOGGED BY</th>
                    <th>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredHistory.map((entry) => {
                    const canManage = user?.role === 'admin' || entry.createdBy === user?.uid
                    const loggedByLabel = entry.createdBy === user?.uid
                      ? `${entry.createdByName || user?.name || 'You'} (You)`
                      : (entry.createdByName || 'Instructor')
                    return <tr key={entry.progressEntryId}>
                      <td className="report-nowrap"><b>{entry.progressDate}</b></td>
                      <td>
                        <div className="student-identity">
                          <b>{entry.studentNameSnapshot || '—'}</b>
                          <small>{entry.studentIdSnapshot || '—'}</small>
                        </div>
                      </td>
                      <td>
                        <div className="student-identity">
                          <b>{entry.courseName || '—'}</b>
                          <small>{entry.timeslot || '—'}</small>
                        </div>
                      </td>
                      <td>
                        <span className={`status-pill ${entry.attendanceStatus === 'absent' ? 'status-danger' : entry.attendanceStatus === 'late' ? 'status-amber' : 'status-active'}`}>
                          {entry.attendanceStatus}
                        </span>
                      </td>
                      <td>
                        <div className="unified-type-pills">
                          {(entry.activityTypes || []).map((type) => (
                            <span key={type} className={`status-pill status-${ACTIVITY_TYPE_META[type]?.tone || 'neutral'}`}>
                              {ACTIVITY_TYPE_META[type]?.shortLabel || type}
                            </span>
                          ))}
                          {entry.learningActivity?.topic && <small className="unified-topic-hint">{entry.learningActivity.topic}</small>}
                        </div>
                      </td>
                      <td className="report-nowrap">
                        {entry.assessmentDetails ? (
                          entry.assessmentDetails.resultStatus === 'absent'
                            ? <span className="report-unavailable">Absent (Unavailable)</span>
                            : <b>{entry.assessmentDetails.obtainedMarks}/{entry.assessmentDetails.totalMarks} ({entry.assessmentDetails.percentage}%)</b>
                        ) : <span className="report-muted">—</span>}
                      </td>
                      <td className="report-nowrap"><small>{loggedByLabel}</small></td>
                      <td>
                        <div className="wa-step-actions" style={{ flexWrap: 'nowrap' }}>
                          <button
                            className="button button-secondary report-view-button"
                            type="button"
                            disabled={!canManage || deletingId === entry.progressEntryId}
                            title={canManage ? 'Edit progress entry' : 'Only the creator or an admin can edit this entry'}
                            onClick={() => loadEntryIntoForm(entry)}
                          >
                            <Edit3 size={13} /> Edit
                          </button>
                          <button
                            className="button button-secondary report-view-button wa-danger-btn"
                            type="button"
                            disabled={!canManage || deletingId === entry.progressEntryId}
                            title={canManage ? 'Delete progress entry' : 'Only the creator or an admin can delete this entry'}
                            aria-label={`Delete progress entry for ${entry.studentNameSnapshot || entry.studentIdSnapshot} on ${entry.progressDate}`}
                            onClick={() => handleDeleteEntry(entry)}
                          >
                            <Trash2 size={13} /> {deletingId === entry.progressEntryId ? 'Deleting…' : 'Delete'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    )}
  </>
}
