import { callSecureApi } from '@/lib/apiClient';

export async function driverCancelDeliverySecure({ order_id, cancellation_reason } = {}) {
  try {
    const data = await callSecureApi('/api/delivery', { action: 'driver_cancel', order_id, cancellation_reason });
    return { data };
  } catch (error) {
    return { data: { error: error.message } };
  }
}
