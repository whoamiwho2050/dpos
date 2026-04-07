import React, { useState, useEffect, useCallback } from 'react';
import { superAdminApi as api } from '../../api';
import toast from 'react-hot-toast';
import {
  Megaphone, Plus, Edit3, Trash2, Send, X, Clock,
  AlertCircle, Info, AlertTriangle, Loader2, CheckCircle
} from 'lucide-react';
import { Loading, PageHeader, formatDate } from './ui';

const TYPE_CONFIG = {
  info: { icon: Info, color: 'bg-blue-100 text-blue-700', label: 'Info' },
  warning: { icon: AlertTriangle, color: 'bg-amber-100 text-amber-700', label: 'Warning' },
  critical: { icon: AlertCircle, color: 'bg-red-100 text-red-700', label: 'Critical' },
};

function Announcements() {
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ title: '', body: '', type: 'info', target_type: 'all' });

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/api/saas/announcements');
      setAnnouncements(res.data || []);
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.error || 'Failed to load announcements');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const resetForm = () => {
    setForm({ title: '', body: '', type: 'info', target_type: 'all' });
    setEditingId(null);
    setShowForm(false);
  };

  const handleSave = async () => {
    if (!form.title.trim() || !form.body.trim()) {
      toast.error('Title and body are required');
      return;
    }
    try {
      if (editingId) {
        await api.put(`/api/saas/announcements/${editingId}`, form);
        toast.success('Announcement updated');
      } else {
        await api.post('/api/saas/announcements', { ...form, publish_now: true });
        toast.success('Announcement published');
      }
      resetForm();
      load();
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Failed to save';
      toast.error(msg);
    }
  };

  const handleEdit = (a) => {
    setForm({ title: a.title, body: a.body, type: a.type, target_type: a.target_type || 'all' });
    setEditingId(a.id);
    setShowForm(true);
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this announcement?')) return;
    try {
      await api.delete(`/api/saas/announcements/${id}`);
      toast.success('Deleted');
      load();
    } catch { toast.error('Failed to delete'); }
  };

  const handlePublish = async (id) => {
    try {
      await api.post(`/api/saas/announcements/${id}/publish`);
      toast.success('Published');
      load();
    } catch { toast.error('Failed to publish'); }
  };

  if (loading) return <Loading />;

  return (
    <div className="space-y-6">
      <PageHeader title="Announcements" subtitle="Broadcast messages to your tenants">
        <button
          onClick={() => setShowForm(true)}
          className="px-4 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center gap-2"
        >
          <Plus size={16} /> New Announcement
        </button>
      </PageHeader>

      {/* Create / Edit Form */}
      {showForm && (
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-900">{editingId ? 'Edit Announcement' : 'New Announcement'}</h3>
            <button onClick={resetForm} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
          </div>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Title</label>
              <input
                type="text"
                value={form.title}
                onChange={e => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                placeholder="Announcement title..."
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Body</label>
              <textarea
                value={form.body}
                onChange={e => setForm({ ...form, body: e.target.value })}
                rows={4}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                placeholder="Write your announcement..."
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
                <select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })} className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg">
                  <option value="info">Info</option>
                  <option value="warning">Warning</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Target</label>
                <select value={form.target_type} onChange={e => setForm({ ...form, target_type: e.target.value })} className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg">
                  <option value="all">All Tenants</option>
                  <option value="basic">Basic Plan Only</option>
                  <option value="pro">Pro Plan Only</option>
                  <option value="enterprise">Enterprise Only</option>
                </select>
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={handleSave} className="px-4 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center gap-2">
                <Send size={14} /> {editingId ? 'Update' : 'Publish Now'}
              </button>
              <button onClick={resetForm} className="px-4 py-2 text-sm bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Announcement List */}
      {announcements.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <Megaphone className="mx-auto text-gray-300 mb-3" size={32} />
          <p className="text-gray-500">No announcements yet</p>
          <p className="text-sm text-gray-400 mt-1">Create your first announcement to notify tenants</p>
        </div>
      ) : (
        <div className="space-y-3">
          {announcements.map(a => {
            const typeConfig = TYPE_CONFIG[a.type] || TYPE_CONFIG.info;
            const TypeIcon = typeConfig.icon;
            return (
              <div key={a.id} className="bg-white rounded-xl border border-gray-200 p-5">
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-3 flex-1">
                    <div className={`p-2 rounded-lg ${typeConfig.color}`}>
                      <TypeIcon size={16} />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="font-medium text-gray-900">{a.title}</h3>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${typeConfig.color}`}>{typeConfig.label}</span>
                        {a.published_at ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-100 text-emerald-700">Published</span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-gray-100 text-gray-500">Draft</span>
                        )}
                      </div>
                      <p className="text-sm text-gray-600 whitespace-pre-wrap">{a.body}</p>
                      <div className="flex items-center gap-3 mt-2 text-xs text-gray-400">
                        <span>Target: {a.target_type || 'all'}</span>
                        <span>By: {a.created_by_name || 'Admin'}</span>
                        <span>{formatDate(a.created_at, 'datetime')}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 ml-2">
                    {!a.published_at && (
                      <button onClick={() => handlePublish(a.id)} className="p-1.5 text-emerald-500 hover:bg-emerald-50 rounded" title="Publish">
                        <Send size={14} />
                      </button>
                    )}
                    <button onClick={() => handleEdit(a)} className="p-1.5 text-gray-400 hover:bg-gray-50 rounded" title="Edit">
                      <Edit3 size={14} />
                    </button>
                    <button onClick={() => handleDelete(a.id)} className="p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-500 rounded" title="Delete">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default Announcements;
