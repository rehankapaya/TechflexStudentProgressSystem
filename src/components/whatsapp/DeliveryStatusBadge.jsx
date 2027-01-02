import { DELIVERY_STATUS_META } from '../../../netlify/functions-shared/whatsapp-delivery-config.mjs'

export default function DeliveryStatusBadge({ status }) {
  const meta = DELIVERY_STATUS_META[status] || {
    label: status || 'Pending',
    tone: 'neutral',
    description: undefined,
  }
  return <span
    className={`status-pill status-${meta.tone} report-status-pill`}
    title={meta.description}
  >{meta.label}</span>
}
