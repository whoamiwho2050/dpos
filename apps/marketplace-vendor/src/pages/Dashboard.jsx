import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  QrCode,
  DollarSign,
  Tag,
  Star,
  TrendingUp,
  ArrowRight,
  Clock,
  User,
} from 'lucide-react';
import api from '../api';

export default function Dashboard() {
  const [analytics, setAnalytics] = useState(null);
  const [redemptions, setRedemptions] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [analyticsRes, redemptionsRes] = await Promise.all([
          api.get('/api/vendor/analytics').catch(() => ({ data: {} })),
          api.get('/api/vendor/redemptions', { params: { limit: 5 } }).catch(() => ({ data: { redemptions: [] } })),
        ]);
        setAnalytics(analyticsRes.data);
        setRedemptions(
          Array.isArray(redemptionsRes.data)
            ? redemptionsRes.data.slice(0, 5)
            : (redemptionsRes.data?.redemptions || []).slice(0, 5)
        );
      } catch {
        // silently fail
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const stats = [
    {
      label: 'Total Redemptions',
      value: analytics?.total_redemptions ?? analytics?.totalRedemptions ?? 0,
      icon: QrCode,
      color: 'bg-teal-50 text-teal-700',
      iconColor: 'text-teal-600',
    },
    {
      label: 'Revenue from Deals',
      value: `$${((analytics?.total_revenue ?? analytics?.totalRevenue ?? 0) / 100).toFixed(0)}`,
      icon: DollarSign,
      color: 'bg-green-50 text-green-700',
      iconColor: 'text-green-600',
    },
    {
      label: 'Active Offers',
      value: analytics?.active_offers ?? analytics?.activeOffers ?? 0,
      icon: Tag,
      color: 'bg-purple-50 text-purple-700',
      iconColor: 'text-purple-600',
    },
    {
      label: 'Avg Rating',
      value: (analytics?.avg_rating ?? analytics?.avgRating ?? 0).toFixed(1),
      icon: Star,
      color: 'bg-amber-50 text-amber-700',
      iconColor: 'text-amber-600',
    },
  ];

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <p className="mt-1 text-sm text-gray-500">Overview of your venue's marketplace performance</p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="card flex items-center gap-4">
            <div className={`flex h-12 w-12 items-center justify-center rounded-xl ${stat.color}`}>
              <stat.icon size={22} className={stat.iconColor} />
            </div>
            <div>
              <div className="text-2xl font-bold text-gray-900">{stat.value}</div>
              <div className="text-sm text-gray-500">{stat.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Quick Actions + Recent Redemptions */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Quick Actions */}
        <div className="card">
          <h2 className="mb-4 text-lg font-semibold text-gray-900">Quick Actions</h2>
          <div className="space-y-2">
            <Link
              to="/redemptions"
              className="flex items-center justify-between rounded-lg border border-gray-100 p-3 transition hover:bg-gray-50"
            >
              <div className="flex items-center gap-3">
                <QrCode size={18} className="text-brand" />
                <span className="text-sm font-medium">Scan Redemption</span>
              </div>
              <ArrowRight size={16} className="text-gray-400" />
            </Link>
            <Link
              to="/offers"
              className="flex items-center justify-between rounded-lg border border-gray-100 p-3 transition hover:bg-gray-50"
            >
              <div className="flex items-center gap-3">
                <Tag size={18} className="text-purple-600" />
                <span className="text-sm font-medium">Create New Offer</span>
              </div>
              <ArrowRight size={16} className="text-gray-400" />
            </Link>
            <Link
              to="/orders"
              className="flex items-center justify-between rounded-lg border border-gray-100 p-3 transition hover:bg-gray-50"
            >
              <div className="flex items-center gap-3">
                <TrendingUp size={18} className="text-green-600" />
                <span className="text-sm font-medium">View Orders</span>
              </div>
              <ArrowRight size={16} className="text-gray-400" />
            </Link>
          </div>
        </div>

        {/* Recent Redemptions */}
        <div className="card lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-900">Recent Redemptions</h2>
            <Link to="/redemptions" className="text-sm font-medium text-brand hover:text-brand-dark">
              View all
            </Link>
          </div>
          {redemptions.length === 0 ? (
            <div className="py-8 text-center text-sm text-gray-400">
              No redemptions yet. Create an offer to get started.
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {redemptions.map((r, i) => (
                <div key={r.id || i} className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-50">
                      <User size={16} className="text-teal-600" />
                    </div>
                    <div>
                      <div className="text-sm font-medium text-gray-900">
                        {r.consumer_name || r.consumerName || 'Customer'}
                      </div>
                      <div className="text-xs text-gray-500">
                        {r.offer_title || r.offerTitle || 'Deal redeemed'}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-semibold text-gray-900">
                      ${((r.bill_amount_cents ?? r.billAmountCents ?? 0) / 100).toFixed(2)}
                    </div>
                    <div className="flex items-center gap-1 text-xs text-gray-400">
                      <Clock size={12} />
                      {r.created_at || r.createdAt
                        ? new Date(r.created_at || r.createdAt).toLocaleTimeString('en-AU', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Just now'}
                    </div>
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
