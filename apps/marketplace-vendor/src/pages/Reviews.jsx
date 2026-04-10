import { useState, useEffect } from 'react';
import { Star, MessageCircle, User, Clock, RefreshCw } from 'lucide-react';
import api from '../api';

function StarRating({ rating }) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          size={14}
          className={i <= rating ? 'fill-amber-400 text-amber-400' : 'text-gray-200'}
        />
      ))}
    </div>
  );
}

export default function Reviews() {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [replyingTo, setReplyingTo] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);

  const load = async () => {
    try {
      const { data } = await api.get('/api/vendor/reviews');
      setReviews(Array.isArray(data) ? data : data?.reviews || []);
    } catch {
      // silently
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleReply = async (reviewId) => {
    if (!replyText.trim()) return;
    setReplying(true);
    try {
      await api.post(`/api/vendor/reviews/${reviewId}/reply`, { reply: replyText.trim() });
      setReplyingTo(null);
      setReplyText('');
      load();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to send reply');
    } finally {
      setReplying(false);
    }
  };

  // Stats
  const avgRating = reviews.length > 0
    ? (reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / reviews.length).toFixed(1)
    : '0.0';
  const distribution = [5, 4, 3, 2, 1].map((star) => ({
    star,
    count: reviews.filter((r) => r.rating === star).length,
  }));

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Reviews</h1>
          <p className="mt-1 text-sm text-gray-500">Customer feedback and ratings</p>
        </div>
        <button onClick={load} className="btn-secondary">
          <RefreshCw size={16} /> Refresh
        </button>
      </div>

      {/* Summary */}
      <div className="card flex flex-wrap items-center gap-8">
        <div className="text-center">
          <div className="text-4xl font-bold text-gray-900">{avgRating}</div>
          <StarRating rating={Math.round(parseFloat(avgRating))} />
          <div className="mt-1 text-sm text-gray-500">{reviews.length} reviews</div>
        </div>
        <div className="flex-1 space-y-1.5">
          {distribution.map(({ star, count }) => (
            <div key={star} className="flex items-center gap-2">
              <span className="w-4 text-right text-sm text-gray-500">{star}</span>
              <Star size={12} className="fill-amber-400 text-amber-400" />
              <div className="h-2 flex-1 rounded-full bg-gray-100">
                <div
                  className="h-full rounded-full bg-amber-400"
                  style={{ width: reviews.length ? `${(count / reviews.length) * 100}%` : '0%' }}
                />
              </div>
              <span className="w-8 text-right text-xs text-gray-400">{count}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Reviews List */}
      {reviews.length === 0 ? (
        <div className="card py-12 text-center">
          <Star size={40} className="mx-auto mb-3 text-gray-300" />
          <p className="text-gray-500">No reviews yet. Reviews appear after customers redeem deals.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {reviews.map((review) => (
            <div key={review.id} className="card">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100">
                    <User size={18} className="text-gray-500" />
                  </div>
                  <div>
                    <div className="font-medium text-gray-900">
                      {review.consumer_name || review.consumerName || 'Customer'}
                    </div>
                    <StarRating rating={review.rating} />
                  </div>
                </div>
                <div className="flex items-center gap-1 text-xs text-gray-400">
                  <Clock size={12} />
                  {review.created_at || review.createdAt
                    ? new Date(review.created_at || review.createdAt).toLocaleDateString('en-AU', {
                        day: 'numeric', month: 'short', year: 'numeric',
                      })
                    : ''}
                </div>
              </div>

              {review.comment && (
                <p className="mt-3 text-sm leading-relaxed text-gray-700">{review.comment}</p>
              )}

              {/* Vendor reply */}
              {(review.reply || review.vendor_reply) && (
                <div className="mt-3 rounded-lg border-l-4 border-brand bg-brand/5 px-4 py-3">
                  <div className="mb-1 text-xs font-semibold text-brand">Your Reply</div>
                  <p className="text-sm text-gray-700">{review.reply || review.vendor_reply}</p>
                </div>
              )}

              {/* Reply form */}
              {!review.reply && !review.vendor_reply && (
                <>
                  {replyingTo === review.id ? (
                    <div className="mt-3 flex gap-2">
                      <input
                        type="text"
                        className="input flex-1"
                        placeholder="Write a reply..."
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleReply(review.id)}
                      />
                      <button
                        onClick={() => handleReply(review.id)}
                        disabled={replying || !replyText.trim()}
                        className="btn-primary py-2 text-sm"
                      >
                        {replying ? 'Sending...' : 'Reply'}
                      </button>
                      <button
                        onClick={() => { setReplyingTo(null); setReplyText(''); }}
                        className="btn-secondary py-2 text-sm"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setReplyingTo(review.id)}
                      className="mt-3 flex items-center gap-1 text-sm text-brand hover:text-brand-dark"
                    >
                      <MessageCircle size={14} />
                      Reply
                    </button>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
