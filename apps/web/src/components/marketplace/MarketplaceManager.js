import React, { useState } from 'react';
import { Store, Tag, UtensilsCrossed, Star, Users, CreditCard, ExternalLink } from 'lucide-react';
import { useMarketplace } from '../../hooks/useMarketplace';

const TABS = [
  { id: 'profile', label: 'Venue Profile', icon: Store },
  { id: 'offers', label: 'Offers', icon: Tag },
  { id: 'menu', label: 'Menu', icon: UtensilsCrossed },
  { id: 'reviews', label: 'Reviews', icon: Star },
  { id: 'team', label: 'Team', icon: Users },
  { id: 'billing', label: 'Billing', icon: CreditCard },
];

// Lazy-load tab components — they'll be created in subsequent tasks.
// For now, show placeholder for tabs that don't exist yet.
function Placeholder({ name }) {
  return (
    <div className="flex h-64 flex-col items-center justify-center text-center">
      <p className="text-sm text-slate-500">{name} — coming soon</p>
    </div>
  );
}

// Dynamic imports will be added as tabs are implemented
let VenueProfileTab, OffersTab, MenuTab, ReviewsTab, TeamTab, BillingTab;
try { VenueProfileTab = require('./VenueProfileTab').default; } catch { VenueProfileTab = null; }
try { OffersTab = require('./OffersTab').default; } catch { OffersTab = null; }
try { MenuTab = require('./MenuTab').default; } catch { MenuTab = null; }
try { ReviewsTab = require('./ReviewsTab').default; } catch { ReviewsTab = null; }
try { TeamTab = require('./TeamTab').default; } catch { TeamTab = null; }
try { BillingTab = require('./BillingTab').default; } catch { BillingTab = null; }

export default function MarketplaceManager() {
  const [activeTab, setActiveTab] = useState('profile');
  const { api, isLinked } = useMarketplace();

  const openVendorDashboard = () => {
    const token = sessionStorage.getItem('marketplace_token');
    if (!token) return;
    const vendorUrl = process.env.REACT_APP_MARKETPLACE_VENDOR_URL || 'http://localhost:5175';
    window.open(`${vendorUrl}/?admin_token=${token}`, '_blank');
  };

  if (!isLinked) {
    return (
      <div className="flex h-64 flex-col items-center justify-center text-center">
        <Store size={48} className="mb-4 text-slate-300" />
        <h2 className="text-lg font-semibold text-slate-700">Marketplace Not Linked</h2>
        <p className="mt-1 text-sm text-slate-500">
          Your venue is not connected to the marketplace yet. Contact support to set up the integration.
        </p>
      </div>
    );
  }

  const TAB_COMPONENTS = {
    profile: VenueProfileTab,
    offers: OffersTab,
    menu: MenuTab,
    reviews: ReviewsTab,
    team: TeamTab,
    billing: BillingTab,
  };

  const TabContent = TAB_COMPONENTS[activeTab];

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-800">Marketplace</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage your venue listing, offers, menu, and marketplace settings.
          </p>
        </div>
        <button
          onClick={openVendorDashboard}
          className="flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2 text-sm font-medium text-teal-700 hover:bg-teal-100 transition-colors"
        >
          <ExternalLink size={15} />
          Vendor Dashboard
        </button>
      </div>

      {/* Tab Bar */}
      <div className="flex gap-1 overflow-x-auto border-b border-slate-200">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              activeTab === tab.id
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
            }`}
          >
            <tab.icon size={16} />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {TabContent ? <TabContent api={api} /> : <Placeholder name={TABS.find(t => t.id === activeTab)?.label} />}
    </div>
  );
}
