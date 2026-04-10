import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useMarketplaceAdmin } from '../../hooks/useMarketplaceAdmin';
import { Loading, StatusBadge, formatDate } from './ui';
import toast from 'react-hot-toast';
import {
  ArrowLeft, Store, ExternalLink, UserCheck, Tag, QrCode,
  Pause, Play, Shield, ArrowUpRight,
} from 'lucide-react';

// ── Local shared primitives ──────────────────────────────────────────────────

function Card({ title, children, action }) {
  return (
    <div className="bg-white rounded-lg border border-gray-200 p-6">
      {title && (
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider">{title}</h3>
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

function StatCard({ label, value, color = 'bg-indigo-50 text-indigo-700' }) {
  return (
    <div className={`rounded-lg p-4 ${color}`}>
      <p className="text-xs opacity-70 mb-1">{label}</p>
      <p className="text-2xl font-bold">{value}</p>
    </div>
  );
}

function TypeBadge({ type }) {
  if (type === 'pos_tenant' || type === 'pos') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-teal-100 text-teal-700">
        <Store size={10} />
        POS
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
      Standalone
    </span>
  );
}

function SBadge({ status }) {
  return <StatusBadge status={status} size="xs" />;
}

// ── Offer discount label ─────────────────────────────────────────────────────

function discountLabel(offer) {
  if (!offer) return '—';
  if (offer.discount_type === 'percentage') return `${offer.discount_value}% off`;
  if (offer.discount_type === 'fixed') return `$${offer.discount_value} off`;
  return offer.discount_type || '—';
}

// ── Main component ───────────────────────────────────────────────────────────

export default function MarketplaceVenueDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    getVendor,
    approveVendor,
    suspendVendor,
    reinstateVendor,
    pauseOffer,
    impersonateVenue,
  } = useMarketplaceAdmin();

  const [vendor, setVendor] = useState(null);
  const [listings, setListings] = useState([]);
  const [offers, setOffers] = useState([]);
  const [redemptions, setRedemptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  const loadVenue = useCallback(async () => {
    try {
      setLoading(true);
      const res = await getVendor(id);
      const data = res.data || {};
      setVendor(data.vendor || null);
      setListings(data.listings || []);
      setOffers(data.offers || []);
      setRedemptions(data.recent_redemptions || []);
    } catch (err) {
      toast.error('Failed to load venue');
      navigate('/super-admin/marketplace');
    } finally {
      setLoading(false);
    }
  }, [id, getVendor, navigate]);

  useEffect(() => { loadVenue(); }, [loadVenue]);

  // ── Admin actions ──────────────────────────────────────────────────────────

  const handleApprove = async () => {
    setActionLoading(true);
    try {
      await approveVendor(id);
      toast.success('Vendor approved');
      loadVenue();
    } catch { toast.error('Failed to approve vendor'); }
    finally { setActionLoading(false); }
  };

  const handleSuspend = async () => {
    const reason = window.prompt('Reason for suspension (optional):');
    if (reason === null) return; // cancelled
    setActionLoading(true);
    try {
      await suspendVendor(id, reason);
      toast.success('Vendor suspended');
      loadVenue();
    } catch { toast.error('Failed to suspend vendor'); }
    finally { setActionLoading(false); }
  };

  const handleReinstate = async () => {
    setActionLoading(true);
    try {
      await reinstateVendor(id);
      toast.success('Vendor reinstated');
      loadVenue();
    } catch { toast.error('Failed to reinstate vendor'); }
    finally { setActionLoading(false); }
  };

  const handleImpersonate = async () => {
    setActionLoading(true);
    try {
      const res = await impersonateVenue(id);
      const token = res.data?.token;
      if (!token) throw new Error('No token returned');
      // Open marketplace-vendor app with impersonation token
      const vendorAppUrl = process.env.REACT_APP_MARKETPLACE_VENDOR_URL || 'http://localhost:8082';
      window.open(`${vendorAppUrl}?impersonate=${token}`, '_blank');
      toast.success('Impersonation session opened');
    } catch { toast.error('Failed to start impersonation session'); }
    finally { setActionLoading(false); }
  };

  const handlePauseOffer = async (offerId) => {
    const reason = window.prompt('Reason for pausing this offer (optional):');
    if (reason === null) return;
    try {
      await pauseOffer(offerId, reason);
      toast.success('Offer paused');
      loadVenue();
    } catch { toast.error('Failed to pause offer'); }
  };

  // ── Loading state ──────────────────────────────────────────────────────────

  if (loading || !vendor) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loading />
      </div>
    );
  }

  const isPending = vendor.status === 'pending' || vendor.status === 'pending_approval';
  const isSuspended = vendor.status === 'suspended';
  const isPosVendor = vendor.vendor_type === 'pos_tenant' || vendor.vendor_type === 'pos';

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/super-admin/marketplace')}
            className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            title="Back to venues"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold text-gray-900">{vendor.business_name}</h1>
              <SBadge status={vendor.status} />
              <TypeBadge type={vendor.vendor_type} />
            </div>
            <p className="text-sm text-gray-500 mt-0.5">
              {vendor.slug && <span>@{vendor.slug} &middot; </span>}
              {vendor.city}{vendor.suburb ? `, ${vendor.suburb}` : ''}
              {vendor.created_at && <span> &middot; Joined {formatDate(vendor.created_at)}</span>}
            </p>
          </div>
        </div>

        {/* Admin action buttons */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={handleImpersonate}
            disabled={actionLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors"
          >
            <UserCheck size={14} />
            Impersonate
          </button>
          {isPending && (
            <button
              onClick={handleApprove}
              disabled={actionLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-colors"
            >
              <Shield size={14} />
              Approve
            </button>
          )}
          {isSuspended ? (
            <button
              onClick={handleReinstate}
              disabled={actionLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-colors"
            >
              <Play size={14} />
              Reinstate
            </button>
          ) : (
            !isPending && (
              <button
                onClick={handleSuspend}
                disabled={actionLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50 transition-colors"
              >
                <Pause size={14} />
                Suspend
              </button>
            )
          )}
        </div>
      </div>

      {/* ── Stats row ──────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <StatCard label="Offers" value={offers.length} color="bg-indigo-50 text-indigo-700" />
        <StatCard label="Listings" value={listings.length} color="bg-blue-50 text-blue-700" />
        <StatCard label="Recent Redemptions" value={redemptions.length} color="bg-emerald-50 text-emerald-700" />
        <div className="bg-white rounded-lg border border-gray-200 p-4">
          <p className="text-xs text-gray-400 mb-1">Status</p>
          <div className="mt-1">
            <SBadge status={vendor.status} />
          </div>
          {vendor.plan && (
            <p className="text-xs text-gray-400 mt-1.5 capitalize">{vendor.plan} plan</p>
          )}
        </div>
      </div>

      {/* ── Two-column layout ───────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* Left column */}
        <div className="space-y-6 lg:col-span-1">

          {/* Profile card */}
          <Card
            title="Profile"
            action={
              <button
                onClick={handleImpersonate}
                disabled={actionLoading}
                className="text-xs text-indigo-600 flex items-center gap-1 hover:underline disabled:opacity-50"
              >
                <ExternalLink size={11} />
                Edit via Impersonation
              </button>
            }
          >
            <dl className="space-y-3 text-sm">
              {vendor.address && (
                <div>
                  <dt className="text-xs text-gray-400">Address</dt>
                  <dd className="text-gray-900 font-medium mt-0.5">{vendor.address}</dd>
                </div>
              )}
              {(vendor.city || vendor.suburb) && (
                <div>
                  <dt className="text-xs text-gray-400">City / Suburb</dt>
                  <dd className="text-gray-900 font-medium mt-0.5">
                    {[vendor.city, vendor.suburb].filter(Boolean).join(', ')}
                  </dd>
                </div>
              )}
              {vendor.phone && (
                <div>
                  <dt className="text-xs text-gray-400">Phone</dt>
                  <dd className="text-gray-900 font-medium mt-0.5">{vendor.phone}</dd>
                </div>
              )}
              {vendor.email && (
                <div>
                  <dt className="text-xs text-gray-400">Email</dt>
                  <dd className="text-gray-900 font-medium mt-0.5 break-all">{vendor.email}</dd>
                </div>
              )}
              {vendor.cuisine_tags && vendor.cuisine_tags.length > 0 && (
                <div>
                  <dt className="text-xs text-gray-400">Cuisines</dt>
                  <dd className="mt-1 flex flex-wrap gap-1">
                    {vendor.cuisine_tags.map(tag => (
                      <span key={tag} className="px-2 py-0.5 bg-gray-100 text-gray-600 text-xs rounded-full">
                        {tag}
                      </span>
                    ))}
                  </dd>
                </div>
              )}
              {vendor.description && (
                <div>
                  <dt className="text-xs text-gray-400">Description</dt>
                  <dd className="text-gray-700 mt-0.5 text-xs leading-relaxed">{vendor.description}</dd>
                </div>
              )}
            </dl>
          </Card>

          {/* POS tenant link / upgrade */}
          <Card title="POS Integration">
            {isPosVendor && vendor.tenant_id ? (
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-900">POS Tenant #{vendor.tenant_id}</p>
                  <p className="text-xs text-gray-400 mt-0.5">This venue is linked to a POS tenant</p>
                </div>
                <button
                  onClick={() => navigate(`/super-admin/tenants/${vendor.tenant_id}`)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors"
                >
                  <ExternalLink size={12} />
                  View Tenant
                </button>
              </div>
            ) : (
              <div>
                <p className="text-sm text-gray-600 mb-3">
                  This venue is <span className="font-medium">standalone</span> — not connected to a POS system.
                </p>
                <button
                  onClick={() => navigate(`/super-admin/marketplace/upgrade/${id}`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors"
                >
                  <ArrowUpRight size={14} />
                  Upgrade to POS
                </button>
              </div>
            )}
          </Card>
        </div>

        {/* Right column */}
        <div className="space-y-6 lg:col-span-2">

          {/* Offers table */}
          <Card title="Offers">
            {offers.length === 0 ? (
              <div className="text-center py-8 text-gray-400">
                <Tag size={28} className="mx-auto mb-2 opacity-40" />
                <p className="text-sm">No offers yet</p>
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 text-xs text-gray-500 uppercase">
                    <th className="text-left pb-2 pr-4">Title</th>
                    <th className="text-left pb-2 pr-4">Discount</th>
                    <th className="text-left pb-2 pr-4">Status</th>
                    <th className="pb-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {offers.map(offer => (
                    <tr key={offer.id} className="hover:bg-gray-50 transition-colors">
                      <td className="py-2.5 pr-4 font-medium text-gray-900">
                        {offer.title || offer.name || '—'}
                      </td>
                      <td className="py-2.5 pr-4 text-gray-600">
                        {discountLabel(offer)}
                      </td>
                      <td className="py-2.5 pr-4">
                        <SBadge status={offer.status} />
                      </td>
                      <td className="py-2.5 text-right">
                        {offer.status === 'active' && (
                          <button
                            onClick={() => handlePauseOffer(offer.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md bg-amber-50 text-amber-700 hover:bg-amber-100 transition-colors"
                            title="Pause offer"
                          >
                            <Pause size={11} />
                            Pause
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          {/* Redemptions table */}
          <Card title="Recent Redemptions">
            {redemptions.length === 0 ? (
              <div className="text-center py-8 text-gray-400">
                <QrCode size={28} className="mx-auto mb-2 opacity-40" />
                <p className="text-sm">No recent redemptions</p>
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 text-xs text-gray-500 uppercase">
                    <th className="text-left pb-2 pr-4">Offer</th>
                    <th className="text-left pb-2 pr-4">Consumer</th>
                    <th className="text-right pb-2 pr-4">Amount</th>
                    <th className="text-right pb-2">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {redemptions.map((r, idx) => (
                    <tr key={r.id || idx} className="hover:bg-gray-50 transition-colors">
                      <td className="py-2.5 pr-4 text-gray-900 font-medium">
                        {r.offer_title || r.offer?.title || '—'}
                      </td>
                      <td className="py-2.5 pr-4 text-gray-600 text-xs">
                        {r.consumer_email || r.consumer?.email || '—'}
                      </td>
                      <td className="py-2.5 pr-4 text-right text-gray-900">
                        {r.amount != null ? `$${Number(r.amount).toFixed(2)}` : '—'}
                      </td>
                      <td className="py-2.5 text-right text-gray-400 text-xs">
                        {formatDate(r.redeemed_at || r.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
