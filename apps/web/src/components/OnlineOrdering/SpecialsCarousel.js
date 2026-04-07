import React, { useState, useEffect } from 'react';
import { Clock, Sparkles, ChevronLeft, ChevronRight } from 'lucide-react';
import { publicAPI } from '../../api';
import { useCart } from '../../contexts/CartContext';

function SpecialsCarousel({ restaurant }) {
  const [specials, setSpecials] = useState([]);
  const [bundles, setBundles] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const { addToCart } = useCart();

  useEffect(() => {
    loadSpecials();
  }, []);

  const loadSpecials = async () => {
    try {
      const [specialsRes, bundlesRes] = await Promise.all([
        publicAPI.getMenuSpecials(),
        publicAPI.getMenuBundles(),
      ]);
      setSpecials(specialsRes.data.specials || []);
      setBundles(bundlesRes.data.bundles || []);
    } catch (error) {
      console.error('Error loading specials:', error);
    } finally {
      setLoading(false);
    }
  };

  const items = [...specials, ...bundles];
  const sym = restaurant?.currency_symbol || '$';

  if (loading || items.length === 0) return null;

  const nextSlide = () => setCurrentIndex((prev) => (prev + 1) % items.length);
  const prevSlide = () => setCurrentIndex((prev) => (prev - 1 + items.length) % items.length);

  const getTimeRemaining = (endTime) => {
    if (!endTime) return null;
    const now = new Date();
    const [hours, minutes] = endTime.split(':');
    const end = new Date();
    end.setHours(parseInt(hours), parseInt(minutes), 0);
    if (end < now) end.setDate(end.getDate() + 1);
    const diff = end - now;
    const hoursRemaining = Math.floor(diff / (1000 * 60 * 60));
    const minutesRemaining = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    return `${hoursRemaining}h ${minutesRemaining}m`;
  };

  return (
    <div className="relative rounded-2xl overflow-hidden mb-5 shadow-soft" style={{ background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)' }}>
      <div className="p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-white">
            <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
              <Sparkles size={16} />
            </div>
            <h2 className="font-bold text-lg">Today's Specials</h2>
          </div>
          {items.length > 1 && (
            <div className="flex items-center gap-2">
              <button onClick={prevSlide} className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition-colors">
                <ChevronLeft size={16} />
              </button>
              <span className="text-white/70 text-xs font-medium">
                {currentIndex + 1}/{items.length}
              </span>
              <button onClick={nextSlide} className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition-colors">
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>

        <div className="relative h-32 overflow-hidden rounded-xl">
          {items.map((item, index) => {
            const isActive = index === currentIndex;
            const isSpecial = item.special_price !== undefined;
            const timeRemaining = isSpecial && item.end_time ? getTimeRemaining(item.end_time) : null;

            return (
              <div
                key={index}
                className={`absolute inset-0 transition-all duration-400 ${
                  isActive ? 'opacity-100 translate-x-0' : 'opacity-0 translate-x-full'
                }`}
              >
                <div className="flex items-center gap-4 h-full bg-white/10 backdrop-blur-sm rounded-xl p-4">
                  {item.image_url && (
                    <img src={item.image_url} alt={item.name} className="w-24 h-24 object-cover rounded-xl shadow-soft" />
                  )}
                  <div className="flex-1 text-white">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-bold text-lg leading-tight">{item.name}</h3>
                      {isSpecial && (
                        <span className="bg-amber-400 text-amber-900 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase">
                          Special
                        </span>
                      )}
                    </div>
                    {item.description && <p className="text-sm text-white/75 line-clamp-2">{item.description}</p>}
                    <div className="flex items-center gap-3 mt-2">
                      <div>
                        {isSpecial && item.special_price ? (
                          <div>
                            <span className="text-xs text-white/60 line-through mr-2">{sym}{parseFloat(item.price).toFixed(2)}</span>
                            <span className="text-xl font-bold">{sym}{parseFloat(item.special_price).toFixed(2)}</span>
                          </div>
                        ) : (
                          <span className="text-xl font-bold">{sym}{parseFloat(item.price).toFixed(2)}</span>
                        )}
                      </div>
                      {timeRemaining && (
                        <div className="flex items-center gap-1 text-[10px] bg-white/15 px-2.5 py-1 rounded-full font-medium">
                          <Clock size={10} />
                          {timeRemaining}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      addToCart({
                        ...item,
                        finalPrice: isSpecial ? (item.special_price || item.price) : item.price,
                      }, [], '');
                    }}
                    className="px-4 py-2.5 bg-white text-primary-700 rounded-xl font-bold text-sm hover:bg-white/90 transition-colors shadow-soft"
                  >
                    Add
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Dots */}
        {items.length > 1 && (
          <div className="flex justify-center gap-1.5 mt-3">
            {items.map((_, index) => (
              <button
                key={index}
                onClick={() => setCurrentIndex(index)}
                className={`h-1.5 rounded-full transition-all ${
                  index === currentIndex ? 'bg-white w-6' : 'bg-white/40 w-1.5'
                }`}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default SpecialsCarousel;
