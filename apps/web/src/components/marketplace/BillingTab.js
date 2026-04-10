import { useState, useEffect } from 'react';
import { CreditCard, CheckCircle, Star } from 'lucide-react';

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

export default function BillingTab({ api }) {
  const [subscription, setSubscription] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await api.get('/api/vendor/subscription');
        setSubscription(data.subscription || data);
      } catch {
        setError('No subscription info available.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [api]);

  const currentPlan = subscription?.plan || 'basic';
  const status = subscription?.status || null;
  const nextBillingDate = subscription?.next_billing_date || subscription?.current_period_end || null;
  const paymentMethod = subscription?.payment_method || null;

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-500 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-xl font-bold text-gray-900">Billing &amp; Subscription</h2>
        <p className="mt-1 text-sm text-gray-500">View your current plan and subscription details</p>
      </div>

      {error ? (
        <div className="rounded-lg border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
          {error}
        </div>
      ) : (
        <>
          {/* Current Plan Card */}
          <div className="rounded-xl border-2 border-teal-500 bg-white p-6 shadow-sm ring-2 ring-teal-500/10">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-3">
                  <h3 className="text-lg font-semibold text-gray-900">Current Plan</h3>
                  {status && (
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                        status === 'active'
                          ? 'bg-green-50 text-green-700'
                          : 'bg-yellow-50 text-yellow-700'
                      }`}
                    >
                      {status}
                    </span>
                  )}
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-3xl font-bold text-gray-900">
                    {PLANS[currentPlan]?.price || '$49/mo'}
                  </span>
                  <span className="text-lg font-semibold capitalize text-teal-600">
                    {PLANS[currentPlan]?.name || currentPlan}
                  </span>
                </div>
                {nextBillingDate && (
                  <p className="mt-1 text-sm text-gray-500">
                    Next billing date:{' '}
                    {new Date(nextBillingDate).toLocaleDateString('en-AU', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </p>
                )}
                {paymentMethod && (
                  <div className="mt-2 flex items-center gap-2 text-sm text-gray-500">
                    <CreditCard size={14} className="shrink-0" />
                    <span>
                      Card ending in{' '}
                      <span className="font-medium text-gray-700">
                        {paymentMethod.last4 || paymentMethod}
                      </span>
                    </span>
                  </div>
                )}
              </div>
              <CreditCard size={48} className="text-teal-100" />
            </div>
          </div>

          {/* Plans Comparison */}
          <div>
            <h3 className="mb-4 text-base font-semibold text-gray-900">Plan Comparison</h3>
            <div className="grid gap-4 md:grid-cols-3">
              {Object.entries(PLANS).map(([key, plan]) => {
                const isCurrent = key === currentPlan;
                return (
                  <div
                    key={key}
                    className={`flex flex-col rounded-xl border bg-white p-5 shadow-sm ${
                      isCurrent
                        ? 'border-2 border-teal-500 ring-2 ring-teal-500/10'
                        : 'border-gray-200'
                    }`}
                  >
                    {isCurrent && (
                      <span className="mb-3 inline-flex w-fit items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-700">
                        <Star size={11} className="fill-teal-500 text-teal-500" />
                        Current Plan
                      </span>
                    )}
                    <h4 className="text-xl font-bold text-gray-900">{plan.name}</h4>
                    <div className="mt-1 text-2xl font-bold text-teal-600">{plan.price}</div>
                    <ul className="mt-4 flex-1 space-y-2">
                      {plan.features.map((feature, i) => (
                        <li key={i} className="flex items-center gap-2 text-sm text-gray-600">
                          <CheckCircle size={14} className="shrink-0 text-green-500" />
                          {feature}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Payment Method */}
          {paymentMethod && (
            <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <h3 className="mb-3 text-base font-semibold text-gray-900">Payment Method</h3>
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gray-100">
                  <CreditCard size={20} className="text-gray-500" />
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-900">
                    •••• •••• •••• {paymentMethod.last4 || paymentMethod}
                  </p>
                  {paymentMethod.brand && (
                    <p className="text-xs capitalize text-gray-500">{paymentMethod.brand}</p>
                  )}
                </div>
              </div>
              <p className="mt-3 text-xs text-gray-400">
                To update your payment method, please contact support.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
