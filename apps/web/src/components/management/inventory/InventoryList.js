import React from 'react';
import { Package, ChefHat, Layers, AlertCircle, Clock } from 'lucide-react';
import { SkeletonRow, EmptyState } from '../MasterDetailLayout';

const TYPE_CONFIG = {
  purchased: { icon: Package, label: 'Raw', bg: 'bg-blue-50', text: 'text-blue-700', dot: 'bg-blue-500' },
  produced:  { icon: ChefHat, label: 'Prep', bg: 'bg-green-50', text: 'text-green-700', dot: 'bg-green-500' },
  phantom:   { icon: Layers, label: 'Asm', bg: 'bg-purple-50', text: 'text-purple-700', dot: 'bg-purple-500' },
};

function stockStatus(item) {
  const threshold = item.item_type === 'purchased' ? item.min_threshold : item.par_level;
  if (!threshold || threshold <= 0) return null;
  const qty = item.quantity_on_hand || 0;
  if (qty <= 0) return 'out';
  if (qty <= threshold * 0.3) return 'critical';
  if (qty <= threshold) return 'low';
  return 'ok';
}

const STATUS_STYLES = {
  out:      { dot: 'bg-red-500', ring: 'ring-red-500/20' },
  critical: { dot: 'bg-red-400', ring: 'ring-red-400/20' },
  low:      { dot: 'bg-amber-400', ring: 'ring-amber-400/20' },
  ok:       { dot: 'bg-green-400', ring: 'ring-green-400/20' },
};

export default function InventoryList({ items, loading, selectedId, onSelect }) {
  if (loading) return <SkeletonRow count={8} />;

  if (!items.length) {
    return (
      <EmptyState
        icon={Package}
        title="No items found"
        description="Try adjusting your filters or create a new item."
      />
    );
  }

  return (
    <div>
      {items.map((item, idx) => {
        const type = TYPE_CONFIG[item.item_type] || TYPE_CONFIG.purchased;
        const status = stockStatus(item);
        const statusStyle = status ? STATUS_STYLES[status] : null;
        const isSelected = selectedId === item.id;
        const cost = item.computed_cost_per_unit || item.cost_per_unit || 0;

        return (
          <button
            key={item.id}
            onClick={() => onSelect(item.id)}
            className={`w-full flex items-center gap-3 px-4 py-2.5 border-b text-left transition-all hover:bg-gray-50 ${
              isSelected ? 'bg-primary-50/60 border-l-2 border-l-primary-500' : 'border-l-2 border-l-transparent'
            }`}
            style={{ animationDelay: `${idx * 30}ms` }}>
            {/* Type icon */}
            <span className={`flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center ${type.bg}`}>
              <type.icon size={15} className={type.text} />
            </span>

            {/* Name & meta */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-medium text-gray-900 truncate">{item.name}</span>
                {item.station_name && (
                  <span className="text-[10px] px-1.5 py-0.5 bg-gray-100 text-gray-500 rounded flex-shrink-0">{item.station_name}</span>
                )}
              </div>
              <div className="text-[11px] text-gray-400 flex items-center gap-2 mt-0.5">
                <span className={`px-1 py-0 rounded ${type.bg} ${type.text} text-[10px] font-medium`}>{type.label}</span>
                {item.category && <span>{typeof item.category === 'object' ? item.category.name : item.category}</span>}
                {item.supplier_name && <span>· {item.supplier_name}</span>}
              </div>
            </div>

            {/* Quantity with status */}
            <div className="flex-shrink-0 text-right">
              <div className="flex items-center gap-1.5 justify-end">
                {statusStyle && (
                  <span className={`w-2 h-2 rounded-full ring-2 ${statusStyle.dot} ${statusStyle.ring}`} />
                )}
                <span className="text-sm font-semibold tabular-nums text-gray-900">
                  {(item.quantity_on_hand || 0).toFixed(item.quantity_on_hand % 1 ? 1 : 0)}
                </span>
                <span className="text-[11px] text-gray-400">{item.unit}</span>
              </div>
              <div className="text-[11px] text-gray-400 tabular-nums mt-0.5">
                ${cost.toFixed(2)}/{item.unit}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
