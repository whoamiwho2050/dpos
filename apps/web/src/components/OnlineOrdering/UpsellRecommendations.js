import React, { useState, useEffect } from 'react';
import { Plus } from 'lucide-react';
import { publicAPI } from '../../api';
import { useCart } from '../../contexts/CartContext';
import BottomSheet from '../ui/BottomSheet';

function UpsellRecommendations({ itemId, isOpen, onClose, onAdd, currencySymbol = '$' }) {
  const sym = currencySymbol;
  const [recommendations, setRecommendations] = useState([]);
  const [loading, setLoading] = useState(false);
  const { addToCart } = useCart();

  useEffect(() => {
    if (isOpen && itemId) {
      loadRecommendations();
    }
  }, [isOpen, itemId]);

  const loadRecommendations = async () => {
    setLoading(true);
    try {
      const res = await publicAPI.getMenuRecommendations(itemId);
      setRecommendations(res.data.recommendations || []);
    } catch (error) {
      console.error('Error loading recommendations:', error);
      setRecommendations([]);
    } finally {
      setLoading(false);
    }
  };

  const handleAddRecommendation = (item) => {
    addToCart({ ...item, finalPrice: item.price }, [], '');
    if (onAdd) onAdd(item);
  };

  if (!isOpen || recommendations.length === 0) return null;

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="You might also like" maxHeight="60vh">
      <div className="px-5 pb-5 space-y-3">
        {loading ? (
          <div className="text-center py-6 text-gray-400">Loading recommendations...</div>
        ) : (
          recommendations.map(rec => (
            <div key={rec.recommended_item_id} className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl">
              {rec.image_url ? (
                <img src={rec.image_url} alt={rec.name} className="w-16 h-16 object-cover rounded-xl" />
              ) : (
                <div className="w-16 h-16 rounded-xl img-placeholder flex items-center justify-center">
                  <span className="text-lg opacity-30">🍽️</span>
                </div>
              )}
              <div className="flex-1 min-w-0">
                <h4 className="font-semibold text-sm text-gray-900">{rec.name}</h4>
                {rec.description && <p className="text-xs text-gray-500 line-clamp-1">{rec.description}</p>}
                <p className="text-sm font-bold text-primary-600 mt-0.5">{sym}{parseFloat(rec.price).toFixed(2)}</p>
              </div>
              <button
                onClick={() => handleAddRecommendation(rec)}
                className="w-9 h-9 rounded-full gradient-primary text-white flex items-center justify-center shadow-soft hover:shadow-glow active:scale-90 transition-all flex-shrink-0"
              >
                <Plus size={16} />
              </button>
            </div>
          ))
        )}
      </div>
    </BottomSheet>
  );
}

export default UpsellRecommendations;
