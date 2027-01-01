import PageHeader from './PageHeader'
import EmptyState from './EmptyState'

export default function PhasePage({ eyebrow, title, description, emptyTitle, emptyDescription, icon }) {
  return <><PageHeader eyebrow={eyebrow} title={title} description={description} /><EmptyState title={emptyTitle} description={emptyDescription} icon={icon} /></>
}
