import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useOutletContext, Link } from 'react-router-dom';
import { publicAPI } from '../../api';
import { Clock, CheckCircle, ChefHat, Package, Truck, ArrowLeft, Star, RotateCcw, MessageSquare, Copy, Check, DollarSign } from 'lucide-react';
import { useCustomerAuth } from '../../contexts/CustomerAuthContext';
import { useCart } from '../../contexts/CartContext';
import io from 'socket.io-client';
import { WS_URL, API_BASE_URL } from '../../config';
import OrderFeedback from './OrderFeedback';
import axios from 'axios';

const STATUS_STEPS = [
  { key: 'pending', label: 'Received', icon: Clock, color: 'yellow' },
  { key: 'preparing', label: 'Preparing', icon: ChefHat, color: 'blue' },
  { key: 'ready', label: 'Ready', icon: Package, color: 'green' },
  { key: 'completed', label: 'Complete', icon: CheckCircle, color: 'green' },
];

function CircularCountdown({ seconds, total }) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const progress = total > 0 ? Math.max(0, seconds / total) : 0;
  const offset = circumference * (1 - progress);
  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const isOverdue = seconds <= 0;

  return (
    <div className="relative w-28 h-28 mx-auto">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="#e5e7eb" strokeWidth="5" />
        <circle
          cx="50" cy="50" r={radius} fill="none"
          stroke="url(#countdownGrad)" strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-1000 ease-linear"
        />
        <defs>
          <linearGradient id="countdownGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#667eea" />
            <stop offset="100%" stopColor="#764ba2" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {isOverdue ? (
          <span className="text-sm font-semibold text-orange-600">Almost</span>
        ) : (
          <>
            <span className="text-2xl font-bold text-gray-900">{minutes}:{secs.toString().padStart(2, '0')}</span>
            <span className="text-[10px] text-gray-400 font-medium">remaining</span>
          </>
        )}
      </div>
    </div>
  );
}

function OrderTracker() {
  const { orderNumber } = useParams();
  const outletContext = useOutletContext() || {};
  const restaurant = outletContext.restaurant || {};
  const sym = restaurant?.currency_symbol || '$';
  const { isAuthenticated } = useCustomerAuth();
  const { addToCart: addToCartContext } = useCart();
  const [orderData, setOrderData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pointsEarned, setPointsEarned] = useState(null);
  const [statusAnimating, setStatusAnimating] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const [countdown, setCountdown] = useState(null);
  const [totalEstSeconds, setTotalEstSeconds] = useState(0);
  const [linkCopied, setLinkCopied] = useState(false);
  const [showTipPrompt, setShowTipPrompt] = useState(false);
  const [tipSubmitting, setTipSubmitting] = useState(false);
  const [tipSubmitted, setTipSubmitted] = useState(false);
  const socketRef = useRef(null);

  const fetchStatus = useCallback(() => {
    publicAPI.trackOrder(orderNumber)
      .then(res => {
        const data = res.data;
        if (orderData?.order?.status && data.order?.status !== orderData.order.status) {
          setStatusAnimating(true);
          setTimeout(() => setStatusAnimating(false), 1000);
        }
        setOrderData(data);
        if (isAuthenticated && data.order) {
          setPointsEarned(Math.floor((parseFloat(data.order.total_amount) || 0) * 0.1));
        }
        if (data.order?.status === 'completed' && !feedbackSubmitted && !data.order?.feedback_rating) {
          setShowFeedback(true);
        }
        if (data.order?.status === 'completed' && parseFloat(data.order?.tip_amount || 0) === 0) {
          setShowTipPrompt(true);
        }
        setLoading(false);
      })
      .catch(() => { setError('Order not found'); setLoading(false); });
  }, [orderNumber, isAuthenticated, orderData?.order?.status, feedbackSubmitted]);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 15000);

    const socket = io(WS_URL);
    socketRef.current = socket;
    socket.emit('join:order', orderNumber);
    socket.on(`order:${orderNumber}:updated`, fetchStatus);
    socket.on('orders:updated', fetchStatus);

    return () => {
      clearInterval(interval);
      socket.emit('leave:order', orderNumber);
      socket.disconnect();
    };
  }, [orderNumber]);

  useEffect(() => {
    if (!orderData?.order) return;
    const order = orderData.order;
    if (order.status === 'completed' || order.status === 'cancelled') {
      setCountdown(null);
      return;
    }

    const createdAt = new Date(order.created_at).getTime();
    const estMinutes = parseInt(order.estimated_time || '') || 20;
    const totalSec = estMinutes * 60;
    setTotalEstSeconds(totalSec);
    const targetTime = createdAt + totalSec * 1000;

    const tick = () => {
      const remaining = Math.max(0, Math.round((targetTime - Date.now()) / 1000));
      setCountdown(remaining);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [orderData?.order?.created_at, orderData?.order?.estimated_time, orderData?.order?.status]);

  const copyShareLink = () => {
    const url = `${window.location.origin}/order/track/${orderNumber}`;
    navigator.clipboard.writeText(url).catch(() => {});
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2500);
  };

  const handleTip = async (pct) => {
    if (!order) return;
    setTipSubmitting(true);
    const tipAmt = parseFloat((parseFloat(order.total_amount) * pct / 100).toFixed(2));
    try {
      await axios.put(`${API_BASE_URL}/public/orders/${orderNumber}/tip`, { tip_amount: tipAmt });
      setTipSubmitted(true);
      setShowTipPrompt(false);
      fetchStatus();
    } catch {
      // post-order tip is best-effort
    } finally {
      setTipSubmitting(false);
    }
  };

  const getStepIconAnimation = (stepKey, isCurrent) => {
    if (!isCurrent) return '';
    if (stepKey === 'pending') return 'animate-pulse';
    if (stepKey === 'preparing') return 'animate-spin';
    if (stepKey === 'ready') return 'animate-bounce';
    return '';
  };

  const handleReorder = () => {
    const items = orderData?.items || [];
    items.forEach(item => {
      addToCartContext({
        id: item.menu_item_id,
        name: item.item_name,
        price: parseFloat(item.price),
        finalPrice: parseFloat(item.price),
      }, [], '');
    });
    window.location.href = '/order';
  };

  if (loading) return (
    <div className="flex items-center justify-center py-20">
      <div className="w-10 h-10 border-3 border-primary-600 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  if (error) return (
    <div className="text-center py-20 animate-fade-in">
      <div className="text-4xl mb-3">😕</div>
      <p className="text-gray-500 text-lg font-medium">{error}</p>
      <Link to="/order" className="text-primary-600 hover:underline mt-4 inline-block font-medium">Back to Menu</Link>
    </div>
  );

  const order = orderData?.order;
  const items = orderData?.items || [];
  const currentStepIdx = STATUS_STEPS.findIndex(s => s.key === order?.status);
  const isOverdue = countdown !== null && countdown <= 0 && order?.status !== 'completed' && order?.status !== 'ready';

  return (
    <div className="max-w-lg mx-auto space-y-5 animate-fade-in">
      <Link to="/order" className="inline-flex items-center gap-1.5 text-primary-600 hover:text-primary-700 text-sm font-medium">
        <ArrowLeft size={16} /> Back to Menu
      </Link>

      <div className="bg-white rounded-2xl shadow-soft p-6">
        {/* Header */}
        <div className="text-center mb-6">
          <p className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-1">Order</p>
          <h2 className="text-2xl font-bold text-gray-900">{order?.order_number}</h2>
          {order?.customer_name && <p className="text-gray-500 mt-1">Hi, {order.customer_name}!</p>}
          <p className="text-xs text-gray-400 mt-0.5">{order?.created_at ? new Date(order.created_at).toLocaleString() : ''}</p>
          <button
            onClick={copyShareLink}
            className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 hover:bg-gray-200 rounded-full text-xs font-medium text-gray-600 transition-colors"
          >
            {linkCopied ? <Check size={12} className="text-green-600" /> : <Copy size={12} />}
            {linkCopied ? 'Link copied!' : 'Share order'}
          </button>
        </div>

        {/* Circular Countdown */}
        {countdown !== null && order?.status !== 'completed' && (
          <div className="mb-6">
            <CircularCountdown seconds={countdown} total={totalEstSeconds} />
            {isOverdue && (
              <p className="text-center text-sm text-orange-600 font-medium mt-2">Taking a bit longer than expected...</p>
            )}
          </div>
        )}

        {/* Progress Steps */}
        <div className="relative flex items-center justify-between mb-8 px-2">
          {/* Background track */}
          <div className="absolute top-6 left-[12%] right-[12%] h-2 bg-gray-100 rounded-full" />
          {/* Active fill */}
          <div
            className="absolute top-6 left-[12%] h-2 rounded-full transition-all duration-700 ease-in-out"
            style={{
              width: `${Math.max(0, currentStepIdx / (STATUS_STEPS.length - 1)) * 76}%`,
              background: 'linear-gradient(90deg, #667eea, #764ba2)',
            }}
          />

          {STATUS_STEPS.map((step, idx) => {
            const Icon = step.icon;
            const isActive = idx <= currentStepIdx;
            const isCurrent = idx === currentStepIdx;
            const iconAnim = getStepIconAnimation(step.key, isCurrent);
            return (
              <div key={step.key} className="flex flex-col items-center flex-1 relative z-10">
                <div className={`w-12 h-12 rounded-full flex items-center justify-center transition-all duration-500 ${
                  isCurrent
                    ? 'gradient-primary text-white shadow-glow'
                    : isActive
                      ? 'bg-green-500 text-white shadow-soft'
                      : 'bg-gray-100 text-gray-400'
                } ${statusAnimating && isCurrent ? 'scale-110' : ''}`}>
                  <Icon size={20} className={iconAnim} />
                </div>
                <span className={`text-xs mt-2 font-semibold transition-colors ${
                  isCurrent ? 'text-primary-600' : isActive ? 'text-green-600' : 'text-gray-400'
                }`}>{step.label}</span>
              </div>
            );
          })}
        </div>

        {/* Order Items */}
        <div className="border-t border-gray-100 pt-4">
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Items</h3>
          <div className="space-y-2.5">
            {items.map((item, i) => (
              <div key={i} className="flex justify-between items-center text-sm">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-gray-100 flex items-center justify-center text-xs font-bold text-gray-600">
                    {item.quantity}
                  </span>
                  <span className="text-gray-700">{item.item_name}</span>
                </div>
                <span className="font-semibold text-gray-900">{sym}{(item.price * item.quantity).toFixed(2)}</span>
              </div>
            ))}
          </div>
          {order?.tip_amount > 0 && (
            <div className="flex justify-between text-sm mt-3 text-gray-500">
              <span>Tip</span>
              <span>{sym}{parseFloat(order.tip_amount).toFixed(2)}</span>
            </div>
          )}
          <div className="border-t border-gray-100 mt-3 pt-3 flex justify-between items-baseline">
            <span className="font-bold text-gray-900">Total</span>
            <span className="text-xl font-bold text-primary-600">{sym}{parseFloat(order?.total_amount || 0).toFixed(2)}</span>
          </div>
        </div>

        {/* Points */}
        {isAuthenticated && pointsEarned > 0 && (
          <div className="mt-4 p-3 bg-amber-50 rounded-2xl flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-amber-100 flex items-center justify-center">
              <Star className="text-amber-500" size={16} />
            </div>
            <div>
              <div className="text-sm font-semibold text-gray-700">+{pointsEarned} loyalty points</div>
              <div className="text-xs text-gray-500">Added when order completes</div>
            </div>
          </div>
        )}

        {/* Reorder */}
        {items.length > 0 && (
          <button onClick={handleReorder}
            className="mt-4 w-full py-3 bg-gray-50 hover:bg-gray-100 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors text-gray-600">
            <RotateCcw size={16} /> Order Again
          </button>
        )}
      </div>

      {/* Guest Account Prompt */}
      {!isAuthenticated && order?.status !== 'cancelled' && (
        <GuestAccountPrompt customerName={order?.customer_name} customerPhone={order?.customer_phone} sym={sym} />
      )}

      {/* Feedback */}
      {showFeedback && !feedbackSubmitted && (
        <OrderFeedback
          orderNumber={orderNumber}
          onSubmit={() => { setFeedbackSubmitted(true); setShowFeedback(false); }}
          onDismiss={() => setShowFeedback(false)}
        />
      )}
      {feedbackSubmitted && (
        <div className="bg-green-50 rounded-2xl p-5 text-center animate-scale-in">
          <MessageSquare className="mx-auto text-green-600 mb-2" size={24} />
          <p className="text-sm font-semibold text-green-800">Thank you for your feedback!</p>
        </div>
      )}

      {/* Post-completion tip prompt */}
      {showTipPrompt && !tipSubmitted && order?.status === 'completed' && (
        <div className="bg-amber-50 border border-amber-100 rounded-2xl p-5 animate-fade-in">
          <div className="flex items-center gap-2 mb-1">
            <DollarSign size={18} className="text-amber-600" />
            <p className="font-semibold text-gray-800">Enjoyed your meal?</p>
          </div>
          <p className="text-sm text-gray-500 mb-3">Leave a tip for the team</p>
          <div className="flex gap-2 mb-3">
            {[10, 15, 20].map(pct => (
              <button
                key={pct}
                onClick={() => handleTip(pct)}
                disabled={tipSubmitting}
                className="flex-1 py-2.5 bg-white border border-amber-200 rounded-xl text-sm font-bold text-amber-700 hover:bg-amber-100 transition-colors disabled:opacity-50 flex flex-col items-center gap-0.5"
              >
                <span>{pct}%</span>
                <span className="text-xs font-normal text-gray-500">
                  {sym}{(parseFloat(order.total_amount) * pct / 100).toFixed(2)}
                </span>
              </button>
            ))}
          </div>
          {tipSubmitting && <p className="text-xs text-center text-amber-600 animate-pulse">Saving tip...</p>}
          <button
            onClick={() => { setShowTipPrompt(false); setTipSubmitted(true); }}
            className="text-xs text-gray-400 hover:text-gray-600 w-full text-center transition-colors"
          >
            No thanks
          </button>
        </div>
      )}
      {tipSubmitted && !showTipPrompt && (
        <div className="bg-green-50 rounded-2xl p-4 text-center animate-scale-in">
          <p className="text-sm font-semibold text-green-800">Thanks for your generosity!</p>
        </div>
      )}
    </div>
  );
}

function GuestAccountPrompt({ customerName, customerPhone, sym }) {
  const [expanded, setExpanded] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState(customerName || '');
  const [phone, setPhone] = useState(customerPhone || '');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);

  const handleCreate = async () => {
    if (!email || !password || password.length < 6) {
      setError('Email and password (min 6 chars) required');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const { customerAPI } = await import('../../api');
      await customerAPI.register({ name: name || 'Guest', email, phone, password });
      setDone(true);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create account');
    } finally { setSubmitting(false); }
  };

  if (done) {
    return (
      <div className="bg-green-50 rounded-2xl p-5 text-center animate-scale-in">
        <CheckCircle className="mx-auto text-green-600 mb-2" size={24} />
        <p className="text-sm font-semibold text-green-800">Account created! Sign in next time for faster checkout.</p>
      </div>
    );
  }

  return (
    <div className="bg-blue-50 rounded-2xl p-5 animate-fade-in">
      {!expanded ? (
        <div className="text-center">
          <p className="text-sm font-semibold text-blue-900 mb-3">Save your details for faster checkout?</p>
          <button onClick={() => setExpanded(true)}
            className="px-5 py-2.5 gradient-primary text-white rounded-xl text-sm font-semibold shadow-soft hover:shadow-glow transition-shadow">
            Create Account
          </button>
        </div>
      ) : (
        <div className="space-y-2.5 animate-fade-in">
          <input type="text" placeholder="Name" value={name} onChange={e => setName(e.target.value)} className="input-premium" />
          <input type="email" placeholder="Email *" value={email} onChange={e => setEmail(e.target.value)} className="input-premium" />
          <input type="tel" placeholder="Phone" value={phone} onChange={e => setPhone(e.target.value)} className="input-premium" />
          <input type="password" placeholder="Password * (min 6 chars)" value={password} onChange={e => setPassword(e.target.value)} className="input-premium" />
          {error && <p className="text-xs text-red-600 font-medium">{error}</p>}
          <div className="flex gap-2">
            <button onClick={handleCreate} disabled={submitting}
              className="flex-1 btn-primary !py-2.5 text-sm">
              {submitting ? 'Creating...' : 'Create Account'}
            </button>
            <button onClick={() => setExpanded(false)} className="px-4 py-2.5 bg-white rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default OrderTracker;
