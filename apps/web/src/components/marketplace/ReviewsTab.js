import { useState, useEffect, useCallback } from 'react';
import { Star, MessageCircle, Send, User, Clock } from 'lucide-react';

/* ─── Star Rating Helper ─── */
function StarRating({ rating }) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={14} className={i <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-200'} />
      ))}
    </div>
  );
}

/* ─── Average Rating Summary ─── */
function RatingSummary({ reviews }) {
  if (!reviews.length) return null;

  const avg = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;
  const rounded = Math.round(avg * 10) / 10;

  const counts = [5, 4, 3, 2, 1].map((star) => ({
    star,
    count: reviews.filter((r) => r.rating === star).length,
  }));

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 mb-4 flex flex-col sm:flex-row gap-6 items-start sm:items-center">
      {/* Big Average */}
      <div className="flex flex-col items-center min-w-[80px]">
        <span className="text-4xl font-bold text-slate-800">{rounded.toFixed(1)}</span>
        <div className="flex gap-0.5 mt-1">
          {[1, 2, 3, 4, 5].map((i) => (
            <Star
              key={i}
              size={16}
              className={i <= Math.round(avg) ? 'fill-amber-400 text-amber-400' : 'text-slate-200'}
            />
          ))}
        </div>
        <span className="text-xs text-slate-500 mt-1">
          {reviews.length} review{reviews.length !== 1 ? 's' : ''}
        </span>
      </div>

      {/* Bar Breakdown */}
      <div className="flex-1 space-y-1 w-full">
        {counts.map(({ star, count }) => {
          const pct = reviews.length ? Math.round((count / reviews.length) * 100) : 0;
          return (
            <div key={star} className="flex items-center gap-2 text-xs text-slate-600">
              <span className="w-4 text-right">{star}</span>
              <Star size={11} className="fill-amber-400 text-amber-400 shrink-0" />
              <div className="flex-1 bg-slate-100 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-amber-400 h-full rounded-full transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="w-6 text-right text-slate-400">{count}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─── Single Review Card ─── */
function ReviewCard({ review, api, onReplied }) {
  const [replyText, setReplyText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [showInput, setShowInput] = useState(false);

  const existingReply = review.reply || review.vendor_reply;

  const handleReply = async () => {
    if (!replyText.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.post(`/api/vendor/reviews/${review.id}/reply`, { reply: replyText.trim() });
      onReplied(review.id, replyText.trim());
      setReplyText('');
      setShowInput(false);
    } catch (err) {
      setError(err?.message || 'Failed to submit reply.');
    } finally {
      setSubmitting(false);
    }
  };

  const formattedDate = review.created_at
    ? new Date(review.created_at).toLocaleDateString('en-AU', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : null;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
            <User size={15} className="text-slate-500" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-800 truncate">
              {review.consumer_name || 'Anonymous'}
            </p>
            {formattedDate && (
              <div className="flex items-center gap-1 text-xs text-slate-400">
                <Clock size={11} />
                <span>{formattedDate}</span>
              </div>
            )}
          </div>
        </div>
        <StarRating rating={review.rating} />
      </div>

      {/* Comment */}
      {review.comment && (
        <p className="text-sm text-slate-700 leading-relaxed">{review.comment}</p>
      )}

      {/* Existing Reply */}
      {existingReply && (
        <div className="bg-teal-50 border border-teal-100 rounded-md px-3 py-2">
          <div className="flex items-center gap-1 mb-1">
            <MessageCircle size={12} className="text-teal-600" />
            <span className="text-xs font-medium text-teal-700">Your reply</span>
          </div>
          <p className="text-sm text-teal-800">{existingReply}</p>
        </div>
      )}

      {/* Reply Section */}
      {!existingReply && (
        <div>
          {!showInput ? (
            <button
              onClick={() => setShowInput(true)}
              className="flex items-center gap-1.5 text-xs text-teal-600 hover:text-teal-700 font-medium transition-colors"
            >
              <MessageCircle size={13} />
              Reply to review
            </button>
          ) : (
            <div className="space-y-2">
              <textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Write a reply..."
                rows={3}
                className="w-full text-sm border border-slate-200 rounded-md px-3 py-2 resize-none focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent placeholder:text-slate-400"
              />
              {error && <p className="text-xs text-red-500">{error}</p>}
              <div className="flex gap-2">
                <button
                  onClick={handleReply}
                  disabled={submitting || !replyText.trim()}
                  className="flex items-center gap-1.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-medium px-3 py-1.5 rounded-md transition-colors"
                >
                  <Send size={13} />
                  {submitting ? 'Sending…' : 'Reply'}
                </button>
                <button
                  onClick={() => { setShowInput(false); setReplyText(''); setError(null); }}
                  className="text-xs text-slate-500 hover:text-slate-700 px-3 py-1.5 rounded-md border border-slate-200 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─── Reviews Tab ─── */
export default function ReviewsTab({ api }) {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchReviews = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get('/api/vendor/reviews');
      const list = Array.isArray(data) ? data : data?.reviews ?? [];
      // Sort newest first
      list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      setReviews(list);
    } catch (err) {
      setError(err?.message || 'Failed to load reviews.');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    fetchReviews();
  }, [fetchReviews]);

  const handleReplied = (id, replyText) => {
    setReviews((prev) =>
      prev.map((r) => (r.id === id ? { ...r, reply: replyText, vendor_reply: replyText } : r))
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-400 text-sm">
        Loading reviews…
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3">
        <p className="text-red-500 text-sm">{error}</p>
        <button
          onClick={fetchReviews}
          className="text-xs text-teal-600 hover:text-teal-700 font-medium underline"
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {reviews.length > 0 ? (
        <>
          <RatingSummary reviews={reviews} />
          <div className="space-y-3">
            {reviews.map((review) => (
              <ReviewCard
                key={review.id}
                review={review}
                api={api}
                onReplied={handleReplied}
              />
            ))}
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center justify-center py-16 gap-2 text-slate-400">
          <MessageCircle size={32} className="text-slate-200" />
          <p className="text-sm">No reviews yet</p>
        </div>
      )}
    </div>
  );
}
