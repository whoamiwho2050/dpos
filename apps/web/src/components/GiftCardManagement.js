import React, { useState, useEffect } from 'react';
import { giftCardsAPI } from '../api';
import { Gift, Plus, Search, DollarSign, Clock, CheckCircle, XCircle } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';

function GiftCardManagement() {
  const { hasPermission } = useAuth();
  const [giftCards, setGiftCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [showRedeemModal, setShowRedeemModal] = useState(false);
  const [showBalanceModal, setShowBalanceModal] = useState(false);
  const [issueForm, setIssueForm] = useState({ initial_amount: '', issued_to: '', expires_at: '' });
  const [redeemForm, setRedeemForm] = useState({ card_id: '', amount: '', order_id: '' });
  const [balanceCheck, setBalanceCheck] = useState({ card_number: '', balance: null });

  useEffect(() => {
    loadGiftCards();
  }, []);

  const loadGiftCards = async () => {
    try {
      setLoading(true);
      const res = await giftCardsAPI.getAll();
      setGiftCards(Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      console.error('Error loading gift cards:', error);
      toast.error('Failed to load gift cards');
    } finally {
      setLoading(false);
    }
  };

  const handleIssue = async () => {
    if (!issueForm.initial_amount || parseFloat(issueForm.initial_amount) <= 0) {
      toast.error('Please enter a valid initial amount');
      return;
    }

    try {
      const res = await giftCardsAPI.issue({
        initial_amount: parseFloat(issueForm.initial_amount),
        issued_to: issueForm.issued_to || null,
        expires_at: issueForm.expires_at || null
      });
      toast.success(`Gift card issued: ${res.data.card_number}`);
      setShowIssueModal(false);
      setIssueForm({ initial_amount: '', issued_to: '', expires_at: '' });
      loadGiftCards();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to issue gift card');
    }
  };

  const handleRedeem = async () => {
    if (!redeemForm.card_id || !redeemForm.amount || parseFloat(redeemForm.amount) <= 0) {
      toast.error('Please enter valid card ID and amount');
      return;
    }

    try {
      await giftCardsAPI.redeem(redeemForm.card_id, {
        amount: parseFloat(redeemForm.amount),
        order_id: redeemForm.order_id || null
      });
      toast.success('Gift card redeemed successfully');
      setShowRedeemModal(false);
      setRedeemForm({ card_id: '', amount: '', order_id: '' });
      loadGiftCards();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to redeem gift card');
    }
  };

  const handleCheckBalance = async () => {
    if (!balanceCheck.card_number) {
      toast.error('Please enter a card number');
      return;
    }

    try {
      const res = await giftCardsAPI.checkBalance(balanceCheck.card_number);
      setBalanceCheck({ ...balanceCheck, balance: res.data.balance });
      toast.success(`Balance: $${parseFloat(res.data.balance).toFixed(2)}`);
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to check balance');
      setBalanceCheck({ ...balanceCheck, balance: null });
    }
  };

  if (loading) {
    return <Spinner />;
  }

  return (
    <div className="space-y-6">
      <Card>
        <Card.Header>
          <Card.Title>Gift Card Management</Card.Title>
          <div className="flex gap-2">
            <Button onClick={() => setShowIssueModal(true)}>
              <Plus className="w-4 h-4 mr-2" />
              Issue Gift Card
            </Button>
            <Button variant="secondary" onClick={() => setShowBalanceModal(true)}>
              <DollarSign className="w-4 h-4 mr-2" />
              Check Balance
            </Button>
          </div>
        </Card.Header>
        <Card.Content>
          {giftCards.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <Gift className="w-16 h-16 mx-auto mb-4 text-gray-300" />
              <p className="text-lg font-medium mb-2">No Gift Cards Yet</p>
              <p className="text-sm mb-4">Issue your first gift card to get started</p>
              <Button onClick={() => setShowIssueModal(true)}>Issue New Card</Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200">
                    <th className="text-left py-3 px-4 font-medium text-gray-600">Card Number</th>
                    <th className="text-left py-3 px-4 font-medium text-gray-600">Issued To</th>
                    <th className="text-right py-3 px-4 font-medium text-gray-600">Initial Amount</th>
                    <th className="text-right py-3 px-4 font-medium text-gray-600">Balance</th>
                    <th className="text-center py-3 px-4 font-medium text-gray-600">Status</th>
                    <th className="text-left py-3 px-4 font-medium text-gray-600">Expires</th>
                    <th className="text-center py-3 px-4 font-medium text-gray-600">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {giftCards.map(card => (
                    <tr key={card.id} className="border-b border-gray-100 hover:bg-gray-50">
                      <td className="py-3 px-4 font-mono text-xs">{card.card_number}</td>
                      <td className="py-3 px-4">{card.issued_to || <span className="text-gray-400">-</span>}</td>
                      <td className="py-3 px-4 text-right">${parseFloat(card.initial_amount || 0).toFixed(2)}</td>
                      <td className="py-3 px-4 text-right font-semibold">
                        <span className={card.balance > 0 ? 'text-green-600' : 'text-gray-400'}>
                          ${parseFloat(card.balance || 0).toFixed(2)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <Badge variant={card.is_active ? (card.balance > 0 ? 'success' : 'secondary') : 'danger'}>
                          {card.is_active ? (card.balance > 0 ? 'Active' : 'Depleted') : 'Inactive'}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-xs text-gray-500">
                        {card.expires_at ? new Date(card.expires_at).toLocaleDateString() : 'Never'}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {card.is_active && card.balance > 0 && (
                          <Button size="sm" variant="secondary" onClick={() => {
                            setRedeemForm({ card_id: card.id, amount: '', order_id: '' });
                            setShowRedeemModal(true);
                          }}>
                            Redeem
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card.Content>
      </Card>

      {/* Issue Gift Card Modal */}
      {showIssueModal && (
        <Modal isOpen={true} onClose={() => {
          setShowIssueModal(false);
          setIssueForm({ initial_amount: '', issued_to: '', expires_at: '' });
        }} title="Issue Gift Card">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Initial Amount <span className="text-red-500">*</span></label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500">$</span>
                <input type="number" step="0.01" min="0" value={issueForm.initial_amount}
                  onChange={e => setIssueForm({...issueForm, initial_amount: e.target.value})}
                  className="w-full pl-8 pr-4 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="0.00" autoFocus />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Issued To (Optional)</label>
              <input type="text" value={issueForm.issued_to}
                onChange={e => setIssueForm({...issueForm, issued_to: e.target.value})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="Customer name" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Expires At (Optional)</label>
              <input type="date" value={issueForm.expires_at}
                onChange={e => setIssueForm({...issueForm, expires_at: e.target.value})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500" />
            </div>
            <Modal.Footer>
              <Button variant="secondary" onClick={() => {
                setShowIssueModal(false);
                setIssueForm({ initial_amount: '', issued_to: '', expires_at: '' });
              }}>Cancel</Button>
              <Button onClick={handleIssue}>Issue Card</Button>
            </Modal.Footer>
          </div>
        </Modal>
      )}

      {/* Redeem Gift Card Modal */}
      {showRedeemModal && (
        <Modal isOpen={true} onClose={() => {
          setShowRedeemModal(false);
          setRedeemForm({ card_id: '', amount: '', order_id: '' });
        }} title="Redeem Gift Card">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Gift Card ID <span className="text-red-500">*</span></label>
              <input type="number" value={redeemForm.card_id}
                onChange={e => setRedeemForm({...redeemForm, card_id: e.target.value})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="Gift card ID" autoFocus />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Redemption Amount <span className="text-red-500">*</span></label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500">$</span>
                <input type="number" step="0.01" min="0" value={redeemForm.amount}
                  onChange={e => setRedeemForm({...redeemForm, amount: e.target.value})}
                  className="w-full pl-8 pr-4 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="0.00" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Order ID (Optional)</label>
              <input type="number" value={redeemForm.order_id}
                onChange={e => setRedeemForm({...redeemForm, order_id: e.target.value})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="Order ID if applicable" />
            </div>
            <Modal.Footer>
              <Button variant="secondary" onClick={() => {
                setShowRedeemModal(false);
                setRedeemForm({ card_id: '', amount: '', order_id: '' });
              }}>Cancel</Button>
              <Button onClick={handleRedeem}>Redeem</Button>
            </Modal.Footer>
          </div>
        </Modal>
      )}

      {/* Check Balance Modal */}
      {showBalanceModal && (
        <Modal isOpen={true} onClose={() => {
          setShowBalanceModal(false);
          setBalanceCheck({ card_number: '', balance: null });
        }} title="Check Gift Card Balance">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Card Number <span className="text-red-500">*</span></label>
              <input type="text" value={balanceCheck.card_number}
                onChange={e => setBalanceCheck({...balanceCheck, card_number: e.target.value, balance: null})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="GC-..." autoFocus />
            </div>
            {balanceCheck.balance !== null && (
              <div className="bg-green-50 border-2 border-green-200 rounded-lg p-4">
                <div className="text-sm text-gray-600 mb-1">Current Balance</div>
                <div className="text-2xl font-bold text-green-700">${parseFloat(balanceCheck.balance).toFixed(2)}</div>
              </div>
            )}
            <Modal.Footer>
              <Button variant="secondary" onClick={() => {
                setShowBalanceModal(false);
                setBalanceCheck({ card_number: '', balance: null });
              }}>Close</Button>
              <Button onClick={handleCheckBalance}>Check Balance</Button>
            </Modal.Footer>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default GiftCardManagement;
