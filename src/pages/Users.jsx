import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Users as UsersIcon,
} from 'lucide-react'
import toast from 'react-hot-toast'
import PageHeader from '../components/common/PageHeader'
import Loading from '../components/common/Loading'
import { createAdminUser, fetchAdminUsers } from '../services/adminUserService'

const INITIAL_FORM = {
  name: '',
  email: '',
  password: '',
  role: 'instructor',
  isActive: true,
  sourcePortalUid: '',
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function generateTemporaryPassword(length = 14) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*'
  const randomBytes = new Uint32Array(length)
  window.crypto.getRandomValues(randomBytes)
  return Array.from(randomBytes, (value) => chars[value % chars.length]).join('')
}

function formatDate(value) {
  if (!value) return '—'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export default function Users() {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshTick, setRefreshTick] = useState(0)

  const [form, setForm] = useState(INITIAL_FORM)
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [createdBanner, setCreatedBanner] = useState(null)

  const reload = useCallback(() => {
    setRefreshTick((tick) => tick + 1)
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve()
      .then(() => {
        if (!active) return null
        setLoading(true)
        setError('')
        return fetchAdminUsers()
      })
      .then((list) => {
        if (active && list) setUsers(list)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to load user accounts.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [refreshTick])

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: '' }))
    setSubmitError('')
  }

  function handleGeneratePassword() {
    const generated = generateTemporaryPassword()
    updateField('password', generated)
    setShowPassword(true)
    toast.success('Strong temporary password generated.')
  }

  async function handleCopyCredentials() {
    if (!createdBanner) return
    const text = `TechFlex Pulse Sign-in\nEmail: ${createdBanner.email}\nTemporary Password: ${createdBanner.password}`
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Credentials copied to clipboard.')
    } catch {
      toast.error('Unable to copy credentials.')
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const nextErrors = {}
    if (!form.name.trim()) nextErrors.name = 'Full name is required.'
    if (!form.email.trim() || !EMAIL_PATTERN.test(form.email.trim())) {
      nextErrors.email = 'Enter a valid email address.'
    }
    if (form.password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.'
    }
    if (!['admin', 'instructor'].includes(form.role)) {
      nextErrors.role = 'Select a valid role.'
    }
    setErrors(nextErrors)
    setSubmitError('')
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      const created = await createAdminUser({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
        isActive: form.isActive,
        sourcePortalUid: form.sourcePortalUid.trim() || undefined,
      })
      setCreatedBanner({
        name: created.name,
        email: created.email,
        role: created.role,
        password: form.password,
      })
      setForm(INITIAL_FORM)
      setShowPassword(false)
      setErrors({})
      toast.success(`Created ${created.role} account for ${created.name}.`)
      reload()
    } catch (saveError) {
      const message = saveError.message || 'Unable to create user account.'
      setSubmitError(message)
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  return <>
    <PageHeader
      eyebrow="ADMINISTRATION"
      title="User management"
      description="Create and review authorized TechFlex Pulse administrator and instructor accounts."
      actions={<button className="button button-secondary" type="button" onClick={reload} disabled={loading}>
        <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
      </button>}
    />

    <div className="report-scope-note" role="note">
      <ShieldCheck size={16} />
      <span>Admin-only action: accounts are created securely server-side via Firebase Admin SDK without signing you out. Public registration remains disabled.</span>
    </div>

    <section className="panel assessment-form assessment-entry">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">PROVISION ACCOUNT</span>
          <h2>Create new user</h2>
        </div>
        <span className="status-pill status-blue">ADMIN ONLY</span>
      </div>

      {createdBanner && (
        <div className="weekly-summary-banner user-created-banner" role="status">
          <div>
            <b><CheckCircle2 size={15} /> Account created for {createdBanner.name} ({createdBanner.role})</b>
            <small>Email: {createdBanner.email} · Share the temporary password securely now — passwords are never stored in plain text or shown again.</small>
          </div>
          <div className="user-created-actions">
            <button className="button button-secondary report-view-button" type="button" onClick={handleCopyCredentials}>
              <Copy size={13} /> Copy credentials
            </button>
            <button className="button button-secondary report-view-button" type="button" onClick={() => setCreatedBanner(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="assessment-fields">
          <label className="field-block">
            <span>Full name</span>
            <input
              className="assessment-input"
              value={form.name}
              maxLength={120}
              placeholder="e.g. Usman Tariq"
              onChange={(event) => updateField('name', event.target.value)}
              required
            />
            {errors.name && <small className="field-error">{errors.name}</small>}
          </label>

          <label className="field-block">
            <span>Work email</span>
            <input
              className="assessment-input"
              type="email"
              value={form.email}
              maxLength={254}
              placeholder="instructor@techflex.edu"
              autoComplete="off"
              onChange={(event) => updateField('email', event.target.value)}
              required
            />
            {errors.email && <small className="field-error">{errors.email}</small>}
          </label>

          <label className="field-block">
            <span>Role</span>
            <select value={form.role} onChange={(event) => updateField('role', event.target.value)}>
              <option value="instructor">Instructor (scoped access)</option>
              <option value="admin">Administrator (full access)</option>
            </select>
            {errors.role && <small className="field-error">{errors.role}</small>}
          </label>

          <label className="field-block">
            <span>Source portal UID (optional)</span>
            <input
              className="assessment-input"
              value={form.sourcePortalUid}
              maxLength={128}
              placeholder="Link to original portal UID if applicable"
              onChange={(event) => updateField('sourcePortalUid', event.target.value)}
            />
          </label>
        </div>

        <div className="user-password-row">
          <label className="field-block user-password-field">
            <span>Temporary password (minimum 8 characters)</span>
            <div className={`input-wrap user-password-wrap ${errors.password ? 'input-error' : ''}`}>
              <input
                type={showPassword ? 'text' : 'password'}
                value={form.password}
                maxLength={128}
                placeholder="Enter or generate a strong password"
                autoComplete="new-password"
                onChange={(event) => updateField('password', event.target.value)}
                required
              />
              <button
                className="input-action"
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {errors.password && <small className="field-error">{errors.password}</small>}
          </label>
          <button
            className="button button-secondary user-generate-btn"
            type="button"
            onClick={handleGeneratePassword}
          >
            <KeyRound size={15} /> Generate password
          </button>
        </div>

        <label className="weekly-checkbox-row">
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(event) => updateField('isActive', event.target.checked)}
          />
          <span>Account is active (user can sign in to TechFlex Pulse immediately)</span>
        </label>

        {submitError && <p className="form-error-message" role="alert">{submitError}</p>}

        <div className="assessment-submit-row">
          <small>Creates both the Firebase Authentication account and the Pulse Firestore profile atomically.</small>
          <button className="button button-primary" type="submit" disabled={submitting}>
            <UserPlus size={15} /> {submitting ? 'Creating user…' : 'Create user'}
          </button>
        </div>
      </form>
    </section>

    <section className="panel student-directory">
      <div className="table-toolbar">
        <div>
          <b>Provisioned Pulse users</b>
          <small>{users.length} account(s) registered in Pulse Firestore</small>
        </div>
        <span className="status-pill status-neutral">{users.length} USERS</span>
      </div>

      {error ? (
        <div className="student-error" role="alert">
          <div className="empty-illustration"><AlertTriangle size={24} /></div>
          <h2>Users could not be loaded</h2>
          <p>{error}</p>
          <button className="button button-primary" type="button" onClick={reload}>Try again</button>
        </div>
      ) : loading ? (
        <Loading label="Loading provisioned users…" />
      ) : users.length === 0 ? (
        <div className="history-empty">
          <UsersIcon size={24} />
          <b>No user profiles found</b>
          <span>Use the form above to provision your first instructor or admin account.</span>
        </div>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>USER</th>
                <th>EMAIL</th>
                <th>ROLE</th>
                <th>STATUS</th>
                <th>CREATED</th>
              </tr>
            </thead>
            <tbody>
              {users.map((account) => (
                <tr key={account.uid}>
                  <td>
                    <div className="student-identity">
                      <b>{account.name}</b>
                      {account.sourcePortalUid && <small>Portal UID: {account.sourcePortalUid}</small>}
                    </div>
                  </td>
                  <td>{account.email}</td>
                  <td>
                    <span className={`status-pill ${account.role === 'admin' ? 'status-purple' : 'status-blue'}`}>
                      {account.role === 'admin' ? 'Admin' : 'Instructor'}
                    </span>
                  </td>
                  <td>
                    <span className={`status-pill ${account.isActive ? 'status-active' : 'status-neutral'}`}>
                      {account.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="report-nowrap">{formatDate(account.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  </>
}
