import { getSupabaseAdmin } from '../_lib/supabaseAdmin.js';
import { requireUser } from '../_lib/auth.js';
import { retrievePaymentIntent, refundPaymentIntent } from '../_lib/stripe.js';
import { consumeVerifiedPaymentIntent, round2 } from '../_lib/orderHelpers.js';
import { calculateDeliveryPriceServer } from '../_lib/deliveryPricing.js';

// Package delivery had no cancellation path at all -- unlike rides, there
// was no way for a sender to back out once an order was placed. Mirrors
// rides.js's CANCELLATION_FEE_BY_STATUS: free before a driver is assigned,
// a small fee once a driver has committed time to it.
const CANCELLATION_FEE_BY_STATUS = {
  pending: 0,
  driver_assigned: 2,
  picked_up: 5,
};

// Backs createDeliveryOrder, acceptDelivery, and completeDelivery. action
// defaults to 'update_status' so existing completeDelivery.js callers
// (which never sent an action field) keep working unchanged.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  let user;
  try {
    user = await requireUser(req);
  } catch (err) {
    return res.status(err.statusCode || 401).json({ error: err.message });
  }

  const admin = getSupabaseAdmin();
  const action = req.body?.action || 'update_status';

  try {
    if (action === 'create') return res.status(200).json(await createDeliveryOrder(admin, user, req.body));
    if (action === 'accept') return res.status(200).json(await acceptDelivery(admin, user, req.body));
    if (action === 'cancel') return res.status(200).json(await cancelDelivery(admin, user, req.body));
    if (action === 'driver_cancel') return res.status(200).json(await driverCancelDelivery(admin, user, req.body));
    return res.status(200).json(await updateDeliveryStatus(admin, user, req.body));
  } catch (err) {
    console.error('delivery handler error:', err);
    return res.status(200).json({ error: err.message });
  }
}

// createDeliveryOrder.js used to insert delivery_orders directly from the
// browser with no payment step at all, and trusted whatever "total_price"
// the client's own (also purely client-side) price-preview function
// produced. This recomputes the real price server-side from the raw
// inputs -- the only numbers that matter -- then collects real payment
// (escrow wallet debit, or a verified Stripe charge) BEFORE the order row
// ever exists, the same order rides already follow in requestRide.
async function createDeliveryOrder(admin, user, { order_data, payment_method, confirm_payment_intent_id }) {
  if (!order_data?.pickup_address || !order_data?.delivery_address) {
    throw new Error('pickup_address and delivery_address are required');
  }
  if (!order_data?.pickup_coords || !order_data?.delivery_coords) {
    throw new Error('A confirmed pickup and delivery address (with coordinates) are required');
  }
  if (!payment_method) throw new Error('payment_method is required');

  const pricing = calculateDeliveryPriceServer({
    pickup_coords: order_data.pickup_coords,
    delivery_coords: order_data.delivery_coords,
    package_type: order_data.package_type,
    package_weight: order_data.package_weight,
    package_value: order_data.package_value,
    delivery_type: order_data.delivery_type,
    urgency_level: order_data.urgency_level,
  });

  let paymentIntentId = null;
  if (payment_method === 'wallet') {
    const { error } = await admin.rpc('wallet_move', {
      p_from_email: user.email, p_to_email: null, p_debit_amount: pricing.total_price, p_credit_amount: null,
      p_reference_type: 'delivery_fare', p_reference_id: null,
      p_memo: `Delivery from ${order_data.pickup_address} to ${order_data.delivery_address}`,
    });
    if (error) throw error;
  } else if (payment_method === 'card') {
    if (!confirm_payment_intent_id) throw new Error('confirm_payment_intent_id is required for card payment');
    const intent = await retrievePaymentIntent(confirm_payment_intent_id);
    await consumeVerifiedPaymentIntent(admin, intent, {
      expectedAmountCents: Math.round(pricing.total_price * 100),
      buyerEmail: user.email,
      referenceType: 'delivery_fare',
    });
    paymentIntentId = intent.id;
  } else {
    throw new Error(`Unknown payment_method "${payment_method}"`);
  }

  const orderNumber = `DEL-${Date.now().toString(36).toUpperCase()}`;
  const { data: row, error } = await admin
    .from('delivery_orders')
    .insert({
      order_number: orderNumber,
      sender_email: user.email,
      sender_name: order_data.sender_name,
      sender_phone: order_data.sender_phone,
      pickup_address: order_data.pickup_address,
      delivery_address: order_data.delivery_address,
      package_type: order_data.package_type,
      package_weight: order_data.package_weight,
      package_value: order_data.package_value,
      delivery_type: order_data.delivery_type,
      urgency_level: order_data.urgency_level,
      pickup_coords: order_data.pickup_coords,
      delivery_coords: order_data.delivery_coords,
      distance_miles: pricing.distance_miles,
      price_total: pricing.total_price,
      driver_earnings: pricing.driver_earnings,
      payment_intent_id: paymentIntentId,
      payment_collected: true,
      status: 'pending',
    })
    .select()
    .single();
  if (error) {
    // Payment already succeeded at this point -- refund/release it rather
    // than silently keeping the sender's money with no order to show for it.
    if (payment_method === 'wallet') {
      await admin.rpc('wallet_move', {
        p_from_email: null, p_to_email: user.email, p_debit_amount: null, p_credit_amount: pricing.total_price,
        p_reference_type: 'delivery_fare_refund', p_reference_id: null, p_memo: 'Delivery order creation failed',
      }).catch((e) => console.error('Failed to refund delivery fare after insert failure:', e));
    }
    throw error;
  }

  return { order: row, estimated_wait_minutes: 30, pricing };
}

// DeliveryDriverHub.jsx used to accept an order with a plain client-side
// DeliveryOrder.update() -- no WHERE-guard on status/driver_email, so two
// drivers tapping Accept on the same order at the same moment could both
// "win" it. This mirrors api/_handlers/rides.js's acceptRide: the update
// itself only succeeds if the row is still unclaimed at the moment it
// runs, which is the only way two concurrent requests can't both succeed.
async function acceptDelivery(admin, user, { order_id }) {
  const { data: order, error } = await admin
    .from('delivery_orders')
    .update({
      driver_email: user.email,
      status: 'driver_assigned',
    })
    .eq('id', order_id)
    .eq('status', 'pending')
    .is('driver_email', null)
    .neq('sender_email', user.email)
    .select()
    .single();
  if (error || !order) throw new Error('This delivery is no longer available');

  const trackingUpdates = [
    ...(order.tracking_updates || []),
    { timestamp: new Date().toISOString(), status: 'driver_assigned', message: 'Driver accepted delivery', location: order.pickup_address },
  ];
  await admin.from('delivery_orders').update({ tracking_updates: trackingUpdates }).eq('id', order_id);

  if (order.sender_email) {
    await admin.from('notifications').insert({
      recipient_email: order.sender_email,
      type: 'system_alert',
      title: '🚚 Driver Assigned',
      message: `A driver has been assigned to your delivery #${order.order_number?.substring(0, 8) || order_id}`,
      reference_type: 'delivery',
      reference_id: order_id,
    });
  }

  return { success: true, order };
}

async function updateDeliveryStatus(admin, user, { order_id, new_status, message }) {
  const { data: order, error: fetchError } = await admin.from('delivery_orders').select('*').eq('id', order_id).single();
  if (fetchError || !order) throw new Error('Delivery order not found');
  if (order.driver_email !== user.email) throw new Error('You are not the assigned driver for this delivery');

  const { error: updateError } = await admin
    .from('delivery_orders')
    .update({ status: new_status, tracking_updates: [...(order.tracking_updates || []), { status: new_status, message, at: new Date().toISOString() }] })
    .eq('id', order_id);
  if (updateError) throw updateError;

  if (new_status === 'delivered' && order.status !== 'delivered') {
    // createDeliveryOrder's secure 'create' action now collects real
    // payment (wallet escrow debit or a verified Stripe charge) before an
    // order row ever exists, and stamps payment_collected true. A wallet
    // payment has no payment_intent_id at all, so that column alone can't
    // tell a paid order from an unpaid one -- payment_collected can, for
    // either payment method. Orders inserted before this migration (if
    // any slipped through the old unsecured path) still correctly have
    // payment_collected = false and are refused here rather than paid out
    // of the platform's ledger for nothing.
    if (!order.payment_collected) {
      console.error('Refusing to pay delivery earnings for', order_id, '-- no payment was ever collected for this order');
    } else {
      const earnings = order.driver_earnings || order.price_total * 0.8 || 5;
      const { error: moveError } = await admin.rpc('wallet_move', {
        p_from_email: null,
        p_to_email: user.email,
        p_debit_amount: null,
        p_credit_amount: earnings,
        p_reference_type: 'delivery_earnings',
        p_reference_id: order_id,
        p_memo: null,
      });
      if (moveError) console.error('Failed to credit delivery earnings for', order_id, moveError);
    }
  }

  return { success: true };
}

// Package delivery previously had no cancellation path for senders at all.
// Mirrors cancelRide in rides.js: recompute the fee server-side from the
// order's CURRENT status (never trust a client-supplied fee), pay it to
// the driver if one was already assigned, then refund the rest of what
// was actually collected the same way it was paid (wallet credit or a
// real Stripe refund).
async function cancelDelivery(admin, user, { order_id, cancellation_reason }) {
  const { data: order, error: fetchError } = await admin.from('delivery_orders').select('*').eq('id', order_id).single();
  if (fetchError || !order) throw new Error('Delivery order not found');
  if (order.sender_email !== user.email) throw new Error('You are not the sender of this delivery');
  if (order.status === 'cancelled') return { success: true };
  if (['in_transit', 'delivered'].includes(order.status)) {
    throw new Error('This delivery is already in progress and can no longer be cancelled');
  }

  const fee = CANCELLATION_FEE_BY_STATUS[order.status] ?? 0;

  if (fee > 0 && order.driver_email) {
    const { error: moveError } = await admin.rpc('wallet_move', {
      p_from_email: user.email,
      p_to_email: order.driver_email,
      p_debit_amount: fee,
      p_credit_amount: fee,
      p_reference_type: 'delivery_cancellation_fee',
      p_reference_id: order_id,
      p_memo: cancellation_reason || null,
    });
    if (moveError) {
      if (String(moveError.message).includes('insufficient balance')) throw new Error('Insufficient balance to pay the cancellation fee');
      throw moveError;
    }
  }

  const refundAmount = order.payment_collected ? round2((order.price_total || 0) - fee) : 0;
  if (refundAmount > 0) {
    if (!order.payment_intent_id) {
      const { error: refundError } = await admin.rpc('wallet_move', {
        p_from_email: null, p_to_email: user.email, p_debit_amount: null, p_credit_amount: refundAmount,
        p_reference_type: 'delivery_cancellation_refund', p_reference_id: order_id, p_memo: null,
      });
      if (refundError) throw refundError;
    } else {
      await refundPaymentIntent({ paymentIntentId: order.payment_intent_id, amountCents: Math.round(refundAmount * 100) });
    }
  }

  const { error } = await admin
    .from('delivery_orders')
    .update({ status: 'cancelled', cancellation_reason, cancelled_by: user.email })
    .eq('id', order_id);
  if (error) throw error;

  if (order.driver_email) {
    await admin.from('notifications').insert({
      recipient_email: order.driver_email,
      type: 'system_alert',
      title: 'Delivery Cancelled',
      message: `The sender cancelled delivery #${order.order_number?.substring(0, 8) || order_id}.`,
      reference_type: 'delivery',
      reference_id: order_id,
    });
  }

  return { success: true, fee_charged: fee, refunded: refundAmount };
}

// A driver backing out releases the order back to the pool rather than
// leaving the customer stuck with an assigned driver who never shows.
async function driverCancelDelivery(admin, user, { order_id, cancellation_reason }) {
  const { data: order, error: fetchError } = await admin.from('delivery_orders').select('*').eq('id', order_id).single();
  if (fetchError || !order) throw new Error('Delivery order not found');
  if (order.driver_email !== user.email) throw new Error('You are not the assigned driver for this delivery');
  if (['cancelled', 'delivered'].includes(order.status)) return { success: true };

  const { error } = await admin
    .from('delivery_orders')
    .update({ status: 'pending', driver_email: null, cancellation_reason, cancelled_by: user.email })
    .eq('id', order_id);
  if (error) throw error;

  if (order.sender_email) {
    await admin.from('notifications').insert({
      recipient_email: order.sender_email,
      type: 'system_alert',
      title: 'Driver Cancelled',
      message: `Your driver had to cancel delivery #${order.order_number?.substring(0, 8) || order_id}. We're finding another one now.`,
      reference_type: 'delivery',
      reference_id: order_id,
    });
  }

  return { success: true };
}
