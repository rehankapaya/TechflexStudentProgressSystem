import { ArrowUpRight, Database, Sparkles } from 'lucide-react'

export default function EmptyState({ title, description, note = 'Planned for Phase 2', icon: Icon = Database }) {
  return <section className="empty-card"><div className="empty-illustration"><Icon size={28} /></div><span className="status-pill status-blue"><Sparkles size={13} />{note}</span><h2>{title}</h2><p>{description}</p><div className="empty-footnote"><ArrowUpRight size={15} />This preview is not connected to production records.</div></section>
}
