import { callSecureApi } from '@/lib/apiClient';

export async function ratePassenger({ ride_id, rating, review } = {}) {
  const data = await callSecureApi('/api/rides', { action: 'rate_passenger', ride_id, rating, review });
  return { data };
}
