import { Activity } from 'lucide-react'

export default function Brand({ compact = false, light = false }) {
  return (
    <div className={`brand ${light ? 'brand-light' : ''} ${compact ? 'brand-compact' : ''}`} aria-label="TechFlex Pulse">
      <span className="brand-mark"><Activity size={21} strokeWidth={2.5} /></span>
      <span className="brand-copy"><strong>TechFlex <em>Pulse</em></strong>{!compact && <small>Student Progress &amp; Performance System</small>}</span>
    </div>
  )
}
