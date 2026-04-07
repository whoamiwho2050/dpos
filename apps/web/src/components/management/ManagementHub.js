import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Package, ShoppingCart, ChefHat, Trash2, AlertTriangle, TrendingDown,
  ArrowRight, Plus, DollarSign, Clock, BarChart3, Box
} from 'lucide-react';
import { kitchenItemsAPI, purchaseOrdersAPI } from '../../api';
import api from '../../api';
import Card from '../ui/Card';
import Button from '../ui/Button';
import { toast } from 'react-hot-toast';

export default function ManagementHub() {
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    setLoading(true);
    try {
      const [itemsRes, posRes] = await Promise.all([
        kitchenItemsAPI.getAll({ is_active: 'true' }),
        purchaseOrdersAPI.getAll({ status: 'draft' }).catch(() => ({ data: [] })),
      ]);

      const items = itemsRes.data;
      const purchased = items.filter(i => i.item_type === 'purchased');
      const produced = items.filter(i => i.item_type === 'produced');

      const lowStock = purchased.filter(i => i.min_threshold > 0 && (i.quantity_on_hand || 0) <= i.min_threshold);
      const lowPrep = produced.filter(i => i.par_level > 0 && (i.quantity_on_hand || 0) <= i.par_level);

      const totalValue = purchased.reduce((sum, i) => sum + (i.quantity_on_hand || 0) * (i.cost_per_unit || 0), 0);

      setStats({
        totalItems: items.length,
        rawMaterials: purchased.length,
        prepItems: produced.length,
        totalValue,
        lowStock: lowStock.length,
        lowPrep: lowPrep.length,
        openPOs: Array.isArray(posRes.data) ? posRes.data.length : 0,
        lowStockItems: lowStock.slice(0, 5),
        lowPrepItems: lowPrep.slice(0, 5),
      });
    } catch (err) {
      toast.error('Failed to load dashboard');
    }
    setLoading(false);
  };

  if (loading) {
    return (
      <div className="p-6 space-y-6">
        <h1 className="text-2xl font-bold text-gray-900">Management</h1>
        <div className="grid grid-cols-4 gap-4">
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="h-28 bg-gray-100 rounded-2xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const kpis = [
    {
      label: 'Inventory Value',
      value: `$${(stats?.totalValue || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`,
      sub: `${stats?.rawMaterials || 0} raw · ${stats?.prepItems || 0} prep`,
      icon: DollarSign,
      color: 'from-emerald-500 to-green-600',
      iconBg: 'bg-emerald-100 text-emerald-600',
    },
    {
      label: 'Low Stock Items',
      value: stats?.lowStock || 0,
      sub: 'Below min threshold',
      icon: AlertTriangle,
      color: stats?.lowStock > 0 ? 'from-amber-500 to-orange-600' : 'from-gray-400 to-gray-500',
      iconBg: stats?.lowStock > 0 ? 'bg-amber-100 text-amber-600' : 'bg-gray-100 text-gray-500',
      alert: stats?.lowStock > 0,
    },
    {
      label: 'Prep Below Par',
      value: stats?.lowPrep || 0,
      sub: 'Need prepping',
      icon: ChefHat,
      color: stats?.lowPrep > 0 ? 'from-red-500 to-rose-600' : 'from-gray-400 to-gray-500',
      iconBg: stats?.lowPrep > 0 ? 'bg-red-100 text-red-600' : 'bg-gray-100 text-gray-500',
      alert: stats?.lowPrep > 0,
    },
    {
      label: 'Open POs',
      value: stats?.openPOs || 0,
      sub: 'Draft orders',
      icon: ShoppingCart,
      color: 'from-blue-500 to-indigo-600',
      iconBg: 'bg-blue-100 text-blue-600',
    },
  ];

  const quickActions = [
    { label: 'New Inventory Item', icon: Plus, path: '/management/inventory', color: 'bg-primary-600 hover:bg-primary-700 text-white' },
    { label: 'Create PO', icon: ShoppingCart, path: '/management/purchasing', color: 'bg-white border hover:bg-gray-50 text-gray-700' },
    { label: 'Prep Board', icon: ChefHat, path: '/management/prep', color: 'bg-white border hover:bg-gray-50 text-gray-700' },
    { label: 'Log Waste', icon: Trash2, path: '/management/prep?tab=waste', color: 'bg-white border hover:bg-gray-50 text-gray-700' },
  ];

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Management</h1>
        <p className="text-sm text-gray-500 mt-0.5">Kitchen inventory, menu, purchasing, and prep at a glance</p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map(kpi => (
          <div key={kpi.label} className="relative bg-white rounded-2xl border shadow-soft p-4 overflow-hidden group hover:shadow-medium transition-shadow">
            {/* Gradient accent */}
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

      {/* Quick Actions */}
      <div className="flex gap-2 flex-wrap">
        {quickActions.map(action => (
          <button
            key={action.label}
            onClick={() => navigate(action.path)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all active:scale-95 ${action.color}`}>
            <action.icon size={16} />
            {action.label}
          </button>
        ))}
      </div>

      {/* Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Low Stock Alerts */}
        <Card>
          <div className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
                <AlertTriangle size={15} className="text-amber-500" />
                Low Stock Items
              </h3>
              <button onClick={() => navigate('/management/inventory?status=low')}
                className="text-xs text-primary-600 hover:text-primary-700 font-medium flex items-center gap-1">
                View all <ArrowRight size={12} />
              </button>
            </div>
            {(stats?.lowStockItems || []).length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-4">All stock levels are healthy</p>
            ) : (
              <div className="space-y-2">
                {stats.lowStockItems.map(item => (
                  <div key={item.id} className="flex items-center justify-between py-1.5">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-amber-400 ring-2 ring-amber-400/20" />
                      <span className="text-sm font-medium text-gray-700">{item.name}</span>
                    </div>
                    <span className="text-sm text-amber-600 font-semibold">
                      {(item.quantity_on_hand || 0).toFixed(0)} / {item.min_threshold} {item.unit}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* Prep Needs */}
        <Card>
          <div className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
                <ChefHat size={15} className="text-red-500" />
                Prep Below Par
              </h3>
              <button onClick={() => navigate('/management/prep')}
                className="text-xs text-primary-600 hover:text-primary-700 font-medium flex items-center gap-1">
                Prep Board <ArrowRight size={12} />
              </button>
            </div>
            {(stats?.lowPrepItems || []).length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-4">All prep levels are at or above par</p>
            ) : (
              <div className="space-y-2">
                {stats.lowPrepItems.map(item => (
                  <div key={item.id} className="flex items-center justify-between py-1.5">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-red-400 ring-2 ring-red-400/20" />
                      <span className="text-sm font-medium text-gray-700">{item.name}</span>
                    </div>
                    <span className="text-sm text-red-600 font-semibold">
                      {(item.quantity_on_hand || 0).toFixed(0)} / {item.par_level} {item.unit}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Navigation cards to sub-sections */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { title: 'Inventory', desc: `${stats?.totalItems || 0} items`, icon: Box, path: '/management/inventory', color: 'text-blue-600 bg-blue-50' },
          { title: 'Menu', desc: 'Items & categories', icon: Package, path: '/management/menu', color: 'text-green-600 bg-green-50' },
          { title: 'Purchasing', desc: `${stats?.openPOs || 0} open POs`, icon: ShoppingCart, path: '/management/purchasing', color: 'text-purple-600 bg-purple-50' },
          { title: 'Prep Board', desc: "Today's tasks", icon: ChefHat, path: '/management/prep', color: 'text-orange-600 bg-orange-50' },
        ].map(card => (
          <button key={card.title}
            onClick={() => navigate(card.path)}
            className="bg-white rounded-xl border p-4 text-left hover:shadow-medium transition-all group active:scale-[0.98]">
            <span className={`w-9 h-9 rounded-lg flex items-center justify-center ${card.color} mb-2`}>
              <card.icon size={18} />
            </span>
            <div className="font-semibold text-sm text-gray-900 group-hover:text-primary-700 transition-colors">{card.title}</div>
            <div className="text-xs text-gray-400 mt-0.5">{card.desc}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
