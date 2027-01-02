import { useMemo, useState } from 'react'
import { Activity, ClipboardCheck, TrendingUp } from 'lucide-react'
import StatCard from '../dashboard/StatCard'

function studentLabel(result, studentsByKey) {
  const student = studentsByKey.get(result.sourceStudentKey)
  return student?.name || result.studentId || result.sourceStudentKey
}

function assessmentLabel(assessment) {
  return `${assessment.title} · ${assessment.courseName} · ${assessment.assessmentDate}`
}

function formatPercentage(value) {
  return typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(2)}%` : '—'
}

export default function AssessmentPerformance({ dashboard, catalog }) {
  const [selectedStudentKey, setSelectedStudentKey] = useState('')
  const [selectedAssessmentId, setSelectedAssessmentId] = useState('all')
  const [search, setSearch] = useState('')

  const assessmentsById = useMemo(() => new Map(
    dashboard.assessments.map((assessment) => [assessment.id, assessment]),
  ), [dashboard.assessments])
  const studentsByKey = useMemo(() => {
    const students = new Map()
    for (const batch of catalog.batches) {
      for (const student of batch.students) {
        if (!students.has(student.sourceStudentKey)) students.set(student.sourceStudentKey, student)
      }
    }
    return students
  }, [catalog.batches])
  const studentOptions = useMemo(() => {
    const uniqueStudents = new Map()
    for (const result of dashboard.results) {
      if (!uniqueStudents.has(result.sourceStudentKey)) {
        uniqueStudents.set(result.sourceStudentKey, {
          sourceStudentKey: result.sourceStudentKey,
          studentId: result.studentId,
          label: studentLabel(result, studentsByKey),
        })
      }
    }
    return [...uniqueStudents.values()].sort((left, right) => left.label.localeCompare(right.label))
  }, [dashboard.results, studentsByKey])
  const averageResults = dashboard.results.filter((result) => (
    result.resultStatus === 'present'
    && typeof result.percentage === 'number'
    && Number.isFinite(result.percentage)
  ))
  const classAverage = averageResults.length
    ? averageResults.reduce((total, result) => total + result.percentage, 0) / averageResults.length
    : null
  const currentStudentKey = studentOptions.some((student) => student.sourceStudentKey === selectedStudentKey)
    ? selectedStudentKey
    : studentOptions[0]?.sourceStudentKey || ''
  const studentHistory = dashboard.results
    .filter((result) => result.sourceStudentKey === currentStudentKey)
    .map((result) => ({ ...result, assessment: assessmentsById.get(result.assessmentId) }))
    .filter((result) => result.assessment)
    .sort((left, right) => left.assessment.assessmentDate.localeCompare(right.assessment.assessmentDate))

  const query = search.trim().toLocaleLowerCase()
  const visibleResults = dashboard.results
    .filter((result) => selectedAssessmentId === 'all' || result.assessmentId === selectedAssessmentId)
    .map((result) => ({ ...result, assessment: assessmentsById.get(result.assessmentId) }))
    .filter((result) => result.assessment)
    .filter((result) => {
      if (!query) return true
      return [
        studentLabel(result, studentsByKey),
        result.studentId,
        result.assessment.title,
        result.assessment.courseName,
        result.assessment.timeslot,
      ].some((value) => String(value || '').toLocaleLowerCase().includes(query))
    })
    .sort((left, right) => right.assessment.assessmentDate.localeCompare(left.assessment.assessmentDate)
      || studentLabel(left, studentsByKey).localeCompare(studentLabel(right, studentsByKey)))

  return <section className="assessment-performance">
    <div className="panel-heading assessment-dashboard-heading">
      <div><span className="eyebrow">PERFORMANCE</span><h2>Assessment dashboard</h2></div>
    </div>
    <div className="stats-grid assessment-stats">
      <StatCard icon={ClipboardCheck} label="Total assessments" value={dashboard.assessments.length} note="Saved assessments" tint="blue" />
      <StatCard icon={Activity} label="Average class percentage" value={classAverage === null ? '—' : formatPercentage(classAverage)} note="Present results only" tint="green" />
      <StatCard icon={TrendingUp} label="Recorded student results" value={dashboard.results.length} note="Includes absences" tint="purple" />
    </div>

    <section className="panel assessment-trend-panel">
      <div className="table-toolbar">
        <div><b>Individual performance trend</b><small>Saved results ordered by assessment date</small></div>
        <label className="assessment-history-select"><span>Student</span><select
          value={currentStudentKey}
          onChange={(event) => setSelectedStudentKey(event.target.value)}
          disabled={studentOptions.length === 0}
          aria-label="Select student performance history"
        ><option value="">Select a student</option>{studentOptions.map((student) => (
          <option key={student.sourceStudentKey} value={student.sourceStudentKey}>
            {student.label}{student.studentId ? ` · ${student.studentId}` : ''}
          </option>
        ))}</select></label>
      </div>
      {studentHistory.length === 0 ? <div className="assessment-inline-empty">
        {dashboard.assessments.length ? 'No saved performance history for this student yet.' : 'Saved assessment performance will appear here.'}
      </div> : <div className="performance-trend" role="list">
        {studentHistory.map((result) => (
          <div className="performance-trend-row" key={result.id} role="listitem">
            <span className="performance-trend-date">{result.assessment.assessmentDate}</span>
            <span className="performance-trend-title">{result.assessment.title}</span>
            <span className="performance-track">
              <span style={{ width: `${Math.min(100, Math.max(0, result.percentage || 0))}%` }} />
            </span>
            <b>{result.resultStatus === 'present' ? formatPercentage(result.percentage) : 'Absent'}</b>
          </div>
        ))}
      </div>}
    </section>

    <section className="panel assessment-saved-results">
      <div className="table-toolbar assessment-results-toolbar">
        <div><b>Assessment-wise results</b><small>{visibleResults.length} saved result(s)</small></div>
        <div className="assessment-result-filters">
          <label className="table-search"><span className="sr-only">Search performance</span><input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search student or assessment"
            aria-label="Search assessment results"
          /></label>
          <label><span className="sr-only">Assessment filter</span><select value={selectedAssessmentId} onChange={(event) => setSelectedAssessmentId(event.target.value)} aria-label="Filter results by assessment">
            <option value="all">All assessments</option>{dashboard.assessments.map((assessment) => (
              <option key={assessment.id} value={assessment.id}>{assessmentLabel(assessment)}</option>
            ))}</select></label>
        </div>
      </div>
      {visibleResults.length === 0 ? <div className="assessment-inline-empty">
        {dashboard.assessments.length ? 'No results match the selected filters.' : 'No assessments or results have been saved yet.'}
      </div> : <div className="table-scroll">
        <table className="assessment-history-table">
          <thead><tr><th>ASSESSMENT</th><th>STUDENT</th><th>RESULT</th><th>MARKS</th><th>PERCENTAGE</th><th>REMARKS</th></tr></thead>
          <tbody>{visibleResults.map((result) => (
            <tr key={result.id}>
              <td><div className="student-identity"><b>{result.assessment.title}</b><small>{result.assessment.courseName} · {result.assessment.assessmentDate}</small></div></td>
              <td><div className="student-identity"><b>{studentLabel(result, studentsByKey)}</b><small>{result.studentId || result.sourceStudentKey}</small></div></td>
              <td><span className={`status-pill ${result.resultStatus === 'present' ? 'status-active' : 'status-neutral'}`}>{result.resultStatus}</span></td>
              <td>{result.resultStatus === 'present' ? `${result.obtainedMarks} / ${result.assessment.totalMarks}` : '—'}</td>
              <td>{formatPercentage(result.percentage)}</td>
              <td>{result.remarks || '—'}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>}
    </section>
  </section>
}
