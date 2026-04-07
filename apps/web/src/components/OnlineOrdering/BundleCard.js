import React from 'react';
import { Plus, Tag } from 'lucide-react';
import { useCart } from '../../contexts/CartContext';

function BundleCard({ bundle, onAdd, currencySymbol = '$' }) {
  const sym = currencySymbol;
  const { addToCart } = useCart();

  const handleAddBundle = () => {
    bundle.items.forEach(item => {
      for (let i = 0; i < item.quantity; i++) {
        addToCart({
          id: item.menu_item_id,
          name: item.name,
          price: item.price,
          image_url: item.image_url,
          finalPrice: item.price,
        }, [], '');
      }
    });
    if (onAdd) onAdd(bundle);
  };

  return (
    <div className="bg-gradient-to-br from-primary-50 to-primary-100 rounded-2xl overflow-hidden shadow-soft">
      {bundle.image_url && (
        <div className="h-36 overflow-hidden">
          <img src={bundle.image_url} alt={bundle.name} className="w-full h-full object-cover" />
        </div>
      )}
      <div className="p-4">
        <div className="flex items-start justify-between mb-2">
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-lg text-gray-900">{bundle.name}</h3>
            {bundle.description && <p className="text-xs text-gray-600 mt-0.5 line-clamp-2">{bundle.description}</p>}
          </div>
          {bundle.savings_percent > 0 && (
            <div className="gradient-primary text-white px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1 shadow-sm ml-2">
              <Tag size={10} />
              {bundle.savings_percent}% OFF
            </div>
          )}
        </div>

        {bundle.items && bundle.items.length > 0 && (
          <div className="mb-3">
            <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">Includes</p>
            <ul className="text-xs text-gray-600 space-y-0.5">
              {bundle.items.map((item, idx) => (
                <li key={idx} className="flex items-center gap-1">
                  <span className="w-1 h-1 rounded-full bg-primary-400" />
                  {item.quantity}x {item.name}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex items-center justify-between mb-3">
          <div>
            {bundle.savings > 0 && (
              <p className="text-xs text-gray-400 line-through">{sym}{(bundle.price + bundle.savings).toFixed(2)}</p>
            )}
            <p className="text-xl font-bold text-primary-600">{sym}{parseFloat(bundle.price).toFixed(2)}</p>
            {bundle.savings > 0 && (
              <p className="text-xs text-green-600 font-semibold">Save {sym}{bundle.savings.toFixed(2)}</p>
            )}
          </div>
        </div>

        <button
          onClick={handleAddBundle}
          className="btn-primary flex items-center justify-center gap-2 !py-3"
        >
          <Plus size={16} />
          Add Bundle
        </button>
      </div>
    </div>
  );
}

export default BundleCard;
