import { useMemo, useState } from 'react'
import { Eye, FilePlus2, LoaderCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  generateWeeklyReports,
  previewWeeklyReports,
} from '../../services/weeklyReportService'
import ParentReportPreview from './ParentReportPreview'
import ReportStatusBadge from './ReportStatusBadge'

function batchId(batch) {
  return JSON.stringify([batch.courseName, batch.timeslot])
}

function pairKey(item) {
  return JSON.stringify([item.sourceStudentKey, item.sourceEnrollmentKey])
}

export default function WeeklyReportGenerator({
  catalog,
  defaultPeriod,
  onGenerated,
}) {
  const [weekStartDate, setWeekStartDate] = useState(defaultPeriod?.weekStartDate || '')
  const [weekEndDate, setWeekEndDate] = useState(defaultPeriod?.weekEndDate || '')
  const [sourceCourseKey, setSourceCourseKey] = useState('')
  const [selectedBatchId, setSelectedBatchId] = useState('')
  const [targetStatus, setTargetStatus] = useState('draft')
  const [overwriteDrafts, setOverwriteDrafts] = useState(false)

  const [previews, setPreviews] = useState([])
  const [feedbackByKey, setFeedbackByKey] = useState({})
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [hasPreviewed, setHasPreviewed] = useState(false)
  const [summaryBanner, setSummaryBanner] = useState(null)

  const courses = useMemo(() => (catalog.courses || []).filter((course) => course.enrollmentCount !== null), [catalog.courses])
  const selectedCourse = courses.find((course) => course.sourceCourseKey === sourceCourseKey)
  const availableBatches = useMemo(() => (catalog.batches || []).filter((batch) => (
    selectedCourse && batch.courseName === selectedCourse.name
  )), [catalog.batches, selectedCourse])
  const selectedBatch = availableBatches.find((batch) => batchId(batch) === selectedBatchId)

  function buildPayload() {
    return {
      weekStartDate,
      weekEndDate,
      sourceCourseKey: selectedCourse?.sourceCourseKey || '',
      courseName: selectedCourse?.name || '',
      timeslot: selectedBatch?.timeslot || '',
      batchId: selectedBatchId,
      status: targetStatus,
      overwriteDrafts,
    }
  }

  function validateForm() {
    if (!weekStartDate || !weekEndDate) return 'Select both week start and end dates.'
    if (weekStartDate > weekEndDate) return 'Week start date cannot be after week end date.'
    if (!selectedCourse) return 'Select a course.'
    if (!selectedBatch) return 'Select a batch / timeslot.'
    return ''
  }

  async function handlePreview(event) {
    event?.preventDefault()
    const message = validateForm()
    if (message) {
      setError(message)
      return
    }
    setLoadingPreview(true)
    setError('')
    setSummaryBanner(null)
    try {
      const result = await previewWeeklyReports(buildPayload())
      setPreviews(result.previews)
      setHasPreviewed(true)
      const nextFeedback = {}
      for (const item of result.previews) {
        const key = pairKey(item)
        nextFeedback[key] = item.instructorFeedback || ''
      }
      setFeedbackByKey(nextFeedback)
    } catch (requestError) {
      setError(requestError.message || 'Unable to preview weekly reports.')
    } finally {
      setLoadingPreview(false)
    }
  }

  async function handleGenerate() {
    const message = validateForm()
    if (message) {
      setError(message)
      return
    }
    setSaving(true)
    setError('')
    setSummaryBanner(null)
    try {
      const result = await generateWeeklyReports({
        ...buildPayload(),
        feedbackByKey,
      })
      setSummaryBanner({
        created: result.created,
        updated: result.updated,
        skipped: result.skipped,
      })
      toast.success(`Saved ${result.created} new and updated ${result.updated} draft report(s).`)
      onGenerated?.(result)
      // Refresh preview state so status badges and skip notices match Firestore.
      const refreshed = await previewWeeklyReports(buildPayload())
      setPreviews(refreshed.previews)
      setHasPreviewed(true)
    } catch (saveError) {
      setError(saveError.message || 'Unable to save weekly reports.')
      toast.error(saveError.message || 'Unable to save weekly reports.')
    } finally {
      setSaving(false)
    }
  }

  return <section className="weekly-generator-stack">
    <form className="panel assessment-form" onSubmit={handlePreview} noValidate>
      <div className="panel-heading">
        <div>
          <span className="eyebrow">REPORT GENERATION</span>
          <h2>Generate weekly parent reports</h2>
        </div>
        <span className="status-pill status-blue">SAVED TO PULSE</span>
      </div>

      <div className="weekly-gen-fields">
        <label className="field-block">
          <span>Week start date</span>
          <input
            className="assessment-input"
            type="date"
            value={weekStartDate}
            onChange={(event) => {
              setWeekStartDate(event.target.value)
              setHasPreviewed(false)
              setSummaryBanner(null)
            }}
            required
          />
        </label>
        <label className="field-block">
          <span>Week end date</span>
          <input
            className="assessment-input"
            type="date"
            value={weekEndDate}
            onChange={(event) => {
              setWeekEndDate(event.target.value)
              setHasPreviewed(false)
              setSummaryBanner(null)
            }}
            required
          />
        </label>
        <label className="field-block">
          <span>Course</span>
          <select
            value={sourceCourseKey}
            onChange={(event) => {
              setSourceCourseKey(event.target.value)
              setSelectedBatchId('')
              setPreviews([])
              setHasPreviewed(false)
              setSummaryBanner(null)
            }}
            required
          >
            <option value="">Select a course</option>
            {courses.map((course) => (
              <option key={course.sourceCourseKey} value={course.sourceCourseKey}>
                {course.name.trim()}
              </option>
            ))}
          </select>
        </label>
        <label className="field-block">
          <span>Batch / timeslot</span>
          <select
            value={selectedBatchId}
            onChange={(event) => {
              setSelectedBatchId(event.target.value)
              setPreviews([])
              setHasPreviewed(false)
              setSummaryBanner(null)
            }}
            disabled={!selectedCourse}
            required
          >
            <option value="">Select a batch</option>
            {availableBatches.map((batch) => (
              <option key={batchId(batch)} value={batchId(batch)}>
                {batch.timeslot}
              </option>
            ))}
          </select>
        </label>
        <label className="field-block">
          <span>Save status</span>
          <select
            value={targetStatus}
            onChange={(event) => setTargetStatus(event.target.value)}
          >
            <option value="draft">Draft</option>
            <option value="generated">Generated (ready for review)</option>
          </select>
        </label>
      </div>

      <label className="weekly-checkbox-row">
        <input
          type="checkbox"
          checked={overwriteDrafts}
          onChange={(event) => {
            setOverwriteDrafts(event.target.checked)
            setHasPreviewed(false)
          }}
        />
        <span>Regenerate existing Draft / Generated reports (Approved and Sent reports are always protected and never overwritten)</span>
      </label>

      {error && <p className="form-error-message" role="alert">{error}</p>}

      {summaryBanner && <div className="weekly-summary-banner" role="status">
        <b>Generation complete:</b> {summaryBanner.created} created, {summaryBanner.updated} regenerated, {summaryBanner.skipped.length} skipped.
        {summaryBanner.skipped.length > 0 && (
          <small>
            {summaryBanner.skipped.map((item) => `${item.studentName || 'Student'}: ${item.reason}`).join(' · ')}
          </small>
        )}
      </div>}

      <div className="assessment-submit-row">
        <small>Reports are generated from live source enrollments and Pulse assessments. No parent contact numbers are stored or returned.</small>
        <div className="weekly-gen-actions">
          <button className="button button-secondary" type="submit" disabled={loadingPreview || saving}>
            {loadingPreview ? <LoaderCircle size={15} className="spin" /> : <Eye size={15} />} Preview reports
          </button>
          <button
            className="button button-primary"
            type="button"
            onClick={handleGenerate}
            disabled={saving || loadingPreview || !selectedBatch}
          >
            {saving ? <LoaderCircle size={15} className="spin" /> : <FilePlus2 size={15} />}
            {saving ? 'Saving…' : `Save as ${targetStatus === 'draft' ? 'Draft' : 'Generated'}`}
          </button>
        </div>
      </div>
    </form>

    {hasPreviewed && (previews.length === 0 ? (
      <section className="panel assessment-inline-empty">
        No eligible students within your permitted scope were found for this course and batch.
      </section>
    ) : <div className="weekly-preview-list">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">PREVIEW</span>
          <h2>{previews.length} eligible report preview(s)</h2>
        </div>
        <span className="status-pill status-neutral">{weekStartDate} → {weekEndDate}</span>
      </div>

      {previews.map((item) => {
        const key = pairKey(item)
        return <div className="weekly-preview-wrapper" key={item.reportId}>
          <div className="weekly-preview-meta">
            <span>
              <b>{item.studentName || '—'}</b> · {item.studentId || '—'}
            </span>
            <div className="weekly-preview-badges">
              {item.existingStatus ? (
                <>
                  <small>Existing:</small>
                  <ReportStatusBadge status={item.existingStatus} />
                </>
              ) : (
                <span className="status-pill status-blue">New report</span>
              )}
              {!item.canSave && item.skipReason && (
                <span className="status-pill status-amber">{item.skipReason}</span>
              )}
            </div>
          </div>
          <ParentReportPreview
            report={item}
            editable={item.canSave}
            feedbackValue={feedbackByKey[key] ?? ''}
            onFeedbackChange={(value) => setFeedbackByKey((current) => ({ ...current, [key]: value }))}
          />
        </div>
      })}
    </div>)}
  </section>
}
