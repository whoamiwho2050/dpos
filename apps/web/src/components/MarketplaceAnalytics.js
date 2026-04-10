import { useState, useEffect } from 'react';
import {
  QrCode,
  DollarSign,
  Tag,
  Star,
  Users,
  TrendingUp,
  Clock,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { useMarketplace } from '../hooks/useMarketplace';

function formatCurrency(cents) {
  return `$${((cents || 0) / 100).toFixed(0)}`;
}

function formatRating(val) {
  return (val || 0).toFixed(1);
}

const STAT_CONFIG = [
  { label: 'Total Redemptions', key: 'total_redemptions', icon: QrCode, color: 'bg-teal-50 text-teal-700', iconColor: 'text-teal-600' },
  { label: 'Revenue from Deals', key: 'total_revenue', icon: DollarSign, color: 'bg-green-50 text-green-700', iconColor: 'text-green-600', format: 'currency' },
  { label: 'Active Offers', key: 'active_offers', icon: Tag, color: 'bg-purple-50 text-purple-700', iconColor: 'text-purple-600' },
  { label: 'Avg Rating', key: 'avg_rating', icon: Star, color: 'bg-amber-50 text-amber-700', iconColor: 'text-amber-600', format: 'rating' },
  { label: 'Unique Customers', key: 'unique_customers', icon: Users, color: 'bg-blue-50 text-blue-700', iconColor: 'text-blue-600' },
  { label: 'Avg Bill', key: 'avg_bill', icon: TrendingUp, color: 'bg-rose-50 text-rose-700', iconColor: 'text-rose-600', format: 'currency' },
];

function normalize(data) {
  if (!data) return {};
  return {
    total_redemptions: data.total_redemptions ?? data.totalRedemptions ?? 0,
    total_revenue: data.total_revenue ?? data.totalRevenue ?? 0,
    active_offers: data.active_offers ?? data.activeOffers ?? 0,
    avg_rating: data.avg_rating ?? data.avgRating ?? 0,
    unique_customers: data.unique_customers ?? data.uniqueCustomers ?? 0,
    avg_bill: data.avg_bill ?? data.avgBill ?? data.avg_bill_cents ?? data.avgBillCents ?? 0,
    daily_redemptions: data.daily_redemptions ?? data.dailyRedemptions ?? [],
    popular_items: data.popular_items ?? data.popularItems ?? [],
    peak_times: data.peak_times ?? data.peakTimes ?? [],
  };
}

function formatStatValue(raw, format) {
  if (format === 'currency') return formatCurrency(raw);
  if (format === 'rating') return formatRating(raw);
  return raw ?? 0;
}

export default function MarketplaceAnalytics() {
  const { api } = useMarketplace();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const { data: res } = await api.get('/api/vendor/analytics');
        setData(normalize(res));
      } catch (err) {
        setError(err?.response?.data?.error || 'Failed to load analytics');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [api]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-600 border-t-transparent" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2 text-center">
        <p className="text-sm font-medium text-red-600">{error}</p>
        <button
          onClick={() => setLoading(true)}
          className="mt-2 rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
        >
          Retry
        </button>
      </div>
    );
  }

  const chartData = data?.daily_redemptions?.length
    ? data.daily_redemptions
    : [];

  const popularItems = data?.popular_items ?? [];
  const peakTimes = data?.peak_times ?? [];
  const maxPeakCount = peakTimes[0]?.count || 1;

  function formatHour(hour) {
    if (hour == null) return '—';
    const h = parseInt(hour, 10);
    if (isNaN(h)) return String(hour);
    const suffix = h >= 12 ? 'pm' : 'am';
    const display = h % 12 === 0 ? 12 : h % 12;
    return `${display}:00 ${suffix}`;
  }

  return (
    <div className="space-y-8 p-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Marketplace Analytics</h1>
        <p className="mt-1 text-sm text-gray-500">Track your marketplace performance over the last 30 days</p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {STAT_CONFIG.map((stat) => (
          <div
            key={stat.key}
            className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm"
          >
            <div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-lg ${stat.color}`}>
              <stat.icon size={18} className={stat.iconColor} />
            </div>
            <div className="text-2xl font-bold text-gray-900">
              {formatStatValue(data?.[stat.key], stat.format)}
            </div>
            <div className="mt-0.5 text-xs text-gray-500">{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Daily Redemptions + Revenue Bar Chart */}
      <div className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Daily Redemptions &amp; Revenue</h2>
        {chartData.length === 0 ? (
          <p className="py-12 text-center text-sm text-gray-400">No daily data available yet</p>
        ) : (
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11 }}
                stroke="#9ca3af"
                tickFormatter={(v) => {
                  try {
                    return new Date(v).toLocaleDateString('en-AU', { month: 'short', day: 'numeric' });
                  } catch {
                    return v;
                  }
                }}
              />
              <YAxis yAxisId="left" tick={{ fontSize: 11 }} stroke="#9ca3af" />
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={{ fontSize: 11 }}
                stroke="#9ca3af"
                tickFormatter={(v) => `$${(v / 100).toFixed(0)}`}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: '8px',
                  border: '1px solid #e5e7eb',
                  boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
                  fontSize: '12px',
                }}
                formatter={(value, name) => {
                  if (name === 'revenue') return [`$${(value / 100).toFixed(2)}`, 'Revenue'];
                  return [value, 'Redemptions'];
                }}
              />
              <Bar yAxisId="left" dataKey="count" name="count" fill="#0f766e" radius={[4, 4, 0, 0]} />
              <Bar yAxisId="right" dataKey="revenue" name="revenue" fill="#6ee7b7" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Popular Items & Peak Times */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Popular Items */}
        <div className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-lg font-semibold text-gray-900">Popular Items</h2>
          {popularItems.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-400">No item data yet</p>
          ) : (
            <div className="space-y-3">
              {popularItems.slice(0, 5).map((item, i) => (
                <div key={i} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-600">
                      {i + 1}
                    </span>
                    <span className="text-sm font-medium text-gray-900">
                      {item.name || item.item_name || 'Unnamed item'}
                    </span>
                  </div>
                  <span className="text-sm text-gray-500">
                    {item.count || item.order_count || 0} orders
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Peak Times */}
        <div className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-gray-900">
            <Clock size={18} className="text-gray-400" />
            Peak Times
          </h2>
          {peakTimes.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-400">No peak time data yet</p>
          ) : (
            <div className="space-y-3">
              {peakTimes.map((slot, i) => {
                const count = slot.count || slot.redemptions || 0;
                const pct = Math.min((count / maxPeakCount) * 100, 100);
                return (
                  <div
                    key={i}
                    className="flex items-center justify-between rounded-lg bg-gray-50 px-4 py-2.5"
                  >
                    <div className="flex items-center gap-2 text-sm">
                      <Clock size={13} className="text-gray-400" />
                      <span className="font-medium text-gray-700">
                        {slot.time || formatHour(slot.hour)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-24 rounded-full bg-gray-200">
                        <div
                          className="h-full rounded-full bg-teal-600 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-6 text-right text-xs text-gray-500">{count}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
