export const PERFORMANCE_THRESHOLDS = Object.freeze({
  excellent: 85,
  good: 70,
  satisfactory: 50,
})

export const PERFORMANCE_DISCLAIMER = 'Informational performance indicator based on recorded present assessments; not an official institute grade.'

export function getPerformanceIndicator(averagePercentage, thresholds = PERFORMANCE_THRESHOLDS) {
  if (typeof averagePercentage !== 'number' || !Number.isFinite(averagePercentage)) {
    return {
      key: 'no-data',
      label: 'No data',
      tone: 'neutral',
      minPercentage: null,
      description: 'No present assessment results are available in this scope.',
    }
  }

  if (averagePercentage >= thresholds.excellent) {
    return {
      key: 'excellent',
      label: 'Excellent',
      tone: 'excellent',
      minPercentage: thresholds.excellent,
      description: `Average is ${thresholds.excellent}% or higher across present assessments.`,
    }
  }

  if (averagePercentage >= thresholds.good) {
    return {
      key: 'good',
      label: 'Good',
      tone: 'good',
      minPercentage: thresholds.good,
      description: `Average is between ${thresholds.good}% and ${(thresholds.excellent - 0.01).toFixed(2)}% across present assessments.`,
    }
  }

  if (averagePercentage >= thresholds.satisfactory) {
    return {
      key: 'satisfactory',
      label: 'Satisfactory',
      tone: 'satisfactory',
      minPercentage: thresholds.satisfactory,
      description: `Average is between ${thresholds.satisfactory}% and ${(thresholds.good - 0.01).toFixed(2)}% across present assessments.`,
    }
  }

  return {
    key: 'needs-improvement',
    label: 'Needs Improvement',
    tone: 'needs-improvement',
    minPercentage: 0,
    description: `Average is below ${thresholds.satisfactory}% across present assessments.`,
  }
}
