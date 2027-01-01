import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, RefreshCw, Search, Users } from 'lucide-react'
import PageHeader from '../components/common/PageHeader'
import Loading from '../components/common/Loading'
import { fetchStudents } from '../services/studentService'
import { isEligibleForProgressTracking } from '../../netlify/functions/_shared/student-data.mjs'

function display(value) {
  return value === null || value === undefined || value === '' ? '—' : value
}

function StatusPill({ value }) {
  const active = value?.toLowerCase() === 'active'
  return <span className={`status-pill ${active ? 'status-active' : 'status-neutral'}`}>{display(value)}</span>
}

function uniqueValues(values) {
  return [...new Set(values.filter((value) => typeof value === 'string' && value.trim()))]
    .sort((left, right) => left.localeCompare(right))
}

function StudentEmptyState({ title, description }) {
  return <section className="empty-card">
    <div className="empty-illustration"><Users size={28} /></div>
    <span className="status-pill status-blue">LIVE READ-ONLY SOURCE</span>
    <h2>{title}</h2>
    <p>{description}</p>
    <div className="empty-footnote">Pulse does not change original student records.</div>
  </section>
}

export default function Students() {
  const [result, setResult] = useState({ students: [], statusWarnings: [], dataWarnings: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [courseFilter, setCourseFilter] = useState('')
  const [timeslotFilter, setTimeslotFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setResult(await fetchStudents())
    } catch (requestError) {
      setError(requestError.message || 'Unable to load student data. Please retry.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    fetchStudents()
      .then((data) => {
        if (active) setResult(data)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to load student data. Please retry.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const rows = useMemo(() => result.students.flatMap((student) => (
    student.enrollments.length
      ? student.enrollments.map((enrollment) => ({ student, enrollment }))
      : [{ student, enrollment: null }]
  )), [result.students])

  const courses = useMemo(() => uniqueValues(rows.map(({ enrollment }) => enrollment?.courseName)), [rows])
  const timeslots = useMemo(() => uniqueValues(rows.map(({ enrollment }) => enrollment?.timeslot)), [rows])
  const statuses = useMemo(() => {
    const values = uniqueValues(rows.map(({ enrollment }) => enrollment?.courseStatus))
    return rows.some(({ enrollment }) => !enrollment?.courseStatus) ? ['__missing__', ...values] : values
  }, [rows])
  const filteredRows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return rows.filter(({ student, enrollment }) => {
      const matchesSearch = !query
        || String(student.name || '').toLocaleLowerCase().includes(query)
        || String(student.studentId || '').toLocaleLowerCase().includes(query)
      return matchesSearch
        && (!courseFilter || enrollment?.courseName === courseFilter)
        && (!timeslotFilter || enrollment?.timeslot === timeslotFilter)
        && (!statusFilter || (statusFilter === '__missing__'
          ? !enrollment?.courseStatus
          : enrollment?.courseStatus === statusFilter))
    })
  }, [courseFilter, rows, search, statusFilter, timeslotFilter])

  return <>
    <PageHeader
      eyebrow="LEARNERS"
      title="Students"
      description="Read-only student and enrollment details from the TechFlex Management System."
      actions={<button className="button button-secondary" type="button" onClick={refresh} disabled={loading}><RefreshCw size={15} className={loading ? 'spin' : ''} />Refresh</button>}
    />

    {result.statusWarnings.length > 0 && <div className="student-warning" role="status">
      <AlertTriangle size={17} />
      <div><b>Unrecognized source status values</b><span>
        {result.statusWarnings.map(({ entity, value, count }) => `${entity}: “${value}” (${count})`).join('; ')}.
        Values are shown as received; only exact “active” student and enrollment statuses are eligible for progress tracking.
      </span></div>
    </div>}
    {result.dataWarnings.length > 0 && <div className="student-warning" role="status">
      <AlertTriangle size={17} />
      <div><b>Some source records could not be displayed</b><span>
        {result.dataWarnings.reduce((total, warning) => total + warning.count, 0)} malformed source record(s) were omitted.
      </span></div>
    </div>}

    {error ? <section className="panel student-error" role="alert">
      <div className="empty-illustration"><AlertTriangle size={25} /></div>
      <h2>Student data could not be loaded</h2>
      <p>{error}</p>
      <button className="button button-primary" type="button" onClick={refresh} disabled={loading}>Try again</button>
    </section> : loading ? <Loading label="Loading student directory…" /> : result.students.length === 0
      ? <StudentEmptyState title="No student records found" description="No records were returned from the existing TechFlex Management System. Refresh to check again." />
      : <>
        <section className="student-filters" aria-label="Filter students">
          <label className="student-search"><Search size={16} /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by student name or ID" aria-label="Search by student name or ID" /></label>
          <label><span>Course</span><select value={courseFilter} onChange={(event) => setCourseFilter(event.target.value)} aria-label="Filter by course"><option value="">All courses</option>{courses.map((course) => <option key={course} value={course}>{course}</option>)}</select></label>
          <label><span>Timeslot</span><select value={timeslotFilter} onChange={(event) => setTimeslotFilter(event.target.value)} aria-label="Filter by timeslot"><option value="">All timeslots</option>{timeslots.map((timeslot) => <option key={timeslot} value={timeslot}>{timeslot}</option>)}</select></label>
          <label><span>Enrollment status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter by enrollment status"><option value="">All statuses</option>{statuses.map((status) => <option key={status} value={status}>{status === '__missing__' ? '(missing)' : status}</option>)}</select></label>
        </section>

        <section className="panel student-directory">
          <div className="table-toolbar"><div><b>Student directory</b><small>{filteredRows.length} enrollment row(s) · historical rows are read-only</small></div><span className="status-pill status-neutral">{filteredRows.length} SHOWN</span></div>
          {filteredRows.length === 0 ? <div className="student-no-results">No students match these search and filter values.</div> : <div className="table-scroll">
            <table>
              <thead><tr><th>STUDENT</th><th>COURSE</th><th>TIMESLOT</th><th>ENROLLMENT STATUS</th><th>CONTACT</th><th>TRACKING</th></tr></thead>
              <tbody>{filteredRows.map(({ student, enrollment }) => {
                const eligible = enrollment && isEligibleForProgressTracking(student, enrollment)
                return <tr key={`${student.sourceStudentKey}:${enrollment?.sourceEnrollmentKey || 'no-enrollment'}`}>
                  <td><div className="student-identity"><b>{display(student.name)}</b><small>{display(student.studentId)}</small></div></td>
                  <td>{display(enrollment?.courseName)}</td>
                  <td>{display(enrollment?.timeslot)}</td>
                  <td><StatusPill value={enrollment?.courseStatus} /></td>
                  <td>{display(student.contact)}</td>
                  <td><span className={`status-pill ${eligible ? 'status-active' : 'status-neutral'}`}>{eligible ? 'Eligible' : 'Not eligible'}</span></td>
                </tr>
              })}</tbody>
            </table>
          </div>}
        </section>
      </>}
  </>
}
