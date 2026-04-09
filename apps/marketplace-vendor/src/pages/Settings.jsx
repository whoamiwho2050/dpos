import { useState } from 'react';
import { Settings as SettingsIcon, Bell, Mail, Smartphone, Save } from 'lucide-react';

export default function Settings() {
  const [prefs, setPrefs] = useState({
    email_new_order: true,
    email_new_redemption: false,
    email_new_review: true,
    email_weekly_report: true,
    push_new_order: true,
    push_new_redemption: true,
    push_new_review: false,
    push_low_stock: true,
  });
  const [saved, setSaved] = useState(false);

  const toggle = (key) => {
    setPrefs((prev) => ({ ...prev, [key]: !prev[key] }));
    setSaved(false);
  };

  const handleSave = () => {
    // In a real app, this would call an API
    // For now, just show saved state
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  const NotifToggle = ({ label, prefKey }) => (
    <div className="flex items-center justify-between rounded-lg bg-gray-50 px-4 py-3">
      <span className="text-sm text-gray-700">{label}</span>
      <div
        className={`relative h-6 w-11 cursor-pointer rounded-full transition ${prefs[prefKey] ? 'bg-brand' : 'bg-gray-300'}`}
        onClick={() => toggle(prefKey)}
      >
        <div className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${prefs[prefKey] ? 'left-[22px]' : 'left-0.5'}`} />
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="mt-1 text-sm text-gray-500">Configure your notification preferences</p>
      </div>

      {/* Email Notifications */}
      <div className="card">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-gray-900">
          <Mail size={20} className="text-gray-400" />
          Email Notifications
        </h2>
        <div className="space-y-2">
          <NotifToggle label="New takeaway order" prefKey="email_new_order" />
          <NotifToggle label="New redemption" prefKey="email_new_redemption" />
          <NotifToggle label="New customer review" prefKey="email_new_review" />
          <NotifToggle label="Weekly performance report" prefKey="email_weekly_report" />
        </div>
      </div>

      {/* Push Notifications */}
      <div className="card">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-gray-900">
          <Smartphone size={20} className="text-gray-400" />
          Push Notifications
        </h2>
        <div className="space-y-2">
          <NotifToggle label="New takeaway order" prefKey="push_new_order" />
          <NotifToggle label="New redemption" prefKey="push_new_redemption" />
          <NotifToggle label="New customer review" prefKey="push_new_review" />
          <NotifToggle label="Low stock / 86'd items" prefKey="push_low_stock" />
        </div>
      </div>

      {/* General */}
      <div className="card">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-gray-900">
          <SettingsIcon size={20} className="text-gray-400" />
          General
        </h2>
        <div className="space-y-4">
          <div>
            <label className="label">Timezone</label>
            <select className="input w-64">
              <option value="Australia/Melbourne">Australia/Melbourne (AEST)</option>
              <option value="Australia/Sydney">Australia/Sydney (AEST)</option>
              <option value="Australia/Brisbane">Australia/Brisbane (AEST)</option>
              <option value="Australia/Perth">Australia/Perth (AWST)</option>
              <option value="Australia/Adelaide">Australia/Adelaide (ACST)</option>
            </select>
          </div>
          <div>
            <label className="label">Currency</label>
            <select className="input w-64" disabled>
              <option value="AUD">AUD - Australian Dollar</option>
            </select>
            <p className="mt-1 text-xs text-gray-400">Currency cannot be changed after account creation</p>
          </div>
        </div>
      </div>

      {/* Save */}
      <div className="flex items-center gap-4">
        <button onClick={handleSave} className="btn-primary">
          <Save size={16} />
          Save Settings
        </button>
        {saved && (
          <span className="text-sm font-medium text-green-600">Settings saved!</span>
        )}
      </div>
    </div>
  );
}
