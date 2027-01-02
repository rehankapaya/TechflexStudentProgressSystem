import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildActiveStudentDirectory,
  filterActiveStudentDirectory,
  getDirectoryCourseOptions,
} from '../src/utils/activeStudentDirectory.js'

const catalog = {
  courses: [
    { sourceCourseKey: 'c-web', name: 'Web Development', enrollmentCount: 3 },
    { sourceCourseKey: 'c-office', name: 'Office Automation', enrollmentCount: 2 },
    { sourceCourseKey: 'c-dup', name: 'Ambiguous Course', enrollmentCount: null },
  ],
  batches: [
    {
      courseName: 'Web Development',
      timeslot: '5:00 PM - 7:00 PM',
      students: [
        {
          sourceStudentKey: 'stu-1',
          studentId: 'TF-001',
          name: 'Huzaifa Adeel',
          status: 'active',
          enrollments: [
            { sourceEnrollmentKey: 'enr-1-web', courseStatus: 'Active' },
            { sourceEnrollmentKey: 'enr-1-old', courseStatus: 'coursecomplete' },
          ],
        },
        {
          sourceStudentKey: 'stu-inactive',
          studentId: 'TF-002',
          name: 'Inactive Student',
          status: 'inactive',
          enrollments: [{ sourceEnrollmentKey: 'enr-2', courseStatus: 'active' }],
        },
        {
          sourceStudentKey: 'stu-dropout',
          studentId: 'TF-003',
          name: 'Dropout Student',
          status: 'active',
          enrollments: [{ sourceEnrollmentKey: 'enr-3', courseStatus: 'dropout' }],
        },
      ],
    },
    {
      courseName: 'Office Automation',
      timeslot: '3:00 PM - 5:00 PM',
      students: [
        {
          sourceStudentKey: 'stu-1',
          studentId: 'TF-001',
          name: 'Huzaifa Adeel',
          status: 'active',
          enrollments: [{ sourceEnrollmentKey: 'enr-1-office', courseStatus: 'active' }],
        },
        {
          sourceStudentKey: 'stu-4',
          studentId: 'TF-004',
          name: 'Ayesha Malik',
          status: 'ACTIVE',
          enrollments: [{ sourceEnrollmentKey: 'enr-4', courseStatus: 'active' }],
        },
      ],
    },
  ],
}

test('includes only active students with active enrollments across all courses and keeps enrollments distinct', () => {
  const rows = buildActiveStudentDirectory(catalog)
  assert.equal(rows.length, 3)
  assert.deepEqual(
    rows.map((row) => [row.studentId, row.courseName, row.sourceEnrollmentKey]),
    [
      ['TF-004', 'Office Automation', 'enr-4'],
      ['TF-001', 'Office Automation', 'enr-1-office'],
      ['TF-001', 'Web Development', 'enr-1-web'],
    ],
  )
  assert.equal(rows[2].sourceCourseKey, 'c-web')
  assert.ok(!rows.some((row) => row.sourceStudentKey === 'stu-inactive'))
  assert.ok(!rows.some((row) => row.sourceStudentKey === 'stu-dropout'))
  assert.ok(!rows.some((row) => row.sourceEnrollmentKey === 'enr-1-old'))
})

test('filters active directory by course, name, student ID, and combined course + search', () => {
  const rows = buildActiveStudentDirectory(catalog)

  assert.equal(filterActiveStudentDirectory(rows, { course: 'Office Automation' }).length, 2)
  assert.equal(filterActiveStudentDirectory(rows, { search: 'huzaifa' }).length, 2)
  assert.equal(filterActiveStudentDirectory(rows, { search: '004' }).length, 1)
  assert.equal(
    filterActiveStudentDirectory(rows, { course: 'Web Development', search: 'tf-001' }).length,
    1,
  )
  assert.equal(
    filterActiveStudentDirectory(rows, { course: 'Web Development', search: 'ayesha' }).length,
    0,
  )
  assert.deepEqual(getDirectoryCourseOptions(catalog, rows), ['Office Automation', 'Web Development'])
})
