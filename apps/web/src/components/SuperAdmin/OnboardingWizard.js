import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { superAdminApi as api } from '../../api';
import toast from 'react-hot-toast';
import {
  Building2, CreditCard, User, Settings, CheckCircle,
  ArrowLeft, ArrowRight, Loader2, Check, X
} from 'lucide-react';

const STEPS = [
  { id: 'business', label: 'Business Info', icon: Building2 },
  { id: 'plan', label: 'Plan', icon: CreditCard },
  { id: 'owner', label: 'Owner Account', icon: User },
  { id: 'config', label: 'Configuration', icon: Settings },
  { id: 'review', label: 'Review & Create', icon: CheckCircle },
];

const PLANS = [
  {
    id: 'basic', name: 'Basic', price: '$29/mo',
    features: ['2 Users', '500 Orders/mo', '100 Menu Items', '20 Tables', 'Email Support'],
  },
  {
    id: 'pro', name: 'Pro', price: '$79/mo', popular: true,
    features: ['10 Users', 'Unlimited Orders', 'Unlimited Menu', 'Unlimited Tables', 'Online Ordering', 'Loyalty Program', 'Priority Support'],
  },
  {
    id: 'enterprise', name: 'Enterprise', price: '$299/mo',
    features: ['Unlimited Users', 'Everything in Pro', 'API Access', 'Custom Domain', 'Dedicated Support', 'Custom Integrations'],
  },
];

const BUSINESS_TYPES = [
  { id: 'restaurant', label: 'Restaurant' },
  { id: 'cafe', label: 'Cafe' },
  { id: 'bar', label: 'Bar & Lounge' },
  { id: 'food_truck', label: 'Food Truck' },
  { id: 'bakery', label: 'Bakery' },
  { id: 'catering', label: 'Catering' },
  { id: 'other', label: 'Other' },
];

function OnboardingWizard() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    name: '',
    slug: '',
    contact_email: '',
    phone: '',
    address: '',
    business_type: 'restaurant',
    plan: 'basic',
    trial_days: 14,
    owner_email: '',
    owner_password: '',
    send_welcome_email: true,
    import_seed_data: false,
    currency: 'USD',
    timezone: 'UTC',
    tax_rate: 0,
  });
  const [errors, setErrors] = useState({});

  const updateForm = (field, value) => {
    setForm(prev => {
      const next = { ...prev, [field]: value };
      if (field === 'name' && !prev._slugEdited) {
        next.slug = value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      }
      return next;
    });
    setErrors(prev => ({ ...prev, [field]: undefined }));
  };

  const validateStep = () => {
    const errs = {};
    if (step === 0) {
      if (!form.name.trim()) errs.name = 'Required';
      if (!form.slug.trim()) errs.slug = 'Required';
      else if (!/^[a-z0-9-]+$/.test(form.slug)) errs.slug = 'Only lowercase, numbers, hyphens';
      if (!form.contact_email.trim()) errs.contact_email = 'Required';
    }
    if (step === 2) {
      if (!form.owner_email.trim()) errs.owner_email = 'Required';
      if (!form.owner_password || form.owner_password.length < 6) errs.owner_password = 'Min 6 characters';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const nextStep = () => {
    if (validateStep()) setStep(s => Math.min(s + 1, STEPS.length - 1));
  };
  const prevStep = () => setStep(s => Math.max(s - 1, 0));

  const handleCreate = async () => {
    try {
      setCreating(true);
      const res = await api.post('/api/saas/tenants', {
        name: form.name,
        slug: form.slug,
        email: form.owner_email,
        password: form.owner_password,
        plan: form.plan,
        trial_days: form.trial_days,
        business_type: form.business_type,
        phone: form.phone,
        address: form.address,
        contact_email: form.contact_email,
        currency: form.currency,
        timezone: form.timezone,
        tax_rate: parseFloat(form.tax_rate) || 0,
        send_welcome_email: form.send_welcome_email,
      });
      const tenantId = res.data.tenant_id;
      toast.success('Tenant created successfully!');

      // Import seed data if requested
      if (form.import_seed_data) {
        try {
          toast.loading('Importing demo data...', { id: 'seed-import' });
          const seedRes = await api.post(`/api/saas/tenants/${tenantId}/import-seed-data`, {
            includeOrders: true, includeCustomers: true,
          });
          const s = seedRes.data.summary;
          toast.success(
            `Demo data imported! ${s.menuItems || 0} menu items, ${s.stockItems || 0} stock items, ${s.orders || 0} orders.`,
            { id: 'seed-import', duration: 5000 }
          );
        } catch (seedErr) {
          toast.error('Tenant created but seed data import failed: ' + (seedErr.response?.data?.error || seedErr.message), { id: 'seed-import' });
        }
      }

      navigate(`/super-admin/tenants/${tenantId}`);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to create tenant');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate('/super-admin/tenants')} className="p-2 hover:bg-gray-100 rounded-lg">
          <ArrowLeft size={18} />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Create New Tenant</h1>
          <p className="text-sm text-gray-500">Onboard a new business to the platform</p>
        </div>
      </div>

      {/* Step Indicator */}
      <div className="flex items-center gap-1 mb-8">
        {STEPS.map((s, i) => {
          const Icon = s.icon;
          const isActive = i === step;
          const isDone = i < step;
          return (
            <React.Fragment key={s.id}>
              {i > 0 && <div className={`flex-1 h-0.5 ${isDone ? 'bg-indigo-500' : 'bg-gray-200'}`} />}
              <button
                onClick={() => i < step && setStep(i)}
                disabled={i > step}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  isActive ? 'bg-indigo-100 text-indigo-700' : isDone ? 'text-indigo-600 hover:bg-indigo-50' : 'text-gray-400'
                }`}
              >
                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                  isDone ? 'bg-indigo-500 text-white' : isActive ? 'bg-indigo-600 text-white' : 'bg-gray-200 text-gray-500'
                }`}>
                  {isDone ? <Check size={12} /> : i + 1}
                </div>
                <span className="hidden sm:inline">{s.label}</span>
              </button>
            </React.Fragment>
          );
        })}
      </div>

      {/* Step Content */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        {step === 0 && <BusinessInfoStep form={form} errors={errors} updateForm={updateForm} />}
        {step === 1 && <PlanStep form={form} updateForm={updateForm} />}
        {step === 2 && <OwnerStep form={form} errors={errors} updateForm={updateForm} />}
        {step === 3 && <ConfigStep form={form} updateForm={updateForm} />}
        {step === 4 && <ReviewStep form={form} onToggleSeedData={(val) => updateForm('import_seed_data', val)} />}
      </div>

      {/* Navigation */}
      <div className="flex items-center justify-between mt-6">
        <button
          onClick={prevStep}
          disabled={step === 0}
          className="px-4 py-2 text-sm text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
        >
          <ArrowLeft size={16} /> Back
        </button>
        {step < STEPS.length - 1 ? (
          <button
            onClick={nextStep}
            className="px-4 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center gap-2"
          >
            Next <ArrowRight size={16} />
          </button>
        ) : (
          <button
            onClick={handleCreate}
            disabled={creating}
            className="px-6 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
          >
            {creating ? <><Loader2 size={16} className="animate-spin" /> Creating...</> : <><CheckCircle size={16} /> Create Tenant</>}
          </button>
        )}
      </div>
    </div>
  );
}

function BusinessInfoStep({ form, errors, updateForm }) {
  const handleSlugChange = (value) => {
    updateForm('_slugEdited', true);
    updateForm('slug', value);
  };

  return (
    <div className="space-y-5">
      <h2 className="text-lg font-semibold text-gray-900">Business Information</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Field label="Business Name" error={errors.name} required>
          <input type="text" value={form.name} onChange={e => updateForm('name', e.target.value)} className={inputClass(errors.name)} placeholder="My Restaurant" />
        </Field>
        <Field label="URL Slug" error={errors.slug} required>
          <input type="text" value={form.slug} onChange={e => handleSlugChange(e.target.value)} className={inputClass(errors.slug)} placeholder="my-restaurant" />
          <p className="text-xs text-gray-400 mt-1">{form.slug}.yourdomain.com</p>
        </Field>
        <Field label="Contact Email" error={errors.contact_email} required>
          <input type="email" value={form.contact_email} onChange={e => updateForm('contact_email', e.target.value)} className={inputClass(errors.contact_email)} placeholder="owner@restaurant.com" />
        </Field>
        <Field label="Phone">
          <input type="tel" value={form.phone} onChange={e => updateForm('phone', e.target.value)} className={inputClass()} placeholder="+1 234 567 8900" />
        </Field>
        <Field label="Business Type">
          <select value={form.business_type} onChange={e => updateForm('business_type', e.target.value)} className={inputClass()}>
            {BUSINESS_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </Field>
        <Field label="Address">
          <input type="text" value={form.address} onChange={e => updateForm('address', e.target.value)} className={inputClass()} placeholder="123 Main St, City" />
        </Field>
      </div>
    </div>
  );
}

function PlanStep({ form, updateForm }) {
  return (
    <div className="space-y-5">
      <h2 className="text-lg font-semibold text-gray-900">Select Plan</h2>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {PLANS.map(plan => (
          <button
            key={plan.id}
            onClick={() => updateForm('plan', plan.id)}
            className={`relative text-left p-5 rounded-xl border-2 transition-all ${
              form.plan === plan.id ? 'border-indigo-500 bg-indigo-50 shadow-sm' : 'border-gray-200 hover:border-gray-300'
            }`}
          >
            {plan.popular && (
              <span className="absolute -top-2.5 left-4 px-2 py-0.5 text-[10px] font-bold bg-indigo-600 text-white rounded-full">POPULAR</span>
            )}
            <p className="font-bold text-gray-900">{plan.name}</p>
            <p className="text-xl font-bold text-indigo-600 mt-1">{plan.price}</p>
            <ul className="mt-3 space-y-1.5">
              {plan.features.map(f => (
                <li key={f} className="flex items-center gap-2 text-xs text-gray-600">
                  <Check size={12} className="text-emerald-500 flex-shrink-0" />
                  {f}
                </li>
              ))}
            </ul>
          </button>
        ))}
      </div>
      <Field label="Trial Period">
        <select value={form.trial_days} onChange={e => updateForm('trial_days', parseInt(e.target.value))} className={inputClass()}>
          <option value={0}>No trial (start immediately)</option>
          <option value={7}>7 days</option>
          <option value={14}>14 days</option>
          <option value={30}>30 days</option>
        </select>
      </Field>
    </div>
  );
}

function OwnerStep({ form, errors, updateForm }) {
  return (
    <div className="space-y-5">
      <h2 className="text-lg font-semibold text-gray-900">Owner Account</h2>
      <p className="text-sm text-gray-500">Create the primary admin account for this tenant</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Field label="Email" error={errors.owner_email} required>
          <input type="email" value={form.owner_email} onChange={e => updateForm('owner_email', e.target.value)} className={inputClass(errors.owner_email)} placeholder="admin@restaurant.com" />
        </Field>
        <Field label="Password" error={errors.owner_password} required>
          <input type="password" value={form.owner_password} onChange={e => updateForm('owner_password', e.target.value)} className={inputClass(errors.owner_password)} placeholder="Min 6 characters" />
        </Field>
      </div>
      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={form.send_welcome_email} onChange={e => updateForm('send_welcome_email', e.target.checked)} className="rounded border-gray-300 text-indigo-600" />
        <span className="text-sm text-gray-700">Send welcome email to owner</span>
      </label>
    </div>
  );
}

function ConfigStep({ form, updateForm }) {
  return (
    <div className="space-y-5">
      <h2 className="text-lg font-semibold text-gray-900">Initial Configuration</h2>
      <p className="text-sm text-gray-500">Pre-configure settings for this tenant</p>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Field label="Currency">
          <select value={form.currency} onChange={e => updateForm('currency', e.target.value)} className={inputClass()}>
            <option value="USD">USD ($)</option>
            <option value="EUR">EUR (Euro)</option>
            <option value="GBP">GBP (Pound)</option>
            <option value="JPY">JPY (Yen)</option>
            <option value="AUD">AUD (A$)</option>
            <option value="CAD">CAD (C$)</option>
            <option value="INR">INR (Rupee)</option>
          </select>
        </Field>
        <Field label="Timezone">
          <select value={form.timezone} onChange={e => updateForm('timezone', e.target.value)} className={inputClass()}>
            <option value="UTC">UTC</option>
            <option value="America/New_York">Eastern (US)</option>
            <option value="America/Chicago">Central (US)</option>
            <option value="America/Denver">Mountain (US)</option>
            <option value="America/Los_Angeles">Pacific (US)</option>
            <option value="Europe/London">London</option>
            <option value="Europe/Paris">Paris</option>
            <option value="Asia/Tokyo">Tokyo</option>
            <option value="Asia/Kolkata">India</option>
            <option value="Australia/Sydney">Sydney</option>
          </select>
        </Field>
        <Field label="Tax Rate (%)">
          <input type="number" step="0.01" min="0" max="100" value={form.tax_rate} onChange={e => updateForm('tax_rate', e.target.value)} className={inputClass()} />
        </Field>
      </div>
    </div>
  );
}

function ReviewStep({ form, onToggleSeedData }) {
  const selectedPlan = PLANS.find(p => p.id === form.plan);
  return (
    <div className="space-y-5">
      <h2 className="text-lg font-semibold text-gray-900">Review & Create</h2>
      <p className="text-sm text-gray-500">Please review the details before creating the tenant</p>

      <div className="space-y-4">
        <ReviewSection title="Business">
          <ReviewItem label="Name" value={form.name} />
          <ReviewItem label="Slug" value={form.slug} />
          <ReviewItem label="Type" value={form.business_type} />
          <ReviewItem label="Email" value={form.contact_email} />
          {form.phone && <ReviewItem label="Phone" value={form.phone} />}
          {form.address && <ReviewItem label="Address" value={form.address} />}
        </ReviewSection>

        <ReviewSection title="Plan">
          <ReviewItem label="Plan" value={`${selectedPlan?.name} (${selectedPlan?.price})`} />
          <ReviewItem label="Trial" value={form.trial_days > 0 ? `${form.trial_days} days` : 'No trial'} />
        </ReviewSection>

        <ReviewSection title="Owner Account">
          <ReviewItem label="Email" value={form.owner_email} />
          <ReviewItem label="Welcome Email" value={form.send_welcome_email ? 'Yes' : 'No'} />
        </ReviewSection>

        <ReviewSection title="Configuration">
          <ReviewItem label="Currency" value={form.currency} />
          <ReviewItem label="Timezone" value={form.timezone} />
          <ReviewItem label="Tax Rate" value={`${form.tax_rate}%`} />
        </ReviewSection>

        {/* Seed Data Import Option */}
        <div className="border border-emerald-200 rounded-lg p-4 bg-emerald-50">
          <div className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={form.import_seed_data}
              onChange={e => onToggleSeedData(e.target.checked)}
              className="mt-1 h-4 w-4 text-emerald-600 border-gray-300 rounded"
            />
            <div>
              <h3 className="text-sm font-semibold text-gray-900">Import Demo Data</h3>
              <p className="text-xs text-gray-600 mt-0.5">
                Pre-populate with a complete restaurant setup: 40+ menu items across 12 categories, 50+ stock ingredients,
                15 prep recipes with full BOM, 10 suppliers, 17 tables across 4 areas, kitchen stations, modifiers,
                daily specials, discounts, checklists, customers with loyalty tiers, schedules, gift cards, and sample orders.
              </p>
              <p className="text-xs text-emerald-700 mt-1 font-medium">
                Perfect for demos, training, or getting started quickly.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children, error, required }) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      {children}
      {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
    </div>
  );
}

function ReviewSection({ title, children }) {
  return (
    <div className="border border-gray-100 rounded-lg p-4">
      <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">{title}</h3>
      <div className="grid grid-cols-2 gap-2">{children}</div>
    </div>
  );
}

function ReviewItem({ label, value }) {
  return (
    <div>
      <p className="text-xs text-gray-400">{label}</p>
      <p className="text-sm font-medium text-gray-900">{value}</p>
    </div>
  );
}

const inputClass = (error) =>
  `w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
    error ? 'border-red-300 bg-red-50' : 'border-gray-300'
  }`;

export default OnboardingWizard;
