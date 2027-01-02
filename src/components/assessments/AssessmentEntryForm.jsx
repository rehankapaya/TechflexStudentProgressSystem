import { useMemo, useState } from 'react'
import { ClipboardCheck } from 'lucide-react'
import { ASSESSMENT_TYPES } from '../../../netlify/functions-shared/assessment-types.mjs'

function isActive(value) {
  return typeof value === 'string' && value.toLowerCase() === 'active'
}

function getEligibleStudents(batch) {
  const students = new Map()
  for (const student of batch?.students || []) {
    if (!isActive(student.status)) continue
    const enrollments = student.enrollments.filter((enrollment) => isActive(enrollment.courseStatus))
    if (enrollments.length === 0) continue

    const existing = students.get(student.sourceStudentKey)
    if (existing) {
      existing.sourceEnrollmentKeys.push(...enrollments.map((enrollment) => enrollment.sourceEnrollmentKey))
    } else {
      students.set(student.sourceStudentKey, {
        sourceStudentKey: student.sourceStudentKey,
        studentId: student.studentId,
        name: student.name,
        sourceEnrollmentKeys: enrollments.map((enrollment) => enrollment.sourceEnrollmentKey),
      })
    }
  }
  return [...students.values()]
}

function batchId(batch) {
  return JSON.stringify([batch.courseName, batch.timeslot])
}

function initialForm() {
  return {
    title: '',
    sourceCourseKey: '',
    batchId: '',
    assessmentDate: new Date().toISOString().slice(0, 10),
    assessmentType: ASSESSMENT_TYPES[0],
    totalMarks: '',
    description: '',
  }
}

function initialStudentResult(student) {
  return {
    sourceEnrollmentKey: student.sourceEnrollmentKeys[0],
    resultStatus: 'present',
    obtainedMarks: '',
    remarks: '',
  }
}

function resultError(result, totalMarks) {
  if (!result) return 'Enter a result.'
  if (result.resultStatus === 'absent') {
    return result.obtainedMarks === '' ? '' : 'Absent students cannot receive marks.'
  }
  if (result.obtainedMarks === '') return 'Enter obtained marks.'
  const marks = Number(result.obtainedMarks)
  if (!Number.isFinite(marks)) return 'Enter valid marks.'
  if (marks < 0) return 'Marks cannot be negative.'
  if (marks > totalMarks) return 'Marks cannot exceed total marks.'
  return ''
}

export default function AssessmentEntryForm({ catalog, saving, onSubmit }) {
  const [form, setForm] = useState(initialForm)
  const [studentResults, setStudentResults] = useState({})
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')

  const courses = useMemo(() => catalog.courses.filter((course) => course.enrollmentCount !== null), [catalog.courses])
  const selectedCourse = courses.find((course) => course.sourceCourseKey === form.sourceCourseKey)
  const availableBatches = useMemo(() => catalog.batches.filter((batch) => (
    selectedCourse && batch.courseName === selectedCourse.name
  )), [catalog.batches, selectedCourse])
  const selectedBatch = availableBatches.find((batch) => batchId(batch) === form.batchId)
  const eligibleStudents = useMemo(() => getEligibleStudents(selectedBatch), [selectedBatch])
  const totalMarks = Number(form.totalMarks)

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: '' }))
    setSubmitError('')
  }

  function updateStudentResult(student, field, value) {
    setStudentResults((current) => {
      const previous = current[student.sourceStudentKey] || initialStudentResult(student)
      const next = { ...previous, [field]: value }
      if (field === 'resultStatus' && value === 'absent') next.obtainedMarks = ''
      return { ...current, [student.sourceStudentKey]: next }
    })
    setErrors((current) => ({ ...current, [student.sourceStudentKey]: '' }))
    setSubmitError('')
  }

  async function submit(event) {
    event.preventDefault()
    const nextErrors = {}
    if (!form.title.trim()) nextErrors.title = 'Assessment title is required.'
    if (!form.sourceCourseKey) nextErrors.sourceCourseKey = 'Select a course.'
    if (!form.batchId) nextErrors.batchId = 'Select a batch.'
    if (!form.assessmentDate) nextErrors.assessmentDate = 'Select an assessment date.'
    if (!Number.isFinite(totalMarks) || totalMarks <= 0) nextErrors.totalMarks = 'Total marks must be greater than zero.'
    if (eligibleStudents.length === 0) nextErrors.batchId = 'Choose a batch with active eligible students.'
    for (const student of eligibleStudents) {
      const entry = studentResults[student.sourceStudentKey] || initialStudentResult(student)
      const message = resultError(entry, totalMarks)
      if (message) nextErrors[student.sourceStudentKey] = message
      if (!student.sourceEnrollmentKeys.includes(entry.sourceEnrollmentKey)) {
        nextErrors[student.sourceStudentKey] = 'Select a valid source enrollment.'
      }
    }
    setErrors(nextErrors)
    setSubmitError('')
    if (Object.values(nextErrors).some(Boolean)) return

    const payload = {
      title: form.title.trim(),
      sourceCourseKey: selectedCourse.sourceCourseKey,
      courseName: selectedCourse.name,
      batchId: form.batchId,
      timeslot: selectedBatch.timeslot,
      assessmentDate: form.assessmentDate,
      assessmentType: form.assessmentType,
      totalMarks,
      description: form.description.trim(),
      results: eligibleStudents.map((student) => {
        const entry = studentResults[student.sourceStudentKey] || initialStudentResult(student)
        return {
          sourceStudentKey: student.sourceStudentKey,
          sourceEnrollmentKey: entry.sourceEnrollmentKey,
          resultStatus: entry.resultStatus,
          obtainedMarks: entry.resultStatus === 'absent' ? null : Number(entry.obtainedMarks),
          remarks: entry.remarks.trim(),
        }
      }),
    }

    try {
      await onSubmit(payload)
      setForm((current) => ({
        ...initialForm(),
        sourceCourseKey: current.sourceCourseKey,
        batchId: current.batchId,
      }))
      setStudentResults({})
      setErrors({})
    } catch (error) {
      setSubmitError(error.message || 'Unable to save the assessment. Please retry.')
    }
  }

  return <section className="panel assessment-form assessment-entry">
    <div className="panel-heading">
      <div><span className="eyebrow">ASSESSMENT SETUP</span><h2>Create weekly assessment</h2></div>
      <span className="status-pill status-blue">SAVED TO PULSE</span>
    </div>
    <form onSubmit={submit} noValidate>
      <div className="assessment-fields">
        <label className="field-block"><span>Assessment title</span><input
          className="assessment-input"
          value={form.title}
          maxLength={120}
          onChange={(event) => updateForm('title', event.target.value)}
          required
        />{errors.title && <small className="field-error">{errors.title}</small>}</label>
        <label className="field-block"><span>Assessment type</span><select
          value={form.assessmentType}
          onChange={(event) => updateForm('assessmentType', event.target.value)}
        >{ASSESSMENT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select></label>
        <label className="field-block"><span>Course</span><select
          value={form.sourceCourseKey}
          onChange={(event) => {
            setStudentResults({})
            setForm((current) => ({ ...current, sourceCourseKey: event.target.value, batchId: '' }))
            setErrors((current) => ({ ...current, sourceCourseKey: '', batchId: '' }))
            setSubmitError('')
          }}
          required
        ><option value="">Select a course</option>{courses.map((course) => (
          <option key={course.sourceCourseKey} value={course.sourceCourseKey}>{course.name.trim()}</option>
        ))}</select>{errors.sourceCourseKey && <small className="field-error">{errors.sourceCourseKey}</small>}</label>
        <label className="field-block"><span>Batch (course + timeslot)</span><select
          value={form.batchId}
          onChange={(event) => {
            setStudentResults({})
            updateForm('batchId', event.target.value)
          }}
          disabled={!selectedCourse}
          required
        ><option value="">Select a batch</option>{availableBatches.map((batch) => {
          const eligibleCount = getEligibleStudents(batch).length
          return <option key={batchId(batch)} value={batchId(batch)}>
            {batch.timeslot} · {eligibleCount} eligible
          </option>
        })}</select>{errors.batchId && <small className="field-error">{errors.batchId}</small>}</label>
        <label className="field-block"><span>Assessment date</span><input
          className="assessment-input"
          type="date"
          value={form.assessmentDate}
          onChange={(event) => updateForm('assessmentDate', event.target.value)}
          required
        />{errors.assessmentDate && <small className="field-error">{errors.assessmentDate}</small>}</label>
        <label className="field-block"><span>Total marks</span><input
          className="assessment-input"
          type="number"
          min="0.01"
          step="any"
          value={form.totalMarks}
          onChange={(event) => updateForm('totalMarks', event.target.value)}
          required
        />{errors.totalMarks && <small className="field-error">{errors.totalMarks}</small>}</label>
      </div>
      <label className="field-block"><span>Description (optional)</span><textarea
        value={form.description}
        maxLength={2000}
        onChange={(event) => updateForm('description', event.target.value)}
        rows="2"
        placeholder="Assessment instructions or topics"
      /></label>

      <div className="assessment-results-heading">
        <div><b>Student results</b><small>Only active students with active enrollments are eligible for progress tracking.</small></div>
        {selectedBatch && <span className="status-pill status-neutral">{eligibleStudents.length} STUDENTS</span>}
      </div>
      {!form.batchId ? <div className="table-placeholder-body"><ClipboardCheck size={19} /><span>Select a course and batch to load eligible students.</span></div>
        : availableBatches.length === 0 ? <div className="assessment-inline-empty">No batch groups are available for this course.</div>
        : eligibleStudents.length === 0 ? <div className="assessment-inline-empty">No active eligible students are enrolled in this batch.</div>
          : <div className="table-scroll assessment-results-scroll">
            <table className="assessment-results-table">
              <thead><tr><th>STUDENT</th><th>RESULT</th><th>OBTAINED</th><th>PERCENTAGE</th><th>INSTRUCTOR REMARKS</th></tr></thead>
              <tbody>{eligibleStudents.map((student) => {
                const entry = studentResults[student.sourceStudentKey] || initialStudentResult(student)
                const markValue = Number(entry.obtainedMarks)
                const percentage = entry.resultStatus === 'present'
                  && entry.obtainedMarks !== ''
                  && Number.isFinite(markValue)
                  && totalMarks > 0
                  ? `${((markValue / totalMarks) * 100).toFixed(2)}%`
                  : '—'
                return <tr key={student.sourceStudentKey}>
                  <td><div className="student-identity"><b>{student.name || '—'}</b><small>{student.studentId || '—'}</small>
                    {student.sourceEnrollmentKeys.length > 1 && <select
                      className="assessment-enrollment-select"
                      aria-label={`Source enrollment for ${student.name || student.studentId}`}
                      value={entry.sourceEnrollmentKey}
                      onChange={(event) => updateStudentResult(student, 'sourceEnrollmentKey', event.target.value)}
                    >{student.sourceEnrollmentKeys.map((key, index) => <option key={`${key}:${index}`} value={key}>Enrollment {index + 1}</option>)}</select>}
                  </div></td>
                  <td><select value={entry.resultStatus} onChange={(event) => updateStudentResult(student, 'resultStatus', event.target.value)} aria-label={`Attendance status for ${student.name || student.studentId}`}>
                    <option value="present">Present</option><option value="absent">Absent</option>
                  </select></td>
                  <td><input
                    className="assessment-mark-input"
                    type="number"
                    min="0"
                    step="any"
                    max={Number.isFinite(totalMarks) && totalMarks > 0 ? totalMarks : undefined}
                    value={entry.obtainedMarks}
                    disabled={entry.resultStatus === 'absent'}
                    onChange={(event) => updateStudentResult(student, 'obtainedMarks', event.target.value)}
                    aria-label={`Obtained marks for ${student.name || student.studentId}`}
                  />{errors[student.sourceStudentKey] && <small className="field-error">{errors[student.sourceStudentKey]}</small>}</td>
                  <td>{percentage}</td>
                  <td><input
                    className="assessment-remarks-input"
                    value={entry.remarks}
                    maxLength={1000}
                    onChange={(event) => updateStudentResult(student, 'remarks', event.target.value)}
                    aria-label={`Instructor remarks for ${student.name || student.studentId}`}
                  /></td>
                </tr>
              })}</tbody>
            </table>
          </div>}

      {submitError && <p className="form-error-message" role="alert">{submitError}</p>}
      <div className="assessment-submit-row">
        <small>Results are recorded in Pulse; source student and course records remain unchanged.</small>
        <button className="button button-primary" type="submit" disabled={saving || !selectedBatch || eligibleStudents.length === 0}>
          {saving ? 'Saving…' : 'Save assessment'}
        </button>
      </div>
    </form>
  </section>
}
