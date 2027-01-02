import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  Layers,
  LoaderCircle,
  MessageCircle,
  RefreshCw,
  Search,
  UserCheck,
  XCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'
import PageHeader from '../components/common/PageHeader'
import Loading from '../components/common/Loading'
import StatCard from '../components/dashboard/StatCard'
import DeliveryStatusBadge from '../components/whatsapp/DeliveryStatusBadge'
import WhatsAppWorkflowPanel from '../components/whatsapp/WhatsAppWorkflowPanel'
import {
  DELIVERY_STATUSES,
  DELIVERY_STATUS_META,
  MANUAL_WORKFLOW_INSTRUCTION,
} from '../../netlify/functions-shared/whatsapp-delivery-config.mjs'
import {
  fetchWhatsAppDashboard,
  runWhatsAppDeliveryAction,
} from '../services/whatsappDeliveryService'
import { downloadWeeklyReportPdf } from '../utils/weeklyReportPdf'

const EMPTY_DATA = {
  rows: [],
  summary: {
    total: 0,
    pending: 0,
    pdfGenerated: 0,
    whatsappOpened: 0,
    manuallyConfirmed: 0,
    failed: 0,
    invalidContacts: 0,
  },
  filterOptions: { courses: [], batches: [], weeks: [] },
  scope: { role: '', mode: '' },
}

export default function WhatsAppDelivery() {
  const [searchParams, setSearchParams] = useSearchParams()
  const activeReportId = searchParams.get('reportId') || ''
  const isBatchMode = searchParams.get('mode') === 'batch'

  const [data, setData] = useState(EMPTY_DATA)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshTick, setRefreshTick] = useState(0)

  const [search, setSearch] = useState('')
  const [courseFilter, setCourseFilter] = useState('')
  const [weekFilter, setWeekFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [batchIndex, setBatchIndex] = useState(0)
  const [openingReportId, setOpeningReportId] = useState('')

  const reload = useCallback(() => {
    setRefreshTick((tick) => tick + 1)
  }, [])

  const updateParams = useCallback((updates) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(updates)) {
      if (value) next.set(key, value)
      else next.delete(key)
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
        return fetchWhatsAppDashboard()
      })
      .then((result) => {
        if (active && result) setData(result)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to load WhatsApp delivery dashboard.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [refreshTick])

  const filteredRows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return data.rows.filter((row) => {
      const report = row.report
      const matchesSearch = !query
        || String(report.studentName || '').toLocaleLowerCase().includes(query)
        || String(report.studentId || '').toLocaleLowerCase().includes(query)
      const matchesCourse = !courseFilter || report.courseName === courseFilter
      const matchesWeek = !weekFilter || `${report.weekStartDate}|${report.weekEndDate}` === weekFilter
      const matchesStatus = !statusFilter || row.deliveryStatus === statusFilter
      return matchesSearch && matchesCourse && matchesWeek && matchesStatus
    })
  }, [courseFilter, data.rows, search, statusFilter, weekFilter])

  const batchRows = useMemo(() => filteredRows, [filteredRows])
  const batchStats = useMemo(() => ({
    remaining: batchRows.filter((row) => !['manually_confirmed', 'failed'].includes(row.deliveryStatus)).length,
    completed: batchRows.filter((row) => row.deliveryStatus === 'manually_confirmed').length,
    failed: batchRows.filter((row) => row.deliveryStatus === 'failed').length,
  }), [batchRows])

  const activeRow = activeReportId ? data.rows.find((row) => row.reportId === activeReportId) || null : null
  const currentBatchRow = batchRows[Math.min(batchIndex, Math.max(0, batchRows.length - 1))] || null

  function advanceBatch() {
    if (batchRows.length === 0) return
    const nextPendingIndex = batchRows.findIndex((row, idx) => (
      idx > batchIndex && !['manually_confirmed', 'failed'].includes(row.deliveryStatus)
    ))
    if (nextPendingIndex !== -1) {
      setBatchIndex(nextPendingIndex)
      return
    }
    const firstPending = batchRows.findIndex((row) => !['manually_confirmed', 'failed'].includes(row.deliveryStatus))
    if (firstPending !== -1) setBatchIndex(firstPending)
  }

  async function quickDownloadPdf(row) {
    try {
      const filename = downloadWeeklyReportPdf(row.report)
      await runWhatsAppDeliveryAction({
        action: 'mark_pdf_generated',
        reportId: row.reportId,
      })
      toast.success(`Downloaded ${filename}`)
      reload()
    } catch (downloadError) {
      toast.error(downloadError.message || 'Unable to generate PDF.')
    }
  }

  async function quickSendToWhatsApp(row) {
    if (!row.contact.isValid) {
      toast.error(row.contact.error || 'Parent phone number is missing or invalid.')
      return
    }
    setOpeningReportId(row.reportId)
    const waWindow = window.open('', '_blank')
    if (waWindow) waWindow.opener = null
    try {
      const result = await runWhatsAppDeliveryAction({
        action: 'prepare_whatsapp',
        reportId: row.reportId,
        generateLink: true,
      })
      if (!result.whatsappUrl) {
        throw new Error('Unable to generate WhatsApp Click-to-Chat link.')
      }
      if (waWindow && !waWindow.closed) {
        waWindow.location.href = result.whatsappUrl
      } else {
        window.open(result.whatsappUrl, '_blank', 'noopener,noreferrer')
      }
      await runWhatsAppDeliveryAction({
        action: 'mark_opened',
        reportId: row.reportId,
      })
      toast.success('WhatsApp opened. Attach the downloaded PDF and press Send manually.')
      reload()
    } catch (sendError) {
      if (waWindow && !waWindow.closed) waWindow.close()
      toast.error(sendError.message || 'Unable to open WhatsApp.')
    } finally {
      setOpeningReportId('')
    }
  }

  if (activeReportId && !loading && !error) {
    return <>
      <PageHeader
        eyebrow="WHATSAPP DELIVERY"
        title="Send weekly parent report"
        description="Free WhatsApp Click-to-Chat workflow. No paid API or automated sending is used."
        actions={<>
          <button className="button button-secondary" type="button" onClick={() => updateParams({ reportId: '' })}>
            <ArrowLeft size={15} /> Back to dashboard
          </button>
          <button className="button button-secondary" type="button" onClick={reload} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
          </button>
        </>}
      />
      {activeRow ? (
        <WhatsAppWorkflowPanel row={activeRow} onUpdated={reload} />
      ) : (
        <section className="panel student-error" role="alert">
          <div className="empty-illustration"><AlertTriangle size={25} /></div>
          <h2>Approved report not found</h2>
          <p>This report may not exist, may not be approved yet, or may be outside your permitted scope.</p>
          <button className="button button-primary" type="button" onClick={() => updateParams({ reportId: '' })}>
            Return to dashboard
          </button>
        </section>
      )}
    </>
  }

  return <>
    <PageHeader
      eyebrow="FREE MESSAGING WORKFLOW"
      title="WhatsApp delivery"
      description="Prepare PDFs, generate secure expiring parent links, and open WhatsApp Click-to-Chat for approved weekly reports."
      actions={<>
        <button
          className="button button-secondary"
          type="button"
          onClick={() => updateParams({ mode: isBatchMode ? '' : 'batch', reportId: '' })}
          disabled={filteredRows.length === 0 && !isBatchMode}
        >
          <Layers size={15} /> {isBatchMode ? 'Exit batch mode' : 'Batch processing'}
        </button>
        <button className="button button-secondary" type="button" onClick={reload} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
        </button>
      </>}
    />

    <div className="wa-instruction-banner" role="note">
      <MessageCircle size={17} />
      <span><b>Free Click-to-Chat workflow:</b> {MANUAL_WORKFLOW_INSTRUCTION}</span>
    </div>

    {data.scope?.mode === 'shared' && !loading && !error && (
      <div className="report-scope-note" role="status">
        <UserCheck size={16} />
        <span>Shared delivery board — everyone sees who already opened or manually confirmed WhatsApp reports to prevent double-sending.</span>
      </div>
    )}

    {error ? <section className="panel student-error" role="alert">
      <div className="empty-illustration"><AlertTriangle size={25} /></div>
      <h2>WhatsApp delivery dashboard could not be loaded</h2>
      <p>{error}</p>
      <button className="button button-primary" type="button" onClick={reload}>Try again</button>
    </section> : loading ? <Loading label="Loading approved reports and delivery status…" /> : (
      <>
        <div className="weekly-stats-grid">
          <StatCard icon={ClipboardList} label="Approved reports" value={data.summary.total} note="Eligible for WhatsApp" tint="blue" />
          <StatCard icon={MessageCircle} label="Opened (unconfirmed)" value={data.summary.whatsappOpened} note="Waiting confirmation" tint="amber" />
          <StatCard icon={CheckCircle2} label="Manually confirmed" value={data.summary.manuallyConfirmed} note="Not API-verified" tint="green" />
          <StatCard icon={XCircle} label="Failed / invalid phone" value={`${data.summary.failed} / ${data.summary.invalidContacts}`} note="Needs attention" tint="rose" />
        </div>

        <section className="student-filters weekly-listing-filters" aria-label="Filter approved reports for WhatsApp delivery">
          <label className="student-search">
            <Search size={16} />
            <input
              type="search"
              value={search}
              onChange={(event) => { setSearch(event.target.value); setBatchIndex(0) }}
              placeholder="Search student name or ID"
              aria-label="Search approved reports"
            />
          </label>
          <label>
            <span>Course</span>
            <select value={courseFilter} onChange={(event) => { setCourseFilter(event.target.value); setBatchIndex(0) }}>
              <option value="">All courses</option>
              {data.filterOptions.courses.map((course) => (
                <option key={course} value={course}>{course}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Reporting week</span>
            <select value={weekFilter} onChange={(event) => { setWeekFilter(event.target.value); setBatchIndex(0) }}>
              <option value="">All weeks</option>
              {data.filterOptions.weeks.map((week) => {
                const value = `${week.weekStartDate}|${week.weekEndDate}`
                return <option key={value} value={value}>{week.weekStartDate} → {week.weekEndDate}</option>
              })}
            </select>
          </label>
          <label>
            <span>Delivery status</span>
            <select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setBatchIndex(0) }}>
              <option value="">All statuses</option>
              {DELIVERY_STATUSES.map((status) => (
                <option key={status} value={status}>{DELIVERY_STATUS_META[status].label}</option>
              ))}
            </select>
          </label>
        </section>

        {isBatchMode ? (
          <div className="wa-batch-stack">
            <section className="panel wa-batch-progress">
              <div>
                <span className="eyebrow">BATCH QUEUE (ONE PARENT AT A TIME)</span>
                <h2>{batchRows.length} report(s) in filtered queue</h2>
                <small>Each WhatsApp conversation is opened manually by you. Multiple windows are never opened automatically.</small>
              </div>
              <div className="wa-batch-counters">
                <span><b>{batchStats.remaining}</b><small>Remaining</small></span>
                <span className="wa-count-green"><b>{batchStats.completed}</b><small>Confirmed</small></span>
                <span className="wa-count-red"><b>{batchStats.failed}</b><small>Failed</small></span>
              </div>
            </section>

            {currentBatchRow ? (
              <>
                <div className="wa-batch-nav">
                  <button
                    className="button button-secondary"
                    type="button"
                    disabled={batchIndex <= 0}
                    onClick={() => setBatchIndex((idx) => Math.max(0, idx - 1))}
                  >
                    Previous
                  </button>
                  <small>Report {Math.min(batchIndex + 1, batchRows.length)} of {batchRows.length}</small>
                  <button
                    className="button button-secondary"
                    type="button"
                    disabled={batchIndex >= batchRows.length - 1}
                    onClick={() => setBatchIndex((idx) => Math.min(batchRows.length - 1, idx + 1))}
                  >
                    Next
                  </button>
                </div>
                <WhatsAppWorkflowPanel
                  key={currentBatchRow.reportId}
                  row={currentBatchRow}
                  onUpdated={reload}
                  onNextInBatch={advanceBatch}
                />
              </>
            ) : (
              <section className="panel assessment-inline-empty">No approved reports match the current batch filters.</section>
            )}
          </div>
        ) : (
          <section className="panel student-directory report-listing-panel">
            <div className="table-toolbar">
              <div>
                <b>Approved reports ready for delivery</b>
                <small>{filteredRows.length} of {data.rows.length} approved report(s) · parent phone numbers masked in listings</small>
              </div>
              <span className="status-pill status-neutral">{filteredRows.length} SHOWN</span>
            </div>

            {data.rows.length === 0 ? <div className="empty-card weekly-inner-empty">
              <div className="empty-illustration"><MessageCircle size={26} /></div>
              <span className="status-pill status-blue">NO APPROVED REPORTS YET</span>
              <h2>Approve weekly parent reports first</h2>
              <p>Only approved weekly parent report snapshots appear here for PDF download, secure parent links, and free WhatsApp Click-to-Chat.</p>
            </div> : filteredRows.length === 0 ? (
              <div className="student-no-results">No approved reports match your search and filter criteria.</div>
            ) : <div className="table-scroll">
              <table className="report-listing-table">
                <thead>
                  <tr>
                    <th>STUDENT</th>
                    <th>COURSE &amp; BATCH</th>
                    <th>WEEK</th>
                    <th>PARENT PHONE</th>
                    <th>PDF</th>
                    <th>DELIVERY STATUS</th>
                    <th>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((row) => (
                    <tr key={row.reportId}>
                      <td>
                        <div className="student-identity">
                          <b>{row.report.studentName || '—'}</b>
                          <small>{row.report.studentId || '—'}</small>
                        </div>
                      </td>
                      <td>
                        <div className="student-identity">
                          <b>{row.report.courseName || '—'}</b>
                          <small>{row.report.timeslot || '—'}</small>
                        </div>
                      </td>
                      <td className="report-nowrap">{row.report.weekStartDate} → {row.report.weekEndDate}</td>
                      <td>
                        {row.contact.isValid ? (
                          <span className="status-pill status-active" title="Validated Pakistani mobile number">
                            {row.contact.maskedNumber}
                          </span>
                        ) : (
                          <span className="status-pill status-danger" title={row.contact.error}>
                            Invalid / missing
                          </span>
                        )}
                      </td>
                      <td>
                        <span className={`status-pill ${row.delivery?.pdfGeneratedAt ? 'status-blue' : 'status-neutral'}`}>
                          {row.delivery?.pdfGeneratedAt ? 'Generated' : 'Not yet'}
                        </span>
                      </td>
                      <td>
                        <div className="student-identity">
                          <DeliveryStatusBadge status={row.deliveryStatus} />
                          {row.deliveryStatus === 'manually_confirmed' && row.delivery?.confirmedByName && (
                            <small>Sent by {row.delivery.confirmedByName}</small>
                          )}
                          {row.deliveryStatus === 'whatsapp_opened' && row.delivery?.lastOpenedByName && (
                            <small className="report-latest-absent">Opened by {row.delivery.lastOpenedByName}</small>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="wa-row-actions">
                          <button
                            className="button button-secondary report-view-button"
                            type="button"
                            onClick={() => quickDownloadPdf(row)}
                            title="Download A4 PDF"
                          >
                            <Download size={13} /> PDF
                          </button>
                          <button
                            className="button button-success report-view-button"
                            type="button"
                            disabled={
                              !row.contact.isValid
                              || row.deliveryStatus === 'manually_confirmed'
                              || row.deliveryStatus === 'failed'
                              || openingReportId === row.reportId
                            }
                            onClick={() => quickSendToWhatsApp(row)}
                            title={
                              !row.contact.isValid
                                ? (row.contact.error || 'Invalid or missing parent phone number')
                                : row.deliveryStatus === 'manually_confirmed'
                                  ? 'Already manually confirmed'
                                  : row.deliveryStatus === 'failed'
                                    ? 'Open Details to retry failed delivery'
                                    : 'Prepare secure link and open WhatsApp Click-to-Chat'
                            }
                          >
                            {openingReportId === row.reportId
                              ? <LoaderCircle size={13} className="spin" />
                              : <MessageCircle size={13} />} Send to WhatsApp
                          </button>
                          <button
                            className="button button-secondary report-view-button"
                            type="button"
                            onClick={() => updateParams({ reportId: row.reportId })}
                          >
                            <ExternalLink size={13} /> Details
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>}
          </section>
        )}
      </>
    )}
  </>
}
