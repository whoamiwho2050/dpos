import React, { useState, useEffect } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { Clock, CheckCircle, ChefHat, Package, ArrowRight } from 'lucide-react';
import { customerAPI } from '../../api';
import { useCustomerAuth } from '../../contexts/CustomerAuthContext';

const STATUS_CONFIG = {
  pending: { label: 'Pending', color: 'bg-yellow-100 text-yellow-800', icon: Clock },
  preparing: { label: 'Preparing', color: 'bg-blue-100 text-blue-800', icon: ChefHat },
  ready: { label: 'Ready', color: 'bg-green-100 text-green-800', icon: Package },
  completed: { label: 'Completed', color: 'bg-gray-100 text-gray-600', icon: CheckCircle },
  cancelled: { label: 'Cancelled', color: 'bg-red-100 text-red-800', icon: Clock },
};

function OrderHistory() {
  const navigate = useNavigate();
  const { isAuthenticated } = useCustomerAuth();
  const outletContext = useOutletContext() || {};
  const sym = outletContext?.restaurant?.currency_symbol || '$';
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderDetails, setOrderDetails] = useState(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/order');
      return;
    }
    loadOrders();
  }, [isAuthenticated, navigate]);

  const loadOrders = async () => {
    try {
      setLoading(true);
      const res = await customerAPI.getOrders();
      setOrders(res.data || []);
    } catch (error) {
      console.error('Error loading orders:', error);
    } finally { setLoading(false); }
  };

  const loadOrderDetails = async (orderId) => {
    if (selectedOrder === orderId && orderDetails) {
      setSelectedOrder(null);
      setOrderDetails(null);
      return;
    }
    try {
      setLoadingDetails(true);
      const res = await customerAPI.getOrder(orderId);
      setOrderDetails(res.data);
      setSelectedOrder(orderId);
    } catch (error) {
      console.error('Error loading order details:', error);
    } finally { setLoadingDetails(false); }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-10 h-10 border-3 border-primary-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-900">Order History</h2>
        <button
          onClick={() => navigate('/order')}
          className="pill-btn pill-btn-active"
        >
          Back to Menu
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl shadow-soft">
          <div className="text-4xl mb-3">📋</div>
          <p className="text-gray-500 text-lg font-medium mb-4">No orders yet</p>
          <button
            onClick={() => navigate('/order')}
            className="px-6 py-2.5 gradient-primary text-white rounded-xl font-semibold shadow-soft hover:shadow-glow transition-shadow"
          >
            Start Ordering
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map(order => {
            const statusConfig = STATUS_CONFIG[order.status] || STATUS_CONFIG.pending;
            const StatusIcon = statusConfig.icon;
            const isSelected = selectedOrder === order.id;

            return (
              <div key={order.id} className="bg-white rounded-2xl shadow-soft overflow-hidden">
                <div className="p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h3 className="font-bold text-lg text-gray-900">Order {order.order_number}</h3>
                      <p className="text-xs text-gray-400">
                        {new Date(order.created_at).toLocaleString()}
                      </p>
                    </div>
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${statusConfig.color}`}>
                      <StatusIcon size={14} />
                      {statusConfig.label}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-sm mb-3">
                    <span className="text-gray-500">{order.item_count || 0} items</span>
                    <span className="font-bold text-xl text-primary-600">
                      {sym}{parseFloat(order.total_amount || 0).toFixed(2)}
                    </span>
                  </div>

                  <button
                    onClick={() => loadOrderDetails(order.id)}
                    disabled={loadingDetails}
                    className="w-full py-2.5 bg-gray-50 hover:bg-gray-100 rounded-xl text-sm font-semibold text-gray-600 flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
                  >
                    {loadingDetails && selectedOrder === order.id ? (
                      'Loading...'
                    ) : isSelected ? (
                      <>Hide Details <ArrowRight size={14} className="rotate-90" /></>
                    ) : (
                      <>View Details <ArrowRight size={14} /></>
                    )}
                  </button>

                  {isSelected && orderDetails && (
                    <div className="mt-4 pt-4 border-t border-gray-100 animate-fade-in">
                      <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Items</h4>
                      <div className="space-y-2">
                        {orderDetails.items.map((item, idx) => (
                          <div key={idx} className="flex items-center justify-between text-sm">
                            <div className="flex-1">
                              <span className="font-medium text-gray-700">{item.quantity}x {item.menu_item_name}</span>
                              {item.modifiers && item.modifiers.length > 0 && (
                                <div className="text-xs text-gray-400 mt-0.5">
                                  {item.modifiers.map((m, i) => (
                                    <span key={i}>{i > 0 && ', '}{m.name}</span>
                                  ))}
                                </div>
                              )}
                              {item.special_instructions && (
                                <div className="text-xs text-gray-400 italic mt-0.5">
                                  "{item.special_instructions}"
                                </div>
                              )}
                            </div>
                            <span className="font-semibold text-gray-900 ml-4">
                              {sym}{(parseFloat(item.price) * item.quantity).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="mt-3 pt-3 border-t border-gray-100 flex justify-between items-baseline">
                        <span className="font-bold text-gray-900">Total</span>
                        <span className="font-bold text-xl text-primary-600">
                          {sym}{parseFloat(orderDetails.order.total_amount || 0).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default OrderHistory;
