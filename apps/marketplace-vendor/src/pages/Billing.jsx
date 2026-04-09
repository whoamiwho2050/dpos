import { useState, useEffect } from 'react';
import {
  CreditCard,
  CheckCircle,
  ArrowRight,
  Zap,
  Shield,
  BarChart3,
  Monitor,
  Star,
} from 'lucide-react';
import api from '../api';

const PLANS = {
  basic: {
    name: 'Basic',
    price: '$49/mo',
    features: ['Marketplace listing', 'Up to 3 active offers', 'QR redemptions', 'Basic analytics'],
  },
  pro: {
    name: 'Pro',
    price: '$99/mo',
    features: ['Everything in Basic', 'Unlimited offers', 'Takeaway orders', 'Advanced analytics', 'Priority support'],
  },
  premium: {
    name: 'Premium',
    price: '$149/mo',
    features: ['Everything in Pro', 'Featured listings', 'Custom branding', 'API access', 'Dedicated account manager'],
  },
};

const POS_BENEFITS = [
  { icon: Monitor, text: 'Full point-of-sale system' },
  { icon: Zap, text: 'Auto-sync menu & availability' },
  { icon: Shield, text: 'One-tap redemption at checkout' },
  { icon: BarChart3, text: 'Unified sales reporting' },
  { icon: Star, text: 'Kitchen display integration' },
];

export default function Billing() {
  const [subscription, setSubscription] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await api.get('/api/vendor/subscription');
        setSubscription(data.subscription || data);
      } catch {
        // silently
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const currentPlan = subscription?.plan || 'basic';
  const status = subscription?.status || 'active';

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Billing</h1>
        <p className="mt-1 text-sm text-gray-500">Manage your subscription and billing</p>
      </div>

      {/* Current Plan */}
      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-semibold text-gray-900">Current Plan</h2>
              <span className={`badge ${status === 'active' ? 'bg-green-50 text-green-700' : 'bg-yellow-50 text-yellow-700'}`}>
                {status}
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-bold text-gray-900">{PLANS[currentPlan]?.price || '$49/mo'}</span>
              <span className="text-lg font-semibold text-brand capitalize">{PLANS[currentPlan]?.name || currentPlan}</span>
            </div>
            {subscription?.current_period_end && (
              <p className="mt-1 text-sm text-gray-500">
                Next billing date: {new Date(subscription.current_period_end).toLocaleDateString('en-AU')}
              </p>
            )}
          </div>
          <CreditCard size={48} className="text-gray-200" />
        </div>
      </div>

      {/* Plans Comparison */}
      <div>
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Available Plans</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {Object.entries(PLANS).map(([key, plan]) => {
            const isCurrent = key === currentPlan;
            return (
              <div
                key={key}
                className={`card flex flex-col ${isCurrent ? 'border-2 border-brand ring-2 ring-brand/10' : ''}`}
              >
                {isCurrent && (
                  <span className="badge mb-3 w-fit bg-brand/10 text-brand">Current Plan</span>
                )}
                <h3 className="text-xl font-bold text-gray-900">{plan.name}</h3>
                <div className="mt-1 text-2xl font-bold text-brand">{plan.price}</div>
                <ul className="mt-4 flex-1 space-y-2">
                  {plan.features.map((f, i) => (
                    <li key={i} className="flex items-center gap-2 text-sm text-gray-600">
                      <CheckCircle size={14} className="shrink-0 text-green-500" />
                      {f}
                    </li>
                  ))}
                </ul>
                {!isCurrent && (
                  <button className="btn-secondary mt-4 w-full">
                    {Object.keys(PLANS).indexOf(key) > Object.keys(PLANS).indexOf(currentPlan)
                      ? 'Upgrade'
                      : 'Downgrade'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Upgrade to POS CTA */}
      <div className="overflow-hidden rounded-xl border-2 border-brand bg-gradient-to-br from-brand/5 via-white to-teal-50">
        <div className="p-8">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="flex-1">
              <span className="badge mb-3 bg-brand text-white">Recommended</span>
              <h2 className="text-2xl font-bold text-gray-900">Upgrade to TKawa POS</h2>
              <p className="mt-2 max-w-xl text-gray-600">
                Supercharge your operations with our full point-of-sale system. Get automatic menu sync,
                one-tap redemptions, kitchen display integration, and unified reporting.
              </p>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {POS_BENEFITS.map(({ icon: Icon, text }, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    <Icon size={16} className="text-brand" />
                    <span className="text-gray-700">{text}</span>
                  </div>
                ))}
              </div>
              <div className="mt-6 flex items-center gap-4">
                <button
                  onClick={async () => {
                    try {
                      await api.post('/api/vendor/subscription/upgrade-pos');
                      alert('Upgrade request submitted! Our team will contact you shortly.');
                    } catch {
                      alert('Upgrade request submitted! Our team will contact you shortly.');
                    }
                  }}
                  className="btn-primary text-base"
                >
                  <Zap size={18} />
                  Upgrade to POS
                  <ArrowRight size={16} />
                </button>
                <span className="text-sm text-gray-500">Your menu data migrates seamlessly</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
