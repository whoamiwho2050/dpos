import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useMarketplaceAdmin } from '../../hooks/useMarketplaceAdmin';
import { ArrowLeft, ArrowRight, Check, Store, Loader2, Copy } from 'lucide-react';
import toast from 'react-hot-toast';

const STEPS = [
  { id: 'review', label: 'Review' },
  { id: 'setup', label: 'Setup' },
  { id: 'confirm', label: 'Confirm' },
];

const TIMEZONES = [
  { value: 'Australia/Melbourne', label: 'Melbourne (AEST/AEDT)' },
  { value: 'Australia/Sydney', label: 'Sydney (AEST/AEDT)' },
  { value: 'Australia/Brisbane', label: 'Brisbane (AEST)' },
  { value: 'Australia/Perth', label: 'Perth (AWST)' },
  { value: 'Australia/Adelaide', label: 'Adelaide (ACST/ACDT)' },
];

const PLANS = [
  { value: 'starter', label: 'Starter' },
  { value: 'pro', label: 'Pro' },
  { value: 'enterprise', label: 'Enterprise' },
];

function UpgradeWizard() {
  const { venueId } = useParams();
  const navigate = useNavigate();
  const { getVendor, upgradeVendor } = useMarketplaceAdmin();

  const [step, setStep] = useState(0);
  const [vendor, setVendor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [upgrading, setUpgrading] = useState(false);
  const [result, setResult] = useState(null);

  const [form, setForm] = useState({
    business_name: '',
    plan: 'starter',
    admin_email: '',
    timezone: 'Australia/Melbourne',
    import_menu: true,
  });

  useEffect(() => {
    const fetchVendor = async () => {
      try {
        setLoading(true);
        const res = await getVendor(venueId);
        const v = res.data?.vendor || res.data;
        setVendor(v);
        setForm(prev => ({
          ...prev,
          business_name: v.business_name || v.name || '',
          admin_email: v.email || v.contact_email || '',
        }));
      } catch (err) {
        toast.error('Failed to load vendor details');
      } finally {
        setLoading(false);
      }
    };
    fetchVendor();
  }, [venueId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleUpgrade = async () => {
    try {
      setUpgrading(true);
      const res = await upgradeVendor({
        venue_id: venueId,
        plan: form.plan,
        timezone: form.timezone,
        import_menu: form.import_menu,
      });
      setResult(res.data);
      toast.success('Vendor upgraded successfully!');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Upgrade failed');
    } finally {
      setUpgrading(false);
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text).then(() => toast.success('Copied!'));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 size={28} className="animate-spin text-teal-600" />
      </div>
    );
  }

  // Success screen
  if (result) {
    return (
      <div className="max-w-2xl mx-auto">
        <div className="bg-white rounded-xl border border-gray-200 p-8 text-center">
          <div className="w-16 h-16 rounded-full bg-teal-100 flex items-center justify-center mx-auto mb-4">
            <Check size={32} className="text-teal-600" />
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-1">Upgrade Complete!</h2>
          <p className="text-gray-500 text-sm mb-6">The vendor has been successfully upgraded to a POS tenant.</p>

          <div className="text-left space-y-3 mb-6">
            <div className="bg-gray-50 rounded-lg p-4 grid grid-cols-2 gap-3">
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider">Tenant ID</p>
                <p className="text-sm font-semibold text-gray-900 mt-0.5">{result.tenant_id}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider">Admin Email</p>
                <p className="text-sm font-semibold text-gray-900 mt-0.5">{result.admin_email || form.admin_email}</p>
              </div>
            </div>

            {result.temp_password && (
              <div className="border border-amber-200 bg-amber-50 rounded-lg p-4">
                <p className="text-xs font-semibold text-amber-700 uppercase tracking-wider mb-2">Temporary Password</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-sm font-mono bg-white border border-amber-200 rounded px-3 py-2 text-gray-900 break-all">
                    {result.temp_password}
                  </code>
                  <button
                    onClick={() => copyToClipboard(result.temp_password)}
                    className="p-2 hover:bg-amber-100 rounded-lg transition-colors text-amber-700 flex-shrink-0"
                    title="Copy password"
                  >
                    <Copy size={16} />
                  </button>
                </div>
                <p className="text-xs text-amber-600 mt-2">Share this with the vendor. They should change it on first login.</p>
              </div>
            )}

            {result.menu_import && (
              <div className="border border-teal-200 bg-teal-50 rounded-lg p-4">
                <p className="text-xs font-semibold text-teal-700 uppercase tracking-wider mb-2">Menu Import Stats</p>
                <div className="grid grid-cols-3 gap-3">
                  {result.menu_import.items_imported != null && (
                    <div className="text-center">
                      <p className="text-xl font-bold text-teal-700">{result.menu_import.items_imported}</p>
                      <p className="text-xs text-teal-600">Items</p>
                    </div>
                  )}
                  {result.menu_import.categories_imported != null && (
                    <div className="text-center">
                      <p className="text-xl font-bold text-teal-700">{result.menu_import.categories_imported}</p>
                      <p className="text-xs text-teal-600">Categories</p>
                    </div>
                  )}
                  {result.menu_import.modifiers_imported != null && (
                    <div className="text-center">
                      <p className="text-xl font-bold text-teal-700">{result.menu_import.modifiers_imported}</p>
                      <p className="text-xs text-teal-600">Modifiers</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => navigate(`/super-admin/tenants/${result.tenant_id}`)}
            className="w-full py-3 bg-teal-600 text-white rounded-lg hover:bg-teal-700 font-medium transition-colors flex items-center justify-center gap-2"
          >
            <Store size={18} />
            Go to Tenant
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button
          onClick={() => navigate('/super-admin/marketplace')}
          className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
        >
          <ArrowLeft size={18} />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Upgrade Vendor to POS</h1>
          <p className="text-sm text-gray-500">Convert a standalone marketplace vendor into a full POS tenant</p>
        </div>
      </div>

      {/* Step Indicator */}
      <div className="flex items-center mb-8">
        {STEPS.map((s, i) => {
          const isActive = i === step;
          const isDone = i < step;
          return (
            <React.Fragment key={s.id}>
              {i > 0 && (
                <div className={`flex-1 h-0.5 mx-2 ${isDone ? 'bg-teal-500' : 'bg-gray-200'}`} />
              )}
              <div className="flex items-center gap-2">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all ${
                    isDone
                      ? 'bg-teal-500 text-white'
                      : isActive
                      ? 'bg-teal-600 text-white ring-4 ring-teal-100'
                      : 'bg-gray-200 text-gray-400'
                  }`}
                >
                  {isDone ? <Check size={14} /> : i + 1}
                </div>
                <span
                  className={`text-sm font-medium ${
                    isActive ? 'text-teal-700' : isDone ? 'text-teal-600' : 'text-gray-400'
                  }`}
                >
                  {s.label}
                </span>
              </div>
            </React.Fragment>
          );
        })}
      </div>

      {/* Step Content */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        {step === 0 && <ReviewStep vendor={vendor} />}
        {step === 1 && <SetupStep form={form} setForm={setForm} vendor={vendor} />}
        {step === 2 && <ConfirmStep form={form} setForm={setForm} upgrading={upgrading} onUpgrade={handleUpgrade} />}
      </div>

      {/* Navigation — hidden on step 2 since Confirm has its own button */}
      {step < 2 && (
        <div className="flex items-center justify-between mt-6">
          <button
            onClick={() => setStep(s => Math.max(s - 1, 0))}
            disabled={step === 0}
            className="px-4 py-2 text-sm text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 transition-colors"
          >
            <ArrowLeft size={16} /> Back
          </button>
          <button
            onClick={() => setStep(s => Math.min(s + 1, STEPS.length - 1))}
            className="px-4 py-2 text-sm bg-teal-600 text-white rounded-lg hover:bg-teal-700 flex items-center gap-2 transition-colors"
          >
            Next <ArrowRight size={16} />
          </button>
        </div>
      )}

      {step === 2 && (
        <div className="flex items-center justify-start mt-6">
          <button
            onClick={() => setStep(1)}
            className="px-4 py-2 text-sm text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 flex items-center gap-2 transition-colors"
          >
            <ArrowLeft size={16} /> Back
          </button>
        </div>
      )}
    </div>
  );
}

function ReviewStep({ vendor }) {
  if (!vendor) {
    return (
      <div className="flex items-center justify-center py-12 text-gray-400">
        <Loader2 size={20} className="animate-spin mr-2" />
        Loading vendor data...
      </div>
    );
  }

  const stats = [
    { label: 'Offers', value: vendor.offer_count ?? vendor.offers_count ?? 0 },
    { label: 'Listings', value: vendor.listing_count ?? vendor.listings_count ?? 0 },
    { label: 'Redemptions', value: vendor.redemption_count ?? vendor.redemptions_count ?? 0 },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">Step 1 — Review Vendor</h2>
        <p className="text-sm text-gray-500 mt-0.5">Review the vendor's current marketplace data before upgrading.</p>
      </div>

      <div className="flex items-center gap-4 p-4 bg-gray-50 rounded-lg">
        <div className="w-12 h-12 rounded-full bg-teal-100 flex items-center justify-center flex-shrink-0">
          <Store size={22} className="text-teal-600" />
        </div>
        <div>
          <p className="text-base font-semibold text-gray-900">{vendor.business_name || vendor.name}</p>
          <p className="text-sm text-gray-500">{vendor.email || vendor.contact_email}</p>
          {vendor.city && <p className="text-xs text-gray-400 mt-0.5">{vendor.city}</p>}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {stats.map(stat => (
          <div key={stat.label} className="text-center p-4 border border-gray-100 rounded-lg bg-gray-50">
            <p className="text-2xl font-bold text-gray-900">{stat.value}</p>
            <p className="text-xs text-gray-500 mt-0.5">{stat.label}</p>
          </div>
        ))}
      </div>

      <div className="border border-amber-200 bg-amber-50 rounded-lg p-4 text-sm text-amber-800">
        <strong className="font-semibold">Important:</strong> Upgrading will create a new POS tenant linked to this vendor account.
        The vendor will retain their marketplace presence and gain full POS capabilities.
      </div>
    </div>
  );
}

function SetupStep({ form, setForm, vendor }) {
  const update = (field, value) => setForm(prev => ({ ...prev, [field]: value }));

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">Step 2 — POS Tenant Setup</h2>
        <p className="text-sm text-gray-500 mt-0.5">Configure the new POS tenant that will be linked to this vendor.</p>
      </div>

      <div className="grid grid-cols-1 gap-4">
        <Field label="Business Name" required>
          <input
            type="text"
            value={form.business_name}
            onChange={e => update('business_name', e.target.value)}
            className={inputClass()}
            placeholder="Business name"
          />
        </Field>

        <Field label="Plan" required>
          <select
            value={form.plan}
            onChange={e => update('plan', e.target.value)}
            className={inputClass()}
          >
            {PLANS.map(p => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </Field>

        <Field label="Admin Email" required>
          <input
            type="email"
            value={form.admin_email}
            onChange={e => update('admin_email', e.target.value)}
            className={inputClass()}
            placeholder="admin@business.com"
          />
          {vendor?.email && form.admin_email !== vendor.email && (
            <p className="text-xs text-gray-400 mt-1">
              Pre-filled from vendor email: {vendor.email}
            </p>
          )}
        </Field>

        <Field label="Timezone" required>
          <select
            value={form.timezone}
            onChange={e => update('timezone', e.target.value)}
            className={inputClass()}
          >
            {TIMEZONES.map(tz => (
              <option key={tz.value} value={tz.value}>{tz.label}</option>
            ))}
          </select>
        </Field>
      </div>
    </div>
  );
}

function ConfirmStep({ form, setForm, upgrading, onUpgrade }) {
  const planLabel = PLANS.find(p => p.value === form.plan)?.label || form.plan;
  const timezoneLabel = TIMEZONES.find(tz => tz.value === form.timezone)?.label || form.timezone;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">Step 3 — Confirm & Create</h2>
        <p className="text-sm text-gray-500 mt-0.5">Review the details below before creating the POS tenant.</p>
      </div>

      <div className="border border-gray-100 rounded-lg p-4 space-y-3">
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">What will be created</h3>
        <div className="grid grid-cols-2 gap-3">
          <SummaryItem label="Business Name" value={form.business_name} />
          <SummaryItem label="Plan" value={planLabel} />
          <SummaryItem label="Admin Email" value={form.admin_email} />
          <SummaryItem label="Timezone" value={timezoneLabel} />
        </div>
      </div>

      <label className="flex items-start gap-3 cursor-pointer p-4 border border-teal-200 bg-teal-50 rounded-lg hover:bg-teal-100 transition-colors">
        <input
          type="checkbox"
          checked={form.import_menu}
          onChange={e => setForm(prev => ({ ...prev, import_menu: e.target.checked }))}
          className="mt-0.5 h-4 w-4 text-teal-600 border-gray-300 rounded"
        />
        <div>
          <p className="text-sm font-semibold text-gray-900">Import marketplace menu into POS</p>
          <p className="text-xs text-gray-600 mt-0.5">
            Automatically import this vendor's marketplace listings as POS menu items. You can edit or extend them after upgrade.
          </p>
        </div>
      </label>

      <button
        onClick={onUpgrade}
        disabled={upgrading || !form.business_name || !form.admin_email}
        className="w-full py-3 bg-teal-600 text-white rounded-lg hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed font-medium transition-colors flex items-center justify-center gap-2"
      >
        {upgrading ? (
          <>
            <Loader2 size={18} className="animate-spin" />
            Creating tenant...
          </>
        ) : (
          <>
            <Check size={18} />
            Create & Link
          </>
        )}
      </button>
    </div>
  );
}

function Field({ label, children, required }) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      {children}
    </div>
  );
}

function SummaryItem({ label, value }) {
  return (
    <div>
      <p className="text-xs text-gray-400">{label}</p>
      <p className="text-sm font-medium text-gray-900">{value || <span className="text-gray-300 italic">—</span>}</p>
    </div>
  );
}

const inputClass = () =>
  'w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent';

export default UpgradeWizard;
