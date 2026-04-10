import React, { useState, useEffect, useCallback } from 'react';
import { useMarketplaceAdmin } from '../../hooks/useMarketplaceAdmin';
import { Store, ExternalLink, UserCheck, RefreshCw, Tag, Star, QrCode, DollarSign, Unlink, Loader2, ToggleLeft, ToggleRight } from 'lucide-react';
import toast from 'react-hot-toast';

export default function MarketplaceTab({ tenant }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [enabling, setEnabling] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [actionLoading, setActionLoading] = useState({});

  const { getTenantVenue, enableMarketplace, toggleVenuePublished, impersonateVenue, importMenu, pauseOffer } = useMarketplaceAdmin();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getTenantVenue(tenant.id);
      setData(res.data);
    } catch {
      setData({ linked: false });
    } finally {
      setLoading(false);
    }
  }, [tenant.id]);

  useEffect(() => { load(); }, [load]);

  const handleEnable = async () => {
    setEnabling(true);
    try {
      await enableMarketplace(tenant.id);
      toast.success('Marketplace enabled — tenant must re-login to see it in POS');
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to enable marketplace');
    } finally {
      setEnabling(false);
    }
  };

  const handleTogglePublished = async () => {
    if (!data?.venue) return;
    const newPublished = !data.venue.is_published;
    setToggling(true);
    try {
      await toggleVenuePublished(data.venue.id, newPublished);
      toast.success(newPublished ? 'Venue published on marketplace' : 'Venue unpublished from marketplace');
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to toggle venue status');
    } finally {
      setToggling(false);
    }
  };

  const handleImpersonate = async () => {
    setActionLoading(p => ({ ...p, impersonate: true }));
    try {
      const res = await impersonateVenue(data.venue.id);
      const token = res.data.token;
      window.open(`http://localhost:5175/?admin_token=${token}`, '_blank');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to impersonate vendor');
    } finally {
      setActionLoading(p => ({ ...p, impersonate: false }));
    }
  };

  const handleImportMenu = async () => {
    setActionLoading(p => ({ ...p, importMenu: true }));
    try {
      const res = await importMenu(tenant.id);
      const d = res.data;
      const synced = d.synced || {};
      toast.success(
        `POS menu synced: ${synced.categories || 0} categories, ${synced.items || 0} items`,
        { duration: 5000 }
      );
    } catch (err) {
      toast.error(err.response?.data?.error || 'Menu sync failed');
    } finally {
      setActionLoading(p => ({ ...p, importMenu: false }));
    }
  };

  const handlePauseOffer = async (offerId, currentStatus) => {
    const key = `offer_${offerId}`;
    setActionLoading(p => ({ ...p, [key]: true }));
    try {
      await pauseOffer(offerId, 'Admin action');
      toast.success(currentStatus === 'active' ? 'Offer paused' : 'Offer resumed');
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update offer');
    } finally {
      setActionLoading(p => ({ ...p, [key]: false }));
    }
  };

  const handleUnlink = () => {
    if (window.confirm('Are you sure you want to unlink this tenant from the marketplace? This action is not yet implemented.')) {
      toast('Unlink not yet implemented', { icon: 'ℹ️' });
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin w-8 h-8 border-4 border-teal-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  // State A — Not enabled
  if (!data?.linked) {
    return (
      <div className="bg-white rounded-lg border border-gray-200 p-6 flex flex-col items-center justify-center py-16 text-center">
        <div className="w-14 h-14 rounded-full bg-gray-100 flex items-center justify-center mb-4">
          <Store size={24} className="text-gray-400" />
        </div>
        <h3 className="text-base font-semibold text-gray-900 mb-1">Marketplace not enabled for this tenant</h3>
        <p className="text-sm text-gray-500 mb-6 max-w-sm">
          Enabling marketplace will create a venue listing and allow this tenant to publish deals on the platform.
        </p>
        <button
          onClick={handleEnable}
          disabled={enabling}
          className="flex items-center gap-2 bg-teal-600 text-white hover:bg-teal-700 rounded-lg px-5 py-2.5 text-sm font-medium disabled:opacity-50 transition-colors"
        >
          {enabling ? <Loader2 size={14} className="animate-spin" /> : <Store size={14} />}
          {enabling ? 'Enabling...' : 'Enable Marketplace'}
        </button>
      </div>
    );
  }

  // State B — Enabled
  const { venue, offers = [], stats = {}, team = [] } = data;
  const activeOffers = offers.filter(o => o.status === 'active');
  const recentOffers = offers.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Venue Card */}
      <div className="bg-white rounded-lg border border-gray-200 p-6">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-teal-50 flex items-center justify-center">
              <Store size={20} className="text-teal-600" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-gray-900">{venue.name}</h3>
              <p className="text-sm text-gray-500">/{venue.slug}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {/* Published toggle */}
            <button
              onClick={handleTogglePublished}
              disabled={toggling}
              className="flex items-center gap-2 transition-colors"
              title={venue.is_published ? 'Click to unpublish' : 'Click to publish'}
            >
              {toggling ? (
                <Loader2 size={16} className="animate-spin text-gray-400" />
              ) : venue.is_published ? (
                <ToggleRight size={28} className="text-green-600" />
              ) : (
                <ToggleLeft size={28} className="text-gray-400" />
              )}
              {venue.is_published ? (
                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">Published</span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">Unpublished</span>
              )}
            </button>
          </div>
        </div>
        <p className="text-xs text-gray-400 mt-3">venue_id: {venue.id} · tkawa_tenant_id: {venue.tkawa_tenant_id}</p>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <StatCard icon={<Tag size={16} className="text-teal-600" />} value={activeOffers.length} label="Active Offers" bg="bg-teal-50" />
        <StatCard icon={<QrCode size={16} className="text-blue-600" />} value={stats.total_redemptions ?? 0} label="Total Redemptions" bg="bg-blue-50" />
        <StatCard
          icon={<DollarSign size={16} className="text-emerald-600" />}
          value={`$${((stats.total_revenue ?? 0) / 100).toFixed(2)}`}
          label="Revenue"
          bg="bg-emerald-50"
        />
        <StatCard icon={<Star size={16} className="text-violet-600" />} value={team.length} label="Team Size" bg="bg-violet-50" />
      </div>

      {/* Recent Offers */}
      <div className="bg-white rounded-lg border border-gray-200 p-6">
        <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4">Recent Offers</h3>
        {recentOffers.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-6">No offers yet</p>
        ) : (
          <div className="space-y-2">
            {recentOffers.map(offer => (
              <div key={offer.id} className="flex items-center justify-between p-3 rounded-lg border border-gray-100 hover:bg-gray-50">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{offer.title}</p>
                    <p className="text-xs text-gray-500">
                      {offer.discount_type === 'percent'
                        ? `${offer.discount_value}% off`
                        : `$${(offer.discount_value / 100).toFixed(2)} off`}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 ml-3 flex-shrink-0">
                  <OfferStatusBadge status={offer.status} />
                  <button
                    onClick={() => handlePauseOffer(offer.id, offer.status)}
                    disabled={!!actionLoading[`offer_${offer.id}`]}
                    className="text-xs px-2 py-1 rounded border border-gray-200 text-gray-600 hover:bg-gray-100 disabled:opacity-50 flex items-center gap-1 transition-colors"
                  >
                    {actionLoading[`offer_${offer.id}`] ? (
                      <Loader2 size={10} className="animate-spin" />
                    ) : offer.status === 'active' ? (
                      'Pause'
                    ) : (
                      'Resume'
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="bg-white rounded-lg border border-gray-200 p-6">
        <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4">Actions</h3>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={handleImpersonate}
            disabled={!!actionLoading.impersonate}
            className="flex items-center gap-2 bg-teal-600 text-white hover:bg-teal-700 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50 transition-colors"
          >
            {actionLoading.impersonate ? <Loader2 size={14} className="animate-spin" /> : <UserCheck size={14} />}
            Impersonate Vendor
          </button>
          <button
            onClick={handleImportMenu}
            disabled={!!actionLoading.importMenu}
            className="flex items-center gap-2 border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50 transition-colors"
          >
            {actionLoading.importMenu ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            Sync POS Menu
          </button>
          <a
            href="http://localhost:5173"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg px-4 py-2 text-sm font-medium transition-colors"
          >
            <ExternalLink size={14} />
            View on Marketplace
          </a>
        </div>
      </div>

      {/* Danger Zone */}
      <div className="bg-white rounded-lg border border-red-200 p-6">
        <h3 className="text-sm font-semibold text-red-700 uppercase tracking-wider mb-3">Danger Zone</h3>
        <p className="text-sm text-gray-500 mb-4">
          Unlinking will remove this tenant's association with the marketplace venue. This action cannot be undone.
        </p>
        <button
          onClick={handleUnlink}
          className="flex items-center gap-2 border border-red-300 text-red-600 hover:bg-red-50 rounded-lg px-4 py-2 text-sm font-medium transition-colors"
        >
          <Unlink size={14} />
          Unlink Marketplace
        </button>
      </div>
    </div>
  );
}

function StatCard({ icon, value, label, bg }) {
  return (
    <div className={`${bg} rounded-lg border border-transparent p-4`}>
      <div className="flex items-center gap-2 mb-1">
        {icon}
      </div>
      <p className="text-xl font-bold text-gray-900">{value}</p>
      <p className="text-xs text-gray-500 mt-0.5">{label}</p>
    </div>
  );
}

function OfferStatusBadge({ status }) {
  const map = {
    active: 'bg-green-100 text-green-700',
    paused: 'bg-yellow-100 text-yellow-700',
    expired: 'bg-gray-100 text-gray-500',
    draft: 'bg-blue-100 text-blue-600',
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-medium capitalize ${map[status] || 'bg-gray-100 text-gray-500'}`}>
      {status}
    </span>
  );
}
