import { LoaderCircle } from 'lucide-react'

export default function Loading({ label = 'Loading TechFlex Pulse…', fullScreen = false }) {
  return <div className={`loading-state ${fullScreen ? 'loading-fullscreen' : ''}`} role="status"><LoaderCircle className="spin" size={24} /><span>{label}</span></div>
}
