import { BarChart3, TrendingUp } from 'lucide-react'

const TONE_COLOR = {
  excellent: '#1f8a53',
  good: '#2563eb',
  satisfactory: '#c38319',
  'needs-improvement': '#c24e4e',
  neutral: '#94a3b8',
}

function formatPercent(value) {
  return typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(1)}%` : '—'
}

function truncate(value, max = 14) {
  const text = String(value || '').trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

export function CoursePerformanceChart({ items = [] }) {
  if (items.length === 0) {
    return <div className="analytics-empty-box"><BarChart3 size={20} /><span>No course data available for the selected filters.</span></div>
  }
  return <div className="analytics-bar-list" role="list" aria-label="Course average performance comparison">
    {items.map((course) => {
      const pct = typeof course.averagePercentage === 'number' ? Math.min(100, Math.max(0, course.averagePercentage)) : 0
      const color = TONE_COLOR[course.indicator?.tone] || TONE_COLOR.neutral
      return <div className="analytics-bar-row" role="listitem" key={course.courseName}>
        <div className="analytics-bar-label">
          <b>{course.courseName}</b>
          <small>{course.activeStudents} active student(s) · {course.assessmentCount} assessment(s)</small>
        </div>
        <div className="analytics-bar-track">
          <span style={{ width: `${pct}%`, background: color }} />
        </div>
        <strong className="analytics-bar-value">{formatPercent(course.averagePercentage)}</strong>
      </div>
    })}
  </div>
}

export function AssessmentTimelineChart({ items = [] }) {
  const withData = items.filter((item) => typeof item.averagePercentage === 'number' && Number.isFinite(item.averagePercentage))
  if (withData.length < 2) {
    return <div className="analytics-empty-box">
      <TrendingUp size={20} />
      <span>{withData.length === 1
        ? 'At least 2 assessment dates with graded present results are needed for a timeline chart.'
        : 'No graded assessment activity in the selected date range.'}</span>
    </div>
  }

  const width = 620
  const height = 210
  const pad = { top: 20, right: 20, bottom: 38, left: 42 }
  const plotW = width - pad.left - pad.right
  const plotH = height - pad.top - pad.bottom
  const step = Math.max(1, Math.ceil(withData.length / 6))

  const points = withData.map((item, idx) => ({
    ...item,
    idx,
    x: pad.left + (idx / (withData.length - 1)) * plotW,
    y: pad.top + plotH - (Math.min(100, Math.max(0, item.averagePercentage)) / 100) * plotH,
  }))
  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ')
  const area = `M ${points[0].x},${pad.top + plotH} ${points.map((p) => `L ${p.x},${p.y}`).join(' ')} L ${points[points.length - 1].x},${pad.top + plotH} Z`

  return <div className="report-chart-svg-wrap">
    <svg viewBox={`0 0 ${width} ${height}`} className="report-chart-svg" role="img" aria-label="Average assessment percentage over time">
      <title>Assessment activity and average percentage over time</title>
      {[0, 25, 50, 75, 100].map((tick) => {
        const y = pad.top + plotH - (tick / 100) * plotH
        return <g key={tick}>
          <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} className="report-chart-gridline" />
          <text x={pad.left - 8} y={y + 3.5} textAnchor="end" className="report-chart-axis-text">{tick}%</text>
        </g>
      })}
      <path d={area} className="report-chart-area" />
      <polyline points={polyline} className="report-chart-line" />
      {points.map((point) => (
        <g key={point.date}>
          <circle cx={point.x} cy={point.y} r="4.5" className="report-chart-dot" />
          <text x={point.x} y={point.y - 9} textAnchor="middle" className="report-chart-value-text">
            {Math.round(point.averagePercentage)}%
          </text>
          {(point.idx % step === 0 || point.idx === points.length - 1) && (
            <text x={point.x} y={height - 14} textAnchor="middle" className="report-chart-axis-text">
              {truncate(point.date.slice(5), 10)}
            </text>
          )}
        </g>
      ))}
    </svg>
  </div>
}

export function DistributionBars({ distribution = {}, thresholds }) {
  const buckets = [
    { key: 'excellent', label: `Excellent (≥ ${thresholds?.excellent ?? 85}%)`, color: TONE_COLOR.excellent },
    { key: 'good', label: `Good (${thresholds?.good ?? 70}–${((thresholds?.excellent ?? 85) - 0.01).toFixed(2)}%)`, color: TONE_COLOR.good },
    { key: 'satisfactory', label: `Satisfactory (${thresholds?.satisfactory ?? 50}–${((thresholds?.good ?? 70) - 0.01).toFixed(2)}%)`, color: TONE_COLOR.satisfactory },
    { key: 'needs-improvement', label: `Needs Improvement (< ${thresholds?.satisfactory ?? 50}%)`, color: TONE_COLOR['needs-improvement'] },
    { key: 'no-data', label: 'No graded present results', color: TONE_COLOR.neutral },
  ]
  const total = buckets.reduce((sum, bucket) => sum + (distribution[bucket.key] || 0), 0)
  return <div className="analytics-bar-list">
    {buckets.map((bucket) => {
      const count = distribution[bucket.key] || 0
      const width = total > 0 ? (count / total) * 100 : 0
      return <div className="analytics-bar-row analytics-dist-row" key={bucket.key}>
        <div className="analytics-bar-label"><b>{bucket.label}</b></div>
        <div className="analytics-bar-track"><span style={{ width: `${width}%`, background: bucket.color }} /></div>
        <strong className="analytics-bar-value">{count}</strong>
      </div>
    })}
  </div>
}

export function WhatsAppProgressBar({ whatsAppAnalytics }) {
  const total = whatsAppAnalytics?.totalEligible || 0
  const segments = [
    { key: 'manuallyConfirmed', label: 'Manually confirmed', color: '#1f8a53', value: whatsAppAnalytics?.manuallyConfirmed || 0 },
    { key: 'whatsappOpened', label: 'WhatsApp opened', color: '#d6a245', value: whatsAppAnalytics?.whatsappOpened || 0 },
    { key: 'pdfGenerated', label: 'PDF generated', color: '#2563eb', value: whatsAppAnalytics?.pdfGenerated || 0 },
    { key: 'pending', label: 'Pending', color: '#94a3b8', value: whatsAppAnalytics?.pending || 0 },
    { key: 'failed', label: 'Failed', color: '#c24e4e', value: whatsAppAnalytics?.failed || 0 },
  ]
  return <div className="wa-analytics-block">
    <div className="wa-stacked-bar" role="img" aria-label={`WhatsApp workflow breakdown across ${total} approved reports`}>
      {total > 0 && segments.map((seg) => (
        seg.value > 0
          ? <span key={seg.key} style={{ width: `${(seg.value / total) * 100}%`, background: seg.color }} title={`${seg.label}: ${seg.value}`} />
          : null
      ))}
    </div>
    <div className="wa-legend-grid">
      {segments.map((seg) => (
        <span key={seg.key}>
          <i style={{ background: seg.color }} />
          {seg.label}: <b>{seg.value}</b>
        </span>
      ))}
    </div>
    <p className="analytics-note">
      Manual confirmation rate: <b>{whatsAppAnalytics?.manualConfirmationRate !== null && whatsAppAnalytics?.manualConfirmationRate !== undefined
        ? `${whatsAppAnalytics.manualConfirmationRate.toFixed(1)}%`
        : '—'}</b> — based on manual instructor confirmation, not API-verified delivery or read receipts.
    </p>
  </div>
}
