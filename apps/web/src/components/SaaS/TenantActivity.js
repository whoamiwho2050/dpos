import React, { useState, useEffect } from 'react';
import { api } from '../../api';
import { Activity, Clock, User, ShoppingCart, AlertCircle } from 'lucide-react';

function TenantActivity() {
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // all, orders, users, system

  useEffect(() => {
    loadActivity();
    // Refresh every 30 seconds
    const interval = setInterval(loadActivity, 30000);
    return () => clearInterval(interval);
  }, [filter]);

  const loadActivity = async () => {
    try {
      setLoading(true);
      // For now, we'll show a placeholder. In production, you'd have an activity endpoint
      // const res = await api.get('/saas/activity', { params: { filter } });
      // setActivities(res.data || []);
      
      // Simulated data structure
      setActivities([]);
    } catch (error) {
      console.error('Error loading activity:', error);
    } finally {
      setLoading(false);
    }
  };

  const activityTypes = {
    order_created: { icon: ShoppingCart, color: 'text-blue-600 bg-blue-100' },
    user_login: { icon: User, color: 'text-green-600 bg-green-100' },
    system_event: { icon: Activity, color: 'text-purple-600 bg-purple-100' },
    alert: { icon: AlertCircle, color: 'text-red-600 bg-red-100' }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="bg-white rounded-lg border border-gray-200 p-4">
        <div className="flex gap-4">
          <button
            onClick={() => setFilter('all')}
            className={`px-4 py-2 rounded-lg font-medium transition-colors ${
              filter === 'all'
                ? 'bg-primary-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            All Activity
          </button>
          <button
            onClick={() => setFilter('orders')}
            className={`px-4 py-2 rounded-lg font-medium transition-colors ${
              filter === 'orders'
                ? 'bg-primary-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            Orders
          </button>
          <button
            onClick={() => setFilter('users')}
            className={`px-4 py-2 rounded-lg font-medium transition-colors ${
              filter === 'users'
                ? 'bg-primary-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            Users
          </button>
          <button
            onClick={() => setFilter('system')}
            className={`px-4 py-2 rounded-lg font-medium transition-colors ${
              filter === 'system'
                ? 'bg-primary-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            System
          </button>
        </div>
      </div>

      {/* Activity List */}
      <div className="bg-white rounded-lg border border-gray-200">
        {activities.length === 0 ? (
          <div className="p-12 text-center">
            <Activity className="mx-auto text-gray-400 mb-4" size={48} />
            <p className="text-gray-600">No activity to display</p>
            <p className="text-sm text-gray-500 mt-2">
              Activity monitoring will appear here once implemented
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-200">
            {activities.map((activity, index) => {
              const type = activityTypes[activity.type] || activityTypes.system_event;
              const Icon = type.icon;
              
              return (
                <div key={index} className="p-4 hover:bg-gray-50 transition-colors">
                  <div className="flex items-start gap-4">
                    <div className={`${type.color} p-2 rounded-lg`}>
                      <Icon size={20} />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <p className="font-medium text-gray-900">{activity.description}</p>
                        <span className="text-sm text-gray-500">
                          <Clock size={14} className="inline mr-1" />
                          {new Date(activity.timestamp).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-sm text-gray-600 mt-1">
                        Tenant: {activity.tenant_name || 'Unknown'}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default TenantActivity;
