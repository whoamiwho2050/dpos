import React from 'react';

/**
 * MarketplaceOrderBadge
 * Small inline badge for orders that originated from the marketplace.
 * Usage: <MarketplaceOrderBadge order={order} />
 *
 * An order is considered a marketplace order when:
 *   order.source === 'marketplace'  OR
 *   order.order_number starts with 'MKT-'
 */
export default function MarketplaceOrderBadge({ order }) {
  if (!order) return null;

  const isMarketplace =
    order.source === 'marketplace' ||
    (typeof order.order_number === 'string' &&
      order.order_number.startsWith('MKT-'));

  if (!isMarketplace) return null;

  return (
    <span
      className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 border border-teal-200 shrink-0"
      title="Marketplace takeaway order"
    >
      <svg
        className="w-3 h-3"
        viewBox="0 0 16 16"
        fill="currentColor"
        aria-hidden="true"
      >
        {/* Simple storefront/tag icon */}
        <path d="M2 2a1 1 0 0 0-1 1v3.586a1 1 0 0 0 .293.707l7 7a1 1 0 0 0 1.414 0l4.586-4.586a1 1 0 0 0 0-1.414l-7-7A1 1 0 0 0 5.586 1H2zm3 4a1 1 0 1 1 0-2 1 1 0 0 1 0 2z" />
      </svg>
      Marketplace
    </span>
  );
}
