import React, { useState, useEffect } from 'react';
import { Plus, Wine, UtensilsCrossed } from 'lucide-react';
import { publicAPI } from '../../api';
import { useCart } from '../../contexts/CartContext';

export default function PairingCard({ itemId, currencySymbol = '$' }) {
  const { addToCart } = useCart();
  const [pairings, setPairings] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!itemId) return;
    setLoading(true);
    publicAPI.getPairings(itemId)
      .then(res => setPairings(res.data?.pairings || []))
      .catch(() => setPairings([]))
      .finally(() => setLoading(false));
  }, [itemId]);

  const handleAdd = (pairing) => {
    addToCart(
      { id: pairing.recommended_item_id, name: pairing.name, price: pairing.price, finalPrice: pairing.price, image_url: pairing.image_url },
      [], ''
    );
    setPairings(prev => prev.filter(p => p.recommended_item_id !== pairing.recommended_item_id));
  };

  if (!loading && pairings.length === 0) return null;

  const typeIcon = (type) =>
    type === 'wine_pairing'
      ? <Wine size={12} className="text-purple-500" />
      : <UtensilsCrossed size={12} className="text-orange-500" />;

  const typeLabel = (type) =>
    type === 'wine_pairing' ? 'Wine Pairing' : 'Goes Well With';

  return (
    <div className="mt-4">
      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Recommended Pairings</p>
      {loading ? (
        <div className="flex gap-2">
          {[1, 2].map(i => (
            <div key={i} className="flex-1 h-20 bg-gray-100 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {pairings.map(p => (
            <div key={p.recommended_item_id} className="flex items-center gap-3 p-2.5 bg-gray-50 rounded-xl hover:bg-gray-100 transition-colors">
              {p.image_url ? (
                <img src={p.image_url} alt={p.name} className="w-12 h-12 rounded-lg object-cover flex-shrink-0" />
              ) : (
                <div className="w-12 h-12 rounded-lg bg-gray-200 flex items-center justify-center flex-shrink-0">
                  {p.recommendation_type === 'wine_pairing' ? <Wine size={16} className="text-gray-400" /> : <UtensilsCrossed size={16} className="text-gray-400" />}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-gray-800 truncate">{p.name}</p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  {typeIcon(p.recommendation_type)}
                  <span className="text-[11px] text-gray-500">{typeLabel(p.recommendation_type)}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className="text-sm font-bold text-primary-600">{currencySymbol}{parseFloat(p.price).toFixed(2)}</span>
                <button
                  onClick={() => handleAdd(p)}
                  className="w-7 h-7 rounded-full gradient-primary text-white flex items-center justify-center active:scale-90 transition-transform"
                >
                  <Plus size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
