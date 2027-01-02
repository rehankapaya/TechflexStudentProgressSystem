import { jsPDF } from 'jspdf'

const PAGE_MARGIN = 15
const PAGE_WIDTH = 210
const PAGE_HEIGHT = 297
const CONTENT_WIDTH = PAGE_WIDTH - PAGE_MARGIN * 2
const BOTTOM_LIMIT = PAGE_HEIGHT - 20

const COLORS = {
  navy: [16, 43, 80],
  blue: [37, 99, 235],
  ink: [23, 32, 51],
  muted: [100, 116, 139],
  border: [226, 232, 240],
  softBg: [248, 250, 252],
  tintBlue: [237, 244, 255],
  green: [31, 138, 83],
  amber: [168, 107, 20],
  white: [255, 255, 255],
}

function sanitizeFilenamePart(value, fallback = 'report') {
  const cleaned = String(value || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return cleaned || fallback
}

function formatMarks(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Unavailable'
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}

function formatPercent(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Unavailable'
  return `${value.toFixed(2)}%`
}

export function buildWeeklyReportPdfFilename(report) {
  const studentToken = sanitizeFilenamePart(report?.studentId || report?.studentName, 'student')
  const start = sanitizeFilenamePart(report?.weekStartDate, 'start')
  const end = sanitizeFilenamePart(report?.weekEndDate, 'end')
  return `TechFlex-Weekly-Report-${studentToken}-${start}-to-${end}.pdf`
}

function ensureSpace(doc, currentY, neededHeight) {
  if (currentY + neededHeight <= BOTTOM_LIMIT) return currentY
  doc.addPage()
  return PAGE_MARGIN + 6
}

function drawTableHeader(doc, y, columns) {
  doc.setFillColor(...COLORS.navy)
  doc.rect(PAGE_MARGIN, y, CONTENT_WIDTH, 8, 'F')
  doc.setTextColor(...COLORS.white)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.5)
  let x = PAGE_MARGIN + 2
  for (const col of columns) {
    doc.text(col.label, x, y + 5.3)
    x += col.width
  }
  return y + 8
}

/**
 * Generates an A4 PDF strictly from a saved approved weekly parent report snapshot.
 * Excludes internal identifiers, Firebase IDs, and parent contact information.
 */
export function buildWeeklyReportPdfDocument(report) {
  if (!report || typeof report !== 'object') {
    throw new Error('A valid approved report snapshot is required to generate the PDF.')
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  doc.setProperties({
    title: `${report.instituteName || 'TechFlex Institute'} - ${report.reportTitle || 'Weekly Student Progress Report'}`,
    subject: `Weekly report (${report.weekStartDate || ''} to ${report.weekEndDate || ''})`,
    author: report.instituteName || 'TechFlex Institute',
  })

  // Header Banner
  doc.setFillColor(...COLORS.navy)
  doc.rect(0, 0, PAGE_WIDTH, 34, 'F')
  doc.setTextColor(189, 213, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  doc.text(String(report.instituteName || 'TechFlex Institute').toUpperCase(), PAGE_MARGIN, 13)
  doc.setTextColor(...COLORS.white)
  doc.setFontSize(17)
  doc.text(String(report.reportTitle || 'Weekly Student Progress Report'), PAGE_MARGIN, 22)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.text(`Reporting Period: ${report.weekStartDate || '—'} to ${report.weekEndDate || '—'}`, PAGE_MARGIN, 29)

  // Student Information Card
  let y = 42
  doc.setFillColor(...COLORS.softBg)
  doc.setDrawColor(...COLORS.border)
  doc.roundedRect(PAGE_MARGIN, y, CONTENT_WIDTH, 24, 2, 2, 'FD')

  const studentFields = [
    { label: 'STUDENT NAME', value: report.studentName || '—', x: PAGE_MARGIN + 5, row: 0 },
    { label: 'STUDENT ID', value: report.studentId || '—', x: PAGE_MARGIN + 95, row: 0 },
    { label: 'COURSE', value: report.courseName || '—', x: PAGE_MARGIN + 5, row: 1 },
    { label: 'BATCH / TIMESLOT', value: report.timeslot || '—', x: PAGE_MARGIN + 95, row: 1 },
  ]
  for (const field of studentFields) {
    const baseY = y + 6 + field.row * 10.5
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7)
    doc.setTextColor(...COLORS.muted)
    doc.text(field.label, field.x, baseY)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(...COLORS.ink)
    doc.text(doc.splitTextToSize(String(field.value), 82)[0] || '—', field.x, baseY + 4.8)
  }

  // Performance Summary Section
  y += 32
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...COLORS.navy)
  doc.text('Performance Summary', PAGE_MARGIN, y)
  y += 4

  const perf = report.performanceSummary || {}
  const averageText = typeof perf.averagePercentage === 'number' && Number.isFinite(perf.averagePercentage)
    ? `${perf.averagePercentage.toFixed(2)}%`
    : (perf.displayAverage || 'Not enough assessment data')
  const tiles = [
    { label: 'CONDUCTED', value: String(perf.totalAssessments ?? 0), accent: COLORS.navy },
    { label: 'ATTENDED', value: String(perf.presentAssessments ?? 0), accent: COLORS.green },
    { label: 'MISSED', value: String(perf.absentAssessments ?? 0), accent: COLORS.amber },
    { label: 'AVERAGE', value: averageText, accent: COLORS.blue },
  ]
  const tileGap = 3
  const tileWidth = (CONTENT_WIDTH - tileGap * 3) / 4
  tiles.forEach((tile, index) => {
    const tx = PAGE_MARGIN + index * (tileWidth + tileGap)
    doc.setFillColor(...COLORS.white)
    doc.setDrawColor(...COLORS.border)
    doc.roundedRect(tx, y, tileWidth, 18, 2, 2, 'FD')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(6.8)
    doc.setTextColor(...COLORS.muted)
    doc.text(tile.label, tx + 3.5, y + 5.5)
    doc.setTextColor(...tile.accent)
    const valueLines = doc.splitTextToSize(tile.value, tileWidth - 6)
    doc.setFontSize(valueLines.length > 1 || tile.value.length > 12 ? 8 : 13)
    doc.text(valueLines.slice(0, 2), tx + 3.5, y + 12.2)
  })
  y += 23

  // Performance Indicator & Disclaimer Box
  const indicator = perf.performanceIndicator || { label: 'No data', description: '' }
  const disclaimer = perf.performanceDisclaimer
    || 'Informational performance indicator based on recorded present assessments; not an official institute grade.'
  doc.setFillColor(...COLORS.tintBlue)
  doc.setDrawColor(215, 230, 251)
  doc.roundedRect(PAGE_MARGIN, y, CONTENT_WIDTH, 16, 2, 2, 'FD')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...COLORS.navy)
  doc.text(`Overall Indicator: ${indicator.label}`, PAGE_MARGIN + 4, y + 6)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(...COLORS.muted)
  const descLines = doc.splitTextToSize(`${indicator.description ? `${indicator.description} ` : ''}${disclaimer}`, CONTENT_WIDTH - 8)
  doc.text(descLines.slice(0, 2), PAGE_MARGIN + 4, y + 11)
  y += 24

  // Weekly Daily Learning & Attendance Highlights (when unified entries exist)
  const learning = report.weeklyLearningSummary
  if (learning && learning.classesRecorded > 0) {
    y = ensureSpace(doc, y, 26)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.setTextColor(...COLORS.navy)
    doc.text('Daily Learning & Attendance Summary', PAGE_MARGIN, y)
    y += 4
    const att = learning.attendanceSummary || {}
    const topicsText = Array.isArray(learning.topicsCovered) && learning.topicsCovered.length > 0
      ? learning.topicsCovered.map((item) => item.topic).join(', ')
      : 'None listed'
    const hw = learning.homeworkSummary || {}
    const summaryLines = [
      `Classes logged: ${learning.classesRecorded}  |  Present: ${att.present ?? 0}  |  Late: ${att.late ?? 0}  |  Absent: ${att.absent ?? 0}`,
      `Topics covered: ${topicsText}`,
      hw.total > 0 ? `Homework: ${hw.completed} completed, ${hw.partiallyCompleted} partial, ${hw.notCompleted} not completed` : null,
    ].filter(Boolean)
    const wrapped = summaryLines.flatMap((line) => doc.splitTextToSize(line, CONTENT_WIDTH - 8))
    const blockHeight = Math.max(14, wrapped.length * 4.3 + 6)
    y = ensureSpace(doc, y, blockHeight)
    doc.setFillColor(...COLORS.softBg)
    doc.setDrawColor(...COLORS.border)
    doc.roundedRect(PAGE_MARGIN, y, CONTENT_WIDTH, blockHeight, 2, 2, 'FD')
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.2)
    doc.setTextColor(...COLORS.ink)
    doc.text(wrapped, PAGE_MARGIN + 4, y + 6)
    y += blockHeight + 7
  }

  // Assessment Details Table
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...COLORS.navy)
  doc.text('Assessment Details', PAGE_MARGIN, y)
  y += 4

  const assessments = Array.isArray(report.assessmentSummary) ? report.assessmentSummary : []
  if (assessments.length === 0) {
    doc.setFillColor(...COLORS.softBg)
    doc.setDrawColor(...COLORS.border)
    doc.roundedRect(PAGE_MARGIN, y, CONTENT_WIDTH, 14, 2, 2, 'FD')
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(...COLORS.muted)
    doc.text('No assessments were recorded during this reporting period.', PAGE_MARGIN + 4, y + 8.5)
    y += 20
  } else {
    const columns = [
      { label: 'ASSESSMENT', width: 45 },
      { label: 'TYPE', width: 22 },
      { label: 'DATE', width: 22 },
      { label: 'MARKS', width: 24 },
      { label: 'PERCENT', width: 19 },
      { label: 'STATUS', width: 16 },
      { label: 'REMARKS', width: 32 },
    ]
    y = drawTableHeader(doc, y, columns)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.8)

    assessments.forEach((item, index) => {
      const isAbsent = item.resultStatus === 'absent'
      const isInvalid = !item.valid
      const values = [
        String(item.title || 'Assessment'),
        String(item.assessmentType || '—'),
        String(item.assessmentDate || '—'),
        isAbsent || isInvalid ? 'Unavailable' : `${formatMarks(item.obtainedMarks)} / ${formatMarks(item.totalMarks)}`,
        isAbsent || isInvalid ? 'Unavailable' : formatPercent(item.percentage),
        isAbsent ? 'Absent' : isInvalid ? 'Invalid' : 'Present',
        String(item.remarks || '—'),
      ]

      const wrappedCells = values.map((val, colIdx) => doc.splitTextToSize(val, columns[colIdx].width - 3))
      const maxLines = Math.max(...wrappedCells.map((lines) => lines.length), 1)
      const rowHeight = Math.max(8, maxLines * 3.8 + 3)

      const nextY = ensureSpace(doc, y, rowHeight)
      if (nextY !== y) {
        y = drawTableHeader(doc, nextY, columns)
      }

      if (index % 2 === 1) {
        doc.setFillColor(...COLORS.softBg)
        doc.rect(PAGE_MARGIN, y, CONTENT_WIDTH, rowHeight, 'F')
      }
      doc.setDrawColor(...COLORS.border)
      doc.line(PAGE_MARGIN, y + rowHeight, PAGE_MARGIN + CONTENT_WIDTH, y + rowHeight)

      let x = PAGE_MARGIN + 2
      wrappedCells.forEach((lines, colIdx) => {
        doc.setTextColor(...(colIdx === 0 ? COLORS.ink : COLORS.muted))
        doc.text(lines, x, y + 4.8)
        x += columns[colIdx].width
      })
      y += rowHeight
    })
    y += 8
  }

  // Overall Instructor Feedback
  y = ensureSpace(doc, y, 28)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...COLORS.navy)
  doc.text('Instructor Feedback', PAGE_MARGIN, y)
  y += 4

  const feedbackText = typeof report.instructorFeedback === 'string' && report.instructorFeedback.trim()
    ? report.instructorFeedback.trim()
    : 'No overall weekly feedback message was included for this reporting period.'
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  const feedbackLines = doc.splitTextToSize(feedbackText, CONTENT_WIDTH - 10)
  const boxHeight = Math.max(14, feedbackLines.length * 4.5 + 8)
  y = ensureSpace(doc, y, boxHeight)
  doc.setFillColor(...COLORS.softBg)
  doc.setDrawColor(...COLORS.border)
  doc.roundedRect(PAGE_MARGIN, y, CONTENT_WIDTH, boxHeight, 2, 2, 'FD')
  doc.setTextColor(...COLORS.ink)
  doc.text(feedbackLines, PAGE_MARGIN + 5, y + 6.5)

  // Footer with page numbers on every page
  const totalPages = doc.getNumberOfPages()
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page)
    doc.setDrawColor(...COLORS.border)
    doc.line(PAGE_MARGIN, PAGE_HEIGHT - 13, PAGE_WIDTH - PAGE_MARGIN, PAGE_HEIGHT - 13)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...COLORS.muted)
    doc.text(`${report.instituteName || 'TechFlex Institute'} · Weekly Student Progress Report`, PAGE_MARGIN, PAGE_HEIGHT - 8.5)
    doc.text(`Page ${page} of ${totalPages}`, PAGE_WIDTH - PAGE_MARGIN, PAGE_HEIGHT - 8.5, { align: 'right' })
  }

  return doc
}

export function downloadWeeklyReportPdf(report) {
  const doc = buildWeeklyReportPdfDocument(report)
  const filename = buildWeeklyReportPdfFilename(report)
  doc.save(filename)
  return filename
}
