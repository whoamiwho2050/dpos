import React, { useState, useEffect, useCallback } from 'react';
import socket from '../socket';
import { Eye, Search, Filter, Package, Utensils, ShoppingBag, Truck, Clock, CheckCircle, XCircle, ChefHat, RotateCcw, Printer } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';
import { ordersAPI, refundsAPI } from '../api';
import { useAuth } from '../contexts/AuthContext';

const STATUS_CONFIG = {
  pending: { label: 'Pending', color: 'warning', icon: Clock },
  preparing: { label: 'Preparing', color: 'info', icon: ChefHat },
  ready: { label: 'Ready', color: 'success', icon: CheckCircle },
  completed: { label: 'Completed', color: 'secondary', icon: CheckCircle },
  cancelled: { label: 'Cancelled', color: 'danger', icon: XCircle },
};

const ORDER_TYPE_CONFIG = {
  dine_in: { label: 'Dine-In', icon: Utensils, color: 'text-blue-600 bg-blue-50 border-blue-200' },
  takeaway: { label: 'Takeaway', icon: ShoppingBag, color: 'text-amber-600 bg-amber-50 border-amber-200' },
  delivery: { label: 'Delivery', icon: Truck, color: 'text-green-600 bg-green-50 border-green-200' },
};

function OrderManagement() {
  const { hasPermission } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState({
    status: '',
    startDate: '',
    endDate: '',
    customer: ''
  });
  const [viewMode, setViewMode] = useState('all');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [showRefundModal, setShowRefundModal] = useState(false);
  const [refundOrder, setRefundOrder] = useState(null);
  const [refundType, setRefundType] = useState('full');
  const [selectedRefundItems, setSelectedRefundItems] = useState([]);
  const [refundReason, setRefundReason] = useState('');
  const [refundPaymentMethod, setRefundPaymentMethod] = useState('original');

  const loadOrders = useCallback(async () => {
    try {
      setLoading(true);
      let res;
      
      // Add timeout to prevent hanging
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Request timeout')), 10000)
      );
      
      let apiPromise;
      if (viewMode === 'active') {
        apiPromise = ordersAPI.getActive();
      } else if (viewMode === 'history') {
        const params = {};
        if (filters.startDate) params.startDate = filters.startDate;
        if (filters.endDate) params.endDate = filters.endDate;
        if (filters.status) params.status = filters.status;
        if (filters.customer) params.customer = filters.customer;
        apiPromise = ordersAPI.getHistory(params);
      } else {
        const params = filters.status ? { status: filters.status } : {};
        apiPromise = ordersAPI.getAll(params);
      }

      res = await Promise.race([apiPromise, timeoutPromise]);

      console.log('Orders API response:', res);
      // Handle both axios response format and direct data
      const ordersData = Array.isArray(res.data) ? res.data : (Array.isArray(res) ? res : []);
      console.log('Parsed orders data:', ordersData);
      setOrders(ordersData);
      setLoading(false);
    } catch (error) {
      console.error('Error loading orders:', error);
      console.error('Error response:', error.response);
      console.error('Error message:', error.message);
      const errorMsg = error.response?.data?.error || error.message || 'Failed to load orders';
      toast.error(errorMsg);
      setOrders([]); // Set empty array on error
      setError(error.message || 'Failed to load orders');
      setLoading(false);
    }
  }, [viewMode, filters]);

  useEffect(() => {
    loadOrders();

    const refreshHandler = () => loadOrders();
    socket.on('orders:updated', refreshHandler);
    socket.on('order:status-updated', (order) => {
      setOrders(prev => prev.map(o => o.id === order.id ? order : o));
    });

    return () => {
      socket.off('orders:updated', refreshHandler);
      socket.off('order:status-updated');
    };
  }, [loadOrders]);

  const updateOrderStatus = async (orderId, newStatus) => {
    try {
      await ordersAPI.updateStatus(orderId, newStatus);
      toast.success(`Order status updated to ${newStatus}`);
      loadOrders();
    } catch (error) {
      console.error('Error updating order status:', error);
      
      // Handle conflict errors (409) - order locked by another terminal
      if (error.response?.status === 409 || error.conflict) {
        const conflictMsg = error.response?.data?.message || 
                           error.response?.data?.error || 
                           'Order is being modified on another terminal. Please refresh.';
        toast.error(conflictMsg, { duration: 5000 });
        // Refresh order data to get latest state
        loadOrders();
      } else {
        const errorMsg = error.response?.data?.error || error.message || 'Error updating order status';
        toast.error(errorMsg);
      }
    }
  };

  const viewOrderDetails = async (orderId) => {
    try {
      const res = await ordersAPI.getById(orderId);
      setSelectedOrder(res.data);
    } catch (error) {
      console.error('Error loading order details:', error);
      const errorMsg = error.response?.data?.error || error.message || 'Failed to load order details';
      toast.error(errorMsg);
    }
  };

  const getStatusBadge = (status) => {
    const config = STATUS_CONFIG[status] || STATUS_CONFIG.pending;
    return <Badge variant={config.color}>{config.label}</Badge>;
  };

  const getOrderTypeBadge = (orderType) => {
    const config = ORDER_TYPE_CONFIG[orderType] || ORDER_TYPE_CONFIG.takeaway;
    const Icon = config.icon;
    return (
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${config.color}`}>
        <Icon className="w-3 h-3" />
        {config.label}
      </span>
    );
  };

  if (loading && orders.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Spinner size="xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
          <p className="font-medium">Error: {error}</p>
          <button onClick={() => { setError(null); loadOrders(); }} className="mt-2 text-sm underline">
            Retry
          </button>
        </div>
      )}
      <Card>
        <Card.Header>
          <Card.Title>Order Management</Card.Title>
          {loading && <span className="text-sm text-gray-500 ml-2">(Loading...)</span>}
          <div className="flex items-center gap-2">
            {['all', 'active', 'history'].map(mode => (
              <Button
                key={mode}
                variant={viewMode === mode ? 'primary' : 'ghost'}
                size="sm"
                onClick={() => setViewMode(mode)}
              >
                {mode === 'all' ? 'All Orders' : mode === 'active' ? 'Active' : 'History'}
              </Button>
            ))}
          </div>
        </Card.Header>

        {viewMode === 'history' && (
          <div className="mb-6 p-4 bg-gray-50 rounded-lg border border-gray-200">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Start Date</label>
                <input
                  type="date"
                  className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  value={filters.startDate}
                  onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">End Date</label>
                <input
                  type="date"
                  className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  value={filters.endDate}
                  onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
                <select
                  className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  value={filters.status}
                  onChange={(e) => setFilters({ ...filters, status: e.target.value })}
                >
                  <option value="">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="preparing">Preparing</option>
                  <option value="ready">Ready</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Customer</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="text"
                    className="w-full pl-9 pr-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                    placeholder="Search customer..."
                    value={filters.customer}
                    onChange={(e) => setFilters({ ...filters, customer: e.target.value })}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        <Card.Content>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b-2 border-gray-200">
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">Order #</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">Type</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">Table</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">Customer</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">Items</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">Total</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">Status</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">Date</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {orders.map(order => (
                  <tr key={order.id} className="hover:bg-gray-50 transition-colors">
                    <td className="py-3 px-4">
                      <span className="font-semibold text-gray-900">{order.order_number}</span>
                    </td>
                    <td className="py-3 px-4">
                      {getOrderTypeBadge(order.order_type || 'takeaway')}
                    </td>
                    <td className="py-3 px-4">
                      {order.table_number ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-xs font-medium border border-blue-200">
                          <Utensils className="w-3 h-3" />
                          T{order.table_number}
                          {order.covers ? <span className="text-blue-500">({order.covers})</span> : null}
                        </span>
                      ) : (
                        <span className="text-gray-400 text-sm">-</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-sm text-gray-700">
                      {order.customer_name || order.customer_phone || <span className="text-gray-400">Walk-in</span>}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1 text-sm text-gray-700">
                        <Package className="w-3.5 h-3.5 text-gray-400" />
                        {order.item_count || 0}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-gray-900">${parseFloat(order.total_amount).toFixed(2)}</span>
                    </td>
                    <td className="py-3 px-4">
                      {getStatusBadge(order.status)}
                    </td>
                    <td className="py-3 px-4 text-sm text-gray-600">
                      {new Date(order.created_at).toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <select
                          className="px-2 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                          value={order.status}
                          onChange={(e) => updateOrderStatus(order.id, e.target.value)}
                        >
                          <option value="pending">Pending</option>
                          <option value="preparing">Preparing</option>
                          <option value="ready">Ready</option>
                          <option value="completed">Completed</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => viewOrderDetails(order.id)}
                        >
                          <Eye className="w-4 h-4" />
                        </Button>
                        {order.status === 'completed' && hasPermission('pos.refund') && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setRefundOrder(order);
                              setShowRefundModal(true);
                            }}
                            className="text-amber-600 hover:text-amber-700"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </Button>
                        )}
                        {hasPermission('pos.access') && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              ordersAPI.reprint(order.id).then(() => toast.success('Order reprinted')).catch(err => toast.error(err.message));
                            }}
                            className="text-gray-600 hover:text-gray-700"
                          >
                            <Printer className="w-4 h-4" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {orders.length === 0 && (
            <div className="text-center py-12 text-gray-500">
              <Package className="w-12 h-12 mx-auto mb-3 text-gray-300" />
              <p className="text-lg font-medium">No orders found</p>
              <p className="text-sm">Orders will appear here once placed.</p>
            </div>
          )}
        </Card.Content>
      </Card>

      {/* Order Detail Modal */}
      {selectedOrder && (
        <Modal isOpen={true} onClose={() => setSelectedOrder(null)} title={`Order Details: ${selectedOrder.order_number}`} size="lg">
          <div className="space-y-4">
            {/* Order Meta */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-500 mb-1">Customer</p>
                <p className="font-medium text-gray-900 text-sm">{selectedOrder.customer_name || selectedOrder.customer_phone || 'Walk-in'}</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-500 mb-1">Status</p>
                {getStatusBadge(selectedOrder.status)}
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-500 mb-1">Type</p>
                {getOrderTypeBadge(selectedOrder.order_type || 'takeaway')}
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-500 mb-1">Date</p>
                <p className="font-medium text-gray-900 text-sm">{new Date(selectedOrder.created_at).toLocaleString()}</p>
              </div>
            </div>

            {selectedOrder.table_number && (
              <div className="flex items-center gap-2 p-3 bg-blue-50 rounded-lg border border-blue-200">
                <Utensils className="w-4 h-4 text-blue-600" />
                <span className="text-sm font-medium text-blue-700">
                  Table {selectedOrder.table_number}
                  {selectedOrder.covers ? ` · ${selectedOrder.covers} covers` : ''}
                </span>
              </div>
            )}

            {/* Items Table */}
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b-2 border-gray-200">
                    <th className="text-left py-2 px-3 text-xs font-semibold text-gray-600 uppercase">Item</th>
                    <th className="text-left py-2 px-3 text-xs font-semibold text-gray-600 uppercase">Qty</th>
                    <th className="text-left py-2 px-3 text-xs font-semibold text-gray-600 uppercase">Price</th>
                    <th className="text-left py-2 px-3 text-xs font-semibold text-gray-600 uppercase">Modifiers</th>
                    <th className="text-right py-2 px-3 text-xs font-semibold text-gray-600 uppercase">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {selectedOrder.items?.map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 text-sm font-medium text-gray-900">{item.menu_item_name}</td>
                      <td className="py-2 px-3 text-sm text-gray-700">{item.quantity}</td>
                      <td className="py-2 px-3 text-sm text-gray-700">${parseFloat(item.price).toFixed(2)}</td>
                      <td className="py-2 px-3 text-sm text-gray-500">
                        {item.modifiers?.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {item.modifiers.map((m, mi) => (
                              <span key={mi} className="px-1.5 py-0.5 bg-gray-100 rounded text-xs">{m.name}</span>
                            ))}
                          </div>
                        ) : '-'}
                      </td>
                      <td className="py-2 px-3 text-sm font-semibold text-gray-900 text-right">
                        ${(parseFloat(item.price) * item.quantity).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Total */}
            <div className="flex justify-end pt-3 border-t-2 border-gray-200">
              <div className="text-right">
                <p className="text-sm text-gray-500">Total Amount</p>
                <p className="text-2xl font-bold text-gray-900">${parseFloat(selectedOrder.total_amount).toFixed(2)}</p>
              </div>
            </div>
          </div>

          <Modal.Footer>
            {selectedOrder.status === 'completed' && hasPermission('pos.refund') && (
              <Button variant="warning" onClick={() => {
                setRefundOrder(selectedOrder);
                setShowRefundModal(true);
                setSelectedOrder(null);
              }}>
                <RotateCcw className="w-4 h-4 mr-2" />
                Refund
              </Button>
            )}
            <Button variant="secondary" onClick={() => setSelectedOrder(null)}>
              Close
            </Button>
          </Modal.Footer>
        </Modal>
      )}

      {/* Refund Modal */}
      {showRefundModal && refundOrder && (
        <Modal isOpen={true} onClose={() => {
          setShowRefundModal(false);
          setRefundOrder(null);
          setRefundType('full');
          setSelectedRefundItems([]);
          setRefundReason('');
        }} title={`Refund Order: ${refundOrder.order_number}`} size="lg">
          <div className="space-y-4">
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
              <div className="flex justify-between items-center mb-2">
                <span className="text-sm text-gray-600">Order Total:</span>
                <span className="font-bold text-lg">${parseFloat(refundOrder.total_amount || 0).toFixed(2)}</span>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Refund Type</label>
              <div className="flex gap-2">
                <button onClick={() => {
                  setRefundType('full');
                  setSelectedRefundItems([]);
                }}
                  className={`flex-1 px-4 py-2 rounded-lg border-2 transition-colors ${
                    refundType === 'full' 
                      ? 'border-amber-500 bg-amber-50 text-amber-700' 
                      : 'border-gray-200 hover:border-gray-300'
                  }`}>
                  Full Refund
                </button>
                <button onClick={() => setRefundType('partial')}
                  className={`flex-1 px-4 py-2 rounded-lg border-2 transition-colors ${
                    refundType === 'partial' 
                      ? 'border-amber-500 bg-amber-50 text-amber-700' 
                      : 'border-gray-200 hover:border-gray-300'
                  }`}>
                  Partial Refund
                </button>
              </div>
            </div>

            {refundType === 'partial' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Select Items to Refund</label>
                <div className="border-2 border-gray-200 rounded-lg max-h-60 overflow-y-auto">
                  {refundOrder.items?.filter(item => !item.voided_at).map((item, idx) => {
                    const isSelected = selectedRefundItems.some(si => si.order_item_id === item.id);
                    return (
                      <div key={idx} className={`p-3 border-b border-gray-100 ${isSelected ? 'bg-amber-50' : ''}`}>
                        <label className="flex items-center gap-3 cursor-pointer">
                          <input type="checkbox" checked={isSelected}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedRefundItems([...selectedRefundItems, {
                                  order_item_id: item.id,
                                  quantity: item.quantity,
                                  amount: item.price * item.quantity
                                }]);
                              } else {
                                setSelectedRefundItems(selectedRefundItems.filter(si => si.order_item_id !== item.id));
                              }
                            }}
                            className="w-4 h-4 text-amber-600" />
                          <div className="flex-1">
                            <div className="font-medium text-sm">{item.menu_item_name}</div>
                            <div className="text-xs text-gray-500">Qty: {item.quantity} × ${parseFloat(item.price).toFixed(2)}</div>
                          </div>
                          <div className="font-semibold">${(item.price * item.quantity).toFixed(2)}</div>
                        </label>
                      </div>
                    );
                  })}
                </div>
                {selectedRefundItems.length > 0 && (
                  <div className="mt-2 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                    <div className="flex justify-between">
                      <span className="font-medium">Refund Amount:</span>
                      <span className="font-bold text-lg">
                        ${selectedRefundItems.reduce((sum, si) => sum + si.amount, 0).toFixed(2)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Refund Reason <span className="text-red-500">*</span></label>
              <select value={refundReason} onChange={e => setRefundReason(e.target.value)}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg">
                <option value="">Select reason...</option>
                <option value="Customer request">Customer request</option>
                <option value="Wrong item">Wrong item</option>
                <option value="Quality issue">Quality issue</option>
                <option value="Duplicate order">Duplicate order</option>
                <option value="Other">Other</option>
              </select>
              {refundReason === 'Other' && (
                <input type="text" placeholder="Specify reason..." value={refundReason}
                  onChange={e => setRefundReason(e.target.value)}
                  className="w-full mt-2 px-3 py-2 border-2 border-gray-300 rounded-lg" />
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Payment Method</label>
              <select value={refundPaymentMethod} onChange={e => setRefundPaymentMethod(e.target.value)}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg">
                <option value="original">Original payment method</option>
                <option value="cash">Cash</option>
                <option value="store_credit">Store credit</option>
              </select>
            </div>

            <div className="bg-red-50 border border-red-200 rounded-lg p-3">
              <div className="flex justify-between items-center">
                <span className="font-medium text-red-700">Total Refund Amount:</span>
                <span className="text-xl font-bold text-red-900">
                  ${refundType === 'full' 
                    ? parseFloat(refundOrder.total_amount || 0).toFixed(2)
                    : selectedRefundItems.reduce((sum, si) => sum + si.amount, 0).toFixed(2)
                  }
                </span>
              </div>
            </div>
          </div>

          <Modal.Footer>
            <Button variant="secondary" onClick={() => {
              setShowRefundModal(false);
              setRefundOrder(null);
            }}>
              Cancel
            </Button>
            <Button variant="warning" onClick={async () => {
              if (!refundReason) {
                toast.error('Please select a refund reason');
                return;
              }
              if (refundType === 'partial' && selectedRefundItems.length === 0) {
                toast.error('Please select items to refund');
                return;
              }

              try {
                const refundData = {
                  refund_type: refundType,
                  reason: refundReason,
                  payment_method: refundPaymentMethod,
                  items: refundType === 'partial' ? selectedRefundItems : undefined
                };
                await ordersAPI.refund(refundOrder.id, refundData);
                toast.success('Refund processed successfully');
                setShowRefundModal(false);
                setRefundOrder(null);
                loadOrders();
              } catch (error) {
                toast.error(error.response?.data?.error || 'Failed to process refund');
              }
            }}>
              Process Refund
            </Button>
          </Modal.Footer>
        </Modal>
      )}
    </div>
  );
}

export default OrderManagement;
