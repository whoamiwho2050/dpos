import React from 'react';

/**
 * Standard master-detail layout used across Management pages.
 * Left panel: scrollable list with filter bar.
 * Right panel: detail view for selected item (or empty state).
 */
export default function MasterDetailLayout({
  filterBar,       // React node: filter/search bar above the list
  list,            // React node: the scrollable item list
  detail,          // React node: detail panel content (or null)
  emptyDetail,     // React node: shown when no item is selected
  listWidth = 'w-[55%]',
  className = '',
}) {
  return (
    <div className={`flex h-[calc(100vh-120px)] gap-0 ${className}`}>
      {/* Left: List Panel */}
      <div className={`${detail ? listWidth : 'w-full'} flex flex-col border-r transition-all duration-300`}>
        {filterBar && (
          <div className="flex-shrink-0 px-4 py-3 border-b bg-white sticky top-0 z-10">
            {filterBar}
          </div>
        )}
        <div className="flex-1 overflow-y-auto">
          {list}
        </div>
      </div>

      {/* Right: Detail Panel */}
      {detail ? (
        <div className="flex-1 min-w-0 flex flex-col bg-white overflow-hidden" style={{ animation: 'fadeIn 0.2s ease-out' }}>
          {detail}
        </div>
      ) : emptyDetail ? (
        <div className="flex-1 min-w-0 flex items-center justify-center bg-gray-50/50">
          {emptyDetail}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Skeleton row for loading states
 */
export function SkeletonRow({ count = 5 }) {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3 border-b animate-pulse" style={{ animationDelay: `${i * 80}ms` }}>
          <div className="w-8 h-8 rounded-lg bg-gray-200" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3.5 bg-gray-200 rounded w-2/3" />
            <div className="h-2.5 bg-gray-100 rounded w-1/3" />
          </div>
          <div className="h-3 bg-gray-200 rounded w-16" />
        </div>
      ))}
    </>
  );
}

/**
 * Empty state for lists
 */
export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
      {Icon && <Icon size={48} className="text-gray-300 mb-3" />}
      <h3 className="text-sm font-semibold text-gray-600 mb-1">{title}</h3>
      {description && <p className="text-xs text-gray-400 max-w-xs mb-4">{description}</p>}
      {action}
    </div>
  );
}
