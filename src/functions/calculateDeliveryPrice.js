// Preview-only mirror of api/_lib/deliveryPricing.js's calculateDeliveryPriceServer.
// This runs purely client-side (no server round-trip) so the price shown
// while filling out the form is instant -- but it is NEVER what's actually
// charged. createDeliveryOrder recomputes the same formula server-side from
// the same raw inputs and charges that instead, so a tampered request here
// can change what the user previews, never what gets paid. Keep both
// formulas in lockstep.
const BASE_FEE = 3.99;
const PER_MILE = 1.25;
const PACKAGE_SURCHARGE = {
  envelope: 0, small_box: 0, medium_box: 1, large_box: 2.5, fragile: 3, food: 1.5, documents: 0,
};
const WEIGHT_FREE_LBS = 5;
const WEIGHT_SURCHARGE_PER_LB = 0.5;
const DELIVERY_TYPE_MULTIPLIER = { standard: 1, express: 1.5, same_day: 1.75, scheduled: 1 };
const SCHEDULED_DISCOUNT = 2;
const URGENCY_SURCHARGE = { normal: 0, urgent: 5, critical: 15 };
const PLATFORM_FEE_RATE = 0.15;
const INSURANCE_RATE = 0.02;

function haversineMiles([lat1, lon1], [lat2, lon2]) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const round2 = (n) => Math.round(n * 100) / 100;

export async function calculateDeliveryPrice({
  pickup_coords, delivery_coords, package_type, package_weight, package_value, delivery_type, urgency_level,
} = {}) {
  if (!pickup_coords || !delivery_coords) {
    return { data: { error: 'pickup_coords and delivery_coords are required' } };
  }

  const distance_miles = round2(haversineMiles(pickup_coords, delivery_coords));
  const distance_fee = round2(distance_miles * PER_MILE);
  const package_surcharge = PACKAGE_SURCHARGE[package_type] ?? 0;
  const weight = Number(package_weight) || 0;
  const weight_surcharge = weight > WEIGHT_FREE_LBS ? round2((weight - WEIGHT_FREE_LBS) * WEIGHT_SURCHARGE_PER_LB) : 0;
  const urgency_surcharge = URGENCY_SURCHARGE[urgency_level] ?? 0;
  const value = Number(package_value) || 0;
  const insurance_fee = value > 0 ? round2(Math.max(1, value * INSURANCE_RATE)) : 0;
  const surge_multiplier = 1;
  const surge_fee = 0;

  const typeMultiplier = DELIVERY_TYPE_MULTIPLIER[delivery_type] ?? 1;
  let subtotal = round2((BASE_FEE + distance_fee) * typeMultiplier + package_surcharge + weight_surcharge + urgency_surcharge + insurance_fee + surge_fee);
  if (delivery_type === 'scheduled') subtotal = round2(Math.max(0, subtotal - SCHEDULED_DISCOUNT));

  const platform_fee = round2(subtotal * PLATFORM_FEE_RATE);
  const total_price = round2(subtotal + platform_fee);
  const driver_earnings = subtotal;

  const uber_estimate = round2(total_price * 1.6);
  const savings_percentage = uber_estimate > 0 ? Math.round(((uber_estimate - total_price) / uber_estimate) * 100) : 0;

  const estimated_duration_minutes = Math.max(10, Math.round(10 + distance_miles * 3));

  return {
    data: {
      pricing: {
        base_price: round2(BASE_FEE * typeMultiplier),
        distance_miles, distance_fee,
        package_surcharge, weight_surcharge, urgency_surcharge, insurance_fee,
        surge_fee, surge_multiplier,
        platform_fee, driver_earnings, total_price,
        estimated_duration_minutes,
        uber_comparison: { uber_estimate, savings_percentage },
      },
    },
  };
}
