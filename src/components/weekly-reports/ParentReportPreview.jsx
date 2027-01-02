import { CalendarDays, CheckCircle2, ClipboardCheck, GraduationCap, MessageSquareText, UserX } from 'lucide-react'
import {
  INSTITUTE_NAME,
  INSUFFICIENT_DATA_LABEL,
  WEEKLY_REPORT_TITLE,
} from '../../../netlify/functions-shared/weekly-report-config.mjs'
import PerformanceBadge from '../reports/PerformanceBadge'
import ReportStatusBadge from './ReportStatusBadge'

function display(value) {
  return value === null || value === undefined || value === '' ? '—' : value
}

function formatMarks(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Unavailable'
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}

function formatPercent(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Unavailable'
  return `${value.toFixed(2)}%`
}

function formatTimestamp(value) {
  if (!value) return '—'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function ParentReportPreview({
  report,
  editable = false,
  feedbackValue,
  onFeedbackChange,
  showStatusHistory = false,
}) {
  const perf = report.performanceSummary || {}
  const learning = report.weeklyLearningSummary || null
  const assessments = Array.isArray(report.assessmentSummary) ? report.assessmentSummary : []
  const remarksList = Array.isArray(report.assessmentRemarks) ? report.assessmentRemarks : []
  const currentFeedback = feedbackValue !== undefined ? feedbackValue : (report.instructorFeedback || '')
  const hasAverage = typeof perf.averagePercentage === 'number' && Number.isFinite(perf.averagePercentage)

  return <article className="parent-report-sheet" aria-label={`Weekly report for ${display(report.studentName)}`}>
    <header className="parent-report-header">
      <div className="parent-report-brand">
        <span className="parent-report-logo" aria-hidden="true"><GraduationCap size={20} /></span>
        <div>
          <span className="parent-report-institute">{report.instituteName || INSTITUTE_NAME}</span>
          <h2>{report.reportTitle || WEEKLY_REPORT_TITLE}</h2>
        </div>
      </div>
      <div className="parent-report-period">
        <span className="parent-report-period-label"><CalendarDays size={13} /> Reporting period</span>
        <b>{report.weekStartDate} → {report.weekEndDate}</b>
        {report.status && <ReportStatusBadge status={report.status} />}
      </div>
    </header>

    <section className="parent-report-student" aria-label="Student details">
      <div><small>Student name</small><b>{display(report.studentName)}</b></div>
      <div><small>Student ID</small><b>{display(report.studentId)}</b></div>
      <div><small>Course</small><b>{display(report.courseName)}</b></div>
      <div><small>Batch / timeslot</small><b>{display(report.timeslot)}</b></div>
    </section>

    <section className="parent-report-summary" aria-label="Performance summary">
      <div className="parent-summary-grid">
        <div className="parent-summary-tile">
          <ClipboardCheck size={16} />
          <span>Assessments conducted</span>
          <strong>{perf.totalAssessments ?? 0}</strong>
        </div>
        <div className="parent-summary-tile tile-green">
          <CheckCircle2 size={16} />
          <span>Attended (Present)</span>
          <strong>{perf.presentAssessments ?? 0}</strong>
        </div>
        <div className="parent-summary-tile tile-amber">
          <UserX size={16} />
          <span>Missed (Absent)</span>
          <strong>{perf.absentAssessments ?? 0}</strong>
        </div>
        <div className="parent-summary-tile tile-blue">
          <span>Average percentage</span>
          <strong className={hasAverage ? '' : 'parent-insufficient-text'}>
            {hasAverage ? `${perf.averagePercentage.toFixed(2)}%` : (perf.displayAverage || INSUFFICIENT_DATA_LABEL)}
          </strong>
        </div>
      </div>

      <div className="parent-standing-bar">
        <div>
          <small>Overall performance indicator</small>
          <p>{perf.performanceIndicator?.description || INSUFFICIENT_DATA_LABEL}</p>
        </div>
        <PerformanceBadge indicator={perf.performanceIndicator} />
      </div>
      {perf.performanceDisclaimer && <p className="parent-disclaimer">{perf.performanceDisclaimer}</p>}
    </section>

    {learning && learning.classesRecorded > 0 && (
      <section className="parent-report-section" aria-label="Weekly learning and attendance summary">
        <h3>Weekly learning &amp; attendance summary</h3>
        <div className="analytics-mini-stats" style={{ marginBottom: 12 }}>
          <span><small>Classes logged</small><b>{learning.classesRecorded}</b></span>
          <span><small>Present</small><b>{learning.attendanceSummary?.present ?? 0}</b></span>
          <span><small>Late</small><b>{learning.attendanceSummary?.late ?? 0}</b></span>
          <span><small>Absent</small><b>{learning.attendanceSummary?.absent ?? 0}</b></span>
        </div>

        {Array.isArray(learning.topicsCovered) && learning.topicsCovered.length > 0 && (
          <div style={{ marginBottom: 10 }}>
            <small className="unified-subhead">Topics covered</small>
            <ul className="parent-remarks-list">
              {learning.topicsCovered.map((item, idx) => (
                <li key={`${item.date}:${idx}`}>
                  <b>{item.topic}</b> <small>({item.date} · {item.understanding})</small>
                  {item.description && <p>{item.description}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {learning.homeworkSummary?.total > 0 && (
          <p className="analytics-note" style={{ marginBottom: 8 }}>
            <b>Homework:</b> {learning.homeworkSummary.completed} completed, {learning.homeworkSummary.partiallyCompleted} partial, {learning.homeworkSummary.notCompleted} not completed ({learning.homeworkSummary.total} logged).
          </p>
        )}

        {((learning.strengths?.length > 0) || (learning.areasForImprovement?.length > 0)) && (
          <div className="unified-insights-grid">
            {learning.strengths?.length > 0 && (
              <div className="unified-insight-box insight-good">
                <small>Strengths</small>
                <ul>{learning.strengths.map((text, idx) => <li key={idx}>{text}</li>)}</ul>
              </div>
            )}
            {learning.areasForImprovement?.length > 0 && (
              <div className="unified-insight-box insight-warn">
                <small>Areas for improvement</small>
                <ul>{learning.areasForImprovement.map((text, idx) => <li key={idx}>{text}</li>)}</ul>
              </div>
            )}
          </div>
        )}
      </section>
    )}

    <section className="parent-report-section" aria-label="Assessment details">
      <h3>Assessment details</h3>
      {assessments.length === 0 ? (
        <div className="parent-report-empty">
          No assessments were recorded for this enrollment during {report.weekStartDate} to {report.weekEndDate}.
        </div>
      ) : <>
        <div className="parent-assessment-table-wrap">
          <table className="parent-assessment-table">
            <thead>
              <tr>
                <th>ASSESSMENT</th>
                <th>TYPE</th>
                <th>DATE</th>
                <th>MARKS</th>
                <th>PERCENTAGE</th>
                <th>ATTENDANCE</th>
                <th>REMARKS</th>
              </tr>
            </thead>
            <tbody>
              {assessments.map((item, index) => {
                const isAbsent = item.resultStatus === 'absent'
                const isInvalid = !item.valid
                return <tr key={item.resultId || `${item.assessmentId}:${index}`}>
                  <td><b>{display(item.title)}</b></td>
                  <td>{display(item.assessmentType)}</td>
                  <td className="report-nowrap">{display(item.assessmentDate)}</td>
                  <td className="report-nowrap">
                    {isAbsent || isInvalid
                      ? <span className="report-unavailable">Unavailable</span>
                      : `${formatMarks(item.obtainedMarks)} / ${formatMarks(item.totalMarks)}`}
                  </td>
                  <td className="report-nowrap">
                    {isAbsent || isInvalid
                      ? <span className="report-unavailable">Unavailable</span>
                      : formatPercent(item.percentage)}
                  </td>
                  <td>
                    <span className={`status-pill ${isAbsent ? 'status-amber' : isInvalid ? 'status-neutral' : 'status-active'}`}>
                      {isAbsent ? 'Absent' : isInvalid ? 'Invalid' : 'Present'}
                    </span>
                  </td>
                  <td className="report-remarks-cell">{item.remarks || '—'}</td>
                </tr>
              })}
            </tbody>
          </table>
        </div>

        <div className="parent-assessment-cards" role="list">
          {assessments.map((item, index) => {
            const isAbsent = item.resultStatus === 'absent'
            const isInvalid = !item.valid
            return <div className="parent-assessment-card" role="listitem" key={item.resultId || `${item.assessmentId}:m:${index}`}>
              <div className="parent-assessment-card-top">
                <div>
                  <b>{display(item.title)}</b>
                  <small>{display(item.assessmentType)} · {display(item.assessmentDate)}</small>
                </div>
                <span className={`status-pill ${isAbsent ? 'status-amber' : isInvalid ? 'status-neutral' : 'status-active'}`}>
                  {isAbsent ? 'Absent' : isInvalid ? 'Invalid' : 'Present'}
                </span>
              </div>
              <div className="parent-assessment-card-scores">
                <span>
                  <small>Marks</small>
                  <b>{isAbsent || isInvalid ? 'Unavailable' : `${formatMarks(item.obtainedMarks)} / ${formatMarks(item.totalMarks)}`}</b>
                </span>
                <span>
                  <small>Percentage</small>
                  <b>{isAbsent || isInvalid ? 'Unavailable' : formatPercent(item.percentage)}</b>
                </span>
              </div>
              {item.remarks && <p className="parent-assessment-card-remarks">{item.remarks}</p>}
            </div>
          })}
        </div>
      </>}
    </section>

    {remarksList.length > 0 && <section className="parent-report-section" aria-label="Assessment remarks">
      <h3><MessageSquareText size={15} /> Remarks from weekly assessments</h3>
      <ul className="parent-remarks-list">
        {remarksList.map((entry, index) => (
          <li key={`${entry.assessmentId}:${index}`}>
            <b>{entry.title}</b> <small>({entry.assessmentDate})</small>
            <p>{entry.remarks}</p>
          </li>
        ))}
      </ul>
    </section>}

    <section className="parent-report-section" aria-label="Overall instructor feedback">
      <h3>Overall weekly feedback</h3>
      {editable ? <label className="field-block parent-feedback-field">
        <span>Add constructive, parent-friendly feedback (optional, max 2000 characters)</span>
        <textarea
          rows="3"
          maxLength={2000}
          value={currentFeedback}
          onChange={(event) => onFeedbackChange?.(event.target.value)}
          placeholder="Share strengths, areas to focus on, and encouragement for the upcoming week…"
        />
      </label> : currentFeedback ? (
        <div className="parent-feedback-box">{currentFeedback}</div>
      ) : (
        <p className="report-muted">No overall weekly feedback message was added for this report.</p>
      )}
    </section>

    {showStatusHistory && Array.isArray(report.statusHistory) && report.statusHistory.length > 0 && (
      <section className="parent-report-section parent-history-section" aria-label="Report status history">
        <h3>Status history</h3>
        <ul className="report-status-timeline">
          {report.statusHistory.map((item, index) => (
            <li key={`${item.changedAt}:${index}`}>
              <ReportStatusBadge status={item.status} />
              <div className="timeline-copy">
                <b>{item.note || `Status set to ${item.status}`}</b>
                <small>{formatTimestamp(item.changedAt)}</small>
              </div>
            </li>
          ))}
        </ul>
      </section>
    )}
  </article>
}
