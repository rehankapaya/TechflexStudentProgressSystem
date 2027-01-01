import { ArrowUpRight } from 'lucide-react'

export default function StatCard({ icon: Icon, label, value, note, tint = 'blue' }) {
  return <article className="stat-card"><div className={`stat-icon stat-${tint}`}><Icon size={19} /></div><div className="stat-topline"><span>{label}</span><ArrowUpRight size={15} /></div><strong className="stat-value">{value}</strong><p>{note}</p></article>
}
