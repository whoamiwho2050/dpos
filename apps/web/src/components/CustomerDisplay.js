import React, { useState, useEffect } from 'react';
import { ShoppingCart, DollarSign } from 'lucide-react';
import { API_BASE_URL } from '../config';

/**
 * Customer-Facing Display
 * Opens as a separate tab/screen. Receives order data via BroadcastChannel.
 */
function CustomerDisplay() {
  const [orderItems, setOrderItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [restaurant, setRestaurant] = useState({ name: 'TKawa Restaurant' });
  const [idle, setIdle] = useState(true);

  useEffect(() => {
    // Fetch restaurant info
    fetch(`${API_BASE_URL}/public/restaurant`)
      .then(r => r.json())
      .then(data => setRestaurant(data))
      .catch(() => {});

    // Listen for POS updates via BroadcastChannel
    const channel = new BroadcastChannel('pos_customer_display');
    channel.onmessage = (event) => {
      const { type, data } = event.data || {};
      if (type === 'order_update') {
        setOrderItems(data.items || []);
        setTotal(data.total || 0);
        setIdle(data.items?.length === 0);
      } else if (type === 'clear') {
        setOrderItems([]);
        setTotal(0);
        setIdle(true);
      }
    };

    return () => channel.close();
  }, []);

  const sym = restaurant?.currency_symbol || '$';

  if (idle) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-primary-900 via-primary-800 to-primary-900 flex flex-col items-center justify-center text-white">
        <div className="text-center space-y-4 animate-pulse">
          <div className="w-24 h-24 mx-auto bg-white/10 rounded-2xl flex items-center justify-center">
            <ShoppingCart className="w-12 h-12 text-white/80" />
          </div>
          <h1 className="text-5xl font-bold">{restaurant.name}</h1>
          <p className="text-xl text-white/60">Welcome! Your order will appear here.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-900 text-white flex flex-col">
      {/* Header */}
      <div className="bg-primary-600 px-8 py-4 flex justify-between items-center">
        <h1 className="text-2xl font-bold">{restaurant.name}</h1>
        <div className="text-lg opacity-80">Your Order</div>
      </div>

      {/* Items */}
      <div className="flex-1 px-8 py-6 space-y-3 overflow-y-auto">
        {orderItems.map((item, idx) => (
          <div key={idx} className="flex justify-between items-center bg-gray-800 rounded-xl px-6 py-4 animate-fade-in">
            <div>
              <span className="text-lg font-semibold">{item.quantity}x {item.name}</span>
              {item.modifiers && item.modifiers.length > 0 && (
                <p className="text-sm text-gray-400 mt-0.5">{item.modifiers.join(', ')}</p>
              )}
            </div>
            <span className="text-xl font-bold text-primary-400">
              {sym}{(item.price * item.quantity).toFixed(2)}
            </span>
          </div>
        ))}
      </div>

      {/* Total */}
      <div className="bg-gray-800 border-t border-gray-700 px-8 py-6">
        <div className="flex justify-between items-center">
          <span className="text-2xl font-semibold text-gray-300">Total</span>
          <span className="text-4xl font-bold text-primary-400">{sym}{total.toFixed(2)}</span>
        </div>
      </div>
    </div>
  );
}

export default CustomerDisplay;
