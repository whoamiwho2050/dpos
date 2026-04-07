import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { LANGUAGES } from '../i18n';
import {
  Settings as SettingsIcon, Lock, Save, ChevronRight,
  Building2, Globe, DollarSign, Clock, Languages, Database, Loader2
} from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';
import api from '../api';

function Settings() {
  const { i18n, t } = useTranslation();
  const [activeTab, setActiveTab] = useState('general');
  const [loading, setLoading] = useState(true);

  // General settings
  const [settings, setSettings] = useState({});
  const [settingsDirty, setSettingsDirty] = useState(false);

  const loadSettings = useCallback(async () => {
    try {
      const res = await api.get('/settings');
      setSettings(res.data || {});
    } catch (err) {
      console.error('Error loading settings:', err);
    }
  }, []);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      await loadSettings();
      setLoading(false);
    };
    load();
  }, [loadSettings]);

  // ====== GENERAL SETTINGS ======
  const handleSettingChange = (key, value) => {
    setSettings(prev => ({ ...prev, [key]: value }));
    setSettingsDirty(true);
  };

  const saveSettings = async () => {
    try {
      await api.put('/settings', settings);
      toast.success('Settings saved successfully');
      setSettingsDirty(false);
    } catch (err) {
      toast.error('Error saving settings');
    }
  };

  const [seedLoading, setSeedLoading] = useState(false);
  const handleImportSeedData = async () => {
    if (!window.confirm(
      'This will import comprehensive demo data including menu items, stock, recipes, tables, customers, orders, and more.\n\nThis is intended for demos and testing. Continue?'
    )) return;
    setSeedLoading(true);
    try {
      const res = await api.post('/tenant/import-seed-data', { includeOrders: true, includeCustomers: true });
      const s = res.data.summary;
      toast.success(
        `Demo data imported! ${s.menuItems || 0} menu items, ${s.stockItems || 0} stock items, ${s.producedItems || 0} prep recipes, ${s.orders || 0} orders.`,
        { duration: 6000 }
      );
    } catch (err) {
      toast.error(err.response?.data?.error || 'Import failed');
    }
    setSeedLoading(false);
  };

  const tabs = [
    { id: 'general', label: 'General', icon: SettingsIcon },
    { id: 'online-ordering', label: 'Online Ordering', icon: Globe },
    { id: 'security', label: 'Security', icon: Lock },
    { id: 'demo-data', label: 'Demo Data', icon: Database },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Spinner size="xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-200">
        <nav className="flex gap-1" aria-label="Tabs">
          {tabs.map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`
                  flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors
                  ${activeTab === tab.id
                    ? 'border-primary-500 text-primary-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                  }
                `}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* ====== GENERAL TAB ====== */}
      {activeTab === 'general' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <Card.Header>
              <Card.Title className="flex items-center gap-2">
                <Building2 className="w-5 h-5" />
                Restaurant Info
              </Card.Title>
            </Card.Header>
            <Card.Content>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Restaurant Name</label>
                  <input type="text" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                    value={settings.restaurant_name || ''}
                    onChange={e => handleSettingChange('restaurant_name', e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Address</label>
                  <textarea className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent" rows={2}
                    value={settings.restaurant_address || ''}
                    onChange={e => handleSettingChange('restaurant_address', e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
                  <input type="text" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                    value={settings.restaurant_phone || ''}
                    onChange={e => handleSettingChange('restaurant_phone', e.target.value)}
                  />
                </div>
              </div>
            </Card.Content>
          </Card>

          <Card>
            <Card.Header>
              <Card.Title className="flex items-center gap-2">
                <Globe className="w-5 h-5" />
                Regional & Tax
              </Card.Title>
            </Card.Header>
            <Card.Content>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Currency</label>
                    <select className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                      value={settings.currency || 'NZD'}
                      onChange={e => handleSettingChange('currency', e.target.value)}
                    >
                      <option value="NZD">NZD - New Zealand Dollar</option>
                      <option value="AUD">AUD - Australian Dollar</option>
                      <option value="USD">USD - US Dollar</option>
                      <option value="GBP">GBP - British Pound</option>
                      <option value="EUR">EUR - Euro</option>
                      <option value="INR">INR - Indian Rupee</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Currency Symbol</label>
                    <input type="text" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                      value={settings.currency_symbol || '$'}
                      onChange={e => handleSettingChange('currency_symbol', e.target.value)}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Tax Rate (%)</label>
                    <input type="number" step="0.5" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                      value={settings.tax_rate || '15'}
                      onChange={e => handleSettingChange('tax_rate', e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Timezone</label>
                    <select className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                      value={settings.timezone || 'Pacific/Auckland'}
                      onChange={e => handleSettingChange('timezone', e.target.value)}
                    >
                      <option value="Pacific/Auckland">Pacific/Auckland</option>
                      <option value="Australia/Sydney">Australia/Sydney</option>
                      <option value="Australia/Melbourne">Australia/Melbourne</option>
                      <option value="America/New_York">America/New_York</option>
                      <option value="America/Los_Angeles">America/Los_Angeles</option>
                      <option value="Europe/London">Europe/London</option>
                      <option value="Asia/Kolkata">Asia/Kolkata</option>
                    </select>
                  </div>
                </div>
              </div>
            </Card.Content>
          </Card>

          <Card>
            <Card.Header>
              <Card.Title className="flex items-center gap-2">
                <Languages className="w-5 h-5" />
                {t('settings.language')}
              </Card.Title>
            </Card.Header>
            <Card.Content>
              <div className="space-y-3">
                {LANGUAGES.map((lang) => (
                  <button
                    key={lang.code}
                    onClick={() => {
                      i18n.changeLanguage(lang.code);
                      localStorage.setItem('tkawa_language', lang.code);
                    }}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg border-2 transition-all ${
                      lang.code === i18n.language
                        ? 'border-primary-500 bg-primary-50 text-primary-700'
                        : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                    }`}
                  >
                    <span className="text-2xl">{lang.flag}</span>
                    <span className="font-medium">{lang.name}</span>
                    {lang.code === i18n.language && (
                      <span className="ml-auto text-primary-600 font-bold">✓</span>
                    )}
                  </button>
                ))}
              </div>
            </Card.Content>
          </Card>

          <Card className="lg:col-span-2">
            <Card.Header>
              <Card.Title className="flex items-center gap-2">
                <DollarSign className="w-5 h-5" />
                Receipt Settings
              </Card.Title>
            </Card.Header>
            <Card.Content>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Receipt Header</label>
                  <textarea className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent" rows={2}
                    value={settings.receipt_header || ''}
                    onChange={e => handleSettingChange('receipt_header', e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Receipt Footer</label>
                  <textarea className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent" rows={2}
                    value={settings.receipt_footer || ''}
                    onChange={e => handleSettingChange('receipt_footer', e.target.value)}
                  />
                </div>
              </div>
            </Card.Content>
          </Card>

          {settingsDirty && (
            <div className="lg:col-span-2 flex justify-end">
              <Button onClick={saveSettings}>
                <Save className="w-4 h-4 mr-2" />
                Save Settings
              </Button>
            </div>
          )}
        </div>
      )}

      {/* ====== ONLINE ORDERING TAB ====== */}
      {activeTab === 'online-ordering' && (
        <div className="space-y-6">
          {/* Order Types */}
          <Card>
            <div className="p-5 border-b border-gray-100">
              <h3 className="font-bold text-gray-900 flex items-center gap-2"><Globe size={18} className="text-primary-600" /> Order Types</h3>
              <p className="text-sm text-gray-500 mt-1">Choose which order types are available to customers</p>
            </div>
            <div className="p-5 space-y-4">
              {[
                { key: 'order_type_dine_in_enabled', label: 'Dine-In', desc: 'Customers eat at the restaurant' },
                { key: 'order_type_takeaway_enabled', label: 'Takeaway / Pickup', desc: 'Customers pick up their order' },
                { key: 'order_type_delivery_enabled', label: 'Delivery', desc: 'Orders delivered to customers' },
              ].map(opt => (
                <label key={opt.key} className="flex items-center justify-between cursor-pointer">
                  <div>
                    <span className="font-medium text-gray-800">{opt.label}</span>
                    <p className="text-xs text-gray-500">{opt.desc}</p>
                  </div>
                  <input type="checkbox" checked={settings[opt.key] !== 'false'}
                    onChange={e => { setSettings({ ...settings, [opt.key]: e.target.checked ? 'true' : 'false' }); setSettingsDirty(true); }}
                    className="w-5 h-5 text-primary-600 rounded" />
                </label>
              ))}
            </div>
          </Card>

          {/* Payment Methods */}
          <Card>
            <div className="p-5 border-b border-gray-100">
              <h3 className="font-bold text-gray-900 flex items-center gap-2"><DollarSign size={18} className="text-green-600" /> Payment Methods</h3>
              <p className="text-sm text-gray-500 mt-1">Control which payment options are shown to customers</p>
            </div>
            <div className="p-5 space-y-4">
              {[
                { key: 'payment_method_cash_enabled', label: 'Cash / Pay at Counter' },
                { key: 'payment_method_card_enabled', label: 'Card (POS Terminal)' },
                { key: 'payment_method_online_enabled', label: 'Online Payment (Stripe)' },
              ].map(opt => (
                <label key={opt.key} className="flex items-center justify-between cursor-pointer">
                  <span className="font-medium text-gray-800">{opt.label}</span>
                  <input type="checkbox" checked={settings[opt.key] !== 'false'}
                    onChange={e => { setSettings({ ...settings, [opt.key]: e.target.checked ? 'true' : 'false' }); setSettingsDirty(true); }}
                    className="w-5 h-5 text-primary-600 rounded" />
                </label>
              ))}
            </div>
          </Card>

          {/* Table Ordering */}
          {settings.order_type_dine_in_enabled !== 'false' && (
            <Card>
              <div className="p-5 border-b border-gray-100">
                <h3 className="font-bold text-gray-900 flex items-center gap-2"><Building2 size={18} className="text-blue-600" /> Table Ordering</h3>
                <p className="text-sm text-gray-500 mt-1">How customers identify their table for dine-in</p>
              </div>
              <div className="p-5 space-y-3">
                {[
                  { value: 'both', label: 'Manual entry + QR scan', desc: 'Customers can type table number or scan QR' },
                  { value: 'qr_only', label: 'QR scan only', desc: 'Customers must scan the table QR code' },
                  { value: 'manual', label: 'Manual entry only', desc: 'Customers type their table number' },
                ].map(opt => (
                  <label key={opt.value} className="flex items-center gap-3 cursor-pointer p-3 rounded-xl hover:bg-gray-50 transition-colors">
                    <input type="radio" name="table_ordering_mode" value={opt.value}
                      checked={(settings.table_ordering_mode || 'both') === opt.value}
                      onChange={() => { setSettings({ ...settings, table_ordering_mode: opt.value }); setSettingsDirty(true); }}
                      className="w-4 h-4 text-primary-600" />
                    <div>
                      <span className="font-medium text-gray-800">{opt.label}</span>
                      <p className="text-xs text-gray-500">{opt.desc}</p>
                    </div>
                  </label>
                ))}
              </div>
            </Card>
          )}

          {/* Upsell & Recommendations */}
          <Card>
            <div className="p-5 border-b border-gray-100">
              <h3 className="font-bold text-gray-900 flex items-center gap-2"><ChevronRight size={18} className="text-amber-600" /> Upsell & Recommendations</h3>
              <p className="text-sm text-gray-500 mt-1">Configure product suggestions and pairing features</p>
            </div>
            <div className="p-5 space-y-4">
              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <span className="font-medium text-gray-800">Enable upselling</span>
                  <p className="text-xs text-gray-500">Show "You might also like" after adding items</p>
                </div>
                <input type="checkbox" checked={settings.upsell_enabled !== 'false'}
                  onChange={e => { setSettings({ ...settings, upsell_enabled: e.target.checked ? 'true' : 'false' }); setSettingsDirty(true); }}
                  className="w-5 h-5 text-primary-600 rounded" />
              </label>

              {settings.upsell_enabled !== 'false' && (
                <>
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-medium text-gray-800 text-sm">Max upsell items</span>
                      <p className="text-xs text-gray-500">Number of suggestions shown (1-10)</p>
                    </div>
                    <input type="number" min="1" max="10" value={settings.upsell_max_items || '5'}
                      onChange={e => { setSettings({ ...settings, upsell_max_items: e.target.value }); setSettingsDirty(true); }}
                      className="w-16 px-2 py-1.5 border border-gray-200 rounded-lg text-center text-sm" />
                  </div>

                  <label className="flex items-center justify-between cursor-pointer">
                    <div>
                      <span className="font-medium text-gray-800">Cart upsells</span>
                      <p className="text-xs text-gray-500">Show suggestions in checkout before placing order</p>
                    </div>
                    <input type="checkbox" checked={settings.upsell_cart_enabled !== 'false'}
                      onChange={e => { setSettings({ ...settings, upsell_cart_enabled: e.target.checked ? 'true' : 'false' }); setSettingsDirty(true); }}
                      className="w-5 h-5 text-primary-600 rounded" />
                  </label>

                  <label className="flex items-center justify-between cursor-pointer">
                    <div>
                      <span className="font-medium text-gray-800">Dine-in pairing suggestions</span>
                      <p className="text-xs text-gray-500">Wine & food pairing cards for dine-in customers</p>
                    </div>
                    <input type="checkbox" checked={settings.dine_in_pairing_enabled !== 'false'}
                      onChange={e => { setSettings({ ...settings, dine_in_pairing_enabled: e.target.checked ? 'true' : 'false' }); setSettingsDirty(true); }}
                      className="w-5 h-5 text-primary-600 rounded" />
                  </label>
                </>
              )}
            </div>
          </Card>

          {/* Save Button */}
          {settingsDirty && (
            <div className="flex justify-end">
              <Button onClick={saveSettings} icon={<Save size={16} />}>Save Settings</Button>
            </div>
          )}
        </div>
      )}

      {/* ====== SECURITY TAB ====== */}
      {activeTab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <Card.Header>
              <Card.Title className="flex items-center gap-2">
                <Lock className="w-5 h-5" />
                Password Policy
              </Card.Title>
            </Card.Header>
            <Card.Content>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Minimum Password Length</label>
                  <input type="number" min="4" max="32" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                    value={settings.min_password_length || '6'}
                    onChange={e => handleSettingChange('min_password_length', e.target.value)}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-sm font-medium text-gray-700">Force Password Change on First Login</span>
                    <p className="text-xs text-gray-500">New users must change their password</p>
                  </div>
                  <button
                    onClick={() => handleSettingChange('force_password_change', settings.force_password_change === 'true' ? 'false' : 'true')}
                    className={`relative w-11 h-6 rounded-full transition-colors ${
                      settings.force_password_change === 'true' ? 'bg-primary-600' : 'bg-gray-300'
                    }`}
                  >
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                      settings.force_password_change === 'true' ? 'translate-x-5' : ''
                    }`}></span>
                  </button>
                </div>
              </div>
            </Card.Content>
          </Card>

          <Card>
            <Card.Header>
              <Card.Title className="flex items-center gap-2">
                <Clock className="w-5 h-5" />
                Session Settings
              </Card.Title>
            </Card.Header>
            <Card.Content>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Session Timeout (minutes)</label>
                  <input type="number" min="15" max="1440" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                    value={settings.session_timeout_minutes || '480'}
                    onChange={e => handleSettingChange('session_timeout_minutes', e.target.value)}
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Users will be logged out after this period of inactivity. Current: {Math.floor((settings.session_timeout_minutes || 480) / 60)}h {(settings.session_timeout_minutes || 480) % 60}m
                  </p>
                </div>
              </div>
            </Card.Content>
          </Card>

          {settingsDirty && (
            <div className="lg:col-span-2 flex justify-end">
              <Button onClick={saveSettings}>
                <Save className="w-4 h-4 mr-2" />
                Save Security Settings
              </Button>
            </div>
          )}
        </div>
      )}

      {activeTab === 'demo-data' && (
        <div className="space-y-6">
          <Card>
            <div className="p-6">
              <h3 className="text-lg font-semibold mb-2">Import Demo Data</h3>
              <p className="text-sm text-gray-600 mb-4">
                Import a comprehensive set of realistic restaurant data to explore all features of the system.
                This is perfect for demos, staff training, or getting started quickly with a fully populated venue.
              </p>

              <div className="bg-gray-50 rounded-lg p-4 mb-4">
                <h4 className="font-medium text-sm mb-2">What gets imported:</h4>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-gray-600">
                  <div>40+ menu items across 12 categories</div>
                  <div>50+ raw stock ingredients with suppliers</div>
                  <div>15 prep recipes with full BOM chains</div>
                  <div>60+ bill of materials entries</div>
                  <div>17 tables across 4 restaurant areas</div>
                  <div>6 kitchen stations + 4 print stations</div>
                  <div>10 suppliers with contact details</div>
                  <div>7 modifier groups with 28 modifiers</div>
                  <div>6 discount codes</div>
                  <div>5 courses (amuse to coffee)</div>
                  <div>4 delivery zones</div>
                  <div>5 daily specials</div>
                  <div>10 menu item recommendations</div>
                  <div>3 checklist templates with items</div>
                  <div>10 customers with loyalty tiers</div>
                  <div>8 sample orders with payments</div>
                  <div>5 gift cards</div>
                  <div>Staff schedules for 7 days</div>
                  <div>8 staff users with varied roles</div>
                  <div>4 POS terminals</div>
                </div>
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">
                <p className="text-xs text-amber-800">
                  <strong>Note:</strong> Demo data can only be imported once per venue. This action cannot be undone.
                  If you need to reset, contact support.
                </p>
              </div>

              <Button onClick={handleImportSeedData} disabled={seedLoading}>
                {seedLoading ? (
                  <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Importing Demo Data...</>
                ) : (
                  <><Database className="w-4 h-4 mr-2" /> Import Demo Data</>
                )}
              </Button>
            </div>
          </Card>
        </div>
      )}

    </div>
  );
}

export default Settings;
