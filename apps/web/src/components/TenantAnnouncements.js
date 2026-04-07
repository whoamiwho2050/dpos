import React, { useState, useEffect } from 'react';
import api from '../api';
import { Bell, Info, AlertTriangle, AlertCircle, Check, ChevronDown, ChevronUp } from 'lucide-react';

const TYPE_CONFIG = {
  info: { icon: Info, color: 'text-blue-700 bg-blue-50 border-blue-200', badge: 'bg-blue-100 text-blue-700' },
  warning: { icon: AlertTriangle, color: 'text-yellow-700 bg-yellow-50 border-yellow-200', badge: 'bg-yellow-100 text-yellow-700' },
  critical: { icon: AlertCircle, color: 'text-red-700 bg-red-50 border-red-200', badge: 'bg-red-100 text-red-700' },
};

function TenantAnnouncements() {
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState({});

  useEffect(() => { loadAnnouncements(); }, []);

  const loadAnnouncements = async () => {
    try {
      const res = await api.get('/tenant/announcements');
      setAnnouncements(res.data || []);
    } catch (err) {
      console.error('Error loading announcements:', err);
    } finally {
      setLoading(false);
    }
  };

  const markAsRead = async (id) => {
    try {
      await api.post(`/tenant/announcements/${id}/read`);
      setAnnouncements(prev => prev.map(a => a.id === id ? { ...a, is_read: true } : a));
    } catch (err) {
      console.error('Error marking announcement as read:', err);
    }
  };

  const toggleExpand = (id) => {
    setExpanded(prev => {
      const next = { ...prev, [id]: !prev[id] };
      if (next[id]) markAsRead(id);
      return next;
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
      </div>
    );
  }

  const unread = announcements.filter(a => !a.is_read);

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2 bg-primary-100 rounded-lg">
          <Bell className="w-6 h-6 text-primary-600" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Announcements</h1>
          <p className="text-sm text-gray-500">
            {unread.length > 0 ? `${unread.length} unread` : 'No new announcements'}
          </p>
        </div>
      </div>

      {announcements.length === 0 ? (
        <div className="text-center py-16 bg-gray-50 rounded-xl">
          <Bell className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <h3 className="text-lg font-medium text-gray-600">No announcements</h3>
          <p className="text-gray-500 text-sm mt-1">You're all caught up!</p>
        </div>
      ) : (
        <div className="space-y-3">
          {announcements.map(a => {
            const config = TYPE_CONFIG[a.type] || TYPE_CONFIG.info;
            const Icon = config.icon;
            const isExpanded = expanded[a.id];
            return (
              <div
                key={a.id}
                className={`border rounded-lg overflow-hidden transition-all ${config.color} ${!a.is_read ? 'ring-2 ring-primary-200' : ''}`}
              >
                <button
                  onClick={() => toggleExpand(a.id)}
                  className="w-full flex items-center gap-3 p-4 text-left"
                >
                  <Icon className="w-5 h-5 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold truncate">{a.title}</h3>
                      {!a.is_read && (
                        <span className="px-1.5 py-0.5 bg-primary-500 text-white text-xs rounded-full font-medium">New</span>
                      )}
                    </div>
                    <p className="text-xs opacity-70 mt-0.5">
                      {new Date(a.published_at || a.created_at).toLocaleDateString(undefined, {
                        year: 'numeric', month: 'short', day: 'numeric'
                      })}
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${config.badge}`}>{a.type}</span>
                  {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {isExpanded && (
                  <div className="px-4 pb-4 pl-12">
                    <div className="text-sm whitespace-pre-wrap">{a.body}</div>
                    {!a.is_read && (
                      <button
                        onClick={(e) => { e.stopPropagation(); markAsRead(a.id); }}
                        className="mt-3 flex items-center gap-1 text-xs font-medium text-primary-700 hover:text-primary-800"
                      >
                        <Check className="w-3 h-3" /> Mark as read
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default TenantAnnouncements;
