import { base44 } from "@/api/base44Client";

// Both consumers (RealTimeDriverMap.jsx's demand-hotspot overlay and
// AIDriverAssistant.jsx) read insights.demand_forecast.{current_demand,
// next_hour_prediction,high_demand_areas,peak_hours_today} and
// insights.route_suggestions -- this used to return a flat array of
// {title,description} instead, so neither ever rendered anything. There's
// no historical ride-demand dataset to train a real forecasting model on,
// but there IS real, live data: every currently-unmatched ride request's
// actual pickup location. Cluster those into real hotspots instead of
// inventing coordinates or a fabricated "score".
function haversineMiles([lat1, lon1], [lat2, lon2]) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ~0.01 degrees is roughly 0.7 miles -- fine enough to separate distinct
// neighborhoods without splitting one pickup cluster into many tiny ones.
const GRID_SIZE = 0.01;

export async function getPredictiveInsights({ current_location, time_of_day } = {}) {
  const hour = time_of_day ?? new Date().getHours();

  const pending = await base44.entities.RideRequest.filter({ status: 'requested', driver_status: 'pending' }).catch(() => []);
  const withCoords = (pending || []).filter((r) => Array.isArray(r.pickup_coords) && r.pickup_coords.length === 2);

  const buckets = new Map();
  for (const ride of withCoords) {
    const [lat, lng] = ride.pickup_coords;
    const key = `${Math.round(lat / GRID_SIZE)}:${Math.round(lng / GRID_SIZE)}`;
    if (!buckets.has(key)) buckets.set(key, { lats: [], lngs: [], addresses: [] });
    const b = buckets.get(key);
    b.lats.push(lat);
    b.lngs.push(lng);
    if (ride.pickup_address) b.addresses.push(ride.pickup_address);
  }

  const high_demand_areas = [...buckets.values()]
    .map((b) => {
      const lat = b.lats.reduce((s, v) => s + v, 0) / b.lats.length;
      const lng = b.lngs.reduce((s, v) => s + v, 0) / b.lngs.length;
      const count = b.lats.length;
      return {
        lat,
        lng,
        count,
        area_name: b.addresses[0] || `Pickup cluster (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
        demand_level: count >= 4 ? 'high' : count >= 2 ? 'medium' : 'low',
        distance_from_driver: current_location ? `${haversineMiles(current_location, [lat, lng]).toFixed(1)} mi` : null,
      };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const totalPending = withCoords.length;
  const current_demand = totalPending >= 8 ? 'high' : totalPending >= 3 ? 'medium' : 'low';

  let next_hour_prediction = 'steady';
  let peak_hours_today = [];
  if ((hour >= 7 && hour <= 9) || (hour >= 16 && hour <= 19)) {
    next_hour_prediction = 'rising (rush hour)';
    peak_hours_today = ['7-9 AM', '4-7 PM'];
  } else if (hour >= 22 || hour <= 2) {
    next_hour_prediction = 'concentrated around nightlife areas';
    peak_hours_today = ['10 PM-2 AM'];
  } else {
    peak_hours_today = ['7-9 AM', '4-7 PM'];
  }

  const top = high_demand_areas[0];
  const route_suggestions = top
    ? [{
        destination: top.area_name,
        reason: `${top.count} unmatched ride request${top.count === 1 ? '' : 's'} currently waiting here`,
        estimated_rides_per_hour: top.count,
      }]
    : [];

  return {
    data: {
      insights: {
        demand_forecast: { current_demand, next_hour_prediction, high_demand_areas, peak_hours_today },
        route_suggestions,
      },
    },
  };
}
