import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileClock,
  FileText,
  GraduationCap,
  RefreshCw,
  Send,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import PageHeader from '../common/PageHeader'
import Loading from '../common/Loading'
import PerformanceBadge from '../reports/PerformanceBadge'
import {
  AssessmentTimelineChart,
  CoursePerformanceChart,
  DistributionBars,
  WhatsAppProgressBar,
} from '../analytics/AnalyticsCharts'
import { fetchDashboardAnalytics } from '../../services/analyticsService'
import StatCard from './StatCard'
import RecentActivity from './RecentActivity'

function formatPercent(value) {
  return typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(2)}%` : '—'
}

export default function DashboardOverview() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const dateLabel = new Intl.DateTimeFormat('en', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date())

  const [filters, setFilters] = useState({
    from: '',
    to: '',
    courseName: '',
    batchId: '',
    assessmentType: '',
    reportingWeek: '',
    instructorUid: '',
  })
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshTick, setRefreshTick] = useState(0)

  const dateInvalid = Boolean(filters.from && filters.to && filters.from > filters.to)

  const reload = useCallback(() => {
    setRefreshTick((tick) => tick + 1)
  }, [])

  useEffect(() => {
    if (dateInvalid) return undefined
    let active = true
    Promise.resolve()
      .then(() => {
        if (!active) return null
        setLoading(true)
        setError('')
        return fetchDashboardAnalytics(filters)
      })
      .then((result) => {
        if (active && result) setData(result)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to load dashboard analytics.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [dateInvalid, filters, refreshTick])

  function updateFilter(field, value) {
    setFilters((current) => {
      const next = { ...current, [field]: value }
      if (field === 'courseName') next.batchId = ''
      return next
    })
  }

  function clearFilters() {
    setFilters({
      from: '',
      to: '',
      courseName: '',
      batchId: '',
      assessmentType: '',
      reportingWeek: '',
      instructorUid: '',
    })
  }

  const hasActiveFilters = Object.values(filters).some(Boolean)
  const filterOptions = data?.filterOptions || { courses: [], batches: [], assessmentTypes: [], weeks: [], instructors: [] }
  const availableBatches = filters.courseName
    ? filterOptions.batches.filter((batch) => batch.courseName === filters.courseName)
    : filterOptions.batches

  const overview = data?.overview
  const assessmentStats = data?.assessmentAnalytics
  const studentPerf = data?.studentPerformance
  const weeklyStats = data?.weeklyReportingAnalytics
  const waStats = data?.whatsAppAnalytics

  return <>
    <PageHeader
      eyebrow={isAdmin ? 'ADMIN OVERVIEW' : 'INSTRUCTOR OVERVIEW'}
      title={`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${user?.name?.split(' ')[0] || 'there'}`}
      description={isAdmin
        ? 'Live institute-wide analytics across students, courses, assessments, reports, and manual WhatsApp delivery.'
        : 'Live overview scoped to your own assessments, reports, and assessed students.'}
      actions={<>
        <span className="date-label">{dateLabel}</span>
        <button className="button button-secondary" type="button" onClick={reload} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
        </button>
      </>}
    />

    {!isAdmin && (
      <div className="report-scope-note" role="status">
        <UserCheck size={16} />
        <span>Showing only metrics derived from assessments and reports within your instructor scope.</span>
      </div>
    )}

    <section className="panel analytics-filters-panel" aria-label="Filter dashboard analytics">
      <div className="analytics-filters-grid">
        <label>
          <span>From date</span>
          <input className="assessment-input" type="date" value={filters.from} onChange={(e) => updateFilter('from', e.target.value)} />
        </label>
        <label>
          <span>To date</span>
          <input className="assessment-input" type="date" value={filters.to} onChange={(e) => updateFilter('to', e.target.value)} />
        </label>
        <label>
          <span>Course</span>
          <select value={filters.courseName} onChange={(e) => updateFilter('courseName', e.target.value)}>
            <option value="">All courses</option>
            {filterOptions.courses.map((course) => <option key={course} value={course}>{course}</option>)}
          </select>
        </label>
        <label>
          <span>Batch</span>
          <select value={filters.batchId} onChange={(e) => updateFilter('batchId', e.target.value)}>
            <option value="">All batches</option>
            {availableBatches.map((batch) => (
              <option key={batch.batchId} value={batch.batchId}>
                {filters.courseName ? batch.timeslot : `${batch.courseName} · ${batch.timeslot}`}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Assessment type</span>
          <select value={filters.assessmentType} onChange={(e) => updateFilter('assessmentType', e.target.value)}>
            <option value="">All types</option>
            {filterOptions.assessmentTypes.map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
        </label>
        <label>
          <span>Reporting week</span>
          <select value={filters.reportingWeek} onChange={(e) => updateFilter('reportingWeek', e.target.value)}>
            <option value="">All weeks</option>
            {filterOptions.weeks.map((week) => {
              const value = `${week.weekStartDate}|${week.weekEndDate}`
              return <option key={value} value={value}>{week.weekStartDate} → {week.weekEndDate}</option>
            })}
          </select>
        </label>
        {isAdmin && (
          <label>
            <span>Instructor</span>
            <select value={filters.instructorUid} onChange={(e) => updateFilter('instructorUid', e.target.value)}>
              <option value="">All instructors</option>
              {filterOptions.instructors.map((inst) => (
                <option key={inst.uid} value={inst.uid}>{inst.name}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {hasActiveFilters && (
        <div className="analytics-filter-actions">
          {dateInvalid && <small className="field-error">Start date cannot be after end date.</small>}
          <button className="text-button" type="button" onClick={clearFilters}>Clear all filters</button>
        </div>
      )}
    </section>

    {dateInvalid ? (
      <section className="panel student-error" role="alert">
        <div className="empty-illustration"><AlertTriangle size={25} /></div>
        <h2>Invalid date range</h2>
        <p>Start date cannot be after end date. Adjust the date filters to reload analytics.</p>
      </section>
    ) : error ? (
      <section className="panel student-error" role="alert">
        <div className="empty-illustration"><AlertTriangle size={25} /></div>
        <h2>Dashboard analytics could not be loaded</h2>
        <p>{error}</p>
        <button className="button button-primary" type="button" onClick={reload}>Try again</button>
      </section>
    ) : loading && !data ? (
      <Loading label="Loading live dashboard analytics…" />
    ) : data ? (
      <div className="analytics-stack">
        <section className="analytics-kpi-grid" aria-label="Key operational statistics">
          <StatCard icon={Users} label="Active students" value={overview.activeStudents} note="Distinct active learners" tint="blue" />
          <StatCard icon={GraduationCap} label="Active enrollments" value={overview.activeEnrollments} note="Active student + course pairs" tint="teal" />
          <StatCard icon={BookOpen} label="Courses" value={overview.totalCourses} note="Master source courses" tint="purple" />
          <StatCard icon={CalendarDays} label="Batches" value={overview.totalBatches} note="Course + timeslot groups" tint="blue" />
          <StatCard icon={ClipboardCheck} label="Assessments" value={overview.totalAssessments} note="Unified + legacy merged" tint="amber" />
          <StatCard icon={BookOpen} label="Daily progress" value={overview.totalDailyEntries ?? 0} note="Unified classroom entries" tint="teal" />
          <StatCard icon={FileText} label="Weekly reports" value={overview.totalWeeklyReports} note="Saved snapshots" tint="purple" />
          <StatCard icon={FileCheck2} label="Approved reports" value={overview.approvedReports} note="Includes manually sent" tint="green" />
          <StatCard icon={FileClock} label="Pending WhatsApp" value={overview.pendingWhatsAppConfirmations} note="Awaiting manual confirmation" tint="amber" />
          <StatCard icon={Send} label="Manually confirmed" value={overview.manuallyConfirmedReports} note="Not API-verified" tint="green" />
          <StatCard icon={XCircle} label="Failed deliveries" value={overview.failedDeliveries} note="Needs retry or check" tint="rose" />
        </section>

        <div className="dashboard-grid">
          <section className="panel analytics-card">
            <div className="panel-heading">
              <div><span className="eyebrow">COURSE PERFORMANCE</span><h2>Average percentage by course</h2></div>
              <span className="status-pill status-neutral">{data.coursePerformance.length} COURSES</span>
            </div>
            <CoursePerformanceChart items={data.coursePerformance} />
          </section>

          <section className="panel analytics-card">
            <div className="panel-heading">
              <div><span className="eyebrow">ASSESSMENT ANALYTICS</span><h2>Performance over time</h2></div>
              <span className="status-pill status-blue">Avg {formatPercent(assessmentStats.averagePercentage)}</span>
            </div>
            <AssessmentTimelineChart items={assessmentStats.overTime} />
            <div className="analytics-mini-stats">
              <span><small>Present</small><b>{assessmentStats.presentCount}</b></span>
              <span><small>Absent</small><b>{assessmentStats.absentCount}</b></span>
              <span><small>Avg marks</small><b>{assessmentStats.averageMarks !== null ? assessmentStats.averageMarks : '—'}</b></span>
              <span><small>Total marks</small><b>{assessmentStats.totalPossibleMarks !== null ? `${assessmentStats.totalMarksObtained} / ${assessmentStats.totalPossibleMarks}` : '—'}</b></span>
            </div>
          </section>
        </div>

        <div className="dashboard-grid">
          <section className="panel analytics-card">
            <div className="panel-heading">
              <div><span className="eyebrow">STUDENT PERFORMANCE</span><h2>Informational distribution</h2></div>
              <span className="status-pill status-neutral">TRENDS</span>
            </div>
            <DistributionBars distribution={studentPerf.distribution} thresholds={data.performanceThresholds} />
            <div className="analytics-trend-pills">
              <span className="perf-chip perf-excellent"><TrendingUp size={12} /> Improving: {studentPerf.trends.improving}</span>
              <span className="perf-chip perf-good">Steady: {studentPerf.trends.steady}</span>
              <span className="perf-chip perf-needs-improvement"><TrendingDown size={12} /> Declining: {studentPerf.trends.declining}</span>
              <span className="perf-chip perf-neutral">Needs ≥2 scores: {studentPerf.trends.insufficient}</span>
            </div>
            <p className="analytics-note">{data.performanceDisclaimer}</p>
          </section>

          <section className="panel analytics-card">
            <div className="panel-heading">
              <div><span className="eyebrow">ASSESSMENT BREAKDOWN</span><h2>By assessment type</h2></div>
              <span className="status-pill status-neutral">{assessmentStats.totalAssessments} TOTAL</span>
            </div>
            {assessmentStats.byType.length === 0 ? (
              <div className="analytics-empty-box"><ClipboardCheck size={20} /><span>No assessments recorded for the selected filters.</span></div>
            ) : (
              <div className="table-scroll">
                <table className="analytics-table">
                  <thead><tr><th>TYPE</th><th>COUNT</th><th>PRESENT</th><th>ABSENT</th><th>AVERAGE</th></tr></thead>
                  <tbody>
                    {assessmentStats.byType.map((row) => (
                      <tr key={row.type}>
                        <td><b>{row.type}</b></td>
                        <td>{row.assessmentCount}</td>
                        <td>{row.presentCount}</td>
                        <td>{row.absentCount}</td>
                        <td><b>{formatPercent(row.averagePercentage)}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <section className="panel analytics-card">
          <div className="panel-heading">
            <div><span className="eyebrow">BATCH PERFORMANCE</span><h2>Batch comparison</h2></div>
            <span className="status-pill status-neutral">{data.batchPerformance.length} BATCHES</span>
          </div>
          {data.batchPerformance.length === 0 ? (
            <div className="analytics-empty-box"><CalendarDays size={20} /><span>No batch records match the selected filters.</span></div>
          ) : (
            <div className="table-scroll">
              <table className="analytics-table">
                <thead>
                  <tr><th>COURSE</th><th>BATCH / TIMESLOT</th><th>ACTIVE STUDENTS</th><th>ASSESSMENTS</th><th>COMPLETION</th><th>AVERAGE</th><th>INDICATOR</th></tr>
                </thead>
                <tbody>
                  {data.batchPerformance.map((batch) => (
                    <tr key={batch.batchId}>
                      <td><b>{batch.courseName}</b></td>
                      <td>{batch.timeslot}</td>
                      <td>{batch.activeStudents}</td>
                      <td>{batch.assessmentCount}</td>
                      <td>{formatPercent(batch.completionRate)}</td>
                      <td><b>{formatPercent(batch.averagePercentage)}</b></td>
                      <td><PerformanceBadge indicator={batch.indicator} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="dashboard-grid">
          <section className="panel analytics-card">
            <div className="panel-heading">
              <div><span className="eyebrow">WEEKLY REPORTING</span><h2>Reports by week</h2></div>
              <span className="status-pill status-neutral">{weeklyStats.totalReports} TOTAL</span>
            </div>
            <div className="analytics-mini-stats">
              <span><small>Draft</small><b>{weeklyStats.draftReports}</b></span>
              <span><small>Generated</small><b>{weeklyStats.generatedReports}</b></span>
              <span><small>Approved</small><b>{weeklyStats.approvedReports}</b></span>
              <span><small>Sent (manual)</small><b>{weeklyStats.sentReports}</b></span>
            </div>
            {weeklyStats.byWeek.length === 0 ? (
              <div className="analytics-empty-box"><FileText size={20} /><span>No weekly parent reports saved in this filter window.</span></div>
            ) : (
              <div className="table-scroll">
                <table className="analytics-table">
                  <thead><tr><th>WEEK</th><th>DRAFT</th><th>GEN.</th><th>APPR.</th><th>SENT</th><th>TOTAL</th></tr></thead>
                  <tbody>
                    {weeklyStats.byWeek.map((week) => (
                      <tr key={`${week.weekStartDate}|${week.weekEndDate}`}>
                        <td className="report-nowrap"><b>{week.weekStartDate} → {week.weekEndDate}</b></td>
                        <td>{week.draft}</td>
                        <td>{week.generated}</td>
                        <td>{week.approved}</td>
                        <td>{week.sent}</td>
                        <td><b>{week.total}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel analytics-card">
            <div className="panel-heading">
              <div><span className="eyebrow">WHATSAPP WORKFLOW</span><h2>Manual delivery analytics</h2></div>
              <span className="status-pill status-blue">{waStats.totalEligible} ELIGIBLE</span>
            </div>
            <WhatsAppProgressBar whatsAppAnalytics={waStats} />
          </section>
        </div>

        <div className="dashboard-grid">
          <section className="panel analytics-card">
            <div className="panel-heading">
              <div><span className="eyebrow">STUDENT INSIGHTS</span><h2>Strong performers</h2></div>
              <span className="status-pill status-active">{studentPerf.strongPerformers.length} SHOWN</span>
            </div>
            {studentPerf.strongPerformers.length === 0 ? (
              <div className="analytics-empty-box"><CheckCircle2 size={20} /><span>No students currently in the Good / Excellent tier for this filter.</span></div>
            ) : (
              <div className="analytics-student-list">
                {studentPerf.strongPerformers.map((student) => (
                  <div className="analytics-student-row" key={student.sourceStudentKey}>
                    <div className="student-identity"><b>{student.studentName}</b><small>{student.studentId} · {student.assessmentCount} assessment(s)</small></div>
                    <b>{formatPercent(student.averagePercentage)}</b>
                    <PerformanceBadge indicator={student.indicator} />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="panel analytics-card">
            <div className="panel-heading">
              <div><span className="eyebrow">STUDENT INSIGHTS</span><h2>Needing improvement</h2></div>
              <span className="status-pill status-amber">{studentPerf.needsImprovement.length} SHOWN</span>
            </div>
            {studentPerf.needsImprovement.length === 0 ? (
              <div className="analytics-empty-box"><CheckCircle2 size={20} /><span>No students below the satisfactory threshold for this filter.</span></div>
            ) : (
              <div className="analytics-student-list">
                {studentPerf.needsImprovement.map((student) => (
                  <div className="analytics-student-row" key={student.sourceStudentKey}>
                    <div className="student-identity"><b>{student.studentName}</b><small>{student.studentId} · {student.assessmentCount} assessment(s)</small></div>
                    <b>{formatPercent(student.averagePercentage)}</b>
                    <PerformanceBadge indicator={student.indicator} />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="dashboard-grid">
          <RecentActivity items={data.recentActivity} />

          {isAdmin && data.instructorAnalytics && (
            <section className="panel analytics-card">
              <div className="panel-heading">
                <div><span className="eyebrow">ADMIN ONLY</span><h2>Instructor activity</h2></div>
                <span className="status-pill status-neutral">{data.instructorAnalytics.length} USERS</span>
              </div>
              <div className="table-scroll">
                <table className="analytics-table">
                  <thead>
                    <tr><th>NAME</th><th>ASSESSMENTS</th><th>STUDENTS</th><th>REPORTS</th><th>APPROVED</th><th>CONFIRMED</th></tr>
                  </thead>
                  <tbody>
                    {data.instructorAnalytics.map((inst) => (
                      <tr key={inst.uid}>
                        <td><div className="student-identity"><b>{inst.name}</b><small className="capitalize">{inst.role}</small></div></td>
                        <td>{inst.assessmentsCreated}</td>
                        <td>{inst.studentsAssessed}</td>
                        <td>{inst.reportsGenerated}</td>
                        <td>{inst.reportsApproved}</td>
                        <td>{inst.manuallyConfirmed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      </div>
    ) : null}
  </>
}
