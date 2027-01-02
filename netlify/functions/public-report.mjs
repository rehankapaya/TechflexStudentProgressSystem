import { getPulseFirestore } from '../functions-shared/portal-access.mjs'
import { createPublicReportHandler } from '../functions-shared/public-report-handler.mjs'

export const handler = createPublicReportHandler({
  getFirestore: getPulseFirestore,
})
