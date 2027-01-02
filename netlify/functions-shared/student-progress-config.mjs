export const ACTIVITY_TYPES = Object.freeze([
  'learning_activity',
  'assessment',
  'homework',
  'participation',
])

export const ACTIVITY_TYPE_META = Object.freeze({
  learning_activity: Object.freeze({
    label: 'Class Activity / Learning Topic',
    shortLabel: 'Learning',
    description: 'Topic taught, concepts, understanding, and remarks',
    tone: 'blue',
  }),
  assessment: Object.freeze({
    label: 'Assessment / Test',
    shortLabel: 'Assessment',
    description: 'Quiz, assignment, practical, test, project, or participation marks',
    tone: 'purple',
  }),
  homework: Object.freeze({
    label: 'Homework / Practice',
    shortLabel: 'Homework',
    description: 'Assigned practice task and completion status',
    tone: 'amber',
  }),
  participation: Object.freeze({
    label: 'Participation / Behaviour',
    shortLabel: 'Participation',
    description: 'Classroom engagement, participation level, and notes',
    tone: 'active',
  }),
})

export const ATTENDANCE_STATUSES = Object.freeze(['present', 'absent', 'late'])

export const UNDERSTANDING_LEVELS = Object.freeze([
  'Excellent',
  'Good',
  'Average',
  'Needs Support',
])

export const HOMEWORK_STATUSES = Object.freeze([
  'Completed',
  'Partially Completed',
  'Not Completed',
  'Not Assigned',
])

export const PARTICIPATION_LEVELS = Object.freeze([
  'Excellent',
  'Good',
  'Average',
  'Needs Improvement',
])
