import { useState } from 'react'
import { Bell, ChevronDown, LogOut, Menu, Search, UserRound } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'

export default function Header({ onMenu }) {
  const { user, logout } = useAuth()
  const [profileOpen, setProfileOpen] = useState(false)
  const displayName = user?.name || user?.email?.split('@')[0] || 'Team member'
  const initials = displayName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()

  const handleLogout = async () => {
    if (!window.confirm('Are you sure you want to log out of TechFlex Pulse?')) return
    await logout()
  }

  return <header className="topbar">
    <button className="icon-button mobile-menu" onClick={onMenu} aria-label="Open navigation"><Menu size={21} /></button>
    <label className="search-box" title="Search will be available in a future phase"><Search size={17} /><input type="search" placeholder="Search coming soon" aria-label="Search unavailable" disabled /></label>
    <div className="topbar-actions"><button className="icon-button notification-button" disabled title="Notifications will be available in a future phase" aria-label="Notifications unavailable"><Bell size={19} /><i /></button>
      <div className="profile-wrap"><button className="profile-trigger" aria-expanded={profileOpen} onClick={() => setProfileOpen((open) => !open)}><span className="user-avatar">{initials || <UserRound size={17} />}</span><span className="profile-name"><b>{displayName}</b><small>{user?.role === 'admin' ? 'Administrator' : 'Instructor'}</small></span><ChevronDown size={16} /></button>
        {profileOpen && <div className="profile-menu"><div className="profile-menu-user"><b>{displayName}</b><small>{user?.email}</small></div><button onClick={handleLogout}><LogOut size={16} />Log out</button></div>}
      </div>
    </div>
  </header>
}
