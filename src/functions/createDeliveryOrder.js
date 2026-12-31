import { callSecureApi } from '@/lib/apiClient';

// Payment is now collected server-side before the order row ever exists
// (see api/_handlers/delivery.js's createDeliveryOrder) -- payment_method
// is required, and confirm_payment_intent_id must be an already-confirmed
// Stripe PaymentIntent id (from StripePaymentForm's onSuccess) for a card
// payment.
export async function createDeliveryOrder({ order_data, payment_method, confirm_payment_intent_id } = {}) {
  const data = await callSecureApi('/api/delivery', {
    action: 'create', order_data, payment_method, confirm_payment_intent_id,
  });
  return { data: { order_number: data?.order?.order_number, ...data } };
}
