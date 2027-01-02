import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getMondaySundayWeek,
  shiftReportingWeek,
} from '../src/utils/reportingWeek.js'

test('computes Monday to Sunday week across mid-week, Sunday, Monday, and year boundaries', () => {
  // Saturday Jan 2, 2027 -> Mon Dec 28, 2026 to Sun Jan 3, 2027
  assert.deepEqual(getMondaySundayWeek('2027-01-02'), {
    weekStartDate: '2026-12-28',
    weekEndDate: '2027-01-03',
  })

  // Sunday Jan 3, 2027 stays in the same Mon–Sun week
  assert.deepEqual(getMondaySundayWeek('2027-01-03'), {
    weekStartDate: '2026-12-28',
    weekEndDate: '2027-01-03',
  })

  // Monday Jan 4, 2027 automatically rolls over to the new week
  assert.deepEqual(getMondaySundayWeek('2027-01-04'), {
    weekStartDate: '2027-01-04',
    weekEndDate: '2027-01-10',
  })
})

test('shifts Monday to Sunday reporting weeks forward and backward cleanly', () => {
  assert.deepEqual(shiftReportingWeek('2026-12-28', -1), {
    weekStartDate: '2026-12-21',
    weekEndDate: '2026-12-27',
  })
  assert.deepEqual(shiftReportingWeek('2026-12-28', 1), {
    weekStartDate: '2027-01-04',
    weekEndDate: '2027-01-10',
  })
})
