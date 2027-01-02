import { useMemo, useState } from 'react'
import { BarChart3, TrendingUp } from 'lucide-react'
import { getPerformanceIndicator } from '../../../netlify/functions-shared/performance-config.mjs'

const CHART_WIDTH = 640
const CHART_HEIGHT = 250
const PADDING = { top: 24, right: 24, bottom: 54, left: 46 }
const PLOT_WIDTH = CHART_WIDTH - PADDING.left - PADDING.right
const PLOT_HEIGHT = CHART_HEIGHT - PADDING.top - PADDING.bottom
const Y_TICKS = [0, 25, 50, 75, 100]

const TONE_COLORS = {
  excellent: '#1f8a53',
  good: '#2563eb',
  satisfactory: '#c38319',
  'needs-improvement': '#c24e4e',
  neutral: '#94a3b8',
}

function truncateLabel(value, maxLength = 14) {
  const text = String(value || '').trim()
  if (!text) return '—'
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text
}

function formatShortDate(dateValue) {
  if (typeof dateValue !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
    return dateValue || '—'
  }
  return `${dateValue.slice(5, 7)}/${dateValue.slice(8, 10)}`
}

function formatPercent(value) {
  return typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(2)}%` : 'Unavailable'
}

function buildXAxisStep(totalPoints) {
  if (totalPoints <= 7) return 1
  return Math.ceil(totalPoints / 6)
}

function SelectionSummary({ item }) {
  if (!item) {
    return <p className="report-chart-hint">Hover or focus any assessment point to inspect details.</p>
  }
  return <div className="report-chart-readout" role="status" aria-live="polite">
    <b>{item.title}</b>
    <span>{item.assessmentDate || '—'}</span>
    <span>{item.obtainedMarks} / {item.totalMarks} marks</span>
    <strong>{formatPercent(item.percentage)}</strong>
  </div>
}

export default function StudentProgressCharts({
  assessmentHistory = [],
  absentCount = 0,
  invalidCount = 0,
  thresholds,
}) {
  const [activeLineId, setActiveLineId] = useState(null)
  const [activeBarId, setActiveBarId] = useState(null)

  const chartSeries = useMemo(() => {
    const validPresent = assessmentHistory.filter((entry) => (
      entry.valid
      && entry.resultStatus === 'present'
      && typeof entry.percentage === 'number'
      && Number.isFinite(entry.percentage)
    ))
    return [...validPresent].sort((left, right) => (
      String(left.assessmentDate || '').localeCompare(String(right.assessmentDate || ''))
      || String(left.createdAt || '').localeCompare(String(right.createdAt || ''))
      || String(left.title || '').localeCompare(String(right.title || ''))
    ))
  }, [assessmentHistory])

  const excludedCount = absentCount + invalidCount
  const labelStep = buildXAxisStep(chartSeries.length)
  const linePoints = chartSeries.map((item, index) => {
    const x = chartSeries.length === 1
      ? PADDING.left + PLOT_WIDTH / 2
      : PADDING.left + (index / (chartSeries.length - 1)) * PLOT_WIDTH
    const clamped = Math.min(100, Math.max(0, item.percentage))
    const y = PADDING.top + PLOT_HEIGHT - (clamped / 100) * PLOT_HEIGHT
    return { ...item, x, y, index, key: item.resultId || `${item.assessmentId}:${index}` }
  })
  const polylinePath = linePoints.map((point) => `${point.x},${point.y}`).join(' ')
  const areaPath = linePoints.length >= 2
    ? `M ${linePoints[0].x},${PADDING.top + PLOT_HEIGHT} ${linePoints.map((point) => `L ${point.x},${point.y}`).join(' ')} L ${linePoints[linePoints.length - 1].x},${PADDING.top + PLOT_HEIGHT} Z`
    : ''

  const activeLineItem = linePoints.find((point) => point.key === activeLineId) || null

  const barSlotWidth = chartSeries.length > 0 ? PLOT_WIDTH / chartSeries.length : PLOT_WIDTH
  const barWidth = Math.min(54, Math.max(14, barSlotWidth * 0.58))
  const bars = chartSeries.map((item, index) => {
    const clamped = Math.min(100, Math.max(0, item.percentage))
    const height = (clamped / 100) * PLOT_HEIGHT
    const x = PADDING.left + index * barSlotWidth + (barSlotWidth - barWidth) / 2
    const y = PADDING.top + PLOT_HEIGHT - height
    const indicator = getPerformanceIndicator(item.percentage, thresholds)
    return {
      ...item,
      x,
      y,
      height,
      centerX: x + barWidth / 2,
      color: TONE_COLORS[indicator.tone] || TONE_COLORS.neutral,
      indicator,
      index,
      key: item.resultId || `${item.assessmentId}:${index}`,
    }
  })
  const activeBarItem = bars.find((bar) => bar.key === activeBarId) || null

  return <div className="report-charts-grid">
    <section className="panel report-chart-panel" aria-label="Assessment percentage trend chart">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">TREND OVER TIME</span>
          <h2>Percentage trend</h2>
        </div>
        <span className="status-pill status-neutral">{chartSeries.length} PRESENT</span>
      </div>

      {chartSeries.length < 2 ? <div className="report-chart-empty">
        <div className="report-chart-empty-icon"><TrendingUp size={22} /></div>
        <b>{chartSeries.length === 1 ? 'At least 2 present assessments needed' : 'No trend data available yet'}</b>
        <p>{chartSeries.length === 1
          ? 'Only one graded present assessment is recorded in this range. Add another assessment to visualize progress over time.'
          : 'A line chart will appear once graded present assessments are recorded for this enrollment.'}</p>
      </div> : <>
        <div className="report-chart-svg-wrap">
          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            className="report-chart-svg"
            role="img"
            aria-label={`Line chart of assessment percentages across ${chartSeries.length} present assessments`}
          >
            <title>Assessment percentage over time</title>
            <desc>Chronological line chart plotting percentage scores for present assessments only.</desc>
            {Y_TICKS.map((tick) => {
              const y = PADDING.top + PLOT_HEIGHT - (tick / 100) * PLOT_HEIGHT
              return <g key={tick}>
                <line
                  x1={PADDING.left}
                  x2={CHART_WIDTH - PADDING.right}
                  y1={y}
                  y2={y}
                  className="report-chart-gridline"
                />
                <text x={PADDING.left - 10} y={y + 3.5} textAnchor="end" className="report-chart-axis-text">
                  {tick}%
                </text>
              </g>
            })}
            <path d={areaPath} className="report-chart-area" />
            <polyline points={polylinePath} className="report-chart-line" />
            {linePoints.map((point) => {
              const isActive = activeLineId === point.key
              const showLabel = point.index % labelStep === 0 || point.index === linePoints.length - 1
              return <g
                key={point.key}
                className="report-chart-point"
                tabIndex={0}
                role="button"
                aria-label={`${point.title} on ${point.assessmentDate}: ${formatPercent(point.percentage)}`}
                onMouseEnter={() => setActiveLineId(point.key)}
                onMouseLeave={() => setActiveLineId(null)}
                onFocus={() => setActiveLineId(point.key)}
                onBlur={() => setActiveLineId(null)}
              >
                <circle cx={point.x} cy={point.y} r={isActive ? 7 : 5} className={`report-chart-dot ${isActive ? 'report-chart-dot-active' : ''}`} />
                <text
                  x={point.x}
                  y={point.y - 10}
                  textAnchor="middle"
                  className={`report-chart-value-text ${isActive ? 'report-chart-value-active' : ''}`}
                >{Math.round(point.percentage)}%</text>
                {showLabel && <text
                  x={point.x}
                  y={CHART_HEIGHT - 24}
                  textAnchor="middle"
                  className="report-chart-axis-text"
                >{formatShortDate(point.assessmentDate)}</text>}
                {showLabel && <text
                  x={point.x}
                  y={CHART_HEIGHT - 10}
                  textAnchor="middle"
                  className="report-chart-sub-label"
                >{truncateLabel(point.title, 11)}</text>}
              </g>
            })}
          </svg>
        </div>
        <SelectionSummary item={activeLineItem} />
      </>}

      {excludedCount > 0 && <p className="report-chart-footnote">
        {excludedCount} non-graded record(s) ({absentCount} absent{invalidCount > 0 ? `, ${invalidCount} invalid` : ''}) are excluded from the trend line.
      </p>}
    </section>

    <section className="panel report-chart-panel" aria-label="Assessment comparison bar chart">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">COMPARISON</span>
          <h2>Assessment comparison</h2>
        </div>
        <span className="status-pill status-neutral">{chartSeries.length} GRADED</span>
      </div>

      {chartSeries.length === 0 ? <div className="report-chart-empty">
        <div className="report-chart-empty-icon"><BarChart3 size={22} /></div>
        <b>No assessment comparison yet</b>
        <p>Absent assessments are not plotted as zero. Once at least one present assessment is graded, scores will appear here.</p>
      </div> : <>
        <div className="report-chart-svg-wrap">
          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            className="report-chart-svg"
            role="img"
            aria-label={`Bar chart comparing percentage scores across ${chartSeries.length} present assessments`}
          >
            <title>Assessment performance comparison</title>
            <desc>Bar chart comparing percentage scores of graded present assessments.</desc>
            {Y_TICKS.map((tick) => {
              const y = PADDING.top + PLOT_HEIGHT - (tick / 100) * PLOT_HEIGHT
              return <g key={tick}>
                <line
                  x1={PADDING.left}
                  x2={CHART_WIDTH - PADDING.right}
                  y1={y}
                  y2={y}
                  className="report-chart-gridline"
                />
                <text x={PADDING.left - 10} y={y + 3.5} textAnchor="end" className="report-chart-axis-text">
                  {tick}%
                </text>
              </g>
            })}
            {bars.map((bar) => {
              const isActive = activeBarId === bar.key
              const showLabel = bar.index % labelStep === 0 || bar.index === bars.length - 1
              return <g
                key={bar.key}
                className="report-chart-point"
                tabIndex={0}
                role="button"
                aria-label={`${bar.title} on ${bar.assessmentDate}: ${formatPercent(bar.percentage)}`}
                onMouseEnter={() => setActiveBarId(bar.key)}
                onMouseLeave={() => setActiveBarId(null)}
                onFocus={() => setActiveBarId(bar.key)}
                onBlur={() => setActiveBarId(null)}
              >
                <rect
                  x={bar.x}
                  y={bar.y}
                  width={barWidth}
                  height={Math.max(bar.height, 2)}
                  rx={5}
                  fill={bar.color}
                  opacity={activeBarId && !isActive ? 0.45 : 0.92}
                />
                <text
                  x={bar.centerX}
                  y={Math.max(14, bar.y - 7)}
                  textAnchor="middle"
                  className={`report-chart-value-text ${isActive ? 'report-chart-value-active' : ''}`}
                >{Math.round(bar.percentage)}%</text>
                {showLabel && <text
                  x={bar.centerX}
                  y={CHART_HEIGHT - 24}
                  textAnchor="middle"
                  className="report-chart-axis-text"
                >{formatShortDate(bar.assessmentDate)}</text>}
                {showLabel && <text
                  x={bar.centerX}
                  y={CHART_HEIGHT - 10}
                  textAnchor="middle"
                  className="report-chart-sub-label"
                >{truncateLabel(bar.title, 11)}</text>}
              </g>
            })}
          </svg>
        </div>
        <SelectionSummary item={activeBarItem} />
      </>}

      {excludedCount > 0 && <p className="report-chart-footnote">
        Bars reflect present assessments only; colors match the informational performance categories.
      </p>}
    </section>
  </div>
}
