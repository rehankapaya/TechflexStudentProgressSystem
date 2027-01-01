import { useState } from 'react'
import { Outlet } from 'react-router-dom'
import Sidebar from '../components/layout/Sidebar'
import Header from '../components/layout/Header'
import { useAuth } from '../context/AuthContext'

export default function MainLayout() {
  const { user } = useAuth()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  return <div className="app-shell">
    <Sidebar role={user?.role} collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />
    <div className={`main-column ${collapsed ? 'main-column-collapsed' : ''}`}>
      <Header onMenu={() => setMobileOpen(true)} />
      <main className="page-content"><Outlet /></main>
      <footer className="app-footer"><span>TechFlex Pulse <i>·</i> Learn. Practice. Grow.</span><span>TechFlex Institute</span></footer>
    </div>
  </div>
}
