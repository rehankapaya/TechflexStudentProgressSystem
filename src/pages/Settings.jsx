import { BellRing, Building2, CircleUserRound, ShieldCheck } from 'lucide-react'
import PageHeader from '../components/common/PageHeader'
import { useAuth } from '../context/AuthContext'

function SettingsCard({ icon: Icon, title, description, children }) {
  return <section className="panel settings-card"><div className="settings-card-heading"><span className="settings-icon"><Icon size={18} /></span><span><b>{title}</b><small>{description}</small></span></div>{children}</section>
}

export default function Settings() {
  const { user } = useAuth()
  const name = user?.name || '—'
  return <>
    <PageHeader eyebrow="PREFERENCES" title="Settings" description="Review your account and TechFlex Pulse workspace details." />
    <div className="settings-grid">
      <SettingsCard icon={CircleUserRound} title="Profile information" description="Your provisioned account details">
        <div className="settings-detail"><span>Full name</span><b>{name}</b></div>
        <div className="settings-detail"><span>Email address</span><b>{user?.email || '—'}</b></div>
      </SettingsCard>
      <SettingsCard icon={ShieldCheck} title="Account information" description="Access and role details">
        <div className="settings-detail"><span>Account role</span><b className="capitalize">{user?.role || '—'}</b></div>
        <div className="settings-detail"><span>Account status</span><b className="active-indicator">Active</b></div>
        <p className="settings-note">Profile access is managed by an authorized TechFlex administrator.</p>
      </SettingsCard>
      <SettingsCard icon={Building2} title="Application information" description="Your learning operations workspace">
        <div className="settings-detail"><span>Application</span><b>TechFlex Pulse</b></div>
        <div className="settings-detail"><span>Organization</span><b>TechFlex Institute</b></div>
        <div className="settings-detail"><span>Release</span><b>Phases 2.1–2.7 complete (local)</b></div>
      </SettingsCard>
      <SettingsCard icon={BellRing} title="Reporting preferences" description="Current parent reporting delivery setup">
        <div className="preference-row">
          <span><b>Parent delivery channel</b><small>Free official WhatsApp Click-to-Chat (manual Send)</small></span>
          <span className="status-pill status-active">ACTIVE</span>
        </div>
        <div className="preference-row">
          <span><b>Secure parent report links</b><small>Read-only expiring links with SHA-256 token hashing</small></span>
          <span className="status-pill status-active">ACTIVE</span>
        </div>
      </SettingsCard>
    </div>
  </>
}
