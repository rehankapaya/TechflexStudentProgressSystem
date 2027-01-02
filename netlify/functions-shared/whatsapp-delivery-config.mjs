export const DELIVERY_STATUSES = Object.freeze([
  'pending',
  'pdf_generated',
  'whatsapp_opened',
  'manually_confirmed',
  'failed',
])

export const DELIVERY_STATUS_META = Object.freeze({
  pending: Object.freeze({
    label: 'Pending',
    tone: 'neutral',
    description: 'Ready to prepare PDF, secure link, and WhatsApp message.',
  }),
  pdf_generated: Object.freeze({
    label: 'PDF Generated',
    tone: 'blue',
    description: 'PDF downloaded. Open WhatsApp and attach the PDF manually.',
  }),
  whatsapp_opened: Object.freeze({
    label: 'WhatsApp Opened',
    tone: 'amber',
    description: 'WhatsApp link was opened. Not yet confirmed as sent.',
  }),
  manually_confirmed: Object.freeze({
    label: 'Manually Confirmed',
    tone: 'active',
    description: 'An authorized user confirmed manually pressing Send in WhatsApp (not API-verified).',
  }),
  failed: Object.freeze({
    label: 'Failed',
    tone: 'danger',
    description: 'Workflow could not be completed. Review the reason and retry.',
  }),
})

export const DEFAULT_LINK_EXPIRY_DAYS = 30
export const MAX_LINK_EXPIRY_DAYS = 90
export const MIN_LINK_EXPIRY_DAYS = 1

export const ALLOWED_DELIVERY_TRANSITIONS = Object.freeze({
  pending: Object.freeze(['pdf_generated', 'whatsapp_opened', 'manually_confirmed', 'failed']),
  pdf_generated: Object.freeze(['pdf_generated', 'whatsapp_opened', 'manually_confirmed', 'failed']),
  whatsapp_opened: Object.freeze(['pdf_generated', 'whatsapp_opened', 'manually_confirmed', 'failed']),
  manually_confirmed: Object.freeze([]),
  failed: Object.freeze(['pending']),
})

export const MANUAL_WORKFLOW_INSTRUCTION = 'Download the PDF, open WhatsApp, attach the downloaded PDF and press Send. Return here and confirm the message was sent.'

export function canTransitionDeliveryStatus(currentStatus, nextStatus) {
  if (!DELIVERY_STATUSES.includes(currentStatus) || !DELIVERY_STATUSES.includes(nextStatus)) {
    return false
  }
  return ALLOWED_DELIVERY_TRANSITIONS[currentStatus]?.includes(nextStatus) === true
}
