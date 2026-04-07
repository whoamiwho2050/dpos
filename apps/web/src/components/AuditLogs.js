import React, { useState, useEffect } from 'react';
import { auditLogsAPI } from '../api';
import { FileText, Search, Filter, Download, Clock, User } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';

function AuditLogs() {
  const { hasPermission } = useAuth();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    startDate: new Date(new Date().setDate(new Date().getDate() - 7)).toISOString().split('T')[0],
    endDate: new Date().toISOString().split('T')[0],
    user_id: '',
    action: '',
    order_id: ''
  });

  useEffect(() => {
    if (hasPermission('reports.access')) {
      loadLogs();
    }
  }, [filters, hasPermission]);

  const loadLogs = async () => {
    try {
      setLoading(true);
      const params = {};
      if (filters.startDate) params.startDate = filters.startDate;
      if (filters.endDate) params.endDate = filters.endDate;
      if (filters.user_id) params.user_id = filters.user_id;
      if (filters.action) params.action = filters.action;
      if (filters.order_id) params.order_id = filters.order_id;

      const res = await auditLogsAPI.getAll(params);
      setLogs(res.data || []);
    } catch (error) {
      console.error('Error loading audit logs:', error);
      toast.error('Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  };

  const exportToCSV = () => {
    const headers = ['Date', 'User', 'Action', 'Details'];
    const rows = logs.map(log => [
      new Date(log.created_at).toLocaleString(),
      log.user_name || 'System',
      log.action,
      log.details || ''
    ]);

    const csv = [headers, ...rows].map(row => row.map(cell => `"${cell}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-logs-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
    toast.success('Audit logs exported');
  };

  if (!hasPermission('reports.access')) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <FileText className="w-16 h-16 mx-auto mb-4 text-gray-300" />
          <p className="text-lg font-medium text-gray-600">Access Denied</p>
          <p className="text-sm text-gray-500">You don't have permission to view audit logs</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return <Spinner />;
  }

  const actionColors = {
    'order_created': 'bg-blue-50 text-blue-700',
    'order_updated': 'bg-blue-50 text-blue-700',
    'order_cancelled': 'bg-red-50 text-red-700',
    'refund_processed': 'bg-amber-50 text-amber-700',
    'discount_applied': 'bg-green-50 text-green-700',
    'void_item': 'bg-orange-50 text-orange-700',
    'shift_opened': 'bg-purple-50 text-purple-700',
    'shift_closed': 'bg-purple-50 text-purple-700',
  };

  return (
    <div className="space-y-6">
      <Card>
        <Card.Header>
          <Card.Title>Audit Logs</Card.Title>
          <Button onClick={exportToCSV} variant="secondary" size="sm">
            <Download className="w-4 h-4 mr-2" />
            Export CSV
          </Button>
        </Card.Header>
        <Card.Content>
          <div className="mb-4 grid grid-cols-1 md:grid-cols-5 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Start Date</label>
              <input type="date" value={filters.startDate} onChange={e => setFilters({...filters, startDate: e.target.value})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">End Date</label>
              <input type="date" value={filters.endDate} onChange={e => setFilters({...filters, endDate: e.target.value})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">User ID</label>
              <input type="number" value={filters.user_id} onChange={e => setFilters({...filters, user_id: e.target.value})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg" placeholder="Filter by user..." />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Action</label>
              <input type="text" value={filters.action} onChange={e => setFilters({...filters, action: e.target.value})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg" placeholder="Filter by action..." />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Order ID</label>
              <input type="number" value={filters.order_id} onChange={e => setFilters({...filters, order_id: e.target.value})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg" placeholder="Filter by order..." />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b-2 border-gray-200">
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Date & Time</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">User</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Action</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {logs.map(log => (
                  <tr key={log.id} className="hover:bg-gray-50">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-gray-400" />
                        <span className="text-sm">{new Date(log.created_at).toLocaleString()}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <User className="w-4 h-4 text-gray-400" />
                        <span className="text-sm font-medium">{log.user_name || 'System'}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-1 rounded text-xs font-medium ${
                        actionColors[log.action] || 'bg-gray-50 text-gray-700'
                      }`}>
                        {log.action.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-sm text-gray-700">{log.details || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {logs.length === 0 && (
            <div className="text-center py-12 text-gray-500">
              <FileText className="w-12 h-12 mx-auto mb-3 text-gray-300" />
              <p className="text-lg font-medium">No audit logs found</p>
              <p className="text-sm">No logs match the selected filters</p>
            </div>
          )}
        </Card.Content>
      </Card>
    </div>
  );
}

export default AuditLogs;
