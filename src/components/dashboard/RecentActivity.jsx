import { ArrowRight, CheckCircle2, FileText, UserPlus } from 'lucide-react'

const activity = [
  { icon: CheckCircle2, tint: 'green', title: 'Weekly assessment reviewed', detail: 'Web Development · Week 08', time: 'Today, 10:42 AM' },
  { icon: FileText, tint: 'blue', title: 'Progress report prepared', detail: 'Preview item · not delivered', time: 'Yesterday' },
  { icon: UserPlus, tint: 'amber', title: 'Instructor workspace ready', detail: 'Account provisioned by admin', time: 'Monday' },
]

export default function RecentActivity() {
  return <section className="panel activity-panel"><div className="panel-heading"><div><span className="eyebrow">WORKSPACE PULSE</span><h2>Recent activity</h2></div><span className="demo-chip">DEMO PREVIEW</span></div><div className="activity-list">{activity.map(({ icon: Icon, tint, title, detail, time }) => <div className="activity-row" key={title}><span className={`activity-icon activity-${tint}`}><Icon size={17} /></span><div className="activity-copy"><b>{title}</b><span>{detail}</span></div><time>{time}</time></div>)}</div><div className="panel-footer">Illustrative preview only <ArrowRight size={15} /></div></section>
}
