import React, { useState } from 'react';
import { ordersAPI, receiptAPI } from '../api';
import { API_BASE_URL } from '../config';
import { CreditCard, Wallet, DollarSign, X, Plus, Printer, Receipt } from 'lucide-react';
import Modal from './ui/Modal';
import Button from './ui/Button';
import { toast } from 'react-hot-toast';
import { printBrowserReceipt } from '../utils/receiptPrinter';

function PaymentModal({ order, onClose, onSuccess }) {
  const [payments, setPayments] = useState([{ payment_method: 'cash', amount: order?.total_amount || 0 }]);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState(null);
  const [tipAmount, setTipAmount] = useState(0);
  const [autoPrint, setAutoPrint] = useState(true);
  const [paymentComplete, setPaymentComplete] = useState(false);
  const [completedOrderId, setCompletedOrderId] = useState(null);

  const paymentMethods = [
    { value: 'cash', label: 'Cash', icon: DollarSign },
    { value: 'card', label: 'Card', icon: CreditCard },
    { value: 'digital_wallet', label: 'Digital Wallet', icon: Wallet },
    { value: 'other', label: 'Other', icon: DollarSign }
  ];

  const quickCashAmounts = [5, 10, 20, 50, 100];
  const tipPresets = [
    { label: '10%', pct: 10 },
    { label: '15%', pct: 15 },
    { label: '20%', pct: 20 },
  ];

  const orderTotal = parseFloat(order?.total_amount || 0) + tipAmount;
  const totalPaid = payments.reduce((sum, p) => sum + parseFloat(p.amount || 0), 0);
  const changeAmount = totalPaid - orderTotal;

  const addPayment = () => {
    setPayments([...payments, { payment_method: 'cash', amount: 0 }]);
  };

  const removePayment = (index) => {
    if (payments.length > 1) {
      setPayments(payments.filter((_, i) => i !== index));
    }
  };

  const updatePayment = (index, field, value) => {
    const updated = [...payments];
    updated[index] = { ...updated[index], [field]: value };
    setPayments(updated);
  };

  const setQuickCash = (amount) => {
    const updated = [...payments];
    updated[0] = { ...updated[0], amount };
    setPayments(updated);
  };

  const setExactAmount = () => {
    const updated = [...payments];
    updated[0] = { ...updated[0], amount: orderTotal };
    setPayments(updated);
  };

  const setTipPreset = (pct) => {
    const base = parseFloat(order?.subtotal || order?.total_amount || 0);
    setTipAmount(Math.round(base * pct) / 100);
  };

  const handlePrintReceipt = async (orderId) => {
    try {
      const { data } = await receiptAPI.getData(orderId || completedOrderId || order?.id);
      printBrowserReceipt(data);
      toast.success('Receipt sent to printer');
    } catch (err) {
      toast.error('Failed to print receipt');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setProcessing(true);
    setError(null);

    try {
      // Add tip if set
      if (tipAmount > 0) {
        await ordersAPI.processPayment(order.id, []);
        // The tip is passed as part of the order update before payment
        try {
          await fetch(`${API_BASE_URL}/orders/${order.id}/tip`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${document.cookie.match(/auth_token=([^;]+)/)?.[1]}` },
            body: JSON.stringify({ tip_amount: tipAmount })
          });
        } catch {}
      }

      const response = await ordersAPI.processPayment(order.id,
        payments.map(p => ({
          payment_method: p.payment_method,
          amount: parseFloat(p.amount)
        }))
      );

      toast.success('Payment processed successfully!');
      setPaymentComplete(true);
      setCompletedOrderId(order.id);

      // Auto-print receipt
      if (autoPrint) {
        handlePrintReceipt(order.id);
      }

      if (onSuccess) onSuccess(response.data);
    } catch (err) {
      const errorMsg = err.response?.data?.error || err.message;
      setError(errorMsg);
      toast.error('Payment failed: ' + errorMsg);
    } finally {
      setProcessing(false);
    }
  };

  if (paymentComplete) {
    return (
      <Modal isOpen={true} onClose={onClose} title="Payment Complete" size="md">
        <div className="text-center py-8 space-y-6">
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto">
            <DollarSign className="w-10 h-10 text-green-600" />
          </div>
          <div>
            <h3 className="text-2xl font-bold text-gray-900">Payment Successful!</h3>
            <p className="text-gray-600 mt-1">Order {order?.order_number}</p>
            {changeAmount > 0 && (
              <p className="text-2xl font-bold text-green-600 mt-2">Change: ${changeAmount.toFixed(2)}</p>
            )}
          </div>
          <div className="flex gap-3 justify-center">
            <Button onClick={() => handlePrintReceipt()} variant="secondary" className="flex items-center gap-2">
              <Printer size={16} />
              Print Receipt
            </Button>
            <Button onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal isOpen={true} onClose={onClose} title="Process Payment" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Order Summary */}
        <div className="bg-gray-50 rounded-lg p-3 border-2 border-gray-200">
          <div className="flex justify-between items-center mb-2">
            <span className="text-sm text-gray-600">Order:</span>
            <span className="font-semibold">{order?.order_number}</span>
          </div>
          {order?.subtotal && (
            <div className="space-y-1 mb-2 pb-2 border-b border-gray-300 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>Subtotal:</span>
                <span>${parseFloat(order.subtotal || 0).toFixed(2)}</span>
              </div>
              {order.discount_amount > 0 && (
                <div className="flex justify-between text-amber-600">
                  <span>Discount:</span>
                  <span>-${parseFloat(order.discount_amount || 0).toFixed(2)}</span>
                </div>
              )}
              {order.tax_amount > 0 && (
                <div className="flex justify-between text-gray-600">
                  <span>Tax:</span>
                  <span>${parseFloat(order.tax_amount || 0).toFixed(2)}</span>
                </div>
              )}
            </div>
          )}
          <div className="flex justify-between items-center text-lg font-bold">
            <span>Total:</span>
            <span className="text-primary-600">${orderTotal.toFixed(2)}</span>
          </div>
        </div>

        {/* Tip Section */}
        <div className="bg-amber-50 rounded-lg p-3 border border-amber-200">
          <h4 className="text-sm font-semibold text-amber-800 mb-2">Add Tip</h4>
          <div className="flex gap-2 mb-2">
            {tipPresets.map(t => (
              <button key={t.pct} type="button" onClick={() => setTipPreset(t.pct)}
                className={`flex-1 py-1.5 text-sm rounded-lg border font-medium transition-colors ${
                  tipAmount === Math.round(parseFloat(order?.subtotal || order?.total_amount || 0) * t.pct) / 100
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-100'
                }`}>
                {t.label}
              </button>
            ))}
            <button type="button" onClick={() => setTipAmount(0)}
              className={`flex-1 py-1.5 text-sm rounded-lg border font-medium transition-colors ${
                tipAmount === 0 ? 'bg-gray-600 text-white border-gray-600' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-100'
              }`}>
              None
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-amber-800">Custom:</span>
            <input
              type="number" step="0.01" min="0" value={tipAmount}
              onChange={(e) => setTipAmount(parseFloat(e.target.value) || 0)}
              className="w-24 px-2 py-1 border border-amber-300 rounded text-sm"
            />
          </div>
        </div>

        {/* Payment Methods */}
        <div className="space-y-3">
          <h3 className="font-semibold text-gray-900 text-sm">Payment</h3>
          {payments.map((payment, index) => {
            const MethodIcon = paymentMethods.find(m => m.value === payment.payment_method)?.icon || DollarSign;
            return (
              <div key={index} className="border border-gray-200 rounded-lg p-3 bg-white">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <MethodIcon className="w-4 h-4 text-primary-600" />
                    <select value={payment.payment_method}
                      onChange={(e) => updatePayment(index, 'payment_method', e.target.value)}
                      className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary-500">
                      {paymentMethods.map(method => (
                        <option key={method.value} value={method.value}>{method.label}</option>
                      ))}
                    </select>
                  </div>
                  {payments.length > 1 && (
                    <button type="button" onClick={() => removePayment(index)} className="p-1 hover:bg-red-100 rounded text-red-600"><X className="w-4 h-4" /></button>
                  )}
                </div>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500">$</span>
                  <input type="number" step="0.01" min="0" value={payment.amount}
                    onChange={(e) => updatePayment(index, 'amount', e.target.value)}
                    className="w-full pl-8 pr-4 py-2 border-2 border-gray-300 rounded-lg text-lg font-semibold focus:outline-none focus:ring-2 focus:ring-primary-500"
                    required />
                </div>
                {/* Quick cash buttons for first cash payment */}
                {index === 0 && payment.payment_method === 'cash' && (
                  <div className="flex gap-2 mt-2 flex-wrap">
                    <button type="button" onClick={setExactAmount} className="px-3 py-1 bg-green-100 text-green-800 rounded text-xs font-medium hover:bg-green-200">Exact</button>
                    {quickCashAmounts.map(amt => (
                      <button key={amt} type="button" onClick={() => setQuickCash(amt)}
                        className="px-3 py-1 bg-gray-100 text-gray-700 rounded text-xs font-medium hover:bg-gray-200">
                        ${amt}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          <button type="button" onClick={addPayment}
            className="w-full py-2 border-2 border-dashed border-gray-300 rounded-lg text-gray-600 hover:border-primary-500 hover:text-primary-600 text-sm flex items-center justify-center gap-2">
            <Plus className="w-4 h-4" /> Split Payment
          </button>
        </div>

        {/* Change Display */}
        <div className={`rounded-lg p-3 border-2 ${changeAmount >= 0 ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
          <div className="flex justify-between items-center">
            <span className="font-semibold text-gray-900">Change Due:</span>
            <span className={`text-2xl font-bold ${changeAmount >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              ${Math.abs(changeAmount).toFixed(2)}
            </span>
          </div>
        </div>

        {/* Auto-print toggle */}
        <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
          <input type="checkbox" checked={autoPrint} onChange={(e) => setAutoPrint(e.target.checked)} className="rounded border-gray-300" />
          <Receipt size={14} />
          Auto-print receipt after payment
        </label>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>
        )}

        <Modal.Footer>
          <Button type="button" variant="secondary" onClick={onClose} disabled={processing}>Cancel</Button>
          <Button type="submit" disabled={processing || changeAmount < -0.001}>
            {processing ? 'Processing...' : `Pay $${orderTotal.toFixed(2)}`}
          </Button>
        </Modal.Footer>
      </form>
    </Modal>
  );
}

export default PaymentModal;
