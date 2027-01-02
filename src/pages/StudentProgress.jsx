import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  BookOpen,
  ClipboardCheck,
  Edit3,
  History,
  MessageSquare,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react'
import toast from 'react-hot-toast'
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
  fetchStudentProgressEntries,
  saveStudentProgressEntries,
  updateStudentProgressEntry,
} from '../services/studentProgressService'

const ACTIVITY_ICONS = {
  learning_activity: BookOpen,
  assessment: ClipboardCheck,
  homework: Sparkles,
  participation: MessageSquare,
}

function isActive(value) {
  return typeof value === 'string' && value.toLowerCase() === 'active'
}

function makeBatchId(batch) {
  return JSON.stringify([batch.courseName, batch.timeslot])
}

function getEligibleStudents(batch) {
  const rows = []
  for (const student of batch?.students || []) {
    if (!isActive(student.status)) continue
    for (const enrollment of student.enrollments || []) {
      if (!isActive(enrollment.courseStatus)) continue
      rows.push({
        pairKey: JSON.stringify([student.sourceStudentKey, enrollment.sourceEnrollmentKey]),
        sourceStudentKey: student.sourceStudentKey,
        sourceEnrollmentKey: enrollment.sourceEnrollmentKey,
        studentId: student.studentId,
        name: student.name,
      })
    }
  }
  return rows.sort((left, right) => String(left.name || '').localeCompare(String(right.name || '')))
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
  const [catalog, setCatalog] = useState({ courses: [], batches: [] })
  const [savedEntries, setSavedEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [refreshTick, setRefreshTick] = useState(0)

  const [mode, setMode] = useState('individual') // 'individual' | 'batch'
  const [sourceCourseKey, setSourceCourseKey] = useState('')
  const [batchId, setBatchId] = useState('')
  const [progressDate, setProgressDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [selectedPairKey, setSelectedPairKey] = useState('')
  const [editingEntryId, setEditingEntryId] = useState('')

  const [attendanceStatus, setAttendanceStatus] = useState('present')
  const [activityTypes, setActivityTypes] = useState(['learning_activity'])
  const [learning, setLearning] = useState(emptyLearning)
  const [assessment, setAssessment] = useState(emptyAssessment)
  const [homework, setHomework] = useState(emptyHomework)
  const [participation, setParticipation] = useState(emptyParticipation)
  const [teacherRemarks, setTeacherRemarks] = useState('')
  const [formError, setFormError] = useState('')

  // Batch entry state (individual attendance/marks/remarks per student — never copied across students).
  const [selectedBatchPairs, setSelectedBatchPairs] = useState([])
  const [batchStudentInputs, setBatchStudentInputs] = useState({})
  const [allowBatchUpdate, setAllowBatchUpdate] = useState(false)

  // History filter
  const [historySearch, setHistorySearch] = useState('')

  const reload = useCallback(() => {
    setRefreshTick((tick) => tick + 1)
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

  const courses = useMemo(() => (catalog.courses || []).filter((course) => course.enrollmentCount !== null), [catalog.courses])
  const selectedCourse = courses.find((course) => course.sourceCourseKey === sourceCourseKey)
  const availableBatches = useMemo(() => (catalog.batches || []).filter((batch) => (
    selectedCourse && batch.courseName === selectedCourse.name
  )), [catalog.batches, selectedCourse])
  const selectedBatch = availableBatches.find((batch) => makeBatchId(batch) === batchId)
  const eligibleStudents = useMemo(() => getEligibleStudents(selectedBatch), [selectedBatch])
  const selectedStudent = eligibleStudents.find((student) => student.pairKey === selectedPairKey) || null

  const existingIndividualEntry = useMemo(() => {
    if (!selectedStudent || !progressDate) return null
    return savedEntries.find((entry) => (
      entry.sourceStudentKey === selectedStudent.sourceStudentKey
      && entry.sourceEnrollmentKey === selectedStudent.sourceEnrollmentKey
      && entry.progressDate === progressDate
    )) || null
  }, [progressDate, savedEntries, selectedStudent])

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

  function loadEntryIntoForm(entry) {
    setMode('individual')
    setSourceCourseKey(entry.sourceCourseKey || '')
    setBatchId(entry.batchId || '')
    setProgressDate(entry.progressDate)
    setSelectedPairKey(JSON.stringify([entry.sourceStudentKey, entry.sourceEnrollmentKey]))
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

  function validateCommonFields() {
    if (!selectedCourse) return 'Select a course.'
    if (!selectedBatch) return 'Select a batch / timeslot.'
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
    const baseErr = validateCommonFields()
    if (baseErr) { setFormError(baseErr); return }
    if (!selectedStudent) { setFormError('Select an active student.'); return }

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
      sourceStudentKey: selectedStudent.sourceStudentKey,
      sourceEnrollmentKey: selectedStudent.sourceEnrollmentKey,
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
        toast.success(`Updated progress entry for ${selectedStudent.name}.`)
      } else {
        await saveStudentProgressEntries({
          sourceCourseKey: selectedCourse.sourceCourseKey,
          courseName: selectedCourse.name,
          timeslot: selectedBatch.timeslot,
          batchId,
          progressDate,
          entries: [entryData],
          allowUpdate: false,
        })
        toast.success(`Saved progress entry for ${selectedStudent.name}.`)
      }
      resetActivityForm()
      reload()
    } catch (saveError) {
      setFormError(saveError.message || 'Unable to save student progress.')
      toast.error(saveError.message || 'Unable to save student progress.')
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveBatch(event) {
    event.preventDefault()
    const baseErr = validateCommonFields()
    if (baseErr) { setFormError(baseErr); return }
    const chosen = eligibleStudents.filter((student) => selectedBatchPairs.includes(student.pairKey))
    if (chosen.length === 0) {
      setFormError('Select at least one active student in this batch.')
      return
    }

    const entries = []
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

      entries.push({
        sourceStudentKey: student.sourceStudentKey,
        sourceEnrollmentKey: student.sourceEnrollmentKey,
        attendanceStatus: studentInput.attendanceStatus,
        activityTypes,
        learningActivity: activityTypes.includes('learning_activity') ? learning : null,
        assessmentDetails: assessmentPayload,
        homeworkDetails: activityTypes.includes('homework') ? homework : null,
        participationDetails: activityTypes.includes('participation') ? participation : null,
        teacherRemarks: teacherRemarks.trim(),
      })
    }

    setSaving(true)
    setFormError('')
    try {
      const result = await saveStudentProgressEntries({
        sourceCourseKey: selectedCourse.sourceCourseKey,
        courseName: selectedCourse.name,
        timeslot: selectedBatch.timeslot,
        batchId,
        progressDate,
        entries,
        allowUpdate: allowBatchUpdate,
      })
      toast.success(`Batch saved: ${result.created} created, ${result.updated} updated, ${result.skipped.length} skipped.`)
      setSelectedBatchPairs([])
      setBatchStudentInputs({})
      reload()
    } catch (saveError) {
      setFormError(saveError.message || 'Unable to save batch progress.')
      toast.error(saveError.message || 'Unable to save batch progress.')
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

  return <>
    <PageHeader
      eyebrow="UNIFIED TEACHING WORKFLOW"
      title="Student Progress"
      description="Record daily learning topics, assessments, homework, participation, and attendance in one unified entry."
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
      <Loading label="Loading active batches and saved progress…" />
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
            <UserCheck size={15} /> Individual student entry
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'batch'}
            className={`weekly-tab ${mode === 'batch' ? 'weekly-tab-active' : ''}`}
            onClick={() => { setMode('batch'); setEditingEntryId(''); setFormError('') }}
          >
            <Users size={15} /> Batch entry (common activity)
          </button>
        </div>

        <form
          className="panel assessment-form"
          onSubmit={mode === 'individual' ? handleSaveIndividual : handleSaveBatch}
          noValidate
        >
          <div className="panel-heading">
            <div>
              <span className="eyebrow">{mode === 'individual' ? 'INDIVIDUAL ENTRY' : 'BATCH ENTRY'}</span>
              <h2>{editingEntryId || existingIndividualEntry ? 'Update progress entry' : 'Record student progress'}</h2>
            </div>
            <span className="status-pill status-blue">ONE UNIFIED RECORD</span>
          </div>

          <div className="weekly-gen-fields">
            <label className="field-block">
              <span>Course</span>
              <select
                value={sourceCourseKey}
                onChange={(event) => {
                  setSourceCourseKey(event.target.value)
                  setBatchId('')
                  setSelectedPairKey('')
                  setSelectedBatchPairs([])
                  setEditingEntryId('')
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
              <span>Batch / timeslot</span>
              <select
                value={batchId}
                onChange={(event) => {
                  setBatchId(event.target.value)
                  setSelectedPairKey('')
                  setSelectedBatchPairs([])
                  setEditingEntryId('')
                }}
                disabled={!selectedCourse}
                required
              >
                <option value="">Select a batch</option>
                {availableBatches.map((batch) => (
                  <option key={makeBatchId(batch)} value={makeBatchId(batch)}>
                    {batch.timeslot} · {getEligibleStudents(batch).length} active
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
                onChange={(event) => { setProgressDate(event.target.value); setEditingEntryId('') }}
                required
              />
            </label>
          </div>

          {mode === 'individual' && (
            <div className="assessment-fields">
              <label className="field-block">
                <span>Active student</span>
                <select
                  value={selectedPairKey}
                  onChange={(event) => { setSelectedPairKey(event.target.value); setEditingEntryId('') }}
                  disabled={!selectedBatch}
                  required
                >
                  <option value="">Select a student</option>
                  {eligibleStudents.map((student) => (
                    <option key={student.pairKey} value={student.pairKey}>
                      {student.name || '—'} · {student.studentId || '—'}
                    </option>
                  ))}
                </select>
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
          )}

          {mode === 'individual' && existingIndividualEntry && !editingEntryId && (
            <div className="student-warning" role="status">
              <AlertTriangle size={16} />
              <div>
                <b>An entry already exists for {selectedStudent?.name} on {progressDate}</b>
                <span>Saving here will update the existing entry instead of creating a duplicate. </span>
                <button type="button" className="text-button" onClick={() => loadEntryIntoForm(existingIndividualEntry)}>
                  Load existing details
                </button>
              </div>
            </div>
          )}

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

              {mode === 'individual' && (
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

          {mode === 'batch' && (
            <section className="progress-batch-box">
              <div className="assessment-results-heading">
                <div>
                  <b>Select active students for batch entry</b>
                  <small>Common topic/homework applies to selected students; marks &amp; remarks stay individual per student.</small>
                </div>
                {eligibleStudents.length > 0 && (
                  <div className="wa-step-actions">
                    <button type="button" className="button button-secondary report-view-button" onClick={() => setSelectedBatchPairs(eligibleStudents.map((s) => s.pairKey))}>
                      Select all
                    </button>
                    <button type="button" className="button button-secondary report-view-button" onClick={() => setSelectedBatchPairs([])}>
                      Clear
                    </button>
                  </div>
                )}
              </div>

              {!selectedBatch ? (
                <div className="assessment-inline-empty">Select a course and batch to load active eligible students.</div>
              ) : eligibleStudents.length === 0 ? (
                <div className="assessment-inline-empty">No active students with active enrollments were found in this batch.</div>
              ) : (
                <div className="table-scroll assessment-results-scroll">
                  <table className="assessment-results-table">
                    <thead>
                      <tr>
                        <th>INCLUDE</th>
                        <th>STUDENT</th>
                        <th>ATTENDANCE</th>
                        {activityTypes.includes('assessment') && <><th>RESULT</th><th>MARKS</th><th>ASSESSMENT REMARKS</th></>}
                      </tr>
                    </thead>
                    <tbody>
                      {eligibleStudents.map((student) => {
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
          )}

          <label className="field-block" style={{ marginTop: 14 }}>
            <span>Overall daily teacher remarks (optional)</span>
            <textarea rows="2" maxLength={1500} value={teacherRemarks} onChange={(e) => setTeacherRemarks(e.target.value)} placeholder="Any general observation for the student's day" />
          </label>

          {formError && <p className="form-error-message" role="alert">{formError}</p>}

          <div className="assessment-submit-row">
            <small>All selected activities are saved together as one unified record per student, enrollment, and date.</small>
            <div className="wa-step-actions">
              {(editingEntryId || formError) && (
                <button className="button button-secondary" type="button" onClick={resetActivityForm} disabled={saving}>
                  Reset form
                </button>
              )}
              <button className="button button-primary" type="submit" disabled={saving}>
                <Save size={15} /> {saving ? 'Saving…' : (mode === 'individual' && (editingEntryId || existingIndividualEntry) ? 'Update Progress' : 'Save Progress')}
              </button>
            </div>
          </div>
        </form>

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
              <span>Use the form above to record daily learning, assessments, homework, participation, and attendance.</span>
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
                    <th>EDIT</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredHistory.map((entry) => (
                    <tr key={entry.progressEntryId}>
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
                      <td>
                        <button className="button button-secondary report-view-button" type="button" onClick={() => loadEntryIntoForm(entry)}>
                          <Edit3 size={13} /> Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    )}
  </>
}
