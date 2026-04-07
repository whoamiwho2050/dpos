import React, { useState } from 'react';
import { UtensilsCrossed, ShoppingBag, Truck, QrCode, MapPin } from 'lucide-react';
import { useOrderType } from '../../contexts/OrderTypeContext';

const ORDER_TYPES = [
  {
    key: 'dine_in',
    label: 'Dine In',
    description: 'Eat at the restaurant',
    icon: UtensilsCrossed,
    color: 'from-orange-500 to-red-500',
    bgLight: 'bg-orange-50',
    textColor: 'text-orange-700',
  },
  {
    key: 'takeaway',
    label: 'Takeaway',
    description: 'Pick up your order',
    icon: ShoppingBag,
    color: 'from-blue-500 to-indigo-500',
    bgLight: 'bg-blue-50',
    textColor: 'text-blue-700',
  },
  {
    key: 'delivery',
    label: 'Delivery',
    description: 'Delivered to your door',
    icon: Truck,
    color: 'from-green-500 to-emerald-500',
    bgLight: 'bg-green-50',
    textColor: 'text-green-700',
  },
];

export default function OrderTypeSelector({ restaurant }) {
  const { config, setOrderType, setTableNumber } = useOrderType();
  const [showTableInput, setShowTableInput] = useState(false);
  const [tableNum, setTableNum] = useState('');
  const [tableError, setTableError] = useState('');

  const enabledTypes = ORDER_TYPES.filter(t => config.enabled_order_types[t.key]);
  const tableMode = config.table_ordering_mode; // 'manual' | 'qr_only' | 'both'

  const handleSelect = (type) => {
    if (type === 'dine_in') {
      if (tableMode === 'qr_only') {
        // Can't manually select — need QR scan
        return;
      }
      setShowTableInput(true);
      return;
    }
    setOrderType(type);
  };

  const handleTableSubmit = () => {
    if (!tableNum.trim()) {
      setTableError('Please enter your table number');
      return;
    }
    setTableNumber(tableNum.trim());
    setOrderType('dine_in');
  };

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center px-5 py-10 animate-fade-in">
      {/* Header */}
      <div className="text-center mb-8">
        {restaurant?.branding?.logo_url && (
          <img src={restaurant.branding.logo_url} alt="" className="w-16 h-16 rounded-2xl mx-auto mb-3 shadow-soft" />
        )}
        <h1 className="text-2xl font-bold text-gray-900">
          {restaurant?.name || 'Welcome'}
        </h1>
        <p className="text-gray-500 mt-1">How would you like to order?</p>
      </div>

      {/* Table number input (dine-in) */}
      {showTableInput ? (
        <div className="w-full max-w-sm space-y-4 animate-fade-in">
          <div className="bg-white rounded-2xl shadow-soft p-6 space-y-4">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center">
                <MapPin size={20} className="text-orange-600" />
              </div>
              <div>
                <h3 className="font-bold text-gray-900">Enter Table Number</h3>
                <p className="text-xs text-gray-500">You can find it on the table marker</p>
              </div>
            </div>
            <input
              type="text"
              inputMode="numeric"
              placeholder="Table number"
              value={tableNum}
              onChange={e => { setTableNum(e.target.value); setTableError(''); }}
              onKeyDown={e => e.key === 'Enter' && handleTableSubmit()}
              autoFocus
              className="input-premium text-center text-xl font-bold"
            />
            {tableError && <p className="text-xs text-red-600 text-center">{tableError}</p>}
            <button
              onClick={handleTableSubmit}
              className="w-full py-3 gradient-primary text-white rounded-xl font-semibold shadow-soft hover:shadow-glow transition-shadow"
            >
              Continue
            </button>
            <button
              onClick={() => { setShowTableInput(false); setTableNum(''); setTableError(''); }}
              className="w-full py-2 text-sm text-gray-500 hover:text-gray-700 transition-colors"
            >
              Back
            </button>
          </div>
        </div>
      ) : (
        /* Order type cards */
        <div className="w-full max-w-sm space-y-3">
          {enabledTypes.map((type, i) => {
            const Icon = type.icon;
            const isQrOnly = type.key === 'dine_in' && tableMode === 'qr_only';
            return (
              <button
                key={type.key}
                onClick={() => handleSelect(type.key)}
                disabled={isQrOnly}
                className={`w-full flex items-center gap-4 p-5 bg-white rounded-2xl shadow-soft hover:shadow-medium transition-all duration-300 text-left group animate-stagger ${isQrOnly ? 'opacity-60 cursor-not-allowed' : 'active:scale-[0.98]'}`}
                style={{ animationDelay: `${i * 100}ms` }}
              >
                <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${type.color} flex items-center justify-center shadow-soft flex-shrink-0 group-hover:scale-110 transition-transform`}>
                  <Icon size={24} className="text-white" />
                </div>
                <div className="flex-1">
                  <h3 className="font-bold text-gray-900 text-lg">{type.label}</h3>
                  {isQrOnly ? (
                    <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                      <QrCode size={12} /> Scan the QR code on your table
                    </p>
                  ) : (
                    <p className="text-sm text-gray-500">{type.description}</p>
                  )}
                </div>
                {!isQrOnly && (
                  <div className={`w-8 h-8 rounded-full ${type.bgLight} flex items-center justify-center group-hover:scale-110 transition-transform`}>
                    <svg width="12" height="12" viewBox="0 0 12 12" className={type.textColor}>
                      <path d="M4.5 2L8.5 6L4.5 10" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
