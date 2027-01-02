import { useMemo, useState } from 'react'
import { ClipboardCheck } from 'lucide-react'
import { ASSESSMENT_TYPES } from '../../../netlify/functions-shared/assessment-types.mjs'

function isActive(value) {
  return typeof value === 'string' && value.toLowerCase() === 'active'
}

function getEligibleStudentsForCourse(batches) {
  const students = new Map()
  for (const batch of batches || []) {
    const id = batchId(batch)
    for (const student of batch?.students || []) {
      if (!isActive(student.status)) continue
      const enrollments = student.enrollments.filter((enrollment) => isActive(enrollment.courseStatus))
      if (enrollments.length === 0) continue

      const rowKey = `${id}:${student.sourceStudentKey}`
      const existing = students.get(rowKey)
      if (existing) {
        existing.sourceEnrollmentKeys.push(...enrollments.map((enrollment) => enrollment.sourceEnrollmentKey))
      } else {
        students.set(rowKey, {
          rowKey,
          sourceStudentKey: student.sourceStudentKey,
          studentId: student.studentId,
          name: student.name,
          batchId: id,
          timeslot: batch.timeslot,
          sourceEnrollmentKeys: enrollments.map((enrollment) => enrollment.sourceEnrollmentKey),
        })
      }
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
  const eligibleStudents = useMemo(() => getEligibleStudentsForCourse(availableBatches), [availableBatches])
  const totalMarks = Number(form.totalMarks)

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: '' }))
    setSubmitError('')
  }

  function updateStudentResult(student, field, value) {
    setStudentResults((current) => {
      const previous = current[student.rowKey] || initialStudentResult(student)
      const next = { ...previous, [field]: value }
      if (field === 'resultStatus' && value === 'absent') next.obtainedMarks = ''
      return { ...current, [student.rowKey]: next }
    })
    setErrors((current) => ({ ...current, [student.rowKey]: '' }))
    setSubmitError('')
  }

  async function submit(event) {
    event.preventDefault()
    const nextErrors = {}
    if (!form.title.trim()) nextErrors.title = 'Assessment title is required.'
    if (!form.sourceCourseKey) nextErrors.sourceCourseKey = 'Select a course.'
    if (!form.assessmentDate) nextErrors.assessmentDate = 'Select an assessment date.'
    if (!Number.isFinite(totalMarks) || totalMarks <= 0) nextErrors.totalMarks = 'Total marks must be greater than zero.'
    if (selectedCourse && eligibleStudents.length === 0) nextErrors.sourceCourseKey = 'Choose a course with active eligible students.'
    for (const student of eligibleStudents) {
      const entry = studentResults[student.rowKey] || initialStudentResult(student)
      const message = resultError(entry, totalMarks)
      if (message) nextErrors[student.rowKey] = message
      if (!student.sourceEnrollmentKeys.includes(entry.sourceEnrollmentKey)) {
        nextErrors[student.rowKey] = 'Select a valid source enrollment.'
      }
    }
    setErrors(nextErrors)
    setSubmitError('')
    if (Object.values(nextErrors).some(Boolean)) return

    const groupedByBatch = new Map()
    for (const student of eligibleStudents) {
      const entry = studentResults[student.rowKey] || initialStudentResult(student)
      const group = groupedByBatch.get(student.batchId) || {
        batchId: student.batchId,
        timeslot: student.timeslot,
        results: [],
      }
      group.results.push({
        sourceStudentKey: student.sourceStudentKey,
        sourceEnrollmentKey: entry.sourceEnrollmentKey,
        resultStatus: entry.resultStatus,
        obtainedMarks: entry.resultStatus === 'absent' ? null : Number(entry.obtainedMarks),
        remarks: entry.remarks.trim(),
      })
      groupedByBatch.set(student.batchId, group)
    }

    try {
      for (const group of groupedByBatch.values()) {
        await onSubmit({
          title: form.title.trim(),
          sourceCourseKey: selectedCourse.sourceCourseKey,
          courseName: selectedCourse.name,
          batchId: group.batchId,
          timeslot: group.timeslot,
          assessmentDate: form.assessmentDate,
          assessmentType: form.assessmentType,
          totalMarks,
          description: form.description.trim(),
          results: group.results,
        })
      }
      setForm((current) => ({
        ...initialForm(),
        sourceCourseKey: current.sourceCourseKey,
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
            setForm((current) => ({ ...current, sourceCourseKey: event.target.value }))
            setErrors((current) => ({ ...current, sourceCourseKey: '' }))
            setSubmitError('')
          }}
          required
        ><option value="">Select a course</option>{courses.map((course) => (
          <option key={course.sourceCourseKey} value={course.sourceCourseKey}>{course.name.trim()}</option>
        ))}</select>{errors.sourceCourseKey && <small className="field-error">{errors.sourceCourseKey}</small>}</label>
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
        {selectedCourse && <span className="status-pill status-neutral">{eligibleStudents.length} STUDENTS</span>}
      </div>
      {!selectedCourse ? <div className="table-placeholder-body"><ClipboardCheck size={19} /><span>Select a course to load eligible students.</span></div>
        : eligibleStudents.length === 0 ? <div className="assessment-inline-empty">No active eligible students are enrolled in this course.</div>
          : <div className="table-scroll assessment-results-scroll">
            <table className="assessment-results-table">
              <thead><tr><th>STUDENT</th><th>RESULT</th><th>OBTAINED</th><th>PERCENTAGE</th><th>INSTRUCTOR REMARKS</th></tr></thead>
              <tbody>{eligibleStudents.map((student) => {
                const entry = studentResults[student.rowKey] || initialStudentResult(student)
                const markValue = Number(entry.obtainedMarks)
                const percentage = entry.resultStatus === 'present'
                  && entry.obtainedMarks !== ''
                  && Number.isFinite(markValue)
                  && totalMarks > 0
                  ? `${((markValue / totalMarks) * 100).toFixed(2)}%`
                  : '—'
                return <tr key={student.rowKey}>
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
                  />{errors[student.rowKey] && <small className="field-error">{errors[student.rowKey]}</small>}</td>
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
        <button className="button button-primary" type="submit" disabled={saving || !selectedCourse || eligibleStudents.length === 0}>
          {saving ? 'Saving…' : 'Save assessment'}
        </button>
      </div>
    </form>
  </section>
}
