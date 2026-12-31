-- createDeliveryOrder.js (the only writer of delivery_orders until this
-- change) inserted directly from the browser and never collected any
-- payment at all -- no Stripe charge, no wallet debit. api/_handlers/delivery.js
-- already refused to pay a driver out when payment_intent_id was missing,
-- but that column only ever gets set for a card payment -- a wallet-paid
-- order has nothing to flag it as paid-for. payment_collected is an
-- explicit, payment-method-agnostic marker the new secure
-- createDeliveryOrder action sets once (and only once) real payment has
-- actually been collected, wallet or card alike.
alter table public.delivery_orders add column if not exists payment_collected boolean not null default false;

-- Package delivery had no cancellation path at all -- these back the new
-- cancelDelivery/driverCancelDelivery actions in api/_handlers/delivery.js,
-- mirroring the ride_requests columns of the same name.
alter table public.delivery_orders add column if not exists cancellation_reason text;
alter table public.delivery_orders add column if not exists cancelled_by text;
