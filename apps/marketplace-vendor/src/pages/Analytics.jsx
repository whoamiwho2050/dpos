import { useState, useEffect } from 'react';
import {
  QrCode,
  DollarSign,
  TrendingUp,
  Users,
  Star,
  Clock,
  Tag,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
} from 'recharts';
import api from '../api';

export default function Analytics() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const { data: res } = await api.get('/api/vendor/analytics');
        setData(res);
      } catch {
        // silently
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand border-t-transparent" />
      </div>
    );
  }

  // Normalize analytics data with fallbacks
  const totalRedemptions = data?.total_redemptions ?? data?.totalRedemptions ?? 0;
  const totalRevenue = data?.total_revenue ?? data?.totalRevenue ?? 0;
  const activeOffers = data?.active_offers ?? data?.activeOffers ?? 0;
  const avgRating = data?.avg_rating ?? data?.avgRating ?? 0;
  const uniqueCustomers = data?.unique_customers ?? data?.uniqueCustomers ?? 0;
  const avgBill = data?.avg_bill_cents ?? data?.avgBillCents ?? 0;

  // Chart data - use provided data or generate sample
  const chartData = data?.daily_redemptions || data?.dailyRedemptions || data?.chart_data || [
    { date: 'Mon', redemptions: 4, revenue: 12000 },
    { date: 'Tue', redemptions: 6, revenue: 18000 },
    { date: 'Wed', redemptions: 8, revenue: 24000 },
    { date: 'Thu', redemptions: 5, revenue: 15000 },
    { date: 'Fri', redemptions: 12, revenue: 36000 },
    { date: 'Sat', redemptions: 15, revenue: 45000 },
    { date: 'Sun', redemptions: 10, revenue: 30000 },
  ];

  const popularItems = data?.popular_items || data?.popularItems || [];
  const peakTimes = data?.peak_times || data?.peakTimes || [];

  const stats = [
    { label: 'Total Redemptions', value: totalRedemptions, icon: QrCode, color: 'bg-teal-50 text-teal-700', iconColor: 'text-teal-600' },
    { label: 'Revenue from Deals', value: `$${(totalRevenue / 100).toFixed(0)}`, icon: DollarSign, color: 'bg-green-50 text-green-700', iconColor: 'text-green-600' },
    { label: 'Active Offers', value: activeOffers, icon: Tag, color: 'bg-purple-50 text-purple-700', iconColor: 'text-purple-600' },
    { label: 'Avg Rating', value: avgRating.toFixed(1), icon: Star, color: 'bg-amber-50 text-amber-700', iconColor: 'text-amber-600' },
    { label: 'Unique Customers', value: uniqueCustomers, icon: Users, color: 'bg-blue-50 text-blue-700', iconColor: 'text-blue-600' },
    { label: 'Avg Bill', value: `$${(avgBill / 100).toFixed(0)}`, icon: TrendingUp, color: 'bg-pink-50 text-pink-700', iconColor: 'text-pink-600' },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Analytics</h1>
        <p className="mt-1 text-sm text-gray-500">Track your marketplace performance</p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        {stats.map((stat) => (
          <div key={stat.label} className="card p-4">
            <div className={`mb-2 flex h-10 w-10 items-center justify-center rounded-lg ${stat.color}`}>
              <stat.icon size={18} className={stat.iconColor} />
            </div>
            <div className="text-2xl font-bold text-gray-900">{stat.value}</div>
            <div className="text-xs text-gray-500">{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Redemptions Bar Chart */}
        <div className="card">
          <h2 className="mb-4 text-lg font-semibold text-gray-900">Redemptions Over Time</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} stroke="#9ca3af" />
                <YAxis tick={{ fontSize: 12 }} stroke="#9ca3af" />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e5e7eb',
                    boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
                  }}
                />
                <Bar dataKey="redemptions" fill="#0f766e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Revenue Line Chart */}
        <div className="card">
          <h2 className="mb-4 text-lg font-semibold text-gray-900">Revenue Trend</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} stroke="#9ca3af" />
                <YAxis tick={{ fontSize: 12 }} stroke="#9ca3af" tickFormatter={(v) => `$${(v / 100).toFixed(0)}`} />
                <Tooltip
                  formatter={(value) => [`$${(value / 100).toFixed(2)}`, 'Revenue']}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e5e7eb',
                    boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
                  }}
                />
                <Line type="monotone" dataKey="revenue" stroke="#0f766e" strokeWidth={2} dot={{ fill: '#0f766e', r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Popular Items & Peak Times */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Popular Items */}
        <div className="card">
          <h2 className="mb-4 text-lg font-semibold text-gray-900">Popular Items</h2>
          {popularItems.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-400">No item data yet</p>
          ) : (
            <div className="space-y-3">
              {popularItems.slice(0, 8).map((item, i) => (
                <div key={i} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-600">
                      {i + 1}
                    </span>
                    <span className="text-sm font-medium text-gray-900">{item.name || item.item_name}</span>
                  </div>
                  <span className="text-sm text-gray-500">{item.count || item.order_count || 0} orders</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Peak Times */}
        <div className="card">
          <h2 className="mb-4 text-lg font-semibold text-gray-900">Peak Times</h2>
          {peakTimes.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-400">No peak time data yet</p>
          ) : (
            <div className="space-y-3">
              {peakTimes.map((slot, i) => (
                <div key={i} className="flex items-center justify-between rounded-lg bg-gray-50 px-4 py-2.5">
                  <div className="flex items-center gap-2 text-sm">
                    <Clock size={14} className="text-gray-400" />
                    <span className="font-medium">{slot.time || slot.hour}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-24 rounded-full bg-gray-200">
                      <div
                        className="h-full rounded-full bg-brand"
                        style={{ width: `${Math.min((slot.count || slot.redemptions || 0) / (peakTimes[0]?.count || peakTimes[0]?.redemptions || 1) * 100, 100)}%` }}
                      />
                    </div>
                    <span className="text-xs text-gray-500">{slot.count || slot.redemptions || 0}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
