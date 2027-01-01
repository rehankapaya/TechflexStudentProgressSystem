import { NavLink } from 'react-router-dom'
import { Activity, BookOpen, CalendarDays, ClipboardCheck, FileClock, FileText, LayoutDashboard, PanelLeftClose, PanelLeftOpen, Settings, Users, X } from 'lucide-react'
import Brand from '../common/Brand'

const navigation = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/students', label: 'Students', icon: Users },
  { to: '/courses', label: 'Courses', icon: BookOpen },
  { to: '/batches', label: 'Batches', icon: CalendarDays },
  { to: '/assessments', label: 'Weekly assessments', icon: ClipboardCheck },
  { to: '/reports', label: 'Progress reports', icon: FileText },
  { to: '/report-history', label: 'Report history', icon: FileClock, adminOnly: true },
  { to: '/settings', label: 'Settings', icon: Settings, adminOnly: true },
]

export default function Sidebar({ role, collapsed, onToggle, mobileOpen, onClose }) {
  const links = navigation.filter((item) => !item.adminOnly || role === 'admin')
  return <>
    {mobileOpen && <button className="drawer-scrim" aria-label="Close navigation" onClick={onClose} />}
    <aside className={`sidebar ${collapsed ? 'sidebar-collapsed' : ''} ${mobileOpen ? 'sidebar-mobile-open' : ''}`}>
      <div className="sidebar-top"><Brand compact={collapsed} /><button className="icon-button mobile-close" aria-label="Close navigation" onClick={onClose}><X size={19} /></button></div>
      <div className="nav-caption">WORKSPACE</div>
      <nav className="side-nav" aria-label="Main navigation">
        {links.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} title={collapsed ? label : undefined} onClick={onClose} className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}><Icon size={19} /><span>{label}</span></NavLink>)}
      </nav>
      <div className="sidebar-bottom">
        <div className="sidebar-promo"><div className="promo-icon"><Activity size={17} /></div><strong>Learn. Practice. Grow.</strong><p>A clearer view of every learner's journey.</p></div>
        <div className="sidebar-org"><span className="org-avatar">TF</span><span className="org-copy"><b>TechFlex Institute</b><small>Learning workspace</small></span><button className="collapse-button" onClick={onToggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>{collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}</button></div>
      </div>
    </aside>
  </>
}
