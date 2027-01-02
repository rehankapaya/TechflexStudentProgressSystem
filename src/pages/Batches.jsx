import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CalendarDays, RefreshCw, Search } from 'lucide-react'
import PageHeader from '../components/common/PageHeader'
import Loading from '../components/common/Loading'
import SourceWarnings from '../components/common/SourceWarnings'
import { fetchCoursesAndBatches } from '../services/catalogService'

function uniqueValues(values) {
  return [...new Set(values.filter((value) => typeof value === 'string' && value.trim()))]
    .sort((left, right) => left.localeCompare(right))
}

function StatusPill({ value }) {
  const active = typeof value === 'string' && value.toLowerCase() === 'active'
  return <span className={`status-pill ${active ? 'status-active' : 'status-neutral'}`}>{value || '(missing)'}</span>
}

function BatchEmptyState({ title, description }) {
  return <section className="empty-card">
    <div className="empty-illustration"><CalendarDays size={28} /></div>
    <span className="status-pill status-blue">LIVE READ-ONLY SOURCE</span>
    <h2>{title}</h2>
    <p>{description}</p>
    <div className="empty-footnote">Batches are derived from course name + timeslot, not stored separately.</div>
  </section>
}

function statusMatches(value, filter) {
  if (filter === 'all') return true
  if (filter === 'other') return value !== 'active' && value !== 'inactive'
  return value === filter
}

function visibleCounts(students) {
  return {
    totalStudents: students.length,
    activeStudents: students.filter((student) => student.status?.toLowerCase() === 'active').length,
    inactiveStudents: students.filter((student) => student.status?.toLowerCase() === 'inactive').length,
    otherStatusStudents: students.filter((student) => (
      student.status?.toLowerCase() !== 'active' && student.status?.toLowerCase() !== 'inactive'
    )).length,
    enrollmentCount: students.reduce((total, student) => total + student.enrollments.length, 0),
  }
}

export default function Batches() {
  const [result, setResult] = useState({ courses: [], batches: [], statusWarnings: [], dataWarnings: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [courseFilter, setCourseFilter] = useState('')
  const [studentStatusFilter, setStudentStatusFilter] = useState('active')
  const [enrollmentStatusFilter, setEnrollmentStatusFilter] = useState('active')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setResult(await fetchCoursesAndBatches())
    } catch (requestError) {
      setError(requestError.message || 'Unable to load batch data. Please retry.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    fetchCoursesAndBatches()
      .then((data) => {
        if (active) setResult(data)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to load batch data. Please retry.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const courses = useMemo(() => uniqueValues(result.batches.map((batch) => batch.courseName)), [result.batches])
  const enrollmentStatuses = useMemo(() => {
    const unique = new Map([['active', 'Active']])
    let hasMissing = false
    for (const batch of result.batches) {
      for (const student of batch.students) {
        for (const enrollment of student.enrollments) {
          const raw = typeof enrollment.courseStatus === 'string' ? enrollment.courseStatus.trim() : ''
          if (!raw) {
            hasMissing = true
            continue
          }
          const key = raw.toLowerCase()
          if (!unique.has(key)) {
            unique.set(key, raw)
          }
        }
      }
    }
    const list = [...unique.entries()].map(([value, label]) => ({ value, label }))
    list.sort((a, b) => (a.value === 'active' ? -1 : b.value === 'active' ? 1 : a.label.localeCompare(b.label)))
    if (hasMissing) list.push({ value: '__missing__', label: '(missing)' })
    return list
  }, [result.batches])

  const filteredBatches = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return result.batches.flatMap((batch) => {
      if (courseFilter && batch.courseName !== courseFilter) return []

      const batchMatchesSearch = !query
        || batch.courseName.toLocaleLowerCase().includes(query)
        || batch.timeslot.toLocaleLowerCase().includes(query)
      const students = batch.students.flatMap((student) => {
        if (!statusMatches(student.status?.toLowerCase() || '', studentStatusFilter)) return []
        if (query && !batchMatchesSearch
          && !String(student.name || '').toLocaleLowerCase().includes(query)
          && !String(student.studentId || '').toLocaleLowerCase().includes(query)) return []
        const enrollments = student.enrollments.filter((enrollment) => (
          enrollmentStatusFilter === 'all'
            || (enrollmentStatusFilter === '__missing__'
              ? !enrollment.courseStatus
              : String(enrollment.courseStatus || '').trim().toLowerCase() === enrollmentStatusFilter)
        ))
        return enrollments.length > 0 ? [{ ...student, enrollments }] : []
      })
      if (students.length === 0) return []
      return [{ ...batch, ...visibleCounts(students), students }]
    })
  }, [courseFilter, enrollmentStatusFilter, result.batches, search, studentStatusFilter])

  return <>
    <PageHeader
      eyebrow="SCHEDULE"
      title="Batches"
      description="Read-only batch groups derived from original course enrollment records."
      actions={<button className="button button-secondary" type="button" onClick={load} disabled={loading}>
        <RefreshCw size={15} className={loading ? 'spin' : ''} />Refresh
      </button>}
    />

    <div className="grouping-note">
      <span className="grouping-icon"><CalendarDays size={18} /></span>
      <span><b>Derived batch grouping</b><small>Exact course name <i>+</i> timeslot from each enrollment</small></span>
      <span className="status-pill status-blue">READ ONLY</span>
    </div>
    <SourceWarnings statusWarnings={result.statusWarnings} dataWarnings={result.dataWarnings} />

    {error ? <section className="panel student-error" role="alert">
      <div className="empty-illustration"><AlertTriangle size={25} /></div>
      <h2>Batch data could not be loaded</h2>
      <p>{error}</p>
      <button className="button button-primary" type="button" onClick={load} disabled={loading}>Try again</button>
    </section> : loading ? <Loading label="Loading batches…" /> : result.batches.length === 0
      ? <BatchEmptyState title="No batch groups found" description="No enrollment records with both a course name and timeslot were returned from the portal." />
      : <>
        <section className="student-filters batch-filters" aria-label="Filter batches">
          <label className="student-search"><Search size={16} /><input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search course, timeslot, student or ID"
            aria-label="Search batches and students"
          /></label>
          <label><span>Course</span><select value={courseFilter} onChange={(event) => setCourseFilter(event.target.value)} aria-label="Filter batches by course">
            <option value="">All courses</option>{courses.map((course) => <option key={course} value={course}>{course.trim()}</option>)}
          </select></label>
          <label><span>Student status</span><select value={studentStatusFilter} onChange={(event) => setStudentStatusFilter(event.target.value)} aria-label="Filter by student status">
            <option value="all">All students</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="other">Other / missing</option>
          </select></label>
          <label><span>Enrollment status</span><select value={enrollmentStatusFilter} onChange={(event) => setEnrollmentStatusFilter(event.target.value)} aria-label="Filter by enrollment status">
            <option value="all">All statuses</option>{enrollmentStatuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
          </select></label>
        </section>

        {filteredBatches.length === 0
          ? <section className="panel"><div className="student-no-results">No batches match these search and filter values.</div></section>
          : <section className="batch-grid" aria-label={`${filteredBatches.length} batch groups`}>
            {filteredBatches.map((batch) => (
              <article className="panel batch-card" key={JSON.stringify([batch.courseName, batch.timeslot])}>
                <div className="batch-heading">
                  <div><span className="eyebrow">COURSE + TIMESLOT</span><h2>{batch.courseName.trim()}</h2><p>{batch.timeslot}</p></div>
                  <span className="status-pill status-neutral">{batch.enrollmentCount} ENROLLMENTS</span>
                </div>
                <div className="batch-counts">
                  <span><b>{batch.totalStudents}</b><small>Total students</small></span>
                  <span><b>{batch.activeStudents}</b><small>Active students</small></span>
                  <span><b>{batch.inactiveStudents}</b><small>Inactive students</small></span>
                  {batch.otherStatusStudents > 0 && <span><b>{batch.otherStatusStudents}</b><small>Other / missing status</small></span>}
                </div>
                <div className="batch-student-list">
                  <div className="table-toolbar"><div><b>Students</b><small>{batch.students.length} source student record(s)</small></div></div>
                  {batch.students.map((student) => (
                    <div className="batch-student" key={student.sourceStudentKey}>
                      <div className="student-identity"><b>{student.name || '—'}</b><small>{student.studentId || '—'}</small></div>
                      <StatusPill value={student.status} />
                      <div className="batch-enrollment-statuses">
                        {student.enrollments.map((enrollment) => (
                          <span className="batch-enrollment" key={enrollment.sourceEnrollmentKey}>
                            <StatusPill value={enrollment.courseStatus} />
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </section>}
      </>}
  </>
}
