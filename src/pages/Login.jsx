import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { CheckCircle2, Eye, EyeOff, LockKeyhole, Mail, MoveRight, ShieldCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import Brand from '../components/common/Brand'
import Button from '../components/common/Button'
import { useAuth } from '../context/AuthContext'

export default function Login() {
  const { login, resetPassword, authError } = useAuth()
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [resetting, setResetting] = useState(false)
  const { register, handleSubmit, getValues, formState: { errors } } = useForm({ mode: 'onBlur' })

  const onSubmit = async ({ email, password }) => {
    setSubmitting(true)
    try {
      await login(email, password)
      toast.success('Signed in. Welcome to TechFlex Pulse.')
    } catch (error) {
      toast.error(error.message)
    } finally {
      setSubmitting(false)
    }
  }

  const onReset = async () => {
    const email = getValues('email')?.trim()
    if (!email) {
      toast.error('Enter your email address first.')
      return
    }
    setResetting(true)
    try {
      await resetPassword(email)
      toast.success('Password reset email sent. Check your inbox.')
    } catch (error) {
      toast.error(error.message)
    } finally {
      setResetting(false)
    }
  }

  return <main className="login-page">
    <aside className="login-brand-panel" aria-hidden="true">
      <div className="login-brand-top">
        <Brand light />
      </div>
      <div className="login-brand-copy">
        <span className="login-kicker">TECHFLEX INSTITUTE</span>
        <h2>Track every learner&apos;s academic progress in one place.</h2>
        <p>Weekly assessments, individual progress analytics, parent-ready PDF reports, and free WhatsApp Click-to-Chat delivery.</p>
        <ul className="login-highlights">
          <li><CheckCircle2 size={16} /> Live student, course &amp; batch sync</li>
          <li><CheckCircle2 size={16} /> Weekly assessments &amp; performance trends</li>
          <li><CheckCircle2 size={16} /> Secure expiring parent report links</li>
        </ul>
      </div>
      <div className="login-brand-foot">© {new Date().getFullYear()} TechFlex Institute · Learn. Practice. Grow.</div>
    </aside>

    <section className="login-form-panel">
      <div className="login-mobile-brand"><Brand /></div>
      <div className="login-card">
        <div className="login-heading">
          <span className="eyebrow">WORKSPACE ACCESS</span>
          <h1>Sign in to TechFlex Pulse</h1>
          <p>Use your provisioned instructor or administrator account.</p>
        </div>

        {authError && <div className="form-alert" role="alert">{authError}</div>}

        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <label className="form-label" htmlFor="email">Work email</label>
          <div className={`input-wrap ${errors.email ? 'input-error' : ''}`}>
            <Mail size={17} aria-hidden="true" />
            <input
              id="email"
              type="email"
              placeholder="you@techflex.edu"
              autoComplete="email"
              {...register('email', {
                required: 'Email is required.',
                pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address.' },
              })}
            />
          </div>
          {errors.email && <span className="field-error">{errors.email.message}</span>}

          <div className="password-label-row">
            <label className="form-label" htmlFor="password">Password</label>
            <button className="text-button" type="button" onClick={onReset} disabled={resetting}>
              {resetting ? 'Sending…' : 'Forgot password?'}
            </button>
          </div>
          <div className={`input-wrap ${errors.password ? 'input-error' : ''}`}>
            <LockKeyhole size={17} aria-hidden="true" />
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Enter your password"
              autoComplete="current-password"
              {...register('password', { required: 'Password is required.' })}
            />
            <button
              className="input-action"
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          {errors.password && <span className="field-error">{errors.password.message}</span>}

          <Button type="submit" disabled={submitting} className="login-submit">
            {submitting ? 'Signing in…' : 'Sign in'}
            {!submitting && <MoveRight size={17} />}
          </Button>
        </form>

        <div className="login-security">
          <ShieldCheck size={16} aria-hidden="true" />
          <span>Role-based access verified server-side</span>
        </div>
        <div className="login-provisioning">
          Accounts are provisioned by an authorized TechFlex administrator. Public registration is disabled.
        </div>
      </div>
      <footer className="login-mobile-footer">© {new Date().getFullYear()} TechFlex Institute</footer>
    </section>
  </main>
}
