import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import Cookies from 'js-cookie';
import { menuItemsAPI, modifiersAPI, ordersAPI, coursesAPI, menuCategoriesAPI, tablesAPI, areasAPI, discountsAPI, heldOrdersAPI } from '../api';
import socket from '../socket';
import axios from 'axios';
import { useAuth } from '../contexts/AuthContext';
import {
  Search, Plus, Minus, X, ShoppingCart, User, Clock, Flame, Star,
  Pause, Play, Split, AlertTriangle, Truck,
  Coffee, UtensilsCrossed, MapPin, Users, DollarSign, Ban, Percent,
  LayoutDashboard, Grid3X3, ChefHat, Lock, CreditCard, Wallet, Banknote,
  Delete, Check, ArrowLeft, MessageSquare, Layers, Send, Receipt,
  XCircle, Timer, Utensils, ScanLine, Clock3
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import Badge from './ui/Badge';
import Spinner from './ui/Spinner';
import barcodeScanner from '../utils/barcodeScanner';
import { API_BASE_URL } from '../config';

// ============================================================
// HELPER: Time formatting
// ============================================================
function formatElapsed(startTime) {
  if (!startTime) return '';
  const now = new Date();
  const start = new Date(startTime);
  const diffMs = now - start;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hours}h ${remMins}m`;
}

// ============================================================
// SUB-COMPONENTS
// ============================================================

// --- Status Bar ---
function POSStatusBar({ user, clock, activeOrderCount, heldCount, onNav, onLock }) {
  return (
    <div className="h-10 bg-gray-900 text-white flex items-center justify-between px-3 select-none flex-shrink-0">
      <div className="flex items-center gap-4">
        <span className="font-bold text-sm tracking-wide text-primary-400">TKawa POS</span>
        <span className="text-xs text-gray-400">{clock}</span>
      </div>
      <div className="flex items-center gap-3">
        {heldCount > 0 && (
          <span className="bg-amber-500 text-white text-xs font-bold px-2 py-0.5 rounded-full animate-pulse">
            {heldCount} held
          </span>
        )}
        <span className="text-xs text-gray-400">{activeOrderCount} orders today</span>
        <div className="flex items-center gap-1.5">
          <button onClick={() => onNav('/dashboard')} className="p-1.5 hover:bg-gray-700 rounded" title="Dashboard">
            <LayoutDashboard className="w-4 h-4" />
          </button>
          <button onClick={() => onNav('/tables')} className="p-1.5 hover:bg-gray-700 rounded" title="Tables">
            <Grid3X3 className="w-4 h-4" />
          </button>
          <button onClick={() => onNav('/kitchen')} className="p-1.5 hover:bg-gray-700 rounded" title="Kitchen">
            <ChefHat className="w-4 h-4" />
          </button>
        </div>
        <div className="h-5 w-px bg-gray-700" />
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-full bg-primary-600 flex items-center justify-center text-[10px] font-bold">
            {user?.username?.charAt(0)?.toUpperCase() || 'U'}
          </div>
          <span className="text-xs text-gray-300">{user?.username}</span>
        </div>
        <button onClick={onLock} className="p-1.5 hover:bg-gray-700 rounded" title="Lock">
          <Lock className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

// --- Horizontal Category Bar ---
function HorizontalCategoryBar({ categories, selectedCategory, onSelect }) {
  const defaultCats = [
    { id: 'all', name: 'All Items', icon: '🍽️', color: '#6366f1' },
    { id: 'featured', name: 'Popular', icon: '⭐', color: '#eab308' },
  ];
  const allCats = [...defaultCats, ...categories.map(c => ({
    id: c.id,
    name: c.name,
    icon: c.icon || c.name.charAt(0).toUpperCase(),
    color: c.color || '#6366f1',
  }))];

  return (
    <div className="flex gap-1.5 overflow-x-auto px-3 py-2 border-b border-gray-200 bg-white scrollbar-hide flex-shrink-0">
      {allCats.map((cat) => {
        const isActive = String(selectedCategory) === String(cat.id);
        return (
          <button
            key={cat.id}
            onClick={() => onSelect(cat.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-all flex-shrink-0
              ${isActive ? 'text-white shadow-sm' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
            style={isActive ? { background: cat.color } : {}}
          >
            <span className="text-base leading-none">{cat.icon?.length <= 2 ? cat.icon : cat.icon.charAt(0)}</span>
            {cat.name}
          </button>
        );
      })}
    </div>
  );
}

// --- Table Picker Overlay ---
function TablePickerOverlay({ tables, areas, onSelect, onClose }) {
  const [selectedArea, setSelectedArea] = useState('all');
  const areaList = [{ id: 'all', name: 'All Areas' }, ...(areas || [])];
  const filteredTables = selectedArea === 'all' ? tables : tables.filter(t => String(t.area_id) === String(selectedArea));

  const statusColors = {
    available: 'bg-green-100 border-green-400 text-green-800 hover:bg-green-200',
    occupied: 'bg-red-100 border-red-400 text-red-800 hover:bg-red-200',
    reserved: 'bg-yellow-100 border-yellow-400 text-yellow-800',
    cleaning: 'bg-gray-200 border-gray-400 text-gray-600',
    blocked: 'bg-gray-400 border-gray-600 text-gray-800 opacity-50',
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="p-4 border-b border-gray-200 flex items-center justify-between">
          <h2 className="text-lg font-bold flex items-center gap-2"><Grid3X3 className="w-5 h-5" /> Select Table</h2>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-xl"><X className="w-5 h-5" /></button>
        </div>
        {/* Area filter */}
        <div className="px-4 py-2 border-b border-gray-100 flex gap-2 overflow-x-auto">
          {areaList.map(a => (
            <button key={a.id} onClick={() => setSelectedArea(a.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all
                ${String(selectedArea) === String(a.id) ? 'bg-primary-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
              {a.name}
            </button>
          ))}
        </div>
        {/* Table grid */}
        <div className="flex-1 overflow-y-auto p-4">
          <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 gap-3">
            {filteredTables.map(table => (
              <button key={table.id}
                onClick={() => (table.status === 'available' || table.status === 'occupied') && onSelect(table)}
                disabled={table.status === 'blocked' || table.status === 'cleaning'}
                className={`p-3 rounded-xl border-2 text-center transition-all ${statusColors[table.status] || statusColors.available}
                  ${table.status === 'blocked' || table.status === 'cleaning' ? 'cursor-not-allowed' : 'cursor-pointer active:scale-95'}`}>
                <div className="text-lg font-black">{table.table_number}</div>
                <div className="text-[10px]">{table.capacity}p</div>
                {table.status === 'occupied' && (
                  <div className="text-[9px] mt-0.5 font-medium">Occupied</div>
                )}
                {table.area_name && <div className="text-[9px] text-gray-500 mt-0.5">{table.area_name}</div>}
              </button>
            ))}
          </div>
          {filteredTables.length === 0 && (
            <p className="text-center text-gray-400 py-8">No tables in this area</p>
          )}
        </div>
        {/* Legend */}
        <div className="px-4 py-2 border-t border-gray-100 flex gap-4 text-[10px] text-gray-500">
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-green-300" /> Available</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-300" /> Occupied</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-yellow-300" /> Reserved</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-gray-300" /> Cleaning</span>
        </div>
      </div>
    </div>
  );
}

/** Quick re-add chips for high-throughput lanes (persisted per tenant). */
function RecentItemsBar({ recent, onPick, onClear }) {
  if (!recent?.length) return null;
  return (
    <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-100 bg-gray-50/80 flex-shrink-0 overflow-x-auto">
      <span className="flex items-center gap-1 text-[10px] font-bold text-gray-400 uppercase tracking-wide flex-shrink-0">
        <Clock3 className="w-3.5 h-3.5" /> Recent
      </span>
      {recent.map((r) => (
        <button
          key={r.id}
          type="button"
          onClick={() => onPick(r.id)}
          className="flex-shrink-0 px-2.5 py-1 rounded-lg bg-white hover:bg-primary-50 text-xs font-medium text-gray-800 border border-gray-200 shadow-sm max-w-[160px] truncate"
          title={`Add ${r.name}`}
        >
          {r.name}
        </button>
      ))}
      <button
        type="button"
        onClick={onClear}
        className="text-[10px] text-gray-400 hover:text-gray-600 flex-shrink-0 px-2 py-0.5 rounded border border-transparent hover:border-gray-200"
      >
        Clear
      </button>
    </div>
  );
}

// --- Inline Numpad Payment ---
function InlinePayment({ order, cartTotal, onClose, onSuccess }) {
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [enteredAmount, setEnteredAmount] = useState('');
  const [processing, setProcessing] = useState(false);
  const total = parseFloat(order?.total_amount || cartTotal || 0);
  const entered = parseFloat(enteredAmount) || 0;
  const change = entered - total;

  const methods = [
    { id: 'cash', label: 'Cash', icon: Banknote, color: 'bg-green-600' },
    { id: 'card', label: 'Card', icon: CreditCard, color: 'bg-blue-600' },
    { id: 'digital_wallet', label: 'Wallet', icon: Wallet, color: 'bg-purple-600' },
  ];

  const handleNumpad = (val) => {
    if (val === 'C') { setEnteredAmount(''); return; }
    if (val === 'DEL') { setEnteredAmount(prev => prev.slice(0, -1)); return; }
    if (val === '.' && enteredAmount.includes('.')) return;
    if (val === '.' && enteredAmount === '') { setEnteredAmount('0.'); return; }
    setEnteredAmount(prev => prev + val);
  };

  const handleSubmit = async () => {
    if (paymentMethod !== 'cash' && entered === 0) {
      setEnteredAmount(total.toFixed(2));
    }
    const finalAmount = paymentMethod === 'cash' ? (entered || total) : total;
    if (finalAmount < total && paymentMethod === 'cash') {
      toast.error('Insufficient amount');
      return;
    }
    setProcessing(true);
    try {
      await axios.post(`${API_BASE_URL}/orders/${order.id}/payment`, {
        payments: [{ payment_method: paymentMethod, amount: finalAmount }]
      });
      toast.success('Payment processed!');
      if (onSuccess) onSuccess();
    } catch (err) {
      toast.error('Payment failed: ' + (err.response?.data?.error || err.message));
    } finally {
      setProcessing(false);
    }
  };

  const numpadKeys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '.', 'DEL'];

  return (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-gray-200 flex items-center justify-between bg-gray-50">
        <button onClick={onClose} className="flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <span className="font-bold text-sm">Payment</span>
        <span className="text-sm text-gray-500">#{order?.order_number}</span>
      </div>
      <div className="px-4 pt-4 pb-2">
        <div className="text-center mb-3">
          <div className="text-xs text-gray-500 mb-0.5">Order Total</div>
          <div className="text-3xl font-black text-gray-900">${total.toFixed(2)}</div>
        </div>
      </div>
      <div className="px-3 pb-3">
        <div className="grid grid-cols-3 gap-2">
          {methods.map(m => {
            const Icon = m.icon;
            const active = paymentMethod === m.id;
            return (
              <button key={m.id} onClick={() => { setPaymentMethod(m.id); if (m.id !== 'cash') setEnteredAmount(total.toFixed(2)); else setEnteredAmount(''); }}
                className={`flex flex-col items-center gap-1 py-2.5 rounded-xl text-xs font-semibold transition-all
                  ${active ? `${m.color} text-white shadow-lg scale-105` : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                <Icon className="w-5 h-5" />
                {m.label}
              </button>
            );
          })}
        </div>
      </div>
      {paymentMethod === 'cash' && (
        <div className="px-4 pb-2">
          <div className="bg-gray-900 rounded-xl p-3 text-right">
            <div className="text-[10px] text-gray-400 uppercase tracking-wider">Cash Tendered</div>
            <div className="text-2xl font-mono font-bold text-green-400">${enteredAmount || '0.00'}</div>
            {entered > 0 && (
              <div className={`text-sm font-semibold mt-1 ${change >= 0 ? 'text-green-300' : 'text-red-400'}`}>
                Change: ${change >= 0 ? change.toFixed(2) : '0.00'}
              </div>
            )}
          </div>
        </div>
      )}
      {paymentMethod === 'cash' && (
        <div className="px-3 pb-2 grid grid-cols-5 gap-1.5">
          <button onClick={() => setEnteredAmount(total.toFixed(2))}
            className="col-span-1 py-2 bg-green-100 text-green-700 rounded-lg text-xs font-bold hover:bg-green-200 transition-colors">Exact</button>
          {[5, 10, 20, 50].map(amt => (
            <button key={amt} onClick={() => setEnteredAmount(String(amt))}
              className="py-2 bg-gray-100 rounded-lg text-xs font-bold text-gray-700 hover:bg-gray-200 transition-colors">${amt}</button>
          ))}
        </div>
      )}
      {paymentMethod === 'cash' && (
        <div className="px-3 pb-3 flex-1">
          <div className="grid grid-cols-3 gap-1.5">
            {numpadKeys.map(key => (
              <button key={key} onClick={() => handleNumpad(key)}
                className={`py-3.5 rounded-xl text-lg font-bold transition-all active:scale-95
                  ${key === 'DEL' ? 'bg-red-100 text-red-600 hover:bg-red-200' : 'bg-gray-100 text-gray-800 hover:bg-gray-200'}`}>
                {key === 'DEL' ? <Delete className="w-5 h-5 mx-auto" /> : key}
              </button>
            ))}
          </div>
        </div>
      )}
      {paymentMethod !== 'cash' && (
        <div className="flex-1 flex items-center justify-center px-4">
          <div className="text-center text-gray-400">
            <CreditCard className="w-12 h-12 mx-auto mb-2 text-gray-300" />
            <p className="text-sm">Tap confirm to process {paymentMethod === 'card' ? 'card' : 'wallet'} payment</p>
          </div>
        </div>
      )}
      <div className="p-3 border-t border-gray-200">
        <button onClick={handleSubmit}
          disabled={processing || (paymentMethod === 'cash' && entered > 0 && change < 0)}
          className={`w-full py-4 rounded-xl text-lg font-black transition-all active:scale-[0.98]
            ${processing ? 'bg-gray-400 text-white' : 'bg-green-600 hover:bg-green-700 text-white shadow-lg shadow-green-600/30'}`}>
          {processing ? 'Processing...' : `Confirm $${total.toFixed(2)}`}
        </button>
      </div>
    </div>
  );
}

// --- Modifier Drawer ---
function ModifierDrawer({ item, modifiers, modifierGroups = [], selectedMods, onToggle, onNotes, notes, onDone }) {
  let itemModifiers;
  if (modifierGroups.length > 0) {
    const groupIds = new Set(modifierGroups.map(g => g.id));
    itemModifiers = modifiers.filter(m => m.group_id != null && groupIds.has(m.group_id));
  } else {
    // fallback: direct menu_item_id assignment
    itemModifiers = modifiers.filter((m) => {
      if (m.menu_item_id == null || m.menu_item_id === '') return false;
      return String(m.menu_item_id) === String(item?.menu_item_id);
    });
  }
  if (!item || itemModifiers.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" onClick={onDone}>
      <div className="absolute inset-0 bg-black/30" />
      <div className="relative bg-white rounded-t-2xl w-full max-w-2xl shadow-2xl animate-slide-up" onClick={e => e.stopPropagation()}>
        <div className="p-4 border-b border-gray-200">
          <div className="flex justify-between items-center">
            <div>
              <h3 className="font-bold text-lg">{item.menu_item_name}</h3>
              <p className="text-sm text-gray-500">Select modifiers</p>
            </div>
            <button onClick={onDone} className="p-2 hover:bg-gray-100 rounded-xl"><X className="w-5 h-5" /></button>
          </div>
        </div>
        <div className="p-4 max-h-[50vh] overflow-y-auto">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-4">
            {itemModifiers.map(mod => {
              const isSelected = selectedMods.includes(mod.id);
              return (
                <button key={mod.id} onClick={() => onToggle(mod.id)}
                  className={`p-3 rounded-xl border-2 text-left transition-all
                    ${isSelected ? 'border-primary-500 bg-primary-50' : 'border-gray-200 hover:border-gray-300'}`}>
                  <div className="font-medium text-sm">{mod.name}</div>
                  {mod.price_adjustment !== 0 && (
                    <div className={`text-xs font-semibold mt-0.5 ${mod.price_adjustment > 0 ? 'text-green-600' : 'text-red-600'}`}>
                      {mod.price_adjustment > 0 ? '+' : ''}${mod.price_adjustment.toFixed(2)}
                    </div>
                  )}
                  {isSelected && <Check className="w-4 h-4 text-primary-600 mt-1" />}
                </button>
              );
            })}
          </div>
          <div>
            <label className="text-sm font-medium text-gray-700 mb-1 flex items-center gap-1">
              <MessageSquare className="w-3.5 h-3.5" /> Special Instructions
            </label>
            <input type="text" value={notes} onChange={e => onNotes(e.target.value)}
              placeholder="e.g. no onions, extra sauce..."
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
          </div>
        </div>
        <div className="p-4 border-t border-gray-200">
          <button onClick={onDone}
            className="w-full py-3 bg-primary-600 text-white rounded-xl font-bold hover:bg-primary-700 transition-colors">Done</button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// MAIN POS COMPONENT
// ============================================================

function POSInterface() {
  const { user, hasPermission } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const menuGridRef = useRef(null);

  // Data state
  const [menuItems, setMenuItems] = useState([]);
  const [modifiers, setModifiers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [courses, setCourses] = useState([]);
  const [tables, setTables] = useState([]);
  const [areas, setAreas] = useState([]);
  const [loading, setLoading] = useState(true);

  // UI state
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [menuSearch, setMenuSearch] = useState('');
  const menuSearchRef = useRef(null);
  const [recentMenuItems, setRecentMenuItems] = useState([]);
  const [clock, setClock] = useState('');

  // Cart state - items that have NOT been sent to kitchen yet (new items)
  const [cart, setCart] = useState([]);
  const [expandedCartItem, setExpandedCartItem] = useState(null);

  // Running order state - items already sent to kitchen (for dine-in)
  const [runningOrder, setRunningOrder] = useState(null); // { order, items, courses, session }
  const [isRunningOrderMode, setIsRunningOrderMode] = useState(false);

  // Order state
  const [orderType, setOrderType] = useState('takeaway');
  const [selectedTableId, setSelectedTableId] = useState(null);
  const [selectedTableNumber, setSelectedTableNumber] = useState(null);
  const [covers, setCovers] = useState(2);
  const [courseMode, setCourseMode] = useState(false);
  const [currentOrder, setCurrentOrder] = useState(null);
  const [orderCourses, setOrderCourses] = useState(null);
  const [showCoursePanel, setShowCoursePanel] = useState(false);

  // Customer state
  const [customerInfo, setCustomerInfo] = useState({ name: '', phone: '', id: null });
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerSearchResults, setCustomerSearchResults] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerDetails, setCustomerDetails] = useState(null);
  const [showCustomerPanel, setShowCustomerPanel] = useState(false);

  // Hold/Recall
  const [heldOrders, setHeldOrders] = useState([]);
  const [showHeldOrders, setShowHeldOrders] = useState(false);

  // Split/Payment
  const [showSplitModal, setShowSplitModal] = useState(false);
  const [splitCount, setSplitCount] = useState(2);
  const [showPayment, setShowPayment] = useState(false);
  const [splitAssignments, setSplitAssignments] = useState({}); // { itemId: splitNumber }

  // Discount state
  const [showDiscountModal, setShowDiscountModal] = useState(false);
  const [discounts, setDiscounts] = useState([]);
  const [selectedDiscount, setSelectedDiscount] = useState(null);
  const [customDiscount, setCustomDiscount] = useState({ type: 'percentage', value: '', reason: '' });
  const [appliedDiscount, setAppliedDiscount] = useState(null);

  // Table picker overlay
  const [showTablePicker, setShowTablePicker] = useState(false);

  // Modifier drawer
  const [modifierDrawerItem, setModifierDrawerItem] = useState(null);
  const [modifierDrawerGroups, setModifierDrawerGroups] = useState([]);

  // Active order count
  const [activeOrderCount, setActiveOrderCount] = useState(0);

  // Seated timer
  const [seatedElapsed, setSeatedElapsed] = useState('');

  // Barcode scanning state
  const [showScanOverlay, setShowScanOverlay] = useState(false);

  const handlePOSBarcodeScan = async (barcode) => {
    try {
      const res = await menuItemsAPI.lookupByBarcode(barcode);
      if (res.data) {
        toast.success(`Found: ${res.data.name}`);
        setShowScanOverlay(false);
        barcodeScanner.stop();
        // Add item to cart
        addToCart(res.data);
      }
    } catch (err) {
      if (err.response?.status === 404) {
        toast.error(`No menu item found for barcode: ${barcode}`);
      } else {
        toast.error('Barcode lookup failed');
      }
    }
  };

  const openPOSScanner = () => {
    setShowScanOverlay(true);
    setTimeout(() => {
      barcodeScanner.start('pos-scanner-container', handlePOSBarcodeScan, (err) => {
        console.error('POS scan error:', err);
      });
    }, 300);
  };

  const closePOSScanner = () => {
    barcodeScanner.stop();
    setShowScanOverlay(false);
  };

  // ---- Clock ----
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setClock(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      // Update seated timer
      if (runningOrder?.session?.seated_at) {
        setSeatedElapsed(formatElapsed(runningOrder.session.seated_at));
      }
    };
    tick();
    const t = setInterval(tick, 15000);
    return () => clearInterval(t);
  }, [runningOrder]);

  // ---- URL params ----
  useEffect(() => {
    const tableParam = searchParams.get('table');
    const coversParam = searchParams.get('covers');
    const typeParam = searchParams.get('order_type');
    if (tableParam) {
      setSelectedTableId(parseInt(tableParam));
      setOrderType('dine_in');
      if (coversParam) setCovers(parseInt(coversParam));
      // Load existing order for this table
      loadTableOrder(parseInt(tableParam));
    }
    if (typeParam) setOrderType(typeParam);
  }, [searchParams]);

  // ---- Load data ----
  useEffect(() => {
    loadData();
    socket.on('menu-items:updated', loadData);
    socket.on('menu-item:updated', (item) => setMenuItems(prev => prev.map(i => i.id === item.id ? { ...i, ...item } : i)));
    socket.on('menu-item:deleted', ({ id }) => setMenuItems(prev => prev.filter(i => i.id !== id)));
    socket.on('menu-categories:updated', loadData);
    socket.on('orders:updated', () => {
      if (runningOrder?.order?.id) {
        loadTableOrder(selectedTableId);
      }
    });
    return () => {
      socket.off('menu-items:updated');
      socket.off('menu-item:updated');
      socket.off('menu-item:deleted');
      socket.off('menu-categories:updated');
      socket.off('orders:updated');
    };
  }, []);

  const loadData = async () => {
    try {
      const [menuRes, modRes, catRes, courseRes, tablesRes, areasRes] = await Promise.all([
        menuItemsAPI.getAvailable(),
        modifiersAPI.getAll(),
        menuCategoriesAPI.getAll({ active_only: 'true' }),
        coursesAPI.getAll(),
        tablesAPI.getAll().catch(() => ({ data: [] })),
        areasAPI.getAll().catch(() => ({ data: [] })),
      ]);
      setMenuItems(Array.isArray(menuRes.data) ? menuRes.data : []);
      setModifiers(Array.isArray(modRes.data) ? modRes.data : []);
      setCategories(catRes.data?.categories || (Array.isArray(catRes.data) ? catRes.data : []));
      setCourses(Array.isArray(courseRes.data) ? courseRes.data : []);
      setTables(Array.isArray(tablesRes.data) ? tablesRes.data : []);
      setAreas(Array.isArray(areasRes.data) ? areasRes.data : []);
      // Load discounts
      try {
        const discRes = await discountsAPI.getAll({ is_active: 1 });
        setDiscounts(Array.isArray(discRes.data) ? discRes.data : []);
      } catch (e) { setDiscounts([]); }
      try {
        const ordersRes = await ordersAPI.getAll();
        const today = new Date().toISOString().split('T')[0];
        const todayOrders = (ordersRes.data || []).filter(o => o.created_at?.startsWith(today));
        setActiveOrderCount(todayOrders.length);
      } catch (e) {}
      setLoading(false);
    } catch (error) {
      console.error('Error loading POS data:', error);
      setLoading(false);
    }
  };

  // ---- Load running order for a table ----
  const loadTableOrder = async (tableId) => {
    if (!tableId) return;
    try {
      const res = await tablesAPI.getOrder(tableId);
      const data = res.data;
      if (data.order) {
        setRunningOrder(data);
        setIsRunningOrderMode(true);
        setSelectedTableNumber(data.table?.table_number);
        if (data.order.customer_name) {
          setCustomerInfo({ name: data.order.customer_name, phone: data.order.customer_phone || '', id: data.order.customer_id || null });
        }
        // If the order has courses, enable course mode
        if (data.courses && data.courses.length > 0) {
          setCourseMode(true);
        }
      } else {
        setRunningOrder(null);
        setIsRunningOrderMode(false);
        setSelectedTableNumber(data.table?.table_number);
      }
    } catch (err) {
      setRunningOrder(null);
      setIsRunningOrderMode(false);
    }
  };

  // ---- Customer search ----
  const searchCustomers = async (query) => {
    if (!query || query.length < 2) { setCustomerSearchResults([]); return; }
    try {
      const res = await axios.get(`${API_BASE_URL}/customers/search/${encodeURIComponent(query)}`);
      setCustomerSearchResults(res.data);
    } catch (error) {}
  };

  const selectCustomer = async (customer) => {
    setSelectedCustomer(customer);
    setCustomerInfo({ name: customer.name, phone: customer.phone || '', id: customer.id });
    setCustomerSearch(customer.name);
    setCustomerSearchResults([]);
    setShowCustomerPanel(false);
    try {
      const [customerRes, loyaltyRes] = await Promise.all([
        axios.get(`${API_BASE_URL}/customers/${customer.id}`),
        axios.get(`${API_BASE_URL}/customers/${customer.id}/loyalty`).catch(() => ({ data: null }))
      ]);
      setCustomerDetails({ ...customerRes.data, loyalty: loyaltyRes.data });
    } catch (error) {}
  };

  const clearCustomer = () => {
    setSelectedCustomer(null);
    setCustomerInfo({ name: '', phone: '', id: null });
    setCustomerSearch('');
    setCustomerDetails(null);
  };

  useEffect(() => {
    const t = setTimeout(() => searchCustomers(customerSearch), 300);
    return () => clearTimeout(t);
  }, [customerSearch]);

  // Recent items (per-tenant, localStorage) — speeds up repeat orders
  useEffect(() => {
    const tid = user?.tenant_id || Cookies.get('tenant_id') || 'default';
    const key = `tkawa_pos_recent_v1_${tid}`;
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setRecentMenuItems(parsed);
      }
    } catch {
      setRecentMenuItems([]);
    }
  }, [user?.tenant_id]);

  // ---- Categories & filtering ----
  const categoryOptions = categories.length > 0
    ? categories
    : [...new Set(menuItems.map(i => i.category).filter(Boolean))].map(c => ({ id: c, name: c }));

  const filteredItems = menuItems.filter(item => {
    if (selectedCategory === 'featured') return item.is_featured;
    if (selectedCategory !== 'all') {
      if (categories.length > 0) return String(item.category_id) === String(selectedCategory);
      else return item.category === selectedCategory;
    }
    return true;
  });

  const searchedItems = menuSearch
    ? filteredItems.filter(item =>
        item.name.toLowerCase().includes(menuSearch.toLowerCase()) ||
        item.description?.toLowerCase().includes(menuSearch.toLowerCase()) ||
        item.category_name?.toLowerCase().includes(menuSearch.toLowerCase())
      )
    : filteredItems;

  const featuredItems = menuItems.filter(i => i.is_featured && i.is_available !== 0);

  // ---- Cart operations ----
  const addToCart = async (menuItem) => {
    if (menuItem.is_available === 0) { toast.error('Item unavailable'); return; }
    const defaultCourseId = menuItem.default_course_id || (courses.length > 0 && courseMode ? courses[0].id : null);
    const newItem = {
      // Unique line id (avoid duplicate React keys / collisions when adding fast)
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
      menu_item_id: menuItem.id,
      menu_item_name: menuItem.name,
      price: parseFloat(menuItem.price),
      quantity: 1,
      modifiers: [],
      course_id: defaultCourseId,
      course_name: defaultCourseId ? courses.find(c => c.id === defaultCourseId)?.name : null,
      special_instructions: '',
      tags: menuItem.tags || [],
      category_color: menuItem.category_color || null,
    };
    setCart(prev => [...prev, newItem]);
    const tid = user?.tenant_id || Cookies.get('tenant_id') || 'default';
    try {
      setRecentMenuItems((prev) => {
        const entry = { id: menuItem.id, name: menuItem.name };
        const next = [entry, ...prev.filter((x) => x.id !== menuItem.id)].slice(0, 12);
        localStorage.setItem(`tkawa_pos_recent_v1_${tid}`, JSON.stringify(next));
        return next;
      });
    } catch {
      /* quota or private mode */
    }
    try {
      const groupsRes = await menuItemsAPI.getModifierGroups(menuItem.id);
      const groups = groupsRes.data || [];
      if (groups.length > 0) {
        const groupIds = groups.map(g => g.id);
        const groupIdSet = new Set(groupIds);
        const itemMods = modifiers.filter(m => m.group_id != null && groupIdSet.has(m.group_id));
        if (itemMods.length > 0) {
          // Store group IDs on cart item so cart expanded view can filter too
          setCart(prev => prev.map(ci => ci.id === newItem.id ? { ...ci, modifier_group_ids: groupIds } : ci));
          setModifierDrawerGroups(groups);
          setModifierDrawerItem(newItem);
        }
      } else {
        // fallback: direct menu_item_id assignment
        const itemMods = modifiers.filter((m) => {
          if (m.menu_item_id == null || m.menu_item_id === '') return false;
          return String(m.menu_item_id) === String(menuItem.id);
        });
        if (itemMods.length > 0) {
          setModifierDrawerGroups([]);
          setModifierDrawerItem(newItem);
        }
      }
    } catch {
      // no modifier groups — skip drawer
    }
    toast.success(`${menuItem.name} added`, { duration: 800, style: { fontSize: '13px' } });
  };

  const addRecentToCart = (itemId) => {
    const full = menuItems.find((i) => i.id === itemId);
    if (full) addToCart(full);
    else toast.error('Item is no longer on the menu');
  };

  const clearRecentMenuItems = () => {
    setRecentMenuItems([]);
    const tid = user?.tenant_id || Cookies.get('tenant_id') || 'default';
    try {
      localStorage.removeItem(`tkawa_pos_recent_v1_${tid}`);
    } catch {
      /* ignore */
    }
  };

  const removeFromCart = (cartItemId) => setCart((prev) => prev.filter((item) => item.id !== cartItemId));

  const updateQuantity = (cartItemId, newQty) => {
    if (newQty <= 0) {
      removeFromCart(cartItemId);
      return;
    }
    setCart((prev) => prev.map((item) => (item.id === cartItemId ? { ...item, quantity: newQty } : item)));
  };

  const updateCartItemCourse = (cartItemId, courseId) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.id === cartItemId) {
          const course = courses.find((c) => c.id === parseInt(courseId, 10));
          return { ...item, course_id: courseId ? parseInt(courseId, 10) : null, course_name: course?.name || null };
        }
        return item;
      })
    );
  };

  const updateSpecialInstructions = (cartItemId, instructions) => {
    setCart((prev) => prev.map((item) => (item.id === cartItemId ? { ...item, special_instructions: instructions } : item)));
  };

  const toggleModifier = (cartItemId, modifierId) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== cartItemId) return item;
        const mods = item.modifiers || [];
        const has = mods.includes(modifierId);
        return {
          ...item,
          modifiers: has ? mods.filter((id) => id !== modifierId) : [...mods, modifierId],
        };
      })
    );
  };

  const calculateItemTotal = (item) => {
    const qty = item.quantity || 1;
    let total = (Number(item.price) || 0) * qty;
    const lineMods = item.modifiers || [];
    const selMods = modifiers.filter((m) => lineMods.includes(m.id));
    total += selMods.reduce((sum, m) => sum + (Number(m.price_adjustment) || 0), 0) * qty;
    return total;
  };

  const calculateCartTotal = () => cart.reduce((sum, item) => sum + calculateItemTotal(item), 0);

  // Running order total (items already sent)
  const runningOrderTotal = runningOrder?.order?.total_amount || 0;
  const grandTotal = runningOrderTotal + calculateCartTotal();

  // ---- Customer Display broadcast ----
  // Whenever the cart or running order changes, push updates to the customer display tab.
  useEffect(() => {
    try {
      const channel = new BroadcastChannel('pos_customer_display');
      const allItems = [
        ...cart.map(item => {
          const selMods = modifiers.filter(m => (item.modifiers || []).includes(m.id));
          return {
            quantity: item.quantity,
            name: item.menu_item_name,
            price: item.price + selMods.reduce((s, m) => s + (Number(m.price_adjustment) || 0), 0),
            modifiers: selMods.map(m => m.name),
          };
        }),
        ...(runningOrder?.items?.filter(i => !i.voided_at) || []).map(item => ({
          quantity: item.quantity,
          name: item.menu_item_name,
          price: item.unit_price ?? item.price ?? 0,
          modifiers: item.modifiers_detail ? item.modifiers_detail.map(m => m.name) : [],
        })),
      ];
      channel.postMessage({
        type: 'order_update',
        data: { items: allItems, total: grandTotal },
      });
      channel.close();
    } catch (_) {}
  }, [cart, runningOrder, grandTotal, modifiers]);

  // ---- Hold/Recall (persisted to DB) ----
  const loadHeldOrders = async () => {
    try {
      const res = await heldOrdersAPI.getAll();
      const orders = (res.data || []).map(ho => ({
        ...ho,
        items: typeof ho.items === 'string' ? JSON.parse(ho.items) : ho.items,
        customerInfo: typeof ho.customer_info === 'string' ? JSON.parse(ho.customer_info) : (ho.customer_info || { name: '', phone: '', id: null }),
      }));
      setHeldOrders(orders);
    } catch (e) { console.error('Error loading held orders:', e); }
  };

  // Load held orders on mount
  useEffect(() => { loadHeldOrders(); }, []);

  const holdOrder = async () => {
    if (cart.length === 0) { toast.error('Cart is empty'); return; }
    try {
      const payload = {
        items: JSON.stringify(cart),
        customer_info: JSON.stringify(customerInfo),
        order_type: orderType,
        table_id: selectedTableId || null,
        covers: covers || null,
      };
      const res = await heldOrdersAPI.save(payload);
      const newHeld = {
        id: res.data.id,
        items: cart,
        customerInfo: { ...customerInfo },
        selectedCustomer, customerDetails, orderType, selectedTableId, covers,
        time: new Date().toLocaleTimeString(),
      };
      setHeldOrders(prev => [...prev, newHeld]);
      setCart([]);
      clearCustomer();
      toast.success('Order held');
    } catch (e) {
      console.error('Error holding order:', e);
      toast.error('Failed to hold order');
    }
  };

  const recallOrder = async (heldOrder) => {
    setCart(heldOrder.items);
    setCustomerInfo(heldOrder.customerInfo || { name: '', phone: '', id: null });
    setSelectedCustomer(heldOrder.selectedCustomer || null);
    setCustomerDetails(heldOrder.customerDetails || null);
    setOrderType(heldOrder.orderType || heldOrder.order_type || 'takeaway');
    setSelectedTableId(heldOrder.selectedTableId || heldOrder.table_id || null);
    setCovers(heldOrder.covers || 2);
    setHeldOrders(heldOrders.filter(o => o.id !== heldOrder.id));
    setShowHeldOrders(false);
    // Delete from DB
    try { await heldOrdersAPI.delete(heldOrder.id); } catch (e) {}
    toast.success('Order recalled');
  };

  // ---- Table picker actions ----
  const handleTableSelect = async (table) => {
    setShowTablePicker(false);
    setSelectedTableId(table.id);
    setSelectedTableNumber(table.table_number);
    setOrderType('dine_in');

    if (table.status === 'occupied') {
      // Load existing running order
      await loadTableOrder(table.id);
    } else {
      // Open the table
      const coversInput = prompt('Number of covers (guests):', '2');
      if (coversInput === null) return;
      const numCovers = parseInt(coversInput) || 2;
      setCovers(numCovers);
      try {
        await tablesAPI.open(table.id, numCovers);
        toast.success(`Table ${table.table_number} opened`);
        setRunningOrder(null);
        setIsRunningOrderMode(false);
      } catch (e) {
        toast.error(e.response?.data?.error || 'Error opening table');
      }
    }
  };

  // ---- Send to Kitchen (dine-in append) ----
  const handleSendToKitchen = async () => {
    if (cart.length === 0) { toast.error('No new items to send'); return; }

    if (isRunningOrderMode && runningOrder?.order?.id) {
      // APPEND to existing order
      try {
        const newItems = cart.map(item => ({
          menu_item_id: item.menu_item_id,
          quantity: item.quantity,
          modifiers: item.modifiers,
          course_id: item.course_id || null,
          special_instructions: item.special_instructions || null
        }));
        await ordersAPI.addItems(runningOrder.order.id, newItems);
        setCart([]);
        toast.success('Items sent to kitchen!');
        // Reload the running order
        await loadTableOrder(selectedTableId);
      } catch (error) {
        const msg = error.response?.data?.error || error.message;
        toast.error('Error: ' + msg);
      }
    } else {
      // CREATE new order for this table
      if (orderType === 'dine_in' && !selectedTableId) {
        toast.error('Please select a table');
        return;
      }
      try {
        const orderData = {
          items: cart.map(item => ({
            menu_item_id: item.menu_item_id,
            quantity: item.quantity,
            modifiers: item.modifiers,
            course_id: item.course_id || null,
            special_instructions: item.special_instructions || null
          })),
          customer_name: customerInfo.name || null,
          customer_phone: customerInfo.phone || null,
          customer_id: customerInfo.id || null,
          order_type: orderType,
          table_id: orderType === 'dine_in' ? selectedTableId : null,
          covers: orderType === 'dine_in' ? covers : null,
          discount_id: appliedDiscount?.id || null,
          discount_amount: appliedDiscount?.amount || null,
          discount_type: appliedDiscount?.type || null,
          discount_reason: appliedDiscount?.reason || null,
        };
        const res = await ordersAPI.create(orderData);
        setCart([]);
        toast.success('Order sent to kitchen!');
        // Reload to show running order
        if (orderType === 'dine_in' && selectedTableId) {
          await loadTableOrder(selectedTableId);
        }
        setCurrentOrder({ id: res.data.id, order_number: res.data.order_number, total_amount: calculateCartTotal() });
      } catch (error) {
        const errorMsg = error.response?.data?.error || error.message;
        if (error.response?.data?.details) {
          toast.error(`Insufficient stock: ${error.response.data.details.map(d => d.ingredients?.map(i => i.ingredient).join(', ')).join('; ')}`);
        } else {
          toast.error('Error: ' + errorMsg);
        }
      }
    }
  };

  // ---- Checkout (takeaway/delivery - direct to payment) ----
  const handleCheckout = async () => {
    if (cart.length === 0 && !isRunningOrderMode) { toast.error('Cart is empty'); return; }

    if (orderType === 'dine_in') {
      // For dine-in, "Close & Pay" - go to payment for the running order
      if (isRunningOrderMode && runningOrder?.order) {
        // If there are new items in cart, send them first
        if (cart.length > 0) {
          await handleSendToKitchen();
        }
        setCurrentOrder({
          id: runningOrder.order.id,
          order_number: runningOrder.order.order_number,
          total_amount: grandTotal
        });
        setShowPayment(true);
      } else {
        toast.error('No active order to close');
      }
      return;
    }

    // Takeaway / Delivery - create order and go to payment
    try {
      const orderData = {
        items: cart.map(item => ({
          menu_item_id: item.menu_item_id,
          quantity: item.quantity,
          modifiers: item.modifiers,
          course_id: item.course_id || null,
          special_instructions: item.special_instructions || null
        })),
        customer_name: customerInfo.name || null,
        customer_phone: customerInfo.phone || null,
        customer_id: customerInfo.id || null,
        order_type: orderType,
        table_id: null,
        covers: null,
        discount_id: appliedDiscount?.id || null,
        discount_amount: appliedDiscount?.amount || null,
        discount_type: appliedDiscount?.type || null,
        discount_reason: appliedDiscount?.reason || null,
      };
      const res = await ordersAPI.create(orderData);
      setCurrentOrder({ id: res.data.id, order_number: res.data.order_number, total_amount: calculateCartTotal() });
      setShowPayment(true);
    } catch (error) {
      const errorMsg = error.response?.data?.error || error.message;
      toast.error('Error: ' + errorMsg);
    }
  };

  // ---- Void item from running order ----
  const handleVoidItem = async (itemId) => {
    if (!runningOrder?.order?.id) return;
    const reason = prompt('Reason for voiding this item:');
    if (reason === null) return;
    try {
      await ordersAPI.voidItem(runningOrder.order.id, itemId, reason);
      toast.success('Item voided');
      await loadTableOrder(selectedTableId);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Error voiding item');
    }
  };

  // ---- Cancel entire order ----
  const handleCancelOrder = async () => {
    if (!runningOrder?.order?.id) return;
    const reason = prompt('Reason for cancelling this order:');
    if (reason === null) return;
    if (!window.confirm('Cancel this entire order? Stock will be restored.')) return;
    try {
      await ordersAPI.cancelOrder(runningOrder.order.id, reason);
      toast.success('Order cancelled');
      setRunningOrder(null);
      setIsRunningOrderMode(false);
      setCart([]);
      clearCustomer();
      setSelectedTableId(null);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Error cancelling order');
    }
  };

  // ---- Fire course ----
  const handleFireCourse = async (courseId, courseName) => {
    const orderId = runningOrder?.order?.id;
    if (!orderId) return;
    const callType = courseName ? `${courseName.toLowerCase()}_away` : 'custom';
    try {
      await coursesAPI.fireCourse(orderId, courseId, callType);
      toast.success(`🔥 ${courseName || 'Course'} fired!`);
      await loadTableOrder(selectedTableId);
    } catch (e) {
      toast.error('Error firing course');
    }
  };

  const handlePaymentSuccess = () => {
    setCart([]);
    clearCustomer();
    setShowPayment(false);
    setCurrentOrder(null);
    setOrderCourses(null);
    setShowCoursePanel(false);
    setSelectedTableId(null);
    setSelectedTableNumber(null);
    setCovers(2);
    setRunningOrder(null);
    setIsRunningOrderMode(false);
    setActiveOrderCount(prev => prev + 1);
    toast.success('Order completed!');
    loadData();
    // Clear the customer display
    try {
      const ch = new BroadcastChannel('pos_customer_display');
      ch.postMessage({ type: 'clear' });
      ch.close();
    } catch (_) {}
  };

  // ---- Keyboard shortcuts ----
  const handleCheckoutRef = useRef(handleCheckout);
  handleCheckoutRef.current = handleCheckout;
  const holdOrderRef = useRef(holdOrder);
  holdOrderRef.current = holdOrder;
  const handleSendRef = useRef(handleSendToKitchen);
  handleSendRef.current = handleSendToKitchen;

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) && !showPayment) {
        const tag = e.target.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          e.preventDefault();
          menuSearchRef.current?.focus();
          return;
        }
      }
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
      if (e.key === 'Escape') {
        if (showPayment) { setShowPayment(false); return; }
        if (showTablePicker) { setShowTablePicker(false); return; }
        if (showHeldOrders) { setShowHeldOrders(false); return; }
        if (menuSearch) { setMenuSearch(''); return; }
        if (modifierDrawerItem) { setModifierDrawerItem(null); return; }
      }
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && cart.length > 0 && !showPayment) {
        e.preventDefault();
        if (orderType === 'dine_in') handleSendRef.current();
        else handleCheckoutRef.current();
      }
      if (e.key.toLowerCase() === 'h' && !showPayment) holdOrderRef.current();
      if (e.key.toLowerCase() === 'r' && !showPayment && heldOrders.length > 0) setShowHeldOrders(true);
      if (e.key.toLowerCase() === 't' && !showPayment) setShowTablePicker(true);
      if (e.key >= 'F1' && e.key <= 'F8') {
        e.preventDefault();
        const idx = parseInt(e.key.replace('F', '')) - 1;
        const allCats = [{ id: 'all' }, { id: 'featured' }, ...categoryOptions];
        if (allCats[idx]) setSelectedCategory(allCats[idx].id);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showPayment, showTablePicker, showHeldOrders, menuSearch, cart, heldOrders, modifierDrawerItem, categoryOptions, orderType]);

  // ---- Order types config ----
  const orderTypes = [
    { id: 'dine_in', label: 'Dine In', icon: UtensilsCrossed, color: 'blue' },
    { id: 'takeaway', label: 'Takeaway', icon: Coffee, color: 'green' },
    { id: 'delivery', label: 'Delivery', icon: Truck, color: 'orange' },
  ];

  const hasAllergenWarning = (item) => (item.tags || []).some(t => t.type === 'allergen');

  if (loading) return (
    <div className="h-screen flex items-center justify-center bg-gray-100"><Spinner size="xl" /></div>
  );

  const cartTotal = calculateCartTotal();
  const runningItems = runningOrder?.items?.filter(i => !i.voided_at) || [];
  const voidedItems = runningOrder?.items?.filter(i => i.voided_at) || [];
  const runningCourses = runningOrder?.courses || [];

  // ==========================================================
  // RENDER
  // ==========================================================
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-gray-100" style={{ marginLeft: 0 }}>
      {/* STATUS BAR */}
      <POSStatusBar
        user={user} clock={clock} activeOrderCount={activeOrderCount}
        heldCount={heldOrders.length}
        onNav={(path) => navigate(path)}
        onLock={() => navigate('/login')}
      />

      {/* MAIN CONTENT — min-h-0 lets the order panel scroll area get a real height (flexbox) */}
      <div className="flex-1 flex overflow-hidden min-h-0">

        {/* MENU GRID */}
        <div className="flex-1 flex flex-col overflow-hidden bg-white min-h-0 min-w-0">
          {/* Search bar */}
          <div className="px-3 pt-3 pb-2 border-b border-gray-200 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                ref={menuSearchRef}
                type="text"
                placeholder="Search menu… (/ or Ctrl+K)"
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                className="w-full pl-10 pr-10 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
              />
              {menuSearch && (
                <button onClick={() => setMenuSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 hover:bg-gray-200 rounded">
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              )}
            </div>
            <button onClick={openPOSScanner}
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-medium bg-gray-50 border border-gray-200 text-gray-600 hover:bg-gray-100 transition-all"
              title="Scan barcode to add item">
              <ScanLine className="w-4 h-4" /> Scan
            </button>
            {courses.length > 0 && (
              <button onClick={() => setCourseMode(!courseMode)}
                className={`flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all
                  ${courseMode ? 'bg-primary-600 text-white' : 'bg-gray-50 border border-gray-200 text-gray-600 hover:bg-gray-100'}`}>
                <Layers className="w-4 h-4" /> Courses
              </button>
            )}
          </div>

          {/* Horizontal category tabs */}
          <HorizontalCategoryBar categories={categoryOptions} selectedCategory={selectedCategory} onSelect={setSelectedCategory} />

          <RecentItemsBar recent={recentMenuItems} onPick={addRecentToCart} onClear={clearRecentMenuItems} />

          {/* Menu items grid */}
          <div ref={menuGridRef} className="flex-1 overflow-y-auto p-4">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {searchedItems.map(item => {
                const inCart = cart.filter(ci => ci.menu_item_id === item.id);
                const cartQty = inCart.reduce((sum, ci) => sum + ci.quantity, 0);
                const isOutOfStock = item.is_available === 0;
                const allergenWarn = hasAllergenWarning(item);
                const catColor = item.category_color || '#6366f1';
                return (
                  <button key={item.id} onClick={() => !isOutOfStock && addToCart(item)} disabled={isOutOfStock}
                    className={`relative text-left rounded-2xl overflow-hidden transition-all active:scale-[0.97]
                      ${isOutOfStock ? 'opacity-40 cursor-not-allowed bg-gray-100'
                        : cartQty > 0 ? 'bg-white ring-2 ring-primary-500 shadow-lg'
                        : 'bg-white border border-gray-200 hover:shadow-md hover:border-gray-300 shadow-sm'}`}>
                    {/* Color accent bar */}
                    <div className="h-1.5 w-full" style={{ background: catColor }} />
                    {/* Cart qty badge */}
                    {cartQty > 0 && (
                      <div className="absolute top-3 right-3 bg-primary-600 text-white text-xs font-black w-6 h-6 rounded-full flex items-center justify-center z-10 shadow">{cartQty}</div>
                    )}
                    {allergenWarn && (
                      <div className="absolute top-3 left-3 z-10"><AlertTriangle className="w-4 h-4 text-amber-500" /></div>
                    )}
                    {isOutOfStock && (
                      <div className="absolute inset-0 bg-white/70 flex items-center justify-center z-10">
                        <span className="bg-red-600 text-white text-xs font-bold px-3 py-1 rounded-full -rotate-6 shadow">SOLD OUT</span>
                      </div>
                    )}
                    <div className="p-4">
                      <h3 className="font-bold text-gray-900 text-sm leading-snug mb-2 line-clamp-2 pr-6">{item.name}</h3>
                      {item.tags && item.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 mb-2">
                          {item.tags.slice(0, 3).map(t => (
                            <span key={t.id} className="text-[10px] px-1.5 py-0.5 rounded-full font-medium" style={{ backgroundColor: (t.color || '#6366f1') + '18', color: t.color || '#6366f1' }}>
                              {t.icon ? `${t.icon} ${t.name}` : t.name}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="flex items-end justify-between mt-auto pt-1">
                        <span className="text-xl font-black text-gray-900">${parseFloat(item.price).toFixed(2)}</span>
                        <div className="flex items-center gap-1.5 text-gray-400">
                          {item.preparation_time && (
                            <span className="text-xs flex items-center gap-0.5"><Clock className="w-3 h-3" />{item.preparation_time}m</span>
                          )}
                          {item.spice_level > 0 && <span className="text-sm">{'🌶️'.repeat(Math.min(item.spice_level, 3))}</span>}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            {searchedItems.length === 0 && (
              <div className="flex flex-col items-center justify-center py-20 text-gray-400">
                <Search className="w-12 h-12 mb-3" /><p className="text-sm">No items found</p>
              </div>
            )}
          </div>
        </div>

        {/* ===== ORDER PANEL ===== */}
        <div className="w-[380px] flex-shrink-0 border-l border-gray-200 bg-gray-50 flex flex-col min-h-0 min-w-0">
          {showPayment && currentOrder ? (
            <InlinePayment order={currentOrder} cartTotal={grandTotal}
              onClose={() => setShowPayment(false)} onSuccess={handlePaymentSuccess} />
          ) : (
            <>
              {/* Order type pills */}
              <div className="px-3 pt-3 pb-2 border-b border-gray-200 bg-white flex-shrink-0">
                <div className="flex gap-1.5 bg-gray-100 rounded-xl p-1">
                {orderTypes.map(type => {
                  const Icon = type.icon;
                  const isActive = orderType === type.id;
                  const activeColors = {
                    blue: 'bg-blue-600 text-white shadow-sm',
                    green: 'bg-green-600 text-white shadow-sm',
                    orange: 'bg-orange-500 text-white shadow-sm',
                  };
                  return (
                    <button key={type.id} onClick={() => { setOrderType(type.id); if (type.id === 'dine_in' && !selectedTableId) setShowTablePicker(true); }}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold transition-all ${isActive ? activeColors[type.color] : 'text-gray-500 hover:text-gray-700'}`}>
                      <Icon className="w-3.5 h-3.5" />{type.label}
                    </button>
                  );
                })}
                </div>
              </div>

              {/* Dine-in header strip with table info + timer */}
              {orderType === 'dine_in' && (
                <div className="px-3 py-2 border-b border-gray-200 bg-white flex items-center gap-2 flex-shrink-0">
                  {selectedTableId ? (
                    <>
                      <button onClick={() => setShowTablePicker(true)}
                        className="flex items-center gap-1.5 bg-blue-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-blue-700 transition-colors">
                        <Utensils className="w-3.5 h-3.5" />
                        T{selectedTableNumber || selectedTableId}
                      </button>
                      <div className="flex items-center gap-1 border border-blue-300 rounded-lg px-2 py-1 bg-white">
                        <Users className="w-3 h-3 text-blue-500" />
                        <input type="number" value={covers} onChange={e => setCovers(parseInt(e.target.value) || 1)}
                          className="w-8 text-xs text-center border-0 p-0 focus:ring-0" min="1" />
                      </div>
                      {seatedElapsed && (
                        <div className="flex items-center gap-1 text-xs text-blue-700 font-medium ml-auto">
                          <Timer className="w-3.5 h-3.5" />
                          {seatedElapsed}
                        </div>
                      )}
                    </>
                  ) : (
                    <button onClick={() => setShowTablePicker(true)}
                      className="flex items-center gap-1.5 text-xs text-blue-600 font-medium hover:text-blue-800 border border-dashed border-blue-400 rounded-lg px-3 py-2 w-full justify-center">
                      <Grid3X3 className="w-4 h-4" /> Select Table
                    </button>
                  )}
                </div>
              )}

              {/* Context strip for other order types */}
              {orderType !== 'dine_in' && (
                <div className="px-3 py-2 border-b border-gray-200 bg-white flex items-center gap-2 flex-shrink-0 flex-wrap">
                  {orderType === 'delivery' && (
                    <div className="flex items-center gap-1.5 flex-1">
                      <MapPin className="w-3.5 h-3.5 text-orange-500 flex-shrink-0" />
                      <input type="text" placeholder="Delivery address..." className="flex-1 text-xs px-2 py-1.5 border border-gray-300 rounded-lg" />
                    </div>
                  )}
                  {selectedCustomer ? (
                    <div className="flex items-center gap-1.5 bg-blue-50 border border-blue-200 rounded-lg px-2 py-1">
                      <div className="w-5 h-5 rounded-full bg-primary-600 flex items-center justify-center text-white text-[9px] font-bold">
                        {selectedCustomer.name.charAt(0)}
                      </div>
                      <span className="text-xs font-medium truncate max-w-[80px]">{selectedCustomer.name}</span>
                      <button onClick={clearCustomer} className="ml-0.5 p-0.5 hover:bg-blue-100 rounded"><X className="w-3 h-3 text-blue-500" /></button>
                    </div>
                  ) : (
                    <button onClick={() => setShowCustomerPanel(!showCustomerPanel)}
                      className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 px-2 py-1.5 border border-dashed border-gray-300 rounded-lg hover:border-gray-400 transition-colors">
                      <User className="w-3 h-3" /> Customer
                    </button>
                  )}
                </div>
              )}

              {/* Customer search dropdown */}
              {showCustomerPanel && !selectedCustomer && (
                <div className="px-3 py-2 border-b border-gray-200 bg-white">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                    <input type="text" placeholder="Search by name or phone..." value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)} autoFocus
                      className="w-full pl-8 pr-3 py-2 border border-gray-300 rounded-lg text-xs" />
                  </div>
                  {customerSearchResults.length > 0 && (
                    <div className="mt-1 border border-gray-200 rounded-lg bg-white max-h-32 overflow-y-auto">
                      {customerSearchResults.map(c => (
                        <button key={c.id} onClick={() => selectCustomer(c)}
                          className="w-full px-3 py-2 text-left hover:bg-gray-50 text-xs border-b last:border-0">
                          <div className="font-semibold">{c.name}</div>
                          {c.phone && <div className="text-gray-500">{c.phone}</div>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ===== RUNNING ORDER ITEMS (already sent) ===== */}
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-gray-50">
                {isRunningOrderMode && runningItems.length > 0 && (
                  <div>
                    <div className="px-3 py-2 flex items-center justify-between">
                      <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Sent to Kitchen</span>
                      <span className="text-[10px] text-gray-400 bg-gray-200 px-2 py-0.5 rounded-full">{runningItems.length} items</span>
                    </div>
                    <div className="px-3 space-y-1.5 pb-2">
                      {runningItems.map(item => (
                        <div key={item.id} className="bg-white rounded-xl px-3 py-2 flex items-center gap-2 shadow-sm opacity-70"
                          style={item.category_color ? { borderLeft: `3px solid ${item.category_color}` } : {}}>
                          <span className="text-xs text-gray-400 font-mono w-5 text-center">{item.quantity}x</span>
                          <div className="flex-1 min-w-0">
                            <div className="text-xs text-gray-700">{item.menu_item_name}</div>
                            {item.modifiers_detail && item.modifiers_detail.length > 0 && (
                              <div className="text-[9px] text-gray-400">{item.modifiers_detail.map(m => m.name).join(', ')}</div>
                            )}
                            {item.special_instructions && (
                              <div className="text-[9px] text-amber-600 flex items-center gap-0.5">
                                <MessageSquare className="w-2 h-2" /> {item.special_instructions}
                              </div>
                            )}
                          </div>
                          <span className="text-xs font-medium text-gray-500">${(item.price * item.quantity).toFixed(2)}</span>
                          {hasPermission('pos.void_order') && (
                            <button onClick={() => handleVoidItem(item.id)}
                              className="p-1 hover:bg-red-100 rounded text-red-400 hover:text-red-600 transition-colors" title="Void item">
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    {/* Voided items */}
                    {voidedItems.length > 0 && (
                      <div className="px-3 py-1 border-t border-gray-200">
                        <span className="text-[9px] text-red-400 font-medium">Voided:</span>
                        {voidedItems.map(item => (
                          <div key={item.id} className="text-[9px] text-red-400 line-through">
                            {item.quantity}x {item.menu_item_name} - {item.void_reason}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Course Fire Panel (inline) */}
                {isRunningOrderMode && runningCourses.length > 0 && (
                  <div className="px-3 py-2 border-b border-gray-200 bg-amber-50/50">
                    <div className="flex items-center gap-1.5 mb-1.5">
                      <Flame className="w-3.5 h-3.5 text-amber-600" />
                      <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider">Course Control</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {runningCourses.map(oc => {
                        const statusColors = {
                          waiting: 'bg-gray-100 border-gray-300 text-gray-700',
                          fired: 'bg-orange-100 border-orange-400 text-orange-700',
                          preparing: 'bg-blue-100 border-blue-400 text-blue-700',
                          ready: 'bg-green-100 border-green-400 text-green-700',
                          served: 'bg-gray-200 border-gray-400 text-gray-500',
                        };
                        return (
                          <div key={oc.course_id} className={`border rounded-lg px-2 py-1.5 text-xs ${statusColors[oc.status] || statusColors.waiting}`}>
                            <div className="font-semibold flex items-center gap-1">
                              {oc.course_name}
                              {oc.fired_at && <span className="text-[9px] font-normal opacity-70">{formatElapsed(oc.fired_at)}</span>}
                            </div>
                            <div className="flex items-center gap-1 mt-0.5">
                              <span className="text-[9px] uppercase font-medium">{oc.status}</span>
                              {oc.status === 'waiting' && (
                                <button onClick={() => handleFireCourse(oc.course_id, oc.course_name)}
                                  className="ml-1 px-1.5 py-0.5 bg-orange-500 text-white rounded text-[9px] font-bold hover:bg-orange-600 transition-colors flex items-center gap-0.5">
                                  <Flame className="w-2.5 h-2.5" /> Fire
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Separator between running and new items */}
                {isRunningOrderMode && cart.length > 0 && (
                  <div className="px-3 py-2 flex items-center gap-1.5">
                    <Plus className="w-3 h-3 text-green-600" />
                    <span className="text-[11px] font-bold text-green-700 uppercase tracking-wider">New Items</span>
                  </div>
                )}

                {/* ===== NEW CART ITEMS ===== */}
                {cart.length === 0 && !isRunningOrderMode ? (
                  <div className="flex flex-col items-center justify-center h-full text-gray-400 px-6 text-center">
                    <ShoppingCart className="w-14 h-14 mb-3 text-gray-200" />
                    <p className="text-sm font-semibold text-gray-500">Order is empty</p>
                    <p className="text-xs mt-1 text-gray-400">Tap items on the left to add them</p>
                  </div>
                ) : cart.length === 0 && isRunningOrderMode ? (
                  <div className="flex flex-col items-center justify-center py-8 px-4 text-center text-gray-400">
                    <p className="text-xs">Tap menu items to add more to this order</p>
                  </div>
                ) : (
                  <div className="p-3 space-y-2">
                    {cart.map((item) => {
                      const modIds = item.modifiers || [];
                      const selMods = modifiers.filter((m) => modIds.includes(m.id));
                      const isExpanded = expandedCartItem === item.id;
                      return (
                        <div key={item.id} className={`bg-white rounded-xl shadow-sm transition-all overflow-hidden ${isExpanded ? 'ring-2 ring-primary-200' : ''}`}
                          style={item.category_color ? { borderLeft: `3px solid ${item.category_color}` } : {}}>
                          <div className="flex items-center gap-2 px-3 py-2.5">
                            <div className="flex items-center bg-gray-100 rounded-lg flex-shrink-0">
                              <button onClick={(e) => { e.stopPropagation(); updateQuantity(item.id, item.quantity - 1); }}
                                className="w-7 h-8 flex items-center justify-center hover:bg-gray-200 rounded-l-lg"><Minus className="w-3 h-3" /></button>
                              <span className="w-6 text-center text-sm font-black">{item.quantity}</span>
                              <button onClick={(e) => { e.stopPropagation(); updateQuantity(item.id, item.quantity + 1); }}
                                className="w-7 h-8 flex items-center justify-center hover:bg-gray-200 rounded-r-lg"><Plus className="w-3 h-3" /></button>
                            </div>
                            <div className="flex-1 min-w-0 cursor-pointer" onClick={() => setExpandedCartItem(isExpanded ? null : item.id)}>
                              <div className="font-semibold text-sm text-gray-900 truncate">{item.menu_item_name}</div>
                              {selMods.length > 0 && <div className="text-[10px] text-gray-400 truncate mt-0.5">{selMods.map(m => m.name).join(' · ')}</div>}
                              {item.special_instructions && (
                                <div className="text-[10px] text-amber-600 truncate flex items-center gap-0.5 mt-0.5">
                                  <MessageSquare className="w-2.5 h-2.5" /> {item.special_instructions}
                                </div>
                              )}
                              {item.course_name && (
                                <div className="text-[10px] text-primary-500 flex items-center gap-0.5 mt-0.5">
                                  <Layers className="w-2.5 h-2.5" /> {item.course_name}
                                </div>
                              )}
                            </div>
                            <div className="text-right flex-shrink-0 flex flex-col items-end gap-1">
                              <span className="font-black text-sm text-gray-900">${calculateItemTotal(item).toFixed(2)}</span>
                              <button onClick={() => removeFromCart(item.id)}
                                className="p-1 hover:bg-red-50 rounded-lg text-red-300 hover:text-red-500 transition-colors"><X className="w-3 h-3" /></button>
                            </div>
                          </div>
                          {isExpanded && (
                            <div className="px-3 pb-3 pt-1 border-t border-gray-100 space-y-2">
                              {courseMode && courses.length > 0 && (
                                <div className="flex items-center gap-2">
                                  <Layers className="w-3 h-3 text-gray-400" />
                                  <select className="flex-1 text-xs px-2 py-1 border border-gray-300 rounded bg-white"
                                    value={item.course_id || ''} onChange={(e) => updateCartItemCourse(item.id, e.target.value)}>
                                    <option value="">No course</option>
                                    {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                  </select>
                                </div>
                              )}
                              {modifiers.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {modifiers.filter((m) => {
                                    if (item.modifier_group_ids && item.modifier_group_ids.length > 0) {
                                      return m.group_id != null && item.modifier_group_ids.includes(m.group_id);
                                    }
                                    if (m.menu_item_id == null || m.menu_item_id === '') return false;
                                    return String(m.menu_item_id) === String(item.menu_item_id);
                                  }).map((mod) => {
                                    const isSelected = modIds.includes(mod.id);
                                    return (
                                      <button key={mod.id} onClick={() => toggleModifier(item.id, mod.id)}
                                        className={`text-[10px] px-2 py-1 rounded-lg border transition-all
                                          ${isSelected ? 'bg-primary-100 border-primary-400 text-primary-700' : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300'}`}>
                                        {mod.name}{mod.price_adjustment !== 0 && <span className="ml-0.5">{mod.price_adjustment > 0 ? '+' : ''}${mod.price_adjustment.toFixed(2)}</span>}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                              <div className="flex items-center gap-1.5">
                                <MessageSquare className="w-3 h-3 text-gray-400 flex-shrink-0" />
                                <input type="text" value={item.special_instructions}
                                  onChange={(e) => updateSpecialInstructions(item.id, e.target.value)}
                                  placeholder="Special instructions..." className="flex-1 text-xs px-2 py-1 border border-gray-300 rounded bg-white" />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* ===== FOOTER ===== */}
              {(cart.length > 0 || isRunningOrderMode) && (
                <div className="border-t border-gray-200 bg-white flex-shrink-0">
                  {/* Action buttons */}
                  <div className="px-3 pt-2.5 pb-1.5 flex flex-wrap gap-1.5">
                    {!isRunningOrderMode && (
                      <>
                        <button onClick={holdOrder}
                          className="flex items-center gap-1 px-2.5 py-1.5 bg-gray-100 rounded-lg text-[11px] font-medium hover:bg-gray-200 transition-colors">
                          <Pause className="w-3 h-3" /> Hold
                        </button>
                        {heldOrders.length > 0 && (
                          <button onClick={() => setShowHeldOrders(true)}
                            className="flex items-center gap-1 px-2.5 py-1.5 bg-amber-100 text-amber-700 rounded-lg text-[11px] font-medium hover:bg-amber-200 transition-colors">
                            <Play className="w-3 h-3" /> Recall ({heldOrders.length})
                          </button>
                        )}
                      </>
                    )}
                    <button onClick={() => { setSplitCount(covers || 2); setShowSplitModal(true); }}
                      className="flex items-center gap-1 px-2.5 py-1.5 bg-gray-100 rounded-lg text-[11px] font-medium hover:bg-gray-200 transition-colors">
                      <Split className="w-3 h-3" /> Split
                    </button>
                    {hasPermission('pos.apply_discount') && (
                      <button onClick={() => setShowDiscountModal(true)}
                        className="flex items-center gap-1 px-2.5 py-1.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] font-medium text-amber-700 hover:bg-amber-100 transition-colors">
                        <Percent className="w-3 h-3" /> Discount {appliedDiscount && <span className="text-[9px]">(-${parseFloat(appliedDiscount.amount || 0).toFixed(2)})</span>}
                      </button>
                    )}
                    {hasPermission('pos.void_order') && isRunningOrderMode && (
                      <button onClick={handleCancelOrder}
                        className="flex items-center gap-1 px-2.5 py-1.5 bg-red-50 border border-red-200 rounded-lg text-[11px] font-medium text-red-700 hover:bg-red-100 transition-colors">
                        <Ban className="w-3 h-3" /> Cancel Order
                      </button>
                    )}
                    {hasPermission('pos.void_order') && !isRunningOrderMode && cart.length > 0 && (
                      <button onClick={() => { if (window.confirm('Clear the cart?')) { setCart([]); clearCustomer(); toast.success('Cart cleared'); } }}
                        className="flex items-center gap-1 px-2.5 py-1.5 bg-red-50 border border-red-200 rounded-lg text-[11px] font-medium text-red-700 hover:bg-red-100 transition-colors">
                        <Ban className="w-3 h-3" /> Void
                      </button>
                    )}
                  </div>

                  {/* Totals */}
                  <div className="px-3 pb-3">
                    {isRunningOrderMode && runningOrder?.order && (
                      <>
                        {runningOrder.order.subtotal && (
                          <div className="flex justify-between text-xs text-gray-500 mb-0.5">
                            <span>Subtotal:</span>
                            <span>${parseFloat(runningOrder.order.subtotal || 0).toFixed(2)}</span>
                          </div>
                        )}
                        {runningOrder.order.discount_amount > 0 && (
                          <div className="flex justify-between text-xs text-amber-600 mb-0.5">
                            <span>Discount:</span>
                            <span>-${parseFloat(runningOrder.order.discount_amount || 0).toFixed(2)}</span>
                          </div>
                        )}
                        {runningOrder.order.tax_amount > 0 && (
                          <div className="flex justify-between text-xs text-gray-500 mb-0.5">
                            <span>Tax:</span>
                            <span>${parseFloat(runningOrder.order.tax_amount || 0).toFixed(2)}</span>
                          </div>
                        )}
                        {runningOrder.order.service_charge > 0 && (
                          <div className="flex justify-between text-xs text-gray-500 mb-0.5">
                            <span>Service Charge:</span>
                            <span>${parseFloat(runningOrder.order.service_charge || 0).toFixed(2)}</span>
                          </div>
                        )}
                        {runningOrder.order.tip_amount > 0 && (
                          <div className="flex justify-between text-xs text-gray-500 mb-0.5">
                            <span>Tip:</span>
                            <span>${parseFloat(runningOrder.order.tip_amount || 0).toFixed(2)}</span>
                          </div>
                        )}
                        <div className="flex justify-between text-xs text-gray-500 mb-1 border-t border-gray-200 pt-0.5">
                          <span>Running total:</span>
                          <span>${runningOrderTotal.toFixed(2)}</span>
                        </div>
                      </>
                    )}
                    {cart.length > 0 && isRunningOrderMode && (
                      <div className="flex justify-between text-xs text-green-600 mb-0.5">
                        <span>New items:</span>
                        <span>+${cartTotal.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-center mt-1 pt-2 border-t border-gray-100">
                      <span className="text-xs text-gray-400 font-medium">
                        {(isRunningOrderMode ? runningItems.length : 0) + cart.reduce((s, i) => s + i.quantity, 0)} items
                      </span>
                      <span className="text-2xl font-black text-gray-900">${grandTotal.toFixed(2)}</span>
                    </div>
                  </div>

                  {/* Action buttons */}
                  <div className="px-3 pb-4 space-y-2">
                    {/* Dine-in: Send to Kitchen + Close & Pay */}
                    {orderType === 'dine_in' ? (
                      <div className="flex gap-2">
                        {cart.length > 0 && (
                          <button onClick={handleSendToKitchen}
                            className="flex-1 py-4 bg-orange-500 hover:bg-orange-600 text-white rounded-2xl text-sm font-black transition-all active:scale-[0.98] shadow-lg shadow-orange-500/25 flex items-center justify-center gap-2">
                            <Send className="w-4 h-4" /> Send to Kitchen
                          </button>
                        )}
                        {isRunningOrderMode && (
                          <button onClick={handleCheckout}
                            className={`${cart.length > 0 ? 'flex-1' : 'w-full'} py-4 bg-green-600 hover:bg-green-700 text-white rounded-2xl text-sm font-black transition-all active:scale-[0.98] shadow-lg shadow-green-600/25 flex items-center justify-center gap-2`}>
                            <Receipt className="w-4 h-4" /> Close & Pay
                          </button>
                        )}
                        {!isRunningOrderMode && cart.length === 0 && (
                          <p className="text-xs text-gray-400 text-center w-full py-2">Add items to start an order</p>
                        )}
                      </div>
                    ) : (
                      /* Takeaway / Delivery: PAY directly */
                      <button onClick={handleCheckout}
                        className="w-full py-4 bg-green-600 hover:bg-green-700 text-white rounded-2xl text-lg font-black transition-all active:scale-[0.98] shadow-lg shadow-green-600/25 flex items-center justify-center gap-2">
                        <DollarSign className="w-5 h-5" /> PAY ${grandTotal.toFixed(2)}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* ===== OVERLAYS ===== */}

      {/* Table Picker */}
      {showTablePicker && (
        <TablePickerOverlay
          tables={tables}
          areas={areas}
          onSelect={handleTableSelect}
          onClose={() => setShowTablePicker(false)}
        />
      )}

      {/* Held Orders */}
      {showHeldOrders && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowHeldOrders(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-bold">Held Orders ({heldOrders.length})</h2>
              <button onClick={() => setShowHeldOrders(false)} className="p-2 hover:bg-gray-100 rounded-xl"><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-2 max-h-[60vh] overflow-y-auto">
              {heldOrders.length === 0 ? (
                <p className="text-center text-gray-400 py-8 text-sm">No held orders</p>
              ) : heldOrders.map(ho => (
                <button key={ho.id} onClick={() => recallOrder(ho)}
                  className="w-full border-2 border-gray-200 rounded-xl p-3 hover:border-primary-400 hover:bg-primary-50 transition-all text-left">
                  <div className="flex justify-between items-center mb-1">
                    <span className="font-semibold text-sm">{ho.customerInfo.name || 'Walk-in'}</span>
                    <span className="text-xs text-gray-400">{ho.time}</span>
                  </div>
                  <div className="text-xs text-gray-500">{ho.items.length} items · ${ho.items.reduce((s, i) => s + i.price * i.quantity, 0).toFixed(2)}</div>
                  <Badge size="sm" variant={ho.orderType === 'dine_in' ? 'info' : ho.orderType === 'delivery' ? 'warning' : 'success'}>
                    {ho.orderType.replace('_', ' ')}
                  </Badge>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Split Bill */}
      {showSplitModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => {
          setShowSplitModal(false);
          setSplitAssignments({});
        }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-6 border-b border-gray-200 flex-shrink-0">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold">Split Bill</h2>
                <button onClick={() => {
                  setShowSplitModal(false);
                  setSplitAssignments({});
                }} className="p-2 hover:bg-gray-100 rounded-xl"><X className="w-5 h-5" /></button>
              </div>
              <div className="flex items-center gap-3">
                <label className="text-sm text-gray-600">Number of splits:</label>
                <div className="flex items-center gap-2">
                  <button onClick={() => {
                    const newCount = Math.max(2, splitCount - 1);
                    setSplitCount(newCount);
                    setSplitAssignments(prev => {
                      const updated = {};
                      Object.entries(prev).forEach(([itemId, splitNum]) => {
                        if (splitNum <= newCount) updated[itemId] = splitNum;
                      });
                      return updated;
                    });
                  }} className="w-8 h-8 border-2 rounded-lg hover:bg-gray-100 flex items-center justify-center"><Minus className="w-4 h-4" /></button>
                  <span className="text-xl font-black min-w-[32px] text-center">{splitCount}</span>
                  <button onClick={() => setSplitCount(splitCount + 1)} className="w-8 h-8 border-2 rounded-lg hover:bg-gray-100 flex items-center justify-center"><Plus className="w-4 h-4" /></button>
                </div>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              <div className="space-y-3">
                {(cart.length > 0 ? cart : (runningOrder?.items || [])).map((item, idx) => {
                  const itemId = item.id || `cart-${idx}`;
                  const assignedSplit = splitAssignments[itemId] || null;
                  const itemTotal = (item.price || 0) * (item.quantity || 1);
                  return (
                    <div key={itemId} className="border-2 border-gray-200 rounded-lg p-3">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex-1">
                          <div className="font-medium text-sm">{item.menu_item_name || item.name}</div>
                          <div className="text-xs text-gray-500">Qty: {item.quantity} × ${parseFloat(item.price || 0).toFixed(2)}</div>
                        </div>
                        <div className="font-semibold">${itemTotal.toFixed(2)}</div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {Array.from({ length: splitCount }, (_, i) => i + 1).map(splitNum => (
                          <button key={splitNum} onClick={() => {
                            setSplitAssignments(prev => ({
                              ...prev,
                              [itemId]: prev[itemId] === splitNum ? null : splitNum
                            }));
                          }}
                            className={`px-3 py-1.5 rounded-lg border-2 text-xs font-medium transition-colors ${
                              assignedSplit === splitNum
                                ? 'border-primary-500 bg-primary-50 text-primary-700'
                                : 'border-gray-200 hover:border-gray-300'
                            }`}>
                            Split {splitNum}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="p-6 border-t border-gray-200 bg-gray-50 flex-shrink-0">
              <div className="mb-4">
                {Array.from({ length: splitCount }, (_, i) => i + 1).map(splitNum => {
                  const splitItems = (cart.length > 0 ? cart : (runningOrder?.items || [])).filter((item, idx) => {
                    const itemId = item.id || `cart-${idx}`;
                    return splitAssignments[itemId] === splitNum;
                  });
                  const splitTotal = splitItems.reduce((sum, item) => sum + (item.price || 0) * (item.quantity || 1), 0);
                  return (
                    <div key={splitNum} className="flex justify-between text-sm mb-1">
                      <span className="text-gray-600">Split {splitNum}:</span>
                      <span className="font-semibold">${splitTotal.toFixed(2)}</span>
                    </div>
                  );
                })}
                <div className="flex justify-between text-lg font-bold mt-2 pt-2 border-t border-gray-300">
                  <span>Total:</span>
                  <span>${grandTotal.toFixed(2)}</span>
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => {
                  setShowSplitModal(false);
                  setSplitAssignments({});
                }} className="flex-1 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg font-medium hover:bg-gray-200">Cancel</button>
                <button onClick={async () => {
                  if (isRunningOrderMode && runningOrder?.order?.id) {
                    const splits = Array.from({ length: splitCount }, (_, i) => {
                      const splitNum = i + 1;
                      const splitItems = (runningOrder.items || []).filter((item, idx) => {
                        const itemId = item.id || `item-${idx}`;
                        return splitAssignments[itemId] === splitNum;
                      });
                      return {
                        split_number: splitNum,
                        seat_number: splitNum,
                        items: splitItems.map(item => ({
                          order_item_id: item.id,
                          quantity: item.quantity
                        }))
                      };
                    }).filter(s => s.items.length > 0);

                    try {
                      await ordersAPI.split(runningOrder.order.id, splits);
                      toast.success(`Bill split into ${splits.length} parts`);
                      setShowSplitModal(false);
                      setSplitAssignments({});
                    } catch (error) {
                      toast.error(error.response?.data?.error || 'Failed to split bill');
                    }
                  } else {
                    toast.success(`Bill will be split into ${splitCount} parts at payment`);
                    setShowSplitModal(false);
                    setSplitAssignments({});
                  }
                }} className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg font-medium hover:bg-green-700">Split</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Discount Modal */}
      {showDiscountModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowDiscountModal(false)}>
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b border-gray-200 flex justify-between items-center">
              <h2 className="text-lg font-bold">Apply Discount</h2>
              <button onClick={() => setShowDiscountModal(false)} className="p-2 hover:bg-gray-100 rounded-xl"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-4 space-y-4 max-h-[60vh] overflow-y-auto">
              {/* Preset discounts */}
              {discounts.length > 0 && (
                <div>
                  <label className="text-sm font-medium text-gray-700 mb-2 block">Preset Discounts</label>
                  <div className="grid grid-cols-2 gap-2">
                    {discounts.map(d => (
                      <button key={d.id} onClick={() => {
                        const subtotal = isRunningOrderMode
                          ? (runningOrder?.items || []).reduce((s, i) => s + (i.price || 0) * (i.quantity || 1), 0)
                          : cart.reduce((s, i) => s + (i.price || 0) * (i.quantity || 1), 0);
                        const amt = d.type === 'percentage' ? (subtotal * d.value / 100) : d.value;
                        const cappedAmt = d.max_discount_amount ? Math.min(amt, d.max_discount_amount) : amt;
                        setAppliedDiscount({ id: d.id, type: d.type, value: d.value, amount: cappedAmt.toFixed(2), reason: d.name });
                        setShowDiscountModal(false);
                      }}
                        className={`p-3 border-2 rounded-xl text-left transition-all hover:border-amber-400 hover:bg-amber-50 ${
                          appliedDiscount?.id === d.id ? 'border-amber-500 bg-amber-50' : 'border-gray-200'
                        }`}>
                        <div className="font-semibold text-sm">{d.name}</div>
                        <div className="text-xs text-amber-700 font-medium">
                          {d.type === 'percentage' ? `${d.value}% off` : `$${parseFloat(d.value).toFixed(2)} off`}
                        </div>
                        {d.code && <div className="text-[10px] text-gray-400 mt-0.5">Code: {d.code}</div>}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Custom discount */}
              <div>
                <label className="text-sm font-medium text-gray-700 mb-2 block">Custom Discount</label>
                <div className="flex gap-2 mb-2">
                  <button onClick={() => setCustomDiscount(p => ({ ...p, type: 'percentage' }))}
                    className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                      customDiscount.type === 'percentage' ? 'bg-amber-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}>
                    <Percent className="w-4 h-4 inline mr-1" /> Percentage
                  </button>
                  <button onClick={() => setCustomDiscount(p => ({ ...p, type: 'fixed' }))}
                    className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                      customDiscount.type === 'fixed' ? 'bg-amber-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}>
                    <DollarSign className="w-4 h-4 inline mr-1" /> Fixed Amount
                  </button>
                </div>
                <input type="number" step="0.01" min="0" placeholder={customDiscount.type === 'percentage' ? 'Enter %' : 'Enter $'}
                  value={customDiscount.value} onChange={e => setCustomDiscount(p => ({ ...p, value: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm mb-2" />
                <input type="text" placeholder="Reason (optional)"
                  value={customDiscount.reason} onChange={e => setCustomDiscount(p => ({ ...p, reason: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
              </div>
            </div>
            <div className="p-4 border-t border-gray-200 flex gap-2">
              {appliedDiscount && (
                <button onClick={() => {
                  setAppliedDiscount(null);
                  setCustomDiscount({ type: 'percentage', value: '', reason: '' });
                  setShowDiscountModal(false);
                }} className="flex-1 px-4 py-2 bg-red-100 text-red-700 rounded-lg font-medium hover:bg-red-200">
                  Remove Discount
                </button>
              )}
              <button onClick={() => {
                setShowDiscountModal(false);
                setCustomDiscount({ type: 'percentage', value: '', reason: '' });
              }} className="flex-1 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg font-medium hover:bg-gray-200">
                Cancel
              </button>
              <button onClick={() => {
                if (!customDiscount.value || parseFloat(customDiscount.value) <= 0) {
                  setShowDiscountModal(false);
                  return;
                }
                const subtotal = isRunningOrderMode
                  ? (runningOrder?.items || []).reduce((s, i) => s + (i.price || 0) * (i.quantity || 1), 0)
                  : cart.reduce((s, i) => s + (i.price || 0) * (i.quantity || 1), 0);
                const val = parseFloat(customDiscount.value);
                const amt = customDiscount.type === 'percentage' ? (subtotal * val / 100) : val;
                setAppliedDiscount({ id: null, type: customDiscount.type, value: val, amount: amt.toFixed(2), reason: customDiscount.reason || 'Custom discount' });
                setCustomDiscount({ type: 'percentage', value: '', reason: '' });
                setShowDiscountModal(false);
              }} className="flex-1 px-4 py-2 bg-amber-500 text-white rounded-lg font-medium hover:bg-amber-600">
                Apply Custom
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modifier Drawer */}
      {modifierDrawerItem && (
        <ModifierDrawer
          item={modifierDrawerItem}
          modifiers={modifiers}
          modifierGroups={modifierDrawerGroups}
          selectedMods={cart.find(i => i.id === modifierDrawerItem.id)?.modifiers || []}
          onToggle={(modId) => toggleModifier(modifierDrawerItem.id, modId)}
          notes={cart.find(i => i.id === modifierDrawerItem.id)?.special_instructions || ''}
          onNotes={(notes) => updateSpecialInstructions(modifierDrawerItem.id, notes)}
          onDone={() => { setModifierDrawerItem(null); setModifierDrawerGroups([]); }}
        />
      )}

      {/* Barcode Scanner Overlay */}
      {showScanOverlay && (
        <div className="fixed inset-0 z-[9999] bg-black/60 flex items-center justify-center">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <ScanLine className="w-5 h-5 text-primary-600" /> Scan Barcode
              </h3>
              <button onClick={closePOSScanner} className="p-1 hover:bg-gray-100 rounded-lg">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <div id="pos-scanner-container" className="w-full min-h-[250px] bg-gray-100 rounded-lg overflow-hidden" />
            <div className="text-center">
              <p className="text-xs text-gray-500 mb-2">Or enter barcode manually:</p>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Enter barcode..."
                  autoFocus
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && e.target.value.trim()) {
                      handlePOSBarcodeScan(e.target.value.trim());
                      e.target.value = '';
                    }
                  }}
                />
                <button onClick={(e) => {
                  const input = e.target.closest('.flex').querySelector('input');
                  if (input?.value?.trim()) {
                    handlePOSBarcodeScan(input.value.trim());
                    input.value = '';
                  }
                }} className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700">
                  Lookup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default POSInterface;
