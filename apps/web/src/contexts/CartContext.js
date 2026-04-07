import React, { createContext, useState, useContext, useEffect, useCallback } from 'react';

const CartContext = createContext(null);
const STORAGE_KEY = 'tkawa_cart';

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};

function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { cart: [], tableId: null };
    const parsed = JSON.parse(raw);
    return {
      cart: Array.isArray(parsed.cart) ? parsed.cart : [],
      tableId: parsed.tableId || null,
    };
  } catch {
    return { cart: [], tableId: null };
  }
}

function saveToStorage(cart, tableId) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ cart, tableId }));
  } catch { /* quota exceeded or private mode */ }
}

export const CartProvider = ({ children }) => {
  const [cart, setCart] = useState(() => loadFromStorage().cart);
  const [tableId, setTableId] = useState(() => loadFromStorage().tableId);

  useEffect(() => {
    saveToStorage(cart, tableId);
  }, [cart, tableId]);

  const addToCart = useCallback((item, modifiers = [], specialInstructions = '') => {
    setCart(prev => {
      const cartItem = {
        ...item,
        quantity: 1,
        modifiers,
        specialInstructions,
        finalPrice: item.finalPrice || item.price,
        selectedModifiers: modifiers,
      };

      const exists = prev.find(c => {
        if (c.id !== item.id) return false;
        if (c.modifiers?.length !== modifiers.length) return false;
        const cMods = (c.modifiers || []).sort();
        const newMods = modifiers.sort();
        return JSON.stringify(cMods) === JSON.stringify(newMods) &&
               c.specialInstructions === specialInstructions;
      });

      if (exists) {
        return prev.map(c => {
          if (c.id === item.id &&
              JSON.stringify((c.modifiers || []).sort()) === JSON.stringify(modifiers.sort()) &&
              c.specialInstructions === specialInstructions) {
            return { ...c, quantity: c.quantity + 1 };
          }
          return c;
        });
      }

      return [...prev, cartItem];
    });
  }, []);

  const updateCartQty = useCallback((itemId, delta) => {
    setCart(prev =>
      prev.map(c =>
        c.id === itemId ? { ...c, quantity: Math.max(0, c.quantity + delta) } : c
      ).filter(c => c.quantity > 0)
    );
  }, []);

  const removeFromCart = useCallback((itemId) => {
    setCart(prev => prev.filter(c => c.id !== itemId));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
    setTableId(null);
    localStorage.removeItem(STORAGE_KEY);
  }, []);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartTotal = cart.reduce((sum, item) => {
    const itemPrice = item.finalPrice || item.price;
    return sum + itemPrice * item.quantity;
  }, 0);

  const value = {
    cart,
    cartCount,
    cartTotal,
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    setCart,
    tableId,
    setTableId,
  };

  return (
    <CartContext.Provider value={value}>
      {children}
    </CartContext.Provider>
  );
};
