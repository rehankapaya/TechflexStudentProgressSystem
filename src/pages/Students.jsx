import { Users } from 'lucide-react'
import PhasePage from '../components/common/PhasePage'

export default function Students() {
  return <PhasePage eyebrow="LEARNERS" title="Students" description="A connected view of your TechFlex learners." emptyTitle="Student records are not connected yet" emptyDescription="Student information will be fetched from the existing TechFlex Management System in Phase 2. Pulse will not create duplicate student records." icon={Users} />
}
