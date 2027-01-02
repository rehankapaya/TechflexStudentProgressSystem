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

function isActive(value) {
  return typeof value === 'string' && value.trim().toLowerCase() === 'active'
}

function hasActiveStudent(batch) {
  return (batch?.students || []).some((student) => (
    isActive(student?.status)
    && (student?.enrollments || []).some((enrollment) => isActive(enrollment?.courseStatus))
  ))
}

export default function WeeklyReportGenerator({
  catalog,
  defaultPeriod,
  onGenerated,
}) {
  const [weekStartDate, setWeekStartDate] = useState(defaultPeriod?.weekStartDate || '')
  const [weekEndDate, setWeekEndDate] = useState(defaultPeriod?.weekEndDate || '')

  const [previews, setPreviews] = useState([])
  const [feedbackByKey, setFeedbackByKey] = useState({})
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [saving, setSaving] = useState(false)
  const [progressLabel, setProgressLabel] = useState('')
  const [error, setError] = useState('')
  const [hasPreviewed, setHasPreviewed] = useState(false)
  const [summaryBanner, setSummaryBanner] = useState(null)

  const targetBatches = useMemo(() => {
    const validCourses = new Map(
      (catalog.courses || [])
        .filter((course) => course.enrollmentCount !== null)
        .map((course) => [course.name, course]),
    )
    const pairs = []
    for (const batch of catalog.batches || []) {
      const course = validCourses.get(batch.courseName)
      if (!course || !hasActiveStudent(batch)) continue
      pairs.push({
        sourceCourseKey: course.sourceCourseKey,
        courseName: course.name,
        timeslot: batch.timeslot,
        batchId: batchId(batch),
      })
    }
    return pairs
  }, [catalog.batches, catalog.courses])

  function validateDates() {
    if (!weekStartDate || !weekEndDate) return 'Select both week start and end dates.'
    if (weekStartDate > weekEndDate) return 'Week start date cannot be after week end date.'
    if (targetBatches.length === 0) return 'No active courses with active students were found.'
    return ''
  }

  function buildBatchPayload(target, status = 'draft') {
    return {
      weekStartDate,
      weekEndDate,
      sourceCourseKey: target.sourceCourseKey,
      courseName: target.courseName,
      timeslot: target.timeslot,
      batchId: target.batchId,
      status,
      overwriteDrafts: false,
    }
  }

  async function runPreviewAll() {
    const collected = []
    for (let index = 0; index < targetBatches.length; index += 1) {
      const target = targetBatches[index]
      setProgressLabel(`Previewing ${index + 1} of ${targetBatches.length}…`)
      const result = await previewWeeklyReports(buildBatchPayload(target))
      collected.push(...(result.previews || []))
    }
    return collected
  }

  async function handlePreview(event) {
    event?.preventDefault()
    const message = validateDates()
    if (message) {
      setError(message)
      return
    }
    setLoadingPreview(true)
    setError('')
    setSummaryBanner(null)
    try {
      const allPreviews = await runPreviewAll()
      setPreviews(allPreviews)
      setHasPreviewed(true)
      const nextFeedback = {}
      for (const item of allPreviews) {
        const key = pairKey(item)
        nextFeedback[key] = item.instructorFeedback || ''
      }
      setFeedbackByKey(nextFeedback)
    } catch (requestError) {
      setError(requestError.message || 'Unable to preview weekly reports.')
    } finally {
      setLoadingPreview(false)
      setProgressLabel('')
    }
  }

  async function handleGenerateAll() {
    const message = validateDates()
    if (message) {
      setError(message)
      return
    }
    setSaving(true)
    setError('')
    setSummaryBanner(null)

    let created = 0
    let updated = 0
    const skipped = []
    const failed = []

    try {
      for (let index = 0; index < targetBatches.length; index += 1) {
        const target = targetBatches[index]
        setProgressLabel(`Generating ${index + 1} of ${targetBatches.length}…`)
        try {
          const result = await generateWeeklyReports({
            ...buildBatchPayload(target, 'draft'),
            feedbackByKey,
          })
          created += result.created || 0
          updated += result.updated || 0
          if (Array.isArray(result.skipped)) skipped.push(...result.skipped)
        } catch (batchError) {
          failed.push(`${target.courseName.trim()}: ${batchError.message || 'failed'}`)
        }
      }

      setSummaryBanner({ created, updated, skipped, failed })
      if (failed.length > 0) {
        toast.error(`Generated with ${failed.length} error(s). ${created} created, ${skipped.length} skipped.`)
      } else {
        toast.success(`Weekly reports generated: ${created} created, ${skipped.length} skipped.`)
      }
      onGenerated?.({ created, updated, skipped })

      if (hasPreviewed) {
        const refreshed = await runPreviewAll()
        setPreviews(refreshed)
      }
    } catch (saveError) {
      setError(saveError.message || 'Unable to generate weekly reports.')
      toast.error(saveError.message || 'Unable to generate weekly reports.')
    } finally {
      setSaving(false)
      setProgressLabel('')
    }
  }

  return <section className="weekly-generator-stack">
    <form className="panel assessment-form" onSubmit={(event) => { event.preventDefault(); handleGenerateAll() }} noValidate>
      <div className="panel-heading">
        <div>
          <span className="eyebrow">ONE-CLICK REPORT GENERATION</span>
          <h2>Generate weekly parent reports</h2>
        </div>
        <span className="status-pill status-blue">ALL ACTIVE COURSES</span>
      </div>

      <div className="assessment-fields">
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
      </div>

      {error && <p className="form-error-message" role="alert">{error}</p>}

      {summaryBanner && <div className="weekly-summary-banner" role="status">
        <b>Generation complete:</b> {summaryBanner.created} created, {summaryBanner.updated} updated, {summaryBanner.skipped.length} skipped.
        {summaryBanner.skipped.length > 0 && (
          <small>
            Existing reports were kept safe and not overwritten.
          </small>
        )}
        {summaryBanner.failed?.length > 0 && (
          <small style={{ color: 'var(--danger-text)' }}>
            Errors: {summaryBanner.failed.join(' · ')}
          </small>
        )}
      </div>}

      <div className="assessment-submit-row">
        <small>Generates draft reports for all eligible students in your scope for the selected week. Approved and Sent reports are never overwritten.</small>
        <div className="weekly-gen-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={handlePreview}
            disabled={loadingPreview || saving}
          >
            {loadingPreview ? <LoaderCircle size={15} className="spin" /> : <Eye size={15} />}
            {loadingPreview && progressLabel ? progressLabel : 'Preview'}
          </button>
          <button
            className="button button-primary"
            type="submit"
            disabled={saving || loadingPreview}
          >
            {saving ? <LoaderCircle size={15} className="spin" /> : <FilePlus2 size={15} />}
            {saving ? (progressLabel || 'Generating…') : 'Generate Weekly Reports'}
          </button>
        </div>
      </div>
    </form>

    {hasPreviewed && (previews.length === 0 ? (
      <section className="panel assessment-inline-empty">
        No eligible students within your permitted scope were found for this reporting week.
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
              <b>{item.studentName || '—'}</b> · {item.studentId || '—'} · {item.courseName}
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
