export default function PerformanceBadge({ indicator }) {
  const label = indicator?.label || 'No data'
  const tone = indicator?.tone || 'neutral'
  return <span
    className={`status-pill perf-pill perf-${tone}`}
    title={indicator?.description || undefined}
  >{label}</span>
}
