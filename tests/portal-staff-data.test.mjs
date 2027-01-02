import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeSuggestedRole,
  parsePortalStaffNodes,
  projectPortalStaff,
  readPortalStaff,
} from '../netlify/functions-shared/portal-staff-data.mjs'

test('parsePortalStaffNodes returns defaults or valid custom nodes only', () => {
  assert.deepEqual(parsePortalStaffNodes(''), ['users', 'staff', 'teachers', 'instructors'])
  assert.deepEqual(parsePortalStaffNodes('staff, faculty, bad/node, staff'), ['staff', 'faculty'])
})

test('normalizeSuggestedRole maps admin variants safely to admin and others to instructor', () => {
  assert.equal(normalizeSuggestedRole('Admin'), 'admin')
  assert.equal(normalizeSuggestedRole('administrator'), 'admin')
  assert.equal(normalizeSuggestedRole('teacher'), 'instructor')
  assert.equal(normalizeSuggestedRole('staff'), 'instructor')
  assert.equal(normalizeSuggestedRole(null), 'instructor')
})

test('projectPortalStaff allowlists safe fields, deduplicates, and flags already provisioned users', () => {
  const { staff } = projectPortalStaff({
    staff: {
      'p-1': {
        name: 'Aisha Teacher',
        email: 'Aisha@TechFlex.edu',
        role: 'Teacher',
        status: 'active',
        password: 'MUST_NOT_APPEAR',
        cnic: '42101-1234567-1',
        salary: 99999,
      },
      'p-2': {
        full_name: 'Already Added',
        email: 'added@techflex.edu',
        role: 'admin',
      },
    },
    users: {
      'p-1': {
        name: 'Duplicate UID',
        email: 'aisha@techflex.edu',
      },
      'p-3': {
        name: 'Existing Email',
        email: 'existing@techflex.edu',
        isActive: false,
      },
    },
  }, [
    { sourcePortalUid: 'p-2', email: 'other@techflex.edu' },
    { sourcePortalUid: null, email: 'existing@techflex.edu' },
  ])

  assert.equal(staff.length, 3)
  const aisha = staff.find((item) => item.sourcePortalUid === 'p-1')
  assert.equal(aisha.name, 'Aisha Teacher')
  assert.equal(aisha.email, 'aisha@techflex.edu')
  assert.equal(aisha.suggestedRole, 'instructor')
  assert.equal(aisha.alreadyProvisioned, false)
  assert.equal(aisha.password, undefined)
  assert.equal(aisha.cnic, undefined)
  assert.equal(aisha.salary, undefined)

  assert.equal(staff.find((item) => item.sourcePortalUid === 'p-2').alreadyProvisioned, true)
  assert.equal(staff.find((item) => item.sourcePortalUid === 'p-3').alreadyProvisioned, true)
  assert.equal(staff.find((item) => item.sourcePortalUid === 'p-3').status, 'inactive')
})

test('readPortalStaff reads configured nodes read-only and handles node read errors gracefully', async () => {
  const reads = []
  const db = {
    ref: (node) => {
      reads.push(node)
      return {
        once: async (event) => {
          assert.equal(event, 'value')
          if (node === 'broken') throw Object.assign(new Error('denied'), { code: 'PERMISSION_DENIED' })
          return {
            val: () => (node === 'staff' ? { u1: { name: 'Bilal', email: 'b@techflex.edu', role: 'instructor' } } : null),
          }
        },
      }
    },
  }

  const result = await readPortalStaff(db, 'staff,broken', [])
  assert.deepEqual(reads.sort(), ['broken', 'staff'])
  assert.equal(result.staff.length, 1)
  assert.equal(result.warnings.length, 1)
})
