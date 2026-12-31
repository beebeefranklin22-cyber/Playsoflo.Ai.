import React, { useState } from "react";
import { X, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { motion } from "framer-motion";
import { base44 } from "@/api/base44Client";
import { ratePassenger } from "@/functions/ratePassenger";
import { toast } from "sonner";

// Mirrors PassengerRatingModal.jsx in the other direction -- drivers had
// no way to rate riders at all.
export default function DriverRatingModal({ ride, onClose }) {
  const [rating, setRating] = useState(0);
  const [hoveredRating, setHoveredRating] = useState(0);
  const [review, setReview] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const passengerEmail = ride.passenger_email || ride.created_by;

  const handleSubmit = async () => {
    if (rating === 0) {
      toast.error('Please select a rating');
      return;
    }

    setSubmitting(true);
    try {
      const { data: result } = await ratePassenger({ ride_id: ride.id, rating, review });
      if (!result?.success) throw new Error(result?.error || 'Failed to submit rating');

      if (passengerEmail) {
        await base44.entities.Notification.create({
          recipient_email: passengerEmail,
          type: 'ride_update',
          title: `⭐ New Rating: ${rating}/5`,
          message: review || `You received a ${rating}-star rating from your driver`,
          reference_type: 'ride',
          reference_id: ride.id,
        });
      }

      toast.success('✅ Rating submitted!');
      onClose();
    } catch (error) {
      toast.error(error.message || 'Failed to submit rating');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-md bg-gray-900 rounded-3xl p-6 border border-white/10"
      >
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold text-white">Rate Your Passenger</h2>
          <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-full">
            <X className="w-6 h-6 text-gray-400" />
          </button>
        </div>

        <div className="mb-6">
          <p className="text-gray-400 text-sm mb-3">How was this rider?</p>
          <div className="flex items-center justify-center gap-2 mb-2">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                onClick={() => setRating(star)}
                onMouseEnter={() => setHoveredRating(star)}
                onMouseLeave={() => setHoveredRating(0)}
                className="transform transition-transform hover:scale-110"
              >
                <Star
                  className={`w-12 h-12 ${
                    star <= (hoveredRating || rating) ? 'fill-yellow-400 text-yellow-400' : 'text-gray-600'
                  }`}
                />
              </button>
            ))}
          </div>
          {rating > 0 && (
            <p className="text-center text-white font-semibold">
              {rating === 5 ? '🌟 Excellent!' :
               rating === 4 ? '👍 Great!' :
               rating === 3 ? '😊 Good' :
               rating === 2 ? '😐 Okay' :
               '😕 Needs Improvement'}
            </p>
          )}
        </div>

        <div className="mb-6">
          <label className="text-white text-sm font-semibold mb-2 block">Add a comment (optional)</label>
          <Textarea
            value={review}
            onChange={(e) => setReview(e.target.value)}
            placeholder="Share details about this rider..."
            className="bg-white/10 border-white/20 text-white min-h-[100px]"
            maxLength={500}
          />
          <p className="text-gray-500 text-xs mt-1">{review.length}/500</p>
        </div>

        <Button
          onClick={handleSubmit}
          disabled={submitting || rating === 0}
          className="w-full bg-gradient-to-r from-purple-600 to-pink-600 py-6 text-lg font-bold"
        >
          {submitting ? 'Submitting...' : 'Submit Rating'}
        </Button>
      </motion.div>
    </div>
  );
}
