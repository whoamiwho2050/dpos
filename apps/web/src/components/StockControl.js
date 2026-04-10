import React, { useState, useEffect, useRef } from 'react';
import { stockAPI } from '../api';
import socket from '../socket';
import { Plus, Edit, Trash2, Package, AlertTriangle, TrendingUp, History, Download, Filter, DollarSign, BarChart3, Calendar, Clock, ScanLine } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';
import barcodeScanner from '../utils/barcodeScanner';

function StockControl() {
  const [activeTab, setActiveTab] = useState('overview');
  const [stockItems, setStockItems] = useState([]);
  const [lowStockItems, setLowStockItems] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [transactionsLoading, setTransactionsLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [showRestockModal, setShowRestockModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [restockingItem, setRestockingItem] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    unit: 'pieces',
    quantity: 0,
    min_threshold: 10,
    cost_per_unit: 0,
    supplier: ''
  });
  const [restockData, setRestockData] = useState({
    quantity: 0,
    notes: ''
  });
  const [transactionFilters, setTransactionFilters] = useState({
    stockId: '',
    transactionType: '',
    startDate: '',
    endDate: ''
  });
  const [valuation, setValuation] = useState(null);
  const [valuationLoading, setValuationLoading] = useState(false);
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [expiringItems, setExpiringItems] = useState([]);
  const [expiredItems, setExpiredItems] = useState([]);
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [adjustingItem, setAdjustingItem] = useState(null);
  const [adjustData, setAdjustData] = useState({
    quantity: 0,
    reason_code: '',
    notes: ''
  });
  const [reorderSuggestions, setReorderSuggestions] = useState(null);
  const [reorderLoading, setReorderLoading] = useState(false);
  const [showScanModal, setShowScanModal] = useState(false);
  const scannerRef = useRef(null);

  const handleBarcodeScan = async (barcode) => {
    try {
      const res = await stockAPI.lookupByBarcode(barcode);
      if (res.data) {
        toast.success(`Found: ${res.data.name}`);
        setShowScanModal(false);
        // Open the restock modal for the found item
        handleOpenRestockModal(res.data);
      }
    } catch (err) {
      if (err.response?.status === 404) {
        toast.error(`No stock item found for barcode: ${barcode}`);
      } else {
        toast.error('Error looking up barcode');
      }
    }
  };

  const openScanner = () => {
    setShowScanModal(true);
    setTimeout(() => {
      barcodeScanner.start('stock-scanner-container', handleBarcodeScan, (err) => {
        console.error('Scan error:', err);
      });
    }, 300);
  };

  const closeScanner = () => {
    barcodeScanner.stop();
    setShowScanModal(false);
  };

  useEffect(() => {
    loadStock();
    loadCategories();

    socket.on('stock:list-updated', () => {
      loadStock();
    });

    socket.on('stock:created', (item) => {
      setStockItems(prev => [...prev, item]);
    });

    socket.on('stock:updated', (item) => {
      setStockItems(prev => prev.map(i => i.id === item.id ? item : i));
      loadStock();
    });

    socket.on('stock:restocked', (item) => {
      setStockItems(prev => prev.map(i => i.id === item.id ? item : i));
      loadStock();
    });

    socket.on('stock:deleted', ({ id }) => {
      setStockItems(prev => prev.filter(i => i.id !== id));
      loadStock();
    });

    socket.on('stock:low-stock', (item) => {
      toast.error(`Low stock alert: ${item.name}`);
    });

    return () => {
      socket.off('stock:list-updated');
      socket.off('stock:created');
      socket.off('stock:updated');
      socket.off('stock:restocked');
      socket.off('stock:deleted');
      socket.off('stock:low-stock');
    };
  }, []);

  const loadStock = async () => {
    try {
      const params = selectedCategory ? { category: selectedCategory } : {};
      const [allRes, lowRes, expiringRes, expiredRes] = await Promise.all([
        stockAPI.getAll(params),
        stockAPI.getLowStock(),
        stockAPI.getExpiring({ days: 7 }).catch(() => ({ data: [] })),
        stockAPI.getExpired().catch(() => ({ data: [] }))
      ]);
      setStockItems(allRes.data);
      setLowStockItems(lowRes.data);
      setExpiringItems(expiringRes.data || []);
      setExpiredItems(expiredRes.data || []);
      setLoading(false);
    } catch (error) {
      console.error('Error loading stock:', error);
      setLoading(false);
    }
  };

  const loadCategories = async () => {
    try {
      const res = await stockAPI.getCategories();
      setCategories(res.data);
    } catch (error) {
      console.error('Error loading categories:', error);
    }
  };

  const loadTransactions = async () => {
    setTransactionsLoading(true);
    try {
      const params = {};
      if (transactionFilters.stockId) params.stockId = transactionFilters.stockId;
      if (transactionFilters.transactionType) params.transactionType = transactionFilters.transactionType;
      if (transactionFilters.startDate) params.startDate = transactionFilters.startDate;
      if (transactionFilters.endDate) params.endDate = transactionFilters.endDate;
      params.limit = 200;

      const res = await stockAPI.getTransactions(params);
      setTransactions(res.data);
    } catch (error) {
      console.error('Error loading transactions:', error);
      toast.error('Error loading transaction history');
    } finally {
      setTransactionsLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'history') {
      loadTransactions();
    } else if (activeTab === 'valuation') {
      loadValuation();
    } else if (activeTab === 'reorder') {
      loadReorderSuggestions();
    } else if (activeTab === 'overview') {
      loadStock();
    }
  }, [activeTab, transactionFilters, selectedCategory]);

  const loadReorderSuggestions = async () => {
    setReorderLoading(true);
    try {
      const res = await stockAPI.getReorderSuggestions();
      setReorderSuggestions(res.data);
    } catch (error) {
      console.error('Error loading reorder suggestions:', error);
      toast.error('Error loading reorder suggestions');
    } finally {
      setReorderLoading(false);
    }
  };

  const loadValuation = async () => {
    setValuationLoading(true);
    try {
      const res = await stockAPI.getValuation();
      setValuation(res.data);
    } catch (error) {
      console.error('Error loading valuation:', error);
      toast.error('Error loading stock valuation');
    } finally {
      setValuationLoading(false);
    }
  };

  const exportTransactions = () => {
    if (transactions.length === 0) {
      toast.error('No transactions to export');
      return;
    }

    const headers = ['Date', 'Stock Item', 'Type', 'Quantity Before', 'Quantity After', 'Change', 'Cost/Unit', 'User', 'Reference', 'Notes'];
    const rows = transactions.map(t => [
      new Date(t.created_at).toLocaleString(),
      t.stock_name || 'N/A',
      t.transaction_type,
      t.quantity_before ?? 'N/A',
      t.quantity_after ?? 'N/A',
      t.quantity_change > 0 ? `+${t.quantity_change}` : t.quantity_change,
      t.cost_at_transaction ? `$${parseFloat(t.cost_at_transaction).toFixed(2)}` : 'N/A',
      t.user_name || 'System',
      t.reference_id ? `#${t.reference_id}` : '-',
      t.notes || '-'
    ]);

    const csv = [headers.join(','), ...rows.map(r => r.map(c => `"${c}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const link = document.createElement('a');
    link.href = window.URL.createObjectURL(blob);
    link.download = `stock-transactions-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    toast.success('Transaction history exported');
  };

  const getTransactionTypeBadge = (type) => {
    const variants = {
      'sale': 'danger',
      'restock': 'success',
      'invoice': 'info',
      'adjustment': 'warning',
      'initial': 'default'
    };
    return variants[type] || 'default';
  };

  const handleOpenModal = (item = null) => {
    if (item) {
      setFormData({
        name: item.name,
        unit: item.unit,
        quantity: item.quantity,
        min_threshold: item.min_threshold,
        cost_per_unit: item.cost_per_unit,
        supplier: item.supplier || '',
        category: item.category || '',
        track_expiry: item.track_expiry === 1 || item.track_expiry === true,
        expiry_date: item.expiry_date || '',
        expiry_alert_days: item.expiry_alert_days || 7
      });
      setEditingItem(item);
    } else {
      setFormData({
        name: '',
        unit: 'pieces',
        quantity: 0,
        min_threshold: 10,
        cost_per_unit: 0,
        supplier: '',
        category: '',
        track_expiry: false,
        expiry_date: '',
        expiry_alert_days: 7
      });
      setEditingItem(null);
    }
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingItem(null);
  };

  const handleOpenRestockModal = (item) => {
    setRestockingItem(item);
    setRestockData({ quantity: 0, notes: '' });
    setShowRestockModal(true);
  };

  const handleCloseRestockModal = () => {
    setShowRestockModal(false);
    setRestockingItem(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const data = {
        ...formData,
        quantity: parseFloat(formData.quantity),
        min_threshold: parseFloat(formData.min_threshold),
        cost_per_unit: parseFloat(formData.cost_per_unit)
      };

      if (editingItem) {
        await stockAPI.update(editingItem.id, data);
        toast.success('Stock item updated successfully');
      } else {
        await stockAPI.create(data);
        toast.success('Stock item created successfully');
      }
      
      loadStock();
      handleCloseModal();
    } catch (error) {
      console.error('Error saving stock item:', error);
      toast.error('Error saving stock item: ' + (error.response?.data?.error || error.message));
    }
  };

  const handleRestock = async (e) => {
    e.preventDefault();
    try {
      await stockAPI.restock(restockingItem.id, {
        quantity: parseFloat(restockData.quantity),
        notes: restockData.notes
      });
      toast.success('Stock restocked successfully');
      loadStock();
      handleCloseRestockModal();
    } catch (error) {
      console.error('Error restocking:', error);
      toast.error('Error restocking: ' + (error.response?.data?.error || error.message));
    }
  };

  const handleOpenAdjustModal = (item) => {
    setAdjustingItem(item);
    setAdjustData({
      quantity: item.quantity,
      reason_code: '',
      notes: ''
    });
    setShowAdjustModal(true);
  };

  const handleCloseAdjustModal = () => {
    setShowAdjustModal(false);
    setAdjustingItem(null);
    setAdjustData({ quantity: 0, reason_code: '', notes: '' });
  };

  const handleAdjust = async (e) => {
    e.preventDefault();
    try {
      await stockAPI.adjust(adjustingItem.id, {
        quantity: parseFloat(adjustData.quantity),
        reason_code: adjustData.reason_code || null,
        notes: adjustData.notes
      });
      toast.success('Stock adjusted successfully');
      loadStock();
      handleCloseAdjustModal();
    } catch (error) {
      console.error('Error adjusting stock:', error);
      toast.error('Error adjusting stock: ' + (error.response?.data?.error || error.message));
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this stock item?')) {
      try {
        await stockAPI.delete(id);
        toast.success('Stock item deleted successfully');
        loadStock();
      } catch (error) {
        console.error('Error deleting stock item:', error);
        toast.error('Error deleting stock item: ' + (error.response?.data?.error || error.message));
      }
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Spinner size="xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Tabs */}
      <Card>
        <Card.Content className="p-0">
          <div className="flex border-b border-gray-200">
            <button
              onClick={() => setActiveTab('overview')}
              className={`flex-1 px-6 py-4 font-medium text-sm transition-colors ${
                activeTab === 'overview'
                  ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
              }`}
            >
              <Package className="w-4 h-4 inline mr-2" />
              Overview
            </button>
            <button
              onClick={() => setActiveTab('history')}
              className={`flex-1 px-6 py-4 font-medium text-sm transition-colors ${
                activeTab === 'history'
                  ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
              }`}
            >
              <History className="w-4 h-4 inline mr-2" />
              Transaction History
            </button>
            <button
              onClick={() => setActiveTab('valuation')}
              className={`flex-1 px-6 py-4 font-medium text-sm transition-colors ${
                activeTab === 'valuation'
                  ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
              }`}
            >
              <DollarSign className="w-4 h-4 inline mr-2" />
              Valuation
            </button>
            <button
              onClick={() => setActiveTab('reorder')}
              className={`flex-1 px-6 py-4 font-medium text-sm transition-colors ${
                activeTab === 'reorder'
                  ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
              }`}
            >
              <TrendingUp className="w-4 h-4 inline mr-2" />
              Reorder Suggestions
            </button>
          </div>
        </Card.Content>
      </Card>

      {activeTab === 'overview' && (
        <>
      {/* Expired Stock Alert */}
      {expiredItems.length > 0 && (
        <Card className="border-2 border-red-300 bg-red-50">
          <Card.Header>
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-red-600" />
              <Card.Title className="text-red-800">Expired Stock Alert ({expiredItems.length})</Card.Title>
            </div>
          </Card.Header>
          <Card.Content>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {expiredItems.slice(0, 6).map(item => (
                <div key={item.id} className="bg-white border-2 border-red-200 rounded-lg p-4">
                  <div className="flex justify-between items-start mb-2">
                    <h4 className="font-semibold text-gray-900">{item.name}</h4>
                    <Badge variant="danger" size="sm">Expired</Badge>
                  </div>
                  <div className="text-sm text-gray-600 space-y-1">
                    <div className="flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      Expired: {new Date(item.expiry_date).toLocaleDateString()}
                    </div>
                    <div>Quantity: {item.quantity} {item.unit}</div>
                  </div>
                </div>
              ))}
            </div>
          </Card.Content>
        </Card>
      )}

      {/* Expiring Soon Alert */}
      {expiringItems.length > 0 && (
        <Card className="border-2 border-yellow-300 bg-yellow-50">
          <Card.Header>
            <div className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-yellow-600" />
              <Card.Title className="text-yellow-800">Expiring Soon ({expiringItems.length})</Card.Title>
            </div>
          </Card.Header>
          <Card.Content>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {expiringItems.slice(0, 6).map(item => (
                <div key={item.id} className="bg-white border-2 border-yellow-200 rounded-lg p-4">
                  <div className="flex justify-between items-start mb-2">
                    <h4 className="font-semibold text-gray-900">{item.name}</h4>
                    <Badge variant="warning" size="sm">Expiring</Badge>
                  </div>
                  <div className="text-sm text-gray-600 space-y-1">
                    <div className="flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      Expires: {new Date(item.expiry_date).toLocaleDateString()}
                    </div>
                    <div>Quantity: {item.quantity} {item.unit}</div>
                  </div>
                </div>
              ))}
            </div>
          </Card.Content>
        </Card>
      )}

      {/* Low Stock Alert */}
      {lowStockItems.length > 0 && (
        <Card className="border-2 border-warning-300 bg-warning-50">
          <Card.Header>
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-warning-600" />
              <Card.Title className="text-warning-800">Low Stock Alert ({lowStockItems.length})</Card.Title>
            </div>
          </Card.Header>
          <Card.Content>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {lowStockItems.map(item => (
                <div key={item.id} className="bg-white border-2 border-warning-200 rounded-lg p-4">
                  <div className="flex justify-between items-start mb-2">
                    <h4 className="font-semibold text-gray-900">{item.name}</h4>
                    <Badge variant="danger" size="sm">{item.quantity}</Badge>
                  </div>
                  <div className="text-sm text-gray-600 space-y-1">
                    <div>Min Threshold: {item.min_threshold} {item.unit}</div>
                    <div>Current: {item.quantity} {item.unit}</div>
                  </div>
                  <Button
                    size="sm"
                    variant="success"
                    onClick={() => handleOpenRestockModal(item)}
                    className="w-full mt-3"
                  >
                    <TrendingUp className="w-4 h-4 mr-1" />
                    Restock
                  </Button>
                </div>
              ))}
            </div>
          </Card.Content>
        </Card>
      )}

      {/* Stock Items */}
      <Card>
        <Card.Header>
          <Card.Title>Stock Control</Card.Title>
          <div className="flex gap-2">
            <select
              className="px-4 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
            >
              <option value="">All Categories</option>
              {categories.map(cat => (
                <option key={cat.id} value={cat.name}>{cat.name}</option>
              ))}
            </select>
            <Button variant="secondary" onClick={openScanner}>
              <ScanLine className="w-4 h-4 mr-2" />
              Scan
            </Button>
            <Button onClick={() => handleOpenModal()}>
              <Plus className="w-4 h-4 mr-2" />
              Add Stock Item
            </Button>
          </div>
        </Card.Header>
        <Card.Content>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b-2 border-gray-200">
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Name</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Quantity</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Unit</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Min Threshold</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Status</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Category</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Cost/Unit</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Supplier</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Actions</th>
                </tr>
              </thead>
              <tbody>
                {stockItems.map(item => {
                  const isLowStock = item.quantity <= item.min_threshold;
                  return (
                    <tr key={item.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                      <td className="py-3 px-4 font-semibold">{item.name}</td>
                      <td className="py-3 px-4">{item.quantity}</td>
                      <td className="py-3 px-4">{item.unit}</td>
                      <td className="py-3 px-4">{item.min_threshold}</td>
                      <td className="py-3 px-4">
                        <Badge variant={isLowStock ? 'danger' : 'success'} size="sm">
                          {isLowStock ? 'Low Stock' : 'In Stock'}
                        </Badge>
                        {item.track_expiry && item.expiry_date && (
                          <div className="mt-1">
                            {new Date(item.expiry_date) < new Date() ? (
                              <Badge variant="danger" size="sm">Expired</Badge>
                            ) : new Date(item.expiry_date) <= new Date(Date.now() + (item.expiry_alert_days || 7) * 24 * 60 * 60 * 1000) ? (
                              <Badge variant="warning" size="sm">Expiring</Badge>
                            ) : null}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {item.category ? (
                          <Badge variant="default" size="sm">{typeof item.category === 'object' ? item.category.name : item.category}</Badge>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                      <td className="py-3 px-4">${parseFloat(item.cost_per_unit).toFixed(2)}</td>
                      <td className="py-3 px-4 text-gray-600">{item.supplier || '-'}</td>
                      <td className="py-3 px-4">
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="success"
                            onClick={() => handleOpenRestockModal(item)}
                            title="Restock"
                          >
                            <TrendingUp className="w-4 h-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="warning"
                            onClick={() => handleOpenAdjustModal(item)}
                            title="Adjust Stock"
                          >
                            <Edit className="w-4 h-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleOpenModal(item)}
                          >
                            <Edit className="w-4 h-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => handleDelete(item.id)}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {stockItems.length === 0 && (
            <div className="text-center py-12 text-gray-500">
              <Package className="w-16 h-16 mx-auto mb-4 text-gray-300" />
              <p>No stock items found. Add your first stock item to get started.</p>
            </div>
          )}
        </Card.Content>
      </Card>

      {/* Add/Edit Modal */}
      <Modal
        isOpen={showModal}
        onClose={handleCloseModal}
        title={editingItem ? 'Edit Stock Item' : 'Add Stock Item'}
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Name *</label>
            <input
              type="text"
              className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Unit</label>
              <input
                type="text"
                className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.unit}
                onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                placeholder="e.g., pieces, kg, liters"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Quantity</label>
              <input
                type="number"
                step="0.01"
                className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.quantity}
                onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Min Threshold</label>
              <input
                type="number"
                step="0.01"
                className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.min_threshold}
                onChange={(e) => setFormData({ ...formData, min_threshold: e.target.value })}
              />
              <p className="text-xs text-gray-500 mt-1">Alert when stock falls below this level</p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Cost per Unit</label>
              <input
                type="number"
                step="0.01"
                className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.cost_per_unit}
                onChange={(e) => setFormData({ ...formData, cost_per_unit: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Category</label>
              <select
                className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              >
                <option value="">No Category</option>
                {categories.map(cat => (
                  <option key={cat.id} value={cat.name}>{cat.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Supplier</label>
              <input
                type="text"
                className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.supplier}
                onChange={(e) => setFormData({ ...formData, supplier: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Barcode</label>
              <input
                type="text"
                placeholder="Scan or enter barcode"
                className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.barcode || ''}
                onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 mb-4">
            <input
              type="checkbox"
              id="track_expiry"
              className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
              checked={formData.track_expiry}
              onChange={(e) => setFormData({ ...formData, track_expiry: e.target.checked })}
            />
            <label htmlFor="track_expiry" className="text-sm font-medium text-gray-700">
              Track Expiry Date
            </label>
          </div>

          {formData.track_expiry && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Expiry Date</label>
                <input
                  type="date"
                  className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  value={formData.expiry_date}
                  onChange={(e) => setFormData({ ...formData, expiry_date: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Alert Days Before Expiry</label>
                <input
                  type="number"
                  min="1"
                  className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  value={formData.expiry_alert_days}
                  onChange={(e) => setFormData({ ...formData, expiry_alert_days: parseInt(e.target.value) || 7 })}
                />
                <p className="text-xs text-gray-500 mt-1">Days before expiry to show alert</p>
              </div>
            </div>
          )}

          <Modal.Footer>
            <Button type="button" variant="secondary" onClick={handleCloseModal}>
              Cancel
            </Button>
            <Button type="submit">
              {editingItem ? 'Update' : 'Create'}
            </Button>
          </Modal.Footer>
        </form>
      </Modal>

      {/* Restock Modal */}
      <Modal
        isOpen={showRestockModal}
        onClose={handleCloseRestockModal}
        title={`Restock: ${restockingItem?.name || ''}`}
      >
        <form onSubmit={handleRestock} className="space-y-4">
          <div className="bg-gray-50 rounded-lg p-4">
            <p className="text-sm text-gray-600 mb-1">Current Quantity</p>
            <p className="text-lg font-semibold">
              {restockingItem?.quantity} {restockingItem?.unit}
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Quantity to Add *</label>
            <input
              type="number"
              step="0.01"
              className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              value={restockData.quantity}
              onChange={(e) => setRestockData({ ...restockData, quantity: e.target.value })}
              required
              min="0.01"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Notes</label>
            <textarea
              className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent resize-vertical min-h-[100px]"
              value={restockData.notes}
              onChange={(e) => setRestockData({ ...restockData, notes: e.target.value })}
              placeholder="Optional notes about this restock"
            />
          </div>

          <Modal.Footer>
            <Button type="button" variant="secondary" onClick={handleCloseRestockModal}>
              Cancel
            </Button>
            <Button type="submit" variant="success">
              Restock
            </Button>
          </Modal.Footer>
        </form>
      </Modal>

      {/* Stock Adjustment Modal */}
      <Modal
        isOpen={showAdjustModal}
        onClose={handleCloseAdjustModal}
        title="Adjust Stock Quantity"
      >
        <form onSubmit={handleAdjust} className="space-y-4">
          <div className="bg-gray-50 rounded-lg p-4">
            <p className="text-sm text-gray-600 mb-1">Current Quantity</p>
            <p className="text-lg font-semibold">
              {adjustingItem?.quantity} {adjustingItem?.unit}
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">New Quantity *</label>
            <input
              type="number"
              step="0.01"
              className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              value={adjustData.quantity}
              onChange={(e) => setAdjustData({ ...adjustData, quantity: e.target.value })}
              required
              min="0"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Reason Code</label>
            <select
              className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              value={adjustData.reason_code}
              onChange={(e) => setAdjustData({ ...adjustData, reason_code: e.target.value })}
            >
              <option value="">Select a reason...</option>
              <option value="damaged">Damaged</option>
              <option value="expired">Expired</option>
              <option value="theft">Theft</option>
              <option value="found">Found</option>
              <option value="waste">Waste</option>
              <option value="spoilage">Spoilage</option>
              <option value="return">Return</option>
              <option value="correction">Correction</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Notes</label>
            <textarea
              className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent resize-vertical min-h-[100px]"
              value={adjustData.notes}
              onChange={(e) => setAdjustData({ ...adjustData, notes: e.target.value })}
              placeholder="Optional notes about this adjustment"
            />
          </div>

          <Modal.Footer>
            <Button type="button" variant="secondary" onClick={handleCloseAdjustModal}>
              Cancel
            </Button>
            <Button type="submit" variant="warning">
              Adjust Stock
            </Button>
          </Modal.Footer>
        </form>
      </Modal>
      </>
      )}

      {activeTab === 'history' && (
        <Card>
          <Card.Header>
            <Card.Title>Transaction History</Card.Title>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={exportTransactions}>
                <Download className="w-4 h-4 mr-2" />
                Export CSV
              </Button>
            </div>
          </Card.Header>
          <Card.Content>
            {/* Filters */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6 p-4 bg-gray-50 rounded-lg">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Stock Item</label>
                <select
                  className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
                  value={transactionFilters.stockId}
                  onChange={(e) => setTransactionFilters({ ...transactionFilters, stockId: e.target.value })}
                >
                  <option value="">All Items</option>
                  {stockItems.map(item => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Type</label>
                <select
                  className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
                  value={transactionFilters.transactionType}
                  onChange={(e) => setTransactionFilters({ ...transactionFilters, transactionType: e.target.value })}
                >
                  <option value="">All Types</option>
                  <option value="sale">Sale</option>
                  <option value="restock">Restock</option>
                  <option value="invoice">Invoice</option>
                  <option value="adjustment">Adjustment</option>
                  <option value="initial">Initial</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Start Date</label>
                <input
                  type="date"
                  className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
                  value={transactionFilters.startDate}
                  onChange={(e) => setTransactionFilters({ ...transactionFilters, startDate: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">End Date</label>
                <input
                  type="date"
                  className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
                  value={transactionFilters.endDate}
                  onChange={(e) => setTransactionFilters({ ...transactionFilters, endDate: e.target.value })}
                />
              </div>
            </div>

            {transactionsLoading ? (
              <div className="flex items-center justify-center py-12">
                <Spinner size="lg" />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b-2 border-gray-200">
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Date</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Stock Item</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Type</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Before</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">After</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Change</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Cost/Unit</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">User</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Reference</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transactions.map(transaction => (
                        <tr key={transaction.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                          <td className="py-3 px-4 text-sm text-gray-600">
                            {new Date(transaction.created_at).toLocaleString()}
                          </td>
                          <td className="py-3 px-4 font-medium">{transaction.stock_name}</td>
                          <td className="py-3 px-4">
                            <Badge variant={getTransactionTypeBadge(transaction.transaction_type)} size="sm">
                              {transaction.transaction_type}
                            </Badge>
                          </td>
                          <td className="py-3 px-4 text-sm">
                            {transaction.quantity_before !== null && transaction.quantity_before !== undefined
                              ? `${transaction.quantity_before} ${transaction.stock_unit || ''}`
                              : 'N/A'}
                          </td>
                          <td className="py-3 px-4 text-sm">
                            {transaction.quantity_after !== null && transaction.quantity_after !== undefined
                              ? `${transaction.quantity_after} ${transaction.stock_unit || ''}`
                              : 'N/A'}
                          </td>
                          <td className={`py-3 px-4 font-semibold ${
                            transaction.quantity_change > 0 ? 'text-green-600' : 'text-red-600'
                          }`}>
                            {transaction.quantity_change > 0 ? '+' : ''}{transaction.quantity_change} {transaction.stock_unit || ''}
                          </td>
                          <td className="py-3 px-4 text-sm">
                            {transaction.cost_at_transaction ? `$${parseFloat(transaction.cost_at_transaction).toFixed(2)}` : '-'}
                          </td>
                          <td className="py-3 px-4 text-sm text-gray-600">
                            {transaction.user_name || 'System'}
                          </td>
                          <td className="py-3 px-4 text-sm text-gray-600">
                            {transaction.reference_id ? `#${transaction.reference_id}` : '-'}
                          </td>
                          <td className="py-3 px-4 text-sm text-gray-600">
                            {transaction.notes || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {transactions.length === 0 && (
                  <div className="text-center py-12 text-gray-500">
                    <History className="w-16 h-16 mx-auto mb-4 text-gray-300" />
                    <p>No transactions found</p>
                  </div>
                )}
              </>
            )}
          </Card.Content>
        </Card>
      )}

      {activeTab === 'valuation' && (
        <div className="space-y-6">
          {valuationLoading ? (
            <div className="flex items-center justify-center py-12">
              <Spinner size="lg" />
            </div>
          ) : valuation && (
            <>
              {/* Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <Card className="bg-gradient-to-r from-primary-600 to-primary-700 text-white">
                  <Card.Content className="p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-primary-100 text-sm mb-1">Total Stock Value</p>
                        <p className="text-3xl font-bold">${parseFloat(valuation.summary?.total_value || 0).toFixed(2)}</p>
                      </div>
                      <DollarSign className="w-12 h-12 text-primary-200" />
                    </div>
                  </Card.Content>
                </Card>

                <Card className="bg-gradient-to-r from-green-600 to-green-700 text-white">
                  <Card.Content className="p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-green-100 text-sm mb-1">Total Items</p>
                        <p className="text-3xl font-bold">{valuation.summary?.item_count || 0}</p>
                      </div>
                      <Package className="w-12 h-12 text-green-200" />
                    </div>
                  </Card.Content>
                </Card>

                <Card className="bg-gradient-to-r from-blue-600 to-blue-700 text-white">
                  <Card.Content className="p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-blue-100 text-sm mb-1">Avg Value per Item</p>
                        <p className="text-3xl font-bold">${parseFloat(valuation.summary?.average_value_per_item || 0).toFixed(2)}</p>
                      </div>
                      <BarChart3 className="w-12 h-12 text-blue-200" />
                    </div>
                  </Card.Content>
                </Card>
              </div>

              {/* Valuation Table */}
              <Card>
                <Card.Header>
                  <Card.Title>Stock Valuation Details</Card.Title>
                </Card.Header>
                <Card.Content>
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr className="border-b-2 border-gray-200">
                          <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Item Name</th>
                          <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Quantity</th>
                          <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Cost/Unit</th>
                          <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Total Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {valuation.items?.map(item => (
                          <tr key={item.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                            <td className="py-3 px-4 font-medium">{item.name}</td>
                            <td className="py-3 px-4">{item.quantity} {item.unit}</td>
                            <td className="py-3 px-4">${parseFloat(item.cost_per_unit).toFixed(2)}</td>
                            <td className="py-3 px-4 font-semibold text-primary-600">
                              ${parseFloat(item.total_value).toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card.Content>
              </Card>
            </>
          )}
        </div>
      )}

      {activeTab === 'reorder' && (
        <Card>
          <Card.Header>
            <Card.Title>Smart Reorder Point Suggestions</Card.Title>
            <Button onClick={loadReorderSuggestions} variant="secondary">
              Refresh
            </Button>
          </Card.Header>
          <Card.Content>
            {reorderLoading ? (
              <div className="flex items-center justify-center py-12">
                <Spinner size="lg" />
              </div>
            ) : reorderSuggestions ? (
              <>
                {reorderSuggestions.summary && (
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                    <Card className="bg-blue-50">
                      <Card.Content className="p-4">
                        <p className="text-sm text-gray-600 mb-1">Total Items</p>
                        <p className="text-2xl font-bold text-blue-700">{reorderSuggestions.summary.total_items}</p>
                      </Card.Content>
                    </Card>
                    <Card className="bg-orange-50">
                      <Card.Content className="p-4">
                        <p className="text-sm text-gray-600 mb-1">Need Reorder</p>
                        <p className="text-2xl font-bold text-orange-700">{reorderSuggestions.summary.needs_reorder}</p>
                      </Card.Content>
                    </Card>
                    <Card className="bg-red-50">
                      <Card.Content className="p-4">
                        <p className="text-sm text-gray-600 mb-1">Critical</p>
                        <p className="text-2xl font-bold text-red-700">{reorderSuggestions.summary.critical}</p>
                      </Card.Content>
                    </Card>
                    <Card className="bg-yellow-50">
                      <Card.Content className="p-4">
                        <p className="text-sm text-gray-600 mb-1">High Priority</p>
                        <p className="text-2xl font-bold text-yellow-700">{reorderSuggestions.summary.high_priority}</p>
                      </Card.Content>
                    </Card>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b-2 border-gray-200">
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Item</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Current Qty</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Daily Usage</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Suggested Reorder Point</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Suggested Order Qty</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Days Until Reorder</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Urgency</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reorderSuggestions.suggestions.map((suggestion) => (
                        <tr key={suggestion.stock_id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                          <td className="py-3 px-4 font-medium">{suggestion.stock_name}</td>
                          <td className="py-3 px-4">{suggestion.current_quantity}</td>
                          <td className="py-3 px-4">{suggestion.average_daily_usage}</td>
                          <td className="py-3 px-4">
                            <span className="font-semibold">{suggestion.suggested_reorder_point}</span>
                            {suggestion.current_min_threshold !== suggestion.suggested_reorder_point && (
                              <span className="text-xs text-gray-500 ml-2">
                                (current: {suggestion.current_min_threshold})
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-semibold text-primary-600">{suggestion.suggested_order_quantity}</td>
                          <td className="py-3 px-4">
                            {suggestion.days_until_reorder !== null ? (
                              <span className={suggestion.days_until_reorder <= 3 ? 'text-orange-600 font-semibold' : 'text-gray-600'}>
                                {suggestion.days_until_reorder} days
                              </span>
                            ) : (
                              <span className="text-gray-400">N/A</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <Badge 
                              variant={
                                suggestion.urgency === 'critical' ? 'danger' :
                                suggestion.urgency === 'high' ? 'warning' :
                                suggestion.urgency === 'medium' ? 'default' : 'success'
                              }
                              size="sm"
                            >
                              {suggestion.urgency}
                            </Badge>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex gap-2">
                              {suggestion.needs_reorder && (
                                <Button
                                  size="sm"
                                  variant="success"
                                  onClick={() => {
                                    const item = stockItems.find(i => i.id === suggestion.stock_id);
                                    if (item) {
                                      setRestockingItem(item);
                                      setRestockData({ quantity: suggestion.suggested_order_quantity, notes: 'Auto-reorder based on suggestion' });
                                      setShowRestockModal(true);
                                    }
                                  }}
                                >
                                  <TrendingUp className="w-4 h-4" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {reorderSuggestions.suggestions.length === 0 && (
                  <div className="text-center py-12 text-gray-500">
                    <TrendingUp className="w-16 h-16 mx-auto mb-4 text-gray-300" />
                    <p>No reorder suggestions available</p>
                    <p className="text-sm mt-2">Suggestions are based on sales velocity over the last 30 days</p>
                  </div>
                )}
              </>
            ) : (
              <div className="text-center py-12 text-gray-500">
                <TrendingUp className="w-16 h-16 mx-auto mb-4 text-gray-300" />
                <p>Click Refresh to load reorder suggestions</p>
              </div>
            )}
          </Card.Content>
        </Card>
      )}

      {/* Barcode Scanner Modal */}
      <Modal isOpen={showScanModal} onClose={closeScanner} title="Scan Barcode" size="md">
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Point your camera at a barcode or QR code to look up a stock item.
          </p>
          <div id="stock-scanner-container" className="w-full min-h-[280px] bg-gray-100 rounded-lg overflow-hidden" />
          <div className="text-center">
            <p className="text-xs text-gray-500 mb-2">Or enter barcode manually:</p>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Enter barcode..."
                className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && e.target.value.trim()) {
                    handleBarcodeScan(e.target.value.trim());
                    e.target.value = '';
                  }
                }}
              />
              <Button size="sm" onClick={(e) => {
                const input = e.target.closest('.flex').querySelector('input');
                if (input?.value?.trim()) {
                  handleBarcodeScan(input.value.trim());
                  input.value = '';
                }
              }}>
                Lookup
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default StockControl;
