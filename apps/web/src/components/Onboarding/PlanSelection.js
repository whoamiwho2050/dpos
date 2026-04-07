import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { Check, Loader2, ArrowRight } from 'lucide-react';
import { API_BASE_URL } from '../../config';

const PLANS = [
  {
    id: 'basic',
    name: 'Basic',
    price: '$29',
    period: '/month',
    description: 'Perfect for small restaurants getting started',
    features: [
      'POS Access',
      'Basic Menu Management',
      'Basic Orders',
      'Basic Reports',
      'Up to 2 Users',
      'Up to 500 Orders/Month',
      'Up to 100 Menu Items',
      'Up to 20 Tables'
    ],
    popular: false
  },
  {
    id: 'pro',
    name: 'Pro',
    price: '$79',
    period: '/month',
    description: 'For growing restaurants with advanced needs',
    features: [
      'Everything in Basic',
      'Advanced Menu Management',
      'Advanced Orders',
      'Advanced Reports',
      'Online Ordering',
      'Custom Branding',
      'Loyalty Program',
      'Delivery Management',
      'Up to 10 Users',
      'Unlimited Orders',
      'Unlimited Menu Items',
      'Unlimited Tables'
    ],
    popular: true
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    price: 'Custom',
    period: '',
    description: 'For large operations with custom requirements',
    features: [
      'Everything in Pro',
      'Custom Domain',
      'API Access',
      'Advanced Analytics',
      'Custom Integrations',
      'Dedicated Support',
      'Unlimited Users',
      'Unlimited Everything'
    ],
    popular: false
  }
];

function PlanSelection() {
  const navigate = useNavigate();
  const location = useLocation();
  const [selectedPlan, setSelectedPlan] = useState('pro');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [tenantId, setTenantId] = useState(null);

  useEffect(() => {
    // Get tenant ID from navigation state
    if (location.state?.tenantId) {
      setTenantId(location.state.tenantId);
    } else {
      // If no tenant ID, redirect back to signup
      navigate('/signup');
    }
  }, [location.state, navigate]);

  const handleSelectPlan = async () => {
    if (!tenantId) {
      setError('Tenant information not found. Please sign up again.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      console.log('Selecting plan:', { tenantId, plan: selectedPlan, url: `${API_BASE_URL}/public/tenants/${tenantId}/select-plan` });
      
      // Update tenant plan using public endpoint
      const res = await axios.post(
        `${API_BASE_URL}/public/tenants/${tenantId}/select-plan`,
        { plan: selectedPlan },
        {
          headers: {
            'Content-Type': 'application/json'
          }
        }
      );

      console.log('Plan selection response:', res.data);

      // For now, just update the plan and redirect to login
      // In production, you'd integrate with Stripe for payment
      console.log('Plan selected successfully:', selectedPlan);
      
      // Redirect to login with success message
      navigate('/login', { 
        state: { 
          message: `Successfully signed up! Your ${PLANS.find(p => p.id === selectedPlan)?.name} plan is now active. Please log in to continue.`,
          email: location.state?.email 
        } 
      });
    } catch (err) {
      console.error('Error selecting plan:', err);
      console.error('Error details:', {
        status: err.response?.status,
        data: err.response?.data,
        message: err.message,
        url: err.config?.url
      });
      const errorMessage = err.response?.data?.error || err.message || 'Failed to select plan. Please try again.';
      setError(errorMessage);
      setLoading(false);
    }
  };

  if (!tenantId) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-gray-900 mb-4">
            Choose Your Plan
          </h1>
          <p className="text-xl text-gray-600">
            Select the plan that best fits your restaurant's needs
          </p>
          <p className="text-sm text-gray-500 mt-2">
            You're currently on a 14-day free trial. Choose a plan to continue after the trial.
          </p>
        </div>

        {/* Error Message */}
        {error && (
          <div className="max-w-3xl mx-auto mb-6">
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
              {error}
            </div>
          </div>
        )}

        {/* Plans Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-6xl mx-auto mb-8">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`relative bg-white rounded-2xl shadow-lg p-8 transition-all duration-200 ${
                selectedPlan === plan.id
                  ? 'ring-4 ring-indigo-500 scale-105'
                  : 'hover:shadow-xl'
              } ${plan.popular ? 'border-2 border-indigo-500' : ''}`}
            >
              {plan.popular && (
                <div className="absolute top-0 left-1/2 transform -translate-x-1/2 -translate-y-1/2">
                  <span className="bg-indigo-500 text-white px-4 py-1 rounded-full text-sm font-semibold">
                    Most Popular
                  </span>
                </div>
              )}

              <div className="text-center mb-6">
                <h3 className="text-2xl font-bold text-gray-900 mb-2">
                  {plan.name}
                </h3>
                <div className="flex items-baseline justify-center mb-2">
                  <span className="text-4xl font-bold text-gray-900">
                    {plan.price}
                  </span>
                  <span className="text-gray-600 ml-1">{plan.period}</span>
                </div>
                <p className="text-gray-600 text-sm">{plan.description}</p>
              </div>

              <button
                onClick={() => setSelectedPlan(plan.id)}
                className={`w-full py-3 rounded-lg font-semibold mb-6 transition-colors ${
                  selectedPlan === plan.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {selectedPlan === plan.id ? 'Selected' : 'Select Plan'}
              </button>

              <ul className="space-y-3">
                {plan.features.map((feature, index) => (
                  <li key={index} className="flex items-start">
                    <Check className="h-5 w-5 text-green-500 mr-3 flex-shrink-0 mt-0.5" />
                    <span className="text-gray-700">{feature}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Continue Button */}
        <div className="max-w-3xl mx-auto text-center">
          <button
            onClick={handleSelectPlan}
            disabled={loading}
            className="bg-indigo-600 text-white px-8 py-4 rounded-lg font-semibold text-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center mx-auto transition-colors"
          >
            {loading ? (
              <>
                <Loader2 className="animate-spin h-5 w-5 mr-2" />
                Processing...
              </>
            ) : (
              <>
                Continue with {PLANS.find(p => p.id === selectedPlan)?.name} Plan
                <ArrowRight className="ml-2 h-5 w-5" />
              </>
            )}
          </button>
          <p className="text-sm text-gray-500 mt-4">
            You can change your plan at any time from your settings
          </p>
        </div>
      </div>
    </div>
  );
}

export default PlanSelection;
