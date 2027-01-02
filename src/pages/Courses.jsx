import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, BookOpen, RefreshCw, Search } from 'lucide-react'
import PageHeader from '../components/common/PageHeader'
import Loading from '../components/common/Loading'
import SourceWarnings from '../components/common/SourceWarnings'
import { fetchCoursesAndBatches } from '../services/catalogService'

function display(value) {
  return value === null || value === undefined || value === '' ? '—' : value
}

function CourseEmptyState({ title, description }) {
  return <section className="empty-card">
    <div className="empty-illustration"><BookOpen size={28} /></div>
    <span className="status-pill status-blue">LIVE READ-ONLY SOURCE</span>
    <h2>{title}</h2>
    <p>{description}</p>
    <div className="empty-footnote">Course masters remain in the original TechFlex Management System.</div>
  </section>
}

export default function Courses() {
  const [result, setResult] = useState({ courses: [], batches: [], statusWarnings: [], dataWarnings: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [enrollmentFilter, setEnrollmentFilter] = useState('all')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setResult(await fetchCoursesAndBatches())
    } catch (requestError) {
      setError(requestError.message || 'Unable to load course data. Please retry.')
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
        if (active) setError(requestError.message || 'Unable to load course data. Please retry.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const filteredCourses = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return result.courses.filter((course) => {
      const matchesSearch = !query || course.name.toLocaleLowerCase().includes(query)
      const matchesEnrollment = enrollmentFilter === 'all'
        || (enrollmentFilter === 'enrolled' && course.enrollmentCount > 0)
        || (enrollmentFilter === 'empty' && course.enrollmentCount === 0)
      return matchesSearch && matchesEnrollment
    })
  }, [enrollmentFilter, result.courses, search])

  return <>
    <PageHeader
      eyebrow="CATALOG"
      title="Courses"
      description="Course master details and enrollment totals from the existing TechFlex Management System."
      actions={<button className="button button-secondary" type="button" onClick={load} disabled={loading}>
        <RefreshCw size={15} className={loading ? 'spin' : ''} />Refresh
      </button>}
    />

    <SourceWarnings statusWarnings={result.statusWarnings} dataWarnings={result.dataWarnings} />

    {error ? <section className="panel student-error" role="alert">
      <div className="empty-illustration"><AlertTriangle size={25} /></div>
      <h2>Course data could not be loaded</h2>
      <p>{error}</p>
      <button className="button button-primary" type="button" onClick={load} disabled={loading}>Try again</button>
    </section> : loading ? <Loading label="Loading courses…" /> : result.courses.length === 0
      ? <CourseEmptyState title="No course records found" description="No course master records were returned from the existing portal." />
      : <>
        <section className="student-filters catalog-filters" aria-label="Filter courses">
          <label className="student-search"><Search size={16} /><input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search course name"
            aria-label="Search course name"
          /></label>
          <label><span>Enrollment</span><select
            value={enrollmentFilter}
            onChange={(event) => setEnrollmentFilter(event.target.value)}
            aria-label="Filter by enrollment"
          >
            <option value="all">All courses</option>
            <option value="enrolled">With enrollments</option>
            <option value="empty">No enrollments</option>
          </select></label>
        </section>

        <section className="panel student-directory" aria-label="Course directory">
          <div className="table-toolbar">
            <div><b>Course directory</b><small>{filteredCourses.length} of {result.courses.length} source courses</small></div>
            <span className="status-pill status-neutral">{filteredCourses.length} SHOWN</span>
          </div>
          {filteredCourses.length === 0
            ? <div className="student-no-results">No courses match these search and filter values.</div>
            : <div className="course-grid">{filteredCourses.map((course) => (
              <article className="course-card" key={course.sourceCourseKey}>
                <div className="course-card-icon"><BookOpen size={18} /></div>
                <div className="course-card-title">
                  <h2>{course.name.trim()}</h2>
                  <small>Source key: {course.sourceCourseKey}</small>
                </div>
                <div className="course-card-stats">
                  <span><b>{display(course.enrollmentCount)}</b><small>Enrollments</small></span>
                  <span><b>{display(course.activeEnrollmentCount)}</b><small>Active enrollments</small></span>
                  <span><b>{display(course.duration)}</b><small>Source duration value</small></span>
                </div>
              </article>
            ))}</div>}
        </section>
      </>}
  </>
}
