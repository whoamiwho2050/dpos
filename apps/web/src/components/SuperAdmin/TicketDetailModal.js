import React, { useState, useEffect } from 'react';
import { superAdminApi as api } from '../../api';
import toast from 'react-hot-toast';
import { CheckCircle, Save } from 'lucide-react';
import { Modal, formatDate } from './ui';

function TicketDetailModal({ ticket, onClose, onUpdate }) {
  const [ticketData, setTicketData] = useState(ticket);
  const [loading, setLoading] = useState(false);
  const [updates, setUpdates] = useState({
    status: ticket.status,
    priority: ticket.priority,
    assigned_to: ticket.assigned_to || '',
    resolution_notes: ticket.resolution_notes || ''
  });

  useEffect(() => {
    loadTicketDetails();
  }, [ticket.id]);

  const loadTicketDetails = async () => {
    try {
      const res = await api.get(`/api/saas/support/tickets/${ticket.id}`);
      setTicketData(res.data);
      setUpdates({
        status: res.data.status,
        priority: res.data.priority,
        assigned_to: res.data.assigned_to || '',
        resolution_notes: res.data.resolution_notes || ''
      });
    } catch (error) {
      console.error('Error loading ticket details:', error);
    }
  };

  const handleUpdate = async () => {
    try {
      setLoading(true);
      await api.put(`/api/saas/support/tickets/${ticket.id}`, updates);
      onUpdate();
      onClose();
    } catch (error) {
      console.error('Error updating ticket:', error);
      toast.error('Failed to update ticket');
    } finally {
      setLoading(false);
    }
  };

  const handleResolve = async () => {
    if (!updates.resolution_notes) {
      toast.error('Please provide resolution notes');
      return;
    }

    try {
      setLoading(true);
      await api.post(`/api/saas/support/tickets/${ticket.id}/resolve`, {
        resolution_notes: updates.resolution_notes
      });
      onUpdate();
      onClose();
    } catch (error) {
      console.error('Error resolving ticket:', error);
      toast.error('Failed to resolve ticket');
    } finally {
      setLoading(false);
    }
  };

  if (!ticketData) return null;

  return (
    <Modal
      open
      onClose={onClose}
      title={`${ticketData.title} — Ticket #${ticketData.id}`}
      maxWidth="max-w-3xl"
      footer={
        <div className="flex items-center justify-between w-full">
          <button onClick={onClose} className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors">
            Cancel
          </button>
          <div className="flex gap-2">
            <button onClick={handleUpdate} disabled={loading} className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors flex items-center gap-2">
              <Save size={18} /> Save Changes
            </button>
            {updates.status !== 'resolved' && updates.status !== 'closed' && (
              <button onClick={handleResolve} disabled={loading || !updates.resolution_notes} className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 transition-colors flex items-center gap-2">
                <CheckCircle size={18} /> Resolve Ticket
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
            <select value={updates.status} onChange={(e) => setUpdates({...updates, status: e.target.value})} className="w-full px-3 py-2 border border-gray-300 rounded-lg">
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Priority</label>
            <select value={updates.priority} onChange={(e) => setUpdates({...updates, priority: e.target.value})} className="w-full px-3 py-2 border border-gray-300 rounded-lg">
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Tenant</label>
            <p className="text-gray-900">{ticketData.tenant_name || 'Unknown'}</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Created</label>
            <p className="text-gray-900">{formatDate(ticketData.created_at, 'datetime')}</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
            <p className="text-gray-900 capitalize">{ticketData.category || 'N/A'}</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Assigned To</label>
            <p className="text-gray-900">{ticketData.assigned_username || 'Unassigned'}</p>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
          <div className="bg-gray-50 p-4 rounded-lg">
            <p className="text-gray-900 whitespace-pre-wrap">{ticketData.description || 'No description'}</p>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Resolution Notes</label>
          <textarea
            value={updates.resolution_notes}
            onChange={(e) => setUpdates({...updates, resolution_notes: e.target.value})}
            rows={4}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            placeholder="Add resolution notes..."
          />
        </div>
      </div>
    </Modal>
  );
}

export default TicketDetailModal;
