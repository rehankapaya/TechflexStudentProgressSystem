import { useAuth } from '../../context/AuthContext'
import { BookOpen, ClipboardCheck, FileClock, FileText, Users } from 'lucide-react'
import PageHeader from '../common/PageHeader'
import StatCard from './StatCard'
import RecentActivity from './RecentActivity'

export default function DashboardOverview() {
  const { user } = useAuth()
  const date = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date())
  const stats = [
    { icon: Users, label: 'Active students', value: '—', note: 'Connects in Phase 2', tint: 'blue' },
    { icon: BookOpen, label: 'Computer courses', value: '—', note: 'Source portal records', tint: 'purple' },
    { icon: ClipboardCheck, label: 'Active batches', value: '—', note: 'Course + timeslot grouping', tint: 'teal' },
    { icon: ClipboardCheck, label: 'Assessments completed', value: '—', note: 'No assessment data yet', tint: 'amber' },
    { icon: FileText, label: 'Reports generated', value: '—', note: 'No report data yet', tint: 'green' },
    { icon: FileClock, label: 'Reports pending', value: '—', note: 'No report data yet', tint: 'rose' },
  ]
  return <>
    <PageHeader eyebrow="OVERVIEW" title={`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${user?.name?.split(' ')[0] || 'there'}`} description="A calm, clear view of your learning operations." actions={<span className="date-label">{date}</span>} />
    <div className="preview-banner"><span className="preview-dot" /><div><b>Phase 1 foundation</b><span>Live portal data will appear here after the Phase 2 integration.</span></div><span className="demo-chip">PREVIEW MODE</span></div>
    <div className="stats-grid">{stats.map((item) => <StatCard key={item.label} {...item} />)}</div>
    <div className="dashboard-grid"><RecentActivity /><section className="panel overview-panel"><div className="panel-heading"><div><span className="eyebrow">THIS WEEK</span><h2>At a glance</h2></div><span className="status-pill status-neutral">Awaiting data</span></div><div className="weekly-empty"><div className="weekly-ring"><ClipboardCheck size={24} /></div><b>Your weekly overview is ready</b><p>Assessment trends and delivery summaries will be shown when connected records are available.</p></div><div className="overview-divider" /><div className="upcoming-row"><span className="upcoming-date"><b>—</b><small>DATE</small></span><span><b>Next reporting date</b><small>Reporting schedule will be configured in a future phase.</small></span></div></section></div>
    <div className="bottom-grid"><section className="panel small-panel"><span className="eyebrow">REPORT DELIVERY</span><h2>Delivery summary</h2><p className="subtle-copy">No report delivery data yet. Delivery tracking will be available after reports are implemented.</p><div className="delivery-track"><span /></div><div className="track-legend"><span><i className="legend-dot sent" />Delivered <b>—</b></span><span><i className="legend-dot pending" />Pending <b>—</b></span></div></section><section className="panel small-panel attention-panel"><span className="eyebrow">STUDENT SUCCESS</span><h2>Requiring attention</h2><div className="attention-empty"><span className="attention-check">✓</span><span><b>No records to review</b><small>Student attention indicators will be based on connected portal data.</small></span></div></section></div>
  </>
}
