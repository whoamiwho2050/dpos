import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { X, Plus, Minus, ShoppingCart, Star, Clock, MapPin, CreditCard, Banknote, ChevronDown, Tag, Check, Loader, Users, Copy, ChevronUp } from 'lucide-react';
import QRCode from 'qrcode';
import { publicAPI, customerAPI } from '../../api';
import { useCustomerAuth } from '../../contexts/CustomerAuthContext';
import { useCart } from '../../contexts/CartContext';
import { useOrderType } from '../../contexts/OrderTypeContext';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';
import axios from 'axios';
import { API_BASE_URL } from '../../config';
import CartUpsells from './CartUpsells';

const TIP_OPTIONS = [
  { label: 'No Tip', value: 0 },
  { label: '5%', pct: 0.05 },
  { label: '10%', pct: 0.10 },
  { label: '15%', pct: 0.15 },
  { label: '20%', pct: 0.20 },
  { label: 'Other', value: -1 },
];

function CartDrawer({ onClose, restaurant, modifiers = [] }) {
  const { cart, updateCartQty, clearCart, tableId } = useCart();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { customer, isAuthenticated } = useCustomerAuth();
  const { orderType, tableNumber, resetOrderType, config: orderConfig } = useOrderType();

  const urlTableId = searchParams.get('table') || tableNumber || tableId;
  const isDineIn = orderType === 'dine_in';
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [loyaltyPoints, setLoyaltyPoints] = useState(null);
  const [pointsToRedeem, setPointsToRedeem] = useState(0);
  const [pointsDiscount, setPointsDiscount] = useState(0);
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [deliveryZone, setDeliveryZone] = useState(null);
  const [calculatingFee, setCalculatingFee] = useState(false);
  const [scheduledTime, setScheduledTime] = useState('');
  const [isScheduled, setIsScheduled] = useState(false);
  const [estimatedTime, setEstimatedTime] = useState(null);

  const [selectedTip, setSelectedTip] = useState(0);
  const [customTipAmount, setCustomTipAmount] = useState('');
  const [showCustomTip, setShowCustomTip] = useState(false);

  const [promoCode, setPromoCode] = useState('');
  const [promoData, setPromoData] = useState(null);
  const [promoError, setPromoError] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);

  const [showSplitSetup, setShowSplitSetup] = useState(false);
  const [splitCount, setSplitCount] = useState(2);
  const [splitNames, setSplitNames] = useState(['', '']);
  const [splitResult, setSplitResult] = useState(null); // { order_id, order_number, splits }

  const [paymentMethod, setPaymentMethod] = useState('counter');
  const [stripeConfig, setStripeConfig] = useState(null);
  const [stripePromise, setStripePromise] = useState(null);
  const [cardReady, setCardReady] = useState(false);

  const [tableInfo, setTableInfo] = useState(null);

  useEffect(() => {
    publicAPI.getPaymentConfig().then(res => {
      setStripeConfig(res.data);
      if (res.data.stripe_enabled && res.data.publishable_key) {
        setStripePromise(loadStripe(res.data.publishable_key));
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (isAuthenticated && customer) {
      setCustomerName(customer.name || '');
      setCustomerPhone(customer.phone || '');
      setDeliveryAddress(customer.address || '');
      loadLoyaltyPoints();
    }
  }, [isAuthenticated, customer]);

  useEffect(() => {
    if (isDineIn && urlTableId) {
      publicAPI.getTableMenu(urlTableId)
        .then(res => setTableInfo(res.data.table))
        .catch(() => {});
    }
  }, [isDineIn, urlTableId]);

  const loadLoyaltyPoints = async () => {
    if (!isAuthenticated) return;
    try {
      const res = await customerAPI.getLoyalty();
      setLoyaltyPoints(res.data);
    } catch (e) { /* ignore */ }
  };

  useEffect(() => {
    if (pointsToRedeem > 0 && loyaltyPoints && pointsToRedeem <= loyaltyPoints.points_balance) {
      setPointsDiscount((pointsToRedeem / 100) * 5);
    } else {
      setPointsDiscount(0);
    }
  }, [pointsToRedeem, loyaltyPoints]);

  const sym = restaurant?.currency_symbol || '$';
  const taxRate = parseFloat(restaurant?.tax_rate || 15);
  const subtotal = cart.reduce((s, c) => s + (c.finalPrice || c.price) * c.quantity, 0);

  const promoDiscount = promoData
    ? promoData.type === 'percentage'
      ? subtotal * promoData.value / 100
      : Math.min(promoData.value, subtotal)
    : 0;

  const finalSubtotal = Math.max(0, subtotal - pointsDiscount - promoDiscount);

  const tipAmount = showCustomTip
    ? parseFloat(customTipAmount) || 0
    : selectedTip > 0 ? finalSubtotal * selectedTip : 0;

  const taxAmount = finalSubtotal * taxRate / (100 + taxRate);
  const total = Math.max(0, finalSubtotal + tipAmount + (orderType === 'delivery' ? deliveryFee : 0));
  const pointsToEarn = Math.floor(finalSubtotal * 0.1);

  const isWithinHours = (dateTimeString) => {
    if (!restaurant?.restaurant_open || !restaurant?.restaurant_close) return true;
    const dt = new Date(dateTimeString);
    const timeInMins = dt.getHours() * 60 + dt.getMinutes();
    const [openH, openM] = restaurant.restaurant_open.split(':').map(Number);
    const [closeH, closeM] = restaurant.restaurant_close.split(':').map(Number);
    return timeInMins >= openH * 60 + openM && timeInMins <= closeH * 60 + closeM;
  };

  const applyPromoCode = async () => {
    if (!promoCode.trim()) return;
    setPromoLoading(true);
    setPromoError('');
    try {
      const { data } = await axios.get(`${API_BASE_URL}/public/discounts/validate`, { params: { code: promoCode.trim() } });
      setPromoData(data);
    } catch (err) {
      setPromoData(null);
      setPromoError(err.response?.data?.error || 'Invalid promo code');
    } finally {
      setPromoLoading(false);
    }
  };

  const handleSplitCountChange = (n) => {
    const count = Math.max(2, Math.min(10, n));
    setSplitCount(count);
    setSplitNames(prev => {
      const names = [...prev];
      while (names.length < count) names.push('');
      return names.slice(0, count);
    });
  };

  const handleSplitCheckout = async () => {
    if (!customerName.trim() && orderType !== 'dine_in') { setError('Please enter your name'); return; }
    if (cart.length === 0) { setError('Cart is empty'); return; }
    if (orderType === 'delivery' && !deliveryAddress.trim()) { setError('Please enter delivery address'); return; }

    setSubmitting(true);
    setError(null);
    try {
      const orderItems = cart.map(c => ({
        menu_item_id: c.id,
        quantity: c.quantity,
        price: c.finalPrice || c.price,
        modifiers: c.modifiers || [],
        special_instructions: c.specialInstructions || ''
      }));

      const perPerson = +(total / splitCount).toFixed(2);
      const splits = splitNames.slice(0, splitCount).map((name, i) => ({
        person_name: name.trim() || `Person ${i + 1}`,
        amount: i === splitCount - 1 ? +(total - perPerson * (splitCount - 1)).toFixed(2) : perPerson,
      }));

      const { data } = await axios.post(`${API_BASE_URL}/public/orders/split-checkout`, {
        customer_name: customerName || 'Guest',
        customer_phone: customerPhone,
        order_type: orderType,
        delivery_address: deliveryAddress,
        items: orderItems,
        tip_amount: tipAmount,
        discount_id: promoData?.discount_id || null,
        discount_amount: promoDiscount > 0 ? promoDiscount : null,
        splits,
      });

      setSplitResult(data);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create split checkout');
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (orderType === 'delivery' && deliveryAddress) {
      calculateDeliveryFee();
    } else {
      setDeliveryFee(0);
      setDeliveryZone(null);
    }
  }, [orderType, deliveryAddress, subtotal]);

  useEffect(() => {
    if (cart.length === 0) { setEstimatedTime(null); return; }
    const itemCount = cart.reduce((sum, item) => sum + item.quantity, 0);
    const baseTime = orderType === 'delivery' ? 45 : orderType === 'dine_in' ? 15 : 20;
    setEstimatedTime(baseTime + Math.ceil(itemCount * 2));
  }, [cart, orderType]);

  const calculateDeliveryFee = async () => {
    if (!deliveryAddress.trim()) { setDeliveryFee(0); return; }
    setCalculatingFee(true);
    try {
      const postcodeMatch = deliveryAddress.match(/\b\d{4,5}\b/);
      const res = await publicAPI.calculateDeliveryFee({
        address: deliveryAddress,
        postcode: postcodeMatch ? postcodeMatch[0] : null,
        subtotal: finalSubtotal
      });
      if (res.data.min_order_required && finalSubtotal < res.data.min_order_required) {
        setError(`Minimum order of ${sym}${res.data.min_order_required} required for delivery`);
        setDeliveryFee(0);
      } else {
        setDeliveryFee(res.data.fee || 0);
        setDeliveryZone(res.data.zone);
        setError(null);
      }
    } catch { setDeliveryFee(0); }
    finally { setCalculatingFee(false); }
  };

  const getModifierName = (modifierId) => {
    const modifier = modifiers.find(m => m.id === modifierId);
    return modifier?.name || `Modifier #${modifierId}`;
  };

  const handleSubmit = async () => {
    if (!customerName.trim() && orderType !== 'dine_in') { setError('Please enter your name'); return; }
    if (cart.length === 0) { setError('Cart is empty'); return; }
    if (orderType === 'delivery' && !deliveryAddress.trim()) { setError('Please enter delivery address'); return; }

    setSubmitting(true);
    setError(null);
    try {
      if (pointsToRedeem > 0 && isAuthenticated) {
        try {
          await customerAPI.redeemPoints({ points: pointsToRedeem });
          await loadLoyaltyPoints();
        } catch (err) {
          setError(err.response?.data?.error || 'Failed to redeem points');
          setSubmitting(false);
          return;
        }
      }

      if (isScheduled && scheduledTime) {
        if (new Date(scheduledTime) <= new Date()) {
          setError('Scheduled time must be in the future');
          setSubmitting(false);
          return;
        }
        if (!isWithinHours(scheduledTime)) {
          setError(`Scheduled time must be within opening hours${restaurant?.restaurant_open ? ` (${restaurant.restaurant_open}–${restaurant.restaurant_close})` : ''}`);
          setSubmitting(false);
          return;
        }
      }

      const orderItems = cart.map(c => ({
        menu_item_id: c.id,
        quantity: c.quantity,
        price: c.finalPrice || c.price,
        modifiers: c.modifiers || [],
        special_instructions: c.specialInstructions || ''
      }));

      let data;
      if (orderType === 'dine_in' && urlTableId) {
        const res = await publicAPI.placeTableOrder(urlTableId, {
          customer_name: customerName || 'Table Guest',
          customer_phone: customerPhone,
          items: orderItems,
          special_instructions: specialInstructions,
          tip_amount: tipAmount,
          payment_method: paymentMethod,
        });
        data = res.data;
      } else {
        const res = await publicAPI.placeOrder({
          customer_name: customerName,
          customer_phone: customerPhone,
          order_type: orderType,
          delivery_address: deliveryAddress,
          zone_id: orderType === 'delivery' && deliveryZone ? deliveryZone.id : null,
          special_instructions: specialInstructions,
          scheduled_time: isScheduled && scheduledTime ? scheduledTime : null,
          items: orderItems,
          tip_amount: tipAmount,
          payment_method: paymentMethod,
          discount_id: promoData?.discount_id || null,
          discount_amount: promoDiscount > 0 ? promoDiscount : null,
        });
        data = res.data;
      }

      clearCart();
      navigate(`/order/track/${data.order_number}`);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to place order');
    } finally { setSubmitting(false); }
  };

  const handleTipSelect = (opt) => {
    if (opt.value === -1) {
      setShowCustomTip(true);
      setSelectedTip(0);
    } else if (opt.pct) {
      setShowCustomTip(false);
      setCustomTipAmount('');
      setSelectedTip(opt.pct);
    } else {
      setShowCustomTip(false);
      setCustomTipAmount('');
      setSelectedTip(0);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:justify-end">
      <div className="absolute inset-0 glass-dark" onClick={onClose} />

      {/* Bottom sheet on mobile, side drawer on desktop */}
      <div className="relative w-full sm:max-w-md sm:h-full bg-white sm:shadow-xl flex flex-col rounded-t-3xl sm:rounded-none animate-sheet-up sm:animate-slide-in-right max-h-[92vh] sm:max-h-full">
        {/* Drag handle (mobile only) */}
        <div className="sm:hidden flex justify-center pt-3 pb-1">
          <div className="w-10 h-1 bg-gray-300 rounded-full" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 sm:py-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full gradient-primary flex items-center justify-center">
              <ShoppingCart size={16} className="text-white" />
            </div>
            <div>
              <h2 className="font-bold text-lg text-gray-900">Your Order</h2>
              <p className="text-xs text-gray-500">{cart.length} item{cart.length !== 1 ? 's' : ''}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isDineIn && tableInfo && (
              <span className="px-3 py-1 bg-primary-50 text-primary-700 rounded-full text-xs font-bold border border-primary-200">
                Table {tableInfo.table_number}
              </span>
            )}
            <button onClick={onClose} className="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-2">
          {cart.length === 0 ? (
            <div className="text-center py-12">
              <div className="text-4xl mb-3">🛒</div>
              <p className="text-gray-500 font-medium">Your cart is empty</p>
              <p className="text-sm text-gray-400 mt-1">Add items from the menu</p>
            </div>
          ) : cart.map((item, index) => {
            const itemPrice = item.finalPrice || item.price;
            const hasModifiers = item.modifiers && item.modifiers.length > 0;
            const hasInstructions = item.specialInstructions && item.specialInstructions.trim();
            return (
              <div key={`${item.id}-${index}`} className="flex gap-3 py-3 border-b border-gray-50 last:border-0 animate-fade-in">
                {/* Thumbnail */}
                {item.image_url ? (
                  <img src={item.image_url} alt={item.name} className="w-14 h-14 rounded-xl object-cover flex-shrink-0" />
                ) : (
                  <div className="w-14 h-14 rounded-xl img-placeholder flex items-center justify-center flex-shrink-0">
                    <span className="text-lg opacity-40">🍽️</span>
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <h4 className="font-semibold text-sm text-gray-900 truncate">{item.name}</h4>
                      {hasModifiers && (
                        <p className="text-[11px] text-gray-500 truncate">
                          {item.modifiers.map(modId => getModifierName(modId)).join(', ')}
                        </p>
                      )}
                      {hasInstructions && (
                        <p className="text-[11px] text-gray-400 italic truncate">"{item.specialInstructions}"</p>
                      )}
                    </div>
                    <span className="font-bold text-sm text-gray-900 whitespace-nowrap">{sym}{(itemPrice * item.quantity).toFixed(2)}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-1.5">
                    <button onClick={() => updateCartQty(item.id, -1)} className="w-7 h-7 rounded-full border border-gray-200 flex items-center justify-center hover:bg-gray-50 active:scale-90 transition-transform">
                      <Minus size={12} className="text-gray-600" />
                    </button>
                    <span className="text-sm font-bold w-5 text-center">{item.quantity}</span>
                    <button onClick={() => updateCartQty(item.id, 1)} className="w-7 h-7 rounded-full gradient-primary text-white flex items-center justify-center hover:opacity-90 active:scale-90 transition-transform">
                      <Plus size={12} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Cart Upsells */}
        {cart.length > 0 && orderConfig.upsell_cart_enabled && (
          <div className="px-5">
            <CartUpsells restaurant={restaurant} />
          </div>
        )}

        {/* Checkout Form */}
        {cart.length > 0 && (
          <div className="border-t border-gray-100 px-5 py-4 space-y-4 max-h-[55vh] overflow-y-auto">
            {/* Order Type Indicator */}
            <div className="flex items-center justify-between py-2.5 px-4 rounded-xl bg-primary-50 border border-primary-100">
              <div className="flex items-center gap-2">
                <MapPin size={15} className="text-primary-600" />
                <span className="text-sm font-semibold text-primary-700">
                  {isDineIn ? `Dine-In${tableInfo ? ` — Table ${tableInfo.table_number}` : ''}` : orderType === 'delivery' ? 'Delivery' : 'Pickup'}
                </span>
              </div>
              <button onClick={resetOrderType} className="text-xs text-primary-500 hover:text-primary-700 font-medium">
                Change
              </button>
            </div>

            {/* Schedule */}
            {!isDineIn && (
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="checkbox" checked={isScheduled} onChange={e => setIsScheduled(e.target.checked)} className="w-4 h-4 text-primary-600 rounded" />
                  <span className="text-gray-700 font-medium">Schedule for later</span>
                </label>
                {isScheduled && (
                  <input type="datetime-local" value={scheduledTime}
                    onChange={e => {
                      setScheduledTime(e.target.value);
                      if (e.target.value && !isWithinHours(e.target.value)) {
                        setError(`Please choose a time within opening hours${restaurant?.restaurant_open ? ` (${restaurant.restaurant_open}–${restaurant.restaurant_close})` : ''}`);
                      } else {
                        setError(null);
                      }
                    }}
                    min={new Date().toISOString().slice(0, 16)}
                    className="input-premium" />
                )}
              </div>
            )}

            {/* Customer Info */}
            {orderType !== 'dine_in' && (
              <div className="space-y-2">
                <input type="text" placeholder="Your Name *" value={customerName} onChange={e => setCustomerName(e.target.value)}
                  className="input-premium" />
                <input type="tel" placeholder="Phone Number" value={customerPhone} onChange={e => setCustomerPhone(e.target.value)}
                  className="input-premium" />
              </div>
            )}

            {orderType === 'delivery' && (
              <div className="space-y-2">
                <input type="text" placeholder="Delivery Address *" value={deliveryAddress} onChange={e => setDeliveryAddress(e.target.value)}
                  className="input-premium" />
                {calculatingFee && <p className="text-xs text-gray-400">Calculating delivery fee...</p>}
                {deliveryZone && deliveryFee > 0 && (
                  <p className="text-xs text-gray-600">Delivery fee: <span className="font-semibold">{sym}{deliveryFee.toFixed(2)}</span></p>
                )}
              </div>
            )}

            <textarea placeholder="Special Instructions (optional)" value={specialInstructions} onChange={e => setSpecialInstructions(e.target.value)}
              className="input-premium resize-none" rows={2} />

            {/* Tip Section */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-gray-700">Add a tip</label>
              <div className="flex gap-2 overflow-x-auto scrollbar-hide">
                {TIP_OPTIONS.map((opt, i) => {
                  const isActive = opt.value === -1
                    ? showCustomTip
                    : opt.pct
                      ? selectedTip === opt.pct && !showCustomTip
                      : selectedTip === 0 && !showCustomTip;
                  return (
                    <button key={i} onClick={() => handleTipSelect(opt)}
                      className={`pill-btn whitespace-nowrap flex-shrink-0 ${isActive ? 'pill-btn-active' : 'pill-btn-inactive'}`}>
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {showCustomTip && (
                <div className="flex items-center gap-2 animate-fade-in">
                  <span className="text-sm text-gray-500 font-medium">{sym}</span>
                  <input type="number" min="0" step="0.50" value={customTipAmount}
                    onChange={e => setCustomTipAmount(e.target.value)} placeholder="0.00"
                    className="input-premium flex-1" />
                </div>
              )}
              {tipAmount > 0 && (
                <p className="text-xs text-green-600 font-semibold">Tip: {sym}{tipAmount.toFixed(2)}</p>
              )}
            </div>

            {/* Payment Method */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-gray-700">Payment</label>
              <div className="grid grid-cols-2 gap-2">
                {orderConfig.payment_methods.cash && (
                  <button onClick={() => setPaymentMethod('counter')}
                    className={`py-3 rounded-xl text-sm font-semibold flex flex-col items-center gap-1.5 transition-all ${
                      paymentMethod === 'counter' ? 'bg-primary-50 text-primary-700 ring-2 ring-primary-400' : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
                    }`}>
                    <Banknote size={20} />
                    Pay at Counter
                  </button>
                )}
                {orderConfig.payment_methods.online && (
                  <button onClick={() => setPaymentMethod('card')}
                    className={`py-3 rounded-xl text-sm font-semibold flex flex-col items-center gap-1.5 transition-all ${
                      paymentMethod === 'card' ? 'bg-primary-50 text-primary-700 ring-2 ring-primary-400' : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
                    }`}>
                    <CreditCard size={20} />
                    Pay Online
                  </button>
                )}
              </div>
              {paymentMethod === 'card' && stripePromise && (
                <div className="animate-fade-in">
                  <Elements stripe={stripePromise}>
                    <StripeCardInput onReady={() => setCardReady(true)} />
                  </Elements>
                </div>
              )}
              {paymentMethod === 'card' && !stripePromise && (
                <div className="bg-blue-50 rounded-xl p-3 text-xs text-blue-700 animate-fade-in">
                  Online payment via card will be available soon. For now, you can pay at the counter or upon delivery.
                </div>
              )}
            </div>

            {/* Loyalty Points */}
            {isAuthenticated && loyaltyPoints && (
              <div className="bg-amber-50 rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Star className="text-amber-500" size={16} />
                    <span className="text-sm font-semibold text-gray-700">Loyalty Points</span>
                  </div>
                  <span className="text-sm font-bold text-amber-700">{loyaltyPoints.points_balance || 0} pts</span>
                </div>
                {loyaltyPoints.points_balance >= 100 && (
                  <div className="flex items-center gap-2">
                    <input type="number" min="0" max={loyaltyPoints.points_balance} step="100"
                      value={pointsToRedeem}
                      onChange={e => setPointsToRedeem(Math.max(0, Math.min(parseInt(e.target.value) || 0, loyaltyPoints.points_balance)))}
                      placeholder="Points to redeem" className="input-premium flex-1" />
                    <span className="text-xs text-gray-500">(100 pts = {sym}5)</span>
                  </div>
                )}
                {pointsDiscount > 0 && <div className="text-xs text-green-600 font-semibold">Discount: -{sym}{pointsDiscount.toFixed(2)}</div>}
                {pointsToEarn > 0 && (
                  <div className="text-xs text-gray-600">Earn <span className="font-bold text-amber-700">{pointsToEarn} points</span> on this order</div>
                )}
              </div>
            )}

            {/* Promo Code */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-gray-700 flex items-center gap-1.5">
                <Tag size={14} className="text-gray-500" /> Promo Code
              </label>
              {promoData ? (
                <div className="flex items-center justify-between bg-green-50 border border-green-200 rounded-xl px-4 py-2.5 animate-fade-in">
                  <div>
                    <p className="text-sm font-semibold text-green-700 flex items-center gap-1.5">
                      <Check size={14} /> {promoCode.toUpperCase()}
                    </p>
                    <p className="text-xs text-green-600">{promoData.description || 'Discount applied'}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-green-700">-{sym}{promoDiscount.toFixed(2)}</p>
                    <button onClick={() => { setPromoData(null); setPromoCode(''); setPromoError(''); }}
                      className="text-xs text-gray-400 hover:text-red-500 transition-colors">Remove</button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Enter code"
                    value={promoCode}
                    onChange={e => { setPromoCode(e.target.value.toUpperCase()); setPromoError(''); }}
                    onKeyDown={e => e.key === 'Enter' && applyPromoCode()}
                    className="input-premium flex-1"
                  />
                  <button
                    onClick={applyPromoCode}
                    disabled={promoLoading || !promoCode.trim()}
                    className="px-4 py-2 bg-primary-600 text-white rounded-xl text-sm font-semibold hover:bg-primary-700 disabled:opacity-50 transition-colors flex items-center gap-1.5"
                  >
                    {promoLoading ? <Loader size={14} className="animate-spin" /> : 'Apply'}
                  </button>
                </div>
              )}
              {promoError && <p className="text-xs text-red-600">{promoError}</p>}
            </div>

            {/* Estimated Time */}
            {estimatedTime && (
              <div className="bg-blue-50 rounded-2xl p-3 flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center">
                  <Clock size={16} className="text-blue-600" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-blue-900">Ready in ~{estimatedTime} min</div>
                  <div className="text-xs text-blue-600">Estimated preparation time</div>
                </div>
              </div>
            )}

            {/* Totals */}
            <div className="space-y-1.5 pt-3 border-t border-gray-100 text-sm">
              <div className="flex justify-between"><span className="text-gray-500">Subtotal</span><span className="text-gray-700">{sym}{subtotal.toFixed(2)}</span></div>
              {promoDiscount > 0 && (
                <div className="flex justify-between text-green-600">
                  <span className="flex items-center gap-1"><Tag size={12} /> Promo ({promoCode})</span>
                  <span>-{sym}{promoDiscount.toFixed(2)}</span>
                </div>
              )}
              {pointsDiscount > 0 && <div className="flex justify-between text-green-600"><span>Points Discount</span><span>-{sym}{pointsDiscount.toFixed(2)}</span></div>}
              {tipAmount > 0 && <div className="flex justify-between text-gray-500"><span>Tip</span><span>{sym}{tipAmount.toFixed(2)}</span></div>}
              {orderType === 'delivery' && deliveryFee > 0 && (
                <div className="flex justify-between text-gray-500"><span>Delivery Fee</span><span>{sym}{deliveryFee.toFixed(2)}</span></div>
              )}
              <div className="flex justify-between text-gray-400 text-xs"><span>Tax (incl.)</span><span>{sym}{taxAmount.toFixed(2)}</span></div>
              <div className="flex justify-between items-baseline font-bold text-xl pt-2">
                <span className="text-gray-900">Total</span>
                <span className="text-primary-600">{sym}{total.toFixed(2)}</span>
              </div>
            </div>

            {/* Split Payment Setup */}
            {!isDineIn && !splitResult && (
              <div className="space-y-3">
                <button
                  onClick={() => setShowSplitSetup(!showSplitSetup)}
                  className="w-full py-2.5 bg-gray-50 hover:bg-gray-100 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 text-gray-600 transition-colors"
                >
                  <Users size={16} /> {showSplitSetup ? 'Cancel Split' : 'Split & Pay'}
                </button>

                {showSplitSetup && (
                  <div className="bg-green-50 border border-green-100 rounded-2xl p-4 space-y-3 animate-fade-in">
                    <p className="text-sm font-semibold text-green-800">Split equally among</p>
                    <div className="flex items-center gap-3">
                      <button onClick={() => handleSplitCountChange(splitCount - 1)} disabled={splitCount <= 2}
                        className="w-8 h-8 rounded-full border border-green-300 flex items-center justify-center hover:bg-green-100 disabled:opacity-40">
                        <Minus size={14} />
                      </button>
                      <span className="text-2xl font-bold text-green-800 w-8 text-center">{splitCount}</span>
                      <button onClick={() => handleSplitCountChange(splitCount + 1)} disabled={splitCount >= 10}
                        className="w-8 h-8 rounded-full border border-green-300 flex items-center justify-center hover:bg-green-100 disabled:opacity-40">
                        <Plus size={14} />
                      </button>
                      <span className="text-sm text-green-700">people</span>
                    </div>
                    <p className="text-sm text-green-700 font-medium">
                      {sym}{(total / splitCount).toFixed(2)} per person
                    </p>
                    <div className="space-y-1.5">
                      {splitNames.slice(0, splitCount).map((name, i) => (
                        <input
                          key={i}
                          type="text"
                          placeholder={`Person ${i + 1} name`}
                          value={name}
                          onChange={e => {
                            const updated = [...splitNames];
                            updated[i] = e.target.value;
                            setSplitNames(updated);
                          }}
                          className="input-premium text-sm"
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Split Result — QR codes / payment links */}
            {splitResult && (
              <div className="bg-green-50 border border-green-200 rounded-2xl p-4 space-y-3 animate-fade-in">
                <div className="text-center">
                  <Check size={24} className="mx-auto text-green-600 mb-1" />
                  <p className="text-sm font-bold text-green-800">Order #{splitResult.order_number} created</p>
                  <p className="text-xs text-green-600">Share payment links — order confirms when all have paid</p>
                </div>
                {splitResult.splits.map((split) => (
                  <SplitPayCard key={split.id} split={split} orderId={splitResult.order_id} sym={sym} />
                ))}
                <button
                  onClick={() => { clearCart(); navigate(`/order/track/${splitResult.order_number}`); }}
                  className="w-full py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-xl text-sm font-semibold transition-colors"
                >
                  Track Order Status
                </button>
              </div>
            )}

            {error && (
              <div className="bg-red-50 text-red-700 text-sm rounded-xl px-4 py-2.5 font-medium">{error}</div>
            )}

            {/* Place Order CTA */}
            {!splitResult && (
              <div className="safe-area-bottom space-y-2">
                {showSplitSetup ? (
                  <button onClick={handleSplitCheckout} disabled={submitting}
                    className="btn-primary flex items-center justify-center gap-2">
                    {submitting ? (
                      <>
                        <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Creating Split...
                      </>
                    ) : (
                      <><Users size={16} /> Split & Pay — {sym}{(total / splitCount).toFixed(2)}/person</>
                    )}
                  </button>
                ) : (
                  <button onClick={handleSubmit} disabled={submitting}
                    className="btn-primary flex items-center justify-center gap-2">
                    {submitting ? (
                      <>
                        <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Placing Order...
                      </>
                    ) : (
                      <>Place Order — {sym}{total.toFixed(2)}</>
                    )}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

    </div>
  );
}

function SplitPayCard({ split, orderId, sym }) {
  const [qrSrc, setQrSrc] = useState('');
  const [copied, setCopied] = useState(false);
  const payUrl = `${window.location.origin}/pay/${orderId}/${split.id}`;

  useEffect(() => {
    QRCode.toDataURL(payUrl, { width: 120, margin: 1 }).then(setQrSrc).catch(() => {});
  }, [payUrl]);

  const copyLink = () => {
    navigator.clipboard.writeText(payUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="bg-white rounded-xl p-3 flex items-center gap-3">
      {qrSrc ? (
        <img src={qrSrc} alt="QR" width={64} height={64} className="rounded flex-shrink-0" />
      ) : (
        <div className="w-16 h-16 bg-gray-100 rounded animate-pulse flex-shrink-0" />
      )}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-gray-900 truncate">{split.person_name}</p>
        <p className="text-lg font-bold text-green-700">{sym}{parseFloat(split.total_amount).toFixed(2)}</p>
        <span className="inline-block px-2 py-0.5 text-[10px] font-semibold rounded-full bg-amber-100 text-amber-700">
          {split.status === 'paid' ? 'Paid' : 'Awaiting payment'}
        </span>
      </div>
      <button onClick={copyLink}
        className="flex-shrink-0 flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 transition-colors">
        {copied ? <Check size={12} className="text-green-600" /> : <Copy size={12} />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

function StripeCardInput({ onReady }) {
  return (
    <div className="border border-gray-200 rounded-xl p-4 bg-gray-50">
      <CardElement
        options={{
          style: {
            base: { fontSize: '15px', color: '#1f2937', fontFamily: 'Inter, sans-serif', '::placeholder': { color: '#9ca3af' } },
            invalid: { color: '#dc2626' },
          },
        }}
        onReady={onReady}
      />
    </div>
  );
}

export default CartDrawer;
