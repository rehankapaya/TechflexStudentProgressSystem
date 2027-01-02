import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileText,
  Lock,
  RefreshCw,
  Save,
  Search,
  Send,
  UserCheck,
} from 'lucide-react'
import toast from 'react-hot-toast'
import PageHeader from '../components/common/PageHeader'
import Loading from '../components/common/Loading'
import StatCard from '../components/dashboard/StatCard'
import ParentReportPreview from '../components/weekly-reports/ParentReportPreview'
import ReportStatusBadge from '../components/weekly-reports/ReportStatusBadge'
import WeeklyReportGenerator from '../components/weekly-reports/WeeklyReportGenerator'
import { fetchCoursesAndBatches } from '../services/catalogService'
import {
  fetchWeeklyReportById,
  fetchWeeklyReports,
  updateWeeklyReport,
} from '../services/weeklyReportService'
import {
  canEditReportStatus,
  REPORT_STATUSES,
} from '../../netlify/functions-shared/weekly-report-config.mjs'

const EMPTY_LIST = {
  reports: [],
  filterOptions: { courses: [], batches: [], weeks: [] },
  scope: { role: '', mode: '' },
  defaultPeriod: { weekStartDate: '', weekEndDate: '' },
}
const EMPTY_CATALOG = { courses: [], batches: [], statusWarnings: [], dataWarnings: [] }

function display(value) {
  return value === null || value === undefined || value === '' ? '—' : value
}

export default function WeeklyParentReports() {
  const [searchParams, setSearchParams] = useSearchParams()
  const activeReportId = searchParams.get('reportId') || ''
  const activeTab = searchParams.get('tab') === 'generate' ? 'generate' : 'listing'

  const [listData, setListData] = useState(EMPTY_LIST)
  const [catalog, setCatalog] = useState(EMPTY_CATALOG)
  const [selectedReport, setSelectedReport] = useState(null)
  const [feedbackDraft, setFeedbackDraft] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)

  const [search, setSearch] = useState('')
  const [courseFilter, setCourseFilter] = useState('')
  const [batchFilter, setBatchFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [weekFilter, setWeekFilter] = useState('')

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
    let active = true
    Promise.resolve()
      .then(() => {
        if (!active) return null
        setLoading(true)
        setError('')
        if (activeReportId) {
          return fetchWeeklyReportById(activeReportId).then((data) => ({ kind: 'detail', data }))
        }
        return Promise.all([
          fetchWeeklyReports(),
          fetchCoursesAndBatches(),
        ]).then(([reportsResult, catalogResult]) => ({
          kind: 'listing',
          reportsResult,
          catalogResult,
        }))
      })
      .then((payload) => {
        if (!active || !payload) return
        if (payload.kind === 'detail') {
          setSelectedReport(payload.data.report)
          setFeedbackDraft(payload.data.report.instructorFeedback || '')
        } else {
          setListData(payload.reportsResult)
          setCatalog(payload.catalogResult)
          setSelectedReport(null)
        }
      })
      .catch((requestError) => {
        if (!active) return
        setError(requestError.message || 'Unable to load weekly parent reports.')
        if (activeReportId) setSelectedReport(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [activeReportId, refreshTick])

  const filteredReports = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return listData.reports.filter((report) => {
      const matchesSearch = !query
        || String(report.studentName || '').toLocaleLowerCase().includes(query)
        || String(report.studentId || '').toLocaleLowerCase().includes(query)
      const matchesCourse = !courseFilter || report.courseName === courseFilter
      const matchesBatch = !batchFilter || report.batchId === batchFilter
      const matchesStatus = !statusFilter || report.status === statusFilter
      const matchesWeek = !weekFilter || `${report.weekStartDate}|${report.weekEndDate}` === weekFilter
      return matchesSearch && matchesCourse && matchesBatch && matchesStatus && matchesWeek
    })
  }, [batchFilter, courseFilter, listData.reports, search, statusFilter, weekFilter])

  const statusCounts = useMemo(() => ({
    total: listData.reports.length,
    editable: listData.reports.filter((report) => report.status === 'draft' || report.status === 'generated').length,
    approved: listData.reports.filter((report) => report.status === 'approved').length,
    sent: listData.reports.filter((report) => report.status === 'sent').length,
  }), [listData.reports])

  async function saveUpdate({ status, confirmMessage }) {
    if (!selectedReport) return
    if (confirmMessage && !window.confirm(confirmMessage)) return
    setSaving(true)
    try {
      const payload = {
        reportId: selectedReport.reportId,
        instructorFeedback: feedbackDraft,
      }
      if (status) payload.status = status
      const result = await updateWeeklyReport(payload)
      setSelectedReport(result.report)
      setFeedbackDraft(result.report.instructorFeedback || '')
      toast.success(
        status === 'approved'
          ? 'Weekly parent report approved and locked.'
          : 'Weekly parent report updated.',
      )
    } catch (saveError) {
      toast.error(saveError.message || 'Unable to update report.')
    } finally {
      setSaving(false)
    }
  }

  if (activeReportId) {
    const isEditable = selectedReport && canEditReportStatus(selectedReport.status)
    return <>
      <PageHeader
        eyebrow="WEEKLY PARENT REPORTS"
        title={selectedReport?.studentName ? `${selectedReport.studentName} — Weekly report` : 'Weekly report preview'}
        description="Mobile-friendly parent report preview with status workflow and weekly feedback."
        actions={<>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => updateParams({ reportId: '' })}
          >
            <ArrowLeft size={15} /> Back to reports
          </button>
          <button className="button button-secondary" type="button" onClick={reload} disabled={loading || saving}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
          </button>
        </>}
      />

      {error ? <section className="panel student-error" role="alert">
        <div className="empty-illustration"><AlertTriangle size={25} /></div>
        <h2>Weekly report could not be loaded</h2>
        <p>{error}</p>
        <div className="report-error-actions">
          <button className="button button-secondary" type="button" onClick={() => updateParams({ reportId: '' })}>Back to reports</button>
          <button className="button button-primary" type="button" onClick={reload}>Try again</button>
        </div>
      </section> : loading ? <Loading label="Loading weekly parent report…" /> : selectedReport ? (
        <div className="weekly-detail-layout">
          <div className="panel weekly-action-bar">
            <div className="weekly-action-status">
              <ReportStatusBadge status={selectedReport.status} />
              <span>{isEditable
                ? 'Editable — save weekly feedback, update status, or approve when ready for Phase 2.6.'
                : 'This report is locked from ordinary editing. Sent status is reserved for Phase 2.6 WhatsApp delivery.'}</span>
            </div>
            {isEditable ? <div className="weekly-action-buttons">
              <button
                className="button button-secondary"
                type="button"
                disabled={saving}
                onClick={() => saveUpdate({ status: 'draft' })}
              >
                <Save size={14} /> Save Draft
              </button>
              <button
                className="button button-secondary"
                type="button"
                disabled={saving}
                onClick={() => saveUpdate({ status: 'generated' })}
              >
                <FileCheck2 size={14} /> Mark Generated
              </button>
              <button
                className="button button-success"
                type="button"
                disabled={saving}
                onClick={() => saveUpdate({
                  status: 'approved',
                  confirmMessage: 'Approve this weekly parent report? Approved reports are protected from ordinary editing and regeneration.',
                })}
              >
                <CheckCircle2 size={14} /> Approve Report
              </button>
            </div> : <span className="weekly-locked-chip"><Lock size={13} /> Protected</span>}
          </div>

          <ParentReportPreview
            report={selectedReport}
            editable={isEditable}
            feedbackValue={feedbackDraft}
            onFeedbackChange={setFeedbackDraft}
            showStatusHistory
          />
        </div>
      ) : null}
    </>
  }

  return <>
    <PageHeader
      eyebrow="COMMUNICATION"
      title="Weekly parent reports"
      description="Generate, review, save as drafts, and approve individual weekly student reports prepared for future WhatsApp delivery."
      actions={<button className="button button-secondary" type="button" onClick={reload} disabled={loading}>
        <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
      </button>}
    />

    {listData.scope?.mode === 'owned-reports' && !loading && !error && (
      <div className="report-scope-note" role="status">
        <UserCheck size={16} />
        <span>Showing only reports and eligible students within your instructor scope (assessments you created).</span>
      </div>
    )}

    <div className="weekly-tabs" role="tablist" aria-label="Weekly parent reports sections">
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'listing'}
        className={`weekly-tab ${activeTab === 'listing' ? 'weekly-tab-active' : ''}`}
        onClick={() => updateParams({ tab: '' })}
      >
        <FileText size={15} /> Saved reports &amp; history ({listData.reports.length})
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'generate'}
        className={`weekly-tab ${activeTab === 'generate' ? 'weekly-tab-active' : ''}`}
        onClick={() => updateParams({ tab: 'generate' })}
      >
        <ClipboardCheck size={15} /> Generate weekly reports
      </button>
    </div>

    {error ? <section className="panel student-error" role="alert">
      <div className="empty-illustration"><AlertTriangle size={25} /></div>
      <h2>Weekly parent reports could not be loaded</h2>
      <p>{error}</p>
      <button className="button button-primary" type="button" onClick={reload}>Try again</button>
    </section> : loading ? <Loading label="Loading weekly parent reports…" /> : activeTab === 'generate' ? (
      <WeeklyReportGenerator
        catalog={catalog}
        defaultPeriod={listData.defaultPeriod}
        onGenerated={() => reload()}
      />
    ) : <>
      <div className="weekly-stats-grid">
        <StatCard icon={FileText} label="Total reports" value={statusCounts.total} note="Saved snapshots" tint="blue" />
        <StatCard icon={Save} label="Draft / Generated" value={statusCounts.editable} note="Editable reports" tint="amber" />
        <StatCard icon={CheckCircle2} label="Approved" value={statusCounts.approved} note="Locked for delivery" tint="green" />
        <StatCard icon={Send} label="Sent" value={statusCounts.sent} note="Reserved for Phase 2.6" tint="purple" />
      </div>

      <section className="student-filters weekly-listing-filters" aria-label="Filter weekly parent reports">
        <label className="student-search">
          <Search size={16} />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search student name or ID"
            aria-label="Search weekly reports by student name or ID"
          />
        </label>
        <label>
          <span>Course</span>
          <select value={courseFilter} onChange={(event) => { setCourseFilter(event.target.value); setBatchFilter('') }}>
            <option value="">All courses</option>
            {listData.filterOptions.courses.map((course) => (
              <option key={course} value={course}>{course}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Batch</span>
          <select value={batchFilter} onChange={(event) => setBatchFilter(event.target.value)}>
            <option value="">All batches</option>
            {listData.filterOptions.batches
              .filter((batch) => !courseFilter || batch.courseName === courseFilter)
              .map((batch) => (
                <option key={batch.batchId} value={batch.batchId}>
                  {courseFilter ? batch.timeslot : `${batch.courseName} · ${batch.timeslot}`}
                </option>
              ))}
          </select>
        </label>
        <label>
          <span>Status</span>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="">All statuses</option>
            {REPORT_STATUSES.map((status) => (
              <option key={status} value={status}>{status.charAt(0).toUpperCase() + status.slice(1)}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Reporting week</span>
          <select value={weekFilter} onChange={(event) => setWeekFilter(event.target.value)}>
            <option value="">All weeks</option>
            {listData.filterOptions.weeks.map((week) => {
              const value = `${week.weekStartDate}|${week.weekEndDate}`
              return <option key={value} value={value}>{week.weekStartDate} → {week.weekEndDate}</option>
            })}
          </select>
        </label>
      </section>

      <section className="panel student-directory report-listing-panel">
        <div className="table-toolbar">
          <div>
            <b>Weekly parent report history</b>
            <small>{filteredReports.length} of {listData.reports.length} report snapshot(s)</small>
          </div>
          <span className="status-pill status-neutral">{filteredReports.length} SHOWN</span>
        </div>

        {listData.reports.length === 0 ? <div className="empty-card weekly-inner-empty">
          <div className="empty-illustration"><FileText size={26} /></div>
          <span className="status-pill status-blue">NO REPORTS SAVED YET</span>
          <h2>Create your first weekly parent report</h2>
          <p>Switch to Generate weekly reports to preview and save individual reports for a reporting week.</p>
          <button
            className="button button-primary"
            type="button"
            onClick={() => updateParams({ tab: 'generate' })}
          >
            Generate weekly reports <ArrowRight size={14} />
          </button>
        </div> : filteredReports.length === 0 ? (
          <div className="student-no-results">No weekly reports match the current search and filters.</div>
        ) : <div className="table-scroll">
          <table className="report-listing-table">
            <thead>
              <tr>
                <th>STUDENT</th>
                <th>COURSE</th>
                <th>BATCH / TIMESLOT</th>
                <th>REPORTING WEEK</th>
                <th>AVERAGE</th>
                <th>STATUS</th>
                <th>ACTION</th>
              </tr>
            </thead>
            <tbody>
              {filteredReports.map((report) => (
                <tr key={report.reportId}>
                  <td>
                    <div className="student-identity">
                      <b>{display(report.studentName)}</b>
                      <small>{display(report.studentId)}</small>
                    </div>
                  </td>
                  <td>{display(report.courseName)}</td>
                  <td>{display(report.timeslot)}</td>
                  <td className="report-nowrap">{report.weekStartDate} → {report.weekEndDate}</td>
                  <td className="report-nowrap">
                    <b>{report.performanceSummary?.displayAverage || 'Not enough assessment data'}</b>
                  </td>
                  <td><ReportStatusBadge status={report.status} /></td>
                  <td>
                    <button
                      className="button button-secondary report-view-button"
                      type="button"
                      onClick={() => updateParams({ reportId: report.reportId })}
                    >
                      Open <ArrowRight size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>}
      </section>
    </>}
  </>
}
