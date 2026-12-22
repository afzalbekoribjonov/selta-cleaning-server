import { apiPost } from './api'
import type { OnsitePaymentBody } from './onsite-payment'

export async function changeOrderStatus(
  orderId: string,
  toStatus: string,
  actorName?: string,
  payment?: OnsitePaymentBody,
): Promise<void> {
  await apiPost('/changeOrderStatus', { orderId, toStatus, actorName, ...payment })
}
