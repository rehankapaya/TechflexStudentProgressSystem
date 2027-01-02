import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowRight, FileClock, RefreshCw, Search } from 'lucide-react'
import PageHeader from '../components/common/PageHeader'
import Loading from '../components/common/Loading'
import ReportStatusBadge from '../components/weekly-reports/ReportStatusBadge'
import { fetchWeeklyReports } from '../services/weeklyReportService'
import { REPORT_STATUSES } from '../../netlify/functions-shared/weekly-report-config.mjs'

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

export default function ReportHistory() {
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [refreshTick, setRefreshTick] = useState(0)

  const reload = useCallback(() => {
    setRefreshTick((tick) => tick + 1)
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve()
      .then(() => {
        if (!active) return null
        setLoading(true)
        setError('')
        return fetchWeeklyReports()
      })
      .then((data) => {
        if (active && data) setReports(data.reports)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to load report history.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [refreshTick])

  const filteredReports = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return reports.filter((report) => {
      const matchesSearch = !query
        || String(report.studentName || '').toLocaleLowerCase().includes(query)
        || String(report.studentId || '').toLocaleLowerCase().includes(query)
        || String(report.courseName || '').toLocaleLowerCase().includes(query)
      const matchesStatus = !statusFilter || report.status === statusFilter
      return matchesSearch && matchesStatus
    })
  }, [reports, search, statusFilter])

  return <>
    <PageHeader
      eyebrow="AUDIT TRAIL"
      title="Report history"
      description="Review saved weekly parent report snapshots and their status workflow. WhatsApp delivery tracking will arrive in Phase 2.6."
      actions={<button className="button button-secondary" type="button" onClick={reload} disabled={loading}>
        <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
      </button>}
    />

    {error ? <section className="panel student-error" role="alert">
      <div className="empty-illustration"><AlertTriangle size={25} /></div>
      <h2>Report history could not be loaded</h2>
      <p>{error}</p>
      <button className="button button-primary" type="button" onClick={reload}>Try again</button>
    </section> : loading ? <Loading label="Loading report history…" /> : (
      <section className="panel history-panel">
        <div className="table-toolbar weekly-history-toolbar">
          <div>
            <b>Weekly parent report activity</b>
            <small>{filteredReports.length} of {reports.length} saved report(s)</small>
          </div>
          <div className="assessment-result-filters">
            <label className="table-search">
              <Search size={14} />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search student or course"
                aria-label="Search report history"
              />
            </label>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              aria-label="Filter report history by status"
            >
              <option value="">All statuses</option>
              {REPORT_STATUSES.map((status) => (
                <option key={status} value={status}>{status.charAt(0).toUpperCase() + status.slice(1)}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="table-scroll">
          <table className="report-listing-table">
            <thead>
              <tr>
                <th>REPORT</th>
                <th>STUDENT</th>
                <th>REPORTING WEEK</th>
                <th>UPDATED</th>
                <th>DELIVERY</th>
                <th>STATUS</th>
                <th>VIEW</th>
              </tr>
            </thead>
            <tbody>
              {filteredReports.length === 0 ? (
                <tr>
                  <td colSpan="7">
                    <div className="history-empty">
                      <FileClock size={23} />
                      <b>{reports.length === 0 ? 'No report history available' : 'No matching reports found'}</b>
                      <span>{reports.length === 0
                        ? 'Generate weekly parent reports to populate this audit trail.'
                        : 'Adjust your search or status filter to view other reports.'}</span>
                    </div>
                  </td>
                </tr>
              ) : filteredReports.map((report) => (
                <tr key={report.reportId}>
                  <td>
                    <div className="student-identity">
                      <b>{report.courseName || '—'}</b>
                      <small>{report.timeslot || '—'}</small>
                    </div>
                  </td>
                  <td>
                    <div className="student-identity">
                      <b>{report.studentName || '—'}</b>
                      <small>{report.studentId || '—'}</small>
                    </div>
                  </td>
                  <td className="report-nowrap">{report.weekStartDate} → {report.weekEndDate}</td>
                  <td className="report-nowrap">{formatTimestamp(report.updatedAt)}</td>
                  <td><span className="report-muted">{report.status === 'sent' ? 'Sent' : 'Pending (Phase 2.6)'}</span></td>
                  <td><ReportStatusBadge status={report.status} /></td>
                  <td>
                    <Link
                      className="button button-secondary report-view-button"
                      to={`/weekly-reports?reportId=${encodeURIComponent(report.reportId)}`}
                    >
                      Open <ArrowRight size={13} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    )}
  </>
}
