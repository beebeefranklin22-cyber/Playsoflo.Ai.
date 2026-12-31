import React, { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { createPageUrl } from "@/utils";
import {
  Truck, Package, DollarSign, MapPin,
  ArrowLeft, Navigation, TrendingUp, Car, Camera, MessageCircle, X
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { motion } from "framer-motion";
import { toast } from "sonner";
import VehicleManagementModal from "../components/delivery/VehicleManagementModal";
import ProofOfDeliveryModal from "../components/delivery/ProofOfDeliveryModal";
import DriverEarningsSummary from "../components/delivery/DriverEarningsSummary";
import DeliveryChatModal from "../components/chat/DeliveryChatModal";
import DeliveryCancellationModal from "../components/delivery/DeliveryCancellationModal";
import { filterNearbyRequests, DEFAULT_DRIVER_RADIUS_MILES } from "@/lib/geoUtils";
import { useNewArrivalAlert } from "@/hooks/useNewArrivalAlert";
import IncomingWorkAlert from "../components/notifications/IncomingWorkAlert";

export default function DeliveryDriverHub() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [currentUser, setCurrentUser] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [showProofModal, setShowProofModal] = useState(false);
  const [deliveryForProof, setDeliveryForProof] = useState(null);
  const [chatDelivery, setChatDelivery] = useState(null);
  const [cancelDelivery, setCancelDelivery] = useState(null);
  const [driverLocation, setDriverLocation] = useState(null);

  useEffect(() => {
    base44.auth.me().then(setCurrentUser).catch(() => {});
    // Capture driver's current location to only show nearby deliveries
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setDriverLocation([pos.coords.latitude, pos.coords.longitude]),
        (err) => console.log("Location error:", err),
        { enableHighAccuracy: true }
      );
    }
  }, []);

  const { data: availableOrders = [] } = useQuery({
    queryKey: ['available-deliveries', driverLocation],
    queryFn: async () => {
      const orders = await base44.entities.DeliveryOrder.filter({ status: 'pending' });
      // Only show deliveries whose pickup is within the driver's service radius.
      // Without a location we can't verify proximity, so show nothing (prevents a
      // South Carolina driver from seeing a New Mexico order).
      if (!driverLocation) return [];
      return filterNearbyRequests(orders, driverLocation, (o) => o.pickup_coords);
    },
    refetchInterval: 5000,
    refetchOnWindowFocus: true
  });

  const [newDeliveryRequest, clearNewDeliveryRequest] = useNewArrivalAlert(availableOrders, (o) => o.id);

  const { data: myActiveDeliveries = [] } = useQuery({
    queryKey: ['my-active-deliveries', currentUser?.email],
    queryFn: async () => {
      if (!currentUser) return [];
      return await base44.entities.DeliveryOrder.filter({
        driver_email: currentUser.email,
        status: { $in: ['driver_assigned', 'picked_up', 'in_transit', 'out_for_delivery'] }
      });
    },
    enabled: !!currentUser,
    refetchInterval: 5000,
    refetchOnWindowFocus: true
  });

  const { data: todayEarnings = 0 } = useQuery({
    queryKey: ['driver-delivery-earnings', currentUser?.email],
    queryFn: async () => {
      if (!currentUser) return 0;
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      const completed = await base44.entities.DeliveryOrder.filter({
        driver_email: currentUser.email,
        status: 'delivered'
      });
      
      const todayDeliveries = completed.filter(d => 
        new Date(d.delivery_time) >= today
      );
      
      return todayDeliveries.reduce((sum, d) => sum + (d.driver_earnings || 0), 0);
    },
    enabled: !!currentUser,
    refetchInterval: 15000,
    refetchOnWindowFocus: true
  });

  const acceptOrderMutation = useMutation({
    mutationFn: async (orderId) => {
      // Was a plain client-side DeliveryOrder.update() with no guard on
      // status/driver_email -- two drivers tapping Accept on the same
      // order at once could both "win" it. acceptDelivery is a secure,
      // atomic server-side claim (same pattern as ride acceptance).
      const { data } = await base44.functions.invoke('acceptDelivery', { order_id: orderId });
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['available-deliveries'] });
      queryClient.invalidateQueries({ queryKey: ['my-active-deliveries'] });
      setSelectedOrder(null);
      toast.success('✅ Delivery accepted!');
    },
    onError: (err) => {
      toast.error(err.message || 'This delivery is no longer available');
      queryClient.invalidateQueries({ queryKey: ['available-deliveries'] });
      setSelectedOrder(null);
    }
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ orderId, newStatus, message }) => {
      const { data } = await base44.functions.invoke('completeDelivery', {
        order_id: orderId,
        new_status: newStatus,
        message: message
      });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-active-deliveries'] });
      queryClient.invalidateQueries({ queryKey: ['driver-delivery-earnings'] });
      queryClient.invalidateQueries({ queryKey: ['currentUser'] });
      toast.success('Status updated!');
    }
  });

  // Track driver location for active deliveries
  useEffect(() => {
    if (!currentUser || myActiveDeliveries.length === 0) return;

    const updateLocation = async () => {
      if ('geolocation' in navigator) {
        navigator.geolocation.getCurrentPosition(async (position) => {
          const location = [position.coords.latitude, position.coords.longitude];
          
          // Update location for all active deliveries
          for (const order of myActiveDeliveries) {
            try {
              await base44.functions.invoke('updateDriverLocation', {
                order_id: order.id,
                location: location
              });
            } catch (error) {
              console.log('Location update failed:', error);
            }
          }
        });
      }
    };

    // Update location every 10 seconds
    updateLocation();
    const interval = setInterval(updateLocation, 10000);

    return () => clearInterval(interval);
  }, [currentUser, myActiveDeliveries]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-cyan-900 to-gray-900 pb-24">
      <IncomingWorkAlert
        open={!!newDeliveryRequest}
        onClose={clearNewDeliveryRequest}
        icon={Package}
        title="New Delivery Request!"
        subtitle={newDeliveryRequest?.pickup_address}
        details={[
          { label: "Drop-off", value: newDeliveryRequest?.delivery_address },
          { label: "Earnings", value: newDeliveryRequest ? `$${(newDeliveryRequest.driver_earnings || 0).toFixed(2)}` : "" },
        ]}
      />
      <div className="bg-gradient-to-r from-cyan-600 to-blue-600 p-6 border-b border-white/10">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
            <button
              onClick={() => navigate(createPageUrl("Home"))}
              className="flex items-center gap-2 text-white hover:opacity-80 transition"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <button
              onClick={async () => {
                await base44.auth.updateMe({ driver_mode: "rides" }).catch(() => {});
                navigate(createPageUrl("DriverHub"));
              }}
              className="flex items-center gap-2 px-3 py-1.5 bg-white/10 hover:bg-white/20 rounded-full text-white text-sm transition"
            >
              <Car className="w-4 h-4" />
              Switch to Ride Hailing
            </button>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold text-white mb-2 flex items-center gap-3">
                <Truck className="w-8 h-8" />
                Delivery Driver Hub
              </h1>
              <p className="text-cyan-100">Accept deliveries and earn 85% of delivery fees</p>
            </div>
            <Button
              onClick={() => setShowVehicleModal(true)}
              className="bg-white/10 hover:bg-white/20 border border-white/20"
            >
              <Car className="w-5 h-5 mr-2" />
              My Vehicles
            </Button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto p-6">
        {/* Stats */}
        <div className="grid md:grid-cols-3 gap-4 mb-8">
          <div className="bg-white/10 backdrop-blur-xl rounded-2xl p-6 border border-white/20">
            <DollarSign className="w-8 h-8 text-green-400 mb-3" />
            <p className="text-gray-400 text-sm mb-1">Today's Earnings</p>
            <p className="text-white text-3xl font-bold">${todayEarnings.toFixed(2)}</p>
          </div>

          <div className="bg-white/10 backdrop-blur-xl rounded-2xl p-6 border border-white/20">
            <Package className="w-8 h-8 text-blue-400 mb-3" />
            <p className="text-gray-400 text-sm mb-1">Active Deliveries</p>
            <p className="text-white text-3xl font-bold">{myActiveDeliveries.length}</p>
          </div>

          <div className="bg-white/10 backdrop-blur-xl rounded-2xl p-6 border border-white/20">
            <TrendingUp className="w-8 h-8 text-purple-400 mb-3" />
            <p className="text-gray-400 text-sm mb-1">Available Orders</p>
            <p className="text-white text-3xl font-bold">{availableOrders.length}</p>
          </div>
        </div>

        {/* Earnings Summary */}
        {currentUser && (
          <div className="mb-8">
            <DriverEarningsSummary driverEmail={currentUser.email} />
          </div>
        )}

        {/* Active Deliveries */}
        {myActiveDeliveries.length > 0 && (
          <div className="mb-8">
            <h2 className="text-2xl font-bold text-white mb-4">Your Active Deliveries</h2>
            <div className="space-y-4">
              {myActiveDeliveries.map((order) => (
                <motion.div
                  key={order.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-gradient-to-r from-blue-500/20 to-cyan-500/20 border-2 border-blue-500/30 rounded-2xl p-6"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <h3 className="text-white font-bold text-lg mb-1">
                        Order #{order.order_number?.substring(0, 8).toUpperCase()}
                      </h3>
                      <Badge className="bg-blue-500/30 text-blue-300">
                        {order.status.replace(/_/g, ' ').toUpperCase()}
                      </Badge>
                    </div>
                    <div className="text-right">
                      <p className="text-gray-400 text-sm">You Earn</p>
                      <p className="text-green-400 font-bold text-2xl">${order.driver_earnings?.toFixed(2)}</p>
                    </div>
                  </div>

                  <div className="grid md:grid-cols-2 gap-4 mb-4">
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-green-400 mt-1" />
                      <div>
                        <p className="text-gray-400 text-xs">Pickup</p>
                        <p className="text-white text-sm">{order.pickup_address}</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-red-400 mt-1" />
                      <div>
                        <p className="text-gray-400 text-xs">Delivery</p>
                        <p className="text-white text-sm">{order.delivery_address}</p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {/* Navigation Buttons */}
                    <div className="flex gap-2">
                      <Button
                        onClick={() => {
                          const destination = order.status === 'driver_assigned' ? order.pickup_address : order.delivery_address;
                          window.open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`, '_blank');
                        }}
                        className="flex-1 bg-blue-600 hover:bg-blue-700"
                      >
                        <Navigation className="w-4 h-4 mr-2" />
                        Navigate to {order.status === 'driver_assigned' ? 'Pickup' : 'Delivery'}
                      </Button>
                      <Button
                        onClick={() => setChatDelivery(order)}
                        variant="outline"
                        className="border-cyan-500/30 text-cyan-400"
                      >
                        <MessageCircle className="w-4 h-4" />
                      </Button>
                      <Button
                        onClick={() => setCancelDelivery(order)}
                        variant="outline"
                        className="border-red-500/30 text-red-400"
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </div>

                    {/* Quick Status Updates */}
                    <div className="flex gap-2">
                      {order.status === 'driver_assigned' && (
                        <>
                          <Button
                            onClick={async () => {
                              await base44.entities.Notification.create({
                                recipient_email: order.sender_email,
                                type: 'delivery_update',
                                title: '🚗 Driver En Route to Pickup',
                                message: `Your driver is heading to pickup location at ${order.pickup_address}. Order #${order.order_number?.substring(0, 8)}. Est. arrival: ${order.estimated_wait_time_minutes || 10} min.`,
                                reference_type: 'delivery',
                                reference_id: order.id
                              });
                              toast.success('Customer notified: En route to pickup');
                            }}
                            variant="outline"
                            className="flex-1 border-cyan-500/30 text-cyan-400"
                          >
                            🚗 En Route
                          </Button>
                          <Button
                            onClick={() => updateStatusMutation.mutate({
                              orderId: order.id,
                              newStatus: 'picked_up',
                              message: 'Package picked up by driver'
                            })}
                            className="flex-1 bg-green-600 hover:bg-green-700"
                          >
                            <Package className="w-4 h-4 mr-2" />
                            Confirm Pickup
                          </Button>
                        </>
                      )}
                      
                      {order.status === 'picked_up' && (
                        <>
                          <Button
                            onClick={async () => {
                              await base44.entities.Notification.create({
                                recipient_email: order.recipient_email || order.sender_email,
                                type: 'delivery_update',
                                title: '🚚 Package On The Way',
                                message: `Your package has been picked up and is now in transit to ${order.delivery_address}. Order #${order.order_number?.substring(0, 8)}. Est. delivery: ${order.estimated_duration_minutes || 20} min.`,
                                reference_type: 'delivery',
                                reference_id: order.id
                              });
                              toast.success('Customer notified: Package on the way');
                            }}
                            variant="outline"
                            className="flex-1 border-blue-500/30 text-blue-400"
                          >
                            🚚 On The Way
                          </Button>
                          <Button
                            onClick={() => updateStatusMutation.mutate({
                              orderId: order.id,
                              newStatus: 'in_transit',
                              message: 'Package in transit'
                            })}
                            className="flex-1 bg-blue-600 hover:bg-blue-700"
                          >
                            <Truck className="w-4 h-4 mr-2" />
                            Start Delivery
                          </Button>
                        </>
                      )}

                      {order.status === 'in_transit' && (
                        <>
                          <Button
                            onClick={async () => {
                              await base44.entities.Notification.create({
                                recipient_email: order.recipient_email || order.sender_email,
                                type: 'delivery_update',
                                title: '📍 Driver Almost There',
                                message: `Your driver is less than 5 minutes away from delivery at ${order.delivery_address}. Please be ready to receive order #${order.order_number?.substring(0, 8)}.`,
                                reference_type: 'delivery',
                                reference_id: order.id
                              });
                              toast.success('Customer notified: Almost there');
                            }}
                            variant="outline"
                            className="flex-1 border-purple-500/30 text-purple-400"
                          >
                            📍 Almost There
                          </Button>
                          <Button
                            onClick={() => {
                              setDeliveryForProof(order);
                              setShowProofModal(true);
                            }}
                            className="flex-1 bg-green-600 hover:bg-green-700"
                          >
                            <Camera className="w-4 h-4 mr-2" />
                            Complete & Add Proof
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        )}

        {/* Available Orders */}
        <div>
          <h2 className="text-2xl font-bold text-white mb-4">Available Deliveries</h2>
          {availableOrders.length === 0 ? (
            <div className="text-center py-20 bg-white/5 rounded-3xl border border-white/10">
              <Package className="w-20 h-20 text-gray-600 mx-auto mb-4" />
              <h3 className="text-xl font-bold text-white mb-2">No Orders Available</h3>
              <p className="text-gray-400">
                {driverLocation
                  ? `No delivery requests within ${DEFAULT_DRIVER_RADIUS_MILES} miles. Check back soon.`
                  : "Enable location to receive nearby delivery requests."}
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {availableOrders.map((order) => (
                <motion.div
                  key={order.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-white/10 backdrop-blur-xl rounded-2xl p-6 border border-white/20 hover:border-blue-500/50 transition"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <h3 className="text-white font-bold mb-1">
                        #{order.order_number?.substring(0, 8).toUpperCase()}
                      </h3>
                      <p className="text-gray-400 text-sm">{order.package_description}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-gray-400 text-xs">You Earn</p>
                      <p className="text-green-400 font-bold text-xl">${order.driver_earnings?.toFixed(2)}</p>
                    </div>
                  </div>

                  <div className="space-y-2 mb-4 text-sm">
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-green-400 mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-gray-400 text-xs">Pickup</p>
                        <p className="text-white">{order.pickup_address}</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-red-400 mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-gray-400 text-xs">Delivery</p>
                        <p className="text-white">{order.delivery_address}</p>
                      </div>
                    </div>
                    {order.distance_to_pickup != null && (
                      <div className="flex items-center justify-between pt-2 border-t border-white/10">
                        <span className="text-gray-400">📍 Pickup is</span>
                        <span className="text-cyan-300 font-semibold">{order.distance_to_pickup.toFixed(1)} mi away</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between pt-2 border-t border-white/10">
                      <span className="text-gray-400">Trip Distance</span>
                      <span className="text-white font-semibold">{order.distance_miles} mi</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-gray-400">Est. Time</span>
                      <span className="text-white font-semibold">{order.estimated_duration_minutes} min</span>
                    </div>
                  </div>

                  <Button
                    onClick={() => {
                      setSelectedOrder(order);
                      acceptOrderMutation.mutate(order.id);
                    }}
                    className="w-full bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700"
                  >
                    Accept Delivery
                  </Button>
                </motion.div>
              ))}
            </div>
          )}
        </div>
      </div>

      {showVehicleModal && (
        <VehicleManagementModal
          currentUser={currentUser}
          onClose={() => setShowVehicleModal(false)}
        />
      )}

      {showProofModal && deliveryForProof && (
        <ProofOfDeliveryModal
          delivery={deliveryForProof}
          onComplete={async (proofData) => {
            await base44.entities.DeliveryOrder.update(deliveryForProof.id, proofData);
            await updateStatusMutation.mutateAsync({
              orderId: deliveryForProof.id,
              newStatus: 'delivered',
              message: 'Package delivered with proof'
            });
            setShowProofModal(false);
            setDeliveryForProof(null);
          }}
          onClose={() => {
            setShowProofModal(false);
            setDeliveryForProof(null);
          }}
        />
      )}

      <DeliveryChatModal
        open={!!chatDelivery}
        onClose={() => setChatDelivery(null)}
        delivery={chatDelivery}
      />

      {cancelDelivery && (
        <DeliveryCancellationModal
          open={!!cancelDelivery}
          onClose={(cancelled) => {
            setCancelDelivery(null);
            if (cancelled) queryClient.invalidateQueries({ queryKey: ['my-active-deliveries'] });
          }}
          delivery={cancelDelivery}
          userType="driver"
        />
      )}
    </div>
  );
}