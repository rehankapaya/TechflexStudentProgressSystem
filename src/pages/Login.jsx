import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Eye, EyeOff, LockKeyhole, Mail, MoveRight, ShieldCheck } from 'lucide-react'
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
    <div className="login-brand"><Brand /></div>
    <section className="login-card">
      <div className="login-heading"><span className="eyebrow">WELCOME BACK</span><h1>Sign in to your workspace</h1><p>Continue supporting every learner's progress.</p></div>
      {authError && <div className="form-alert" role="alert">{authError}</div>}
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <label className="form-label" htmlFor="email">Work email</label>
        <div className={`input-wrap ${errors.email ? 'input-error' : ''}`}><Mail size={17} /><input id="email" type="email" placeholder="you@techflex.edu" autoComplete="email" {...register('email', { required: 'Email is required.', pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address.' } })} /></div>
        {errors.email && <span className="field-error">{errors.email.message}</span>}
        <div className="password-label-row"><label className="form-label" htmlFor="password">Password</label><button className="text-button" type="button" onClick={onReset} disabled={resetting}>{resetting ? 'Sending…' : 'Forgot password?'}</button></div>
        <div className={`input-wrap ${errors.password ? 'input-error' : ''}`}><LockKeyhole size={17} /><input id="password" type={showPassword ? 'text' : 'password'} placeholder="Enter your password" autoComplete="current-password" {...register('password', { required: 'Password is required.' })} /><button className="input-action" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
        {errors.password && <span className="field-error">{errors.password.message}</span>}
        <Button type="submit" disabled={submitting} className="login-submit">{submitting ? 'Signing in…' : 'Sign in'}{!submitting && <MoveRight size={17} />}</Button>
      </form>
      <div className="login-security"><ShieldCheck size={17} /><span>Secure access for provisioned TechFlex accounts</span></div>
      <div className="login-provisioning">Accounts are created by an authorized administrator. Public registration is disabled.</div>
    </section>
    <footer className="login-footer"><span>© {new Date().getFullYear()} TechFlex Institute</span><span>Learn. Practice. Grow.</span></footer>
  </main>
}
