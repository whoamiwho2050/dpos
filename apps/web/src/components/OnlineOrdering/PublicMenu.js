import React, { useState, useEffect, useRef } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { publicAPI, customerAPI } from '../../api';
import { ShoppingCart, Plus, Minus, X, Search, Leaf, AlertTriangle, TrendingUp, RotateCcw, ShieldX, Flame, ChevronRight } from 'lucide-react';
import { useCart } from '../../contexts/CartContext';
import { useCustomerAuth } from '../../contexts/CustomerAuthContext';
import CartDrawer from './CartDrawer';
import ModifierSelector from './ModifierSelector';
import SpecialsCarousel from './SpecialsCarousel';
import TableOrdering from './TableOrdering';
import UpsellRecommendations from './UpsellRecommendations';
import OrderTypeSelector from './OrderTypeSelector';
import { useOrderType } from '../../contexts/OrderTypeContext';
import MenuItemBadges from './MenuItemBadges';
import PairingCard from './PairingCard';

const ALLERGEN_ICONS = {
  gluten: { icon: '🌾', label: 'Gluten' },
  dairy: { icon: '🥛', label: 'Dairy' },
  nuts: { icon: '🥜', label: 'Nuts' },
  peanuts: { icon: '🥜', label: 'Peanuts' },
  shellfish: { icon: '🦐', label: 'Shellfish' },
  eggs: { icon: '🥚', label: 'Eggs' },
  soy: { icon: '🫘', label: 'Soy' },
  fish: { icon: '🐟', label: 'Fish' },
  sesame: { icon: '🌰', label: 'Sesame' },
  celery: { icon: '🥬', label: 'Celery' },
  mustard: { icon: '🟡', label: 'Mustard' },
  lupin: { icon: '🌻', label: 'Lupin' },
  molluscs: { icon: '🐚', label: 'Molluscs' },
  sulphites: { icon: '🧪', label: 'Sulphites' },
};

function PublicMenu() {
  const { restaurant } = useOutletContext();
  const { cart, addToCart: addToCartContext, updateCartQty, cartCount, cartTotal } = useCart();
  const { isAuthenticated } = useCustomerAuth();
  const [menuData, setMenuData] = useState({ items: [], categories: [], modifiers: [] });
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [showCart, setShowCart] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedItemForModifiers, setSelectedItemForModifiers] = useState(null);
  const [selectedDietaryFilters, setSelectedDietaryFilters] = useState([]);
  const [excludedAllergens, setExcludedAllergens] = useState([]);
  const [showAllergenWarning, setShowAllergenWarning] = useState(null);
  const [stickyCategories, setStickyCategories] = useState(false);
  const categoryRefs = useRef({});
  const categoriesContainerRef = useRef(null);
  const [showUpsell, setShowUpsell] = useState(false);
  const [lastAddedItemId, setLastAddedItemId] = useState(null);
  const [searchParams] = useSearchParams();
  const [selectedItem, setSelectedItem] = useState(null);
  const { isOrderTypeSelected, orderType, setOrderType, setTableNumber, config: orderConfig } = useOrderType();

  const [trending, setTrending] = useState([]);
  const [previousOrders, setPreviousOrders] = useState([]);
  const [showAllergenFilter, setShowAllergenFilter] = useState(false);

  const loadMenu = () => {
    setLoading(true);
    setError(null);
    publicAPI.getMenu()
      .then(res => { setMenuData(res.data); setLoading(false); })
      .catch(err => {
        setError(err.response?.data?.error || 'Failed to load menu. Please try again.');
        setLoading(false);
      });
  };

  // Auto-select dine-in if ?table= param is present
  useEffect(() => {
    const tableParam = searchParams.get('table');
    if (tableParam && !isOrderTypeSelected) {
      setOrderType('dine_in');
      setTableNumber(tableParam);
    }
  }, [searchParams]);

  useEffect(() => { loadMenu(); }, []);

  useEffect(() => {
    publicAPI.getMenuTrending()
      .then(res => setTrending(res.data.trending || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      customerAPI.getOrders({ limit: 5 })
        .then(res => {
          const orders = res.data?.orders || res.data || [];
          setPreviousOrders(Array.isArray(orders) ? orders : []);
        })
        .catch(() => {});
    }
  }, [isAuthenticated]);

  useEffect(() => {
    const handleScroll = () => {
      if (categoriesContainerRef.current) {
        setStickyCategories(categoriesContainerRef.current.getBoundingClientRect().top <= 64);
      }
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToCategory = (category) => {
    setSelectedCategory(category);
    if (category === 'all') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (categoryRefs.current[category]) {
      categoryRefs.current[category].scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const sym = restaurant?.currency_symbol || '$';

  const getItemTags = (itemId) => (menuData.item_tags || []).filter(t => t.menu_item_id === itemId);

  const getItemAllergens = (item) => {
    if (item.allergens) {
      try {
        return typeof item.allergens === 'string' ? JSON.parse(item.allergens) : item.allergens;
      } catch { return []; }
    }
    return [];
  };

  const filteredItems = menuData.items.filter(item => {
    if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
    if (search && !item.name.toLowerCase().includes(search.toLowerCase()) &&
        !(item.description || '').toLowerCase().includes(search.toLowerCase())) return false;

    if (selectedDietaryFilters.length > 0) {
      const itemTags = getItemTags(item.id);
      const itemTagNames = itemTags.map(t => t.tag_name.toLowerCase());
      if (!selectedDietaryFilters.every(f => itemTagNames.includes(f.toLowerCase()))) return false;
    }

    if (excludedAllergens.length > 0) {
      const itemAllergens = getItemAllergens(item);
      const descLower = (item.description || '').toLowerCase();
      for (const allergen of excludedAllergens) {
        if (itemAllergens.includes(allergen)) return false;
        if (descLower.includes(allergen)) return false;
      }
    }

    return true;
  });

  const availableDietaryTags = menuData.dietary_tags || [];
  const categories = ['all', ...new Set(menuData.items.map(i => i.category).filter(Boolean))];

  const itemHasModifiers = (itemId) => menuData.modifier_groups?.some(mg => mg.menu_item_id === itemId) || false;

  const addToCart = (item, selectedModifiers = [], specialInstructions = '') => {
    if (itemHasModifiers(item.id) && selectedModifiers.length === 0) {
      setSelectedItemForModifiers(item);
      return;
    }
    let finalPrice = parseFloat(item.price);
    if (selectedModifiers.length > 0 && menuData.modifiers) {
      selectedModifiers.forEach(modId => {
        const modifier = menuData.modifiers.find(m => m.id === modId);
        if (modifier) finalPrice += modifier.price_adjustment || 0;
      });
    }
    addToCartContext({ ...item, finalPrice }, selectedModifiers, specialInstructions);
    setLastAddedItemId(item.id);
    setShowUpsell(true);
  };

  const handleModifierConfirm = (item, modifierData) => {
    addToCart(item, modifierData.modifiers, modifierData.specialInstructions);
    setSelectedItemForModifiers(null);
  };

  const handleReorder = async (order) => {
    try {
      const res = await customerAPI.getOrder(order.id);
      const orderItems = res.data?.items || res.data?.order_items || [];
      orderItems.forEach(oi => {
        const menuItem = menuData.items.find(mi => mi.id === oi.menu_item_id);
        if (menuItem) addToCartContext({ ...menuItem, finalPrice: parseFloat(menuItem.price) }, [], '');
      });
      setShowCart(true);
    } catch { /* ignore */ }
  };

  const renderItemCard = (item, index = 0) => {
    const tags = getItemTags(item.id);
    const allergens = getItemAllergens(item);
    const inCart = cart.find(c => c.id === item.id);

    return (
      <div
        key={item.id}
        className="menu-card group animate-stagger cursor-pointer"
        style={{ animationDelay: `${Math.min(index * 60, 400)}ms` }}
        onClick={() => {
          if (itemHasModifiers(item.id)) {
            setSelectedItemForModifiers(item);
          } else {
            setSelectedItem(item);
          }
        }}
      >
        {/* Image */}
        <div className="relative overflow-hidden" style={{ aspectRatio: '4/3' }}>
          {item.image_url ? (
            <>
              <img
                src={item.image_url}
                alt={item.name}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                loading="lazy"
              />
              <div className="gradient-overlay absolute inset-0" />
            </>
          ) : (
            <div className="w-full h-full img-placeholder flex items-center justify-center">
              <span className="text-4xl opacity-30">🍽️</span>
            </div>
          )}

          {/* Price overlay on image */}
          <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between">
            <div>
              <h3 className="font-bold text-white text-base drop-shadow-lg leading-tight">{item.name}</h3>
              {item.description && (
                <p className="text-white/80 text-xs mt-0.5 line-clamp-1 drop-shadow">{item.description}</p>
              )}
            </div>
            <span className="font-bold text-white text-lg drop-shadow-lg whitespace-nowrap ml-2">
              {sym}{parseFloat(item.price).toFixed(2)}
            </span>
          </div>

          {/* Allergen badges */}
          {allergens.length > 0 && (
            <div className="absolute top-2.5 right-2.5 flex gap-1">
              {allergens.slice(0, 3).map((a, i) => (
                <span key={i} className="glass-heavy rounded-full w-7 h-7 flex items-center justify-center text-sm shadow-sm" title={ALLERGEN_ICONS[a]?.label || a}>
                  {ALLERGEN_ICONS[a]?.icon || '⚠️'}
                </span>
              ))}
              {allergens.length > 3 && (
                <span className="glass-heavy rounded-full w-7 h-7 flex items-center justify-center text-[10px] font-bold text-gray-600 shadow-sm">
                  +{allergens.length - 3}
                </span>
              )}
            </div>
          )}

          {/* Happy hour badge */}
          {item.happy_hour_price && (() => {
            const currentTime = new Date().toTimeString().slice(0, 5);
            const inHappyHour = item.happy_hour_start && item.happy_hour_end && currentTime >= item.happy_hour_start && currentTime <= item.happy_hour_end;
            return inHappyHour ? (
              <div className="absolute top-2.5 left-2.5 bg-orange-500 text-white px-2.5 py-1 rounded-full text-xs font-bold shadow-md">
                Happy Hour!
              </div>
            ) : null;
          })()}
        </div>

        {/* Card body */}
        <div className="p-3.5">
          <div className="flex items-center justify-between">
            <div className="flex-1 min-w-0">
              {item.featured_badge && <MenuItemBadges badges={item.featured_badge.split(',').map(b => b.trim())} className="mb-1" />}
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {tags.map((t, i) => (
                    <span key={i} className="inline-flex items-center gap-0.5 px-2 py-0.5 bg-green-50 text-green-700 rounded-full text-[10px] font-medium">
                      {t.icon || '🏷️'} {t.tag_name}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Add / quantity controls */}
            <div onClick={e => e.stopPropagation()}>
              {inCart ? (
                <div className="flex items-center gap-1.5">
                  <button onClick={() => updateCartQty(item.id, -1)} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 active:scale-90 transition-transform">
                    <Minus size={14} />
                  </button>
                  <span className="text-sm font-bold w-6 text-center">{inCart.quantity}</span>
                  <button onClick={() => updateCartQty(item.id, 1)} className="w-8 h-8 rounded-full gradient-primary text-white flex items-center justify-center hover:opacity-90 active:scale-90 transition-transform">
                    <Plus size={14} />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => addToCart(item)}
                  className="w-9 h-9 rounded-full gradient-primary text-white flex items-center justify-center shadow-soft hover:shadow-glow active:scale-90 transition-all"
                >
                  <Plus size={16} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const SkeletonCard = () => (
    <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
      <div className="skeleton" style={{ aspectRatio: '4/3' }} />
      <div className="p-3.5 space-y-2">
        <div className="h-4 skeleton rounded w-3/4" />
        <div className="h-3 skeleton rounded w-1/2" />
      </div>
    </div>
  );

  if (loading) return (
    <div className="space-y-6">
      <div className="h-12 skeleton rounded-2xl" />
      <div className="flex gap-2 overflow-x-auto pb-2">
        {[1, 2, 3, 4].map(i => <div key={i} className="h-10 skeleton rounded-full w-24 flex-shrink-0" />)}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[1, 2, 3, 4, 5, 6].map(i => <SkeletonCard key={i} />)}
      </div>
    </div>
  );

  // Show order type selector if not yet chosen
  if (!isOrderTypeSelected) {
    return <OrderTypeSelector restaurant={restaurant} />;
  }

  return (
    <div className="space-y-5 pb-32">
      {(searchParams.get('table') || orderType === 'dine_in') && <TableOrdering restaurant={restaurant} />}

      <SpecialsCarousel restaurant={restaurant} />

      {/* Trending Section */}
      {trending.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-orange-100 flex items-center justify-center">
                <Flame size={16} className="text-orange-500" />
              </div>
              Trending Now
            </h2>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-3 scrollbar-hide -mx-1 px-1">
            {trending.map((item, i) => (
              <div
                key={item.id}
                className="min-w-[180px] max-w-[180px] bg-white rounded-2xl shadow-soft overflow-hidden flex-shrink-0 hover:shadow-medium transition-all duration-300 cursor-pointer animate-stagger"
                style={{ animationDelay: `${i * 80}ms` }}
                onClick={() => addToCart(item)}
              >
                <div className="relative h-28 overflow-hidden">
                  {item.image_url ? (
                    <>
                      <img src={item.image_url} alt={item.name} className="w-full h-full object-cover" loading="lazy" />
                      <div className="gradient-overlay-light absolute inset-0" />
                    </>
                  ) : (
                    <div className="w-full h-full img-placeholder" />
                  )}
                  <div className="absolute bottom-2 left-2">
                    <span className="glass-heavy text-[10px] font-bold text-gray-700 px-2 py-0.5 rounded-full">
                      {item.order_count} orders
                    </span>
                  </div>
                </div>
                <div className="p-3">
                  <h4 className="font-semibold text-sm text-gray-900 truncate">{item.name}</h4>
                  <div className="flex items-center justify-between mt-2">
                    <span className="font-bold text-primary-600">{sym}{parseFloat(item.price).toFixed(2)}</span>
                    <div className="w-7 h-7 rounded-full gradient-primary text-white flex items-center justify-center shadow-soft">
                      <Plus size={14} />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Order Again Section */}
      {isAuthenticated && previousOrders.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center">
                <RotateCcw size={16} className="text-blue-500" />
              </div>
              Order Again
            </h2>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-3 scrollbar-hide -mx-1 px-1">
            {previousOrders.slice(0, 5).map((order, i) => (
              <button
                key={order.id}
                onClick={() => handleReorder(order)}
                className="min-w-[200px] bg-white rounded-2xl shadow-soft p-4 text-left hover:shadow-medium transition-all duration-300 flex-shrink-0 group animate-stagger"
                style={{ animationDelay: `${i * 80}ms` }}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-gray-400">{order.order_number}</span>
                  <span className="text-xs text-gray-400">{order.created_at ? new Date(order.created_at).toLocaleDateString() : ''}</span>
                </div>
                <div className="text-base font-bold text-gray-900">{sym}{parseFloat(order.total_amount || 0).toFixed(2)}</div>
                <div className="mt-2 flex items-center gap-1 text-primary-600 text-xs font-semibold group-hover:gap-2 transition-all">
                  <RotateCcw size={12} /> Reorder <ChevronRight size={12} />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
        <input
          type="text"
          placeholder="Search menu..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="input-with-icon w-full"
        />
      </div>

      {/* Dietary + Allergen Filters */}
      <div className="space-y-3">
        {availableDietaryTags.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-medium text-gray-700">
              <Leaf size={16} className="text-green-500" />
              <span>Dietary Filters</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {availableDietaryTags.map(tag => {
                const isSelected = selectedDietaryFilters.includes(tag.name);
                return (
                  <button key={tag.id}
                    onClick={() => setSelectedDietaryFilters(prev => isSelected ? prev.filter(f => f !== tag.name) : [...prev, tag.name])}
                    className={`pill-btn flex items-center gap-1 ${isSelected ? 'pill-btn-active' : 'pill-btn-inactive'}`}>
                    {tag.icon && <span>{tag.icon}</span>}{tag.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <button onClick={() => setShowAllergenFilter(!showAllergenFilter)}
            className="flex items-center gap-2 text-sm font-medium text-gray-700 hover:text-gray-900 transition-colors">
            <ShieldX size={16} className="text-red-400" />
            <span>Exclude Allergens{excludedAllergens.length > 0 ? ` (${excludedAllergens.length})` : ''}</span>
          </button>
          {showAllergenFilter && (
            <div className="flex flex-wrap gap-2 mt-2 animate-fade-in">
              {Object.entries(ALLERGEN_ICONS).map(([key, { icon, label }]) => {
                const isExcluded = excludedAllergens.includes(key);
                return (
                  <button key={key}
                    onClick={() => setExcludedAllergens(prev => isExcluded ? prev.filter(a => a !== key) : [...prev, key])}
                    className={`pill-btn flex items-center gap-1 ${isExcluded ? 'bg-red-500 text-white shadow-sm' : 'pill-btn-inactive'}`}>
                    <span>{icon}</span> No {label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {(selectedDietaryFilters.length > 0 || excludedAllergens.length > 0) && (
          <button onClick={() => { setSelectedDietaryFilters([]); setExcludedAllergens([]); }}
            className="pill-btn bg-gray-100 text-gray-600 hover:bg-gray-200">
            Clear All Filters
          </button>
        )}
      </div>

      {/* Categories */}
      <div
        ref={categoriesContainerRef}
        className={`flex gap-2 overflow-x-auto pb-2 scrollbar-hide transition-all duration-300 ${
          stickyCategories ? 'sticky top-16 z-30 glass-heavy py-3 -mx-4 px-4 shadow-soft' : ''
        }`}
      >
        {categories.map(cat => (
          <button key={cat} onClick={() => scrollToCategory(cat)}
            className={`pill-btn whitespace-nowrap ${selectedCategory === cat ? 'pill-btn-active' : 'pill-btn-inactive'}`}>
            {cat === 'all' ? 'All Items' : cat}
          </button>
        ))}
      </div>

      {/* Menu Grid */}
      <div>
        {selectedCategory === 'all' ? (
          <>
            {categories.filter(cat => cat !== 'all').map(cat => {
              const categoryItems = filteredItems.filter(item => item.category === cat);
              if (categoryItems.length === 0) return null;
              return (
                <div key={cat} ref={el => categoryRefs.current[cat] = el} className="mb-10">
                  <div className="flex items-center gap-3 mb-5">
                    <h2 className="text-xl font-bold text-gray-900">{cat}</h2>
                    <div className="flex-1 h-px bg-gray-200" />
                    <span className="text-xs text-gray-400 font-medium">{categoryItems.length} items</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {categoryItems.map((item, index) => renderItemCard(item, index))}
                  </div>
                </div>
              );
            })}
          </>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredItems.map((item, index) => renderItemCard(item, index))}
          </div>
        )}
      </div>

      {error && (
        <div className="bg-red-50 rounded-2xl p-8 text-center animate-fade-in">
          <p className="text-red-700 font-medium mb-3">{error}</p>
          <button onClick={loadMenu} className="px-5 py-2.5 bg-red-600 text-white rounded-xl text-sm font-semibold hover:bg-red-700 transition-colors">Retry</button>
        </div>
      )}

      {!error && filteredItems.length === 0 && (
        <div className="text-center py-16 text-gray-400 animate-fade-in">
          <div className="text-4xl mb-3">🔍</div>
          <p className="font-medium text-gray-600">No items found</p>
          <p className="text-sm mt-1">Try adjusting your filters</p>
          {(selectedDietaryFilters.length > 0 || excludedAllergens.length > 0) && (
            <button onClick={() => { setSelectedDietaryFilters([]); setExcludedAllergens([]); }}
              className="mt-4 pill-btn bg-gray-100 text-gray-700 hover:bg-gray-200">Clear Filters</button>
          )}
        </div>
      )}

      {/* Floating Cart Button */}
      {cartCount > 0 && (
        <button
          onClick={() => setShowCart(true)}
          className="fixed bottom-20 lg:bottom-8 left-4 right-4 lg:left-auto lg:right-6 lg:w-auto gradient-primary text-white py-4 lg:px-8 lg:py-3.5 rounded-2xl shadow-large flex items-center justify-between lg:justify-center lg:gap-3 z-30 animate-sheet-up hover:shadow-glow transition-shadow"
        >
          <div className="flex items-center gap-2">
            <ShoppingCart size={20} />
            <span className="font-bold">View Cart</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="bg-white/20 px-2.5 py-0.5 rounded-full text-sm font-bold">{cartCount}</span>
            <span className="font-bold">{sym}{cartTotal.toFixed(2)}</span>
          </div>
        </button>
      )}

      {showCart && (
        <CartDrawer cart={cart} updateCartQty={updateCartQty} onClose={() => setShowCart(false)} restaurant={restaurant} modifiers={menuData.modifiers} />
      )}

      {selectedItemForModifiers && (
        <ModifierSelector item={selectedItemForModifiers} modifierGroups={menuData.modifier_groups || []}
          modifiers={menuData.modifiers || []}
          currencySymbol={sym}
          onConfirm={(data) => handleModifierConfirm(selectedItemForModifiers, data)}
          onClose={() => setSelectedItemForModifiers(null)} />
      )}

      {/* Item Detail Quick View */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" onClick={() => setSelectedItem(null)}>
          <div className="absolute inset-0 glass-dark" />
          <div
            className="relative bg-white w-full sm:max-w-lg sm:rounded-2xl rounded-t-3xl overflow-hidden animate-sheet-up max-h-[85vh]"
            onClick={e => e.stopPropagation()}
          >
            {/* Hero image */}
            <div className="relative h-56 sm:h-64 overflow-hidden">
              {selectedItem.image_url ? (
                <>
                  <img src={selectedItem.image_url} alt={selectedItem.name} className="w-full h-full object-cover" />
                  <div className="gradient-overlay absolute inset-0" />
                </>
              ) : (
                <div className="w-full h-full img-placeholder flex items-center justify-center">
                  <span className="text-6xl opacity-30">🍽️</span>
                </div>
              )}
              <button
                onClick={() => setSelectedItem(null)}
                className="absolute top-4 right-4 w-8 h-8 glass-heavy rounded-full flex items-center justify-center"
              >
                <X size={16} />
              </button>
              <div className="absolute bottom-4 left-4 right-4">
                <h2 className="text-2xl font-bold text-white drop-shadow-lg">{selectedItem.name}</h2>
                <p className="text-white/90 text-xl font-bold mt-1 drop-shadow">{sym}{parseFloat(selectedItem.price).toFixed(2)}</p>
              </div>
            </div>

            <div className="p-5 overflow-y-auto" style={{ maxHeight: 'calc(85vh - 14rem - 5rem)' }}>
              {selectedItem.description && (
                <p className="text-gray-600 text-sm leading-relaxed mb-4">{selectedItem.description}</p>
              )}
              {/* Allergen pills */}
              {getItemAllergens(selectedItem).length > 0 && (
                <div className="mb-4">
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Allergens</p>
                  <div className="flex flex-wrap gap-2">
                    {getItemAllergens(selectedItem).map((a, i) => (
                      <span key={i} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 text-amber-700 rounded-full text-xs font-medium border border-amber-200">
                        {ALLERGEN_ICONS[a]?.icon || '⚠️'} {ALLERGEN_ICONS[a]?.label || a}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {/* Dietary tags */}
              {getItemTags(selectedItem.id).length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {getItemTags(selectedItem.id).map((t, i) => (
                    <span key={i} className="inline-flex items-center gap-1 px-3 py-1.5 bg-green-50 text-green-700 rounded-full text-xs font-medium border border-green-200">
                      {t.icon || '🏷️'} {t.tag_name}
                    </span>
                  ))}
                </div>
              )}
              {/* Dine-in pairings */}
              {orderType === 'dine_in' && orderConfig.dine_in_pairing_enabled && (
                <PairingCard itemId={selectedItem.id} currencySymbol={sym} />
              )}
            </div>

            {/* Sticky add button */}
            <div className="p-4 border-t border-gray-100 safe-area-bottom">
              <button
                onClick={() => { addToCart(selectedItem); setSelectedItem(null); }}
                className="btn-primary flex items-center justify-center gap-2"
              >
                <Plus size={20} />
                Add to Order — {sym}{parseFloat(selectedItem.price).toFixed(2)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Allergen Warning Modal */}
      {showAllergenWarning && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 glass-dark" onClick={() => setShowAllergenWarning(null)} />
          <div className="relative bg-white w-full sm:max-w-md sm:rounded-2xl rounded-t-3xl shadow-large p-6 animate-sheet-up">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <AlertTriangle className="text-amber-500" size={20} /> Allergen Information
              </h3>
              <button onClick={() => setShowAllergenWarning(null)} className="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center">
                <X size={18} />
              </button>
            </div>
            <p className="font-semibold text-gray-900 mb-3">{showAllergenWarning.name}</p>
            {getItemAllergens(showAllergenWarning).length > 0 && (
              <div className="flex flex-wrap gap-2 mb-4">
                {getItemAllergens(showAllergenWarning).map((a, i) => (
                  <span key={i} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-50 text-red-700 rounded-full text-xs font-medium border border-red-200">
                    {ALLERGEN_ICONS[a]?.icon || '⚠️'} {ALLERGEN_ICONS[a]?.label || a}
                  </span>
                ))}
              </div>
            )}
            <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">
              {showAllergenWarning.description || 'Please contact the restaurant for detailed allergen information.'}
            </p>
            <button onClick={() => setShowAllergenWarning(null)}
              className="mt-5 btn-primary">Close</button>
          </div>
        </div>
      )}

      <UpsellRecommendations itemId={lastAddedItemId} isOpen={showUpsell}
        currencySymbol={sym}
        onClose={() => setShowUpsell(false)} onAdd={() => setShowUpsell(false)} />
    </div>
  );
}

export default PublicMenu;
