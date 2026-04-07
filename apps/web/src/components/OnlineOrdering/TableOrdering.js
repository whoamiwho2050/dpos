import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { MapPin, Bell, Plus, RotateCcw, Receipt, Loader, Users, ChevronRight } from 'lucide-react';
import axios from 'axios';
import { publicAPI } from '../../api';
import { useCart } from '../../contexts/CartContext';
import TableCheckIn from './TableCheckIn';
import SplitBill from './SplitBill';
import { API_BASE_URL } from '../../config';

/** Animated status pill */
function OrderStatusPill({ status }) {
  const map = {
    pending:   { label: 'Order Received',  cls: 'bg-yellow-100 text-yellow-700', anim: 'animate-pulse' },
    preparing: { label: 'Preparing',       cls: 'bg-blue-100 text-blue-700',    anim: 'animate-spin-slow' },
    ready:     { label: 'Ready!',          cls: 'bg-green-100 text-green-700',  anim: 'animate-bounce' },
    completed: { label: 'Completed',       cls: 'bg-gray-100 text-gray-600',    anim: '' },
  };
  const cfg = map[status] || { label: status, cls: 'bg-gray-100 text-gray-500', anim: '' };
  const iconMap = {
    pending:   <span className={`inline-block w-2 h-2 rounded-full bg-yellow-500 mr-1.5 ${cfg.anim}`} />,
    preparing: <span className="inline-block mr-1.5">🍳</span>,
    ready:     <span className={`inline-block mr-1.5 ${cfg.anim}`}>✅</span>,
    completed: <span className="inline-block mr-1.5">✓</span>,
  };
  return (
    <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold ${cfg.cls}`}>
      {iconMap[status]}
      {cfg.label}
    </span>
  );
}

export default function TableOrdering({ restaurant }) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const tableId = searchParams.get('table');

  // Session / check-in state
  const [showCheckIn, setShowCheckIn] = useState(false);
  const [guestCode, setGuestCode] = useState(() => sessionStorage.getItem('table_guest_code') || null);
  const [guestName, setGuestName] = useState(() => sessionStorage.getItem('table_guest_name') || 'Guest');

  // Tab data
  const [table, setTable] = useState(null);
  const [activeOrder, setActiveOrder] = useState(null);
  const [orderItems, setOrderItems] = useState([]);
  const [loading, setLoading] = useState(true);

  // UI state
  const [callingWaiter, setCallingWaiter] = useState(false);
  const [showWaiterOptions, setShowWaiterOptions] = useState(false);
  const [showSplitBill, setShowSplitBill] = useState(false);

  const { setTableId } = useCart();

  const loadSession = useCallback(async () => {
    if (!tableId) return;
    setLoading(true);
    try {
      // If we have a guest_code, try to load running tab from session endpoint
      const storedCode = sessionStorage.getItem('table_guest_code');
      if (storedCode) {
        try {
          const { data } = await axios.get(`${API_BASE_URL}/public/table-sessions/${storedCode}`);
          if (data.order) {
            setActiveOrder(data.order);
            setOrderItems(data.order.items || []);
          }
          // Also load table info
          const menuRes = await publicAPI.getTableMenu(tableId);
          setTable(menuRes.data.table);
          return;
        } catch {
          // Session expired — clear and fall through
          sessionStorage.removeItem('table_guest_code');
          setGuestCode(null);
        }
      }

      // Fallback: load table info only (check-in will be shown)
      const menuRes = await publicAPI.getTableMenu(tableId);
      setTable(menuRes.data.table);

      // Show check-in if no active guest_code
      const code = sessionStorage.getItem('table_guest_code');
      if (!code) setShowCheckIn(true);
    } catch (err) {
      console.error('Error loading table session:', err);
    } finally {
      setLoading(false);
    }
  }, [tableId]);

  useEffect(() => {
    if (tableId) {
      setTableId(tableId);
      loadSession();
    }
  }, [tableId, setTableId, loadSession]);

  const handleCheckInComplete = ({ guestCode: code, guestName: name }) => {
    setGuestCode(code);
    setGuestName(name);
    setShowCheckIn(false);
  };

  const handleCallWaiter = async (reason) => {
    setCallingWaiter(true);
    try {
      await publicAPI.callWaiter(tableId, reason);
      setShowWaiterOptions(false);
      // Simple in-page feedback (no alert)
    } catch {
      // ignore
    } finally {
      setCallingWaiter(false);
    }
  };

  if (!tableId) return null;
  if (loading) {
    return (
      <div className="flex items-center justify-center py-8 text-gray-400 gap-2">
        <Loader className="w-5 h-5 animate-spin" />
        <span className="text-sm">Loading your table...</span>
      </div>
    );
  }
  if (!table) {
    return (
      <div className="bg-red-50 rounded-2xl p-6 text-center">
        <p className="text-red-700 font-medium">Table not found. Please scan the QR code again.</p>
      </div>
    );
  }

  return (
    <>
      {/* Check-in overlay */}
      {showCheckIn && (
        <TableCheckIn
          tableId={tableId}
          tenantId={restaurant?.tenant_id}
          onComplete={handleCheckInComplete}
        />
      )}

      {/* Split bill modal */}
      {showSplitBill && activeOrder && (
        <SplitBill
          order={activeOrder}
          items={orderItems}
          onClose={() => setShowSplitBill(false)}
        />
      )}

      <div className="bg-white rounded-2xl shadow-soft p-5 mb-5 animate-fade-in">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-primary-50 flex items-center justify-center">
              <MapPin className="text-primary-600" size={18} />
            </div>
            <div>
              <h3 className="font-bold text-lg text-gray-900">Table {table.table_number}</h3>
              {table.area_name && <p className="text-xs text-gray-400">{table.area_name}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {guestName && (
              <span className="flex items-center gap-1 text-xs text-gray-500">
                <Users size={12} /> {guestName}
              </span>
            )}
            {activeOrder && <OrderStatusPill status={activeOrder.status} />}
          </div>
        </div>

        {/* Running tab — items */}
        {orderItems.length > 0 && (
          <div className="bg-gray-50 rounded-xl p-3 mb-4">
            <p className="text-xs font-semibold text-gray-500 mb-2 uppercase tracking-wide">Your order</p>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {orderItems.map((item, i) => (
                <div key={i} className="flex justify-between items-center text-sm">
                  <span className="text-gray-700">
                    <span className="font-medium">{item.quantity}×</span> {item.item_name || item.name}
                  </span>
                  <span className="text-gray-500 text-xs">
                    ${((item.price || item.unit_price || 0) * (item.quantity || 1)).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
            <div className="border-t border-gray-200 mt-2 pt-2 flex justify-between text-sm font-semibold">
              <span>Subtotal</span>
              <span>
                ${orderItems.reduce((s, it) => s + (it.price || it.unit_price || 0) * (it.quantity || 1), 0).toFixed(2)}
              </span>
            </div>
          </div>
        )}

        {/* No active order yet */}
        {!activeOrder && orderItems.length === 0 && (
          <div className="bg-primary-50 rounded-xl p-4 mb-4 text-center">
            <p className="text-sm text-primary-700 font-medium">Ready to order?</p>
            <p className="text-xs text-primary-500 mt-1">Browse the menu and add items to your tab.</p>
          </div>
        )}

        {/* Action buttons */}
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => navigate(`/order?table=${tableId}`)}
            className="flex-1 py-2.5 gradient-primary text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 shadow-soft hover:shadow-glow transition-shadow"
          >
            <Plus size={16} /> {activeOrder ? 'Add More Items' : 'View Menu'}
          </button>

          {activeOrder && (
            <>
              <button
                onClick={() => navigate(`/order/track/${activeOrder.order_number}`)}
                className="px-4 py-2.5 bg-blue-50 text-blue-700 rounded-xl font-semibold text-sm flex items-center gap-1.5 hover:bg-blue-100 transition-colors"
              >
                <RotateCcw size={14} /> Track
              </button>
              <button
                onClick={() => setShowSplitBill(true)}
                className="px-4 py-2.5 bg-green-50 text-green-700 rounded-xl font-semibold text-sm flex items-center gap-1.5 hover:bg-green-100 transition-colors"
              >
                <Receipt size={14} /> Bill
              </button>
            </>
          )}

          <button
            onClick={() => showWaiterOptions ? handleCallWaiter('') : setShowWaiterOptions(true)}
            disabled={callingWaiter}
            className="px-4 py-2.5 bg-gray-50 text-gray-700 rounded-xl font-semibold text-sm flex items-center gap-2 hover:bg-gray-100 transition-colors disabled:opacity-50"
          >
            <Bell size={16} /> {callingWaiter ? 'Calling...' : 'Waiter'}
          </button>
        </div>

        {/* Waiter reason options */}
        {showWaiterOptions && (
          <div className="mt-3 space-y-2 animate-fade-in">
            <p className="text-xs text-gray-400 font-medium">What do you need?</p>
            <div className="flex flex-wrap gap-2">
              {['Need help', 'Request bill', 'Water please', 'Other'].map((r) => (
                <button
                  key={r}
                  onClick={() => handleCallWaiter(r)}
                  className="px-3 py-1.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700 hover:bg-primary-100 hover:text-primary-700 transition-colors"
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        )}

        {callingWaiter && (
          <div className="mt-3 flex items-center gap-2 text-sm text-green-700 animate-fade-in">
            <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse inline-block" />
            Waiter has been notified!
          </div>
        )}
      </div>
    </>
  );
}
