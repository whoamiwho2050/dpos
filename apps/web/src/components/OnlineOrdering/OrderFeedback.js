import React, { useState } from 'react';
import { Star, X, Send } from 'lucide-react';
import { publicAPI } from '../../api';

function OrderFeedback({ orderNumber, onSubmit, onDismiss }) {
  const [rating, setRating] = useState(0);
  const [hoveredRating, setHoveredRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async () => {
    if (rating === 0) { setError('Please select a rating'); return; }
    setSubmitting(true);
    setError(null);
    try {
      await publicAPI.submitFeedback(orderNumber, { rating, comment: comment.trim() || null });
      onSubmit();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to submit feedback');
    } finally { setSubmitting(false); }
  };

  const ratingLabels = ['', 'Poor', 'Fair', 'Good', 'Great', 'Excellent'];

  return (
    <div className="bg-white rounded-2xl shadow-soft p-6 space-y-5 animate-fade-in">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold text-gray-900">How was your experience?</h3>
        <button onClick={onDismiss} className="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400">
          <X size={18} />
        </button>
      </div>

      <p className="text-sm text-gray-500">Your feedback helps us improve</p>

      {/* Star Rating */}
      <div className="flex flex-col items-center gap-2">
        <div className="flex gap-2">
          {[1, 2, 3, 4, 5].map(star => (
            <button key={star}
              onMouseEnter={() => setHoveredRating(star)}
              onMouseLeave={() => setHoveredRating(0)}
              onClick={() => setRating(star)}
              className="p-1 transition-transform hover:scale-125 active:scale-90">
              <Star size={36}
                className={`transition-colors ${(hoveredRating || rating) >= star ? 'text-amber-400 fill-amber-400' : 'text-gray-200'}`} />
            </button>
          ))}
        </div>
        {(hoveredRating || rating) > 0 && (
          <span className="text-sm font-semibold text-gray-600 animate-fade-in">{ratingLabels[hoveredRating || rating]}</span>
        )}
      </div>

      {/* Comment */}
      <textarea
        value={comment}
        onChange={e => setComment(e.target.value)}
        placeholder="Tell us more (optional)..."
        rows={3}
        className="input-premium resize-none"
      />

      {error && <p className="text-sm text-red-600 bg-red-50 rounded-xl px-4 py-2 font-medium">{error}</p>}

      <button onClick={handleSubmit} disabled={submitting || rating === 0}
        className="btn-primary flex items-center justify-center gap-2">
        <Send size={16} />
        {submitting ? 'Submitting...' : 'Submit Feedback'}
      </button>
    </div>
  );
}

export default OrderFeedback;
