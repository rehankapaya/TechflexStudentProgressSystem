import { FileClock } from 'lucide-react'
import PageHeader from '../components/common/PageHeader'

export default function ReportHistory() {
  return <><PageHeader eyebrow="AUDIT TRAIL" title="Report history" description="Review previously prepared and delivered learner reports." /><section className="panel history-panel"><div className="table-toolbar"><div><b>Report activity</b><small>History will be populated by the report workflow.</small></div><span className="status-pill status-neutral">NO RECORDS</span></div><div className="table-scroll"><table><thead><tr><th>REPORT</th><th>STUDENT</th><th>CREATED</th><th>DELIVERY</th><th>STATUS</th></tr></thead><tbody><tr><td colSpan="5"><div className="history-empty"><FileClock size={23} /><b>No report history available</b><span>Report history will appear here once report generation is implemented.</span></div></td></tr></tbody></table></div></section></>
}
