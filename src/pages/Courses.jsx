import { BookOpen } from 'lucide-react'
import PhasePage from '../components/common/PhasePage'

export default function Courses() {
  return <PhasePage eyebrow="CATALOG" title="Courses" description="Explore the computer courses offered at TechFlex Institute." emptyTitle="Courses will appear here" emptyDescription="Course information will be retrieved from the existing TechFlex Management System after the Phase 2 integration. No separate course master will be created." icon={BookOpen} />
}
