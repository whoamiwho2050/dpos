import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams, useOutletContext, Link } from 'react-router-dom';
import { Users, Share2, Plus, ShoppingCart, ArrowLeft, Copy, Check, Trash2 } from 'lucide-react';
import { publicAPI } from '../../api';
import { useCart } from '../../contexts/CartContext';
import io from 'socket.io-client';
import { WS_URL } from '../../config';

function GroupOrder() {
  const { code } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const outletContext = useOutletContext() || {};
  const restaurant = outletContext.restaurant || {};
  const sym = restaurant?.currency_symbol || '$';
  const { cart, clearCart } = useCart();
  const [groupData, setGroupData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [participantName, setParticipantName] = useState('');
  const [nameSet, setNameSet] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);

  const [creating, setCreating] = useState(!code);
  const [hostName, setHostName] = useState('');
  const [createdCode, setCreatedCode] = useState(null);

  const tableId = searchParams.get('table');

  const fetchGroupData = useCallback(() => {
    const activeCode = code || createdCode;
    if (!activeCode) return;
    publicAPI.getGroupOrder(activeCode)
      .then(res => { setGroupData(res.data); setLoading(false); })
      .catch(() => { setError('Group order not found'); setLoading(false); });
  }, [code, createdCode]);

  useEffect(() => {
    if (code || createdCode) {
      fetchGroupData();
      const socket = io(WS_URL);
      const activeCode = code || createdCode;
      socket.on(`group:${activeCode}:updated`, fetchGroupData);
      return () => socket.disconnect();
    } else {
      setLoading(false);
    }
  }, [code, createdCode, fetchGroupData]);

  const handleCreateGroup = async () => {
    if (!hostName.trim()) { setError('Please enter your name'); return; }
    setSubmitting(true);
    try {
      const res = await publicAPI.createGroupOrder({ host_name: hostName, table_id: tableId || null });
      setCreatedCode(res.data.session_code);
      setCreating(false);
      setParticipantName(hostName);
      setNameSet(true);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create group order');
    } finally { setSubmitting(false); }
  };

  const handleAddMyItems = async () => {
    if (cart.length === 0) { setError('Add some items to your cart first'); return; }
    const activeCode = code || createdCode;
    setSubmitting(true);
    try {
      await publicAPI.addGroupOrderItems(activeCode, {
        participant_name: participantName,
        items: cart.map(c => ({
          menu_item_id: c.id,
          quantity: c.quantity,
          price: c.finalPrice || c.price,
          modifiers: c.modifiers || [],
          special_instructions: c.specialInstructions || '',
        })),
      });
      clearCart();
      fetchGroupData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to add items');
    } finally { setSubmitting(false); }
  };

  const handleCheckout = async () => {
    const activeCode = code || createdCode;
    setSubmitting(true);
    try {
      const res = await publicAPI.checkoutGroupOrder(activeCode, { customer_name: groupData.host_name });
      navigate(`/order/track/${res.data.order_number}`);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to checkout');
    } finally { setSubmitting(false); }
  };

  const shareLink = `${window.location.origin}/order/group/${code || createdCode}${tableId ? `?table=${tableId}` : ''}`;

  const copyLink = () => {
    navigator.clipboard.writeText(shareLink).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  if (creating) {
    return (
      <div className="max-w-lg mx-auto space-y-5 animate-fade-in">
        <Link to="/order" className="inline-flex items-center gap-1.5 text-primary-600 hover:text-primary-700 text-sm font-medium">
          <ArrowLeft size={16} /> Back to Menu
        </Link>
        <div className="bg-white rounded-2xl shadow-soft p-8 space-y-5">
          <div className="text-center">
            <div className="w-16 h-16 gradient-primary rounded-full flex items-center justify-center mx-auto mb-4 shadow-glow">
              <Users className="text-white" size={28} />
            </div>
            <h2 className="text-2xl font-bold text-gray-900">Start a Group Order</h2>
            <p className="text-sm text-gray-500 mt-2">Share a link with friends so everyone can add their items.</p>
          </div>
          <input type="text" placeholder="Your name *" value={hostName} onChange={e => setHostName(e.target.value)}
            className="input-premium" />
          {error && <p className="text-sm text-red-600 bg-red-50 rounded-xl px-4 py-2">{error}</p>}
          <button onClick={handleCreateGroup} disabled={submitting}
            className="btn-primary">
            {submitting ? 'Creating...' : 'Create Group Order'}
          </button>
        </div>
      </div>
    );
  }

  if (loading) return (
    <div className="flex items-center justify-center py-20">
      <div className="w-10 h-10 border-3 border-primary-600 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  if (error && !groupData) return (
    <div className="text-center py-20 animate-fade-in">
      <div className="text-4xl mb-3">😕</div>
      <p className="text-gray-500 text-lg font-medium">{error}</p>
      <Link to="/order" className="text-primary-600 hover:underline mt-4 inline-block font-medium">Back to Menu</Link>
    </div>
  );

  const isClosed = groupData?.status === 'closed';

  return (
    <div className="max-w-lg mx-auto space-y-5 animate-fade-in">
      <Link to="/order" className="inline-flex items-center gap-1.5 text-primary-600 hover:text-primary-700 text-sm font-medium">
        <ArrowLeft size={16} /> Back to Menu
      </Link>

      <div className="bg-white rounded-2xl shadow-soft p-6">
        <div className="text-center mb-5">
          <div className="flex items-center justify-center gap-2 mb-2">
            <div className="w-10 h-10 gradient-primary rounded-full flex items-center justify-center">
              <Users className="text-white" size={20} />
            </div>
          </div>
          <h2 className="text-xl font-bold text-gray-900">Group Order</h2>
          <div className="inline-flex items-center gap-2 bg-gray-50 rounded-xl px-4 py-2 mt-2">
            <span className="font-mono font-bold text-lg text-primary-600">{code || createdCode}</span>
          </div>
          <p className="text-sm text-gray-500 mt-1">Host: {groupData?.host_name}</p>
          {isClosed && <span className="inline-block mt-2 px-3 py-1 bg-gray-100 text-gray-500 rounded-full text-xs font-semibold">Closed</span>}
        </div>

        {/* Share Link */}
        {!isClosed && (
          <div className="mb-5 p-4 bg-blue-50 rounded-2xl">
            <p className="text-xs text-blue-700 font-semibold mb-2">Share with friends</p>
            <div className="flex gap-2">
              <input type="text" readOnly value={shareLink} className="flex-1 px-3 py-2 bg-white border border-blue-200 rounded-xl text-xs font-mono truncate" />
              <button onClick={copyLink} className="px-3 py-2 gradient-primary text-white rounded-xl text-xs font-semibold flex items-center gap-1 whitespace-nowrap shadow-soft">
                {copied ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}
              </button>
            </div>
          </div>
        )}

        {/* Set participant name */}
        {!nameSet && !isClosed && (
          <div className="mb-5 p-4 bg-amber-50 rounded-2xl space-y-2">
            <p className="text-sm font-semibold text-amber-800">What's your name?</p>
            <div className="flex gap-2">
              <input type="text" placeholder="Your name" value={participantName} onChange={e => setParticipantName(e.target.value)}
                className="input-premium flex-1" />
              <button onClick={() => participantName.trim() && setNameSet(true)}
                className="px-5 py-2.5 gradient-primary text-white rounded-xl text-sm font-semibold shadow-soft">Join</button>
            </div>
          </div>
        )}

        {/* Participants */}
        <div className="space-y-3 mb-5">
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Participants</h3>
          {groupData?.participants && Object.entries(groupData.participants).map(([name, items]) => (
            <div key={name} className="bg-gray-50 rounded-xl p-3">
              <div className="font-semibold text-sm text-gray-900 mb-1.5">{name}</div>
              {items.map((item, i) => (
                <div key={i} className="flex justify-between text-xs text-gray-600 py-0.5">
                  <span>{item.quantity}x {item.item_name}</span>
                  <span className="font-medium">{sym}{(item.price * item.quantity).toFixed(2)}</span>
                </div>
              ))}
              <div className="text-xs font-bold text-gray-900 mt-1.5 text-right">
                {sym}{items.reduce((s, i) => s + i.price * i.quantity, 0).toFixed(2)}
              </div>
            </div>
          ))}
          {(!groupData?.participants || Object.keys(groupData.participants).length === 0) && (
            <div className="text-center py-6">
              <div className="text-3xl mb-2">👥</div>
              <p className="text-sm text-gray-400">No items added yet</p>
              <p className="text-xs text-gray-400 mt-0.5">Browse the menu and add your items!</p>
            </div>
          )}
        </div>

        {/* Total */}
        {groupData?.total > 0 && (
          <div className="border-t border-gray-100 pt-3 mb-5 flex justify-between items-baseline">
            <span className="font-bold text-gray-900">Group Total</span>
            <span className="text-xl font-bold text-primary-600">{sym}{(groupData.total || 0).toFixed(2)}</span>
          </div>
        )}

        {error && <div className="bg-red-50 text-red-700 text-sm rounded-xl px-4 py-2.5 font-medium mb-3">{error}</div>}

        {/* Actions */}
        {!isClosed && nameSet && (
          <div className="space-y-2">
            <button onClick={() => navigate(`/order${tableId ? `?table=${tableId}` : ''}`)}
              className="w-full py-3 bg-gray-50 hover:bg-gray-100 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors">
              <Plus size={16} /> Browse Menu
            </button>
            {cart.length > 0 && (
              <button onClick={handleAddMyItems} disabled={submitting}
                className="w-full py-3 gradient-primary text-white rounded-xl text-sm font-semibold hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-2 shadow-soft">
                <ShoppingCart size={16} /> Add My Cart ({cart.length} items)
              </button>
            )}
            {groupData?.items?.length > 0 && (
              <button onClick={handleCheckout} disabled={submitting}
                className="btn-primary !bg-green-600 flex items-center justify-center gap-2">
                {submitting ? 'Placing Order...' : `Place Group Order — ${sym}${(groupData.total || 0).toFixed(2)}`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default GroupOrder;
