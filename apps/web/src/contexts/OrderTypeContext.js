import React, { createContext, useContext, useState, useEffect } from 'react';
import { publicAPI } from '../api';

const OrderTypeContext = createContext(null);

const STORAGE_KEY = 'tkawa_order_type';

function loadFromStorage() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function saveToStorage(data) {
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch {}
}

export function OrderTypeProvider({ children }) {
  const stored = loadFromStorage();
  const [orderType, setOrderTypeState] = useState(stored?.orderType || null);
  const [tableNumber, setTableNumberState] = useState(stored?.tableNumber || null);
  const [config, setConfig] = useState({
    enabled_order_types: { dine_in: true, takeaway: true, delivery: true },
    payment_methods: { cash: true, card: true, online: true },
    table_ordering_mode: 'both',
    upsell_enabled: true,
    upsell_max_items: 5,
    upsell_cart_enabled: true,
    dine_in_pairing_enabled: true,
  });
  const [configLoaded, setConfigLoaded] = useState(false);

  // Fetch restaurant config on mount
  useEffect(() => {
    publicAPI.getRestaurant().then(res => {
      const d = res.data;
      setConfig({
        enabled_order_types: d.enabled_order_types || { dine_in: true, takeaway: true, delivery: true },
        payment_methods: d.payment_methods || { cash: true, card: true, online: true },
        table_ordering_mode: d.table_ordering_mode || 'both',
        upsell_enabled: d.upsell_enabled !== false,
        upsell_max_items: d.upsell_max_items || 5,
        upsell_cart_enabled: d.upsell_cart_enabled !== false,
        dine_in_pairing_enabled: d.dine_in_pairing_enabled !== false,
      });
      setConfigLoaded(true);
    }).catch(() => setConfigLoaded(true));
  }, []);

  // Auto-select if only one order type is enabled
  useEffect(() => {
    if (!configLoaded || orderType) return;
    const types = config.enabled_order_types;
    const enabled = Object.entries(types).filter(([, v]) => v).map(([k]) => k);
    if (enabled.length === 1) {
      setOrderTypeState(enabled[0]);
      saveToStorage({ orderType: enabled[0], tableNumber: null });
    }
  }, [configLoaded, config.enabled_order_types, orderType]);

  const setOrderType = (type) => {
    setOrderTypeState(type);
    saveToStorage({ orderType: type, tableNumber });
  };

  const setTableNumber = (num) => {
    setTableNumberState(num);
    saveToStorage({ orderType, tableNumber: num });
  };

  const resetOrderType = () => {
    setOrderTypeState(null);
    setTableNumberState(null);
    sessionStorage.removeItem(STORAGE_KEY);
  };

  const value = {
    orderType,
    tableNumber,
    setOrderType,
    setTableNumber,
    resetOrderType,
    isOrderTypeSelected: !!orderType,
    config,
    configLoaded,
  };

  return (
    <OrderTypeContext.Provider value={value}>
      {children}
    </OrderTypeContext.Provider>
  );
}

export function useOrderType() {
  const ctx = useContext(OrderTypeContext);
  if (!ctx) throw new Error('useOrderType must be used within OrderTypeProvider');
  return ctx;
}
