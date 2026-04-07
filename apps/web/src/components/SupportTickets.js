import React, { useState, useEffect } from 'react';
import api from '../api';
import { LifeBuoy, Plus, ChevronRight, Clock, CheckCircle, AlertCircle, MessageSquare, X } from 'lucide-react';

const CATEGORIES = [
  { value: 'general', label: 'General' },
  { value: 'technical', label: 'Technical Issue' },
  { value: 'billing', label: 'Billing' },
  { value: 'feature_request', label: 'Feature Request' },
  { value: 'bug_report', label: 'Bug Report' },
];

const PRIORITIES = [
  { value: 'low', label: 'Low', color: 'text-gray-600 bg-gray-100' },
  { value: 'medium', label: 'Medium', color: 'text-yellow-700 bg-yellow-100' },
  { value: 'high', label: 'High', color: 'text-orange-700 bg-orange-100' },
  { value: 'critical', label: 'Critical', color: 'text-red-700 bg-red-100' },
];

const STATUS_CONFIG = {
  open: { label: 'Open', icon: AlertCircle, color: 'text-blue-700 bg-blue-100' },
  in_progress: { label: 'In Progress', icon: Clock, color: 'text-yellow-700 bg-yellow-100' },
  resolved: { label: 'Resolved', icon: CheckCircle, color: 'text-green-700 bg-green-100' },
  closed: { label: 'Closed', icon: CheckCircle, color: 'text-gray-600 bg-gray-100' },
};

function SupportTickets() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [form, setForm] = useState({ title: '', description: '', category: 'general', priority: 'medium' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { loadTickets(); }, []);

  const loadTickets = async () => {
    try {
      const res = await api.get('/support/my-tickets');
      setTickets(res.data || []);
    } catch (err) {
      console.error('Error loading tickets:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.description.trim()) {
      setError('Title and description are required');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await api.post('/support/my-tickets', form);
      setForm({ title: '', description: '', category: 'general', priority: 'medium' });
      setShowCreate(false);
      loadTickets();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create ticket');
    } finally {
      setSubmitting(false);
    }
  };

  const getPriorityStyle = (priority) => {
    return PRIORITIES.find(p => p.value === priority)?.color || 'text-gray-600 bg-gray-100';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary-100 rounded-lg">
            <LifeBuoy className="w-6 h-6 text-primary-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Support Tickets</h1>
            <p className="text-sm text-gray-500">Get help from our support team</p>
          </div>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Ticket
        </button>
      </div>

      {/* Create Ticket Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-4 border-b">
              <h2 className="text-lg font-semibold">New Support Ticket</h2>
              <button onClick={() => setShowCreate(false)} className="p-1 hover:bg-gray-100 rounded">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Title</label>
                <input
                  type="text"
                  value={form.title}
                  onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
                  className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="Brief summary of your issue"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
                <textarea
                  value={form.description}
                  onChange={e => setForm(p => ({ ...p, description: e.target.value }))}
                  rows={5}
                  className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="Describe the issue in detail..."
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
                  <select
                    value={form.category}
                    onChange={e => setForm(p => ({ ...p, category: e.target.value }))}
                    className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    {CATEGORIES.map(c => (
                      <option key={c.value} value={c.value}>{c.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Priority</label>
                  <select
                    value={form.priority}
                    onChange={e => setForm(p => ({ ...p, priority: e.target.value }))}
                    className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    {PRIORITIES.map(p => (
                      <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
                  </select>
                </div>
              </div>
              {error && <div className="p-3 bg-red-50 text-red-700 rounded-lg text-sm">{error}</div>}
              <div className="flex gap-3 justify-end">
                <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 text-gray-700 border rounded-lg hover:bg-gray-50">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50">
                  {submitting ? 'Submitting...' : 'Submit Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Ticket Detail Modal */}
      {selectedTicket && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-4 border-b">
              <h2 className="text-lg font-semibold">Ticket #{selectedTicket.id}</h2>
              <button onClick={() => setSelectedTicket(null)} className="p-1 hover:bg-gray-100 rounded">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 space-y-4">
              <div>
                <h3 className="text-lg font-semibold text-gray-900">{selectedTicket.title}</h3>
                <div className="flex gap-2 mt-2">
                  {(() => {
                    const s = STATUS_CONFIG[selectedTicket.status] || STATUS_CONFIG.open;
                    const Icon = s.icon;
                    return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${s.color}`}><Icon className="w-3 h-3" />{s.label}</span>;
                  })()}
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${getPriorityStyle(selectedTicket.priority)}`}>{selectedTicket.priority}</span>
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium text-gray-600 bg-gray-100">{selectedTicket.category}</span>
                </div>
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-sm text-gray-700 whitespace-pre-wrap">{selectedTicket.description}</p>
              </div>
              {selectedTicket.resolution_notes && (
                <div className="bg-green-50 border border-green-200 rounded-lg p-3">
                  <p className="text-xs font-semibold text-green-700 mb-1">Resolution</p>
                  <p className="text-sm text-green-800">{selectedTicket.resolution_notes}</p>
                </div>
              )}
              <div className="text-xs text-gray-500 space-y-1">
                <p>Created: {new Date(selectedTicket.created_at).toLocaleString()}</p>
                {selectedTicket.updated_at && <p>Updated: {new Date(selectedTicket.updated_at).toLocaleString()}</p>}
                {selectedTicket.resolved_at && <p>Resolved: {new Date(selectedTicket.resolved_at).toLocaleString()}</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Ticket List */}
      {tickets.length === 0 ? (
        <div className="text-center py-16 bg-gray-50 rounded-xl">
          <MessageSquare className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <h3 className="text-lg font-medium text-gray-600">No tickets yet</h3>
          <p className="text-gray-500 text-sm mt-1">Create a new ticket when you need help</p>
        </div>
      ) : (
        <div className="space-y-3">
          {tickets.map(ticket => {
            const s = STATUS_CONFIG[ticket.status] || STATUS_CONFIG.open;
            const Icon = s.icon;
            return (
              <div
                key={ticket.id}
                onClick={() => setSelectedTicket(ticket)}
                className="bg-white border rounded-lg p-4 hover:shadow-md transition-shadow cursor-pointer flex items-center gap-4"
              >
                <div className={`p-2 rounded-lg ${s.color}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-medium text-gray-900 truncate">{ticket.title}</h3>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${s.color}`}>{s.label}</span>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${getPriorityStyle(ticket.priority)}`}>{ticket.priority}</span>
                    <span className="text-xs text-gray-500">{ticket.category}</span>
                  </div>
                </div>
                <div className="text-xs text-gray-500 text-right flex-shrink-0">
                  <p>{new Date(ticket.created_at).toLocaleDateString()}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-gray-400 flex-shrink-0" />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default SupportTickets;
