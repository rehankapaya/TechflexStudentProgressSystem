import {
  Activity,
  Award,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  TrendingDown,
  TrendingUp,
  UserCheck,
  UserX,
} from 'lucide-react'
import StatCard from '../dashboard/StatCard'
import SourceWarnings from '../common/SourceWarnings'
import PerformanceBadge from './PerformanceBadge'
import StudentProgressCharts from './StudentProgressCharts'
import { PERFORMANCE_THRESHOLDS } from '../../../netlify/functions-shared/performance-config.mjs'
import { ACTIVITY_TYPE_META } from '../../../netlify/functions-shared/student-progress-config.mjs'

function display(value) {
  return value === null || value === undefined || value === '' ? '—' : value
}

function formatPercent(value) {
  return typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(2)}%` : '—'
}

function formatMarks(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}

function StatusPill({ value }) {
  const active = typeof value === 'string' && value.toLowerCase() === 'active'
  return <span className={`status-pill ${active ? 'status-active' : 'status-neutral'}`}>{display(value)}</span>
}

export default function StudentProgressDetail({ report }) {
  const {
    student,
    performance,
    assessmentHistory = [],
    timeline = [],
    learningSummary,
    scope,
    dateRange,
    performanceThresholds = PERFORMANCE_THRESHOLDS,
    performanceDisclaimer,
    statusWarnings = [],
    dataWarnings = [],
  } = report
  const enrollment = student?.enrollment || {}
  const hasDateFilter = Boolean(dateRange?.from || dateRange?.to)
  const marksDisplay = performance.totalMarksObtained !== null && performance.totalPossibleMarks !== null
    ? `${formatMarks(performance.totalMarksObtained)} / ${formatMarks(performance.totalPossibleMarks)}`
    : 'Unavailable'

  return <div className="report-detail-stack">
    <SourceWarnings statusWarnings={statusWarnings} dataWarnings={dataWarnings} />

    {scope?.mode === 'owned-assessments' && <div className="report-scope-note" role="status">
      <UserCheck size={16} />
      <span>Showing assessments within your instructor scope only (assessments you created).</span>
    </div>}

    <section className="report-info-grid">
      <article className="panel report-student-card" aria-label="Student information">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">STUDENT INFORMATION</span>
            <h2>{display(student?.name)}</h2>
          </div>
          <StatusPill value={enrollment.courseStatus} />
        </div>
        <dl className="report-meta-list">
          <div><dt>Student ID</dt><dd>{display(student?.studentId)}</dd></div>
          <div><dt>Course</dt><dd>{display(enrollment.courseName)}</dd></div>
          <div><dt>Batch / Timeslot</dt><dd>{display(enrollment.timeslot)}</dd></div>
          <div><dt>Enrollment status</dt><dd>{display(enrollment.courseStatus)}</dd></div>
          <div><dt>Student status</dt><dd>{display(student?.studentStatus)}</dd></div>
          {enrollment.classType && <div><dt>Class type</dt><dd>{enrollment.classType}</dd></div>}
        </dl>
      </article>

      <article className="panel report-interpretation-card" aria-label="Performance interpretation">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">PERFORMANCE INTERPRETATION</span>
            <h2>Current standing</h2>
          </div>
          <PerformanceBadge indicator={performance.performanceIndicator} />
        </div>
        <p className="report-interpretation-desc">{performance.performanceIndicator?.description}</p>
        <div className="report-threshold-list" aria-label="Performance threshold reference">
          <span className="perf-chip perf-excellent">Excellent ≥ {performanceThresholds.excellent}%</span>
          <span className="perf-chip perf-good">Good {performanceThresholds.good}–{(performanceThresholds.excellent - 0.01).toFixed(2)}%</span>
          <span className="perf-chip perf-satisfactory">Satisfactory {performanceThresholds.satisfactory}–{(performanceThresholds.good - 0.01).toFixed(2)}%</span>
          <span className="perf-chip perf-needs-improvement">Needs Improvement &lt; {performanceThresholds.satisfactory}%</span>
        </div>
        <p className="report-disclaimer">{performanceDisclaimer}</p>
      </article>
    </section>

    <section aria-label="Performance overview">
      <div className="report-section-heading">
        <div>
          <span className="eyebrow">PERFORMANCE OVERVIEW</span>
          <h2>Academic summary &amp; attendance</h2>
        </div>
        <span className="status-pill status-neutral">
          {hasDateFilter
            ? `${dateRange.from || 'Start'} → ${dateRange.to || 'Latest'}`
            : 'ALL RECORDED DATES'}
        </span>
      </div>

      <div className="report-stats-grid">
        <StatCard
          icon={ClipboardCheck}
          label="Total assessments"
          value={performance.totalAssessments}
          note="Matched to this enrollment"
          tint="blue"
        />
        <StatCard
          icon={CheckCircle2}
          label="Present assessments"
          value={performance.presentAssessments}
          note="Attendance count"
          tint="green"
        />
        <StatCard
          icon={UserX}
          label="Absent assessments"
          value={performance.absentAssessments}
          note="Excluded from average"
          tint="amber"
        />
        <StatCard
          icon={Activity}
          label="Average percentage"
          value={performance.averagePercentage === null ? '—' : formatPercent(performance.averagePercentage)}
          note="Mean of present results"
          tint="purple"
        />
        <StatCard
          icon={TrendingUp}
          label="Highest percentage"
          value={performance.highestPercentage === null ? '—' : formatPercent(performance.highestPercentage)}
          note="Best present result"
          tint="teal"
        />
        <StatCard
          icon={TrendingDown}
          label="Lowest percentage"
          value={performance.lowestPercentage === null ? '—' : formatPercent(performance.lowestPercentage)}
          note="Lowest present result"
          tint="rose"
        />
      </div>

      <div className="panel report-marks-summary">
        <div className="report-marks-icon"><Award size={20} /></div>
        <div className="report-marks-copy">
          <b>Total marks obtained / Total possible marks</b>
          <small>Calculated strictly from valid present assessments. Absent assessments are never counted as zero marks.</small>
        </div>
        <div className="report-marks-value">{marksDisplay}</div>
      </div>
    </section>

    <StudentProgressCharts
      assessmentHistory={assessmentHistory}
      absentCount={performance.absentAssessments}
      invalidCount={performance.invalidAssessments}
      thresholds={performanceThresholds}
    />

    <section className="panel report-history-panel" aria-label="Assessment history">
      <div className="table-toolbar">
        <div>
          <b>Assessment history</b>
          <small>Sorted by assessment date (newest first) · {assessmentHistory.length} record(s)</small>
        </div>
        <span className="status-pill status-neutral">{assessmentHistory.length} ASSESSMENTS</span>
      </div>

      {assessmentHistory.length === 0 ? <div className="report-history-empty">
        <CalendarDays size={24} />
        <b>{hasDateFilter ? 'No assessments in this date range' : 'No assessments recorded yet'}</b>
        <span>{hasDateFilter
          ? 'Clear or widen the date range filter to view assessments outside these dates.'
          : 'Assessments recorded for this student enrollment will appear here automatically.'}</span>
      </div> : <div className="table-scroll">
        <table className="report-history-table">
          <thead>
            <tr>
              <th>ASSESSMENT TITLE</th>
              <th>TYPE</th>
              <th>DATE</th>
              <th>OBTAINED MARKS</th>
              <th>TOTAL MARKS</th>
              <th>PERCENTAGE</th>
              <th>ATTENDANCE</th>
              <th>INSTRUCTOR REMARKS</th>
            </tr>
          </thead>
          <tbody>
            {assessmentHistory.map((entry, index) => {
              const isAbsent = entry.resultStatus === 'absent'
              const isInvalid = !entry.valid
              return <tr key={entry.resultId || `${entry.assessmentId}:${index}`}>
                <td>
                  <div className="student-identity">
                    <b>{display(entry.title)}</b>
                    {isInvalid && <small className="field-error">{entry.invalidReason}</small>}
                  </div>
                </td>
                <td>{display(entry.assessmentType)}</td>
                <td className="report-nowrap">{display(entry.assessmentDate)}</td>
                <td>{isAbsent || isInvalid ? <span className="report-unavailable">Unavailable</span> : formatMarks(entry.obtainedMarks)}</td>
                <td>{entry.totalMarks !== null ? formatMarks(entry.totalMarks) : 'Unavailable'}</td>
                <td>{isAbsent || isInvalid ? <span className="report-unavailable">Unavailable</span> : formatPercent(entry.percentage)}</td>
                <td>
                  <span className={`status-pill ${isAbsent ? 'status-amber' : isInvalid ? 'status-neutral' : 'status-active'}`}>
                    {isAbsent ? 'Absent' : isInvalid ? 'Invalid' : 'Present'}
                  </span>
                </td>
                <td className="report-remarks-cell">{entry.remarks || '—'}</td>
              </tr>
            })}
          </tbody>
        </table>
      </div>}
    </section>

    <section className="panel report-history-panel" aria-label="Unified progress timeline">
      <div className="table-toolbar">
        <div>
          <b>Unified progress timeline</b>
          <small>
            Chronological view of daily learning, assessments, homework, participation, and attendance
            {learningSummary?.classesRecorded > 0
              ? ` · ${learningSummary.classesRecorded} daily class(es) logged`
              : ''}
          </small>
        </div>
        <span className="status-pill status-neutral">{timeline.length} ENTRIES</span>
      </div>

      {timeline.length === 0 ? (
        <div className="report-history-empty">
          <CalendarDays size={24} />
          <b>No progress timeline entries yet</b>
          <span>Entries logged in Student Progress and historical assessments will appear here chronologically.</span>
        </div>
      ) : (
        <ul className="unified-timeline-list">
          {timeline.map((item) => (
            <li className="unified-timeline-item" key={item.id}>
              <div className="unified-timeline-head">
                <b>{item.date || '—'}</b>
                <div className="unified-type-pills">
                  <span className={`status-pill ${item.attendanceStatus === 'absent' ? 'status-danger' : item.attendanceStatus === 'late' ? 'status-amber' : 'status-active'}`}>
                    Attendance: {item.attendanceStatus}
                  </span>
                  {(item.activityTypes || []).map((type) => (
                    <span key={type} className={`status-pill status-${ACTIVITY_TYPE_META[type]?.tone || 'neutral'}`}>
                      {ACTIVITY_TYPE_META[type]?.shortLabel || type}
                    </span>
                  ))}
                  {item.source === 'legacy' && <span className="status-pill status-neutral">Legacy</span>}
                </div>
              </div>
              <div className="unified-timeline-body">
                {item.learningActivity && (
                  <p><b>Topic:</b> {item.learningActivity.topic} ({item.learningActivity.understanding}){item.learningActivity.description ? ` — ${item.learningActivity.description}` : ''}</p>
                )}
                {item.assessmentDetails && (
                  <p>
                    <b>Assessment:</b> {item.assessmentDetails.title} ({item.assessmentDetails.assessmentType}) —{' '}
                    {item.assessmentDetails.resultStatus === 'absent'
                      ? 'Absent (marks unavailable)'
                      : `${formatMarks(item.assessmentDetails.obtainedMarks)} / ${formatMarks(item.assessmentDetails.totalMarks)} (${formatPercent(item.assessmentDetails.percentage)})`}
                  </p>
                )}
                {item.homeworkDetails && (
                  <p><b>Homework:</b> {item.homeworkDetails.completionStatus}{item.homeworkDetails.description ? ` — ${item.homeworkDetails.description}` : ''}</p>
                )}
                {item.participationDetails && (
                  <p><b>Participation:</b> {item.participationDetails.level}{item.participationDetails.engagementNotes ? ` — ${item.participationDetails.engagementNotes}` : ''}</p>
                )}
                {item.teacherRemarks && <p className="report-muted"><b>Remarks:</b> {item.teacherRemarks}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  </div>
}
