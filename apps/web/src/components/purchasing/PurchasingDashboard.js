import React, { useState, useEffect, useCallback } from 'react';
import {
  ShoppingCart, Truck, Users, Clock, AlertTriangle, Plus, ChevronRight,
  Send, Phone, MessageCircle, Globe, Package, CheckCircle, Star,
  ArrowRight, Calendar, Timer, Loader2, RefreshCw, Copy, X,
  FileText, DollarSign, TrendingDown, Edit2, ChevronDown, ChevronUp, Box, Save
} from 'lucide-react';
import { purchasingAPI, suppliersAPI, purchaseOrdersAPI } from '../../api';
import api from '../../api';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import Badge from '../ui/Badge';
import { toast } from 'react-hot-toast';

const METHOD_ICONS = { email: Send, phone: Phone, whatsapp: MessageCircle, portal: Globe, manual: FileText };
const STATUS_COLORS = {
  draft: 'bg-gray-100 text-gray-700', review: 'bg-blue-100 text-blue-700',
  sent: 'bg-indigo-100 text-indigo-700', partially_received: 'bg-amber-100 text-amber-700',
  received: 'bg-green-100 text-green-700', reconciled: 'bg-emerald-100 text-emerald-700',
  void: 'bg-red-100 text-red-700', cancelled: 'bg-red-100 text-red-700',
  pending_approval: 'bg-blue-100 text-blue-700', approved: 'bg-indigo-100 text-indigo-700',
};

export default function PurchasingDashboard() {
  const [activeTab, setActiveTab] = useState('review');
  const [dashboard, setDashboard] = useState(null);
  const [orders, setOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [buildingFor, setBuildingFor] = useState(null);
  const [sendingPO, setSendingPO] = useState(null);
  const [receivingPO, setReceivingPO] = useState(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [dashRes, ordersRes, supRes] = await Promise.all([
        purchasingAPI.getDashboard().catch(() => ({ data: null })),
        purchaseOrdersAPI.getAll().catch(() => ({ data: [] })),
        api.get('/suppliers').catch(() => ({ data: [] })),
      ]);
      setDashboard(dashRes.data);
      setOrders(Array.isArray(ordersRes.data) ? ordersRes.data : []);
      setSuppliers(Array.isArray(supRes.data) ? supRes.data : []);
    } catch (err) { toast.error('Failed to load purchasing data'); }
    setLoading(false);
  }, []);

  useEffect(() => { loadDashboard(); }, [loadDashboard]);

  // Derived stats
  const draftOrders = orders.filter(o => o.status === 'draft' || o.status === 'review');
  const sentOrders = orders.filter(o => o.status === 'sent');
  const receivedOrders = orders.filter(o => o.status === 'received' || o.status === 'partially_received');
  const totalSpent = orders.filter(o => ['received','reconciled'].includes(o.status))
    .reduce((s, o) => s + (o.actual_total_amount || o.total_amount || 0), 0);

  const tabs = [
    { id: 'review', label: 'Dashboard', icon: Clock, badge: dashboard?.suppliers_needing_orders },
    { id: 'orders', label: 'Orders', icon: ShoppingCart, badge: sentOrders.length },
    { id: 'suppliers', label: 'Suppliers', icon: Users, badge: suppliers.length },
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Purchasing</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {dashboard ? `${dashboard.date} · ${dashboard.current_time}` : 'Loading...'}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={loadDashboard}><RefreshCw size={14} /></Button>
          <Button size="sm" onClick={() => setBuildingFor('new')}><Plus size={14} className="mr-1" /> New Order</Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b">
        {tabs.map(tab => (
          <button key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === tab.id ? 'border-primary-600 text-primary-700' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}>
            <tab.icon size={15} />
            {tab.label}
            {tab.badge > 0 && (
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                activeTab === tab.id ? 'bg-primary-100 text-primary-700' : 'bg-gray-100 text-gray-600'
              }`}>{tab.badge}</span>
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === 'review' && (
        <DailyOrderReview
          dashboard={dashboard}
          loading={loading}
          orders={orders}
          draftOrders={draftOrders}
          sentOrders={sentOrders}
          receivedOrders={receivedOrders}
          totalSpent={totalSpent}
          onBuildOrder={(card) => setBuildingFor(card)}
          onSend={(po) => setSendingPO(po)}
          onReceive={(po) => setReceivingPO(po)}
          onRefresh={loadDashboard}
        />
      )}

      {activeTab === 'orders' && (
        <OrdersList
          orders={orders}
          onSend={(po) => setSendingPO(po)}
          onReceive={(po) => setReceivingPO(po)}
          onRefresh={loadDashboard}
        />
      )}

      {activeTab === 'suppliers' && (
        <SuppliersList suppliers={suppliers} onRefresh={loadDashboard} />
      )}

      {/* Modals */}
      {buildingFor && (
        <BuildOrderModal
          supplierCard={buildingFor === 'new' ? null : buildingFor}
          suppliers={suppliers}
          onClose={() => setBuildingFor(null)}
          onCreated={() => { setBuildingFor(null); loadDashboard(); toast.success('Order created'); }}
        />
      )}
      {sendingPO && (
        <SendOrderModal po={sendingPO} onClose={() => setSendingPO(null)} onSent={() => { setSendingPO(null); loadDashboard(); }} />
      )}
      {receivingPO && (
        <ReceiveOrderModal po={receivingPO} onClose={() => setReceivingPO(null)} onReceived={() => { setReceivingPO(null); loadDashboard(); }} />
      )}
    </div>
  );
}

// ━━━━━━━━━━━━━━━ DAILY ORDER REVIEW (Hub-style Dashboard) ━━━━━━━━━━━━━━━

function DailyOrderReview({ dashboard, loading, orders, draftOrders, sentOrders, receivedOrders, totalSpent, onBuildOrder, onSend, onReceive, onRefresh }) {
  if (loading || !dashboard) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1,2,3,4].map(i => <div key={i} className="h-28 bg-gray-100 rounded-2xl animate-pulse" />)}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[1,2].map(i => <div key={i} className="h-48 bg-gray-100 rounded-2xl animate-pulse" />)}
        </div>
      </div>
    );
  }

  const { occasions, supplierCards } = dashboard;
  const urgent = supplierCards.filter(s => s.needs_order_today);
  const upcoming = supplierCards.filter(s => !s.needs_order_today);
  const totalReorderItems = supplierCards.reduce((s, c) => s + c.items_needing_reorder, 0);
  const totalEstimated = supplierCards.reduce((s, c) => s + c.estimated_total, 0);

  const kpis = [
    {
      label: 'Order Today',
      value: urgent.length,
      sub: urgent.length > 0 ? `${totalReorderItems} items to reorder` : 'No urgent orders',
      icon: Timer,
      color: urgent.length > 0 ? 'from-red-500 to-rose-600' : 'from-gray-400 to-gray-500',
      iconBg: urgent.length > 0 ? 'bg-red-100 text-red-600' : 'bg-gray-100 text-gray-500',
      alert: urgent.length > 0,
    },
    {
      label: 'Draft Orders',
      value: draftOrders.length,
      sub: draftOrders.length > 0 ? `$${draftOrders.reduce((s,o) => s + (o.total_amount||0), 0).toFixed(0)} total` : 'No pending drafts',
      icon: FileText,
      color: draftOrders.length > 0 ? 'from-amber-500 to-orange-600' : 'from-gray-400 to-gray-500',
      iconBg: draftOrders.length > 0 ? 'bg-amber-100 text-amber-600' : 'bg-gray-100 text-gray-500',
    },
    {
      label: 'Awaiting Delivery',
      value: sentOrders.length,
      sub: sentOrders.length > 0 ? `$${sentOrders.reduce((s,o) => s + (o.total_amount||0), 0).toFixed(0)} in transit` : 'No orders in transit',
      icon: Truck,
      color: 'from-blue-500 to-indigo-600',
      iconBg: 'bg-blue-100 text-blue-600',
    },
    {
      label: 'Est. Spend Today',
      value: `$${totalEstimated.toFixed(0)}`,
      sub: `${supplierCards.length} active suppliers`,
      icon: DollarSign,
      color: 'from-emerald-500 to-green-600',
      iconBg: 'bg-emerald-100 text-emerald-600',
    },
  ];

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map(kpi => (
          <div key={kpi.label} className="relative bg-white rounded-2xl border shadow-soft p-4 overflow-hidden group hover:shadow-medium transition-shadow">
            <div className={`absolute top-0 right-0 w-24 h-24 rounded-full bg-gradient-to-br ${kpi.color} opacity-10 -translate-y-8 translate-x-8 group-hover:opacity-20 transition-opacity`} />
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${kpi.iconBg} mb-3`}>
              <kpi.icon size={18} />
            </div>
            <div className="text-2xl font-bold text-gray-900">{kpi.value}</div>
            <div className="text-xs text-gray-500 mt-0.5">{kpi.label}</div>
            <div className="text-[11px] text-gray-400 mt-0.5">{kpi.sub}</div>
            {kpi.alert && <span className="absolute top-3 right-3 w-2.5 h-2.5 bg-red-500 rounded-full animate-pulse" />}
          </div>
        ))}
      </div>

      {/* Occasion warnings */}
      {occasions.length > 0 && (
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-2">
            <Calendar size={16} className="text-amber-600" />
            <span className="text-sm font-semibold text-amber-800">Upcoming Events Affecting Orders</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {occasions.map((occ, i) => (
              <span key={i} className="inline-flex items-center gap-1.5 text-xs bg-white/80 border border-amber-200 rounded-full px-3 py-1.5 shadow-sm">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: occ.color || '#f59e0b' }} />
                <span className="font-medium">{occ.name}</span>
                <span className="text-amber-600">{occ.start_date}</span>
                {occ.par_multiplier !== 1 && (
                  <span className={`font-bold ${occ.par_multiplier === 0 ? 'text-red-600' : occ.par_multiplier > 1 ? 'text-orange-600' : 'text-blue-600'}`}>
                    {occ.par_multiplier === 0 ? 'CLOSED' : `${occ.par_multiplier > 1 ? '+' : ''}${Math.round((occ.par_multiplier - 1) * 100)}%`}
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Two-column layout: Urgent + Recent Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Left: Supplier Order Cards (3 cols) */}
        <div className="lg:col-span-3 space-y-4">
          {/* Needs order TODAY */}
          {urgent.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-red-600 uppercase tracking-wider">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                  Order Today ({urgent.length})
                </span>
              </div>
              <div className="space-y-3">
                {urgent.map(card => (
                  <SupplierOrderCard key={card.supplier_id} card={card} onBuildOrder={onBuildOrder} urgent />
                ))}
              </div>
            </div>
          )}

          {/* Upcoming */}
          {upcoming.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Upcoming Deliveries ({upcoming.length})
                </span>
              </div>
              <div className="space-y-3">
                {upcoming.map(card => (
                  <SupplierOrderCard key={card.supplier_id} card={card} onBuildOrder={onBuildOrder} />
                ))}
              </div>
            </div>
          )}

          {supplierCards.length === 0 && (
            <div className="bg-white rounded-2xl border text-center py-16">
              <Truck size={40} className="mx-auto mb-3 text-gray-300" />
              <p className="text-sm font-medium text-gray-500">No suppliers with delivery schedules</p>
              <p className="text-xs text-gray-400 mt-1">Configure delivery days on your suppliers to enable smart ordering</p>
            </div>
          )}
        </div>

        {/* Right: Recent Activity Feed (2 cols) */}
        <div className="lg:col-span-2 space-y-4">
          {/* Recent / Active Orders */}
          <div className="bg-white rounded-2xl border shadow-soft overflow-hidden">
            <div className="px-4 py-3 border-b bg-gray-50/50">
              <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
                <ShoppingCart size={14} className="text-primary-600" />
                Active Orders
              </h3>
            </div>
            <div className="divide-y max-h-[340px] overflow-y-auto">
              {[...draftOrders, ...sentOrders].length === 0 ? (
                <div className="text-center py-8 text-gray-400">
                  <Package size={24} className="mx-auto mb-2 opacity-40" />
                  <p className="text-xs">No active orders</p>
                </div>
              ) : [...draftOrders, ...sentOrders].slice(0, 8).map(order => (
                <div key={order.id} className="px-4 py-3 hover:bg-gray-50/50 transition-colors">
                  <div className="flex items-center justify-between">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-gray-900">{order.po_number}</span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${STATUS_COLORS[order.status] || 'bg-gray-100'}`}>
                          {order.status?.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="text-[11px] text-gray-500 mt-0.5">
                        {order.supplier_name} · ${(order.total_amount||0).toFixed(0)}
                      </div>
                    </div>
                    <div className="flex-shrink-0">
                      {(order.status === 'draft' || order.status === 'review') && (
                        <button onClick={() => onSend(order)} className="text-xs text-primary-600 hover:text-primary-700 font-medium flex items-center gap-1">
                          <Send size={11} /> Send
                        </button>
                      )}
                      {order.status === 'sent' && (
                        <button onClick={() => onReceive(order)} className="text-xs text-green-600 hover:text-green-700 font-medium flex items-center gap-1">
                          <Package size={11} /> Receive
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recently Received */}
          {receivedOrders.length > 0 && (
            <div className="bg-white rounded-2xl border shadow-soft overflow-hidden">
              <div className="px-4 py-3 border-b bg-gray-50/50">
                <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
                  <CheckCircle size={14} className="text-green-600" />
                  Recently Received
                </h3>
              </div>
              <div className="divide-y max-h-[200px] overflow-y-auto">
                {receivedOrders.slice(0, 5).map(order => (
                  <div key={order.id} className="px-4 py-2.5 flex items-center justify-between">
                    <div>
                      <span className="text-sm font-medium text-gray-700">{order.po_number}</span>
                      <span className="text-xs text-gray-400 ml-2">{order.supplier_name}</span>
                    </div>
                    <span className="text-sm font-semibold text-green-700">
                      ${(order.actual_total_amount || order.total_amount || 0).toFixed(0)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ━━━━━━━━━━━━━━━ SUPPLIER ORDER CARD ━━━━━━━━━━━━━━━

function SupplierOrderCard({ card, onBuildOrder, urgent }) {
  const [expanded, setExpanded] = useState(false);
  const MethodIcon = METHOD_ICONS[card.preferred_method] || FileText;
  const cutdown = card.cutoff_countdown;
  const pct = card.min_order_amount > 0 ? Math.min(100, (card.estimated_total / card.min_order_amount) * 100) : 100;

  return (
    <div className={`bg-white rounded-2xl border overflow-hidden transition-all hover:shadow-medium ${
      urgent ? 'border-red-200 ring-1 ring-red-50' : 'shadow-soft'
    }`}>
      {/* Top accent bar */}
      {urgent && <div className="h-1 bg-gradient-to-r from-red-500 to-rose-500" />}

      <div className="p-4">
        {/* Header row */}
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-start gap-3">
            {/* Supplier avatar */}
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold ${
              urgent ? 'bg-red-100 text-red-700' : 'bg-primary-100 text-primary-700'
            }`}>
              {card.supplier_name.charAt(0)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="font-semibold text-gray-900">{card.supplier_name}</h4>
                <span className={`w-5 h-5 rounded-md flex items-center justify-center ${
                  urgent ? 'bg-red-50' : 'bg-gray-50'
                }`}>
                  <MethodIcon size={11} className={urgent ? 'text-red-400' : 'text-gray-400'} />
                </span>
              </div>
              <div className="flex items-center gap-3 mt-0.5 text-[11px] text-gray-500">
                <span className="flex items-center gap-1"><Truck size={11} /> {card.next_delivery}</span>
                {card.coverage_until && (
                  <span className="flex items-center gap-1"><ArrowRight size={9} /> {card.coverage_until}</span>
                )}
              </div>
            </div>
          </div>

          {/* Cutoff countdown */}
          {cutdown && (
            <div className={`text-right px-3 py-2 rounded-xl ${
              cutdown.urgent ? 'bg-gradient-to-br from-red-50 to-rose-50 border border-red-200' : 'bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200'
            }`}>
              <div className={`text-[10px] font-medium ${cutdown.urgent ? 'text-red-500' : 'text-amber-500'}`}>
                Order by {card.order_by_time}
              </div>
              <div className={`text-xl font-bold tabular-nums ${cutdown.urgent ? 'text-red-700' : 'text-amber-700'}`}>
                {cutdown.hours}h {cutdown.minutes}m
              </div>
            </div>
          )}
        </div>

        {/* Stats row */}
        <div className="flex items-center gap-3 mb-3">
          <div className={`flex items-center gap-1.5 text-sm font-semibold ${card.items_needing_reorder > 0 ? 'text-red-600' : 'text-green-600'}`}>
            <AlertTriangle size={13} />
            {card.items_needing_reorder > 0 ? `${card.items_needing_reorder} need reorder` : 'Stock OK'}
          </div>
          <span className="text-xs text-gray-300">|</span>
          <span className="text-xs text-gray-500">{card.total_items} items</span>
          <span className="text-xs text-gray-300">|</span>
          <span className="text-sm font-semibold text-gray-700">${card.estimated_total.toFixed(2)}</span>
        </div>

        {/* Min order progress */}
        {card.min_order_amount > 0 && (
          <div className="mb-3">
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-gray-500">Estimated total</span>
              <span className={`font-medium ${card.min_order_met ? 'text-green-600' : 'text-amber-600'}`}>
                {card.min_order_met ? 'Min met' : `$${(card.min_order_amount - card.estimated_total).toFixed(0)} below min`}
              </span>
            </div>
            <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
              <div className={`h-full rounded-full transition-all duration-500 ${card.min_order_met ? 'bg-green-500' : 'bg-gradient-to-r from-amber-400 to-amber-500'}`}
                style={{ width: `${pct}%` }} />
            </div>
            <div className="flex justify-between text-[10px] text-gray-400 mt-0.5">
              <span>$0</span>
              <span>Min: ${card.min_order_amount.toFixed(0)}</span>
            </div>
          </div>
        )}

        {/* Items preview (collapsed) */}
        {card.suggestions.length > 0 && (
          <div className="mb-3">
            <button onClick={() => setExpanded(!expanded)} className="flex items-center gap-1 text-[11px] text-gray-500 hover:text-gray-700 mb-1.5">
              {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              <span className="font-medium">{card.suggestions.length} suggested items</span>
            </button>
            {!expanded ? (
              <div className="flex flex-wrap gap-1">
                {card.suggestions.slice(0, 4).map(s => (
                  <span key={s.kitchen_item_id} className="inline-flex items-center gap-1 text-[10px] px-2 py-1 bg-gray-50 border rounded-lg text-gray-600">
                    <span className={`w-1.5 h-1.5 rounded-full ${s.needs_reorder ? 'bg-red-400' : 'bg-green-400'}`} />
                    {s.name} <strong className="text-gray-800">{s.suggested_qty}</strong> {s.unit}
                  </span>
                ))}
                {card.suggestions.length > 4 && (
                  <span className="text-[10px] px-2 py-1 text-gray-400">+{card.suggestions.length - 4} more</span>
                )}
              </div>
            ) : (
              <div className="border rounded-xl overflow-hidden">
                <div className="grid grid-cols-12 gap-1 px-3 py-1.5 bg-gray-50 text-[10px] font-semibold text-gray-400 uppercase">
                  <div className="col-span-4">Item</div>
                  <div className="col-span-2 text-center">Stock</div>
                  <div className="col-span-2 text-center">Need</div>
                  <div className="col-span-2 text-center">Price</div>
                  <div className="col-span-2 text-right">Total</div>
                </div>
                {card.suggestions.map(s => (
                  <div key={s.kitchen_item_id} className="grid grid-cols-12 gap-1 px-3 py-1.5 text-xs border-t hover:bg-gray-50/50">
                    <div className="col-span-4 flex items-center gap-1.5 truncate">
                      <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${s.needs_reorder ? 'bg-red-400' : 'bg-green-400'}`} />
                      <span className="font-medium text-gray-700 truncate">{s.name}</span>
                    </div>
                    <div className={`col-span-2 text-center ${s.needs_reorder ? 'text-red-600 font-medium' : 'text-gray-500'}`}>
                      {s.current_stock} {s.unit}
                    </div>
                    <div className="col-span-2 text-center font-semibold text-gray-800">{s.suggested_qty}</div>
                    <div className="col-span-2 text-center text-gray-500">${(s.unit_price||0).toFixed(2)}</div>
                    <div className="col-span-2 text-right font-medium text-gray-700">${s.line_total.toFixed(2)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Action */}
        <button onClick={() => onBuildOrder(card)}
          className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all active:scale-[0.98] ${
            urgent
              ? 'bg-gradient-to-r from-red-600 to-rose-600 text-white hover:from-red-700 hover:to-rose-700 shadow-sm'
              : 'bg-gradient-to-r from-primary-600 to-primary-700 text-white hover:from-primary-700 hover:to-primary-800 shadow-sm'
          }`}>
          <ShoppingCart size={15} />
          Build Order
        </button>
      </div>
    </div>
  );
}

// ━━━━━━━━━━━━━━━ BUILD ORDER MODAL ━━━━━━━━━━━━━━━

function BuildOrderModal({ supplierCard, suppliers, onClose, onCreated }) {
  const [supplierId, setSupplierId] = useState(supplierCard?.supplier_id || '');
  const [items, setItems] = useState(
    (supplierCard?.suggestions || []).map(s => ({
      kitchen_item_id: s.kitchen_item_id, name: s.name, unit: s.unit,
      quantity: s.suggested_qty, unit_price: s.unit_price, notes: '',
      current_stock: s.current_stock, demand: s.demand_for_period,
    }))
  );
  const [deliveryDate, setDeliveryDate] = useState(supplierCard?.next_delivery || '');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  // Load suggestions when supplier changes (for manual creation)
  const loadSuggestions = async (sid) => {
    if (!sid) return;
    setLoadingSuggestions(true);
    try {
      const res = await purchasingAPI.getSupplierSchedule(sid);
      if (res.data.suggestions) {
        setItems(res.data.suggestions.filter(s => s.suggested_qty > 0).map(s => ({
          kitchen_item_id: s.kitchen_item_id, name: s.name, unit: s.unit,
          quantity: s.suggested_qty, unit_price: s.unit_price, notes: '',
          current_stock: s.current_stock, demand: s.demand_for_period,
        })));
      }
      if (res.data.windows?.[0]) setDeliveryDate(res.data.windows[0].deliveryDate);
    } catch { /* ignore */ }
    setLoadingSuggestions(false);
  };

  const total = items.reduce((s, i) => s + (i.quantity || 0) * (i.unit_price || 0), 0);

  const handleSave = async () => {
    if (!supplierId) return toast.error('Select a supplier');
    if (items.filter(i => i.quantity > 0).length === 0) return toast.error('Add at least one item');
    setSaving(true);
    try {
      await purchasingAPI.buildOrder({
        supplier_id: parseInt(supplierId),
        delivery_date: deliveryDate || null,
        notes: notes || null,
        items: items.filter(i => i.quantity > 0).map(i => ({
          kitchen_item_id: i.kitchen_item_id,
          quantity: parseFloat(i.quantity),
          unit_price: parseFloat(i.unit_price) || 0,
          notes: i.notes || null,
        })),
      });
      onCreated();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to create order');
    }
    setSaving(false);
  };

  return (
    <Modal isOpen={true} title={`Build Order${supplierCard ? ` — ${supplierCard.supplier_name}` : ''}`} onClose={onClose} size="lg">
      <div className="space-y-4 max-h-[70vh] overflow-y-auto px-1">
        {/* Supplier select (if manual) */}
        {!supplierCard && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-gray-600">Supplier *</label>
              <select className="w-full border rounded-lg px-3 py-2 text-sm mt-0.5"
                value={supplierId} onChange={e => { setSupplierId(e.target.value); loadSuggestions(e.target.value); }}>
                <option value="">Select supplier...</option>
                {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600">Delivery Date</label>
              <input type="date" className="w-full border rounded-lg px-3 py-2 text-sm mt-0.5"
                value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)} />
            </div>
          </div>
        )}

        {supplierCard && (
          <div className="flex items-center justify-between bg-gray-50 rounded-lg p-3">
            <div>
              <span className="text-sm font-semibold">{supplierCard.supplier_name}</span>
              <span className="text-xs text-gray-500 ml-2">Delivers {deliveryDate || 'TBC'}</span>
              {supplierCard.coverage_until && <span className="text-xs text-gray-400 ml-2">· Covers until {supplierCard.coverage_until}</span>}
            </div>
          </div>
        )}

        {loadingSuggestions && <div className="text-center py-4"><Loader2 size={20} className="animate-spin mx-auto text-gray-400" /></div>}

        {/* Items table */}
        {items.length > 0 && (
          <div>
            <div className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">Order Items</div>
            <div className="divide-y border rounded-lg overflow-hidden">
              {/* Header */}
              <div className="grid grid-cols-12 gap-2 px-3 py-2 bg-gray-50 text-[10px] font-semibold text-gray-500 uppercase">
                <div className="col-span-4">Item</div>
                <div className="col-span-1 text-right">Stock</div>
                <div className="col-span-2 text-center">Qty</div>
                <div className="col-span-2 text-center">Price</div>
                <div className="col-span-2 text-right">Total</div>
                <div className="col-span-1"></div>
              </div>
              {items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 px-3 py-2 items-center text-sm hover:bg-gray-50">
                  <div className="col-span-4">
                    <div className="font-medium text-gray-900 truncate">{item.name}</div>
                    <div className="text-[10px] text-gray-400">{item.unit}</div>
                  </div>
                  <div className="col-span-1 text-right text-xs text-gray-500">{(item.current_stock || 0).toFixed(0)}</div>
                  <div className="col-span-2">
                    <input type="number" step="0.5" min="0"
                      className="w-full text-center text-sm border rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-primary-500/30"
                      value={item.quantity} onChange={e => {
                        const newItems = [...items];
                        newItems[idx] = { ...item, quantity: e.target.value };
                        setItems(newItems);
                      }} />
                  </div>
                  <div className="col-span-2">
                    <input type="number" step="0.01" min="0"
                      className="w-full text-center text-sm border rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-primary-500/30"
                      value={item.unit_price} onChange={e => {
                        const newItems = [...items];
                        newItems[idx] = { ...item, unit_price: e.target.value };
                        setItems(newItems);
                      }} />
                  </div>
                  <div className="col-span-2 text-right font-medium tabular-nums">
                    ${((item.quantity || 0) * (item.unit_price || 0)).toFixed(2)}
                  </div>
                  <div className="col-span-1 text-right">
                    <button className="p-1 text-gray-300 hover:text-red-500" onClick={() => setItems(items.filter((_, i) => i !== idx))}>
                      <X size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Total */}
        <div className="flex justify-between items-center pt-2 px-1">
          <div>
            <textarea rows={2} placeholder="Order notes..." className="w-64 text-sm border rounded-lg px-3 py-2 resize-none"
              value={notes} onChange={e => setNotes(e.target.value)} />
          </div>
          <div className="text-right">
            <div className="text-xs text-gray-500">Estimated Total</div>
            <div className="text-2xl font-bold text-gray-900">${total.toFixed(2)}</div>
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-2 mt-4 pt-3 border-t">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSave} disabled={saving}>
          {saving ? 'Creating...' : 'Create Draft Order'}
        </Button>
      </div>
    </Modal>
  );
}

// ━━━━━━━━━━━━━━━ SEND ORDER MODAL ━━━━━━━━━━━━━━━

function SendOrderModal({ po, onClose, onSent }) {
  const [method, setMethod] = useState('email');
  const [preview, setPreview] = useState(null);
  const [plainText, setPlainText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    purchasingAPI.getOrderPreview(po.id).then(r => setPreview(r.data)).catch(() => {});
    purchasingAPI.getPlainText(po.id).then(r => setPlainText(r.data.text)).catch(() => {});
  }, [po.id]);

  const handleSend = async () => {
    setSending(true);
    try {
      await purchasingAPI.sendOrder(po.id, { method });
      toast.success(`Order ${method === 'email' ? 'sent via email' : 'marked as ' + method}`);
      onSent();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Send failed');
    }
    setSending(false);
  };

  const methods = [
    { id: 'email', label: 'Email', icon: Send, desc: 'Send to supplier email' },
    { id: 'phone', label: 'Phone', icon: Phone, desc: 'Mark as called in' },
    { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle, desc: 'Copy for WhatsApp' },
    { id: 'manual', label: 'Manual', icon: FileText, desc: 'Mark as sent manually' },
  ];

  return (
    <Modal isOpen={true} title={`Send Order — ${po.po_number}`} onClose={onClose} size="lg">
      <div className="space-y-4">
        {/* Method selector */}
        <div className="grid grid-cols-4 gap-2">
          {methods.map(m => (
            <button key={m.id}
              onClick={() => setMethod(m.id)}
              className={`p-3 border rounded-lg text-center transition-all ${
                method === m.id ? 'border-primary-500 bg-primary-50 ring-1 ring-primary-300' : 'hover:bg-gray-50'
              }`}>
              <m.icon size={18} className="mx-auto mb-1" />
              <div className="text-xs font-semibold">{m.label}</div>
              <div className="text-[10px] text-gray-500">{m.desc}</div>
            </button>
          ))}
        </div>

        {/* Email preview */}
        {method === 'email' && preview && (
          <div className="border rounded-lg overflow-hidden">
            <div className="bg-gray-50 px-4 py-2 text-xs text-gray-600">
              <div><strong>To:</strong> {preview.to || 'No email configured'}</div>
              <div><strong>Subject:</strong> {preview.subject}</div>
            </div>
            <div className="p-4 max-h-64 overflow-y-auto" dangerouslySetInnerHTML={{ __html: preview.html }} />
          </div>
        )}

        {/* WhatsApp / clipboard */}
        {method === 'whatsapp' && (
          <div className="space-y-2">
            <pre className="bg-gray-50 border rounded-lg p-4 text-xs whitespace-pre-wrap max-h-48 overflow-y-auto">{plainText}</pre>
            <Button size="sm" variant="secondary" onClick={() => { navigator.clipboard.writeText(plainText); toast.success('Copied to clipboard'); }}>
              <Copy size={14} className="mr-1" /> Copy to Clipboard
            </Button>
          </div>
        )}

        {/* Phone */}
        {method === 'phone' && (
          <div className="text-center py-6">
            <Phone size={32} className="mx-auto mb-2 text-gray-400" />
            <p className="text-lg font-semibold">{po.supplier_phone || 'No phone number'}</p>
            <p className="text-sm text-gray-500 mt-1">Call the supplier and mark this order as sent</p>
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2 mt-4 pt-3 border-t">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSend} disabled={sending}>
          {sending ? 'Sending...' : method === 'email' ? 'Send Email' : `Mark as ${method}`}
        </Button>
      </div>
    </Modal>
  );
}

// ━━━━━━━━━━━━━━━ RECEIVE ORDER MODAL ━━━━━━━━━━━━━━━

function ReceiveOrderModal({ po, onClose, onReceived }) {
  const [poDetail, setPODetail] = useState(null);
  const [receiveItems, setReceiveItems] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    purchaseOrdersAPI.getById(po.id).then(r => {
      setPODetail(r.data);
      setReceiveItems((r.data.items || []).map(item => ({
        po_item_id: item.id,
        name: item.stock_name || item.name,
        unit: item.unit,
        ordered: item.quantity_ordered,
        quantity_received: item.quantity_ordered, // default to full qty
        actual_unit_price: item.unit_price,
        substitution_notes: '',
      })));
    }).catch(() => toast.error('Failed to load PO'));
  }, [po.id]);

  const handleReceive = async () => {
    setSaving(true);
    try {
      await purchasingAPI.receive(po.id, {
        items: receiveItems.map(i => ({
          po_item_id: i.po_item_id,
          quantity_received: parseFloat(i.quantity_received) || 0,
          actual_unit_price: parseFloat(i.actual_unit_price),
          substitution_notes: i.substitution_notes || null,
        }))
      });
      toast.success('Stock received and inventory updated');
      onReceived();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Receive failed');
    }
    setSaving(false);
  };

  if (!poDetail) return <Modal isOpen={true} title="Receive Stock" onClose={onClose}><div className="p-4"><Loader2 className="animate-spin mx-auto" /></div></Modal>;

  const totalVariance = receiveItems.reduce((sum, item) => {
    return sum + ((parseFloat(item.actual_unit_price) || 0) - (item.ordered_price || 0)) * (parseFloat(item.quantity_received) || 0);
  }, 0);

  return (
    <Modal isOpen={true} title={`Receive — ${po.po_number}`} onClose={onClose} size="lg">
      <div className="space-y-3 max-h-[60vh] overflow-y-auto">
        <div className="text-xs text-gray-500">Supplier: <strong>{poDetail.supplier_name}</strong></div>

        <div className="divide-y border rounded-lg">
          <div className="grid grid-cols-12 gap-2 px-3 py-2 bg-gray-50 text-[10px] font-semibold text-gray-500 uppercase">
            <div className="col-span-3">Item</div>
            <div className="col-span-2 text-center">Ordered</div>
            <div className="col-span-2 text-center">Received</div>
            <div className="col-span-1 text-center">Short</div>
            <div className="col-span-2 text-center">Actual Price</div>
            <div className="col-span-2">Sub Notes</div>
          </div>
          {receiveItems.map((item, idx) => {
            const short = Math.max(0, item.ordered - (parseFloat(item.quantity_received) || 0));
            return (
              <div key={idx} className="grid grid-cols-12 gap-2 px-3 py-2 items-center text-sm">
                <div className="col-span-3 truncate font-medium">{item.name}</div>
                <div className="col-span-2 text-center text-gray-500">{item.ordered} {item.unit}</div>
                <div className="col-span-2">
                  <input type="number" step="0.5" min="0"
                    className="w-full text-center text-sm border rounded px-2 py-1 focus:ring-2 focus:ring-primary-500/30"
                    value={item.quantity_received} onChange={e => {
                      const updated = [...receiveItems];
                      updated[idx] = { ...item, quantity_received: e.target.value };
                      setReceiveItems(updated);
                    }} />
                </div>
                <div className={`col-span-1 text-center text-xs font-medium ${short > 0 ? 'text-red-600' : 'text-green-600'}`}>
                  {short > 0 ? `-${short}` : '0'}
                </div>
                <div className="col-span-2">
                  <input type="number" step="0.01" min="0"
                    className={`w-full text-center text-sm border rounded px-2 py-1 focus:ring-2 focus:ring-primary-500/30 ${
                      parseFloat(item.actual_unit_price) !== item.ordered_price ? 'border-amber-300 bg-amber-50' : ''
                    }`}
                    value={item.actual_unit_price} onChange={e => {
                      const updated = [...receiveItems];
                      updated[idx] = { ...item, actual_unit_price: e.target.value };
                      setReceiveItems(updated);
                    }} />
                </div>
                <div className="col-span-2">
                  <input placeholder="Notes" className="w-full text-xs border rounded px-2 py-1"
                    value={item.substitution_notes} onChange={e => {
                      const updated = [...receiveItems];
                      updated[idx] = { ...item, substitution_notes: e.target.value };
                      setReceiveItems(updated);
                    }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex justify-between items-center mt-4 pt-3 border-t">
        <div className="text-sm text-gray-500">
          {receiveItems.filter(i => parseFloat(i.quantity_received) < i.ordered).length > 0 && (
            <span className="text-amber-600 font-medium">Partial receipt — some items short</span>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={handleReceive} disabled={saving}>
            {saving ? 'Processing...' : 'Confirm Receipt'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ━━━━━━━━━━━━━━━ ORDERS LIST ━━━━━━━━━━━━━━━

function OrdersList({ orders, onSend, onReceive, onRefresh }) {
  const [filter, setFilter] = useState('');
  const filtered = filter ? orders.filter(o => o.status === filter) : orders;

  const statuses = ['draft', 'review', 'sent', 'partially_received', 'received', 'reconciled'];
  const statusCounts = {};
  orders.forEach(o => { statusCounts[o.status] = (statusCounts[o.status] || 0) + 1; });

  return (
    <div className="space-y-4">
      {/* Status pills */}
      <div className="flex gap-1.5 flex-wrap">
        <button onClick={() => setFilter('')}
          className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors ${!filter ? 'bg-primary-100 text-primary-700' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
          All ({orders.length})
        </button>
        {statuses.map(s => statusCounts[s] > 0 && (
          <button key={s} onClick={() => setFilter(filter === s ? '' : s)}
            className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors ${filter === s ? 'bg-primary-100 text-primary-700' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
            {s.replace('_', ' ')} ({statusCounts[s]})
          </button>
        ))}
      </div>

      {/* Orders table */}
      <div className="divide-y border rounded-lg bg-white">
        {filtered.length === 0 ? (
          <div className="text-center py-8 text-gray-400 text-sm">No orders found</div>
        ) : filtered.map(order => (
          <div key={order.id} className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm">{order.po_number}</span>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[order.status] || 'bg-gray-100'}`}>
                  {order.status?.replace('_', ' ')}
                </span>
                {order.auto_generated === 1 && <span className="text-[10px] text-amber-600">auto</span>}
              </div>
              <div className="text-xs text-gray-500 mt-0.5">
                {order.supplier_name} · {order.item_count} items · ${(order.total_amount || 0).toFixed(2)}
                {order.delivery_date && ` · Delivery: ${order.delivery_date}`}
              </div>
            </div>
            <div className="flex gap-1.5">
              {(order.status === 'draft' || order.status === 'review') && (
                <Button size="sm" variant="ghost" onClick={() => onSend(order)}><Send size={13} className="mr-1" /> Send</Button>
              )}
              {order.status === 'sent' && (
                <Button size="sm" variant="ghost" onClick={() => onReceive(order)}><Package size={13} className="mr-1" /> Receive</Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ━━━━━━━━━━━━━━━ SUPPLIERS LIST ━━━━━━━━━━━━━━━

function SuppliersList({ suppliers, onRefresh }) {
  const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const [expanded, setExpanded] = useState(null);
  const [items, setItems] = useState([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [saving, setSaving] = useState(false);

  const toggleExpand = async (sup) => {
    if (expanded === sup.id) { setExpanded(null); return; }
    setExpanded(sup.id);
    setEditing(null);
    setLoadingItems(true);
    try {
      const res = await purchasingAPI.getSupplierItems(sup.id);
      setItems(Array.isArray(res.data) ? res.data : []);
    } catch { setItems([]); }
    setLoadingItems(false);
  };

  const startEdit = (sup) => {
    setEditing(sup.id);
    const days = sup.delivery_days ? JSON.parse(sup.delivery_days) : [];
    setEditForm({
      name: sup.name || '', contact_person: sup.contact_person || '',
      email: sup.email || '', order_email: sup.order_email || '',
      phone: sup.phone || '', payment_terms: sup.payment_terms || '',
      cutoff_time: sup.cutoff_time || '', preferred_order_method: sup.preferred_order_method || 'email',
      min_order_amount: sup.min_order_amount || 0, delivery_days: days,
      lead_time_days: sup.lead_time_days || 1,
    });
  };

  const toggleDay = (d) => {
    setEditForm(f => ({
      ...f, delivery_days: f.delivery_days.includes(d) ? f.delivery_days.filter(x => x !== d) : [...f.delivery_days, d],
    }));
  };

  const saveSupplier = async (id) => {
    setSaving(true);
    try {
      await suppliersAPI.update(id, { ...editForm, delivery_days: JSON.stringify(editForm.delivery_days) });
      toast.success('Supplier updated');
      setEditing(null);
      onRefresh();
    } catch (err) { toast.error(err.response?.data?.error || 'Save failed'); }
    setSaving(false);
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
      {suppliers.map(sup => {
        const days = sup.delivery_days ? JSON.parse(sup.delivery_days) : [];
        const isExpanded = expanded === sup.id;
        const isEditing = editing === sup.id;

        return (
          <div key={sup.id} className={`bg-white border rounded-xl transition-shadow ${isExpanded ? 'col-span-1 md:col-span-2 lg:col-span-3 shadow-medium' : 'hover:shadow-medium'}`}>
            {/* Card header — always visible */}
            <div className="p-4 cursor-pointer" onClick={() => !isEditing && toggleExpand(sup)}>
              <div className="flex items-start justify-between mb-2">
                <div>
                  <h4 className="font-semibold text-gray-900">{sup.name}</h4>
                  {sup.contact_person && <p className="text-xs text-gray-500">{sup.contact_person}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] px-2 py-0.5 rounded-full ${sup.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                    {sup.is_active ? 'Active' : 'Inactive'}
                  </span>
                  {isExpanded ? <ChevronUp size={14} className="text-gray-400" /> : <ChevronDown size={14} className="text-gray-400" />}
                </div>
              </div>

              {days.length > 0 && (
                <div className="flex gap-1 mb-2">
                  {[1,2,3,4,5,6,0].map(d => (
                    <span key={d} className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-semibold ${
                      days.includes(d) ? 'bg-primary-100 text-primary-700' : 'bg-gray-50 text-gray-300'
                    }`}>{DAY_NAMES[d]?.[0]}</span>
                  ))}
                </div>
              )}

              <div className="space-y-1 text-xs text-gray-500">
                {sup.cutoff_time && <div>Cutoff: {sup.cutoff_time}</div>}
                {sup.preferred_order_method && <div>Order via: {sup.preferred_order_method}</div>}
                {sup.payment_terms && <div>Terms: {sup.payment_terms}</div>}
                {sup.email && <div className="truncate">{sup.order_email || sup.email}</div>}
                {sup.phone && <div>{sup.phone}</div>}
              </div>
            </div>

            {/* Expanded panel */}
            {isExpanded && (
              <div className="border-t px-4 pb-4 pt-3 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                    {isEditing ? 'Edit Supplier' : 'Linked Items'}
                  </span>
                  {!isEditing && (
                    <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); startEdit(sup); }}>
                      <Edit2 size={13} className="mr-1" /> Edit
                    </Button>
                  )}
                </div>

                {/* Edit form */}
                {isEditing && (
                  <div className="space-y-3" onClick={e => e.stopPropagation()}>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      <div>
                        <label className="text-[10px] font-medium text-gray-500 uppercase">Name</label>
                        <input className="w-full border rounded-lg px-3 py-2 text-sm" value={editForm.name}
                          onChange={e => setEditForm({...editForm, name: e.target.value})} />
                      </div>
                      <div>
                        <label className="text-[10px] font-medium text-gray-500 uppercase">Contact Person</label>
                        <input className="w-full border rounded-lg px-3 py-2 text-sm" value={editForm.contact_person}
                          onChange={e => setEditForm({...editForm, contact_person: e.target.value})} />
                      </div>
                      <div>
                        <label className="text-[10px] font-medium text-gray-500 uppercase">Email</label>
                        <input className="w-full border rounded-lg px-3 py-2 text-sm" value={editForm.email}
                          onChange={e => setEditForm({...editForm, email: e.target.value})} />
                      </div>
                      <div>
                        <label className="text-[10px] font-medium text-gray-500 uppercase">Order Email</label>
                        <input className="w-full border rounded-lg px-3 py-2 text-sm" value={editForm.order_email}
                          onChange={e => setEditForm({...editForm, order_email: e.target.value})} placeholder="If different" />
                      </div>
                      <div>
                        <label className="text-[10px] font-medium text-gray-500 uppercase">Phone</label>
                        <input className="w-full border rounded-lg px-3 py-2 text-sm" value={editForm.phone}
                          onChange={e => setEditForm({...editForm, phone: e.target.value})} />
                      </div>
                      <div>
                        <label className="text-[10px] font-medium text-gray-500 uppercase">Order Method</label>
                        <select className="w-full border rounded-lg px-3 py-2 text-sm" value={editForm.preferred_order_method}
                          onChange={e => setEditForm({...editForm, preferred_order_method: e.target.value})}>
                          <option value="email">Email</option>
                          <option value="phone">Phone</option>
                          <option value="whatsapp">WhatsApp</option>
                          <option value="portal">Portal</option>
                          <option value="manual">Manual</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-medium text-gray-500 uppercase">Cutoff Time</label>
                        <input type="time" className="w-full border rounded-lg px-3 py-2 text-sm" value={editForm.cutoff_time}
                          onChange={e => setEditForm({...editForm, cutoff_time: e.target.value})} />
                      </div>
                      <div>
                        <label className="text-[10px] font-medium text-gray-500 uppercase">Payment Terms</label>
                        <input className="w-full border rounded-lg px-3 py-2 text-sm" value={editForm.payment_terms}
                          onChange={e => setEditForm({...editForm, payment_terms: e.target.value})} placeholder="e.g. net30" />
                      </div>
                      <div>
                        <label className="text-[10px] font-medium text-gray-500 uppercase">Min Order ($)</label>
                        <input type="number" step="0.01" className="w-full border rounded-lg px-3 py-2 text-sm" value={editForm.min_order_amount}
                          onChange={e => setEditForm({...editForm, min_order_amount: e.target.value})} />
                      </div>
                      <div>
                        <label className="text-[10px] font-medium text-gray-500 uppercase">Lead Time (days)</label>
                        <input type="number" min="0" className="w-full border rounded-lg px-3 py-2 text-sm" value={editForm.lead_time_days}
                          onChange={e => setEditForm({...editForm, lead_time_days: parseInt(e.target.value) || 0})} />
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-medium text-gray-500 uppercase mb-1 block">Delivery Days</label>
                      <div className="flex gap-1.5">
                        {[1,2,3,4,5,6,0].map(d => (
                          <button key={d} type="button" onClick={() => toggleDay(d)}
                            className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold transition-colors ${
                              editForm.delivery_days.includes(d) ? 'bg-primary-600 text-white' : 'bg-gray-100 text-gray-400 hover:bg-gray-200'
                            }`}>{DAY_NAMES[d]?.[0]}</button>
                        ))}
                      </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                      <Button size="sm" onClick={() => saveSupplier(sup.id)} disabled={saving}>
                        <Save size={13} className="mr-1" /> {saving ? 'Saving...' : 'Save'}
                      </Button>
                    </div>
                  </div>
                )}

                {/* Items list */}
                {!isEditing && (
                  <>
                    {loadingItems ? (
                      <div className="text-center py-4"><Loader2 size={18} className="animate-spin mx-auto text-gray-400" /></div>
                    ) : items.length === 0 ? (
                      <div className="text-center py-6 text-gray-400">
                        <Box size={28} className="mx-auto mb-2 opacity-40" />
                        <p className="text-xs font-medium">No items linked to this supplier</p>
                        <p className="text-[10px] mt-0.5">Assign items in Kitchen Items manager with this supplier</p>
                      </div>
                    ) : (
                      <div className="border rounded-lg divide-y overflow-hidden">
                        <div className="grid grid-cols-12 gap-2 px-3 py-2 bg-gray-50 text-[10px] font-semibold text-gray-500 uppercase">
                          <div className="col-span-4">Item</div>
                          <div className="col-span-2 text-center">On Hand</div>
                          <div className="col-span-2 text-center">Min Level</div>
                          <div className="col-span-2 text-center">Cost</div>
                          <div className="col-span-2 text-center">Status</div>
                        </div>
                        {items.map(item => {
                          const low = item.quantity_on_hand <= (item.min_threshold || 0);
                          return (
                            <div key={item.id} className="grid grid-cols-12 gap-2 px-3 py-2 items-center text-sm">
                              <div className="col-span-4">
                                <div className="font-medium text-gray-900 truncate">{item.name}</div>
                                <div className="text-[10px] text-gray-400">{item.unit} · {item.category || 'Uncategorized'}</div>
                              </div>
                              <div className={`col-span-2 text-center font-medium ${low ? 'text-red-600' : 'text-gray-700'}`}>
                                {(item.quantity_on_hand || 0).toFixed(1)}
                              </div>
                              <div className="col-span-2 text-center text-gray-500">{item.min_threshold || '—'}</div>
                              <div className="col-span-2 text-center text-gray-700">${(item.cost_per_unit || 0).toFixed(2)}</div>
                              <div className="col-span-2 text-center">
                                <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                                  low ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'
                                }`}>{low ? 'Low' : 'OK'}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
