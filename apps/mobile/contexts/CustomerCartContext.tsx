import React, { createContext, useContext, useState, useCallback, type ReactNode } from 'react';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface CartModifier {
  id: number;
  name: string;
  price_adjustment: number;
}

export interface CartItem {
  id: number;
  menu_item_id: number;
  name: string;
  price: number;
  quantity: number;
  image_url?: string;
  modifiers: CartModifier[];
  special_instructions: string;
}

export type OrderType = 'pickup' | 'delivery' | 'dine_in';

export interface TipSelection {
  type: 'percent' | 'custom';
  value: number;
}

interface CartState {
  items: CartItem[];
  orderType: OrderType;
  deliveryAddress: string;
  tableNumber: string;
  promoCode: string;
  promoDiscount: number;
  orderInstructions: string;
  tip: TipSelection;
  deliveryFee: number;
  taxRate: number;
}

interface CartContextType extends CartState {
  addItem: (item: AddItemParams) => void;
  removeItem: (cartItemId: number) => void;
  updateQuantity: (cartItemId: number, delta: number) => void;
  clearCart: () => void;
  setOrderType: (type: OrderType) => void;
  setDeliveryAddress: (address: string) => void;
  setTableNumber: (table: string) => void;
  setPromoCode: (code: string) => void;
  applyPromoDiscount: (discount: number) => void;
  setOrderInstructions: (instructions: string) => void;
  setTip: (tip: TipSelection) => void;
  itemCount: number;
  subtotal: number;
  taxAmount: number;
  tipAmount: number;
  total: number;
}

interface AddItemParams {
  menu_item_id: number;
  name: string;
  price: number;
  image_url?: string;
  modifiers?: CartModifier[];
  special_instructions?: string;
  quantity?: number;
}

// ─── Context ─────────────────────────────────────────────────────────────────

const CartContext = createContext<CartContextType | null>(null);

export function useCart(): CartContextType {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within CartProvider');
  }
  return ctx;
}

let nextCartItemId = 1;

const DEFAULT_STATE: CartState = {
  items: [],
  orderType: 'pickup',
  deliveryAddress: '',
  tableNumber: '',
  promoCode: '',
  promoDiscount: 0,
  orderInstructions: '',
  tip: { type: 'percent', value: 0 },
  deliveryFee: 0,
  taxRate: 0.1,
};

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<CartState>(DEFAULT_STATE);

  const addItem = useCallback((params: AddItemParams) => {
    setState(prev => {
      // Check if identical item (same menu_item_id + same modifiers + same instructions) exists
      const existingIndex = prev.items.findIndex(
        item =>
          item.menu_item_id === params.menu_item_id &&
          JSON.stringify(item.modifiers) === JSON.stringify(params.modifiers || []) &&
          item.special_instructions === (params.special_instructions || '')
      );

      if (existingIndex >= 0) {
        const updated = [...prev.items];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + (params.quantity || 1),
        };
        return { ...prev, items: updated };
      }

      const newItem: CartItem = {
        id: nextCartItemId++,
        menu_item_id: params.menu_item_id,
        name: params.name,
        price: params.price,
        quantity: params.quantity || 1,
        image_url: params.image_url,
        modifiers: params.modifiers || [],
        special_instructions: params.special_instructions || '',
      };

      return { ...prev, items: [...prev.items, newItem] };
    });
  }, []);

  const removeItem = useCallback((cartItemId: number) => {
    setState(prev => ({
      ...prev,
      items: prev.items.filter(i => i.id !== cartItemId),
    }));
  }, []);

  const updateQuantity = useCallback((cartItemId: number, delta: number) => {
    setState(prev => {
      const updated = prev.items
        .map(item =>
          item.id === cartItemId
            ? { ...item, quantity: Math.max(0, item.quantity + delta) }
            : item
        )
        .filter(item => item.quantity > 0);
      return { ...prev, items: updated };
    });
  }, []);

  const clearCart = useCallback(() => {
    setState(DEFAULT_STATE);
  }, []);

  const setOrderType = useCallback((type: OrderType) => {
    setState(prev => ({
      ...prev,
      orderType: type,
      deliveryFee: type === 'delivery' ? 3.99 : 0,
    }));
  }, []);

  const setDeliveryAddress = useCallback((address: string) => {
    setState(prev => ({ ...prev, deliveryAddress: address }));
  }, []);

  const setTableNumber = useCallback((table: string) => {
    setState(prev => ({ ...prev, tableNumber: table }));
  }, []);

  const setPromoCode = useCallback((code: string) => {
    setState(prev => ({ ...prev, promoCode: code }));
  }, []);

  const applyPromoDiscount = useCallback((discount: number) => {
    setState(prev => ({ ...prev, promoDiscount: discount }));
  }, []);

  const setOrderInstructions = useCallback((instructions: string) => {
    setState(prev => ({ ...prev, orderInstructions: instructions }));
  }, []);

  const setTip = useCallback((tip: TipSelection) => {
    setState(prev => ({ ...prev, tip }));
  }, []);

  // Derived values
  const itemCount = state.items.reduce((sum, i) => sum + i.quantity, 0);

  const subtotal = state.items.reduce((sum, item) => {
    const modifierTotal = item.modifiers.reduce((m, mod) => m + mod.price_adjustment, 0);
    return sum + (item.price + modifierTotal) * item.quantity;
  }, 0);

  const taxAmount = subtotal * state.taxRate;

  const tipAmount =
    state.tip.type === 'percent'
      ? subtotal * (state.tip.value / 100)
      : state.tip.value;

  const total = subtotal + taxAmount + state.deliveryFee + tipAmount - state.promoDiscount;

  return (
    <CartContext.Provider
      value={{
        ...state,
        addItem,
        removeItem,
        updateQuantity,
        clearCart,
        setOrderType,
        setDeliveryAddress,
        setTableNumber,
        setPromoCode,
        applyPromoDiscount,
        setOrderInstructions,
        setTip,
        itemCount,
        subtotal,
        taxAmount,
        tipAmount,
        total: Math.max(0, total),
      }}
    >
      {children}
    </CartContext.Provider>
  );
}
