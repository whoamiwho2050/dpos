import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSuperAdminAuth } from '../../contexts/SuperAdminAuthContext';
import { superAdminApi as api } from '../../api';
import {
  Users,
  TrendingUp,
  DollarSign,
  Activity,
  AlertCircle,
  CheckCircle,
  Clock,
  Ticket,
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  Building2,
  UserPlus,
  Plus
} from 'lucide-react';

function Dashboard() {
  const navigate = useNavigate();
  const { isAuthenticated, loading: authLoading } = useSuperAdminAuth();
  const [stats, setStats] = useState({
    totalTenants: 0,
    activeTenants: 0,
    trialTenants: 0,
    suspendedTenants: 0,
    openTickets: 0,
    criticalAlerts: 0,
    mrr: 0,
    arr: 0
  });
  const [recentActivity, setRecentActivity] = useState([]);
  const [attentionTenants, setAttentionTenants] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isAuthenticated) {
      loadDashboardData();
      const interval = setInterval(loadDashboardData, 30000);
      return () => clearInterval(interval);
    }
  }, [isAuthenticated]);

  const loadDashboardData = async () => {
    try {
      setLoading(true);

      const [tenantsRes, ticketsRes, alertsRes, revenueRes, activityRes] = await Promise.all([
        api.get('/api/saas/tenants'),
        api.get('/api/saas/support/tickets/stats').catch(() => ({ data: {} })),
        api.get('/api/saas/health/alerts', { params: { severity: 'critical', resolved: false } }).catch(() => ({ data: [] })),
        api.get('/api/saas/analytics/revenue').catch(() => ({ data: { mrr: 0, arr: 0 } })),
        api.get('/api/saas/audit-logs', { params: { limit: 10 } }).catch(() => ({ data: [] }))
      ]);

      const tenants = tenantsRes.data || [];
      const ticketStats = ticketsRes.data || {};
      const alerts = alertsRes.data || [];
      const revenue = revenueRes.data || {};

      setStats({
        totalTenants: tenants.length,
        activeTenants: tenants.filter(t => t.subscription_status === 'active').length,
        trialTenants: tenants.filter(t => t.subscription_status === 'trial').length,
        suspendedTenants: tenants.filter(t => t.subscription_status === 'suspended').length,
        openTickets: ticketStats.open || 0,
        criticalAlerts: alerts.length,
        mrr: revenue.mrr || 0,
        arr: revenue.arr || 0
      });

      setRecentActivity(activityRes.data || []);

      // Tenants requiring attention: trial expiring soon, suspended
      const attention = tenants.filter(t => {
        if (t.subscription_status === 'suspended') return true;
        if (t.subscription_status === 'trial' && t.trial_ends_at) {
          const daysLeft = Math.ceil((new Date(t.trial_ends_at) - new Date()) / (1000 * 60 * 60 * 24));
          return daysLeft <= 7;
        }
        return false;
      }).slice(0, 5);
      setAttentionTenants(attention);
    } catch (error) {
      console.error('Error loading dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  const statCards = [
    {
      title: 'Total Tenants',
      value: stats.totalTenants,
      icon: Building2,
      color: 'bg-blue-500',
      lightBg: 'bg-blue-50',
      textColor: 'text-blue-700',
      change: stats.trialTenants > 0 ? `${stats.trialTenants} in trial` : 'No trials',
      positive: true,
      onClick: () => navigate('/super-admin/tenants')
    },
    {
      title: 'Active Tenants',
      value: stats.activeTenants,
      icon: CheckCircle,
      color: 'bg-emerald-500',
      lightBg: 'bg-emerald-50',
      textColor: 'text-emerald-700',
      change: `${stats.totalTenants > 0 ? Math.round((stats.activeTenants / stats.totalTenants) * 100) : 0}% of total`,
      positive: true,
      onClick: () => navigate('/super-admin/tenants')
    },
    {
      title: 'Open Tickets',
      value: stats.openTickets,
      icon: Ticket,
      color: 'bg-amber-500',
      lightBg: 'bg-amber-50',
      textColor: 'text-amber-700',
      change: stats.openTickets > 0 ? 'Needs attention' : 'All clear',
      positive: stats.openTickets === 0,
      alert: stats.openTickets > 0,
      onClick: () => navigate('/super-admin/support')
    },
    {
      title: 'Critical Alerts',
      value: stats.criticalAlerts,
      icon: AlertCircle,
      color: 'bg-red-500',
      lightBg: 'bg-red-50',
      textColor: 'text-red-700',
      change: stats.criticalAlerts > 0 ? 'Action required' : 'All systems go',
      positive: stats.criticalAlerts === 0,
      alert: stats.criticalAlerts > 0,
      onClick: () => navigate('/super-admin/system')
    },
    {
      title: 'Monthly Revenue',
      value: `$${stats.mrr.toLocaleString()}`,
      icon: DollarSign,
      color: 'bg-violet-500',
      lightBg: 'bg-violet-50',
      textColor: 'text-violet-700',
      change: `ARR: $${stats.arr.toLocaleString()}`,
      positive: true,
      onClick: () => navigate('/super-admin/analytics')
    },
    {
      title: 'Suspended',
      value: stats.suspendedTenants,
      icon: AlertCircle,
      color: 'bg-gray-500',
      lightBg: 'bg-gray-50',
      textColor: 'text-gray-700',
      change: stats.suspendedTenants > 0 ? 'Review needed' : 'None',
      positive: stats.suspendedTenants === 0,
      onClick: () => navigate('/super-admin/tenants')
    }
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-sm text-gray-500 mt-1">Overview of your platform</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => navigate('/super-admin/tenants/new')}
            className="px-4 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700 transition-colors flex items-center gap-2"
          >
            <Plus size={16} />
            New Tenant
          </button>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {statCards.map((stat, index) => {
          const Icon = stat.icon;
          return (
            <button
              key={index}
              onClick={stat.onClick}
              className={`bg-white rounded-xl border border-gray-200 p-5 hover:shadow-md transition-all text-left group ${
                stat.alert ? 'ring-1 ring-red-200' : ''
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">{stat.title}</p>
                  <p className="text-2xl font-bold text-gray-900 mt-1">{stat.value}</p>
                </div>
                <div className={`${stat.lightBg} p-2.5 rounded-lg`}>
                  <Icon className={stat.textColor} size={20} />
                </div>
              </div>
              <div className="flex items-center gap-1 mt-3">
                {stat.positive ? (
                  <ArrowUpRight size={14} className="text-emerald-500" />
                ) : (
                  <ArrowDownRight size={14} className="text-red-500" />
                )}
                <p className={`text-xs ${stat.positive ? 'text-emerald-600' : 'text-red-600'}`}>
                  {stat.change}
                </p>
              </div>
              <div className="flex items-center gap-1 mt-2 opacity-0 group-hover:opacity-100 transition-opacity">
                <span className="text-xs text-indigo-600">View details</span>
                <ArrowRight size={12} className="text-indigo-600" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Activity */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider">Recent Activity</h3>
            <button
              onClick={() => navigate('/super-admin/audit')}
              className="text-xs text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
            >
              View all <ArrowRight size={12} />
            </button>
          </div>
          <div className="space-y-1">
            {recentActivity.length === 0 ? (
              <p className="text-sm text-gray-400 py-8 text-center">No recent activity</p>
            ) : (
              recentActivity.map((activity, index) => (
                <div key={index} className="flex items-start gap-3 py-2.5 border-b border-gray-50 last:border-0">
                  <div className="w-7 h-7 rounded-full bg-indigo-50 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Activity size={14} className="text-indigo-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-700">{activity.action}</p>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {activity.resource_type && <span className="text-gray-500">{activity.resource_type} &middot; </span>}
                      {new Date(activity.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          {/* Tenants Requiring Attention */}
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4">Needs Attention</h3>
            {attentionTenants.length === 0 ? (
              <div className="text-center py-6">
                <CheckCircle size={24} className="text-emerald-400 mx-auto mb-2" />
                <p className="text-sm text-gray-500">All tenants healthy</p>
              </div>
            ) : (
              <div className="space-y-2">
                {attentionTenants.map(tenant => {
                  const isSuspended = tenant.subscription_status === 'suspended';
                  const daysLeft = tenant.trial_ends_at
                    ? Math.ceil((new Date(tenant.trial_ends_at) - new Date()) / (1000 * 60 * 60 * 24))
                    : null;
                  return (
                    <button
                      key={tenant.id}
                      onClick={() => navigate(`/super-admin/tenants/${tenant.id}`)}
                      className="w-full text-left p-3 rounded-lg border border-gray-100 hover:bg-gray-50 transition-colors"
                    >
                      <p className="text-sm font-medium text-gray-900">{tenant.name}</p>
                      <p className={`text-xs mt-0.5 ${isSuspended ? 'text-red-500' : 'text-amber-500'}`}>
                        {isSuspended ? 'Suspended' : `Trial expires in ${daysLeft} day${daysLeft !== 1 ? 's' : ''}`}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Quick Actions */}
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4">Quick Actions</h3>
            <div className="space-y-2">
              <QuickAction
                label="Create Tenant"
                icon={UserPlus}
                onClick={() => navigate('/super-admin/tenants/new')}
                primary
              />
              <QuickAction
                label="View Tickets"
                icon={Ticket}
                onClick={() => navigate('/super-admin/support')}
              />
              <QuickAction
                label="System Health"
                icon={Activity}
                onClick={() => navigate('/super-admin/system')}
              />
              <QuickAction
                label="Analytics"
                icon={TrendingUp}
                onClick={() => navigate('/super-admin/analytics')}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function QuickAction({ label, icon: Icon, onClick, primary }) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
        primary
          ? 'bg-indigo-600 text-white hover:bg-indigo-700'
          : 'bg-gray-50 text-gray-700 hover:bg-gray-100'
      }`}
    >
      <div className="flex items-center gap-2">
        <Icon size={16} />
        <span>{label}</span>
      </div>
      <ArrowRight size={14} />
    </button>
  );
}

export default Dashboard;
