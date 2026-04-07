import React, { useState, useEffect, useRef } from 'react';
import { Plus } from 'lucide-react';
import { publicAPI } from '../../api';
import { useCart } from '../../contexts/CartContext';

export default function CartUpsells({ restaurant }) {
  const { cart, addToCart } = useCart();
  const [recommendations, setRecommendations] = useState([]);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef(null);
  const sym = restaurant?.currency_symbol || '$';

  const cartItemIds = cart.map(c => c.id);
  const maxItems = restaurant?.upsell_max_items || 5;

  useEffect(() => {
    if (cartItemIds.length === 0) { setRecommendations([]); return; }

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setLoading(true);
      publicAPI.getCartRecommendations(cartItemIds, maxItems)
        .then(res => setRecommendations(res.data?.recommendations || []))
        .catch(() => setRecommendations([]))
        .finally(() => setLoading(false));
    }, 300);

    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [cartItemIds.join(','), maxItems]);

  const handleAdd = (item) => {
    addToCart({ id: item.recommended_item_id, name: item.name, price: item.price, finalPrice: item.price, image_url: item.image_url }, [], '');
    // Remove from suggestions
    setRecommendations(prev => prev.filter(r => r.recommended_item_id !== item.recommended_item_id));
  };

  if (!recommendations.length && !loading) return null;

  return (
    <div className="py-3 -mx-1">
      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 px-1">Frequently added</p>
      <div className="flex gap-2.5 overflow-x-auto scrollbar-hide pb-1 px-1">
        {loading && recommendations.length === 0 ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="min-w-[140px] h-[100px] bg-gray-100 rounded-xl animate-pulse flex-shrink-0" />
          ))
        ) : (
          recommendations.map(rec => (
            <div key={rec.recommended_item_id} className="min-w-[140px] max-w-[140px] bg-gray-50 rounded-xl p-2.5 flex-shrink-0 hover:bg-gray-100 transition-colors">
              {rec.image_url ? (
                <img src={rec.image_url} alt={rec.name} className="w-full h-16 object-cover rounded-lg mb-1.5" />
              ) : (
                <div className="w-full h-16 bg-gray-200 rounded-lg flex items-center justify-center mb-1.5">
                  <span className="text-lg opacity-30">🍽️</span>
                </div>
              )}
              <p className="text-xs font-semibold text-gray-800 truncate">{rec.name}</p>
              <div className="flex items-center justify-between mt-1">
                <span className="text-xs font-bold text-primary-600">{sym}{parseFloat(rec.price).toFixed(2)}</span>
                <button
                  onClick={() => handleAdd(rec)}
                  className="w-6 h-6 rounded-full gradient-primary text-white flex items-center justify-center active:scale-90 transition-transform"
                >
                  <Plus size={12} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
