import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { CheckCircle, Loader, CreditCard, User, DollarSign } from 'lucide-react';
import { API_BASE_URL } from '../../config';

// ── Inner payment form ────────────────────────────────────────────────────────
function PayForm({ split, orderId, splitId, onPaid }) {
  const stripe = useStripe();
  const elements = useElements();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handlePay = async (e) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    setLoading(true);
    setError('');

    try {
      const card = elements.getElement(CardElement);

      // Create payment method
      const { error: pmErr, paymentMethod } = await stripe.createPaymentMethod({
        type: 'card',
        card,
        billing_details: { name: split.person_name || 'Guest' },
      });
      if (pmErr) { setError(pmErr.message); setLoading(false); return; }

      // Call server to create+confirm PaymentIntent
      const { data } = await axios.post(
        `${API_BASE_URL}/public/orders/${orderId}/splits/${splitId}/pay`,
        { payment_method_id: paymentMethod.id }
      );

      if (data.paid) {
        onPaid();
        return;
      }

      // 3D Secure / requires action
      if (data.client_secret) {
        const { error: confirmErr, paymentIntent } = await stripe.confirmCardPayment(data.client_secret);
        if (confirmErr) { setError(confirmErr.message); setLoading(false); return; }
        if (paymentIntent.status === 'succeeded') {
          // Notify server payment succeeded
          await axios.post(`${API_BASE_URL}/public/orders/${orderId}/splits/${splitId}/pay`, {});
          onPaid();
          return;
        }
      }

      setError('Payment could not be processed. Please try again.');
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Payment failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handlePay} className="space-y-4">
      <div className="border border-gray-200 rounded-xl p-4 bg-white">
        <CardElement
          options={{
            style: {
              base: {
                fontSize: '16px',
                color: '#1f2937',
                '::placeholder': { color: '#9ca3af' },
              },
            },
          }}
        />
      </div>
      {error && <p className="text-sm text-red-600 bg-red-50 p-3 rounded-xl">{error}</p>}
      <button
        type="submit"
        disabled={!stripe || loading}
        className="w-full py-4 rounded-2xl bg-primary-600 text-white font-bold text-base flex items-center justify-center gap-2 hover:bg-primary-700 active:scale-95 transition-all disabled:opacity-60"
      >
        {loading ? (
          <Loader className="w-5 h-5 animate-spin" />
        ) : (
          <>
            <CreditCard className="w-5 h-5" />
            Pay ${parseFloat(split.total_amount).toFixed(2)}
          </>
        )}
      </button>
    </form>
  );
}

// ── Main PayMyShare page ──────────────────────────────────────────────────────
export default function PayMyShare() {
  const { orderId, splitId } = useParams();

  const [split, setSplit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [paid, setPaid] = useState(false);
  const [remainingUnpaid, setRemainingUnpaid] = useState(0);
  const [error, setError] = useState('');
  const [stripePromise, setStripePromise] = useState(null);

  useEffect(() => {
    // Load Stripe pub key
    axios.get(`${API_BASE_URL}/public/payments/config`).then(({ data }) => {
      if (data.publishable_key) setStripePromise(loadStripe(data.publishable_key));
    }).catch(() => {});

    // Load split details
    axios.get(`${API_BASE_URL}/public/orders/${orderId}/splits`).then(({ data }) => {
      const found = data.find((s) => String(s.id) === String(splitId));
      if (found) {
        setSplit(found);
        if (found.status === 'paid') setPaid(true);
        setRemainingUnpaid(data.filter((s) => s.status !== 'paid' && String(s.id) !== String(splitId)).length);
      } else {
        setError('Split not found.');
      }
    }).catch(() => setError('Could not load payment details.')).finally(() => setLoading(false));
  }, [orderId, splitId]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader className="w-8 h-8 animate-spin text-primary-600" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <div className="bg-white rounded-2xl p-8 shadow text-center max-w-sm">
          <p className="text-red-600 font-medium">{error}</p>
        </div>
      </div>
    );
  }

  // Already paid screen
  if (paid) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-green-50 to-teal-50 px-4">
        <div className="bg-white rounded-3xl p-8 shadow-xl text-center max-w-sm w-full">
          <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4 animate-bounce">
            <CheckCircle className="w-10 h-10 text-green-500" />
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">
            {split?.person_name ? `${split.person_name}'s share is paid!` : 'Already paid!'}
          </h2>
          <p className="text-gray-500 text-sm mb-4">
            Your payment of <strong>${parseFloat(split?.total_amount || 0).toFixed(2)}</strong> has been received.
          </p>
          {remainingUnpaid > 0 && (
            <p className="text-sm text-orange-600 bg-orange-50 rounded-xl p-3">
              {remainingUnpaid} person{remainingUnpaid > 1 ? 's' : ''} still need{remainingUnpaid === 1 ? 's' : ''} to pay their share.
            </p>
          )}
          {remainingUnpaid === 0 && (
            <p className="text-sm text-green-700 bg-green-50 rounded-xl p-3">
              All shares have been paid. Enjoy your meal!
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 to-indigo-50 flex items-center justify-center px-4 py-8">
      <div className="bg-white rounded-3xl shadow-xl w-full max-w-sm p-6 space-y-6">
        {/* Header */}
        <div className="text-center">
          <div className="w-14 h-14 rounded-full bg-primary-100 flex items-center justify-center mx-auto mb-3">
            <DollarSign className="w-7 h-7 text-primary-600" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Pay Your Share</h1>
          <p className="text-gray-500 text-sm mt-1">Secure payment · No app needed</p>
        </div>

        {/* Amount card */}
        <div className="bg-primary-50 rounded-2xl p-5 text-center">
          <div className="flex items-center justify-center gap-2 mb-1">
            <User className="w-4 h-4 text-primary-500" />
            <p className="text-sm font-medium text-primary-700">{split.person_name || 'Guest'}</p>
          </div>
          <p className="text-4xl font-extrabold text-primary-700">
            ${parseFloat(split.total_amount).toFixed(2)}
          </p>
        </div>

        {/* Payment form */}
        {stripePromise ? (
          <Elements stripe={stripePromise}>
            <PayForm
              split={split}
              orderId={orderId}
              splitId={splitId}
              onPaid={() => setPaid(true)}
            />
          </Elements>
        ) : (
          <div className="text-center py-4">
            <p className="text-sm text-gray-500">Online payments are not configured for this restaurant.</p>
            <p className="text-sm text-gray-500 mt-1">Please pay at the counter and inform your server your share is ready.</p>
          </div>
        )}

        <p className="text-xs text-center text-gray-400">
          Secured by Stripe · Your card details are never stored
        </p>
      </div>
    </div>
  );
}
