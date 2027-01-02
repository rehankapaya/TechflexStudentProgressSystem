import { CheckCircle2, ClipboardCheck, FileText, XCircle } from 'lucide-react'

const KIND_META = {
  assessment: { icon: ClipboardCheck, tint: 'blue' },
  report: { icon: FileText, tint: 'amber' },
  confirmed: { icon: CheckCircle2, tint: 'green' },
  failed: { icon: XCircle, tint: 'rose' },
}

function formatTime(value) {
  if (!value) return '—'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export default function RecentActivity({ items = [] }) {
  return <section className="panel activity-panel">
    <div className="panel-heading">
      <div>
        <span className="eyebrow">WORKSPACE PULSE</span>
        <h2>Recent activity</h2>
      </div>
      <span className="status-pill status-neutral">{items.length} EVENTS</span>
    </div>
    {items.length === 0 ? (
      <div className="analytics-empty-box">
        <ClipboardCheck size={20} />
        <span>No recorded activity matches the selected filters.</span>
      </div>
    ) : (
      <div className="activity-list">
        {items.map((item) => {
          const meta = KIND_META[item.kind] || KIND_META.assessment
          const Icon = meta.icon
          return <div className="activity-row" key={item.id}>
            <span className={`activity-icon activity-${meta.tint}`}><Icon size={16} /></span>
            <div className="activity-copy">
              <b>{item.title}</b>
              <span>{item.detail}</span>
            </div>
            <time>{formatTime(item.timestamp)}</time>
          </div>
        })}
      </div>
    )}
  </section>
}
