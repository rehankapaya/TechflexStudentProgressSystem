import { FileText, Search } from 'lucide-react'
import PageHeader from '../components/common/PageHeader'
import EmptyState from '../components/common/EmptyState'

export default function Reports() {
  return <><PageHeader eyebrow="COMMUNICATION" title="Progress reports" description="Prepare to review individual learner progress reports." actions={<button className="button button-secondary" disabled title="Report generation will be available in a future phase"><FileText size={16} /> Generate report</button>} /><section className="panel report-list-panel"><div className="table-toolbar"><div className="table-search"><Search size={16} /><input placeholder="Search reports" aria-label="Search reports (preview only)" disabled /></div><span className="status-pill status-neutral">0 REPORTS</span></div><EmptyState title="No progress reports yet" description="Individual report listings will become available when assessment and report workflows are implemented. No report records are being simulated." icon={FileText} note="Phase 2+" /></section></>
}
