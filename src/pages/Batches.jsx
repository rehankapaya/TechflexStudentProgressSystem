import { CalendarDays } from 'lucide-react'
import PageHeader from '../components/common/PageHeader'
import EmptyState from '../components/common/EmptyState'

export default function Batches() {
  return <><PageHeader eyebrow="SCHEDULE" title="Batches" description="A practical view of learners grouped by course and class time." /><div className="grouping-note"><span className="grouping-icon"><CalendarDays size={18} /></span><span><b>Automatic grouping</b><small>Course name <i>+</i> timeslot <i>→</i> batch view</small></span><span className="status-pill status-neutral">PLANNED</span></div><EmptyState title="Batch groups are not connected yet" description="Batch views will be derived from course and timeslot data from the existing portal. TechFlex Pulse will not maintain a second batch master database." icon={CalendarDays} /></>
}
