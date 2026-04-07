import React, { useState, useEffect, useCallback } from 'react';
import { superAdminApi as api } from '../../api';
import toast from 'react-hot-toast';
import {
  Settings, Save, Loader2, DollarSign, Clock,
  Shield, AlertTriangle, RefreshCw, KeyRound, Smartphone
} from 'lucide-react';
import { Loading, PageHeader } from './ui';

function SettingsPage() {
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/api/super-admin/settings');
      setSettings(res.data || {});
      setHasChanges(false);
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.error || 'Failed to load settings');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const updateSetting = (key, value) => {
    setSettings(prev => ({ ...prev, [key]: value }));
    setHasChanges(true);
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      await api.put('/api/super-admin/settings', settings);
      toast.success('Settings saved');
      setHasChanges(false);
    } catch { toast.error('Failed to save settings'); }
    finally { setSaving(false); }
  };

  if (loading) return <Loading />;

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader title="Platform Settings" subtitle="Global configuration for the platform">
        {hasChanges && <span className="text-sm text-amber-600 flex items-center gap-1"><AlertTriangle size={14} /> Unsaved changes</span>}
        <button
          onClick={handleSave}
          disabled={saving || !hasChanges}
          className="px-4 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save
        </button>
      </PageHeader>

      {/* Trial Settings */}
      <Section title="Trial & Onboarding" icon={Clock}>
        <SettingField
          label="Default Trial Duration (days)"
          description="Number of days for new tenant trial periods"
          value={settings.default_trial_days || '14'}
          onChange={v => updateSetting('default_trial_days', v)}
          type="number"
        />
        <SettingField
          label="Maximum Tenants"
          description="Maximum number of tenants the platform can support"
          value={settings.max_tenants || '1000'}
          onChange={v => updateSetting('max_tenants', v)}
          type="number"
        />
      </Section>

      {/* Plan Pricing */}
      <Section title="Plan Pricing" icon={DollarSign}>
        <div className="grid grid-cols-3 gap-4">
          <SettingField
            label="Basic Plan ($/mo)"
            value={settings.basic_plan_price || '29'}
            onChange={v => updateSetting('basic_plan_price', v)}
            type="number"
          />
          <SettingField
            label="Pro Plan ($/mo)"
            value={settings.pro_plan_price || '79'}
            onChange={v => updateSetting('pro_plan_price', v)}
            type="number"
          />
          <SettingField
            label="Enterprise Plan ($/mo)"
            value={settings.enterprise_plan_price || '299'}
            onChange={v => updateSetting('enterprise_plan_price', v)}
            type="number"
          />
        </div>
      </Section>

      {/* Maintenance Mode */}
      <Section title="System" icon={Shield}>
        <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
          <div>
            <p className="text-sm font-medium text-gray-900">Maintenance Mode</p>
            <p className="text-xs text-gray-500">When enabled, tenants will see a maintenance banner</p>
          </div>
          <button
            onClick={() => updateSetting('maintenance_mode', settings.maintenance_mode === 'true' ? 'false' : 'true')}
            className={`relative w-12 h-6 rounded-full transition-colors ${
              settings.maintenance_mode === 'true' ? 'bg-amber-500' : 'bg-gray-300'
            }`}
          >
            <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
              settings.maintenance_mode === 'true' ? 'translate-x-6' : 'translate-x-0.5'
            }`} />
          </button>
        </div>
        {settings.maintenance_mode === 'true' && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
            <div className="flex items-center gap-2 text-sm text-amber-800">
              <AlertTriangle size={14} />
              Maintenance mode is currently <strong>enabled</strong>
            </div>
          </div>
        )}
      </Section>

      <TwoFactorSection />

      {/* Rate Limiting */}
      <Section title="Rate Limiting" icon={RefreshCw}>
        <SettingField
          label="API Rate Limit (requests/minute)"
          description="Maximum API requests per minute per tenant"
          value={settings.api_rate_limit || '200'}
          onChange={v => updateSetting('api_rate_limit', v)}
          type="number"
        />
        <SettingField
          label="Auth Rate Limit (requests/15min)"
          description="Maximum login attempts per 15-minute window"
          value={settings.auth_rate_limit || '20'}
          onChange={v => updateSetting('auth_rate_limit', v)}
          type="number"
        />
      </Section>
    </div>
  );
}

function TwoFactorSection() {
  const [me, setMe] = useState(null);
  const [setup, setSetup] = useState(null);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);

  const loadMe = useCallback(async () => {
    try {
      const res = await api.get('/api/super-admin/me');
      setMe(res.data);
    } catch {
      setMe(null);
    }
  }, []);

  useEffect(() => { loadMe(); }, [loadMe]);

  const startSetup = async () => {
    try {
      setBusy(true);
      const res = await api.post('/api/super-admin/2fa/setup');
      setSetup(res.data);
      setToken('');
    } catch (e) {
      toast.error(e.response?.data?.error || 'Could not start 2FA setup');
    } finally {
      setBusy(false);
    }
  };

  const enable2fa = async () => {
    if (!setup?.secret || !token.trim()) {
      toast.error('Enter the code from your app');
      return;
    }
    try {
      setBusy(true);
      await api.post('/api/super-admin/2fa/enable', { secret: setup.secret, token: token.trim() });
      toast.success('Two-factor authentication enabled');
      setSetup(null);
      setToken('');
      loadMe();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Invalid code');
    } finally {
      setBusy(false);
    }
  };

  const disable2fa = async () => {
    if (!window.confirm('Disable two-factor authentication for this account?')) return;
    try {
      setBusy(true);
      await api.post('/api/super-admin/2fa/disable');
      toast.success('2FA disabled');
      setSetup(null);
      loadMe();
    } catch {
      toast.error('Failed to disable 2FA');
    } finally {
      setBusy(false);
    }
  };

  const qrUrl = setup?.otpauth_url
    ? `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(setup.otpauth_url)}`
    : null;

  return (
    <Section title="Security — two-factor authentication" icon={KeyRound}>
      <p className="text-sm text-gray-500 mb-4">
        Require an authenticator app (TOTP) in addition to your password. Recommended for compliance and enterprise buyers.
      </p>
      {!me ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : me.totp_enabled ? (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            <Smartphone size={16} /> 2FA is enabled
          </span>
          <button
            type="button"
            onClick={disable2fa}
            disabled={busy}
            className="px-4 py-2 text-sm border border-red-200 text-red-700 rounded-lg hover:bg-red-50 disabled:opacity-50"
          >
            Disable 2FA
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {!setup ? (
            <button
              type="button"
              onClick={startSetup}
              disabled={busy}
              className="px-4 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Shield size={14} />}
              Set up authenticator
            </button>
          ) : (
            <div className="grid sm:grid-cols-2 gap-6 items-start">
              <div>
                {qrUrl && (
                  <img src={qrUrl} alt="QR code" className="rounded-lg border border-gray-200 bg-white p-2 w-[196px] h-[196px]" />
                )}
                <p className="text-xs text-gray-500 mt-2">Scan with Google Authenticator, 1Password, Authy, etc.</p>
              </div>
              <div className="space-y-3 max-w-sm">
                <div>
                  <p className="text-xs font-medium text-gray-500 uppercase">Manual entry secret</p>
                  <code className="text-xs break-all block mt-1 p-2 bg-gray-50 rounded border border-gray-200">{setup.secret}</code>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Verification code</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={token}
                    onChange={(e) => setToken(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg tracking-widest"
                    placeholder="000000"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={enable2fa}
                    disabled={busy}
                    className="px-4 py-2 text-sm bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Confirm & enable
                  </button>
                  <button
                    type="button"
                    onClick={() => { setSetup(null); setToken(''); }}
                    className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

function Section({ title, icon: Icon, children }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      <div className="flex items-center gap-2 mb-4">
        <Icon size={18} className="text-gray-400" />
        <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider">{title}</h3>
      </div>
      <div className="space-y-4">
        {children}
      </div>
    </div>
  );
}

function SettingField({ label, description, value, onChange, type = 'text' }) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      {description && <p className="text-xs text-gray-400 mb-1.5">{description}</p>}
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
      />
    </div>
  );
}

export default SettingsPage;
