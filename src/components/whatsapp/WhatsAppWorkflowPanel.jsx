import { useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Link2,
  LoaderCircle,
  MessageCircle,
  RotateCcw,
  ShieldOff,
  XCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../../context/AuthContext'
import { MANUAL_WORKFLOW_INSTRUCTION } from '../../../netlify/functions-shared/whatsapp-delivery-config.mjs'
import { runWhatsAppDeliveryAction } from '../../services/whatsappDeliveryService'
import { downloadWeeklyReportPdf } from '../../utils/weeklyReportPdf'
import DeliveryStatusBadge from './DeliveryStatusBadge'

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

export default function WhatsAppWorkflowPanel({ row, onUpdated, onNextInBatch }) {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const { report, contact, delivery, deliveryStatus, activeLink } = row

  const [busyAction, setBusyAction] = useState('')
  const [shareUrl, setShareUrl] = useState('')
  const [linkExpiresAt, setLinkExpiresAt] = useState(activeLink?.expiresAt || '')
  const [messagePreview, setMessagePreview] = useState('')
  const [whatsappUrl, setWhatsappUrl] = useState('')
  const [failureReason, setFailureReason] = useState('')
  const [showFailForm, setShowFailForm] = useState(false)
  const [localError, setLocalError] = useState('')

  const isConfirmed = deliveryStatus === 'manually_confirmed'
  const isFailed = deliveryStatus === 'failed'

  async function handleDownloadPdf() {
    setBusyAction('pdf')
    setLocalError('')
    try {
      const filename = downloadWeeklyReportPdf(report)
      await runWhatsAppDeliveryAction({
        action: 'mark_pdf_generated',
        reportId: report.reportId,
      })
      toast.success(`Downloaded ${filename}`)
      onUpdated?.()
    } catch (error) {
      setLocalError(error.message || 'Unable to generate PDF.')
      toast.error(error.message || 'Unable to generate PDF.')
    } finally {
      setBusyAction('')
    }
  }

  async function handleCreateLink() {
    setBusyAction('link')
    setLocalError('')
    try {
      const result = await runWhatsAppDeliveryAction({
        action: 'create_link',
        reportId: report.reportId,
      })
      setShareUrl(result.shareUrl)
      setLinkExpiresAt(result.expiresAt)
      toast.success('Secure parent report link generated.')
      onUpdated?.()
    } catch (error) {
      setLocalError(error.message || 'Unable to create secure link.')
      toast.error(error.message || 'Unable to create secure link.')
    } finally {
      setBusyAction('')
    }
  }

  async function handleRevokeLink() {
    if (!activeLink?.linkId) return
    if (!window.confirm('Revoke this secure parent report link? Parents with the old link will no longer be able to view the report.')) return
    setBusyAction('revoke')
    setLocalError('')
    try {
      await runWhatsAppDeliveryAction({
        action: 'revoke_link',
        reportId: report.reportId,
        linkId: activeLink.linkId,
      })
      setShareUrl('')
      setLinkExpiresAt('')
      toast.success('Secure report link revoked.')
      onUpdated?.()
    } catch (error) {
      setLocalError(error.message || 'Unable to revoke link.')
      toast.error(error.message || 'Unable to revoke link.')
    } finally {
      setBusyAction('')
    }
  }

  async function handlePrepareWhatsApp() {
    setBusyAction('prepare')
    setLocalError('')
    try {
      const result = await runWhatsAppDeliveryAction({
        action: 'prepare_whatsapp',
        reportId: report.reportId,
        shareUrl: shareUrl || undefined,
        generateLink: !shareUrl,
      })
      setWhatsappUrl(result.whatsappUrl)
      setMessagePreview(result.message)
      if (result.shareUrl) setShareUrl(result.shareUrl)
      if (result.expiresAt) setLinkExpiresAt(result.expiresAt)
      toast.success('WhatsApp message preview ready.')
      onUpdated?.()
    } catch (error) {
      setLocalError(error.message || 'Unable to prepare WhatsApp message.')
      toast.error(error.message || 'Unable to prepare WhatsApp message.')
    } finally {
      setBusyAction('')
    }
  }

  async function handleOpenWhatsApp() {
    setBusyAction('open')
    setLocalError('')
    let targetUrl = whatsappUrl
    let waWindow = null
    try {
      if (!targetUrl) {
        waWindow = window.open('', '_blank')
        if (waWindow) waWindow.opener = null
        const result = await runWhatsAppDeliveryAction({
          action: 'prepare_whatsapp',
          reportId: report.reportId,
          shareUrl: shareUrl || undefined,
          generateLink: !shareUrl,
        })
        targetUrl = result.whatsappUrl
        setWhatsappUrl(result.whatsappUrl)
        setMessagePreview(result.message)
        if (result.shareUrl) setShareUrl(result.shareUrl)
        if (result.expiresAt) setLinkExpiresAt(result.expiresAt)
        if (waWindow && !waWindow.closed) {
          waWindow.location.href = targetUrl
        } else {
          window.open(targetUrl, '_blank', 'noopener,noreferrer')
        }
      } else {
        window.open(targetUrl, '_blank', 'noopener,noreferrer')
      }
      await runWhatsAppDeliveryAction({
        action: 'mark_opened',
        reportId: report.reportId,
      })
      toast.success('WhatsApp opened. Attach the downloaded PDF and press Send manually.')
      onUpdated?.()
    } catch (error) {
      if (waWindow && !waWindow.closed) waWindow.close()
      setLocalError(error.message || 'Unable to open WhatsApp.')
      toast.error(error.message || 'Unable to open WhatsApp.')
    } finally {
      setBusyAction('')
    }
  }

  async function handleConfirmSent() {
    if (!window.confirm('Confirm that you manually attached the PDF and pressed Send in WhatsApp? (TechFlex Pulse does not verify delivery automatically.)')) return
    setBusyAction('confirm')
    setLocalError('')
    try {
      await runWhatsAppDeliveryAction({
        action: 'confirm_sent',
        reportId: report.reportId,
      })
      toast.success('Marked as Manually Confirmed.')
      onUpdated?.()
      onNextInBatch?.()
    } catch (error) {
      setLocalError(error.message || 'Unable to confirm manual sending.')
      toast.error(error.message || 'Unable to confirm manual sending.')
    } finally {
      setBusyAction('')
    }
  }

  async function handleMarkFailed(event) {
    event.preventDefault()
    setBusyAction('fail')
    setLocalError('')
    try {
      await runWhatsAppDeliveryAction({
        action: 'mark_failed',
        reportId: report.reportId,
        failureReason: failureReason.trim() || 'Could not complete manual WhatsApp sending.',
      })
      setShowFailForm(false)
      setFailureReason('')
      toast.success('Marked as Failed.')
      onUpdated?.()
      onNextInBatch?.()
    } catch (error) {
      setLocalError(error.message || 'Unable to update failed status.')
    } finally {
      setBusyAction('')
    }
  }

  async function handleRetry() {
    setBusyAction('retry')
    setLocalError('')
    try {
      await runWhatsAppDeliveryAction({
        action: 'retry',
        reportId: report.reportId,
      })
      setWhatsappUrl('')
      setMessagePreview('')
      toast.success('Delivery reset to Pending for retry.')
      onUpdated?.()
    } catch (error) {
      setLocalError(error.message || 'Unable to retry delivery.')
    } finally {
      setBusyAction('')
    }
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(`${label} copied.`)
    } catch {
      toast.error(`Unable to copy ${label.toLowerCase()}.`)
    }
  }

  return <section className="panel wa-workflow-panel">
    <div className="panel-heading wa-workflow-heading">
      <div>
        <span className="eyebrow">FREE WHATSAPP CLICK-TO-SEND</span>
        <h2>{report.studentName || '—'} · {report.studentId || '—'}</h2>
        <small className="wa-workflow-sub">{report.courseName} · {report.timeslot} · {report.weekStartDate} → {report.weekEndDate}</small>
      </div>
      <DeliveryStatusBadge status={deliveryStatus} />
    </div>

    <div className="wa-instruction-banner" role="note">
      <MessageCircle size={17} />
      <span>{MANUAL_WORKFLOW_INSTRUCTION}</span>
    </div>

    <div className={`wa-contact-bar ${contact.isValid ? 'wa-contact-valid' : 'wa-contact-invalid'}`}>
      {contact.isValid ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
      <div>
        <b>{contact.isValid ? `Valid parent mobile: ${contact.maskedNumber}` : 'Invalid or missing parent mobile number'}</b>
        <small>{contact.isValid
          ? 'Number normalized to international format (923...) server-side when opening WhatsApp.'
          : contact.error}</small>
      </div>
    </div>

    {localError && <p className="form-error-message" role="alert">{localError}</p>}

    {isFailed && delivery?.failureReason && (
      <div className="wa-failed-note" role="alert">
        <XCircle size={16} />
        <div><b>Failure reason:</b> {delivery.failureReason}</div>
      </div>
    )}

    <div className="wa-steps-grid">
      <div className="wa-step-card">
        <span className="wa-step-num">1</span>
        <div className="wa-step-body">
          <b>Download PDF Report</b>
          <small>Generated from the saved approved report snapshot (A4 printable).</small>
          {delivery?.pdfGeneratedAt && <small className="wa-timestamp">Last generated: {formatTimestamp(delivery.pdfGeneratedAt)}</small>}
        </div>
        <button className="button button-secondary" type="button" onClick={handleDownloadPdf} disabled={Boolean(busyAction)}>
          {busyAction === 'pdf' ? <LoaderCircle size={14} className="spin" /> : <Download size={14} />} Download PDF
        </button>
      </div>

      <div className="wa-step-card">
        <span className="wa-step-num">2</span>
        <div className="wa-step-body">
          <b>Secure Parent Report Link</b>
          <small>Read-only expiring link; token hash stored in Firestore (raw token shown once on generation).</small>
          {(linkExpiresAt || activeLink?.expiresAt) && (
            <small className="wa-timestamp">Expires: {formatTimestamp(linkExpiresAt || activeLink?.expiresAt)}</small>
          )}
          {shareUrl && <div className="wa-link-box">
            <code>{shareUrl}</code>
            <button className="icon-button" type="button" onClick={() => copyText(shareUrl, 'Secure link')} aria-label="Copy secure link">
              <Copy size={14} />
            </button>
          </div>}
        </div>
        <div className="wa-step-actions">
          <button className="button button-secondary" type="button" onClick={handleCreateLink} disabled={Boolean(busyAction)}>
            {busyAction === 'link' ? <LoaderCircle size={14} className="spin" /> : <Link2 size={14} />}
            {activeLink ? 'Regenerate link' : 'Generate link'}
          </button>
          {isAdmin && activeLink?.linkId && (
            <button className="button button-secondary wa-danger-btn" type="button" onClick={handleRevokeLink} disabled={Boolean(busyAction)}>
              {busyAction === 'revoke' ? <LoaderCircle size={14} className="spin" /> : <ShieldOff size={14} />} Revoke
            </button>
          )}
        </div>
      </div>

      <div className="wa-step-card">
        <span className="wa-step-num">3</span>
        <div className="wa-step-body">
          <b>Preview Message &amp; Open WhatsApp</b>
          <small>Uses official wa.me Click-to-Chat URL. Attach the downloaded PDF manually in WhatsApp before sending.</small>
          {messagePreview && <pre className="wa-message-preview">{messagePreview}</pre>}
          {delivery?.whatsappOpenedAt && (
            <small className="wa-timestamp">
              Last opened{delivery.lastOpenedByName ? ` by ${delivery.lastOpenedByName}` : ''}: {formatTimestamp(delivery.whatsappOpenedAt)}
            </small>
          )}
        </div>
        <div className="wa-step-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={handlePrepareWhatsApp}
            disabled={Boolean(busyAction) || !contact.isValid || isConfirmed}
          >
            {busyAction === 'prepare' ? <LoaderCircle size={14} className="spin" /> : <MessageCircle size={14} />}
            {messagePreview ? 'Refresh preview' : 'Preview message'}
          </button>
          {!isConfirmed && !isFailed && (
            <button
              className="button button-success"
              type="button"
              onClick={handleOpenWhatsApp}
              disabled={Boolean(busyAction) || !contact.isValid}
            >
              {busyAction === 'open' ? <LoaderCircle size={14} className="spin" /> : <ExternalLink size={14} />}
              Send to WhatsApp
            </button>
          )}
        </div>
      </div>

      <div className="wa-step-card">
        <span className="wa-step-num">4</span>
        <div className="wa-step-body">
          <b>Confirm Manual Sending</b>
          <small>Only click after manually attaching the PDF and pressing Send in WhatsApp. This is NOT API-verified delivery.</small>
          {delivery?.manuallyConfirmedAt && (
            <small className="wa-timestamp">
              Manually confirmed{delivery.confirmedByName ? ` by ${delivery.confirmedByName}` : ''}: {formatTimestamp(delivery.manuallyConfirmedAt)}
            </small>
          )}
        </div>
        <div className="wa-step-actions">
          {!isConfirmed && !isFailed && (
            <>
              <button
                className="button button-success"
                type="button"
                onClick={handleConfirmSent}
                disabled={Boolean(busyAction)}
              >
                {busyAction === 'confirm' ? <LoaderCircle size={14} className="spin" /> : <CheckCircle2 size={14} />}
                Confirm Manually Sent
              </button>
              <button
                className="button button-secondary wa-danger-btn"
                type="button"
                onClick={() => setShowFailForm((open) => !open)}
                disabled={Boolean(busyAction)}
              >
                <XCircle size={14} /> Mark Failed
              </button>
            </>
          )}
          {isFailed && (
            <button className="button button-secondary" type="button" onClick={handleRetry} disabled={Boolean(busyAction)}>
              {busyAction === 'retry' ? <LoaderCircle size={14} className="spin" /> : <RotateCcw size={14} />} Retry
            </button>
          )}
          {isConfirmed && <span className="status-pill status-active">Manually Confirmed</span>}
        </div>
      </div>
    </div>

    {showFailForm && !isConfirmed && (
      <form className="wa-fail-form" onSubmit={handleMarkFailed}>
        <label className="field-block">
          <span>Reason sending could not be completed</span>
          <input
            className="assessment-input"
            value={failureReason}
            maxLength={500}
            onChange={(event) => setFailureReason(event.target.value)}
            placeholder="e.g. Parent number not registered on WhatsApp"
            required
          />
        </label>
        <div className="wa-step-actions">
          <button className="button button-secondary" type="button" onClick={() => setShowFailForm(false)}>Cancel</button>
          <button className="button button-primary" type="submit" disabled={Boolean(busyAction)}>Save Failed Status</button>
        </div>
      </form>
    )}

    {Array.isArray(delivery?.statusHistory) && delivery.statusHistory.length > 0 && (
      <div className="wa-history-box">
        <h3>Delivery history</h3>
        <ul className="report-status-timeline">
          {delivery.statusHistory.map((item, index) => (
            <li key={`${item.changedAt}:${index}`}>
              <DeliveryStatusBadge status={item.status} />
              <div className="timeline-copy">
                <b>{item.note || item.status}</b>
                <small>{formatTimestamp(item.changedAt)}</small>
              </div>
            </li>
          ))}
        </ul>
      </div>
    )}
  </section>
}
