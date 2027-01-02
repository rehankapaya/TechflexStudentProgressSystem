import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Loading from '../components/common/Loading'
import Login from '../pages/Login'
import Dashboard from '../pages/Dashboard'
import Students from '../pages/Students'
import Courses from '../pages/Courses'
import Batches from '../pages/Batches'
import Assessments from '../pages/Assessments'
import StudentProgress from '../pages/StudentProgress'
import Reports from '../pages/Reports'
import WeeklyParentReports from '../pages/WeeklyParentReports'
import WhatsAppDelivery from '../pages/WhatsAppDelivery'
import PublicParentReport from '../pages/PublicParentReport'
import ReportHistory from '../pages/ReportHistory'
import Users from '../pages/Users'
import Settings from '../pages/Settings'
import MainLayout from '../layouts/MainLayout'
import { ArrowLeft, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router-dom'

function RequireAuth() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <Loading fullScreen />
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  return <Outlet />
}

function RequireRole({ roles }) {
  const { user } = useAuth()
  if (!roles.includes(user?.role)) return <section className="access-denied"><div className="empty-illustration"><ShieldAlert size={28} /></div><h1>Access restricted</h1><p>Your {user?.role || 'account'} role does not have permission to view this section.</p><Link className="button button-primary" to="/dashboard"><ArrowLeft size={16} /> Return to dashboard</Link></section>
  return <Outlet />
}

function LoginRoute() {
  const { user, loading } = useAuth()
  if (loading) return <Loading fullScreen />
  return user ? <Navigate to="/dashboard" replace /> : <Login />
}

function NotFound() {
  return <main className="not-found"><span className="eyebrow">404 · PAGE NOT FOUND</span><h1>We couldn't find that page</h1><p>The page may have moved or the address may be incorrect.</p><Link className="button button-primary" to="/dashboard">Go to dashboard</Link></main>
}

export default function AppRoutes() {
  return <Routes>
    <Route path="/login" element={<LoginRoute />} />
    <Route path="/parent-report" element={<PublicParentReport />} />
    <Route element={<RequireAuth />}>
      <Route element={<MainLayout />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="students" element={<Students />} />
        <Route path="courses" element={<Courses />} />
        <Route path="batches" element={<Batches />} />
        <Route path="student-progress" element={<StudentProgress />} />
        <Route path="assessments" element={<Assessments />} />
        <Route path="reports" element={<Reports />} />
        <Route path="weekly-reports" element={<WeeklyParentReports />} />
        <Route path="whatsapp-delivery" element={<WhatsAppDelivery />} />
        <Route element={<RequireRole roles={['admin']} />}>
          <Route path="report-history" element={<ReportHistory />} />
          <Route path="users" element={<Users />} />
          <Route path="settings" element={<Settings />} />
        </Route>
      </Route>
    </Route>
    <Route path="*" element={<NotFound />} />
  </Routes>
}
