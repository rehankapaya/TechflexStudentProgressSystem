import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, GraduationCap, ShieldCheck } from 'lucide-react'
import Loading from '../components/common/Loading'
import ParentReportPreview from '../components/weekly-reports/ParentReportPreview'
import { fetchPublicParentReport } from '../services/whatsappDeliveryService'

export default function PublicParentReport() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(Boolean(token))
  const [error, setError] = useState(token ? '' : 'This report link is missing an access token.')

  useEffect(() => {
    if (!token) return undefined
    let active = true
    Promise.resolve()
      .then(() => {
        if (!active) return null
        setLoading(true)
        setError('')
        return fetchPublicParentReport(token)
      })
      .then((data) => {
        if (active && data) setReport(data)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'This report link is invalid, revoked, or expired.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [token])

  return <main className="public-report-page">
    <header className="public-report-topbar">
      <div className="public-report-brand">
        <span className="parent-report-logo" aria-hidden="true"><GraduationCap size={19} /></span>
        <div>
          <strong>TechFlex Institute</strong>
          <small>Read-only parent progress report</small>
        </div>
      </div>
      <span className="public-report-secure-badge"><ShieldCheck size={14} /> Verified link</span>
    </header>

    <div className="public-report-container">
      {loading ? (
        <Loading label="Loading student progress report…" />
      ) : error ? (
        <section className="panel student-error public-report-error" role="alert">
          <div className="empty-illustration"><AlertTriangle size={25} /></div>
          <h1>Report link unavailable</h1>
          <p>{error}</p>
          <small className="report-muted">If you believe this is an error, please contact TechFlex Institute for a fresh link.</small>
        </section>
      ) : report ? (
        <>
          <ParentReportPreview report={report} />
          {report.expiresAt && (
            <p className="public-report-expiry">
              For student privacy, this secure view expires on {new Date(report.expiresAt).toLocaleDateString()}.
            </p>
          )}
        </>
      ) : null}
    </div>

    <footer className="public-report-footer">
      TechFlex Institute · Student Progress Report Portal
    </footer>
  </main>
}
