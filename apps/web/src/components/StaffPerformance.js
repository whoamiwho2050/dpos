import React, { useState, useEffect } from 'react';
import { staffAPI } from '../api';
import { Users, TrendingUp, DollarSign, Clock, Award } from 'lucide-react';
import Card from './ui/Card';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';

function StaffPerformance() {
  const { hasPermission } = useAuth();
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    startDate: new Date(new Date().setDate(new Date().getDate() - 7)).toISOString().split('T')[0],
    endDate: new Date().toISOString().split('T')[0]
  });

  useEffect(() => {
    if (hasPermission('reports.access')) {
      loadStaffPerformance();
    }
  }, [filters, hasPermission]);

  const loadStaffPerformance = async () => {
    try {
      setLoading(true);
      const res = await staffAPI.getPerformance(filters);
      setStaff(res.data || []);
    } catch (error) {
      console.error('Error loading staff performance:', error);
      toast.error('Failed to load staff performance');
    } finally {
      setLoading(false);
    }
  };

  if (!hasPermission('reports.access')) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <Users className="w-16 h-16 mx-auto mb-4 text-gray-300" />
          <p className="text-lg font-medium text-gray-600">Access Denied</p>
          <p className="text-sm text-gray-500">You don't have permission to view staff performance</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return <Spinner />;
  }

  const topPerformer = staff.length > 0 ? staff.reduce((top, s) => 
    parseFloat(s.total_sales || 0) > parseFloat(top.total_sales || 0) ? s : top
  , staff[0]) : null;

  return (
    <div className="space-y-6">
      <Card>
        <Card.Header>
          <Card.Title>Staff Performance</Card.Title>
        </Card.Header>
        <Card.Content>
          <div className="mb-4 flex gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Start Date</label>
              <input type="date" value={filters.startDate} onChange={e => setFilters({...filters, startDate: e.target.value})}
                className="px-3 py-2 border-2 border-gray-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">End Date</label>
              <input type="date" value={filters.endDate} onChange={e => setFilters({...filters, endDate: e.target.value})}
                className="px-3 py-2 border-2 border-gray-300 rounded-lg" />
            </div>
          </div>

          {topPerformer && (
            <div className="bg-gradient-to-r from-amber-50 to-yellow-50 border-2 border-amber-200 rounded-lg p-4 mb-6">
              <div className="flex items-center gap-3">
                <Award className="w-8 h-8 text-amber-600" />
                <div>
                  <div className="text-sm text-gray-600">Top Performer</div>
                  <div className="text-xl font-bold text-amber-900">{topPerformer.username}</div>
                  <div className="text-sm text-gray-600">
                    ${parseFloat(topPerformer.total_sales || 0).toFixed(2)} in sales · {topPerformer.total_orders || 0} orders
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b-2 border-gray-200">
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Staff Member</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Position</th>
                  <th className="text-right py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Total Orders</th>
                  <th className="text-right py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Total Sales</th>
                  <th className="text-right py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Avg Order Value</th>
                  <th className="text-right py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Dine-In Orders</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {staff.map(member => (
                  <tr key={member.id} className="hover:bg-gray-50">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-gray-400" />
                        <span className="font-medium">{member.username}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-sm text-gray-600">{member.position || 'N/A'}</td>
                    <td className="py-3 px-4 text-right font-semibold">{member.total_orders || 0}</td>
                    <td className="py-3 px-4 text-right font-semibold text-green-600">
                      ${parseFloat(member.total_sales || 0).toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right text-gray-700">
                      ${parseFloat(member.avg_order_value || 0).toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right text-gray-600">{member.dine_in_orders || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {staff.length === 0 && (
            <div className="text-center py-12 text-gray-500">
              <Users className="w-12 h-12 mx-auto mb-3 text-gray-300" />
              <p className="text-lg font-medium">No performance data</p>
              <p className="text-sm">No orders found for the selected period</p>
            </div>
          )}
        </Card.Content>
      </Card>
    </div>
  );
}

export default StaffPerformance;
