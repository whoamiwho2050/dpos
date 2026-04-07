import React, { useState, useEffect } from 'react';
import axios from 'axios';
import socket from '../socket';
import { Gift, Star, TrendingUp, TrendingDown, Award } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';
import { API_BASE_URL } from '../config';

function LoyaltyProgram() {
  const [loyaltyAccounts, setLoyaltyAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [loyaltyData, setLoyaltyData] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [showRedeemModal, setShowRedeemModal] = useState(false);
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [redeemNotes, setRedeemNotes] = useState('');

  useEffect(() => {
    loadLoyaltyAccounts();

    socket.on('loyalty:updated', () => {
      loadLoyaltyAccounts();
      if (selectedCustomer) {
        loadCustomerLoyalty(selectedCustomer);
      }
    });

    return () => {
      socket.off('loyalty:updated');
    };
  }, [selectedCustomer]);

  const loadLoyaltyAccounts = async () => {
    try {
      const res = await axios.get(`${API_BASE_URL}/loyalty`);
      setLoyaltyAccounts(res.data);
      setLoading(false);
    } catch (error) {
      console.error('Error loading loyalty accounts:', error);
      setLoading(false);
    }
  };

  const loadCustomerLoyalty = async (customerId) => {
    try {
      const [loyaltyRes, transactionsRes] = await Promise.all([
        axios.get(`${API_BASE_URL}/customers/${customerId}/loyalty`),
        axios.get(`${API_BASE_URL}/customers/${customerId}/loyalty/transactions`)
      ]);
      setLoyaltyData(loyaltyRes.data);
      setTransactions(transactionsRes.data);
    } catch (error) {
      console.error('Error loading customer loyalty:', error);
    }
  };

  const handleRedeem = async () => {
    if (!selectedCustomer || !redeemPoints || redeemPoints <= 0) {
      toast.error('Please enter valid points to redeem');
      return;
    }

    try {
      await axios.post(`${API_BASE_URL}/customers/${selectedCustomer}/loyalty/redeem`, {
        points: parseInt(redeemPoints),
        notes: redeemNotes || 'Points redeemed'
      });
      toast.success('Points redeemed successfully');
      setShowRedeemModal(false);
      setRedeemPoints(0);
      setRedeemNotes('');
      loadCustomerLoyalty(selectedCustomer);
      loadLoyaltyAccounts();
    } catch (error) {
      toast.error('Error redeeming points: ' + (error.response?.data?.error || error.message));
    }
  };

  const getTierBadge = (tier) => {
    const variants = {
      Bronze: 'default',
      Silver: 'info',
      Gold: 'warning'
    };
    return variants[tier] || 'default';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Spinner size="xl" />
      </div>
    );
  }

  const totalPoints = loyaltyAccounts.reduce((sum, acc) => sum + acc.points_balance, 0);
  const bronzeCount = loyaltyAccounts.filter(a => a.tier === 'Bronze').length;
  const silverCount = loyaltyAccounts.filter(a => a.tier === 'Silver').length;
  const goldCount = loyaltyAccounts.filter(a => a.tier === 'Gold').length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <Card.Header>
            <Card.Title>Loyalty Program Overview</Card.Title>
          </Card.Header>
          <Card.Content>
            <div className="text-center py-6">
              <div className="text-5xl font-bold text-primary-600 mb-2">
                {totalPoints.toLocaleString()}
              </div>
              <p className="text-gray-600">Total Points in System</p>
            </div>
            <div className="grid grid-cols-3 gap-4 mt-6">
              <div className="text-center p-4 bg-orange-50 rounded-lg border-2 border-orange-200">
                <Award className="w-8 h-8 mx-auto mb-2 text-orange-600" />
                <div className="text-2xl font-bold text-orange-600">{bronzeCount}</div>
                <div className="text-sm text-gray-600">Bronze</div>
              </div>
              <div className="text-center p-4 bg-gray-50 rounded-lg border-2 border-gray-300">
                <Award className="w-8 h-8 mx-auto mb-2 text-gray-500" />
                <div className="text-2xl font-bold text-gray-600">{silverCount}</div>
                <div className="text-sm text-gray-600">Silver</div>
              </div>
              <div className="text-center p-4 bg-yellow-50 rounded-lg border-2 border-yellow-300">
                <Award className="w-8 h-8 mx-auto mb-2 text-yellow-600" />
                <div className="text-2xl font-bold text-yellow-600">{goldCount}</div>
                <div className="text-sm text-gray-600">Gold</div>
              </div>
            </div>
          </Card.Content>
        </Card>

        {selectedCustomer && loyaltyData && (
          <Card>
            <Card.Header>
              <Card.Title>Customer Loyalty Details</Card.Title>
            </Card.Header>
            <Card.Content>
              {(() => {
                const customer = loyaltyAccounts.find(acc => acc.customer_id === selectedCustomer);
                return customer && (
                  <div className="mb-4 pb-4 border-b border-gray-200">
                    <div className="space-y-2 text-sm">
                      <div><strong>Customer:</strong> {customer.customer_name}</div>
                      {customer.phone && <div><strong>Phone:</strong> {customer.phone}</div>}
                      <div><strong>Total Orders:</strong> {customer.total_orders || 0}</div>
                      <div><strong>Total Spent:</strong> ${parseFloat(customer.total_spent || 0).toFixed(2)}</div>
                    </div>
                  </div>
                );
              })()}
              <div className="text-center mb-4">
                <div className="text-4xl font-bold text-primary-600 mb-2">
                  {loyaltyData.points_balance}
                </div>
                <p className="text-gray-600 mb-3">Points Balance</p>
                <Badge variant={getTierBadge(loyaltyData.tier)} size="lg">
                  {loyaltyData.tier} Tier
                </Badge>
              </div>
              <p className="text-center text-gray-600 mb-4">
                Total Points Earned: {loyaltyData.total_points_earned}
              </p>
              <Button
                onClick={() => setShowRedeemModal(true)}
                className="w-full"
              >
                <Gift className="w-4 h-4 mr-2" />
                Redeem Points
              </Button>
            </Card.Content>
          </Card>
        )}
      </div>

      <Card>
        <Card.Header>
          <Card.Title>Loyalty Accounts</Card.Title>
        </Card.Header>
        <Card.Content>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b-2 border-gray-200">
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Customer</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Phone</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Orders</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Spent</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Tier</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Points</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loyaltyAccounts.map(account => (
                  <tr key={account.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                    <td className="py-3 px-4 font-semibold">{account.customer_name}</td>
                    <td className="py-3 px-4 text-gray-600">{account.phone || '-'}</td>
                    <td className="py-3 px-4">{account.total_orders || 0}</td>
                    <td className="py-3 px-4">${parseFloat(account.total_spent || 0).toFixed(2)}</td>
                    <td className="py-3 px-4">
                      <Badge variant={getTierBadge(account.tier)} size="sm">
                        {account.tier}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 font-semibold">{account.points_balance}</td>
                    <td className="py-3 px-4">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setSelectedCustomer(account.customer_id);
                          loadCustomerLoyalty(account.customer_id);
                        }}
                      >
                        View Details
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {loyaltyAccounts.length === 0 && (
            <div className="text-center py-12 text-gray-500">
              <Gift className="w-16 h-16 mx-auto mb-4 text-gray-300" />
              <p>No loyalty accounts found. Customers will automatically get loyalty accounts when they place orders.</p>
            </div>
          )}
        </Card.Content>
      </Card>

      {selectedCustomer && transactions.length > 0 && (
        <Card>
          <Card.Header>
            <Card.Title>Transaction History</Card.Title>
          </Card.Header>
          <Card.Content>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b-2 border-gray-200">
                    <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Date</th>
                    <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Type</th>
                    <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Points Change</th>
                    <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map(transaction => (
                    <tr key={transaction.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                      <td className="py-3 px-4 text-sm text-gray-600">
                        {new Date(transaction.created_at).toLocaleString()}
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant={transaction.points_change > 0 ? 'success' : 'warning'} size="sm">
                          {transaction.transaction_type}
                        </Badge>
                      </td>
                      <td className={`py-3 px-4 font-bold ${
                        transaction.points_change > 0 ? 'text-green-600' : 'text-red-600'
                      }`}>
                        {transaction.points_change > 0 ? (
                          <span className="flex items-center gap-1">
                            <TrendingUp className="w-4 h-4" />
                            +{transaction.points_change}
                          </span>
                        ) : (
                          <span className="flex items-center gap-1">
                            <TrendingDown className="w-4 h-4" />
                            {transaction.points_change}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-gray-600">{transaction.notes || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card.Content>
        </Card>
      )}

      <Modal
        isOpen={showRedeemModal}
        onClose={() => setShowRedeemModal(false)}
        title="Redeem Points"
      >
        <div className="space-y-4">
          <div className="bg-gray-50 rounded-lg p-4">
            <p className="text-sm text-gray-600 mb-1">Available Points</p>
            <p className="text-2xl font-bold text-primary-600">{loyaltyData?.points_balance || 0}</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Points to Redeem</label>
            <input
              type="number"
              className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              value={redeemPoints}
              onChange={(e) => setRedeemPoints(e.target.value)}
              min="1"
              max={loyaltyData?.points_balance || 0}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Notes (Optional)</label>
            <textarea
              className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent resize-vertical min-h-[100px]"
              value={redeemNotes}
              onChange={(e) => setRedeemNotes(e.target.value)}
              placeholder="Reason for redemption..."
            />
          </div>

          <Modal.Footer>
            <Button variant="secondary" onClick={() => setShowRedeemModal(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleRedeem}
              disabled={!redeemPoints || redeemPoints <= 0 || redeemPoints > (loyaltyData?.points_balance || 0)}
            >
              Redeem
            </Button>
          </Modal.Footer>
        </div>
      </Modal>
    </div>
  );
}

export default LoyaltyProgram;
