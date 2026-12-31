import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertTriangle, X } from "lucide-react";
import { toast } from "sonner";
import { cancelDeliverySecure } from "@/functions/cancelDeliverySecure";
import { driverCancelDeliverySecure } from "@/functions/driverCancelDeliverySecure";

// Package delivery previously had no cancellation flow at all for senders
// or drivers. Mirrors src/components/ride/CancellationModal.jsx.
export default function DeliveryCancellationModal({ open, onClose, delivery, userType }) {
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [loading, setLoading] = useState(false);

  const senderReasons = [
    "No longer need this delivery",
    "Plans changed",
    "Driver taking too long",
    "Wrong pickup/delivery address",
    "Price too high",
    "Other",
  ];

  const driverReasons = [
    "Vehicle issue",
    "Emergency",
    "Unsafe pickup location",
    "Sender unreachable",
    "Too far from pickup",
    "Other",
  ];

  const reasons = userType === "sender" ? senderReasons : driverReasons;

  const handleCancel = async () => {
    if (!reason) {
      toast.error("Please select a reason for cancellation");
      return;
    }

    setLoading(true);
    try {
      const cancelFn = userType === "sender" ? cancelDeliverySecure : driverCancelDeliverySecure;
      const { data: result } = await cancelFn({
        order_id: delivery.id,
        cancellation_reason: details ? `${reason}: ${details}` : reason,
      });
      if (result?.error) throw new Error(result.error);

      toast.success("Delivery cancelled");
      onClose(true);
    } catch (err) {
      toast.error(err.message || "Failed to cancel delivery");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={() => onClose(false)}>
      <DialogContent className="bg-gray-900 border border-white/10 text-white max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl flex items-center gap-2">
            <AlertTriangle className="w-6 h-6 text-red-400" />
            Cancel Delivery
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
            <p className="text-red-300 text-sm">
              {userType === "driver"
                ? "⚠️ Excessive cancellations may affect your account standing and earnings."
                : "⚠️ Cancelling after a driver has been assigned may incur a small fee."}
            </p>
          </div>

          <div>
            <label className="text-gray-400 text-sm mb-2 block">Reason for Cancellation *</label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger className="bg-white/10 border-white/20 text-white">
                <SelectValue placeholder="Select a reason" />
              </SelectTrigger>
              <SelectContent>
                {reasons.map((r) => (
                  <SelectItem key={r} value={r}>{r}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="text-gray-400 text-sm mb-2 block">Additional Details (Optional)</label>
            <Textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Provide more context..."
              rows={3}
              className="bg-white/10 border-white/20 text-white"
            />
          </div>

          <div className="bg-white/5 rounded-lg p-3">
            <p className="text-gray-400 text-xs">
              <strong>Delivery Details:</strong>
              <br />
              From: {delivery.pickup_address?.substring(0, 40)}
              <br />
              To: {delivery.delivery_address?.substring(0, 40)}
            </p>
          </div>

          <div className="flex gap-3 pt-2">
            <Button onClick={() => onClose(false)} variant="outline" className="flex-1 bg-white/5" disabled={loading}>
              Keep Delivery
            </Button>
            <Button onClick={handleCancel} disabled={loading || !reason} className="flex-1 bg-red-600 hover:bg-red-700">
              <X className="w-4 h-4 mr-2" />
              {loading ? "Cancelling..." : "Cancel Delivery"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
