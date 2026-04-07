import React, { useState } from 'react';
import axios from 'axios';
import { Users, ChevronDown, ChevronUp, ArrowRight, Loader } from 'lucide-react';
import { API_BASE_URL } from '../../config';

/**
 * TableCheckIn — Full-screen overlay shown when a customer first scans a table QR code.
 * On submit it calls GET /api/public/tables/:tableId/session to create/retrieve a session,
 * stores the guest_code in sessionStorage, and calls onComplete({ guestCode, sessionId, tableId }).
 */
export default function TableCheckIn({ tableId, tenantId, onComplete }) {
  const [name, setName] = useState('');
  const [partySize, setPartySize] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleCheckIn = async () => {
    setLoading(true);
    setError('');
    try {
      const headers = tenantId ? { 'X-Tenant-ID': String(tenantId) } : {};
      const { data } = await axios.get(`${API_BASE_URL}/public/tables/${tableId}/session`, { headers });
      // Persist for re-join across page navigations
      sessionStorage.setItem('table_guest_code', data.guest_code);
      sessionStorage.setItem('table_session_id', String(data.session_id));
      sessionStorage.setItem('table_id', String(tableId));
      sessionStorage.setItem('table_guest_name', name.trim() || 'Guest');
      sessionStorage.setItem('table_party_size', String(partySize));
      onComplete({ guestCode: data.guest_code, sessionId: data.session_id, tableId, guestName: name.trim() || 'Guest' });
    } catch (err) {
      setError(err.response?.data?.error || 'Could not start session. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-8 text-center">
        {/* Icon */}
        <div className="w-16 h-16 rounded-full bg-primary-100 flex items-center justify-center mx-auto mb-4">
          <Users className="w-8 h-8 text-primary-600" />
        </div>

        <h2 className="text-2xl font-bold text-gray-900 mb-1">Welcome!</h2>
        <p className="text-gray-500 text-sm mb-6">Tell us a little about your group so we can get you started.</p>

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Name field */}
        <div className="mb-5 text-left">
          <label className="block text-sm font-medium text-gray-700 mb-1">Your name (optional)</label>
          <input
            type="text"
            className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-primary-500 focus:outline-none text-base"
            placeholder="e.g. Alex"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleCheckIn()}
          />
        </div>

        {/* Party size stepper */}
        <div className="mb-8 text-left">
          <label className="block text-sm font-medium text-gray-700 mb-1">How many in your group?</label>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setPartySize((p) => Math.max(1, p - 1))}
              className="w-10 h-10 rounded-full border-2 border-gray-300 flex items-center justify-center text-gray-600 hover:border-primary-500 hover:text-primary-600 transition-colors"
            >
              <ChevronDown className="w-5 h-5" />
            </button>
            <span className="text-3xl font-bold text-gray-900 w-8 text-center">{partySize}</span>
            <button
              type="button"
              onClick={() => setPartySize((p) => Math.min(20, p + 1))}
              className="w-10 h-10 rounded-full border-2 border-gray-300 flex items-center justify-center text-gray-600 hover:border-primary-500 hover:text-primary-600 transition-colors"
            >
              <ChevronUp className="w-5 h-5" />
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCheckIn}
          disabled={loading}
          className="w-full py-4 rounded-xl bg-primary-600 text-white font-semibold text-base flex items-center justify-center gap-2 hover:bg-primary-700 active:scale-95 transition-all disabled:opacity-60"
        >
          {loading ? (
            <Loader className="w-5 h-5 animate-spin" />
          ) : (
            <>View Menu <ArrowRight className="w-5 h-5" /></>
          )}
        </button>

        <p className="mt-4 text-xs text-gray-400">No app needed · Pay securely from your phone</p>
      </div>
    </div>
  );
}
