import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMarketplaceAdmin } from '../../hooks/useMarketplaceAdmin';
import { Loading, StatusBadge, PageHeader } from './ui';
import { Store, Search, ArrowUpRight, ExternalLink } from 'lucide-react';

const TYPE_TABS = [
  { key: 'all', label: 'All' },
  { key: 'pos', label: 'POS-Linked' },
  { key: 'standalone', label: 'Standalone' },
  { key: 'suspended', label: 'Suspended' },
];

function TypeBadge({ type }) {
  if (type === 'pos') {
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

export default function MarketplaceVenues() {
  const navigate = useNavigate();
  const { getVendors } = useMarketplaceAdmin();

  const [vendors, setVendors] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('all');

  const loadVendors = useCallback(async () => {
    try {
      setLoading(true);
      const params = { limit: 50, offset: 0 };

      if (activeTab === 'pos') {
        params.vendor_type = 'pos';
      } else if (activeTab === 'standalone') {
        params.vendor_type = 'standalone';
      } else if (activeTab === 'suspended') {
        params.status = 'suspended';
      }

      if (search.trim()) {
        params.search = search.trim();
      }

      const res = await getVendors(params);
      const data = res.data || {};
      setVendors(data.vendors || []);
      setTotal(data.total || 0);
    } catch (err) {
      console.error('Failed to load marketplace vendors:', err);
    } finally {
      setLoading(false);
    }
  }, [activeTab, search, getVendors]);

  // Load on mount and when tab changes
  useEffect(() => {
    loadVendors();
  }, [activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => loadVendors(), 400);
    return () => clearTimeout(t);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-6">
      <PageHeader
        title="Marketplace Venues"
        subtitle={`${total} venue${total !== 1 ? 's' : ''} registered`}
      />

      {/* Filter tabs + search row */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        {/* Filter pills */}
        <div className="flex gap-2 flex-wrap">
          {TYPE_TABS.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                activeTab === tab.key
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search by name or city…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg w-64 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm">
        {loading ? (
          <div className="py-16 flex justify-center">
            <Loading />
          </div>
        ) : vendors.length === 0 ? (
          <div className="py-16 text-center text-gray-400">
            <Store size={32} className="mx-auto mb-2 opacity-40" />
            <p className="text-sm">No venues found</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="text-left px-4 py-3 font-semibold text-gray-600">Venue Name</th>
                <th className="text-left px-4 py-3 font-semibold text-gray-600">City</th>
                <th className="text-left px-4 py-3 font-semibold text-gray-600">Type</th>
                <th className="text-left px-4 py-3 font-semibold text-gray-600">Status</th>
                <th className="text-right px-4 py-3 font-semibold text-gray-600">Offers</th>
                <th className="text-right px-4 py-3 font-semibold text-gray-600">Redemptions</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {vendors.map(vendor => (
                <tr
                  key={vendor.id}
                  onClick={() => navigate(`/super-admin/marketplace/venues/${vendor.id}`)}
                  className="hover:bg-gray-50 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-gray-900">{vendor.business_name}</div>
                    {vendor.slug && (
                      <div className="text-xs text-gray-400 mt-0.5">@{vendor.slug}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-600">
                    {vendor.city}
                    {vendor.suburb && (
                      <span className="text-gray-400"> · {vendor.suburb}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <TypeBadge type={vendor.vendor_type} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={vendor.status} />
                  </td>
                  <td className="px-4 py-3 text-right text-gray-700">
                    {vendor.offer_count ?? vendor.listing_count ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-right text-gray-700">
                    {vendor.redemption_count ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-2" onClick={e => e.stopPropagation()}>
                      {vendor.vendor_type !== 'pos' && (
                        <button
                          onClick={() => navigate(`/super-admin/marketplace/upgrade/${vendor.id}`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition-colors"
                          title="Upgrade to POS"
                        >
                          <ArrowUpRight size={12} />
                          Upgrade to POS
                        </button>
                      )}
                      <button
                        onClick={() => navigate(`/super-admin/marketplace/venues/${vendor.id}`)}
                        className="p-1.5 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
                        title="View details"
                      >
                        <ExternalLink size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
