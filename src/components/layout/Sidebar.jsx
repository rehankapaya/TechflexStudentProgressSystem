import { NavLink } from 'react-router-dom'
import {
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  FileCheck2,
  FileClock,
  FileText,
  LayoutDashboard,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import Brand from '../common/Brand'

const navSections = [
  {
    caption: 'OVERVIEW',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    ],
  },
  {
    caption: 'ACADEMICS',
    items: [
      { to: '/students', label: 'Students', icon: Users },
      { to: '/courses', label: 'Courses', icon: BookOpen },
      { to: '/batches', label: 'Batches', icon: CalendarDays },
      { to: '/student-progress', label: 'Student Progress', icon: ClipboardCheck },
    ],
  },
  {
    caption: 'REPORTING',
    items: [
      { to: '/reports', label: 'Progress reports', icon: FileText },
      { to: '/weekly-reports', label: 'Weekly parent reports', icon: FileCheck2 },
      { to: '/whatsapp-delivery', label: 'WhatsApp delivery', icon: MessageCircle },
    ],
  },
  {
    caption: 'ADMINISTRATION',
    adminOnly: true,
    items: [
      { to: '/report-history', label: 'Report history', icon: FileClock, adminOnly: true },
      { to: '/users', label: 'Users', icon: UserPlus, adminOnly: true },
      { to: '/settings', label: 'Settings', icon: Settings, adminOnly: true },
    ],
  },
]

export default function Sidebar({ role, collapsed, onToggle, mobileOpen, onClose }) {
  const { user } = useAuth()
  const displayName = user?.name || user?.email?.split('@')[0] || 'Team member'
  const initials = displayName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'TF'
  const visibleSections = navSections
    .filter((section) => !section.adminOnly || role === 'admin')
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => !item.adminOnly || role === 'admin'),
    }))
    .filter((section) => section.items.length > 0)

  return <>
    {mobileOpen && <button className="drawer-scrim" aria-label="Close navigation" onClick={onClose} />}
    <aside className={`sidebar ${collapsed ? 'sidebar-collapsed' : ''} ${mobileOpen ? 'sidebar-mobile-open' : ''}`}>
      <div className="sidebar-top">
        <Brand compact={collapsed} light />
        <button className="icon-button mobile-close sidebar-mobile-close" aria-label="Close navigation" onClick={onClose}>
          <X size={19} />
        </button>
      </div>

      <nav className="side-nav" aria-label="Main navigation">
        {visibleSections.map((section) => (
          <div className="nav-section" key={section.caption}>
            <div className="nav-caption">{section.caption}</div>
            <div className="nav-section-links">
              {section.items.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  title={collapsed ? label : undefined}
                  onClick={onClose}
                  className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}
                >
                  <Icon size={18} strokeWidth={2} aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <div className="sidebar-profile" title={collapsed ? `${displayName} · ${role === 'admin' ? 'Administrator' : 'Instructor'}` : undefined}>
          <span className="sidebar-user-avatar">{initials}</span>
          <span className="sidebar-user-copy">
            <b>{displayName}</b>
            <small>{role === 'admin' ? 'Administrator' : 'Instructor'}</small>
          </span>
          <button
            className="collapse-button"
            type="button"
            onClick={onToggle}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
        </div>
      </div>
    </aside>
  </>
}
