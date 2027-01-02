import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Bell, ChevronDown, ChevronRight, LogOut, Menu, Search, Settings, UserRound } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'

const ROUTE_TITLES = {
  '/dashboard': 'Dashboard',
  '/students': 'Students',
  '/courses': 'Courses',
  '/batches': 'Batches',
  '/student-progress': 'Student Progress',
  '/assessments': 'Legacy assessments',
  '/reports': 'Progress reports',
  '/weekly-reports': 'Weekly parent reports',
  '/whatsapp-delivery': 'WhatsApp delivery',
  '/report-history': 'Report history',
  '/users': 'User management',
  '/settings': 'Settings',
}

export default function Header({ onMenu }) {
  const { user, logout } = useAuth()
  const location = useLocation()
  const [profileOpen, setProfileOpen] = useState(false)
  const menuRef = useRef(null)

  const displayName = user?.name || user?.email?.split('@')[0] || 'Team member'
  const initials = displayName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  const currentTitle = ROUTE_TITLES[location.pathname] || 'Workspace'

  useEffect(() => {
    if (!profileOpen) return undefined
    const handleOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setProfileOpen(false)
      }
    }
    const handleEscape = (event) => {
      if (event.key === 'Escape') setProfileOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [profileOpen])

  const handleLogout = async () => {
    setProfileOpen(false)
    if (!window.confirm('Are you sure you want to log out of TechFlex Pulse?')) return
    await logout()
  }

  return <header className="topbar">
    <div className="topbar-left">
      <button className="icon-button mobile-menu" type="button" onClick={onMenu} aria-label="Open navigation">
        <Menu size={20} />
      </button>
      <div className="topbar-breadcrumb" aria-label="Current page">
        <span className="breadcrumb-root">TechFlex Pulse</span>
        <ChevronRight size={14} className="breadcrumb-sep" aria-hidden="true" />
        <strong className="breadcrumb-current">{currentTitle}</strong>
      </div>
    </div>

    <div className="topbar-actions">
      <div className="search-box search-box-disabled" title="Global search is not yet available — use page-level search filters">
        <Search size={15} aria-hidden="true" />
        <input type="search" placeholder="Use page filters to search" aria-label="Global search unavailable" disabled />
        <span className="header-soon-tag">SOON</span>
      </div>

      <button
        className="icon-button notification-button"
        type="button"
        disabled
        title="Notifications are not yet implemented"
        aria-label="Notifications unavailable"
      >
        <Bell size={18} />
      </button>

      <div className="profile-wrap" ref={menuRef}>
        <button
          className="profile-trigger"
          type="button"
          aria-expanded={profileOpen}
          aria-haspopup="menu"
          onClick={() => setProfileOpen((open) => !open)}
        >
          <span className="user-avatar">{initials || <UserRound size={16} />}</span>
          <span className="profile-name">
            <b>{displayName}</b>
            <small>{user?.role === 'admin' ? 'Administrator' : 'Instructor'}</small>
          </span>
          <ChevronDown size={15} className={`profile-chevron ${profileOpen ? 'profile-chevron-open' : ''}`} aria-hidden="true" />
        </button>

        {profileOpen && (
          <div className="profile-menu" role="menu">
            <div className="profile-menu-user">
              <b>{displayName}</b>
              <small>{user?.email}</small>
              <span className="status-pill status-blue profile-role-pill">
                {user?.role === 'admin' ? 'Admin' : 'Instructor'}
              </span>
            </div>
            {user?.role === 'admin' && (
              <Link to="/settings" className="profile-menu-link" role="menuitem" onClick={() => setProfileOpen(false)}>
                <Settings size={15} /> Settings
              </Link>
            )}
            <button type="button" className="profile-menu-logout" role="menuitem" onClick={handleLogout}>
              <LogOut size={15} /> Log out
            </button>
          </div>
        )}
      </div>
    </div>
  </header>
}
