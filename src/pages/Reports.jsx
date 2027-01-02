import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileText,
  GraduationCap,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  X,
} from 'lucide-react'
import PageHeader from '../components/common/PageHeader'
import Loading from '../components/common/Loading'
import SourceWarnings from '../components/common/SourceWarnings'
import StatCard from '../components/dashboard/StatCard'
import PerformanceBadge from '../components/reports/PerformanceBadge'
import StudentProgressDetail from '../components/reports/StudentProgressDetail'
import {
  fetchProgressReportListings,
  fetchStudentProgressReport,
} from '../services/reportService'
import { getMondaySundayWeek, shiftReportingWeek } from '../utils/reportingWeek'

const EMPTY_LISTING = {
  rows: [],
  filterOptions: { courses: [], batches: [] },
  scope: { role: '', mode: '' },
  summary: { totalStudents: 0, totalEnrollments: 0, studentsWithAssessments: 0, totalAssessments: 0 },
  dateRange: { from: null, to: null },
  statusWarnings: [],
  dataWarnings: [],
}

function display(value) {
  return value === null || value === undefined || value === '' ? '—' : value
}

function formatPercent(value) {
  return typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(2)}%` : '—'
}

function getRowStatus(row) {
  const courseStatus = String(row.courseStatus || '').trim()
  const studentStatus = String(row.studentStatus || '').trim()
  if (courseStatus.toLowerCase() === 'active' && studentStatus.toLowerCase() === 'active') {
    return 'active'
  }
  if (courseStatus && courseStatus.toLowerCase() !== 'active') {
    return courseStatus.toLowerCase()
  }
  if (studentStatus && studentStatus.toLowerCase() !== 'active') {
    return studentStatus.toLowerCase()
  }
  return courseStatus ? courseStatus.toLowerCase() : '__missing__'
}

function formatStatusLabel(status) {
  if (status === '__missing__') return '(missing)'
  return status.charAt(0).toUpperCase() + status.slice(1)
}

function formatLatestPerformance(latest) {
  if (!latest) return <span className="report-muted">No assessments</span>
  if (latest.resultStatus === 'absent') {
    return <div className="student-identity">
      <b className="report-latest-absent">Absent</b>
      <small>{latest.assessmentDate} · {latest.title}</small>
    </div>
  }
  if (!latest.valid) {
    return <div className="student-identity">
      <b className="report-unavailable">Unavailable</b>
      <small>{latest.assessmentDate} · {latest.title}</small>
    </div>
  }
  return <div className="student-identity">
    <b>{formatPercent(latest.percentage)}</b>
    <small>{latest.assessmentDate} · {latest.title}</small>
  </div>
}

export default function Reports() {
  const [searchParams, setSearchParams] = useSearchParams()
  const defaultWeek = useMemo(() => getMondaySundayWeek(new Date()), [])
  const selectedStudentKey = searchParams.get('student') || ''
  const selectedEnrollmentKey = searchParams.get('enrollment') || ''
  const showAllDates = searchParams.get('range') === 'all'
  const fromDate = showAllDates ? '' : (searchParams.get('from') || defaultWeek.weekStartDate)
  const toDate = showAllDates ? '' : (searchParams.get('to') || defaultWeek.weekEndDate)
  const isCurrentDefaultWeek = !showAllDates
    && fromDate === defaultWeek.weekStartDate
    && toDate === defaultWeek.weekEndDate
  const hasPartialSelection = Boolean(selectedStudentKey) !== Boolean(selectedEnrollmentKey)
  const isDetailView = Boolean(selectedStudentKey && selectedEnrollmentKey)
  const dateRangeInvalid = Boolean(fromDate && toDate && fromDate > toDate)
  const validationError = hasPartialSelection
    ? 'Both student and enrollment references are required to open a progress report.'
    : dateRangeInvalid
      ? 'Start date cannot be after end date.'
      : ''

  const [listing, setListing] = useState(EMPTY_LISTING)
  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(!validationError)
  const [fetchError, setFetchError] = useState('')
  const [refreshTick, setRefreshTick] = useState(0)

  const [search, setSearch] = useState('')
  const [courseFilter, setCourseFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('active')

  const error = validationError || fetchError

  const reload = useCallback(() => {
    setRefreshTick((tick) => tick + 1)
  }, [])

  const updateParams = useCallback((updates) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(updates)) {
      if (value) {
        next.set(key, value)
      } else {
        next.delete(key)
      }
    }
    setSearchParams(next)
  }, [searchParams, setSearchParams])

  useEffect(() => {
    if (validationError) return undefined

    let active = true
    const request = isDetailView
      ? fetchStudentProgressReport({
        sourceStudentKey: selectedStudentKey,
        sourceEnrollmentKey: selectedEnrollmentKey,
        from: fromDate,
        to: toDate,
      })
      : fetchProgressReportListings({ from: fromDate, to: toDate })

    Promise.resolve()
      .then(() => {
        if (!active) return null
        setLoading(true)
        setFetchError('')
        return request
      })
      .then((data) => {
        if (!active || !data) return
        if (isDetailView) {
          setDetail(data)
        } else {
          setListing(data)
          setDetail(null)
        }
      })
      .catch((requestError) => {
        if (!active) return
        setFetchError(requestError.message || 'Unable to load progress report data. Please retry.')
        if (isDetailView) setDetail(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [
    fromDate,
    isDetailView,
    refreshTick,
    selectedEnrollmentKey,
    selectedStudentKey,
    toDate,
    validationError,
  ])

  const statusOptions = useMemo(() => {
    const unique = new Set(['active'])
    for (const row of listing.rows) {
      unique.add(getRowStatus(row))
    }
    const others = [...unique]
      .filter((status) => status !== 'active')
      .sort((left, right) => formatStatusLabel(left).localeCompare(formatStatusLabel(right)))
    return ['active', ...others]
  }, [listing.rows])

  const filteredRows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return listing.rows.filter((row) => {
      const matchesSearch = !query
        || String(row.name || '').toLocaleLowerCase().includes(query)
        || String(row.studentId || '').toLocaleLowerCase().includes(query)
      const matchesCourse = !courseFilter || row.courseName === courseFilter
      const matchesStatus = !statusFilter || getRowStatus(row) === statusFilter
      return matchesSearch && matchesCourse && matchesStatus
    })
  }, [courseFilter, listing.rows, search, statusFilter])

  const hasFilters = Boolean(search || courseFilter || statusFilter !== 'active' || showAllDates || !isCurrentDefaultWeek)

  function applyWeek(week) {
    updateParams({ range: '', from: week.weekStartDate, to: week.weekEndDate })
  }

  function handleWeekDateChange(value) {
    if (!value) {
      updateParams({ range: 'all', from: '', to: '' })
      return
    }
    applyWeek(getMondaySundayWeek(value))
  }

  function clearFilters() {
    setSearch('')
    setCourseFilter('')
    setStatusFilter('active')
    updateParams({ range: '', from: '', to: '' })
  }

  function openStudentReport(row) {
    updateParams({
      student: row.sourceStudentKey,
      enrollment: row.sourceEnrollmentKey,
    })
  }

  function backToListing() {
    updateParams({ student: '', enrollment: '' })
  }

  if (isDetailView || hasPartialSelection) {
    return <>
      <PageHeader
        eyebrow="PROGRESS REPORTS"
        title={detail?.student?.name ? `${detail.student.name} — Progress report` : 'Individual student report'}
        description="Academic performance, attendance breakdown, and assessment history for this enrollment."
        actions={<>
          <button className="button button-secondary" type="button" onClick={backToListing}>
            <ArrowLeft size={15} /> Back to listing
          </button>
          <button className="button button-secondary" type="button" onClick={reload} disabled={loading || hasPartialSelection}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
          </button>
        </>}
      />

      <section className="student-filters report-date-toolbar" aria-label="Filter report by date range">
        <label>
          <span>From date (Monday)</span>
          <input
            className="assessment-input"
            type="date"
            value={fromDate}
            onChange={(event) => handleWeekDateChange(event.target.value)}
            aria-label="Filter report from date"
          />
        </label>
        <label>
          <span>To date (Sunday)</span>
          <input
            className="assessment-input"
            type="date"
            value={toDate}
            onChange={(event) => handleWeekDateChange(event.target.value)}
            aria-label="Filter report to date"
          />
        </label>
        <div className="report-filter-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={() => applyWeek(shiftReportingWeek(fromDate || defaultWeek.weekStartDate, -1))}
          >
            <ChevronLeft size={14} /> Prev week
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => updateParams({ range: '', from: '', to: '' })}
          >
            This week
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => applyWeek(shiftReportingWeek(fromDate || defaultWeek.weekStartDate, 1))}
          >
            Next week <ChevronRight size={14} />
          </button>
          {!showAllDates && <button
            className="button button-secondary"
            type="button"
            onClick={() => updateParams({ range: 'all', from: '', to: '' })}
          >
            <X size={14} /> All dates
          </button>}
        </div>
      </section>

      {error ? <section className="panel student-error" role="alert">
        <div className="empty-illustration"><AlertTriangle size={25} /></div>
        <h2>Progress report could not be loaded</h2>
        <p>{error}</p>
        <div className="report-error-actions">
          <button className="button button-secondary" type="button" onClick={backToListing}>Back to listing</button>
          {!hasPartialSelection && !dateRangeInvalid && (
            <button className="button button-primary" type="button" onClick={reload} disabled={loading}>Try again</button>
          )}
        </div>
      </section> : loading ? <Loading label="Loading student progress report…" /> : detail ? (
        <StudentProgressDetail report={detail} />
      ) : null}
    </>
  }

  return <>
    <PageHeader
      eyebrow="PROGRESS REPORTS"
      title="Student progress reports"
      description="Review individual academic progress combining live student enrollments with saved Pulse assessments."
      actions={<button className="button button-secondary" type="button" onClick={reload} disabled={loading}>
        <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
      </button>}
    />

    <SourceWarnings statusWarnings={listing.statusWarnings} dataWarnings={listing.dataWarnings} />

    {listing.scope?.mode === 'owned-assessments' && !loading && !error && (
      <div className="report-scope-note" role="status">
        <UserCheck size={16} />
        <span>Showing only students and progress records within your instructor scope (entries and assessments you created).</span>
      </div>
    )}

    <section className="student-filters report-listing-filters" aria-label="Filter student progress reports">
      <label className="student-search">
        <Search size={16} />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search student name or ID"
          aria-label="Search by student name or ID"
        />
      </label>
      <label>
        <span>Course</span>
        <select
          value={courseFilter}
          onChange={(event) => setCourseFilter(event.target.value)}
          aria-label="Filter by course"
        >
          <option value="">All courses</option>
          {(listing.filterOptions?.courses || []).map((course) => (
            <option key={course} value={course}>{course}</option>
          ))}
        </select>
      </label>
      <label>
        <span>Status</span>
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          {statusOptions.map((status) => (
            <option key={status} value={status}>{formatStatusLabel(status)}</option>
          ))}
        </select>
      </label>
      <label>
        <span>From date (Monday)</span>
        <input
          className="assessment-input"
          type="date"
          value={fromDate}
          onChange={(event) => handleWeekDateChange(event.target.value)}
          aria-label="Filter assessments from date"
        />
      </label>
      <label>
        <span>To date (Sunday)</span>
        <input
          className="assessment-input"
          type="date"
          value={toDate}
          onChange={(event) => handleWeekDateChange(event.target.value)}
          aria-label="Filter assessments to date"
        />
      </label>
    </section>

    <div className="report-active-filter-row">
      <div className="wa-step-actions">
        <small>
          {fromDate || toDate
            ? `Week (Mon–Sun): ${fromDate || 'Any start'} to ${toDate || 'Latest'}`
            : 'All recorded dates'}
        </small>
        <button
          className="text-button"
          type="button"
          onClick={() => applyWeek(shiftReportingWeek(fromDate || defaultWeek.weekStartDate, -1))}
        >
          ← Prev week
        </button>
        {!isCurrentDefaultWeek && (
          <button
            className="text-button"
            type="button"
            onClick={() => updateParams({ range: '', from: '', to: '' })}
          >
            This week
          </button>
        )}
        <button
          className="text-button"
          type="button"
          onClick={() => applyWeek(shiftReportingWeek(fromDate || defaultWeek.weekStartDate, 1))}
        >
          Next week →
        </button>
        {!showAllDates && (
          <button
            className="text-button"
            type="button"
            onClick={() => updateParams({ range: 'all', from: '', to: '' })}
          >
            All dates
          </button>
        )}
      </div>
      {hasFilters && <button className="text-button" type="button" onClick={clearFilters}>Reset filters</button>}
    </div>

    {error ? <section className="panel student-error" role="alert">
      <div className="empty-illustration"><AlertTriangle size={25} /></div>
      <h2>Progress reports could not be loaded</h2>
      <p>{error}</p>
      {!dateRangeInvalid && (
        <button className="button button-primary" type="button" onClick={reload} disabled={loading}>Try again</button>
      )}
    </section> : loading ? <Loading label="Loading student progress listing…" /> : listing.rows.length === 0 ? (
      <section className="empty-card">
        <div className="empty-illustration"><FileText size={28} /></div>
        <span className="status-pill status-blue">LIVE SOURCE &amp; PULSE ASSESSMENTS</span>
        <h2>No progress reports available yet</h2>
        <p>{listing.scope?.mode === 'owned-assessments'
          ? 'Students appear here after you record progress entries or assessments for them inside the selected date range.'
          : 'No enrolled student records were found for this view.'}</p>
        <div className="empty-footnote">Master student and course records remain in the existing TechFlex Management System.</div>
      </section>
    ) : <>
      <div className="stats-grid report-listing-stats">
        <StatCard icon={Users} label="Students in scope" value={listing.summary.totalStudents} note={`${listing.summary.totalEnrollments} enrollment(s)`} tint="blue" />
        <StatCard icon={GraduationCap} label="With assessments" value={listing.summary.studentsWithAssessments} note="In selected date range" tint="green" />
        <StatCard icon={ClipboardCheck} label="Assessments matched" value={listing.summary.totalAssessments} note="Present & absent recorded" tint="purple" />
      </div>

      <section className="panel student-directory report-listing-panel">
        <div className="table-toolbar">
          <div>
            <b>Student progress listing</b>
            <small>{filteredRows.length} of {listing.rows.length} enrollment(s) · select a student to inspect full report</small>
          </div>
          <span className="status-pill status-neutral">{filteredRows.length} SHOWN</span>
        </div>

        {filteredRows.length === 0 ? (
          <div className="student-no-results">No student enrollments match the current search and filter criteria.</div>
        ) : <div className="table-scroll">
          <table className="report-listing-table">
            <thead>
              <tr>
                <th>STUDENT</th>
                <th>COURSE</th>
                <th>BATCH / TIMESLOT</th>
                <th>ASSESSMENTS</th>
                <th>AVERAGE</th>
                <th>LATEST ASSESSMENT</th>
                <th>INDICATOR</th>
                <th>REPORT</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row) => (
                <tr key={`${row.sourceStudentKey}:${row.sourceEnrollmentKey}`}>
                  <td>
                    <div className="student-identity">
                      <b>{display(row.name)}</b>
                      <small>{display(row.studentId)}</small>
                    </div>
                  </td>
                  <td>{display(row.courseName)}</td>
                  <td>{display(row.timeslot)}</td>
                  <td>
                    <div className="student-identity">
                      <b>{row.totalAssessments}</b>
                      {row.totalAssessments > 0 && (
                        <small>{row.presentAssessments} present · {row.absentAssessments} absent</small>
                      )}
                      {row.totalAssessments === 0 && row.progressEntriesCount > 0 && (
                        <small>{row.progressEntriesCount} daily {row.progressEntriesCount === 1 ? 'entry' : 'entries'}</small>
                      )}
                    </div>
                  </td>
                  <td className="report-nowrap"><b>{formatPercent(row.averagePercentage)}</b></td>
                  <td>{formatLatestPerformance(row.latestAssessment)}</td>
                  <td><PerformanceBadge indicator={row.performanceIndicator} /></td>
                  <td>
                    <button
                      className="button button-secondary report-view-button"
                      type="button"
                      onClick={() => openStudentReport(row)}
                    >
                      View report <ArrowRight size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>}

        {listing.performanceDisclaimer && (
          <p className="report-listing-disclaimer">{listing.performanceDisclaimer}</p>
        )}
      </section>
    </>}
  </>
}
