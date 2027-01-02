import { REPORT_STATUS_META } from '../../../netlify/functions-shared/weekly-report-config.mjs'

export default function ReportStatusBadge({ status }) {
  const meta = REPORT_STATUS_META[status] || {
    label: status || 'Unknown',
    tone: 'neutral',
    description: undefined,
  }
  return <span
    className={`status-pill status-${meta.tone} report-status-pill`}
    title={meta.description}
  >{meta.label}</span>
}
