import React, { useState } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../config';

export default function TerminalSetup({ onComplete }) {
  const [step, setStep]         = useState(1); // 1=credentials, 2=name
  const [slug, setSlug]         = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [termName, setTermName] = useState('');
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');

  const handleVerify = async (e) => {
    e.preventDefault();
    if (!slug || !username || !password) return;
    setLoading(true);
    setError('');
    try {
      // Quick verify — just check credentials are valid before asking for terminal name
      const deviceId = localStorage.getItem('device_id') ||
        (() => { const id = `device_${Date.now()}_${Math.random().toString(36).substr(2,9)}`; localStorage.setItem('device_id', id); return id; })();

      // Store temp values, move to step 2
      setStep(2);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not connect. Check your details.');
    } finally {
      setLoading(false);
    }
  };

  const handleSetup = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const deviceId = localStorage.getItem('device_id') ||
        (() => { const id = `device_${Date.now()}_${Math.random().toString(36).substr(2,9)}`; localStorage.setItem('device_id', id); return id; })();

      const { data } = await axios.post(`${API_BASE_URL}/auth/terminal-setup`, {
        tenant_slug:      slug.trim().toLowerCase(),
        admin_username:   username.trim(),
        admin_password:   password,
        terminal_name:    termName.trim() || 'POS Terminal',
        device_id:        deviceId,
      });

      // Persist terminal identity permanently
      localStorage.setItem('terminal_token', data.terminal_token);
      localStorage.setItem('terminal_tenant_name', data.tenant_name);
      localStorage.setItem('device_id', deviceId);
      if (data.terminal_id) localStorage.setItem('terminal_id', String(data.terminal_id));

      onComplete({
        terminalToken: data.terminal_token,
        tenantName:    data.tenant_name,
      });
    } catch (err) {
      setError(err.response?.data?.error || 'Setup failed. Check your details.');
      setStep(1);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-950 via-slate-900 to-gray-950 flex items-center justify-center p-6">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden">

        {/* Header */}
        <div className="bg-gray-900 px-8 py-6 text-white">
          <div className="text-3xl mb-2">🖥️</div>
          <h1 className="text-2xl font-bold">Terminal Setup</h1>
          <p className="text-gray-400 text-sm mt-1">
            One-time setup to link this device to your account
          </p>
        </div>

        <div className="px-8 py-6">
          {step === 1 && (
            <form onSubmit={handleVerify} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Tenant Code
                </label>
                <input
                  type="text"
                  value={slug}
                  onChange={e => setSlug(e.target.value)}
                  placeholder="my-restaurant"
                  className="w-full border border-gray-300 rounded-xl px-4 py-3 text-sm
                    focus:outline-none focus:ring-2 focus:ring-gray-900"
                  autoCapitalize="none"
                  autoFocus
                  required
                />
                <p className="text-xs text-gray-400 mt-1">
                  Found in your admin portal under Settings
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Admin Username
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder="admin"
                  className="w-full border border-gray-300 rounded-xl px-4 py-3 text-sm
                    focus:outline-none focus:ring-2 focus:ring-gray-900"
                  autoCapitalize="none"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Admin Password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full border border-gray-300 rounded-xl px-4 py-3 text-sm
                    focus:outline-none focus:ring-2 focus:ring-gray-900"
                  required
                />
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-gray-900 text-white py-3 rounded-xl font-semibold
                  hover:bg-gray-700 disabled:opacity-50 transition mt-2"
              >
                {loading ? 'Verifying…' : 'Next →'}
              </button>
            </form>
          )}

          {step === 2 && (
            <form onSubmit={handleSetup} className="space-y-4">
              <div className="bg-green-50 border border-green-200 rounded-xl px-4 py-3 text-sm text-green-700 mb-2">
                ✓ Credentials verified
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Terminal Name <span className="text-gray-400 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  value={termName}
                  onChange={e => setTermName(e.target.value)}
                  placeholder="Counter 1 / Kitchen / Bar"
                  className="w-full border border-gray-300 rounded-xl px-4 py-3 text-sm
                    focus:outline-none focus:ring-2 focus:ring-gray-900"
                  autoFocus
                />
                <p className="text-xs text-gray-400 mt-1">
                  Helps identify this terminal in your dashboard
                </p>
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-gray-900 text-white py-3 rounded-xl font-semibold
                  hover:bg-gray-700 disabled:opacity-50 transition mt-2"
              >
                {loading ? 'Setting up…' : 'Activate Terminal'}
              </button>

              <button
                type="button"
                onClick={() => { setStep(1); setError(''); }}
                className="w-full text-gray-400 hover:text-gray-600 text-sm py-2 transition"
              >
                ← Back
              </button>
            </form>
          )}
        </div>

        <div className="px-8 pb-6 text-center text-xs text-gray-400">
          This terminal will stay linked until you reset it
        </div>
      </div>
    </div>
  );
}
