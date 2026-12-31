import { callSecureApi } from '@/lib/apiClient';

export async function acceptDelivery({ order_id } = {}) {
  const data = await callSecureApi('/api/delivery', { action: 'accept', order_id });
  return { data };
}
