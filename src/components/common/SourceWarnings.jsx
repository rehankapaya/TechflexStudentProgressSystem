import { AlertTriangle } from 'lucide-react'

function dataWarningLabel(entity) {
  const labels = {
    'enrollment missing timeslot': 'enrollment(s) missing a timeslot',
    'unmatched enrollment course': 'enrollment(s) without a matching course record',
    'duplicate course name': 'course records with duplicate names',
  }
  return labels[entity] || `${entity} record(s)`
}

export default function SourceWarnings({ statusWarnings = [], dataWarnings = [] }) {
  if (statusWarnings.length === 0 && dataWarnings.length === 0) return null

  return <div className="student-warning" role="status">
    <AlertTriangle size={17} />
    <div>
      {statusWarnings.length > 0 && <>
        <b>Source status values need review</b>
        <span>{statusWarnings.map(({ entity, value, count }) => (
          `${entity}: “${value}” (${count})`
        )).join('; ')}. Source values are shown without conversion.</span>
      </>}
      {dataWarnings.length > 0 && <>
        <b>Source data notices</b>
        <span>{dataWarnings.map(({ entity, count }) => `${count} ${dataWarningLabel(entity)}`).join('; ')}.</span>
      </>}
    </div>
  </div>
}
